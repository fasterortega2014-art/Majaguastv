import { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

export const DEFAULT_APK_VERSION = '1.0.6';
export const DEFAULT_INSTALL_NOTE =
  'Activa "Instalar apps desconocidas" para Downloader en los ajustes de tu Smart TV.';
export const PRODUCTION_SHORT_APK_URL = 'https://majaguastv.vercel.app/apk';
export const AFTVNEWS_SHORTENER_URL = 'https://go.aftvnews.com/';

export interface TvDistributionSettings {
  downloaderCode: string;
  apkDownloadUrl: string;
  apkVersion: string;
  installNote: string;
  loadedFromServer: boolean;
}

const STORAGE_KEY = 'majaguas_tv_distribution_cache_v1';
const DIST_DOC_REF = () => doc(db, 'appSettings', 'tvDistribution');

function sanitizeDownloaderCode(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  if (digits.length === 0) return '';
  return digits.length >= 4 ? digits : '';
}

export function isSelfLoopApkUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const currentHost =
      typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const isOwnHost = host === 'majaguastv.vercel.app' || (Boolean(currentHost) && host === currentHost);
    if (!isOwnHost) return false;
    const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    return pathname === '/apk' || pathname === '/descargar' || pathname === '/api/apk-download';
  } catch {
    return false;
  }
}

export function normalizeApkDownloadUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().slice(0, 512);
  if (!trimmed) return '';
  if (isSelfLoopApkUrl(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();

    // Auto-convert Google Drive file links to direct download URLs
    if (host === 'drive.google.com' || host === 'www.drive.google.com' || host === 'docs.google.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const dIdx = parts.indexOf('d');
      const fileId = (dIdx >= 0 && parts[dIdx + 1]) || parsed.searchParams.get('id') || '';
      if (/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
        return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
      }
    }

    // Auto-convert Dropbox links to direct download
    if (host === 'dropbox.com' || host === 'www.dropbox.com') {
      parsed.searchParams.set('dl', '1');
      return parsed.toString();
    }

    return parsed.toString();
  } catch {
    return '';
  }
}

export function getShortApkDisplayHost(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'majaguastv.vercel.app') {
      return 'majaguastv.vercel.app/apk';
    }
  }
  return 'majaguastv.vercel.app/apk';
}

export function getShortApkFullUrl(): string {
  return PRODUCTION_SHORT_APK_URL;
}

function readCachedDistribution(): TvDistributionSettings {
  const fallback: TvDistributionSettings = {
    downloaderCode: '',
    apkDownloadUrl: '',
    apkVersion: DEFAULT_APK_VERSION,
    installNote: DEFAULT_INSTALL_NOTE,
    loadedFromServer: false,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TvDistributionSettings>;
    return {
      downloaderCode:
        typeof parsed.downloaderCode === 'string'
          ? sanitizeDownloaderCode(parsed.downloaderCode)
          : '',
      apkDownloadUrl:
        typeof parsed.apkDownloadUrl === 'string' ? parsed.apkDownloadUrl.trim().slice(0, 512) : '',
      apkVersion:
        typeof parsed.apkVersion === 'string' && parsed.apkVersion.trim()
          ? parsed.apkVersion.trim().slice(0, 24)
          : DEFAULT_APK_VERSION,
      installNote:
        typeof parsed.installNote === 'string'
          ? parsed.installNote.trim().slice(0, 200)
          : DEFAULT_INSTALL_NOTE,
      loadedFromServer: false,
    };
  } catch {
    return fallback;
  }
}

function writeCachedDistribution(settings: TvDistributionSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        downloaderCode: settings.downloaderCode,
        apkDownloadUrl: settings.apkDownloadUrl,
        apkVersion: settings.apkVersion,
        installNote: settings.installNote,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

let currentDist: TvDistributionSettings = readCachedDistribution();
const listeners = new Set<(next: TvDistributionSettings) => void>();
let firestoreUnsub: (() => void) | null = null;
let refCount = 0;

function emitDistribution(next: TvDistributionSettings): void {
  currentDist = next;
  writeCachedDistribution(next);
  listeners.forEach((fn) => fn(next));
}

export function startGlobalTvDistributionSync(): () => void {
  refCount += 1;

  if (!firestoreUnsub) {
    try {
      firestoreUnsub = onSnapshot(
        DIST_DOC_REF(),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            emitDistribution({
              downloaderCode:
                typeof data.downloaderCode === 'string'
                  ? sanitizeDownloaderCode(data.downloaderCode)
                  : '',
              apkDownloadUrl:
                typeof data.apkDownloadUrl === 'string' ? data.apkDownloadUrl.trim().slice(0, 512) : '',
              apkVersion:
                typeof data.apkVersion === 'string' && data.apkVersion.trim()
                  ? data.apkVersion.trim().slice(0, 24)
                  : DEFAULT_APK_VERSION,
              installNote:
                typeof data.installNote === 'string'
                  ? data.installNote.trim().slice(0, 200)
                  : DEFAULT_INSTALL_NOTE,
              loadedFromServer: true,
            });
          } else {
            emitDistribution({ ...currentDist, loadedFromServer: true });
          }
        },
        () => {
          // Graceful fallback to cached config if offline
        }
      );
    } catch {
      // Ignore initialization errors
    }
  }

  return () => {
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0 && firestoreUnsub) {
      firestoreUnsub();
      firestoreUnsub = null;
    }
  };
}

export function useTvDistributionSettings(): TvDistributionSettings {
  const [settings, setSettings] = useState<TvDistributionSettings>(() => currentDist);

  useEffect(() => {
    const stop = startGlobalTvDistributionSync();
    setSettings(currentDist);
    const onUpdate = (next: TvDistributionSettings) => setSettings(next);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
      stop();
    };
  }, []);

  return settings;
}

export async function saveTvDistributionSettings(input: {
  downloaderCode: string;
  apkDownloadUrl: string;
  apkVersion: string;
  installNote?: string;
}): Promise<TvDistributionSettings> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión como administrador para guardar el código Downloader.');
  }

  const rawCodeDigits = input.downloaderCode.replace(/\D/g, '').trim();
  if (rawCodeDigits.length > 0 && (rawCodeDigits.length < 4 || rawCodeDigits.length > 12)) {
    throw new Error('El código Downloader debe tener entre 4 y 12 dígitos numéricos (ej. 482910).');
  }

  const rawUrl = input.apkDownloadUrl.trim();
  let normalizedUrl = '';
  if (rawUrl.length > 0) {
    if (isSelfLoopApkUrl(rawUrl)) {
      throw new Error(
        'No pegues majaguastv.vercel.app/apk en este campo (causa redirección infinita). Pega el enlace real del archivo .apk desde GitHub Releases o Google Drive, o déjalo vacío para usar el Release automático.'
      );
    }
    normalizedUrl = normalizeApkDownloadUrl(rawUrl);
    if (!normalizedUrl) {
      throw new Error('El enlace del APK debe comenzar con https:// y ser una URL válida.');
    }
  }

  const cleanVersion = input.apkVersion.trim().slice(0, 24) || DEFAULT_APK_VERSION;
  const cleanNote = (input.installNote ?? currentDist.installNote).trim().slice(0, 200);

  await setDoc(DIST_DOC_REF(), {
    downloaderCode: rawCodeDigits,
    apkDownloadUrl: normalizedUrl,
    apkVersion: cleanVersion,
    installNote: cleanNote,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });

  const next: TvDistributionSettings = {
    downloaderCode: rawCodeDigits,
    apkDownloadUrl: normalizedUrl,
    apkVersion: cleanVersion,
    installNote: cleanNote,
    loadedFromServer: true,
  };
  emitDistribution(next);
  return next;
}

export function buildWhatsAppInstallMessage(settings: TvDistributionSettings): string {
  const shortHost = getShortApkDisplayHost();
  const lines = [
    '📺 *Cómo instalar MAJAGUAS.NET16 TV en tu Smart TV (Android TV / Google TV / Fire TV)*',
    '',
    '1️⃣ Abre Google Play o Amazon Appstore en tu TV y descarga la app *Downloader* (ícono naranja).',
    '2️⃣ Abre *Downloader*, toca la barra central y escribe:',
  ];

  if (settings.downloaderCode) {
    lines.push(`   🔢 *Código Downloader:* ${settings.downloaderCode}`);
    lines.push(`   (O el enlace corto: ${shortHost})`);
  } else {
    lines.push(`   🔗 *Enlace corto:* ${shortHost}`);
  }

  lines.push(
    '3️⃣ Presiona *Go* y espera a que descargue *MAJAGUAS.NET16 TV*.',
    '4️⃣ Toca *Instalar* (si te pide permiso, activa *Instalar apps desconocidas* para Downloader).',
    '',
    `Versión actual: v${settings.apkVersion} · Majaguas.net16 C.A`
  );

  return lines.join('\n');
}
