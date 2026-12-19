import net from 'node:net';

export interface ApkApiRequest {
  method?: string;
  url?: string;
  query?: Record<string, unknown>;
  headers?: Record<string, string | string[] | undefined>;
}

export interface ApkApiResponse {
  statusCode?: number;
  status?(code: number): ApkApiResponse;
  setHeader(name: string, value: string): void;
  json?(body: unknown): void;
  send?(body: unknown): void;
  end?(chunk?: unknown): void;
}

const FIRESTORE_PROJECT_ID = 'ai-studio-applet-webapp-d8fdd';
const FIRESTORE_DATABASE_ID = 'ai-studio-2e8fc9fb-aa44-4a9d-9ab7-181f0d80f776';
const FIRESTORE_DOC_URL = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/appSettings/tvDistribution`;
const FETCH_TIMEOUT_MS = 7_000;
const CACHE_TTL_MS = 30_000;

interface PublicTvDistData {
  downloaderCode: string;
  apkDownloadUrl: string;
  apkVersion: string;
  installNote: string;
}

let cachedDoc: { data: PublicTvDistData; expiresAt: number } | null = null;

function isPrivateIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    return (
      clean === '::' ||
      clean === '::1' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb') ||
      clean.startsWith('ff')
    );
  }
  return false;
}

function normalizeAndValidateHttpsApkUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      (net.isIP(host) && isPrivateIp(host))
    ) {
      return null;
    }

    // Auto-convert Google Drive file share links to direct APK download links for AFTVnews Downloader
    if (host === 'drive.google.com' || host === 'www.drive.google.com' || host === 'docs.google.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const dIdx = parts.indexOf('d');
      const fileId = (dIdx >= 0 && parts[dIdx + 1]) || parsed.searchParams.get('id') || '';
      if (/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
        return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
      }
    }

    // Auto-convert Dropbox share links (?dl=0 -> ?dl=1) for direct download
    if (host === 'dropbox.com' || host === 'www.dropbox.com') {
      parsed.searchParams.set('dl', '1');
      return parsed.toString();
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

async function loadPublicTvDistribution(): Promise<PublicTvDistData> {
  const now = Date.now();
  if (cachedDoc && cachedDoc.expiresAt > now) {
    return cachedDoc.data;
  }

  const fallback: PublicTvDistData = {
    downloaderCode: '',
    apkDownloadUrl: '',
    apkVersion: '1.0.6',
    installNote: '',
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(FIRESTORE_DOC_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return fallback;
    }

    const payload = (await response.json()) as {
      fields?: Record<string, { stringValue?: string }>;
    };
    const fields = payload.fields || {};
    const data: PublicTvDistData = {
      downloaderCode: String(fields.downloaderCode?.stringValue || '').trim().slice(0, 16),
      apkDownloadUrl: String(fields.apkDownloadUrl?.stringValue || '').trim().slice(0, 512),
      apkVersion: String(fields.apkVersion?.stringValue || '1.0.6').trim().slice(0, 24) || '1.0.6',
      installNote: String(fields.installNote?.stringValue || '').trim().slice(0, 200),
    };

    cachedDoc = {
      data,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    return data;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

function readQueryParam(req: ApkApiRequest, key: string): string {
  if (req.query && req.query[key] !== undefined) {
    const val = req.query[key];
    if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0] : '';
    if (typeof val === 'string') return val;
  }
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    return parsed.searchParams.get(key) || '';
  } catch {
    return '';
  }
}

function sendJson(res: ApkApiResponse, statusCode: number, body: Record<string, unknown>): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const target = res.status(statusCode);
    if (typeof target.json === 'function') {
      target.json(body);
      return;
    }
  }
  res.statusCode = statusCode;
  if (typeof res.end === 'function') {
    res.end(JSON.stringify(body));
  } else if (typeof res.send === 'function') {
    res.send(JSON.stringify(body));
  }
}

function sendRedirect(res: ApkApiResponse, location: string): void {
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (typeof res.status === 'function') {
    res.status(302);
  } else {
    res.statusCode = 302;
  }
  if (typeof res.end === 'function') {
    res.end();
  } else if (typeof res.send === 'function') {
    res.send('');
  }
}

/**
 * Permanent short download endpoint (/apk -> /api/apk-download) designed specifically for
 * AFTVnews Downloader on Android TV, Google TV, Fire TV Stick, and TV Boxes.
 * Redirects straight to the admin-configured public HTTPS APK file (e.g. GitHub Release latest).
 */
export async function handleApkDownload(req: ApkApiRequest, res: ApkApiResponse): Promise<void> {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const dist = await loadPublicTvDistribution();
  const safeApkUrl = normalizeAndValidateHttpsApkUrl(dist.apkDownloadUrl);

  if (readQueryParam(req, 'format') === 'json') {
    sendJson(res, 200, {
      ok: true,
      configured: Boolean(safeApkUrl),
      downloaderCode: dist.downloaderCode,
      apkVersion: dist.apkVersion,
      shortUrl: 'https://majaguastv.vercel.app/apk',
    });
    return;
  }

  if (safeApkUrl) {
    sendRedirect(res, safeApkUrl);
    return;
  }

  // If admin hasn't linked the APK file URL yet, guide the TV/browser to the in-app Downloader screen
  sendRedirect(res, '/?instalar-tv=1');
}
