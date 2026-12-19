import type { MinimalApiRequest, MinimalApiResponse } from './subtitleService.ts';

const GDRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const MAX_RANGE_CHUNK_BYTES = 2_621_440; // 2.5 MB per ranged chunk (safe for Express & Vercel serverless)
const FETCH_TIMEOUT_MS = 12_000;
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

function buildConfirmedDownloadUrl(fileId: string, html: string): string | null {
  // Parse hidden input fields from Google Drive's large-file virus-scan confirmation form
  const uuidMatch = html.match(/name=["']uuid["']\s+value=["']([a-zA-Z0-9_-]{8,120})["']/i);
  const confirmMatch = html.match(/name=["']confirm["']\s+value=["']([a-zA-Z0-9_-]{1,40})["']/i);
  const atMatch = html.match(/name=["']at["']\s+value=["']([a-zA-Z0-9_:-]{6,160})["']/i);

  if (!uuidMatch && !confirmMatch) {
    return null;
  }

  const params = new URLSearchParams();
  params.set('id', fileId);
  params.set('export', 'download');
  params.set('confirm', confirmMatch?.[1] || 't');
  if (uuidMatch?.[1]) params.set('uuid', uuidMatch[1]);
  if (atMatch?.[1]) params.set('at', atMatch[1]);

  return `https://drive.usercontent.google.com/download?${params.toString()}`;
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

async function fetchDriveRange(
  startUrl: string,
  rangeHeader: string
): Promise<Response> {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= 4; hop += 1) {
    if (!isAllowedGoogleDownloadUrl(currentUrl)) {
      throw new Error('Blocked non-allowlisted upstream host');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Range: rangeHeader,
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return response;
      }
      const nextUrl = new URL(location, currentUrl).toString();
      if (!isAllowedGoogleDownloadUrl(nextUrl)) {
        throw new Error('Blocked non-allowlisted redirect target');
      }
      currentUrl = nextUrl;
      continue;
    }

    return response;
  }

  throw new Error('Too many upstream redirects');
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
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    res.status(429).json({ error: 'Too many requests' });
    return;
  }

  const rawId = typeof req.query?.id === 'string' ? req.query.id.trim() : '';
  if (!GDRIVE_FILE_ID_REGEX.test(rawId)) {
    res.status(400).json({ error: 'Invalid Google Drive file id' });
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
    let upstream = await fetchDriveRange(targetUrl, boundedRange);

    if (upstream.url && !isAllowedGoogleDownloadUrl(upstream.url)) {
      res.status(502).json({ error: 'Unexpected upstream redirect host' });
      return;
    }

    const firstContentType = (upstream.headers.get('content-type') || '').toLowerCase();

    // If Google Drive returns its large-file confirmation HTML page, extract the confirm/uuid tokens once
    if (firstContentType.includes('text/html')) {
      const htmlText = (await upstream.text()).slice(0, 120_000);
      const confirmedUrl = buildConfirmedDownloadUrl(rawId, htmlText);
      if (!confirmedUrl || !isAllowedGoogleDownloadUrl(confirmedUrl)) {
        resolvedTargetCache.delete(rawId);
        res.status(502).json({
          error: 'Google Drive did not return a playable direct video stream for this file.',
        });
        return;
      }

      targetUrl = confirmedUrl;
      upstream = await fetchDriveRange(targetUrl, boundedRange);

      if (upstream.url && !isAllowedGoogleDownloadUrl(upstream.url)) {
        res.status(502).json({ error: 'Unexpected upstream redirect host' });
        return;
      }
    }

    const finalContentType = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!upstream.ok && upstream.status !== 206) {
      resolvedTargetCache.delete(rawId);
      res.status(502).json({ error: `Upstream status ${upstream.status}` });
      return;
    }

    if (finalContentType.includes('text/html')) {
      resolvedTargetCache.delete(rawId);
      res.status(502).json({ error: 'File requires interactive Google Drive preview' });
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

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength > MAX_RANGE_CHUNK_BYTES + 65_536) {
      res.status(502).json({ error: 'Upstream ignored Range bounds' });
      return;
    }

    const chunkBuffer = Buffer.from(arrayBuf);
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

    if (req.method === 'HEAD') {
      res.status(statusCode);
      if (typeof res.end === 'function') {
        res.end();
      } else {
        res.send('');
      }
      return;
    }

    res.status(statusCode).send(chunkBuffer);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    res.status(isAbort ? 504 : 502).json({
      error: isAbort ? 'Google Drive stream timeout' : 'Failed to fetch Google Drive video stream',
    });
  }
}
