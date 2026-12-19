import type { EventPlatform } from '../types/tv';

export type ResolvedStreamMode = 'iframe' | 'hls_video' | 'tiktok_live';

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
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) return vParam;

      if (
        (parts[0] === 'live' || parts[0] === 'shorts' || parts[0] === 'embed') &&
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

export function detectEventPlatform(rawUrl: string): EventPlatform {
  const lower = rawUrl.trim().toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'facebook';
  if (lower.includes('tiktok.com')) return 'tiktok';
  return 'direct';
}

export function isSocialLiveUrl(rawUrl: string): boolean {
  const p = detectEventPlatform(rawUrl);
  return p === 'youtube' || p === 'facebook' || p === 'tiktok';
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

  return {
    platform: 'direct',
    platformLabel: 'Señal Directa HD',
    mode: 'hls_video',
    embedUrl: null,
    originalUrl: trimmed,
    supportsDirectTvEmbed: true,
  };
}
