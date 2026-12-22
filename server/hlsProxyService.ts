import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';

const FIRESTORE_PROJECT_ID = 'ai-studio-applet-webapp-d8fdd';
const FIRESTORE_DATABASE_ID = 'ai-studio-2e8fc9fb-aa44-4a9d-9ab7-181f0d80f776';
const FIRESTORE_CHANNELS_BASE = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/channels`;

const SAFE_CHANNEL_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 20 * 1024 * 1024;
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 500;
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export interface HlsProxyRequest extends IncomingMessage {
  query?: Record<string, unknown>;
}

export interface HlsProxyResponse extends ServerResponse {
  status?: (code: number) => HlsProxyResponse;
  json?: (body: unknown) => void;
}

interface VerifiedChannelSession {
  allowedOrigins: Set<string>;
  expiresAt: number;
}

const verifiedSessions = new Map<string, VerifiedChannelSession>();
const dnsPublicCache = new Map<string, { isPublic: boolean; expiresAt: number }>();
const DNS_CACHE_TTL_MS = 60_000;
const MAX_DNS_CACHE_ENTRIES = 1000;

function pruneCacheIfNeeded(): void {
  const now = Date.now();
  for (const [key, entry] of verifiedSessions.entries()) {
    if (entry.expiresAt <= now) {
      verifiedSessions.delete(key);
    }
  }
  while (verifiedSessions.size > MAX_CACHE_ENTRIES) {
    const oldestKey = verifiedSessions.keys().next().value;
    if (!oldestKey) break;
    verifiedSessions.delete(oldestKey);
  }
}

function sendJson(res: HlsProxyResponse, statusCode: number, body: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function readQueryParam(req: HlsProxyRequest, name: string): string {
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

function readBearerToken(req: HlsProxyRequest): string {
  const raw = req.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header || typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+([A-Za-z0-9._\-+/=]{20,4096})$/);
  return match ? match[1] : '';
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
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
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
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

async function parseAndValidatePublicStreamUrl(rawUrl: string): Promise<URL | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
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

  // Strip IPv6 brackets for net.isIP check
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(bareHost)) {
    return isPrivateOrReservedIp(bareHost) ? null : parsed;
  }

  // Resolve hostname with short-lived cache so live segments don't stall on repeated DNS lookups
  const now = Date.now();
  const cachedDns = dnsPublicCache.get(bareHost);
  if (cachedDns && cachedDns.expiresAt > now) {
    return cachedDns.isPublic ? parsed : null;
  }

  try {
    const records = await dns.lookup(bareHost, { all: true });
    if (!records || records.length === 0) return null;
    const allPublic = records.every((rec) => !isPrivateOrReservedIp(rec.address));
    if (dnsPublicCache.size >= MAX_DNS_CACHE_ENTRIES) {
      const oldest = dnsPublicCache.keys().next().value;
      if (oldest) dnsPublicCache.delete(oldest);
    }
    dnsPublicCache.set(bareHost, { isPublic: allPublic, expiresAt: now + DNS_CACHE_TTL_MS });
    return allPublic ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeOriginKey(parsed: URL): string {
  const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  return `${parsed.protocol}//${parsed.hostname.toLowerCase()}:${port}`;
}

/**
 * Verifies the caller's Firebase ID token AND confirms that `channelId` exists as a
 * legitimately configured channel in Firestore, returning its allowed origin(s).
 */
async function verifyChannelAuthorization(
  channelId: string,
  bearerToken: string
): Promise<VerifiedChannelSession | null> {
  const tokenHash = crypto.createHash('sha256').update(bearerToken).digest('hex').slice(0, 24);
  const cacheKey = `${channelId}:${tokenHash}`;
  const now = Date.now();

  const cached = verifiedSessions.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_000);
  try {
    const docUrl = `${FIRESTORE_CHANNELS_BASE}/${encodeURIComponent(channelId)}`;
    const res = await fetch(docUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return null;
    }

    const doc = (await res.json()) as {
      fields?: {
        streamUrl?: { stringValue?: string };
      };
    };

    const registeredStreamUrl = doc?.fields?.streamUrl?.stringValue?.trim() || '';
    if (!registeredStreamUrl) return null;

    const parsedRegistered = await parseAndValidatePublicStreamUrl(registeredStreamUrl);
    if (!parsedRegistered) return null;

    const session: VerifiedChannelSession = {
      allowedOrigins: new Set([normalizeOriginKey(parsedRegistered)]),
      expiresAt: now + CACHE_TTL_MS,
    };

    pruneCacheIfNeeded();
    verifiedSessions.set(cacheKey, session);
    return session;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildProxyPath(channelId: string, absoluteTargetUrl: string): string {
  return `/api/hls-proxy?cid=${encodeURIComponent(channelId)}&url=${encodeURIComponent(absoluteTargetUrl)}`;
}

function rewriteHlsManifest(manifestText: string, baseUrl: string, channelId: string): string {
  const lines = manifestText.split(/\r?\n/);
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." attributes inside tags like #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
          try {
            const abs = new URL(rawUri, baseUrl);
            if (abs.protocol === 'http:' || abs.protocol === 'https:') {
              return `URI="${buildProxyPath(channelId, abs.toString())}"`;
            }
          } catch {
            // Keep original if malformed
          }
          return `URI="${rawUri}"`;
        });
      }

      // Rewrite child playlist or segment URL lines
      try {
        const abs = new URL(trimmed, baseUrl);
        if (abs.protocol === 'http:' || abs.protocol === 'https:') {
          return buildProxyPath(channelId, abs.toString());
        }
      } catch {
        // Keep original line if unparseable
      }
      return line;
    })
    .join('\n');
}

async function fetchStreamWithSafeRedirects(
  initialUrl: URL,
  session: VerifiedChannelSession,
  timeoutMs = 14_000,
  maxRedirects = 3
): Promise<{ response: Response; finalUrl: string }> {
  let current = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(current.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: '*/*',
        },
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { response: res, finalUrl: current.toString() };
      }
      const nextRaw = new URL(location, current).toString();
      const nextValidated = await parseAndValidatePublicStreamUrl(nextRaw);
      if (!nextValidated) {
        throw new Error('Redirección de stream hacia una dirección no permitida.');
      }
      // Record validated redirect origin for this verified channel session so subsequent segments succeed
      session.allowedOrigins.add(normalizeOriginKey(nextValidated));
      current = nextValidated;
      continue;
    }

    return { response: res, finalUrl: current.toString() };
  }

  throw new Error('Demasiadas redirecciones al conectar con el servidor de video.');
}

/**
 * GET /api/hls-proxy?cid=<channelId>&url=<encodedStreamOrSegmentUrl>
 * Authenticated, channel-bound, SSRF-hardened HLS relay that allows HTTPS clients
 * (Web, PWA, Android TV) to play HTTP IPTV channels and CORS-restricted HLS streams safely.
 */
export async function handleHlsStreamProxy(
  req: HlsProxyRequest,
  res: HlsProxyResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  const channelId = readQueryParam(req, 'cid').trim();
  const rawUrl = readQueryParam(req, 'url').trim();
  const bearerToken = readBearerToken(req);

  if (!SAFE_CHANNEL_ID_REGEX.test(channelId)) {
    sendJson(res, 400, { ok: false, error: 'Identificador de canal no válido.' });
    return;
  }

  if (!bearerToken) {
    sendJson(res, 401, { ok: false, error: 'Autenticación requerida para reproducir el canal.' });
    return;
  }

  const targetUrl = await parseAndValidatePublicStreamUrl(rawUrl);
  if (!targetUrl) {
    sendJson(res, 400, { ok: false, error: 'URL de transmisión no válida o no permitida.' });
    return;
  }

  const session = await verifyChannelAuthorization(channelId, bearerToken);
  if (!session) {
    sendJson(res, 403, { ok: false, error: 'Sesión no autorizada o canal no encontrado.' });
    return;
  }

  const requestedOrigin = normalizeOriginKey(targetUrl);
  if (!session.allowedOrigins.has(requestedOrigin)) {
    sendJson(res, 403, {
      ok: false,
      error: 'El origen del segmento no coincide con el servidor registrado para este canal.',
    });
    return;
  }

  try {
    const { response, finalUrl } = await fetchStreamWithSafeRedirects(targetUrl, session);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (!response.ok) {
      res.statusCode = response.status >= 400 && response.status < 600 ? response.status : 502;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Upstream IPTV stream unavailable');
      return;
    }

    const upstreamType = (response.headers.get('content-type') || '').toLowerCase();

    // Refuse to proxy active web content (HTML/JS/SVG)
    if (
      upstreamType.includes('text/html') ||
      upstreamType.includes('javascript') ||
      upstreamType.includes('image/svg')
    ) {
      sendJson(res, 502, { ok: false, error: 'El servidor respondió con contenido que no es video.' });
      return;
    }

    const lowerFinal = finalUrl.toLowerCase();
    const isPlaylist =
      lowerFinal.includes('.m3u8') ||
      upstreamType.includes('mpegurl') ||
      upstreamType.includes('m3u8');

    if (isPlaylist) {
      const text = await response.text();
      if (text.length > MAX_MANIFEST_BYTES) {
        sendJson(res, 502, { ok: false, error: 'La lista HLS supera el tamaño permitido.' });
        return;
      }
      const trimmedText = text.trimStart();
      if (!trimmedText.startsWith('#EXTM3U')) {
        sendJson(res, 502, { ok: false, error: 'La respuesta del servidor no es una lista HLS válida.' });
        return;
      }

      // Deduplicate child playlist/segment origins before validating (huge speedup on DVR playlists with 1000+ segments)
      const uniqueCandidateOrigins = new Map<string, string>();
      for (const rawLine of text.split(/\r?\n/)) {
        const cleanLine = rawLine.trim();
        if (!cleanLine || cleanLine.startsWith('#')) continue;
        try {
          const child = new URL(cleanLine, finalUrl);
          if (child.protocol === 'http:' || child.protocol === 'https:') {
            const originKey = normalizeOriginKey(child);
            if (!session.allowedOrigins.has(originKey) && !uniqueCandidateOrigins.has(originKey)) {
              uniqueCandidateOrigins.set(originKey, child.toString());
            }
          }
        } catch {
          // ignore malformed line
        }
      }
      for (const [originKey, sampleUrl] of uniqueCandidateOrigins.entries()) {
        const validChild = await parseAndValidatePublicStreamUrl(sampleUrl);
        if (validChild) {
          session.allowedOrigins.add(originKey);
        }
      }

      const rewritten = rewriteHlsManifest(text, finalUrl, channelId);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.end(rewritten);
      return;
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_SEGMENT_BYTES) {
      sendJson(res, 502, { ok: false, error: 'El segmento de video supera el tamaño permitido.' });
      return;
    }

    let safeContentType = 'application/octet-stream';
    if (upstreamType.includes('mp2t') || lowerFinal.includes('.ts')) {
      safeContentType = 'video/mp2t';
    } else if (upstreamType.includes('mp4') || lowerFinal.includes('.m4s')) {
      safeContentType = 'video/mp4';
    } else if (upstreamType.includes('aac') || lowerFinal.includes('.aac')) {
      safeContentType = 'audio/aac';
    } else if (upstreamType.includes('mpeg') || lowerFinal.includes('.mp3')) {
      safeContentType = 'audio/mpeg';
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', safeContentType);
    if (contentLength > 0) {
      res.setHeader('Content-Length', String(contentLength));
    }

    // Stream segment bytes immediately for lower time-to-first-frame instead of buffering the entire chunk
    if (response.body) {
      const reader = response.body.getReader();
      let sentBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            sentBytes += value.byteLength;
            if (sentBytes > MAX_SEGMENT_BYTES) {
              await reader.cancel();
              res.end();
              return;
            }
            res.write(Buffer.from(value));
          }
        }
        res.end();
      } catch {
        await reader.cancel().catch(() => {});
        if (!res.writableEnded) res.end();
      }
      return;
    }

    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength > MAX_SEGMENT_BYTES) {
      res.end();
      return;
    }
    res.end(Buffer.from(arrayBuf));
  } catch {
    res.statusCode = 502;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Stream relay error');
  }
}
