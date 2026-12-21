import type { EventPlatform } from '../types/tv';

export type ResolvedStreamMode = 'iframe' | 'hls_video' | 'tiktok_live' | 'instagram_share';

export interface ResolvedLiveStream {
  platform: EventPlatform;
  platformLabel: string;
  mode: ResolvedStreamMode;
  embedUrl: string | null;
  originalUrl: string;
  supportsDirectTvEmbed: boolean;
}

/**
 * Extracts a YouTube video ID or live channel ID from any YouTube URL format:
 * - https://www.youtube.com/watch?v=VIDEO_ID
 * - https://youtu.be/VIDEO_ID
 * - https://www.youtube.com/live/VIDEO_ID
 * - https://www.youtube.com/shorts/VIDEO_ID
 * - https://www.youtube.com/embed/VIDEO_ID
 * - https://www.youtube.com/channel/CHANNEL_ID/live
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^(www\.|m\.|music\.)/, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) return vParam;

      if (
        (parts[0] === 'live' || parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'v') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function getYouTubePosterUrl(rawUrl: string): string | null {
  const id = extractYouTubeVideoId(rawUrl);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host !== 'drive.google.com' && host !== 'drive.usercontent.google.com' && host !== 'docs.google.com') {
      return null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    const dIndex = parts.indexOf('d');
    const fileId =
      (dIndex >= 0 && parts[dIndex + 1]) || parsed.searchParams.get('id') || '';
    return fileId && /^[a-zA-Z0-9_-]{10,80}$/.test(fileId) ? fileId : null;
  } catch {
    return null;
  }
}

export function getGoogleDrivePreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

/**
 * Returns true if the URL belongs to Pluto TV (web page or HLS stitcher).
 */
export function isPlutoTvUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'pluto.tv' || host.endsWith('.pluto.tv');
  } catch {
    return false;
  }
}

/**
 * Fast-path extractor for Pluto TV URLs that already contain a 24-hex content ID,
 * allowing direct playback via /api/pluto-stream without an extra resolve round-trip.
 */
export function extractPlutoQuickStreamParams(
  rawUrl: string
): { kind: 'vod' | 'live'; id: string; region: 've' | 'us' } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (host !== 'pluto.tv' && !host.endsWith('.pluto.tv')) return null;

    const segments = parsed.pathname.split('/').filter(Boolean);
    const region: 've' | 'us' =
      segments[0]?.toLowerCase() === 'us' || segments[0]?.toLowerCase() === 'en' ? 'us' : 've';
    const hex24 = /^[a-f0-9]{24}$/i;

    const stitch = parsed.pathname.match(/\/stitch\/hls\/(episode|channel)\/([a-f0-9]{24})/i);
    if (stitch) {
      return {
        kind: stitch[1].toLowerCase() === 'channel' ? 'live' : 'vod',
        id: stitch[2],
        region,
      };
    }

    const moviesIdx = segments.findIndex((s) => s.toLowerCase() === 'movies');
    if (moviesIdx >= 0 && segments[moviesIdx + 1] && hex24.test(segments[moviesIdx + 1])) {
      return { kind: 'vod', id: segments[moviesIdx + 1], region };
    }

    const episodeIdx = segments.findIndex((s) => s.toLowerCase() === 'episode');
    if (episodeIdx >= 0 && segments[episodeIdx + 1] && hex24.test(segments[episodeIdx + 1])) {
      return { kind: 'vod', id: segments[episodeIdx + 1], region };
    }

    const liveIdx = segments.findIndex((s) => s.toLowerCase() === 'live-tv');
    if (liveIdx >= 0 && segments[liveIdx + 1] && hex24.test(segments[liveIdx + 1])) {
      return { kind: 'live', id: segments[liveIdx + 1], region };
    }

    return null;
  } catch {
    return null;
  }
}

const DIRECT_MEDIA_EXT_REGEX =
  /\.(m3u8|mp4|webm|m4v|mov|ogg|ogv|ts|mpd|flv|aac|mp3|m3u)(\?|#|$)/i;

const KNOWN_WEB_EMBED_HOST_REGEX =
  /(futbollibre|pelotalibre|librefutbol|rojadirecta|tvf90|la14hd|streamtp|tvlibre|telelibre|verfutbol|futbolenvivo|rusticotv|pirlotv|tarjetaroja)/i;

/**
 * Returns true if the URL is a live-TV web player page (e.g. Pelota Libre / Fútbol Libre
 * /en-vivo/... or /embed/... wrapper pages) that must be unwrapped via /api/football-resolve
 * into a clean native HLS stream instead of loaded directly into <video src>.
 */
export function isWebChannelEmbedUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (isPlutoTvUrl(trimmed) || isSocialLiveUrl(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    if (DIRECT_MEDIA_EXT_REGEX.test(path) || DIRECT_MEDIA_EXT_REGEX.test(trimmed)) {
      return false;
    }

    if (KNOWN_WEB_EMBED_HOST_REGEX.test(host)) {
      return true;
    }

    if (
      path.includes('/en-vivo') ||
      path.includes('/embed/') ||
      path.endsWith('.html') ||
      path.endsWith('.php')
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Extracts a clean display name from a Pelota Libre / web channel link slug
 * (e.g. /en-vivo/directv-sports-online -> "DirecTV Sports").
 */
export function suggestChannelNameFromWebUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const segments = parsed.pathname.split('/').filter(Boolean);
    const rawSlug = segments[segments.length - 1] || '';
    const cleaned = rawSlug
      .replace(/\.(html|php)$/i, '')
      .replace(/-(online|en-vivo|vivo|hd|gratis|live)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    if (!cleaned) return '';

    const lower = cleaned.toLowerCase();
    if (lower.includes('directv sports') || lower === 'dsports') return 'DSports (DirecTV Sports)';
    if (lower === 'espn') return 'ESPN En Vivo';
    if (lower === 'espn 2') return 'ESPN 2';
    if (lower === 'espn 3') return 'ESPN 3';
    if (lower === 'espn premium') return 'ESPN Premium';
    if (lower === 'tnt sports') return 'TNT Sports';
    if (lower === 'fox sports') return 'Fox Sports';
    if (lower === 'tyc sports') return 'TyC Sports';

    return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
  } catch {
    return '';
  }
}

/**
 * Resolves embeddable VOD URLs (YouTube, Internet Archive pages, Vimeo, Dailymotion,
 * Facebook Videos) into official iframe player URLs.
 * Returns null for direct .mp4 / .m3u8, Google Drive, AND Pluto TV links so our native HTML5
 * <video> player plays them directly in-app with instant TV remote Play/Pause and zero redirects.
 */
export function resolveVodEmbedUrl(
  rawUrl: string
): {
  embedUrl: string;
  providerLabel: string;
  providerId: 'youtube' | 'gdrive' | 'archive' | 'vimeo' | 'dailymotion' | 'facebook' | 'instagram';
} | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // 1. YouTube (watch, youtu.be, shorts, live, embed, mobile, music)
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return {
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`,
      providerLabel: 'YouTube',
      providerId: 'youtube',
    };
  }

  // Google Drive and Pluto TV are handled natively via HTML5 <video> / HLS.js in-app
  if (extractGoogleDriveFileId(trimmed) || isPlutoTvUrl(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);

    // 2. Internet Archive details page (/details/<ID> -> /embed/<ID>)
    if (host === 'archive.org' && parts[0] === 'details' && parts[1]) {
      return {
        embedUrl: `https://archive.org/embed/${encodeURIComponent(parts[1])}?autoplay=1`,
        providerLabel: 'Internet Archive',
        providerId: 'archive',
      };
    }

    // 4. Vimeo (vimeo.com/<ID>)
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const numericId = [...parts].reverse().find((seg) => /^\d{6,14}$/.test(seg));
      if (numericId) {
        return {
          embedUrl: `https://player.vimeo.com/video/${numericId}?autoplay=1`,
          providerLabel: 'Vimeo',
          providerId: 'vimeo',
        };
      }
    }

    // 5. Dailymotion (dailymotion.com/video/<ID> or dai.ly/<ID>)
    if (host === 'dai.ly' && parts[0] && /^[a-zA-Z0-9]+$/.test(parts[0])) {
      return {
        embedUrl: `https://www.dailymotion.com/embed/video/${parts[0]}?autoplay=1`,
        providerLabel: 'Dailymotion',
        providerId: 'dailymotion',
      };
    }
    if (host === 'dailymotion.com' && parts[0] === 'video' && parts[1]) {
      const vidId = parts[1].split('_')[0];
      if (vidId && /^[a-zA-Z0-9]+$/.test(vidId)) {
        return {
          embedUrl: `https://www.dailymotion.com/embed/video/${vidId}?autoplay=1`,
          providerLabel: 'Dailymotion',
          providerId: 'dailymotion',
        };
      }
    }

    // 6. Facebook Videos (facebook.com / fb.watch)
    if (host === 'facebook.com' || host === 'm.facebook.com' || host === 'fb.watch') {
      return {
        embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(trimmed)}&show_text=false&autoplay=true`,
        providerLabel: 'Facebook Video',
        providerId: 'facebook',
      };
    }

    // 7. Instagram Reels / Posts / IGTV
    const ig = extractInstagramMedia(trimmed);
    if (ig) {
      return {
        embedUrl: ig.embedUrl,
        providerLabel: ig.kind === 'reel' ? 'Instagram Reel' : 'Instagram Video',
        providerId: 'instagram',
      };
    }
  } catch {
    return null;
  }

  return null;
}

function resolveYouTubeEmbed(rawUrl: string): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (videoId) {
    return `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  }

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      // /channel/UC.../live
      if (parts[0] === 'channel' && parts[1] && /^UC[a-zA-Z0-9_-]{10,40}$/.test(parts[1])) {
        return `https://www.youtube.com/embed/live_stream?channel=${parts[1]}&autoplay=1&rel=0&modestbranding=1&playsinline=1`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resolves public Facebook Live / Video / Watch / Reel URLs into Facebook's official Video Plugin iframe.
 */
function resolveFacebookEmbed(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^(www|m|web)\./, '').toLowerCase();
    if (host === 'facebook.com' || host === 'fb.watch') {
      if (parsed.pathname.includes('/plugins/video.php')) {
        return rawUrl;
      }
      return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        rawUrl
      )}&show_text=false&autoplay=true&allowfullscreen=true`;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Detects TikTok video embeds (/video/ID) vs TikTok Live (/@user/live or shortlinks).
 * TikTok Live streams are extracted server-side via /api/tiktok-live into an in-app HLS stream.
 */
function resolveTikTok(rawUrl: string): { mode: 'iframe' | 'tiktok_live'; embedUrl: string | null } | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^(www|m)\./, '').toLowerCase();
    if (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
      const videoMatch = parsed.pathname.match(/\/video\/(\d{6,25})/);
      if (videoMatch && videoMatch[1]) {
        return {
          mode: 'iframe',
          embedUrl: `https://www.tiktok.com/embed/v2/${videoMatch[1]}`,
        };
      }
      return {
        mode: 'tiktok_live',
        embedUrl: null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Extracts canonical Instagram Reel / Post / IGTV embed info from public Instagram URLs:
 * - https://www.instagram.com/reel/<SHORTCODE>/
 * - https://www.instagram.com/reels/<SHORTCODE>/
 * - https://www.instagram.com/<user>/reel/<SHORTCODE>/
 * - https://www.instagram.com/p/<SHORTCODE>/
 * - https://www.instagram.com/tv/<SHORTCODE>/
 * - https://instagr.am/p/<SHORTCODE>/
 */
export function extractInstagramMedia(
  rawUrl: string
): { kind: 'reel' | 'p' | 'tv'; shortcode: string; embedUrl: string } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^(www|m)\./, '').toLowerCase();
    if (host !== 'instagram.com' && host !== 'instagr.am') return null;

    const match = parsed.pathname.match(/\/(reel|reels|p|tv)\/([a-zA-Z0-9_-]{5,30})(?:\/|$)/i);
    if (!match || !match[2]) return null;
    const rawKind = match[1].toLowerCase();
    const kind: 'reel' | 'p' | 'tv' = rawKind === 'reels' ? 'reel' : (rawKind as 'reel' | 'p' | 'tv');
    const shortcode = match[2];
    return {
      kind,
      shortcode,
      embedUrl: `https://www.instagram.com/${kind}/${shortcode}/embed/`,
    };
  } catch {
    return null;
  }
}

export function detectEventPlatform(rawUrl: string): EventPlatform {
  const lower = rawUrl.trim().toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'facebook';
  if (lower.includes('tiktok.com')) return 'tiktok';
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'instagram';
  return 'direct';
}

export function isSocialLiveUrl(rawUrl: string): boolean {
  const p = detectEventPlatform(rawUrl);
  return p === 'youtube' || p === 'facebook' || p === 'tiktok' || p === 'instagram';
}

export function resolveLiveStream(rawUrl: string): ResolvedLiveStream {
  const trimmed = rawUrl.trim();
  const platform = detectEventPlatform(trimmed);

  if (platform === 'youtube') {
    const embedUrl = resolveYouTubeEmbed(trimmed);
    if (embedUrl) {
      return {
        platform: 'youtube',
        platformLabel: 'YouTube Live',
        mode: 'iframe',
        embedUrl,
        originalUrl: trimmed,
        supportsDirectTvEmbed: true,
      };
    }
  }

  if (platform === 'facebook') {
    const embedUrl = resolveFacebookEmbed(trimmed);
    if (embedUrl) {
      return {
        platform: 'facebook',
        platformLabel: 'Facebook Live',
        mode: 'iframe',
        embedUrl,
        originalUrl: trimmed,
        supportsDirectTvEmbed: true,
      };
    }
  }

  if (platform === 'tiktok') {
    const tk = resolveTikTok(trimmed);
    if (tk) {
      return {
        platform: 'tiktok',
        platformLabel: tk.mode === 'iframe' ? 'TikTok Video' : 'TikTok Live',
        mode: tk.mode,
        embedUrl: tk.embedUrl,
        originalUrl: trimmed,
        supportsDirectTvEmbed: true,
      };
    }
  }

  if (platform === 'instagram') {
    const ig = extractInstagramMedia(trimmed);
    if (ig) {
      return {
        platform: 'instagram',
        platformLabel: ig.kind === 'reel' ? 'Instagram Reel' : 'Instagram Video',
        mode: 'iframe',
        embedUrl: ig.embedUrl,
        originalUrl: trimmed,
        supportsDirectTvEmbed: true,
      };
    }
    return {
      platform: 'instagram',
      platformLabel: 'Instagram',
      mode: 'instagram_share',
      embedUrl: null,
      originalUrl: trimmed,
      supportsDirectTvEmbed: true,
    };
  }

  return {
    platform: 'direct',
    platformLabel: 'Señal Directa HD',
    mode: 'hls_video',
    embedUrl: null,
    originalUrl: trimmed,
    supportsDirectTvEmbed: true,
  };
}
