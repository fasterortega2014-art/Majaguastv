export interface MinimalApiRequest {
  method?: string;
  url?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface MinimalApiResponse {
  statusCode?: number;
  status?(code: number): MinimalApiResponse;
  setHeader(name: string, value: string): void;
  json?(body: unknown): void;
  send?(body: unknown): void;
  end?(chunk?: unknown): void;
}

const GDRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const MAX_RANGE_CHUNK_BYTES = 2_621_440; // 2.5 MB per ranged chunk (safe for Express & Vercel serverless 4.5 MB limit)
const MAX_UPSTREAM_READ_BYTES = MAX_RANGE_CHUNK_BYTES + 65_536;
const FETCH_TIMEOUT_MS = 14_000;
const RESOLVED_CACHE_TTL_MS = 8 * 60_000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 180; // Range requests during movie streaming can fire several times per minute

const ALLOWED_DRIVE_HOSTS = new Set([
  'drive.usercontent.google.com',
  'drive.google.com',
  'docs.google.com',
]);

interface CachedDriveTarget {
  url: string;
  expiresAt: number;
}

const resolvedTargetCache = new Map<string, CachedDriveTarget>();
const rateBuckets = new Map<string, number[]>();

function sendJsonResponse(res: MinimalApiResponse, statusCode: number, body: Record<string, unknown>): void {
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

function sendBinaryResponse(res: MinimalApiResponse, statusCode: number, chunk: Buffer, isHead: boolean): void {
  if (isHead) {
    if (typeof res.status === 'function') {
      res.status(statusCode);
    } else {
      res.statusCode = statusCode;
    }
    if (typeof res.end === 'function') {
      res.end();
    } else if (typeof res.send === 'function') {
      res.send('');
    }
    return;
  }
  if (typeof res.status === 'function' && typeof res.send === 'function') {
    const target = res.status(statusCode);
    if (typeof target.send === 'function') {
      target.send(chunk);
      return;
    }
  }
  res.statusCode = statusCode;
  if (typeof res.end === 'function') {
    res.end(chunk);
  }
}

function readQueryParam(req: MinimalApiRequest, key: string): string {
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

function getClientIp(req: MinimalApiRequest): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(ip) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQ) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.length === 0 || now - list[list.length - 1] >= RATE_WINDOW_MS) {
        rateBuckets.delete(k);
      }
    }
  }
  return false;
}

function isAllowedGoogleDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWED_DRIVE_HOSTS.has(host) ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.googlevideo.com')
    );
  } catch {
    return false;
  }
}

function extractHtmlAttribute(tag: string, attrName: string): string | null {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(regex);
  if (!match) return null;
  return (match[1] ?? match[2] ?? match[3] ?? '').replace(/&amp;/g, '&').trim();
}

function buildConfirmedDownloadUrl(fileId: string, html: string): string | null {
  // 1. Parse all <input> tags in any attribute order (handles confirm, uuid, at, export, id)
  const params = new Map<string, string>();
  const inputTags = html.match(/<input\b[^>]*>/gi) || [];
  for (const tag of inputTags) {
    const name = extractHtmlAttribute(tag, 'name')?.toLowerCase();
    const value = extractHtmlAttribute(tag, 'value');
    if (
      name &&
      value &&
      (name === 'uuid' || name === 'confirm' || name === 'at' || name === 'id' || name === 'export')
    ) {
      if (/^[a-zA-Z0-9_:-]{1,200}$/.test(value)) {
        params.set(name, value);
      }
    }
  }

  // Extract form action if present and allowlisted
  let baseUrl = 'https://drive.usercontent.google.com/download';
  const formMatch = html.match(/<form\b[^>]*id=["']download-form["'][^>]*>/i) || html.match(/<form\b[^>]*>/i);
  if (formMatch) {
    const action = extractHtmlAttribute(formMatch[0], 'action');
    if (action && isAllowedGoogleDownloadUrl(action)) {
      baseUrl = action.split('?')[0];
    }
  }

  if (params.has('uuid') || params.has('confirm')) {
    const query = new URLSearchParams();
    query.set('id', fileId);
    query.set('export', params.get('export') || 'download');
    query.set('confirm', params.get('confirm') || 't');
    const uuid = params.get('uuid');
    if (uuid) query.set('uuid', uuid);
    const at = params.get('at');
    if (at) query.set('at', at);
    return `${baseUrl}?${query.toString()}`;
  }

  // 2. Fallback: parse legacy <a id="uc-download-link" href="...">
  const linkMatch = html.match(/<a\b[^>]*id=["']uc-download-link["'][^>]*>/i);
  if (linkMatch) {
    const href = extractHtmlAttribute(linkMatch[0], 'href');
    if (href) {
      try {
        const resolved = new URL(href, 'https://drive.google.com').toString();
        if (isAllowedGoogleDownloadUrl(resolved)) {
          return resolved;
        }
      } catch {
        // Ignore malformed href
      }
    }
  }

  return null;
}

function parseBoundedRange(rangeHeader: string | undefined): { start: number; end: number } {
  const defaultEnd = MAX_RANGE_CHUNK_BYTES - 1;
  if (!rangeHeader) {
    return { start: 0, end: defaultEnd };
  }
  const match = rangeHeader.trim().match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) {
    return { start: 0, end: defaultEnd };
  }
  const start = Math.max(0, Number.parseInt(match[1], 10) || 0);
  const requestedEnd = match[2] ? Number.parseInt(match[2], 10) : start + MAX_RANGE_CHUNK_BYTES - 1;
  const maxAllowedEnd = start + MAX_RANGE_CHUNK_BYTES - 1;
  const end =
    Number.isFinite(requestedEnd) && requestedEnd >= start
      ? Math.min(requestedEnd, maxAllowedEnd)
      : maxAllowedEnd;
  return { start, end };
}

function extractSafeCookieHeader(headers: Headers): string {
  const setCookies =
    typeof (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === 'function'
      ? (headers as Headers & { getSetCookie: () => string[] }).getSetCookie()
      : [];
  if (setCookies.length === 0) {
    const single = headers.get('set-cookie');
    if (single) setCookies.push(single);
  }
  const pairs: string[] = [];
  for (const raw of setCookies) {
    const pair = raw.split(';')[0]?.trim();
    if (pair && pair.includes('=') && pair.length < 240) {
      pairs.push(pair);
    }
  }
  return pairs.slice(0, 8).join('; ');
}

async function fetchDriveRange(
  startUrl: string,
  rangeHeader: string,
  cookieHeader?: string
): Promise<{ response: Response; cookies: string }> {
  let currentUrl = startUrl;
  let cookies = cookieHeader || '';
  for (let hop = 0; hop <= 4; hop += 1) {
    if (!isAllowedGoogleDownloadUrl(currentUrl)) {
      throw new Error('Blocked non-allowlisted upstream host');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let response: Response;
    try {
      const reqHeaders: Record<string, string> = {
        Range: rangeHeader,
        'Accept-Encoding': 'identity',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      };
      if (cookies) {
        reqHeaders.Cookie = cookies;
      }
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: reqHeaders,
      });
    } finally {
      clearTimeout(timer);
    }

    const nextCookies = extractSafeCookieHeader(response.headers);
    if (nextCookies) {
      cookies = cookies ? `${cookies}; ${nextCookies}` : nextCookies;
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, cookies };
      }
      const nextUrl = new URL(location, currentUrl).toString();
      if (!isAllowedGoogleDownloadUrl(nextUrl)) {
        throw new Error('Blocked non-allowlisted redirect target');
      }
      currentUrl = nextUrl;
      continue;
    }

    return { response, cookies };
  }

  throw new Error('Too many upstream redirects');
}

async function readBoundedBuffer(response: Response, maxBytes: number): Promise<Buffer | null> {
  const reader = response.body?.getReader();
  if (!reader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) return null;
    return Buffer.from(ab);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore if already released/cancelled
    }
  }
  return Buffer.concat(chunks, total);
}

/**
 * Streams a public Google Drive video file directly to HTML5 <video> using bounded
 * HTTP 206 Partial Content chunks. Strictly accepts only a validated Google Drive
 * fileId (never arbitrary URLs), blocking SSRF and external redirects.
 */
export async function handleGoogleDriveStream(
  req: MinimalApiRequest,
  res: MinimalApiResponse
): Promise<void> {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJsonResponse(res, 405, { error: 'Method not allowed' });
    return;
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    sendJsonResponse(res, 429, { error: 'Too many requests' });
    return;
  }

  const rawId = readQueryParam(req, 'id').trim();
  if (!GDRIVE_FILE_ID_REGEX.test(rawId)) {
    sendJsonResponse(res, 400, { error: 'Invalid Google Drive file id' });
    return;
  }

  const rawRangeHeader =
    typeof req.headers?.range === 'string'
      ? req.headers.range
      : Array.isArray(req.headers?.range)
        ? req.headers.range[0]
        : undefined;
  const { start, end } = parseBoundedRange(rawRangeHeader);
  const boundedRange = `bytes=${start}-${end}`;

  const now = Date.now();
  const cached = resolvedTargetCache.get(rawId);
  let targetUrl =
    cached && cached.expiresAt > now && isAllowedGoogleDownloadUrl(cached.url)
      ? cached.url
      : `https://drive.usercontent.google.com/download?id=${encodeURIComponent(rawId)}&export=download&confirm=t`;

  try {
    let fetchResult = await fetchDriveRange(targetUrl, boundedRange);
    let upstream = fetchResult.response;

    if (upstream.url && !isAllowedGoogleDownloadUrl(upstream.url)) {
      sendJsonResponse(res, 502, { error: 'Unexpected upstream redirect host' });
      return;
    }

    const firstContentType = (upstream.headers.get('content-type') || '').toLowerCase();

    // If Google Drive returns its large-file confirmation HTML page, extract tokens in any attribute order
    if (firstContentType.includes('text/html')) {
      const htmlBuf = await readBoundedBuffer(upstream, 256_000);
      const htmlText = htmlBuf ? htmlBuf.toString('utf-8') : '';
      const confirmedUrl = buildConfirmedDownloadUrl(rawId, htmlText);
      if (!confirmedUrl || !isAllowedGoogleDownloadUrl(confirmedUrl)) {
        resolvedTargetCache.delete(rawId);
        sendJsonResponse(res, 502, {
          error: 'Google Drive did not return a playable direct video stream for this file.',
        });
        return;
      }

      targetUrl = confirmedUrl;
      fetchResult = await fetchDriveRange(targetUrl, boundedRange, fetchResult.cookies);
      upstream = fetchResult.response;

      if (upstream.url && !isAllowedGoogleDownloadUrl(upstream.url)) {
        sendJsonResponse(res, 502, { error: 'Unexpected upstream redirect host' });
        return;
      }
    }

    const finalContentType = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!upstream.ok && upstream.status !== 206) {
      resolvedTargetCache.delete(rawId);
      sendJsonResponse(res, 502, { error: `Upstream status ${upstream.status}` });
      return;
    }

    if (finalContentType.includes('text/html')) {
      resolvedTargetCache.delete(rawId);
      sendJsonResponse(res, 502, { error: 'File requires interactive Google Drive preview' });
      return;
    }

    // Read chunk with hard streaming cap so an ignored Range header can never OOM the function
    const chunkBuffer = await readBoundedBuffer(upstream, MAX_UPSTREAM_READ_BYTES);
    if (!chunkBuffer) {
      sendJsonResponse(res, 502, { error: 'Upstream ignored Range bounds' });
      return;
    }

    // Cache verified direct download URL briefly to speed up subsequent range chunks
    if (resolvedTargetCache.size > 200) {
      resolvedTargetCache.clear();
    }
    resolvedTargetCache.set(rawId, {
      url: targetUrl,
      expiresAt: Date.now() + RESOLVED_CACHE_TTL_MS,
    });

    const outContentType =
      finalContentType.startsWith('video/') || finalContentType.startsWith('audio/')
        ? finalContentType
        : 'video/mp4';

    const contentRange = upstream.headers.get('content-range');
    const statusCode = upstream.status === 206 && contentRange ? 206 : 200;

    res.setHeader('Content-Type', outContentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(chunkBuffer.byteLength));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (contentRange && statusCode === 206) {
      res.setHeader('Content-Range', contentRange);
    }

    sendBinaryResponse(res, statusCode, chunkBuffer, req.method === 'HEAD');
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    sendJsonResponse(res, isAbort ? 504 : 502, {
      error: isAbort ? 'Google Drive stream timeout' : 'Failed to fetch Google Drive video stream',
    });
  }
}
