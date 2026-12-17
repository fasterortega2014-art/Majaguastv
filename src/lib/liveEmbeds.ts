import type { EventPlatform } from '../types/tv';

export type ResolvedStreamMode = 'iframe' | 'hls_video' | 'tiktok_live_qr';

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
function resolveYouTubeEmbed(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
      }
      return null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);

      // /watch?v=VIDEO_ID
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
        return `https://www.youtube.com/embed/${vParam}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
      }

      // /live/VIDEO_ID, /shorts/VIDEO_ID, /embed/VIDEO_ID
      if (
        (parts[0] === 'live' || parts[0] === 'shorts' || parts[0] === 'embed') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1])
      ) {
        return `https://www.youtube.com/embed/${parts[1]}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
      }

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
 * Note: TikTok blocks iframe embedding on live pages via X-Frame-Options/CSP,
 * so TikTok Live links cleanly use QR-to-phone + direct launch fallback.
 */
function resolveTikTok(rawUrl: string): { mode: 'iframe' | 'tiktok_live_qr'; embedUrl: string | null } | null {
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
        mode: 'tiktok_live_qr',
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
        supportsDirectTvEmbed: tk.mode === 'iframe',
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
