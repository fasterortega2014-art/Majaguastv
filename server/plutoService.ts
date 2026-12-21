import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ChannelCategory, MovieGenre } from '../src/types/tv';

const FIRESTORE_PROJECT_ID = 'ai-studio-applet-webapp-d8fdd';
const FIRESTORE_DATABASE_ID = 'ai-studio-2e8fc9fb-aa44-4a9d-9ab7-181f0d80f776';
const FIRESTORE_RUN_QUERY_URL = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents:runQuery`;

const VENEZUELA_FALLBACK_IP = '190.73.1.1';
const PLUTO_BOOT_URL = 'https://boot.pluto.tv/v4/start';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 12 * 1024 * 1024;
const AUTH_CACHE_TTL_MS = 60_000;
const SESSION_CACHE_TTL_MS = 8 * 60_000;
const CATALOG_CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 400;

const HEX_24_REGEX = /^[a-f0-9]{24}$/i;
const SAFE_SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{1,120}$/i;
const SAFE_PLUTO_JWT_REGEX = /^[A-Za-z0-9._-]{20,4096}$/;

export interface PlutoApiRequest extends IncomingMessage {
  query?: Record<string, unknown>;
}

export interface PlutoApiResponse extends ServerResponse {
  status?: (code: number) => PlutoApiResponse;
  json?: (body: unknown) => void;
}

interface PlutoSession {
  sessionToken: string;
  vodServer: string;
  channelsServer: string;
  stitcherServer: string;
  searchServer: string;
  stitcherParams: string;
  region: 've' | 'us';
  expiresAt: number;
}

interface PlutoDescriptor {
  kind: 'movie' | 'episode' | 'series' | 'live' | 'stitcher';
  idOrSlug: string;
  regionHint: 've' | 'us';
  stitcherKind?: 'vod' | 'live';
}

export interface PlutoCatalogMovie {
  id: string;
  title: string;
  genre: MovieGenre;
  year: number;
  durationMin: number;
  synopsis: string;
  posterUrl: string;
  plutoUrl: string;
}

export interface PlutoCatalogChannel {
  id: string;
  number: number;
  name: string;
  category: ChannelCategory;
  summary: string;
  logoUrl: string;
  plutoUrl: string;
}

const verifiedTokens = new Map<string, number>();
const sessionCache = new Map<string, PlutoSession>();
const vodCatalogCache = new Map<string, { items: PlutoCatalogMovie[]; expiresAt: number }>();
const liveCatalogCache = new Map<string, { items: PlutoCatalogChannel[]; expiresAt: number }>();

function sendJson(res: PlutoApiResponse, statusCode: number, body: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function readQueryParam(req: PlutoApiRequest, name: string): string {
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

function readBearerToken(req: PlutoApiRequest): string {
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

function isAllowedPlutoHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'pluto.tv' ||
    host.endsWith('.pluto.tv') ||
    host.endsWith('.plutotv.net') ||
    host.endsWith('.plutotv.com') ||
    host.endsWith('.cbsaavideo.com') ||
    host.endsWith('.paramount.tech')
  );
}

function isWildcardCorsPlutoCdn(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host.endsWith('.plutotv.net') || host.endsWith('.cbsaavideo.com');
}

async function parseAndValidatePlutoUrl(rawUrl: string): Promise<URL | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (!isAllowedPlutoHost(host)) return null;

  try {
    const records = await dns.lookup(host, { all: true });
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

/**
 * Cryptographically validates the caller's Firebase ID token against Firestore Rules
 * using an active-channel probe query (works for every signed-in client and admin).
 */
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

function clampText(raw: unknown, maxLen: number, fallback = ''): string {
  const str = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!str) return fallback;
  if (str.length <= maxLen) return str;
  return `${str.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function sanitizePosterUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) return '';
  try {
    const parsed = new URL(trimmed);
    if (!isAllowedPlutoHost(parsed.hostname)) return '';
    // Keep clean short URL so it always fits within Firestore's 512-char limit
    const compact = `${parsed.origin}${parsed.pathname}?fit=fill&fm=jpg&q=80&w=480`;
    return compact.length <= 512 ? compact : `${parsed.origin}${parsed.pathname}`.slice(0, 512);
  } catch {
    return '';
  }
}

function mapPlutoGenreToMovieGenre(rawGenre: string): MovieGenre {
  const g = rawGenre.toLowerCase();
  if (g.includes('acci') || g.includes('action') || g.includes('aventur') || g.includes('adventure') || g.includes('western') || g.includes('war') || g.includes('guerra')) {
    return 'Accion';
  }
  if (g.includes('terror') || g.includes('horror') || g.includes('miedo')) {
    return 'Terror';
  }
  if (g.includes('thriller') || g.includes('suspens') || g.includes('crimen') || g.includes('crime') || g.includes('misterio') || g.includes('mystery')) {
    return 'Suspenso';
  }
  if (g.includes('sci-fi') || g.includes('ciencia') || g.includes('ficci') || g.includes('fantas')) {
    return 'Ciencia Ficcion';
  }
  if (g.includes('comed') || g.includes('humor')) {
    return 'Comedia';
  }
  if (g.includes('anim') || g.includes('anime')) {
    return 'Animacion';
  }
  if (g.includes('docu') || g.includes('biograf') || g.includes('histor')) {
    return 'Documental';
  }
  if (g.includes('famil') || g.includes('infantil') || g.includes('kids') || g.includes('niñ')) {
    return 'Familia';
  }
  return 'Drama';
}

function mapPlutoCategoryToChannelCategory(rawCat: string, name: string): ChannelCategory {
  const text = `${rawCat} ${name}`.toLowerCase();
  if (text.includes('cine') || text.includes('pelíc') || text.includes('pelic') || text.includes('movie')) {
    return 'Cine';
  }
  if (text.includes('notic') || text.includes('news') || text.includes('actualidad')) {
    return 'Noticias';
  }
  if (text.includes('deport') || text.includes('sport') || text.includes('fútbol') || text.includes('futbol') || text.includes('lucha')) {
    return 'Deportes';
  }
  if (text.includes('novela') || text.includes('telenovela')) {
    return 'Novelas';
  }
  if (text.includes('infantil') || text.includes('kids') || text.includes('niñ') || text.includes('nick') || text.includes('toon')) {
    return 'Infantil';
  }
  if (text.includes('docu') || text.includes('ciencia') || text.includes('naturaleza') || text.includes('histori') || text.includes('crimen')) {
    return 'Documentales';
  }
  if (text.includes('músic') || text.includes('music') || text.includes('mtv') || text.includes('concierto')) {
    return 'Musica';
  }
  if (text.includes('latino') || text.includes('español') || text.includes('méxico') || text.includes('colombia')) {
    return 'Latinos';
  }
  return 'Entretenimiento';
}

function extractPlutoDescriptor(rawUrl: string): PlutoDescriptor | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!isAllowedPlutoHost(host)) return null;

  const segments = parsed.pathname.split('/').filter(Boolean);
  const lowerPath = parsed.pathname.toLowerCase();

  // Detect explicit region hint in web path (/us/ vs /latam/, /es/, /ve/, etc.)
  const regionHint: 've' | 'us' = segments[0]?.toLowerCase() === 'us' || segments[0]?.toLowerCase() === 'en' ? 'us' : 've';

  // 1. Direct Pluto stitcher URL: /stitch/hls/(episode|channel)/<24-hex>/master.m3u8
  const stitchMatch = parsed.pathname.match(/\/stitch\/hls\/(episode|channel)\/([a-f0-9]{24})/i);
  if (stitchMatch) {
    return {
      kind: 'stitcher',
      idOrSlug: stitchMatch[2],
      regionHint,
      stitcherKind: stitchMatch[1].toLowerCase() === 'channel' ? 'live' : 'vod',
    };
  }

  // 2. On-demand movies: /.../on-demand/movies/<id-or-slug>(/details)
  const moviesIdx = segments.findIndex((s) => s.toLowerCase() === 'movies');
  if (moviesIdx >= 0 && segments[moviesIdx + 1]) {
    const candidate = segments[moviesIdx + 1];
    if (HEX_24_REGEX.test(candidate) || SAFE_SLUG_REGEX.test(candidate)) {
      return { kind: 'movie', idOrSlug: candidate, regionHint };
    }
  }

  // 3. On-demand episode inside a series: /.../on-demand/series/<series>/season/<n>/episode/<episodeId>
  const episodeIdx = segments.findIndex((s) => s.toLowerCase() === 'episode');
  if (episodeIdx >= 0 && segments[episodeIdx + 1]) {
    const candidate = segments[episodeIdx + 1];
    if (HEX_24_REGEX.test(candidate) || SAFE_SLUG_REGEX.test(candidate)) {
      return { kind: 'episode', idOrSlug: candidate, regionHint };
    }
  }

  // 4. On-demand series details page: /.../on-demand/series/<series-id-or-slug>
  const seriesIdx = segments.findIndex((s) => s.toLowerCase() === 'series');
  if (seriesIdx >= 0 && segments[seriesIdx + 1]) {
    const candidate = segments[seriesIdx + 1];
    if (HEX_24_REGEX.test(candidate) || SAFE_SLUG_REGEX.test(candidate)) {
      return { kind: 'series', idOrSlug: candidate, regionHint };
    }
  }

  // 5. Live TV channel: /.../live-tv/<id-or-slug>(/details)
  const liveIdx = segments.findIndex((s) => s.toLowerCase() === 'live-tv');
  if (liveIdx >= 0 && segments[liveIdx + 1]) {
    const candidate = segments[liveIdx + 1];
    if (HEX_24_REGEX.test(candidate) || SAFE_SLUG_REGEX.test(candidate)) {
      return { kind: 'live', idOrSlug: candidate, regionHint };
    }
  }

  // 6. Fallback: scan any segment that looks like a 24-hex Mongo ObjectId
  const hexSeg = segments.find((s) => HEX_24_REGEX.test(s));
  if (hexSeg) {
    return {
      kind: lowerPath.includes('live-tv') ? 'live' : 'movie',
      idOrSlug: hexSeg,
      regionHint,
    };
  }

  return null;
}

async function bootPlutoSession(region: 've' | 'us' = 've'): Promise<PlutoSession> {
  const now = Date.now();
  const cached = sessionCache.get(region);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const clientId = crypto.randomUUID();
  const bootParams = new URLSearchParams({
    appName: 'web',
    appVersion: '8.0.0',
    deviceVersion: '120.0.0',
    deviceModel: 'web',
    deviceMake: 'chrome',
    deviceType: 'web',
    clientID: clientId,
    clientModelNumber: '1.0.0',
    serverSideAds: 'false',
  });

  const headers: Record<string, string> = {
    'User-Agent': BROWSER_USER_AGENT,
    Accept: 'application/json',
    Origin: 'https://pluto.tv',
    Referer: 'https://pluto.tv/',
  };

  if (region === 've') {
    headers['X-Forwarded-For'] = VENEZUELA_FALLBACK_IP;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${PLUTO_BOOT_URL}?${bootParams.toString()}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Pluto boot error (${res.status})`);
    }
    const json = (await res.json()) as {
      sessionToken?: string;
      stitcherParams?: string;
      servers?: {
        vod?: string;
        channels?: string;
        stitcher?: string;
        search?: string;
      };
    };

    if (!json.sessionToken || !json.servers?.stitcher) {
      throw new Error('Respuesta incompleta de Pluto TV.');
    }

    const session: PlutoSession = {
      sessionToken: json.sessionToken,
      vodServer: (json.servers.vod || 'https://service-vod.clusters.pluto.tv').replace(/\/$/, ''),
      channelsServer: (json.servers.channels || 'https://service-channels.clusters.pluto.tv').replace(/\/$/, ''),
      stitcherServer: json.servers.stitcher.replace(/\/$/, ''),
      searchServer: (json.servers.search || 'https://service-media-search.clusters.pluto.tv').replace(/\/$/, ''),
      stitcherParams: json.stitcherParams || '',
      region,
      expiresAt: now + SESSION_CACHE_TTL_MS,
    };

    sessionCache.set(region, session);
    return session;
  } finally {
    clearTimeout(timer);
  }
}

async function plutoJsonGet<T>(url: string, session: PlutoSession): Promise<T | null> {
  const valid = await parseAndValidatePlutoUrl(url);
  if (!valid) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${session.sessionToken}`,
      'User-Agent': BROWSER_USER_AGENT,
      Accept: 'application/json',
      Origin: 'https://pluto.tv',
      Referer: 'https://pluto.tv/',
    };
    if (session.region === 've') {
      headers['X-Forwarded-For'] = VENEZUELA_FALLBACK_IP;
    }

    const res = await fetch(valid.toString(), {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface PlutoVodRawItem {
  _id?: string;
  id?: string;
  slug?: string;
  name?: string;
  type?: string;
  genre?: string;
  summary?: string;
  description?: string;
  duration?: number;
  originalContentDuration?: number;
  rating?: string;
  covers?: Array<{ aspectRatio?: string; url?: string }>;
  stitched?: { path?: string };
  seasons?: Array<{
    episodes?: Array<{
      _id?: string;
      name?: string;
      duration?: number;
      description?: string;
      covers?: Array<{ aspectRatio?: string; url?: string }>;
      stitched?: { path?: string };
    }>;
  }>;
}

interface PlutoChannelRaw {
  id?: string;
  _id?: string;
  slug?: string;
  name?: string;
  number?: number;
  summary?: string;
  category?: string;
  images?: Array<{ type?: string; url?: string }>;
  stitched?: { path?: string };
}

function pickBestVodPoster(covers?: Array<{ aspectRatio?: string; url?: string }>): string {
  if (!Array.isArray(covers) || covers.length === 0) return '';
  const preferredOrder = ['347:500', '2:3', '16:9', '1:1'];
  for (const ratio of preferredOrder) {
    const found = covers.find((c) => c.aspectRatio === ratio && c.url);
    if (found?.url) {
      const clean = sanitizePosterUrl(found.url);
      if (clean) return clean;
    }
  }
  for (const c of covers) {
    const clean = sanitizePosterUrl(c.url);
    if (clean) return clean;
  }
  return '';
}

function pickBestChannelLogo(images?: Array<{ type?: string; url?: string }>): string {
  if (!Array.isArray(images) || images.length === 0) return '';
  const preferredOrder = ['featuredImage', 'colorLogoPNG', 'logo', 'solidLogoPNG', 'thumbnail'];
  for (const type of preferredOrder) {
    const found = images.find((img) => img.type === type && img.url);
    if (found?.url) {
      const clean = sanitizePosterUrl(found.url);
      if (clean) return clean;
    }
  }
  for (const img of images) {
    const clean = sanitizePosterUrl(img.url);
    if (clean) return clean;
  }
  return '';
}

function computeDurationMinutes(msOrSec?: number): number {
  if (!msOrSec || !Number.isFinite(msOrSec) || msOrSec <= 0) return 95;
  const mins = msOrSec > 10_000 ? Math.round(msOrSec / 60_000) : Math.round(msOrSec / 60);
  return Math.max(1, Math.min(600, mins));
}

function normalizeVodItem(item: PlutoVodRawItem): PlutoCatalogMovie | null {
  const id = item._id || item.id || '';
  if (!HEX_24_REGEX.test(id)) return null;
  const title = clampText(item.name, 80);
  if (!title) return null;

  const synopsis = clampText(
    item.description || item.summary,
    360,
    `${title} — Disponible gratis en streaming desde Pluto TV en MAJAGUAS.NET16 TV.`
  );
  const genre = mapPlutoGenreToMovieGenre(item.genre || '');
  const durationMin = computeDurationMinutes(item.originalContentDuration || item.duration);
  const posterUrl = pickBestVodPoster(item.covers);

  return {
    id,
    title,
    genre,
    year: new Date().getFullYear(),
    durationMin,
    synopsis,
    posterUrl,
    plutoUrl: `https://pluto.tv/latam/on-demand/movies/${id}`,
  };
}

function normalizeLiveChannel(ch: PlutoChannelRaw): PlutoCatalogChannel | null {
  const id = ch.id || ch._id || '';
  if (!HEX_24_REGEX.test(id)) return null;
  const name = clampText(ch.name, 64);
  if (!name) return null;

  return {
    id,
    number: typeof ch.number === 'number' && ch.number > 0 ? Math.min(9999, Math.round(ch.number)) : 100,
    name,
    category: mapPlutoCategoryToChannelCategory(ch.category || '', name),
    summary: clampText(ch.summary, 96, `Transmisión en vivo 24/7 — ${name}`),
    logoUrl: pickBestChannelLogo(ch.images),
    plutoUrl: `https://pluto.tv/latam/live-tv/${id}`,
  };
}

async function resolveVodInSession(
  descriptor: PlutoDescriptor,
  session: PlutoSession
): Promise<{
  kind: 'vod';
  id: string;
  title: string;
  genre: MovieGenre;
  year: number;
  durationMin: number;
  synopsis: string;
  posterUrl: string;
  canonicalUrl: string;
  proxyM3u8Url: string;
} | null> {
  // Series details page -> resolve first playable episode
  if (descriptor.kind === 'series') {
    const seriesData = await plutoJsonGet<PlutoVodRawItem>(
      `${session.vodServer}/v4/vod/series/${encodeURIComponent(descriptor.idOrSlug)}/seasons?offset=100&page=1`,
      session
    );
    const firstEp = seriesData?.seasons?.[0]?.episodes?.[0];
    if (firstEp?._id && HEX_24_REGEX.test(firstEp._id)) {
      const seriesTitle = clampText(seriesData?.name, 52, 'Serie Pluto TV');
      const epTitle = clampText(firstEp.name, 24);
      const title = clampText(epTitle ? `${seriesTitle} — ${epTitle}` : seriesTitle, 80);
      const synopsis = clampText(
        firstEp.description || seriesData?.description || seriesData?.summary,
        360,
        `${title} — Disponible en streaming desde Pluto TV.`
      );
      const posterUrl = pickBestVodPoster(firstEp.covers) || pickBestVodPoster(seriesData?.covers);
      return {
        kind: 'vod',
        id: firstEp._id,
        title,
        genre: mapPlutoGenreToMovieGenre(seriesData?.genre || ''),
        year: new Date().getFullYear(),
        durationMin: computeDurationMinutes(firstEp.duration),
        synopsis,
        posterUrl,
        canonicalUrl: `https://pluto.tv/${session.region === 'us' ? 'us' : 'latam'}/on-demand/movies/${firstEp._id}`,
        proxyM3u8Url: `/api/pluto-stream?kind=vod&id=${encodeURIComponent(firstEp._id)}&region=${session.region}`,
      };
    }
  }

  // Movie or Episode direct lookup by 24-hex ID or slug
  const items = await plutoJsonGet<PlutoVodRawItem[]>(
    `${session.vodServer}/v4/vod/items?ids=${encodeURIComponent(descriptor.idOrSlug)}`,
    session
  );
  const first = Array.isArray(items) && items.length > 0 ? items[0] : null;
  if (!first) return null;

  const id = first._id || first.id || '';
  if (!HEX_24_REGEX.test(id)) return null;

  // If the user pasted a series ID under /movies/ or similar, fetch its first episode
  if (first.type === 'series') {
    return resolveVodInSession({ ...descriptor, kind: 'series', idOrSlug: id }, session);
  }

  const normalized = normalizeVodItem(first);
  if (!normalized) return null;

  return {
    kind: 'vod',
    id: normalized.id,
    title: normalized.title,
    genre: normalized.genre,
    year: normalized.year,
    durationMin: normalized.durationMin,
    synopsis: normalized.synopsis,
    posterUrl: normalized.posterUrl,
    canonicalUrl: `https://pluto.tv/${session.region === 'us' ? 'us' : 'latam'}/on-demand/movies/${normalized.id}`,
    proxyM3u8Url: `/api/pluto-stream?kind=vod&id=${encodeURIComponent(normalized.id)}&region=${session.region}`,
  };
}

async function fetchLiveChannelsForSession(session: PlutoSession): Promise<PlutoCatalogChannel[]> {
  const now = Date.now();
  const cached = liveCatalogCache.get(session.region);
  if (cached && cached.expiresAt > now) {
    return cached.items;
  }

  const data = await plutoJsonGet<{ data?: PlutoChannelRaw[] }>(
    `${session.channelsServer}/v2/guide/channels?offset=0&limit=300&sort=number:asc`,
    session
  );
  const rawList = Array.isArray(data?.data) ? data.data : [];
  const list: PlutoCatalogChannel[] = [];
  for (const item of rawList) {
    const normalized = normalizeLiveChannel(item);
    if (normalized) list.push(normalized);
  }

  liveCatalogCache.set(session.region, { items: list, expiresAt: now + CATALOG_CACHE_TTL_MS });
  return list;
}

async function resolveLiveInSession(
  descriptor: PlutoDescriptor,
  session: PlutoSession
): Promise<{
  kind: 'live';
  id: string;
  number: number;
  title: string;
  category: ChannelCategory;
  synopsis: string;
  posterUrl: string;
  canonicalUrl: string;
  proxyM3u8Url: string;
} | null> {
  const data = await plutoJsonGet<{ data?: PlutoChannelRaw[] }>(
    `${session.channelsServer}/v2/guide/channels?offset=0&limit=350&sort=number:asc`,
    session
  );
  const rawList = Array.isArray(data?.data) ? data.data : [];
  const targetLower = descriptor.idOrSlug.toLowerCase();
  const match = rawList.find(
    (ch) =>
      (ch.id && ch.id.toLowerCase() === targetLower) ||
      (ch._id && ch._id.toLowerCase() === targetLower) ||
      (ch.slug && ch.slug.toLowerCase() === targetLower)
  );

  if (match) {
    const normalized = normalizeLiveChannel(match);
    if (normalized) {
      return {
        kind: 'live',
        id: normalized.id,
        number: normalized.number,
        title: normalized.name,
        category: normalized.category,
        synopsis: normalized.summary,
        posterUrl: normalized.logoUrl,
        canonicalUrl: `https://pluto.tv/${session.region === 'us' ? 'us' : 'latam'}/live-tv/${normalized.id}`,
        proxyM3u8Url: `/api/pluto-stream?kind=live&id=${encodeURIComponent(normalized.id)}&region=${session.region}`,
      };
    }
  }

  // If the link already had a 24-hex ID even if not in current guide page, still allow direct stitcher playback
  if (HEX_24_REGEX.test(descriptor.idOrSlug)) {
    return {
      kind: 'live',
      id: descriptor.idOrSlug,
      number: 200,
      title: 'Canal Pluto TV',
      category: 'Entretenimiento',
      synopsis: 'Transmisión en vivo 24/7 desde Pluto TV.',
      posterUrl: '',
      canonicalUrl: `https://pluto.tv/${session.region === 'us' ? 'us' : 'latam'}/live-tv/${descriptor.idOrSlug}`,
      proxyM3u8Url: `/api/pluto-stream?kind=live&id=${encodeURIComponent(descriptor.idOrSlug)}&region=${session.region}`,
    };
  }

  return null;
}

async function fetchVodCatalog(session: PlutoSession, searchQuery: string): Promise<PlutoCatalogMovie[]> {
  const cleanQuery = searchQuery.trim();
  if (cleanQuery.length >= 2) {
    const searchData = await plutoJsonGet<{ data?: Array<{ id?: string; type?: string }> }>(
      `${session.searchServer}/v1/search?q=${encodeURIComponent(cleanQuery)}&limit=30`,
      session
    );
    const movieIds = (searchData?.data || [])
      .filter((entry) => entry.id && HEX_24_REGEX.test(entry.id) && entry.type === 'movie')
      .map((entry) => entry.id as string)
      .slice(0, 24);

    if (movieIds.length > 0) {
      const details = await plutoJsonGet<PlutoVodRawItem[]>(
        `${session.vodServer}/v4/vod/items?ids=${encodeURIComponent(movieIds.join(','))}`,
        session
      );
      if (Array.isArray(details)) {
        return details.map(normalizeVodItem).filter((m): m is PlutoCatalogMovie => Boolean(m));
      }
    }
  }

  const now = Date.now();
  const cached = vodCatalogCache.get(session.region);
  let allMovies: PlutoCatalogMovie[] = [];

  if (cached && cached.expiresAt > now) {
    allMovies = cached.items;
  } else {
    const catData = await plutoJsonGet<{
      categories?: Array<{ name?: string; items?: PlutoVodRawItem[] }>;
    }>(
      `${session.vodServer}/v4/vod/categories?includeItems=true&includeCategoryFields=image&offset=60&page=1`,
      session
    );

    const seen = new Set<string>();
    for (const cat of catData?.categories || []) {
      for (const item of cat.items || []) {
        if (item.type !== 'movie') continue;
        const normalized = normalizeVodItem({
          ...item,
          genre: item.genre || cat.name || '',
        });
        if (!normalized || seen.has(normalized.id)) continue;
        seen.add(normalized.id);
        allMovies.push(normalized);
        if (allMovies.length >= 80) break;
      }
      if (allMovies.length >= 80) break;
    }

    vodCatalogCache.set(session.region, { items: allMovies, expiresAt: now + CATALOG_CACHE_TTL_MS });
  }

  if (cleanQuery.length > 0) {
    const q = cleanQuery.toLowerCase();
    return allMovies.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q) ||
        m.synopsis.toLowerCase().includes(q)
    );
  }

  return allMovies;
}

/**
 * GET /api/pluto-resolve?url=<plutoLink>
 * GET /api/pluto-resolve?catalog=vod&q=<optionalSearch>
 * GET /api/pluto-resolve?catalog=live&q=<optionalSearch>
 */
export async function handlePlutoResolve(req: PlutoApiRequest, res: PlutoApiResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  const bearerToken = readBearerToken(req);
  const isAuthed = await verifyFirebaseUserToken(bearerToken);
  if (!isAuthed) {
    sendJson(res, 401, { ok: false, error: 'Inicia sesión para consultar contenido de Pluto TV.' });
    return;
  }

  const catalogMode = readQueryParam(req, 'catalog').trim().toLowerCase();
  const query = readQueryParam(req, 'q').trim().slice(0, 80);
  const rawUrl = readQueryParam(req, 'url').trim();

  try {
    if (catalogMode === 'vod') {
      const session = await bootPlutoSession('ve');
      const movies = await fetchVodCatalog(session, query);
      sendJson(res, 200, { ok: true, kind: 'vod', items: movies });
      return;
    }

    if (catalogMode === 'live') {
      const session = await bootPlutoSession('ve');
      const channels = await fetchLiveChannelsForSession(session);
      const q = query.toLowerCase();
      const filtered = q
        ? channels.filter(
            (ch) =>
              ch.name.toLowerCase().includes(q) ||
              ch.category.toLowerCase().includes(q) ||
              ch.summary.toLowerCase().includes(q)
          )
        : channels;
      sendJson(res, 200, { ok: true, kind: 'live', items: filtered.slice(0, 120) });
      return;
    }

    if (!rawUrl) {
      sendJson(res, 400, { ok: false, error: 'Indica un enlace válido de Pluto TV.' });
      return;
    }

    const descriptor = extractPlutoDescriptor(rawUrl);
    if (!descriptor) {
      sendJson(res, 400, {
        ok: false,
        error: 'Enlace de Pluto TV no reconocido. Usa un link de película, serie o canal en vivo de pluto.tv.',
      });
      return;
    }

    const regionsToTry: Array<'ve' | 'us'> =
      descriptor.regionHint === 'us' ? ['us', 've'] : ['ve', 'us'];

    for (const region of regionsToTry) {
      const session = await bootPlutoSession(region);

      if (descriptor.kind === 'live' || descriptor.stitcherKind === 'live') {
        const resolvedLive = await resolveLiveInSession(descriptor, session);
        if (resolvedLive) {
          sendJson(res, 200, { ok: true, ...resolvedLive });
          return;
        }
      } else {
        const resolvedVod = await resolveVodInSession(descriptor, session);
        if (resolvedVod) {
          sendJson(res, 200, { ok: true, ...resolvedVod });
          return;
        }
      }
    }

    // Last-resort fallback if user pasted a direct stitcher URL with a valid 24-hex ID
    if (descriptor.kind === 'stitcher' && HEX_24_REGEX.test(descriptor.idOrSlug)) {
      const kind = descriptor.stitcherKind || 'vod';
      sendJson(res, 200, {
        ok: true,
        kind,
        id: descriptor.idOrSlug,
        title: kind === 'live' ? 'Canal Pluto TV' : 'Película Pluto TV',
        genre: 'Accion',
        category: 'Cine',
        year: new Date().getFullYear(),
        durationMin: 95,
        synopsis: 'Disponible en streaming directo desde Pluto TV.',
        posterUrl: '',
        canonicalUrl: rawUrl,
        proxyM3u8Url: `/api/pluto-stream?kind=${kind}&id=${encodeURIComponent(descriptor.idOrSlug)}&region=${descriptor.regionHint}`,
      });
      return;
    }

    sendJson(res, 404, {
      ok: false,
      error: 'No se encontró ese título o canal en Pluto TV para esta región.',
    });
  } catch {
    sendJson(res, 502, {
      ok: false,
      error: 'No se pudo conectar con Pluto TV en este momento. Intenta de nuevo en unos segundos.',
    });
  }
}

function buildPlutoProxyUrl(
  absoluteUrl: string,
  region: 've' | 'us',
  plutoSessionToken?: string
): string {
  const tokenPart =
    plutoSessionToken && SAFE_PLUTO_JWT_REGEX.test(plutoSessionToken)
      ? `&pt=${encodeURIComponent(plutoSessionToken)}`
      : '';
  return `/api/pluto-stream?region=${region}${tokenPart}&url=${encodeURIComponent(absoluteUrl)}`;
}

function rewritePlutoManifest(
  manifestText: string,
  baseUrl: string,
  region: 've' | 'us',
  plutoSessionToken?: string
): string {
  const lines = manifestText.split(/\r?\n/);

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." attributes inside tags (#EXT-X-MEDIA subtitles/audio, #EXT-X-KEY, #EXT-X-MAP)
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
          try {
            const abs = new URL(rawUri, baseUrl);
            if (abs.protocol === 'https:' && isAllowedPlutoHost(abs.hostname)) {
              const lowerPath = abs.pathname.toLowerCase();
              const isPlaylist = lowerPath.includes('.m3u8');
              if (isPlaylist || !isWildcardCorsPlutoCdn(abs.hostname)) {
                return `URI="${buildPlutoProxyUrl(abs.toString(), region, plutoSessionToken)}"`;
              }
              return `URI="${abs.toString()}"`;
            }
          } catch {
            // keep original if malformed
          }
          return `URI="${rawUri}"`;
        });
      }

      // Rewrite child playlists (.m3u8) through proxy, while sending .ts/.m4s/.vtt on wildcard-CORS CDN directly!
      try {
        const abs = new URL(trimmed, baseUrl);
        if (abs.protocol === 'https:' && isAllowedPlutoHost(abs.hostname)) {
          const lowerPath = abs.pathname.toLowerCase();
          const isPlaylist = lowerPath.includes('.m3u8');
          if (isPlaylist || !isWildcardCorsPlutoCdn(abs.hostname)) {
            return buildPlutoProxyUrl(abs.toString(), region, plutoSessionToken);
          }
          return abs.toString();
        }
      } catch {
        // keep original line
      }
      return line;
    })
    .join('\n');
}

async function fetchPlutoWithSafeRedirects(
  initialUrl: URL,
  region: 've' | 'us',
  plutoSessionToken?: string,
  maxRedirects = 3
): Promise<{ response: Response; finalUrl: string }> {
  let current = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    let res: Response;
    try {
      const headers: Record<string, string> = {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: '*/*',
        Origin: 'https://pluto.tv',
        Referer: 'https://pluto.tv/',
      };
      if (region === 've') {
        headers['X-Forwarded-For'] = VENEZUELA_FALLBACK_IP;
      }
      if (
        plutoSessionToken &&
        SAFE_PLUTO_JWT_REGEX.test(plutoSessionToken) &&
        (current.hostname === 'pluto.tv' || current.hostname.endsWith('.pluto.tv'))
      ) {
        headers.Authorization = `Bearer ${plutoSessionToken}`;
      }
      res = await fetch(current.toString(), {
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
        return { response: res, finalUrl: current.toString() };
      }
      const nextRaw = new URL(location, current).toString();
      const nextValidated = await parseAndValidatePlutoUrl(nextRaw);
      if (!nextValidated) {
        throw new Error('Redirección hacia dominio no permitido.');
      }
      current = nextValidated;
      continue;
    }

    return { response: res, finalUrl: current.toString() };
  }

  throw new Error('Demasiadas redirecciones al conectar con Pluto TV.');
}

/**
 * GET /api/pluto-stream?kind=vod|live&id=<24-hex>&region=ve|us
 * GET /api/pluto-stream?url=<encoded-pluto-m3u8-url>&region=ve|us&pt=<plutoSessionJwt>
 * Authenticated, Pluto-allowlist-only HLS v2 manifest relay.
 * Media segments (.ts/.m4s) and AES-128 keys on Pluto's wildcard-CORS CDN stream directly to the viewer!
 */
export async function handlePlutoStream(req: PlutoApiRequest, res: PlutoApiResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  const bearerToken = readBearerToken(req);
  const isAuthed = await verifyFirebaseUserToken(bearerToken);
  if (!isAuthed) {
    sendJson(res, 401, { ok: false, error: 'Autenticación requerida para reproducir Pluto TV.' });
    return;
  }

  const regionParam = readQueryParam(req, 'region').trim().toLowerCase();
  let activeRegion: 've' | 'us' = regionParam === 'us' ? 'us' : 've';
  const kindParam = readQueryParam(req, 'kind').trim().toLowerCase();
  const idParam = readQueryParam(req, 'id').trim();
  const rawUrl = readQueryParam(req, 'url').trim();
  const rawPlutoJwt = readQueryParam(req, 'pt').trim();

  try {
    let targetUrl: URL | null = null;
    let plutoSessionToken = SAFE_PLUTO_JWT_REGEX.test(rawPlutoJwt) ? rawPlutoJwt : '';

    if (idParam && (kindParam === 'vod' || kindParam === 'live')) {
      if (!HEX_24_REGEX.test(idParam)) {
        sendJson(res, 400, { ok: false, error: 'Identificador de contenido Pluto TV no válido.' });
        return;
      }
      const stitchPath = kindParam === 'live' ? 'channel' : 'episode';
      const regionsToTry: Array<'ve' | 'us'> =
        activeRegion === 'us' ? ['us', 've'] : ['ve', 'us'];

      let fetched: { response: Response; finalUrl: string } | null = null;
      for (const candidateRegion of regionsToTry) {
        const session = await bootPlutoSession(candidateRegion);
        const paramsSuffix = session.stitcherParams ? `?${session.stitcherParams}` : '';
        const masterUrlStr = `${session.stitcherServer}/v2/stitch/hls/${stitchPath}/${idParam}/master.m3u8${paramsSuffix}`;
        const validated = await parseAndValidatePlutoUrl(masterUrlStr);
        if (!validated) continue;

        const attempt = await fetchPlutoWithSafeRedirects(
          validated,
          candidateRegion,
          session.sessionToken
        );
        if (attempt.response.ok) {
          activeRegion = candidateRegion;
          plutoSessionToken = session.sessionToken;
          fetched = attempt;
          break;
        }
        fetched = attempt;
      }

      if (!fetched) {
        sendJson(res, 502, { ok: false, error: 'No se pudo iniciar la señal de Pluto TV.' });
        return;
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (!fetched.response.ok) {
        res.statusCode =
          fetched.response.status >= 400 && fetched.response.status < 600
            ? fetched.response.status
            : 502;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Pluto TV stream unavailable');
        return;
      }

      const text = await fetched.response.text();
      if (text.length > MAX_MANIFEST_BYTES || !text.trimStart().startsWith('#EXTM3U')) {
        sendJson(res, 502, { ok: false, error: 'La respuesta de Pluto TV no es una lista HLS válida.' });
        return;
      }

      const rewritten = rewritePlutoManifest(
        text,
        fetched.finalUrl,
        activeRegion,
        plutoSessionToken
      );
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.end(rewritten);
      return;
    }

    if (rawUrl) {
      targetUrl = await parseAndValidatePlutoUrl(rawUrl);
    }

    if (!targetUrl) {
      sendJson(res, 400, { ok: false, error: 'Enlace de streaming Pluto TV no permitido.' });
      return;
    }

    // Fallback to cached session token if child request targets *.pluto.tv without explicit pt param
    if (
      !plutoSessionToken &&
      (targetUrl.hostname === 'pluto.tv' || targetUrl.hostname.endsWith('.pluto.tv'))
    ) {
      const session = await bootPlutoSession(activeRegion);
      plutoSessionToken = session.sessionToken;
    }

    const { response, finalUrl } = await fetchPlutoWithSafeRedirects(
      targetUrl,
      activeRegion,
      plutoSessionToken
    );

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (!response.ok) {
      res.statusCode = response.status >= 400 && response.status < 600 ? response.status : 502;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Pluto TV stream unavailable');
      return;
    }

    const upstreamType = (response.headers.get('content-type') || '').toLowerCase();
    if (
      upstreamType.includes('text/html') ||
      upstreamType.includes('javascript') ||
      upstreamType.includes('image/svg')
    ) {
      sendJson(res, 502, { ok: false, error: 'Respuesta inesperada del servidor de video.' });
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
        sendJson(res, 502, { ok: false, error: 'Lista HLS demasiado grande.' });
        return;
      }
      if (!text.trimStart().startsWith('#EXTM3U')) {
        sendJson(res, 502, { ok: false, error: 'La respuesta no es una lista HLS válida.' });
        return;
      }

      const rewritten = rewritePlutoManifest(text, finalUrl, activeRegion, plutoSessionToken);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.end(rewritten);
      return;
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_SEGMENT_BYTES) {
      sendJson(res, 502, { ok: false, error: 'Segmento supera el tamaño permitido.' });
      return;
    }

    const buf = await response.arrayBuffer();
    if (buf.byteLength > MAX_SEGMENT_BYTES) {
      sendJson(res, 502, { ok: false, error: 'Segmento supera el tamaño permitido.' });
      return;
    }

    let safeType = 'application/octet-stream';
    if (upstreamType.includes('vtt') || lowerFinal.includes('.vtt')) {
      safeType = 'text/vtt; charset=utf-8';
    } else if (upstreamType.includes('mp2t') || lowerFinal.includes('.ts')) {
      safeType = 'video/mp2t';
    } else if (upstreamType.includes('mp4') || lowerFinal.includes('.m4s')) {
      safeType = 'video/mp4';
    } else if (upstreamType.includes('aac') || lowerFinal.includes('.aac')) {
      safeType = 'audio/aac';
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', safeType);
    res.end(Buffer.from(buf));
  } catch {
    res.statusCode = 502;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Pluto TV stream relay error');
  }
}
