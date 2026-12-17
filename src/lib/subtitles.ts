import { isUploadedMediaUri, resolveMediaUrl } from './mediaStorage';

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
}

export type SubtitleSize = 'sm' | 'md' | 'lg';

const SUBTITLE_SIZE_KEY = 'majaguas_tv_subtitle_size_v1';

export function readSubtitleSizePref(): SubtitleSize {
  try {
    const val = localStorage.getItem(SUBTITLE_SIZE_KEY);
    if (val === 'sm' || val === 'md' || val === 'lg') return val;
  } catch {
    // ignore
  }
  return 'md';
}

export function writeSubtitleSizePref(size: SubtitleSize): void {
  try {
    localStorage.setItem(SUBTITLE_SIZE_KEY, size);
  } catch {
    // ignore
  }
}

export function decodeSubtitleBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * Safely strips HTML/WebVTT/ASS markup tags and normalizes whitespace.
 * Output is always rendered as plain React text nodes (never raw HTML).
 */
export function stripSubtitleMarkup(raw: string): string {
  return raw
    .replace(/\{\\[^}]*\}/g, '') // ASS/SSA style tags {\an8}, {\i1}
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[^>]+>/g, '') // HTML/VTT tags <i>, <b>, <font>, <c.color>
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function parseTimestamp(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const match = cleaned.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?$/);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millisStr = (match[4] || '0').padEnd(3, '0').slice(0, 3);
  const millis = Number(millisStr);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

function formatVttTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Parses both SubRip (.srt) and WebVTT (.vtt) subtitle text into sorted SubtitleCues.
 */
export function parseSubtitles(rawText: string): SubtitleCue[] {
  const normalized = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  let counter = 0;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;

    // Skip WEBVTT header, NOTE, STYLE, REGION metadata blocks
    const firstUpper = lines[0].trim().toUpperCase();
    if (
      firstUpper.startsWith('WEBVTT') ||
      firstUpper.startsWith('NOTE') ||
      firstUpper.startsWith('STYLE') ||
      firstUpper.startsWith('REGION')
    ) {
      continue;
    }

    const timingIdx = lines.findIndex((line) => line.includes('-->'));
    if (timingIdx === -1) continue;

    const timingLine = lines[timingIdx];
    const [startRaw, endRest] = timingLine.split('-->');
    if (!startRaw || !endRest) continue;

    // End timestamp may be followed by WebVTT cue settings (e.g. "00:01:05.000 line:85%")
    const endRaw = endRest.trim().split(/\s+/)[0] || '';
    const start = parseTimestamp(startRaw);
    const end = parseTimestamp(endRaw);
    if (start === null || end === null || end <= start) continue;

    const rawBody = lines.slice(timingIdx + 1).join('\n');
    const cleanText = stripSubtitleMarkup(rawBody);
    if (!cleanText) continue;

    counter += 1;
    cues.push({
      id: `cue_${counter}`,
      start,
      end,
      text: cleanText,
    });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

export function cuesToWebVtt(cues: SubtitleCue[]): string {
  const parts = ['WEBVTT\n'];
  for (let i = 0; i < cues.length; i += 1) {
    const c = cues[i];
    const cleanText = stripSubtitleMarkup(c.text);
    if (!cleanText) continue;
    parts.push(`${formatVttTimestamp(c.start)} --> ${formatVttTimestamp(c.end)}\n${cleanText}\n`);
  }
  return parts.join('\n');
}

export function findActiveCues(
  cues: SubtitleCue[],
  currentTimeSec: number,
  offsetSec = 0
): SubtitleCue[] {
  if (cues.length === 0) return [];
  const t = currentTimeSec + offsetSec;
  const active: SubtitleCue[] = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (cue.start > t) break;
    if (cue.start <= t && t <= cue.end) {
      active.push(cue);
    }
  }
  return active;
}

export function isSpanishTrackLabel(lang?: string, label?: string): boolean {
  const combined = `${lang || ''} ${label || ''}`.toLowerCase();
  return /\b(es|spa|es-419|es-es|es-mx|es-ve|es-la|spanish|español|espanol|latino|castellano)\b/i.test(
    combined
  );
}

/**
 * Loads and parses subtitles from either:
 *  - media://<assetId> (Firestore Media Store + IndexedDB Smart TV cache)
 *  - local /path/file.vtt
 *  - external https://... (.srt or .vtt), automatically using /api/subtitle-fetch if CORS blocks direct fetch
 */
export async function loadSubtitlesFromUrl(subtitleUrl: string): Promise<SubtitleCue[]> {
  const trimmed = subtitleUrl.trim();
  if (!trimmed) return [];

  if (isUploadedMediaUri(trimmed)) {
    const blobUrl = await resolveMediaUrl(trimmed);
    if (!blobUrl) {
      throw new Error('No se encontró el archivo de subtítulos almacenado.');
    }
    const res = await fetch(blobUrl);
    if (!res.ok) throw new Error('Error al leer los subtítulos guardados.');
    const buf = await res.arrayBuffer();
    return parseSubtitles(decodeSubtitleBuffer(buf));
  }

  // Try direct fetch first (works for local /assets and CORS-enabled CDNs)
  let rawText = '';
  try {
    const directRes = await fetch(trimmed);
    if (directRes.ok) {
      const buf = await directRes.arrayBuffer();
      rawText = decodeSubtitleBuffer(buf);
    }
  } catch {
    // Fall back to server-side CORS-safe proxy below
  }

  if (!rawText && /^https?:\/\//i.test(trimmed)) {
    const proxyRes = await fetch(`/api/subtitle-fetch?url=${encodeURIComponent(trimmed)}`);
    if (!proxyRes.ok) {
      const errBody = await proxyRes.json().catch(() => ({}));
      throw new Error(
        typeof errBody.error === 'string'
          ? errBody.error
          : 'No se pudo descargar el archivo de subtítulos.'
      );
    }
    rawText = await proxyRes.text();
  }

  if (!rawText) {
    throw new Error('No se pudo cargar el archivo de subtítulos.');
  }

  return parseSubtitles(rawText);
}

export async function translateTextsToSpanish(
  texts: string[],
  options?: { sourceLanguage?: string; movieTitle?: string }
): Promise<string[]> {
  if (texts.length === 0) return [];
  const res = await fetch('/api/translate-subtitles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      texts,
      sourceLanguage: options?.sourceLanguage || 'auto',
      movieTitle: options?.movieTitle || '',
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : 'No se pudieron traducir los subtítulos al español.'
    );
  }

  if (!Array.isArray(data.translations)) {
    throw new Error('Respuesta inesperada del traductor de subtítulos.');
  }

  return texts.map((orig, idx) => {
    const t = data.translations[idx];
    return typeof t === 'string' && t.trim() ? t.trim() : orig;
  });
}

/**
 * Translates an entire subtitle file (array of SubtitleCue) into natural Latin American Spanish
 * in clean batches while preserving exact start/end timestamps.
 */
export async function translateCuesToSpanish(
  cues: SubtitleCue[],
  options?: {
    sourceLanguage?: string;
    movieTitle?: string;
    onProgress?: (percent: number, label: string) => void;
  }
): Promise<SubtitleCue[]> {
  if (cues.length === 0) return [];
  const BATCH_SIZE = 45;
  const translated: SubtitleCue[] = [];
  const totalBatches = Math.ceil(cues.length / BATCH_SIZE);

  for (let b = 0; b < totalBatches; b += 1) {
    const startIdx = b * BATCH_SIZE;
    const slice = cues.slice(startIdx, startIdx + BATCH_SIZE);
    const pct = Math.min(95, Math.round((b / totalBatches) * 90) + 5);
    options?.onProgress?.(
      pct,
      `Traduciendo al español (bloque ${b + 1} de ${totalBatches})...`
    );

    const lines = slice.map((c) => c.text);
    const spanishLines = await translateTextsToSpanish(lines, {
      sourceLanguage: options?.sourceLanguage,
      movieTitle: options?.movieTitle,
    });

    for (let i = 0; i < slice.length; i += 1) {
      translated.push({
        ...slice[i],
        text: stripSubtitleMarkup(spanishLines[i] || slice[i].text),
      });
    }
  }

  options?.onProgress?.(100, '¡Subtítulos traducidos al español!');
  return translated;
}
