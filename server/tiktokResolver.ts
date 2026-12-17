import type { IncomingMessage, ServerResponse } from 'node:http';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const TIKTOK_WEB_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const TIKTOK_CDN_SUFFIXES = [
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'tiktokcdn-in.com',
  'tiktokcdn-jp.com',
  'ttwstatic.com',
  'ibytedtos.com',
  'byteoversea.com',
  'muscdn.com',
  'tiktokv.com',
];

const SAFE_USERNAME_REGEX = /^[a-zA-Z0-9._]{1,40}$/;
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 16 * 1024 * 1024;

export interface MinimalApiRequest extends IncomingMessage {
  query?: Record<string, unknown>;
}

export interface MinimalApiResponse extends ServerResponse {
  status?: (code: number) => MinimalApiResponse;
  json?: (body: unknown) => void;
}

function sendJson(res: MinimalApiResponse, statusCode: number, body: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function readQueryParam(req: MinimalApiRequest, name: string): string {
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

function isIpOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.includes(':')
  ) {
    return true;
  }
  // Reject IPv4 literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) {
    return true;
  }
  return false;
}

export function isAllowedTikTokUrl(rawUrl: string, mode: 'web' | 'cdn'): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;

    const host = parsed.hostname.toLowerCase();
    if (!host || isIpOrPrivateHost(host)) return null;

    if (mode === 'web') {
      return TIKTOK_WEB_HOSTS.has(host) ? parsed : null;
    }

    const allowedCdn = TIKTOK_CDN_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
    return allowedCdn ? parsed : null;
  } catch {
    return null;
  }
}

async function safeFetchAllowlisted(
  initialUrl: string,
  mode: 'web' | 'cdn',
  headers: Record<string, string>,
  timeoutMs = 10_000,
  maxRedirects = 3
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const valid = isAllowedTikTokUrl(currentUrl, mode);
    if (!valid) {
      throw new Error('URL no permitida por la lista segura de TikTok.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(valid.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { response: res, finalUrl: valid.toString() };
      }
      const nextUrl = new URL(location, valid).toString();
      if (!isAllowedTikTokUrl(nextUrl, mode)) {
        throw new Error('Redirección fuera de dominios oficiales de TikTok bloqueada.');
      }
      currentUrl = nextUrl;
      continue;
    }

    return { response: res, finalUrl: valid.toString() };
  }

  throw new Error('Demasiadas redirecciones al conectar con TikTok.');
}

async function extractUsernameFromInput(rawInput: string): Promise<string | null> {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Direct handle: @usuario or usuario
  const handleCandidate = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  if (!trimmed.includes('://') && !trimmed.includes('/') && SAFE_USERNAME_REGEX.test(handleCandidate)) {
    return handleCandidate;
  }

  const parsed = isAllowedTikTokUrl(trimmed, 'web');
  if (!parsed) return null;

  // Standard profile/live path: /@username or /@username/live
  const directMatch = parsed.pathname.match(/\/@([a-zA-Z0-9._]{1,40})(?:\/|$)/);
  if (directMatch?.[1] && SAFE_USERNAME_REGEX.test(directMatch[1])) {
    return directMatch[1];
  }

  // Short link (vm.tiktok.com / vt.tiktok.com / share link) -> follow allowlisted redirect
  try {
    const { finalUrl } = await safeFetchAllowlisted(
      parsed.toString(),
      'web',
      {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
      8_000,
      3
    );
    const resolvedParsed = isAllowedTikTokUrl(finalUrl, 'web');
    if (resolvedParsed) {
      const redirectedMatch = resolvedParsed.pathname.match(/\/@([a-zA-Z0-9._]{1,40})(?:\/|$)/);
      if (redirectedMatch?.[1] && SAFE_USERNAME_REGEX.test(redirectedMatch[1])) {
        return redirectedMatch[1];
      }
    }
  } catch {
    return null;
  }

  return null;
}

function pickBestHlsFromStreamData(rawStreamData: unknown): string | null {
  if (typeof rawStreamData !== 'string' || !rawStreamData.trim()) return null;

  try {
    const parsed = JSON.parse(rawStreamData) as {
      data?: Record<string, { main?: { hls?: string }; backup?: { hls?: string } }>;
    };
    const tiers = parsed?.data;
    if (!tiers || typeof tiers !== 'object') return null;

    // Prefer HD / SD / Origin for reliable smooth Smart TV playback
    const priority = ['hd', 'sd', 'origin', 'uhd', 'ld'];
    for (const key of priority) {
      const candidate = tiers[key]?.main?.hls || tiers[key]?.backup?.hls || '';
      if (candidate && isAllowedTikTokUrl(candidate, 'cdn')) {
        return candidate;
      }
    }

    for (const tier of Object.values(tiers)) {
      const candidate = tier?.main?.hls || tier?.backup?.hls || '';
      if (candidate && isAllowedTikTokUrl(candidate, 'cdn')) {
        return candidate;
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * GET /api/tiktok-live?url=https://www.tiktok.com/@usuario/live
 * Resolves a public TikTok Live URL into an in-app playable HLS (.m3u8) proxy URL.
 */
export async function handleTikTokLiveRequest(
  req: MinimalApiRequest,
  res: MinimalApiResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  const rawUrl = readQueryParam(req, 'url') || readQueryParam(req, 'username');
  if (!rawUrl || rawUrl.length > 512) {
    sendJson(res, 400, { ok: false, error: 'Proporciona un enlace o usuario válido de TikTok Live.' });
    return;
  }

  const username = await extractUsernameFromInput(rawUrl);
  if (!username) {
    sendJson(res, 400, {
      ok: false,
      error: 'No se encontró un usuario válido de TikTok en ese enlace (usa https://www.tiktok.com/@usuario/live).',
    });
    return;
  }

  try {
    const apiUrl = `https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${encodeURIComponent(
      username
    )}`;

    const { response } = await safeFetchAllowlisted(
      apiUrl,
      'web',
      {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        Referer: `https://www.tiktok.com/@${encodeURIComponent(username)}/live`,
      },
      10_000,
      2
    );

    if (!response.ok) {
      sendJson(res, 502, {
        ok: false,
        username,
        error: `TikTok respondió con estado ${response.status}. Intenta de nuevo en unos segundos.`,
      });
      return;
    }

    const payload = (await response.json()) as {
      data?: {
        user?: {
          nickname?: string;
          uniqueId?: string;
          avatarLarger?: string;
          status?: number;
          roomId?: string;
        };
        liveRoom?: {
          title?: string;
          status?: number;
          coverUrl?: string;
          liveRoomStats?: { userCount?: number };
          streamData?: { pull_data?: { stream_data?: string } };
          hevcStreamData?: { pull_data?: { stream_data?: string } };
        };
      };
    };

    const user = payload?.data?.user;
    const liveRoom = payload?.data?.liveRoom;
    if (!user && !liveRoom) {
      sendJson(res, 404, {
        ok: false,
        username,
        isLive: false,
        error: `No se encontró la sala en vivo de @${username}.`,
      });
      return;
    }

    const roomStatus = Number(liveRoom?.status ?? user?.status ?? 0);
    // TikTok Live API: status === 2 means LIVE NOW; status === 4 means OFFLINE / ENDED
    const isLive = roomStatus === 2;
    const hlsUrl =
      pickBestHlsFromStreamData(liveRoom?.streamData?.pull_data?.stream_data) ||
      pickBestHlsFromStreamData(liveRoom?.hevcStreamData?.pull_data?.stream_data);

    const safeHls = isLive && hlsUrl ? hlsUrl : null;

    sendJson(res, 200, {
      ok: true,
      username: user?.uniqueId || username,
      nickname: user?.nickname || `@${username}`,
      title: liveRoom?.title || `Transmisión en Vivo · @${username}`,
      isLive: Boolean(safeHls),
      roomStatus,
      viewerCount: Number(liveRoom?.liveRoomStats?.userCount || 0),
      coverUrl: liveRoom?.coverUrl || user?.avatarLarger || '',
      proxyHlsUrl: safeHls ? `/api/tiktok-stream?url=${encodeURIComponent(safeHls)}` : null,
    });
  } catch (err) {
    sendJson(res, 502, {
      ok: false,
      username,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo consultar la transmisión en vivo de TikTok.',
    });
  }
}

function rewritePlaylistUrls(manifestText: string, baseUrl: string): string {
  const lines = manifestText.split(/\r?\n/);
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    // Rewrite URI="..." attributes inside tags like #EXT-X-MAP or #EXT-X-MEDIA
    if (trimmed.startsWith('#')) {
      return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
        try {
          const abs = new URL(rawUri, baseUrl).toString();
          if (isAllowedTikTokUrl(abs, 'cdn')) {
            return `URI="/api/tiktok-stream?url=${encodeURIComponent(abs)}"`;
          }
        } catch {
          // Leave unrewritten if invalid
        }
        return `URI="${rawUri}"`;
      });
    }

    // Rewrite segment / child playlist URL lines
    try {
      const abs = new URL(trimmed, baseUrl).toString();
      if (isAllowedTikTokUrl(abs, 'cdn')) {
        return `/api/tiktok-stream?url=${encodeURIComponent(abs)}`;
      }
    } catch {
      // Leave unrewritten
    }
    return line;
  });

  return rewritten.join('\n');
}

/**
 * GET /api/tiktok-stream?url=https://pull-hls-...tiktokcdn.../index.m3u8
 * Strict-allowlist HLS manifest + media segment relay so Smart TVs & browsers play TikTok Live with zero CORS issues.
 */
export async function handleTikTokStreamProxy(
  req: MinimalApiRequest,
  res: MinimalApiResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  const rawUrl = readQueryParam(req, 'url');
  const validated = isAllowedTikTokUrl(rawUrl, 'cdn');
  if (!validated) {
    sendJson(res, 400, { ok: false, error: 'Enlace de stream TikTok no válido o no permitido.' });
    return;
  }

  try {
    const { response, finalUrl } = await safeFetchAllowlisted(
      validated.toString(),
      'cdn',
      {
        'User-Agent': BROWSER_USER_AGENT,
        Referer: 'https://www.tiktok.com/',
        Origin: 'https://www.tiktok.com',
        Accept: '*/*',
      },
      14_000,
      3
    );

    if (!response.ok) {
      res.statusCode = response.status;
      res.setHeader('Cache-Control', 'no-store');
      res.end('Upstream stream unavailable');
      return;
    }

    const upstreamType = (response.headers.get('content-type') || '').toLowerCase();
    const isPlaylist =
      finalUrl.toLowerCase().includes('.m3u8') ||
      upstreamType.includes('mpegurl') ||
      upstreamType.includes('m3u8');

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (isPlaylist) {
      const text = await response.text();
      if (text.length > MAX_MANIFEST_BYTES) {
        sendJson(res, 502, { ok: false, error: 'Lista HLS excede el tamaño permitido.' });
        return;
      }
      const rewritten = rewritePlaylistUrls(text, finalUrl);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.end(rewritten);
      return;
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_SEGMENT_BYTES) {
      sendJson(res, 502, { ok: false, error: 'Segmento de video excede el tamaño permitido.' });
      return;
    }

    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength > MAX_SEGMENT_BYTES) {
      sendJson(res, 502, { ok: false, error: 'Segmento de video excede el tamaño permitido.' });
      return;
    }

    let safeContentType = 'application/octet-stream';
    if (upstreamType.includes('mp2t') || finalUrl.toLowerCase().includes('.ts')) {
      safeContentType = 'video/mp2t';
    } else if (upstreamType.includes('mp4') || finalUrl.toLowerCase().includes('.m4s')) {
      safeContentType = 'video/mp4';
    } else if (upstreamType.includes('aac')) {
      safeContentType = 'audio/aac';
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', safeContentType);
    res.end(Buffer.from(arrayBuf));
  } catch {
    res.statusCode = 502;
    res.setHeader('Cache-Control', 'no-store');
    res.end('Stream relay error');
  }
}
