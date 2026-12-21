import { useEffect, useState } from 'react';
import { resolveBundledAssetUrl } from './defaultChannels';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';

export const MEDIA_URI_PREFIX = 'media://';
export const MEDIA_MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB (fits <= 59 chunks of 450 KB)
export const MEDIA_MAX_GIF_BYTES = 3 * 1024 * 1024; // 3 MB for animated GIFs
const RAW_CHUNK_BYTES = 450_000; // 450 KB raw -> ~600 KB base64 (< 660 KB rule limit, < 1 MiB Firestore limit)
const MAX_CHUNKS = 60;

const IDB_NAME = 'majaguas_tv_ad_media_v1';
const IDB_STORE = 'assets';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export interface UploadedAdMediaResult {
  mediaUri: string;
  assetId: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  mediaKind: 'image' | 'video';
  previewObjectUrl: string;
}

export interface UploadedMediaResult {
  mediaUri: string;
  assetId: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  mediaKind: 'image' | 'video' | 'subtitle';
  previewObjectUrl: string;
}

const memoryUrlCache = new Map<string, string>();
const inflightLoads = new Map<string, Promise<string>>();

export function isUploadedMediaUri(url: string): boolean {
  return /^media:\/\/[a-zA-Z0-9_-]{3,80}$/.test(url.trim());
}

export function extractMediaAssetId(url: string): string | null {
  const trimmed = url.trim();
  if (!isUploadedMediaUri(trimmed)) return null;
  return trimmed.slice(MEDIA_URI_PREFIX.length);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function makeChunkId(index: number): string {
  return `chunk_${String(index).padStart(3, '0')}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ------------------------------------------------------------------
// IndexedDB Persistent Smart TV Cache (zero repeat Firestore reads)
// ------------------------------------------------------------------
function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCachedBlob(assetId: string): Promise<Blob | null> {
  const database = await openMediaDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(assetId);
      req.onsuccess = () => {
        const val = req.result;
        resolve(val instanceof Blob ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCachedBlob(assetId: string, blob: Blob): Promise<void> {
  const database = await openMediaDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(blob, assetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function removeCachedBlob(assetId: string): Promise<void> {
  const database = await openMediaDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(assetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ------------------------------------------------------------------
// Client-Side Image Optimization for Corner TV Ads (crisp & light)
// ------------------------------------------------------------------
function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen seleccionada. Prueba con JPG, PNG o WebP.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function optimizeImageForTvCorner(
  file: File
): Promise<{ blob: Blob; mimeType: string }> {
  // Preserve animated GIFs up to 3 MB
  if (file.type === 'image/gif' && file.size <= MEDIA_MAX_GIF_BYTES) {
    return { blob: file, mimeType: 'image/gif' };
  }

  const img = await loadImageElement(file);
  const maxWidth = 800;
  const maxHeight = 600;
  const ratio = Math.min(1, maxWidth / img.naturalWidth, maxHeight / img.naturalHeight);
  const targetW = Math.max(1, Math.round(img.naturalWidth * ratio));
  const targetH = Math.max(1, Math.round(img.naturalHeight * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no pudo procesar la imagen.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Prefer crisp WebP if supported, otherwise high-quality JPEG
  let blob = await canvasToBlob(canvas, 'image/webp', 0.84);
  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
  }
  if (!blob) {
    throw new Error('Error al comprimir la imagen para Smart TV.');
  }

  // If still above 420 KB, tighten slightly so it fits inside a single tiny chunk
  if (blob.size > 420_000) {
    const smaller = await canvasToBlob(canvas, 'image/jpeg', 0.72);
    if (smaller && smaller.size < blob.size) {
      blob = smaller;
    }
  }

  const finalMime = ALLOWED_IMAGE_MIMES.has(blob.type) ? blob.type : 'image/jpeg';
  return { blob, mimeType: finalMime };
}

function inferVideoMimeType(file: File): string {
  if (ALLOWED_VIDEO_MIMES.has(file.type)) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  return '';
}

// ------------------------------------------------------------------
// Upload Device Image or Short Promo Video to Firestore Media Store
// ------------------------------------------------------------------
export async function uploadAdMediaFile(
  file: File,
  onProgress?: (percent: number, statusLabel: string) => void
): Promise<UploadedAdMediaResult> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador para subir archivos.');
  }

  const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
  const isImage =
    !isVideo &&
    (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(file.name));

  if (!isImage && !isVideo) {
    throw new Error(
      'Formato no compatible. Selecciona una imagen (JPG, PNG, WebP, GIF) o un video corto (MP4, WebM).'
    );
  }

  let preparedBlob: Blob;
  let mimeType: string;
  const mediaKind: 'image' | 'video' = isVideo ? 'video' : 'image';

  if (isImage) {
    onProgress?.(10, 'Optimizando imagen para Smart TV...');
    const optimized = await optimizeImageForTvCorner(file);
    preparedBlob = optimized.blob;
    mimeType = optimized.mimeType;
  } else {
    mimeType = inferVideoMimeType(file);
    if (!mimeType) {
      throw new Error('El video debe estar en formato MP4, WebM o MOV.');
    }
    if (file.size > MEDIA_MAX_VIDEO_BYTES) {
      throw new Error(
        `El video pesa ${formatBytes(file.size)} y el máximo directo es 25 MB. Comprímelo o cambia a "Pegar Enlace" (Instagram, YouTube, Facebook, TikTok o Google Drive).`
      );
    }
    preparedBlob = file;
  }

  if (preparedBlob.size === 0 || preparedBlob.size > MEDIA_MAX_VIDEO_BYTES) {
    throw new Error('El archivo está vacío o excede el límite permitido de 25 MB.');
  }

  onProgress?.(20, 'Preparando envío seguro...');
  const arrayBuffer = await preparedBlob.arrayBuffer();
  const allBytes = new Uint8Array(arrayBuffer);
  const chunkCount = Math.ceil(allBytes.length / RAW_CHUNK_BYTES);

  if (chunkCount < 1 || chunkCount > MAX_CHUNKS) {
    throw new Error('El archivo excede el máximo de fragmentos permitidos (25 MB).');
  }

  const assetId = `ad_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const safeFileName = (file.name || `${mediaKind}_${assetId}`).trim().slice(0, 120);
  const createdChunks: string[] = [];

  try {
    await setDoc(doc(db, 'mediaAssets', assetId), {
      fileName: safeFileName,
      mimeType,
      mediaKind,
      byteSize: allBytes.length,
      chunkCount,
      isActive: true,
      createdBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
    });

    for (let i = 0; i < chunkCount; i += 1) {
      const start = i * RAW_CHUNK_BYTES;
      const end = Math.min(start + RAW_CHUNK_BYTES, allBytes.length);
      const b64 = bytesToBase64(allBytes.subarray(start, end));
      const chunkId = makeChunkId(i);
      const pct = Math.min(96, 25 + Math.round(((i + 1) / chunkCount) * 70));
      onProgress?.(
        pct,
        chunkCount > 1
          ? `Subiendo parte ${i + 1} de ${chunkCount} (${formatBytes(allBytes.length)})...`
          : `Subiendo archivo (${formatBytes(allBytes.length)})...`
      );

      await setDoc(doc(db, 'mediaAssets', assetId, 'chunks', chunkId), {
        assetId,
        index: i,
        data: b64,
        createdBy: adminUid.slice(0, 128),
        createdAt: serverTimestamp(),
      });
      createdChunks.push(chunkId);
    }
  } catch (error) {
    // Roll back partial upload so no orphaned chunks remain
    for (const chunkId of createdChunks) {
      await deleteDoc(doc(db, 'mediaAssets', assetId, 'chunks', chunkId)).catch(() => {});
    }
    await deleteDoc(doc(db, 'mediaAssets', assetId)).catch(() => {});
    handleFirestoreError(error, OperationType.CREATE, `mediaAssets/${assetId}`);
  }

  const mediaUri = `${MEDIA_URI_PREFIX}${assetId}`;
  const previewObjectUrl = URL.createObjectURL(preparedBlob);
  memoryUrlCache.set(assetId, previewObjectUrl);
  await writeCachedBlob(assetId, preparedBlob);

  onProgress?.(100, '¡Archivo listo para transmitir!');

  return {
    mediaUri,
    assetId,
    fileName: safeFileName,
    mimeType,
    byteSize: allBytes.length,
    mediaKind,
    previewObjectUrl,
  };
}

// ------------------------------------------------------------------
// Upload Normalized Spanish WebVTT Subtitle File to Firestore Media Store
// ------------------------------------------------------------------
export async function uploadSubtitleVtt(
  vttText: string,
  fileName: string,
  onProgress?: (percent: number, statusLabel: string) => void
): Promise<UploadedMediaResult> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador para subir subtítulos.');
  }

  const encoder = new TextEncoder();
  const allBytes = encoder.encode(vttText);
  if (allBytes.length === 0 || allBytes.length > 2 * 1024 * 1024) {
    throw new Error('El archivo de subtítulos está vacío o excede 2 MB.');
  }

  const chunkCount = Math.ceil(allBytes.length / RAW_CHUNK_BYTES);
  if (chunkCount < 1 || chunkCount > MAX_CHUNKS) {
    throw new Error('El archivo de subtítulos excede el máximo de fragmentos permitidos.');
  }

  const assetId = `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const baseName = fileName.replace(/\.(srt|vtt)$/i, '').trim() || assetId;
  const safeFileName = `${baseName}_es.vtt`.slice(0, 120);
  const mimeType = 'text/vtt';
  const createdChunks: string[] = [];

  onProgress?.(20, 'Guardando subtítulos en español para Smart TV...');

  try {
    await setDoc(doc(db, 'mediaAssets', assetId), {
      fileName: safeFileName,
      mimeType,
      mediaKind: 'subtitle',
      byteSize: allBytes.length,
      chunkCount,
      isActive: true,
      createdBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
    });

    for (let i = 0; i < chunkCount; i += 1) {
      const start = i * RAW_CHUNK_BYTES;
      const end = Math.min(start + RAW_CHUNK_BYTES, allBytes.length);
      const b64 = bytesToBase64(allBytes.subarray(start, end));
      const chunkId = makeChunkId(i);
      const pct = Math.min(96, 30 + Math.round(((i + 1) / chunkCount) * 65));
      onProgress?.(pct, `Subiendo subtítulos (${formatBytes(allBytes.length)})...`);

      await setDoc(doc(db, 'mediaAssets', assetId, 'chunks', chunkId), {
        assetId,
        index: i,
        data: b64,
        createdBy: adminUid.slice(0, 128),
        createdAt: serverTimestamp(),
      });
      createdChunks.push(chunkId);
    }
  } catch (error) {
    for (const chunkId of createdChunks) {
      await deleteDoc(doc(db, 'mediaAssets', assetId, 'chunks', chunkId)).catch(() => {});
    }
    await deleteDoc(doc(db, 'mediaAssets', assetId)).catch(() => {});
    handleFirestoreError(error, OperationType.CREATE, `mediaAssets/${assetId}`);
  }

  const blob = new Blob([allBytes], { type: mimeType });
  const mediaUri = `${MEDIA_URI_PREFIX}${assetId}`;
  const previewObjectUrl = URL.createObjectURL(blob);
  memoryUrlCache.set(assetId, previewObjectUrl);
  await writeCachedBlob(assetId, blob);

  onProgress?.(100, '¡Subtítulos en español listos!');

  return {
    mediaUri,
    assetId,
    fileName: safeFileName,
    mimeType,
    byteSize: allBytes.length,
    mediaKind: 'subtitle',
    previewObjectUrl,
  };
}

// ------------------------------------------------------------------
// Resolve media://<assetId> into a cached Blob URL on every Smart TV
// ------------------------------------------------------------------
export async function resolveMediaUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const assetId = extractMediaAssetId(trimmed);
  if (!assetId) return trimmed;

  const inMem = memoryUrlCache.get(assetId);
  if (inMem) return inMem;

  const existingPromise = inflightLoads.get(assetId);
  if (existingPromise) return existingPromise;

  const loader = (async () => {
    try {
      // 1. Check local IndexedDB cache first (0 Firestore reads!)
      const cachedBlob = await readCachedBlob(assetId);
      if (cachedBlob) {
        const objUrl = URL.createObjectURL(cachedBlob);
        memoryUrlCache.set(assetId, objUrl);
        return objUrl;
      }

      // 2. Fetch manifest + exact chunks once from Firestore
      const manifestSnap = await getDoc(doc(db, 'mediaAssets', assetId));
      if (!manifestSnap.exists()) {
        return '';
      }
      const manifest = manifestSnap.data();
      const mimeType = String(manifest.mimeType || 'application/octet-stream');
      const chunkCount = Math.max(1, Math.min(MAX_CHUNKS, Number(manifest.chunkCount || 1)));

      const byteArrays: Uint8Array[] = [];
      let totalLength = 0;
      const BATCH_SIZE = 6;
      for (let start = 0; start < chunkCount; start += BATCH_SIZE) {
        const end = Math.min(start + BATCH_SIZE, chunkCount);
        const batchSnaps = await Promise.all(
          Array.from({ length: end - start }, (_, offsetIdx) =>
            getDoc(doc(db, 'mediaAssets', assetId, 'chunks', makeChunkId(start + offsetIdx)))
          )
        );
        for (const snap of batchSnaps) {
          if (!snap.exists()) {
            return '';
          }
          const rawData = String(snap.data().data || '');
          if (!rawData) return '';
          const decoded = base64ToBytes(rawData);
          byteArrays.push(decoded);
          totalLength += decoded.length;
        }
      }

      const merged = new Uint8Array(totalLength);
      let offset = 0;
      for (const arr of byteArrays) {
        merged.set(arr, offset);
        offset += arr.length;
      }

      const blob = new Blob([merged], { type: mimeType });
      await writeCachedBlob(assetId, blob);

      const objUrl = URL.createObjectURL(blob);
      memoryUrlCache.set(assetId, objUrl);
      return objUrl;
    } catch (error) {
      console.warn('Could not load uploaded ad media:', assetId, error);
      return '';
    } finally {
      inflightLoads.delete(assetId);
    }
  })();

  inflightLoads.set(assetId, loader);
  return loader;
}

export async function deleteUploadedMediaAsset(mediaUri: string): Promise<void> {
  const assetId = extractMediaAssetId(mediaUri);
  if (!assetId) return;

  try {
    const manifestSnap = await getDoc(doc(db, 'mediaAssets', assetId));
    const chunkCount = manifestSnap.exists()
      ? Math.max(1, Math.min(MAX_CHUNKS, Number(manifestSnap.data().chunkCount || 1)))
      : 0;

    for (let i = 0; i < chunkCount; i += 1) {
      await deleteDoc(doc(db, 'mediaAssets', assetId, 'chunks', makeChunkId(i))).catch(() => {});
    }
    if (manifestSnap.exists()) {
      await deleteDoc(doc(db, 'mediaAssets', assetId)).catch(() => {});
    }
  } catch {
    // Best-effort cleanup
  } finally {
    const cachedUrl = memoryUrlCache.get(assetId);
    if (cachedUrl) {
      URL.revokeObjectURL(cachedUrl);
      memoryUrlCache.delete(assetId);
    }
    await removeCachedBlob(assetId);
  }
}

export function useResolvedMediaUrl(rawUrl: string): {
  resolvedUrl: string;
  loading: boolean;
  error: boolean;
} {
  const trimmed = rawUrl.trim();
  const isMedia = isUploadedMediaUri(trimmed);
  const assetId = isMedia ? extractMediaAssetId(trimmed) : null;
  const bundledDirect = !isMedia ? resolveBundledAssetUrl(trimmed) : '';
  const cachedImmediate = assetId ? memoryUrlCache.get(assetId) || '' : bundledDirect;

  const [resolvedUrl, setResolvedUrl] = useState<string>(cachedImmediate);
  const [loading, setLoading] = useState<boolean>(Boolean(isMedia && !cachedImmediate));
  const [error, setError] = useState<boolean>(false);

  useEffect(() => {
    if (!trimmed) {
      setResolvedUrl('');
      setLoading(false);
      setError(false);
      return;
    }

    if (!isMedia) {
      setResolvedUrl(bundledDirect);
      setLoading(false);
      setError(false);
      return;
    }

    const immediate = assetId ? memoryUrlCache.get(assetId) : '';
    if (immediate) {
      setResolvedUrl(immediate);
      setLoading(false);
      setError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);

    resolveMediaUrl(trimmed).then((url) => {
      if (cancelled) return;
      if (url) {
        setResolvedUrl(url);
        setError(false);
      } else {
        setResolvedUrl('');
        setError(true);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [trimmed, isMedia, assetId]);

  return { resolvedUrl, loading, error };
}
