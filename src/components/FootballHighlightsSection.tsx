import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Hls from 'hls.js';
import {
  Trophy,
  Play,
  Pause,
  Maximize,
  Minimize,
  Search,
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  ArrowLeft,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import {
  FOOTBALL_COMPETITIONS,
  type FootballCompetition,
  type FootballHighlight,
} from '../types/tv';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';
import {
  extractGoogleDriveFileId,
  extractYouTubeVideoId,
  getGoogleDrivePreviewUrl,
  resolveVodEmbedUrl,
} from '../lib/liveEmbeds';
import { isUploadedMediaUri, useResolvedMediaUrl } from '../lib/mediaStorage';
import { auth } from '../lib/firebase';
import {
  applyQualityCapToHls,
  buildOptimizedHlsConfig,
  getReconnectDelayMs,
  useQualityMode,
} from '../lib/bandwidthManager';
import { focusFirstInteractiveElement } from '../hooks/useGlobalSpatialNavigation';

interface FootballHighlightsSectionProps {
  highlights: FootballHighlight[];
  isAdmin: boolean;
  activeTheaterHighlightId: string | null;
  onSelectTheaterHighlight: (highlightId: string | null) => void;
  onOpenAdminUpload?: () => void;
}

function formatVideoTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildYouTubeCinemaUrl(videoId: string, useNoCookie: boolean): string {
  const host = useNoCookie ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
  const params = new URLSearchParams({
    autoplay: '1',
    enablejsapi: '1',
    rel: '0',
    modestbranding: '1',
    iv_load_policy: '3',
    playsinline: '1',
    fs: '1',
  });
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    params.set('origin', window.location.origin);
    params.set('widget_referrer', window.location.href);
  }
  return `${host}/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

function isLiveFootballMatch(item: FootballHighlight): boolean {
  return item.matchDate.trim().toUpperCase().startsWith('EN VIVO');
}

function isDirectMediaStreamUrl(rawUrl: string): boolean {
  const clean = rawUrl.trim().toLowerCase().split('?')[0].split('#')[0];
  return /\.(m3u8|mp4|webm|mov|m4v|ogg|ts)$/.test(clean);
}

function unwrapBase64EmbedUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return rawUrl.trim();
    const rParam = parsed.searchParams.get('r') || parsed.searchParams.get('get');
    if (!rParam || rParam.length < 12 || rParam.length > 1024) return parsed.toString();
    const normalized = rParam.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded = atob(padded).trim();
    if (decoded.startsWith('https://')) {
      const target = new URL(decoded);
      if (target.protocol === 'https:' && !target.username && !target.password) {
        return target.toString();
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

function getSafeHttpsWebEmbedUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || isDirectMediaStreamUrl(trimmed)) return null;
  try {
    const unwrapped = unwrapBase64EmbedUrl(trimmed);
    const parsed = new URL(unwrapped);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function getSourceBadgeLabel(item: FootballHighlight): string {
  if (isLiveFootballMatch(item)) return 'Señal en Vivo en App';
  if (isUploadedMediaUri(item.youtubeUrl)) return 'Video Directo HD';
  if (item.youtubeVideoId || extractYouTubeVideoId(item.youtubeUrl)) return 'YouTube en App';
  if (extractGoogleDriveFileId(item.youtubeUrl)) return 'Video Directo HD';
  const embed = resolveVodEmbedUrl(item.youtubeUrl);
  if (embed) return `${embed.providerLabel} en App`;
  if (getSafeHttpsWebEmbedUrl(item.youtubeUrl)) return 'Reproductor en App';
  return 'Video HD';
}

const HighlightThumbImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const { resolvedUrl } = useResolvedMediaUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedUrl]);

  const finalSrc = !failed && resolvedUrl ? resolvedUrl : ARTWORK_ASSETS.sports;

  return (
    <img
      src={finalSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed) setFailed(true);
      }}
      className={className}
    />
  );
};

interface FootballCinemaPlayerProps {
  highlight: FootballHighlight;
  hasMultiple: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

/**
 * Full-viewport in-app Smart TV Cinema Player for Football Highlights.
 * Plays the ENTIRE video directly inside the app with zero external redirects:
 * - YouTube (sandboxed no-popup iframe + YouTube postMessage Play/Pause/Seek + Error 101/150/153 detection)
 * - Google Drive (native HTML5 <video> via /api/gdrive-stream with direct & sandboxed preview fallback)
 * - Direct .mp4 / .webm / .m3u8 HLS & device-uploaded media:// (native HTML5 <video> + HLS.js)
 * - Vimeo / Dailymotion / Facebook Video (sandboxed in-app iframe)
 */
const FootballCinemaPlayer: React.FC<FootballCinemaPlayerProps> = ({
  highlight,
  hasMultiple,
  onPrev,
  onNext,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [qualityMode] = useQualityMode();
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [useNoCookie, setUseNoCookie] = useState(false);
  const [ytErrorCode, setYtErrorCode] = useState<number | null>(null);
  const [ytTriedAlternateHost, setYtTriedAlternateHost] = useState(false);
  const [gdriveStage, setGdriveStage] = useState<'proxy' | 'direct' | 'embed'>('proxy');
  const [nativeState, setNativeState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [reconnecting, setReconnecting] = useState(false);

  // Resolved live football embed state (unwraps Pelota Libre wrapper -> direct native HLS with sound controls!)
  const [embedResolveState, setEmbedResolveState] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [resolvedDirectHls, setResolvedDirectHls] = useState<string | null>(null);
  const [resolvedCleanEmbed, setResolvedCleanEmbed] = useState<string | null>(null);
  const [resolvedUnwrappedUrl, setResolvedUnwrappedUrl] = useState<string | null>(null);
  const [embedFallbackStage, setEmbedFallbackStage] = useState<'native' | 'clean_iframe' | 'unwrapped'>('native');

  const rawUrl = highlight.youtubeUrl.trim();
  const isUploaded = isUploadedMediaUri(rawUrl);
  const { resolvedUrl: resolvedUploadedUrl, loading: uploadedLoading, error: uploadedError } =
    useResolvedMediaUrl(isUploaded ? rawUrl : '');

  const ytVideoId = useMemo(
    () => (isUploaded ? '' : highlight.youtubeVideoId || extractYouTubeVideoId(rawUrl) || ''),
    [isUploaded, highlight.youtubeVideoId, rawUrl]
  );

  const gdriveFileId = useMemo(
    () => (isUploaded || ytVideoId ? null : extractGoogleDriveFileId(rawUrl)),
    [isUploaded, ytVideoId, rawUrl]
  );

  const thirdPartyEmbed = useMemo(() => {
    if (isUploaded || ytVideoId || gdriveFileId) return null;
    return resolveVodEmbedUrl(rawUrl);
  }, [isUploaded, ytVideoId, gdriveFileId, rawUrl]);

  const genericWebEmbedUrl = useMemo(() => {
    if (isUploaded || ytVideoId || gdriveFileId || thirdPartyEmbed) return null;
    return getSafeHttpsWebEmbedUrl(rawUrl);
  }, [isUploaded, ytVideoId, gdriveFileId, thirdPartyEmbed, rawUrl]);

  // Resolve Pelota Libre / external football embed wrappers into direct CORS-enabled HLS whenever possible
  useEffect(() => {
    if (!genericWebEmbedUrl) {
      setEmbedResolveState('idle');
      setResolvedDirectHls(null);
      setResolvedCleanEmbed(null);
      setResolvedUnwrappedUrl(null);
      setEmbedFallbackStage('native');
      return;
    }

    let cancelled = false;
    setEmbedResolveState('loading');
    setResolvedDirectHls(null);
    setResolvedCleanEmbed(null);
    setResolvedUnwrappedUrl(genericWebEmbedUrl);
    setEmbedFallbackStage('native');

    void (async () => {
      try {
        const token = (await auth.currentUser?.getIdToken()) || '';
        if (!token || cancelled) {
          if (!cancelled) {
            setEmbedFallbackStage('unwrapped');
            setEmbedResolveState('ready');
          }
          return;
        }
        const res = await fetch(
          `/api/football-resolve?url=${encodeURIComponent(rawUrl)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const data = (await res.json()) as {
          ok?: boolean;
          directHlsUrl?: string | null;
          cleanEmbedUrl?: string | null;
          unwrappedUrl?: string | null;
        };
        if (cancelled) return;
        if (res.ok && data.ok) {
          if (data.unwrappedUrl) setResolvedUnwrappedUrl(data.unwrappedUrl);
          if (data.cleanEmbedUrl) setResolvedCleanEmbed(data.cleanEmbedUrl);
          if (data.directHlsUrl) {
            setResolvedDirectHls(data.directHlsUrl);
            setEmbedFallbackStage('native');
          } else {
            setEmbedFallbackStage(data.cleanEmbedUrl ? 'clean_iframe' : 'unwrapped');
          }
        } else {
          setEmbedFallbackStage('unwrapped');
        }
      } catch {
        if (!cancelled) setEmbedFallbackStage('unwrapped');
      } finally {
        if (!cancelled) setEmbedResolveState('ready');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [genericWebEmbedUrl, rawUrl, reloadKey]);

  const usingResolvedNativeHls =
    Boolean(genericWebEmbedUrl && resolvedDirectHls && embedFallbackStage === 'native');

  const playerKind: 'youtube' | 'gdrive_embed' | 'other_embed' | 'web_embed' | 'native' = useMemo(() => {
    if (ytVideoId) return 'youtube';
    if (gdriveFileId && gdriveStage === 'embed') return 'gdrive_embed';
    if (thirdPartyEmbed) return 'other_embed';
    if (genericWebEmbedUrl) {
      if (usingResolvedNativeHls) return 'native';
      return 'web_embed';
    }
    return 'native';
  }, [ytVideoId, gdriveFileId, gdriveStage, thirdPartyEmbed, genericWebEmbedUrl, usingResolvedNativeHls]);

  const nativeVideoUrl = useMemo(() => {
    if (playerKind !== 'native') return '';
    if (usingResolvedNativeHls && resolvedDirectHls) return resolvedDirectHls;
    if (isUploaded) return resolvedUploadedUrl;
    if (gdriveFileId) {
      return gdriveStage === 'proxy'
        ? `/api/gdrive-stream?id=${encodeURIComponent(gdriveFileId)}`
        : `https://drive.usercontent.google.com/download?id=${encodeURIComponent(gdriveFileId)}&export=download&confirm=t`;
    }
    return rawUrl;
  }, [
    playerKind,
    usingResolvedNativeHls,
    resolvedDirectHls,
    isUploaded,
    resolvedUploadedUrl,
    gdriveFileId,
    gdriveStage,
    rawUrl,
  ]);

  // Reset player state when switching highlight
  useEffect(() => {
    setIsPlaying(true);
    setIsMuted(false);
    setCurrentTime(0);
    setDuration(0);
    setUseNoCookie(false);
    setYtErrorCode(null);
    setYtTriedAlternateHost(false);
    setGdriveStage('proxy');
    setNativeState('loading');
    setReloadKey(0);
  }, [highlight.id]);

  // Lock page scroll & auto-focus Smart TV Cinema bar on open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = window.requestAnimationFrame(() => {
      focusFirstInteractiveElement(containerRef.current || undefined);
    });
    const timer = window.setTimeout(() => {
      focusFirstInteractiveElement(containerRef.current || undefined);
    }, 150);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [highlight.id]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Listen for YouTube IFrame API postMessage state & error events (catches Error 101 / 150 / 153)
  useEffect(() => {
    if (playerKind !== 'youtube') return;

    const handleMessage = (event: MessageEvent) => {
      if (
        typeof event.origin !== 'string' ||
        (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com'))
      ) {
        return;
      }

      let payload: Record<string, unknown> | null = null;
      if (typeof event.data === 'string') {
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        payload = event.data as Record<string, unknown>;
      }
      if (!payload) return;

      if (payload.event === 'onError' && typeof payload.info === 'number') {
        const code = payload.info;
        if (code === 101 || code === 150 || code === 153 || code === 100) {
          if (!ytTriedAlternateHost) {
            setYtTriedAlternateHost(true);
            setUseNoCookie((prev) => !prev);
            setReloadKey((k) => k + 1);
          } else {
            setYtErrorCode(code);
          }
        }
        return;
      }

      if (payload.event === 'infoDelivery' && payload.info && typeof payload.info === 'object') {
        const info = payload.info as Record<string, unknown>;
        if (typeof info.playerState === 'number') {
          if (info.playerState === 1 || info.playerState === 3) {
            setIsPlaying(true);
            setYtErrorCode(null);
          } else if (info.playerState === 2 || info.playerState === 0) {
            setIsPlaying(false);
          }
        }
        if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)) {
          setCurrentTime(info.currentTime);
        }
        if (typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0) {
          setDuration(info.duration);
        }
        if (typeof info.muted === 'boolean') {
          setIsMuted(info.muted);
        }
        if (typeof info.errorCode === 'number' && info.errorCode > 0) {
          const code = info.errorCode;
          if (!ytTriedAlternateHost) {
            setYtTriedAlternateHost(true);
            setUseNoCookie((prev) => !prev);
            setReloadKey((k) => k + 1);
          } else {
            setYtErrorCode(code);
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [playerKind, ytTriedAlternateHost]);

  const postYouTubeCommand = useCallback((func: string, args: unknown[] = []) => {
    const frame = iframeRef.current;
    if (!frame?.contentWindow) return;
    try {
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {
      // Ignore cross-origin messaging errors
    }
  }, []);

  const handleYouTubeIframeLoad = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame?.contentWindow) return;
    try {
      // Register YouTube IFrame API listener so we receive playerState, currentTime, and onError events
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
        '*'
      );
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }),
        '*'
      );
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
        '*'
      );
    } catch {
      // Ignore
    }
  }, []);

  // Native HTML5 / HLS / Google Drive / Uploaded MP4 playback engine
  useEffect(() => {
    if (playerKind !== 'native') {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      return;
    }

    const video = videoRef.current;
    if (!video || !nativeVideoUrl) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let stallTimer: number | null = null;
    let retryCount = 0;
    let mediaRetryCount = 0;
    setNativeState('loading');
    setReconnecting(false);

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const clearStallTimer = () => {
      if (stallTimer !== null) {
        window.clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const onVideoWaiting = () => {
      if (cancelled || video.paused || stallTimer !== null) return;
      stallTimer = window.setTimeout(() => {
        stallTimer = null;
        if (cancelled || video.paused || video.readyState >= 3) return;
        const hls = hlsRef.current;
        if (hls) {
          setReconnecting(true);
          hls.startLoad();
        }
      }, 9_000);
    };

    const onVideoPlayingClear = () => {
      if (cancelled) return;
      retryCount = 0;
      mediaRetryCount = 0;
      clearReconnectTimer();
      clearStallTimer();
      setReconnecting(false);
    };

    video.addEventListener('waiting', onVideoWaiting);
    video.addEventListener('stalled', onVideoWaiting);
    video.addEventListener('playing', onVideoPlayingClear);

    const cleanup = () => {
      cancelled = true;
      clearReconnectTimer();
      clearStallTimer();
      video.removeEventListener('waiting', onVideoWaiting);
      video.removeEventListener('stalled', onVideoWaiting);
      video.removeEventListener('playing', onVideoPlayingClear);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
    };

    const isHls = !isUploaded && !gdriveFileId && nativeVideoUrl.toLowerCase().includes('.m3u8');

    const tryAutoplay = () => {
      video.muted = false;
      const p = video.play();
      if (p !== undefined) {
        p.then(() => {
          setIsPlaying(true);
          setIsMuted(false);
          setNativeState('playing');
        }).catch(() => {
          video.muted = true;
          setIsMuted(true);
          video
            .play()
            .then(() => {
              setIsPlaying(true);
              setNativeState('playing');
            })
            .catch(() => {
              setIsPlaying(false);
              setNativeState('playing');
            });
        });
      }
    };

    const onTimeUpdate = () => setCurrentTime(video.currentTime || 0);
    const onLoadedMeta = () => setDuration(video.duration || 0);

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMeta);

    if (isHls && Hls.isSupported()) {
      const hls = new Hls(
        buildOptimizedHlsConfig(qualityModeRef.current, usingResolvedNativeHls ? 'live' : 'vod')
      );
      hlsRef.current = hls;
      hls.loadSource(nativeVideoUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        applyQualityCapToHls(hls, qualityModeRef.current);
        tryAutoplay();
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          mediaRetryCount += 1;
          if (mediaRetryCount > 2) {
            hls.swapAudioCodec();
            mediaRetryCount = 0;
          }
          hls.recoverMediaError();
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && retryCount < 3) {
          clearReconnectTimer();
          retryCount += 1;
          setReconnecting(true);
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            if (!cancelled && hlsRef.current === hls) {
              hls.startLoad();
            }
          }, getReconnectDelayMs(retryCount));
        } else if (usingResolvedNativeHls) {
          setReconnecting(false);
          // Automatic fallback to unwrapped clean iframe if direct HLS token is IP-bound or expired
          setEmbedFallbackStage(resolvedCleanEmbed ? 'clean_iframe' : 'unwrapped');
        } else {
          setReconnecting(false);
          setNativeState('error');
        }
      });
    } else {
      let started = false;
      const onReady = () => {
        if (cancelled || started) return;
        started = true;
        tryAutoplay();
      };
      const onError = () => {
        if (cancelled || !video.getAttribute('src')) return;
        if (usingResolvedNativeHls) {
          setEmbedFallbackStage(resolvedCleanEmbed ? 'clean_iframe' : 'unwrapped');
          return;
        }
        if (gdriveFileId) {
          if (gdriveStage === 'proxy') {
            setGdriveStage('direct');
            return;
          }
          if (gdriveStage === 'direct') {
            setGdriveStage('embed');
            return;
          }
        }
        setNativeState('error');
      };
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onError);
      video.src = nativeVideoUrl;
      video.load();

      return () => {
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onError);
        video.removeEventListener('timeupdate', onTimeUpdate);
        video.removeEventListener('loadedmetadata', onLoadedMeta);
        cleanup();
      };
    }

    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onLoadedMeta);
      cleanup();
    };
  }, [
    playerKind,
    nativeVideoUrl,
    isUploaded,
    gdriveFileId,
    gdriveStage,
    usingResolvedNativeHls,
    resolvedCleanEmbed,
    reloadKey,
  ]);

  // Automatically unmute native player on first Smart TV remote keypress or click if autoplay started muted
  useEffect(() => {
    if (playerKind !== 'native' || !isMuted) return;
    const unmuteOnInteract = () => {
      const video = videoRef.current;
      if (video && video.muted) {
        video.muted = false;
        video.volume = 1;
        setIsMuted(false);
        if (video.paused) {
          video.play().then(() => setIsPlaying(true)).catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', unmuteOnInteract, { once: true });
    window.addEventListener('pointerdown', unmuteOnInteract, { once: true });
    return () => {
      window.removeEventListener('keydown', unmuteOnInteract);
      window.removeEventListener('pointerdown', unmuteOnInteract);
    };
  }, [playerKind, isMuted]);

  useEffect(() => {
    applyQualityCapToHls(hlsRef.current, qualityMode);
  }, [qualityMode]);

  const togglePlayPause = () => {
    if (playerKind === 'youtube') {
      const nextPlaying = !isPlaying;
      postYouTubeCommand(nextPlaying ? 'playVideo' : 'pauseVideo');
      setIsPlaying(nextPlaying);
      return;
    }
    if (playerKind === 'native') {
      const video = videoRef.current;
      if (!video) return;
      if (video.paused) {
        video.play().then(() => setIsPlaying(true)).catch(() => {});
      } else {
        video.pause();
        setIsPlaying(false);
      }
      return;
    }
    iframeRef.current?.focus();
  };

  const seekBy = (deltaSec: number) => {
    if (playerKind === 'youtube') {
      const target = Math.max(0, currentTime + deltaSec);
      postYouTubeCommand('seekTo', [target, true]);
      setCurrentTime(target);
      return;
    }
    if (playerKind === 'native') {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      const next = Math.max(0, Math.min(video.duration, video.currentTime + deltaSec));
      video.currentTime = next;
      setCurrentTime(next);
    }
  };

  const toggleMute = () => {
    if (playerKind === 'youtube') {
      const nextMuted = !isMuted;
      postYouTubeCommand(nextMuted ? 'mute' : 'unMute');
      setIsMuted(nextMuted);
      return;
    }
    if (playerKind === 'native') {
      const video = videoRef.current;
      if (!video) return;
      video.muted = !video.muted;
      setIsMuted(video.muted);
    }
  };

  const handleScrub = (nextSec: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleReload = () => {
    setYtErrorCode(null);
    setYtTriedAlternateHost(false);
    setGdriveStage('proxy');
    setNativeState('loading');
    setReloadKey((k) => k + 1);
  };

  const isLiveMatch = isLiveFootballMatch(highlight);
  const hasMatchup = Boolean(highlight.homeTeam && highlight.awayTeam);
  const headlineText = hasMatchup
    ? `${highlight.homeTeam} ${highlight.score || 'vs'} ${highlight.awayTeam}`
    : highlight.title;

  const embedUrl =
    playerKind === 'youtube'
      ? buildYouTubeCinemaUrl(ytVideoId, useNoCookie)
      : playerKind === 'gdrive_embed' && gdriveFileId
        ? getGoogleDrivePreviewUrl(gdriveFileId)
        : playerKind === 'web_embed'
          ? embedFallbackStage === 'clean_iframe' && resolvedCleanEmbed
            ? resolvedCleanEmbed
            : resolvedUnwrappedUrl || genericWebEmbedUrl || ''
          : thirdPartyEmbed?.embedUrl || '';

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Reproductor de ${headlineText}`}
      className="fixed inset-0 z-[100] bg-black flex flex-col w-screen h-screen h-[100dvh] overflow-hidden select-none"
    >
      {/* SLIM SMART TV CINEMA HEADER (Always visible, D-pad friendly, fits 100% on TV) */}
      <div className="z-30 flex items-center justify-between gap-3 px-4 sm:px-6 h-14 shrink-0 bg-[#07110E]/96 border-b border-white/10">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="tv-focus inline-flex items-center gap-1.5 h-10 px-3 sm:px-3.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Volver</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              {isLiveMatch && (
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-red-400 shrink-0">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  EN VIVO
                </span>
              )}
              <p className="font-display text-sm sm:text-base font-bold text-white truncate leading-tight">
                {headlineText}
              </p>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              <span className="text-[#85E62E] font-medium">{highlight.competition}</span>
              {highlight.matchDate ? ` · ${highlight.matchDate}` : ''}
              {duration > 0 ? ` · ${formatVideoTime(currentTime)} / ${formatVideoTime(duration)}` : ''}
            </p>
          </div>
        </div>

        {/* Smart TV Playback & Navigation Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {(playerKind === 'youtube' || playerKind === 'native') ? (
            <>
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={togglePlayPause}
                className="tv-focus inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current shrink-0" />
                    <span className="hidden sm:inline">Pausar</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span className="hidden sm:inline">Reproducir</span>
                  </>
                )}
              </button>

              {!usingResolvedNativeHls && (
                <>
                  <button
                    type="button"
                    onClick={() => seekBy(-15)}
                    aria-label="Retroceder 15 segundos"
                    className="tv-focus hidden md:inline-flex items-center gap-1 h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-mono whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    15s
                  </button>

                  <button
                    type="button"
                    onClick={() => seekBy(15)}
                    aria-label="Adelantar 15 segundos"
                    className="tv-focus hidden md:inline-flex items-center gap-1 h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-mono whitespace-nowrap cursor-pointer"
                  >
                    15s
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                className={`tv-focus inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                  isMuted
                    ? 'bg-amber-400 hover:bg-amber-300 text-[#051004]'
                    : 'bg-white/10 hover:bg-white/20 text-[#85E62E]'
                }`}
              >
                {isMuted ? (
                  <>
                    <VolumeX className="w-4 h-4 shrink-0" />
                    <span>Activar Sonido</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Sonido ON</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              data-tv-autofocus="true"
              onClick={togglePlayPause}
              className="tv-focus inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span>Reproducir / Audio</span>
            </button>
          )}

          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={onPrev}
                aria-label="Resumen anterior"
                className="tv-focus h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden lg:inline">Anterior</span>
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Siguiente resumen"
                className="tv-focus h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span className="hidden lg:inline">Siguiente</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleReload}
            aria-label="Recargar video"
            title="Recargar video"
            className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-amber-300" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            className="tv-focus inline-flex items-center gap-1.5 h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Salir' : 'Pantalla'}</span>
          </button>
        </div>
      </div>

      {/* FULL-SCREEN CENTERED 16:9 IN-APP VIDEO STAGE (Zero redirects outside the app) */}
      <div className="relative flex-1 min-h-0 w-full bg-black flex items-center justify-center overflow-hidden">
        {playerKind === 'native' ? (
          <>
            <video
              ref={videoRef}
              playsInline
              preload="auto"
              onClick={togglePlayPause}
              onPlaying={() => {
                setIsPlaying(true);
                setNativeState('playing');
              }}
              onPause={() => setIsPlaying(false)}
              className="w-full h-full object-contain bg-black cursor-pointer"
            />

            {/* Loading state for uploaded / Drive / HLS videos */}
            {(uploadedLoading || (nativeState === 'loading' && !uploadedError)) && (
              <div className="absolute inset-0 z-10 bg-[#06100C]/90 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <Loader2 className="w-9 h-9 text-[#85E62E] animate-spin" />
                <p className="font-display text-base font-semibold text-white">
                  {isLiveMatch ? 'Conectando partido en vivo...' : 'Cargando resumen completo...'}
                </p>
              </div>
            )}

            {/* Centered big Play button when paused */}
            {nativeState === 'playing' && !isPlaying && (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={togglePlayPause}
                aria-label="Reproducir video"
                className="tv-focus absolute z-20 inline-flex items-center gap-2.5 px-8 py-4 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-lg font-bold shadow-[0_18px_45px_rgba(0,0,0,0.8)] cursor-pointer"
              >
                <Play className="w-6 h-6 fill-current" />
                <span>Reproducir</span>
              </button>
            )}

            {/* Centered big Unmute button when autoplay started muted */}
            {nativeState === 'playing' && isPlaying && isMuted && (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={toggleMute}
                aria-label="Activar sonido"
                className="tv-focus absolute z-20 inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-base font-bold shadow-[0_18px_45px_rgba(0,0,0,0.8)] cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
                <span>Activar Sonido</span>
              </button>
            )}

            {/* Subtle auto-reconnect indicator for live football */}
            {reconnecting && nativeState === 'playing' && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute top-5 left-5 z-20 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-black/78 border border-amber-300/35 text-amber-200 text-xs font-semibold backdrop-blur-md"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Reconectando señal en vivo...</span>
              </div>
            )}

            {/* Native Video Error state */}
            {(uploadedError || nativeState === 'error') && (
              <div className="absolute inset-0 z-20 bg-[#06100C]/94 flex flex-col items-center justify-center gap-4 p-6 text-center">
                <AlertTriangle className="w-10 h-10 text-amber-300" />
                <div className="space-y-1 max-w-md">
                  <h3 className="font-display text-lg font-bold text-white">
                    No se pudo reproducir este archivo de video
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    Verifica tu conexión a internet o prueba recargando el reproductor.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleReload}
                    className="tv-focus h-10 px-4 rounded-xl bg-[#6BBF1A] text-[#051004] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Reintentar
                  </button>
                  {hasMultiple && (
                    <button
                      type="button"
                      onClick={onNext}
                      className="tv-focus h-10 px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      Siguiente resumen
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Clean bottom timeline scrubber for native videos */}
            {nativeState === 'playing' && duration > 0 && (
              <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-6 pt-10 pb-5">
                <div className="max-w-5xl mx-auto flex items-center gap-3">
                  <span className="font-mono tabular-nums text-xs text-slate-200 w-12 shrink-0">
                    {formatVideoTime(currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={1}
                    value={currentTime}
                    onChange={(e) => handleScrub(Number(e.target.value))}
                    aria-label="Línea de tiempo del resumen"
                    className="flex-1 accent-[#6BBF1A] cursor-pointer"
                  />
                  <span className="font-mono tabular-nums text-xs text-slate-400 w-12 text-right shrink-0">
                    {formatVideoTime(duration)}
                  </span>
                </div>
              </div>
            )}
          </>
        ) : playerKind === 'web_embed' && embedResolveState === 'loading' ? (
          <div className="w-full h-full bg-[#050C09] flex flex-col items-center justify-center gap-3 p-6 text-center">
            <Loader2 className="w-9 h-9 text-[#85E62E] animate-spin" />
            <p className="font-display text-base sm:text-lg font-semibold text-white">
              Conectando señal en vivo HD con control de sonido...
            </p>
            <p className="text-xs text-slate-400">
              Quitando pantalla externa y preparando audio para Smart TV
            </p>
          </div>
        ) : (
          <div className="relative h-full max-h-full aspect-video max-w-full mx-auto bg-black flex items-center justify-center overflow-hidden">
            {/* Sandboxed zero-redirect iframe (exact centered 16:9 fit so Play/Fullscreen controls never clip on Smart TV) */}
            <iframe
              ref={iframeRef}
              key={`${highlight.id}-${useNoCookie ? 'nc' : 'yt'}-${gdriveStage}-${embedFallbackStage}-${reloadKey}`}
              src={embedUrl}
              title={headlineText}
              tabIndex={0}
              onLoad={playerKind === 'youtube' ? handleYouTubeIframeLoad : undefined}
              sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0 bg-black"
            />

            {/* Shield Drive pop-out button if Drive preview fallback is active */}
            {playerKind === 'gdrive_embed' && (
              <div
                aria-hidden="true"
                className="absolute top-0 right-0 z-20 w-24 h-20 bg-black pointer-events-auto"
              />
            )}

            {/* Honest in-app recovery overlay if YouTube uploader blocked external embedding (Error 101 / 150 / 153) */}
            {playerKind === 'youtube' && ytErrorCode !== null && (
              <div className="absolute inset-0 z-30 bg-[#06100C]/95 flex flex-col items-center justify-center p-6 text-center">
                <div className="max-w-lg space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-300/35 flex items-center justify-center mx-auto">
                    <AlertTriangle className="w-6 h-6 text-amber-300" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-xl font-bold text-white">
                      El canal de YouTube bloqueó la reproducción externa
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      El dueño de este video en YouTube desactivó la opción para verlo dentro de
                      otras apps (código {ytErrorCode}). Para que se vea completo aquí, el
                      administrador puede colocar otro enlace de YouTube público, un enlace de
                      Google Drive o subir el video directo desde el Panel ISP.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleReload}
                      className="tv-focus h-10 px-4 rounded-xl bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Reintentar
                    </button>
                    {hasMultiple && (
                      <button
                        type="button"
                        onClick={onNext}
                        className="tv-focus h-10 px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        Ver siguiente resumen
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClose}
                      className="tv-focus h-10 px-4 rounded-xl bg-white/8 hover:bg-white/16 text-slate-200 text-xs font-medium cursor-pointer"
                    >
                      Volver a la lista
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Optional compact match notes strip at the very bottom if notes exist */}
      {highlight.notes && (
        <div className="shrink-0 px-4 sm:px-6 py-2 bg-[#07110E] border-t border-white/10 text-xs text-slate-300 truncate">
          <span className="text-amber-300 font-semibold mr-2">Resumen:</span>
          {highlight.notes}
        </div>
      )}
    </div>
  );
};

export const FootballHighlightsSection: React.FC<FootballHighlightsSectionProps> = ({
  highlights,
  isAdmin,
  activeTheaterHighlightId,
  onSelectTheaterHighlight,
  onOpenAdminUpload,
}) => {
  const [selectedCompetition, setSelectedCompetition] = useState<'Todos' | FootballCompetition>(
    'Todos'
  );
  const [searchTerm, setSearchTerm] = useState('');

  const availableCompetitions = useMemo(() => {
    const set = new Set(highlights.map((h) => h.competition));
    return FOOTBALL_COMPETITIONS.filter((c) => set.has(c));
  }, [highlights]);

  const filteredHighlights = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return highlights
      .filter((item) => {
        const compOk =
          selectedCompetition === 'Todos' || item.competition === selectedCompetition;
        const queryOk =
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.homeTeam.toLowerCase().includes(q) ||
          item.awayTeam.toLowerCase().includes(q) ||
          item.competition.toLowerCase().includes(q) ||
          item.notes.toLowerCase().includes(q);
        return compOk && queryOk;
      })
      .sort((a, b) => Number(isLiveFootballMatch(b)) - Number(isLiveFootballMatch(a)));
  }, [highlights, selectedCompetition, searchTerm]);

  const theaterHighlight = useMemo(
    () =>
      activeTheaterHighlightId
        ? highlights.find((h) => h.id === activeTheaterHighlightId) || null
        : null,
    [highlights, activeTheaterHighlightId]
  );

  const featuredHighlight = useMemo(
    () => filteredHighlights[0] || highlights[0] || null,
    [filteredHighlights, highlights]
  );

  const stepTheaterHighlight = useCallback(
    (delta: -1 | 1) => {
      const list = filteredHighlights.length > 0 ? filteredHighlights : highlights;
      if (list.length <= 1 || !theaterHighlight) return;
      const currentIdx = Math.max(0, list.findIndex((h) => h.id === theaterHighlight.id));
      const nextIdx = (currentIdx + delta + list.length) % list.length;
      onSelectTheaterHighlight(list[nextIdx].id);
    },
    [filteredHighlights, highlights, theaterHighlight, onSelectTheaterHighlight]
  );

  if (highlights.length === 0) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-amber-200/20 bg-[#0A1712] p-8 md:p-12 text-center shadow-2xl">
        <img
          src={ARTWORK_ASSETS.sports}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#07110E]/82 to-[#07110E]/68" />
        <div className="relative z-10 max-w-xl mx-auto space-y-4">
          <img
            src={BRAND_LOGO_PATH}
            alt="Majaguas.net16 C.A"
            referrerPolicy="no-referrer"
            className="h-11 w-auto object-contain mx-auto"
          />
          <p className="text-xs font-semibold text-amber-300">
            Zona Deportiva · Partidos en Vivo y Resúmenes
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white text-balance">
            Fútbol en Vivo y Resúmenes
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            Aquí aparecerán los partidos en vivo, resúmenes y mejores jugadas de Liga FUTVE,
            Champions League, LaLiga, Premier League, Copa Libertadores y torneos locales para
            verlos directo en pantalla completa dentro de la app.
          </p>
          {isAdmin && onOpenAdminUpload && (
            <div className="pt-2">
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={onOpenAdminUpload}
                className="tv-focus h-11 px-5 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-lg"
              >
                <Plus className="w-4 h-4" />
                Publicar partido o resumen
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  const featuredHasMatchup = Boolean(featuredHighlight?.homeTeam && featuredHighlight?.awayTeam);

  return (
    <section className="space-y-7 pb-6">
      {/* FULL-SCREEN IN-APP SMART TV CINEMA THEATER PLAYER */}
      {theaterHighlight &&
        typeof document !== 'undefined' &&
        createPortal(
          <FootballCinemaPlayer
            highlight={theaterHighlight}
            hasMultiple={(filteredHighlights.length > 0 ? filteredHighlights : highlights).length > 1}
            onPrev={() => stepTheaterHighlight(-1)}
            onNext={() => stepTheaterHighlight(1)}
            onClose={() => onSelectTheaterHighlight(null)}
          />,
          document.body
        )}

      {/* HEADER & SEARCH */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-amber-300">
            Partidos en vivo y resúmenes · Reproducción directa en pantalla completa
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-0.5 text-balance">
            Fútbol en Vivo y Resúmenes{' '}
            <span className="font-mono tabular-nums text-base font-semibold text-slate-400">
              ({filteredHighlights.length})
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar equipo, partido o torneo..."
              className="tv-focus w-full h-10 pl-10 pr-9 rounded-xl bg-[#0D1B16]/90 border border-amber-200/18 text-sm text-white placeholder:text-slate-400"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpiar búsqueda de partidos"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {isAdmin && onOpenAdminUpload && (
            <button
              type="button"
              onClick={onOpenAdminUpload}
              className="tv-focus h-10 px-4 rounded-xl bg-[#6BBF1A]/18 hover:bg-[#6BBF1A]/28 border border-[#85E62E]/40 text-[#B7F86E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Subir Partido / Resumen
            </button>
          )}
        </div>
      </div>

      {/* FEATURED MATCH HERO SPOTLIGHT (1 click launches Full-Screen Cinema Theater) */}
      {featuredHighlight && !searchTerm.trim() && (
        <div className="relative rounded-2xl overflow-hidden border border-amber-200/20 bg-[#08130F] shadow-[0_24px_65px_rgba(0,0,0,0.68)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-6 p-5 sm:p-7 flex flex-col justify-center space-y-3.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                {isLiveFootballMatch(featuredHighlight) && (
                  <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-red-400">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    EN VIVO
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#85E62E]">
                  <Trophy className="w-3.5 h-3.5 shrink-0" />
                  {featuredHighlight.competition}
                </span>
                {featuredHighlight.matchDate && !isLiveFootballMatch(featuredHighlight) && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-200">
                      <Calendar className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
                      {featuredHighlight.matchDate}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-300">{getSourceBadgeLabel(featuredHighlight)}</span>
              </div>

              {featuredHasMatchup ? (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                    {featuredHighlight.homeTeam}
                  </h2>
                  {featuredHighlight.score ? (
                    <span className="font-mono tabular-nums text-2xl sm:text-3xl font-extrabold text-[#85E62E] tracking-wide">
                      {featuredHighlight.score}
                    </span>
                  ) : (
                    <span className="text-base font-semibold text-slate-400">vs</span>
                  )}
                  <span className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                    {featuredHighlight.awayTeam}
                  </span>
                </div>
              ) : (
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight text-balance">
                  {featuredHighlight.title}
                </h2>
              )}

              {featuredHasMatchup &&
                featuredHighlight.title.toLowerCase() !==
                  `${featuredHighlight.homeTeam} vs ${featuredHighlight.awayTeam}`.toLowerCase() && (
                  <p className="text-sm text-slate-200 font-medium">{featuredHighlight.title}</p>
                )}

              {featuredHighlight.notes && (
                <p className="text-xs sm:text-sm text-slate-300/85 leading-relaxed line-clamp-2 max-w-xl">
                  {featuredHighlight.notes}
                </p>
              )}

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={() => onSelectTheaterHighlight(featuredHighlight.id)}
                  className="tv-focus inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:brightness-110 text-[#051004] text-sm font-bold shadow-[0_12px_32px_rgba(107,191,26,0.3)] cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>
                    {isLiveFootballMatch(featuredHighlight)
                      ? 'Ver Partido en Vivo'
                      : 'Ver Resumen Completo'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectTheaterHighlight(featuredHighlight.id)}
              aria-label={`Reproducir resumen completo de ${featuredHighlight.title}`}
              className="tv-focus lg:col-span-6 group relative aspect-video lg:aspect-auto lg:min-h-[260px] w-full overflow-hidden bg-black cursor-pointer"
            >
              <HighlightThumbImage
                src={featuredHighlight.thumbnailUrl}
                alt={featuredHighlight.title}
                className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#08130F] via-transparent to-black/25 lg:block hidden" />
              <div className="absolute inset-0 bg-black/20 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                <span className="w-16 h-16 rounded-full bg-[#7EE32A] text-[#051004] flex items-center justify-center shadow-[0_14px_40px_rgba(0,0,0,0.75)] group-hover:scale-105 transition-transform">
                  <Play className="w-7 h-7 fill-current ml-1" />
                </span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* COMPETITION FILTER TABS */}
      {availableCompetitions.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto tv-scroll pb-1">
          <button
            type="button"
            onClick={() => setSelectedCompetition('Todos')}
            className={`tv-focus px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
              selectedCompetition === 'Todos'
                ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold'
                : 'bg-[#0D1B16]/85 border-amber-200/14 text-slate-200 hover:text-white hover:border-amber-300/35'
            }`}
          >
            Todos
          </button>
          {availableCompetitions.map((comp) => {
            const active = selectedCompetition === comp;
            return (
              <button
                key={comp}
                type="button"
                onClick={() => setSelectedCompetition(comp)}
                className={`tv-focus px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold'
                    : 'bg-[#0D1B16]/85 border-amber-200/14 text-slate-200 hover:text-white hover:border-amber-300/35'
                }`}
              >
                {comp}
              </button>
            );
          })}
        </div>
      )}

      {/* MATCH SUMMARY GRID (Every card launches Full-Screen In-App Video Player) */}
      {filteredHighlights.length === 0 ? (
        <div className="rounded-2xl bg-[#0D1B16]/85 border border-amber-200/15 p-10 text-center space-y-2">
          <Trophy className="w-8 h-8 text-amber-300/75 mx-auto" />
          <p className="font-display text-base font-semibold text-white">
            No encontramos resúmenes con ese filtro
          </p>
          <p className="text-xs text-slate-300">
            Prueba seleccionando otro torneo o borra el texto de búsqueda.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredHighlights.map((item) => {
            const teamsLabel =
              item.homeTeam && item.awayTeam
                ? `${item.homeTeam} vs ${item.awayTeam}`
                : item.title;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTheaterHighlight(item.id)}
                className="tv-focus group text-left rounded-xl overflow-hidden border border-amber-200/14 bg-[#0D1B16]/90 hover:border-[#85E62E]/70 hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col"
              >
                {/* 16:9 Match Video Thumbnail */}
                <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                  <HighlightThumbImage
                    src={item.thumbnailUrl}
                    alt={item.title}
                    className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-black/25 to-black/15" />

                  {/* Top-left EN VIVO indicator when match is live */}
                  {isLiveFootballMatch(item) && (
                    <div className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-600/95 text-[10px] font-bold uppercase tracking-wider text-white shadow">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      EN VIVO
                    </div>
                  )}

                  {/* Centered Play Trigger */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="w-12 h-12 rounded-full bg-[#7EE32A] text-[#051004] flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.65)] opacity-90 group-hover:opacity-100 group-hover:scale-105 transition-all duration-200">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </span>
                  </div>

                  {/* Bottom Scrim Competition & Score */}
                  <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                    <span className="text-[11px] font-semibold text-amber-200 truncate">
                      {item.competition}
                    </span>
                    {item.score && (
                      <span className="font-mono tabular-nums text-xs font-extrabold text-[#85E62E] shrink-0">
                        {item.score}
                      </span>
                    )}
                  </div>
                </div>

                {/* Clean Metadata Caption */}
                <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <h3 className="font-display text-sm sm:text-[15px] font-bold text-white line-clamp-1 group-hover:text-[#9AF048] transition-colors">
                      {teamsLabel}
                    </h3>
                    {item.notes ? (
                      <p className="text-xs text-slate-300/85 line-clamp-2 leading-snug">
                        {item.notes}
                      </p>
                    ) : item.title !== teamsLabel ? (
                      <p className="text-xs text-slate-300/85 line-clamp-1">{item.title}</p>
                    ) : null}
                  </div>

                  <div className="pt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span
                      className={`truncate font-mono tabular-nums ${
                        isLiveFootballMatch(item) ? 'text-red-400 font-bold' : ''
                      }`}
                    >
                      {item.matchDate || 'Resumen HD'}
                    </span>
                    <span className="text-[#85E62E] font-semibold shrink-0">
                      {isLiveFootballMatch(item) ? 'Ver en vivo' : 'Ver video'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
