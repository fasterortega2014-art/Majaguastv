import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';

const FIRESTORE_PROJECT_ID = 'ai-studio-applet-webapp-d8fdd';
const FIRESTORE_DATABASE_ID = 'ai-studio-2e8fc9fb-aa44-4a9d-9ab7-181f0d80f776';
const FIRESTORE_RUN_QUERY_URL = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents:runQuery`;

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MAX_HTML_BYTES = 512 * 1024;
const AUTH_CACHE_TTL_MS = 60_000;
const RESOLVE_CACHE_TTL_MS = 45_000;
const MAX_CACHE_ENTRIES = 300;

export interface FootballApiRequest extends IncomingMessage {
  query?: Record<string, unknown>;
}

export interface FootballApiResponse extends ServerResponse {
  status?: (code: number) => FootballApiResponse;
  json?: (body: unknown) => void;
}

interface ResolveResult {
  ok: true;
  directHlsUrl: string | null;
  cleanEmbedUrl: string | null;
  unwrappedUrl: string;
  expiresAt: number;
}

const verifiedTokens = new Map<string, number>();
const resolveCache = new Map<string, ResolveResult>();

function sendJson(
  res: FootballApiResponse,
  statusCode: number,
  body: Record<string, unknown>
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function readQueryParam(req: FootballApiRequest, name: string): string {
  if (req.query && req.query[name] !== undefined) {
    const val = req.query[name];
    if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0] : '';
    return typeof val === 'string' ? val : '';
  }
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    return parsed.searchParams.get(name) || '';
  } catch {
    return '';
  }
}

function readBearerToken(req: FootballApiRequest): string {
  const raw = req.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header || typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+([A-Za-z0-9._\-+/=]{20,4096})$/);
  return match ? match[1] : '';
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped);
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (
      clean === '::' ||
      clean === '::1' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb') ||
      clean.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function parseAndValidatePublicHttpsUrl(rawUrl: string): Promise<URL | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return null;
  }

  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(bareHost)) {
    return isPrivateOrReservedIp(bareHost) ? null : parsed;
  }

  try {
    const records = await dns.lookup(bareHost, { all: true });
    if (!records || records.length === 0) return null;
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

async function verifyFirebaseUserToken(bearerToken: string): Promise<boolean> {
  if (!bearerToken) return false;
  const now = Date.now();
  const tokenHash = crypto.createHash('sha256').update(bearerToken).digest('hex').slice(0, 28);
  const cachedExp = verifiedTokens.get(tokenHash);
  if (cachedExp && cachedExp > now) {
    return true;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const res = await fetch(FIRESTORE_RUN_QUERY_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'channels' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'isActive' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
          limit: 1,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) return false;

    if (verifiedTokens.size >= MAX_CACHE_ENTRIES) {
      for (const [k, exp] of verifiedTokens.entries()) {
        if (exp <= now) verifiedTokens.delete(k);
      }
      if (verifiedTokens.size >= MAX_CACHE_ENTRIES) {
        const firstKey = verifiedTokens.keys().next().value;
        if (firstKey) verifiedTokens.delete(firstKey);
      }
    }
    verifiedTokens.set(tokenHash, now + AUTH_CACHE_TTL_MS);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Safely unwraps Pelota Libre / Eventos wrapper URLs such as:
 * https://futbollibreaqui.org/embed/eventos.html?r=<base64>
 */
function unwrapBase64EmbedParam(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return rawUrl.trim();
    const rParam = parsed.searchParams.get('r') || parsed.searchParams.get('get');
    if (!rParam || rParam.length < 12 || rParam.length > 1024) {
      return parsed.toString();
    }
    const normalized = rParam.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded = Buffer.from(padded, 'base64').toString('utf8').trim();
    if (decoded.startsWith('https://')) {
      const check = new URL(decoded);
      if (check.protocol === 'https:' && !check.username && !check.password) {
        return check.toString();
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

function extractDirectHlsFromHtml(html: string, baseUrl: string): string | null {
  // Normalize JSON-escaped slashes so regex catches https:\/\/.../*.m3u8
  const normalized = html.replace(/\\\//g, '/');
  const candidates = normalized.match(/https:\/\/[^"'\s<>\\]+\.m3u8(?:\?[^"'\s<>\\]*)?/gi) || [];

  for (const raw of candidates) {
    const cleaned = raw.replace(/&amp;/g, '&').trim();
    try {
      const parsed = new URL(cleaned, baseUrl);
      if (parsed.protocol === 'https:' && parsed.hostname && !parsed.hostname.includes('localhost')) {
        return parsed.toString();
      }
    } catch {
      // skip malformed candidate
    }
  }
  return null;
}

function extractNestedIframeSrc(html: string, baseUrl: string): string | null {
  const iframeRegex = /<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = iframeRegex.exec(html)) !== null) {
    const rawSrc = match[1]?.replace(/&amp;/g, '&').trim();
    if (!rawSrc || rawSrc.startsWith('about:') || rawSrc.startsWith('javascript:') || rawSrc.startsWith('data:')) {
      continue;
    }
    const lower = rawSrc.toLowerCase();
    // Skip common ad/tracker/chat iframes
    if (
      lower.includes('doubleclick') ||
      lower.includes('googlesyndication') ||
      lower.includes('analytics') ||
      lower.includes('popads') ||
      lower.includes('monetag') ||
      lower.includes('adsterra') ||
      lower.includes('chatango') ||
      lower.includes('disqus') ||
      lower.includes('t.me/') ||
      lower.includes('twitter.com') ||
      lower.includes('facebook.com/plugins/comments')
    ) {
      continue;
    }
    try {
      const abs = new URL(rawSrc, baseUrl);
      if (abs.protocol === 'https:' && abs.toString() !== baseUrl) {
        return abs.toString();
      }
    } catch {
      // skip malformed iframe src
    }
  }
  return null;
}

async function fetchHtmlSafely(
  initialUrl: URL,
  referer: string,
  maxRedirects = 3
): Promise<{ html: string; finalUrl: string } | null> {
  let current = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7_500);
    let res: Response;
    try {
      res = await fetch(current.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          Referer: referer,
        },
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      const nextUrl = new URL(loc, current).toString();
      const validated = await parseAndValidatePublicHttpsUrl(nextUrl);
      if (!validated) return null;
      current = validated;
      continue;
    }

    if (!res.ok) return null;

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('text/plain') && ct !== '') {
      return null;
    }

    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_HTML_BYTES) return null;

    const text = await res.text();
    if (text.length > MAX_HTML_BYTES) return null;

    return { html: text, finalUrl: current.toString() };
  }

  return null;
}

/**
 * GET /api/football-resolve?url=<encodedEmbedUrl>
 * Authenticated, SSRF-hardened resolver for live football embeds (Pelota Libre, etc.).
 * Unwraps white wrapper pages & ad overlays and extracts the clean direct HTTPS .m3u8
 * stream whenever available so Smart TVs get native Play/Pause and 1-click Unmute!
 */
export async function handleFootballResolve(
  req: FootballApiRequest,
  res: FootballApiResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  const bearerToken = readBearerToken(req);
  const isAuthed = await verifyFirebaseUserToken(bearerToken);
  if (!isAuthed) {
    sendJson(res, 401, { ok: false, error: 'Inicia sesión para reproducir el partido en vivo.' });
    return;
  }

  const rawUrl = readQueryParam(req, 'url').trim();
  if (!rawUrl) {
    sendJson(res, 400, { ok: false, error: 'Indica un enlace de transmisión válido.' });
    return;
  }

  const unwrappedStr = unwrapBase64EmbedParam(rawUrl);
  const unwrappedUrl = await parseAndValidatePublicHttpsUrl(unwrappedStr);
  if (!unwrappedUrl) {
    sendJson(res, 400, { ok: false, error: 'El enlace debe ser una dirección pública HTTPS válida.' });
    return;
  }

  const cacheKey = unwrappedUrl.toString();
  const now = Date.now();
  const cached = resolveCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    sendJson(res, 200, {
      ok: true,
      directHlsUrl: cached.directHlsUrl,
      cleanEmbedUrl: cached.cleanEmbedUrl,
      unwrappedUrl: cached.unwrappedUrl,
    });
    return;
  }

  let currentUrl: URL | null = unwrappedUrl;
  let referer = rawUrl;
  let directHlsUrl: string | null = null;
  let cleanEmbedUrl: string | null = null;

  try {
    // Follow up to 4 nested iframe levels (e.g., futbollibreaqui.org -> canal.php -> 5.php -> direct .m3u8)
    for (let depth = 0; depth < 4 && currentUrl; depth += 1) {
      const page = await fetchHtmlSafely(currentUrl, referer);
      if (!page) break;

      const foundHls = extractDirectHlsFromHtml(page.html, page.finalUrl);
      if (foundHls) {
        const validHls = await parseAndValidatePublicHttpsUrl(foundHls);
        if (validHls) {
          directHlsUrl = validHls.toString();
          cleanEmbedUrl = page.finalUrl;
          break;
        }
      }

      const nextIframe = extractNestedIframeSrc(page.html, page.finalUrl);
      if (!nextIframe) {
        cleanEmbedUrl = page.finalUrl;
        break;
      }
      const validNext = await parseAndValidatePublicHttpsUrl(nextIframe);
      if (!validNext) {
        cleanEmbedUrl = page.finalUrl;
        break;
      }
      referer = page.finalUrl;
      currentUrl = validNext;
      cleanEmbedUrl = validNext.toString();
    }

    const result: ResolveResult = {
      ok: true,
      directHlsUrl,
      cleanEmbedUrl,
      unwrappedUrl: unwrappedUrl.toString(),
      expiresAt: now + RESOLVE_CACHE_TTL_MS,
    };

    if (resolveCache.size >= MAX_CACHE_ENTRIES) {
      for (const [k, v] of resolveCache.entries()) {
        if (v.expiresAt <= now) resolveCache.delete(k);
      }
      if (resolveCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = resolveCache.keys().next().value;
        if (firstKey) resolveCache.delete(firstKey);
      }
    }
    resolveCache.set(cacheKey, result);

    sendJson(res, 200, {
      ok: true,
      directHlsUrl: result.directHlsUrl,
      cleanEmbedUrl: result.cleanEmbedUrl,
      unwrappedUrl: result.unwrappedUrl,
    });
  } catch {
    sendJson(res, 200, {
      ok: true,
      directHlsUrl: null,
      cleanEmbedUrl: null,
      unwrappedUrl: unwrappedUrl.toString(),
    });
  }
}
