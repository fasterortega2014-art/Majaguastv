import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Maximize,
  Minimize,
  Star,
  ChevronUp,
  ChevronDown,
  RefreshCw,
  Tv,
  Lock,
  Radio,
  Volume2,
  Gauge,
} from 'lucide-react';
import type { Channel, PlanTier } from '../types/tv';
import { PLAN_RANK } from '../types/tv';
import { BRAND_LOGO_PATH, getChannelLlaneroScene } from '../lib/defaultChannels';
import {
  extractPlutoQuickStreamParams,
  isPlutoTvUrl,
  isSocialLiveUrl,
  isWebChannelEmbedUrl,
} from '../lib/liveEmbeds';
import { auth } from '../lib/firebase';
import { SocialLiveStage } from './SocialLiveStage';
import {
  MAX_AUTO_RECONNECT_ATTEMPTS,
  QUALITY_PROFILES,
  applyFastStartToHls,
  applyQualityCapToHls,
  buildOptimizedHlsConfig,
  cycleQualityMode,
  getReconnectDelayMs,
  useQualityMode,
} from '../lib/bandwidthManager';

/** Remembers channels that failed direct CORS/network so repeat zaps go straight to the relay. */
const proxyRequiredChannelIds = new Set<string>();

interface VideoPlayerProps {
  channel: Channel | null;
  adjacentChannels?: Channel[];
  viewerPlan: PlanTier;
  isFavorite: boolean;
  onToggleFavorite: (channel: Channel) => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  onOpenGuide: () => void;
  onOpenChannelList?: () => void;
  controlsVisible?: boolean;
  onUserActivity?: () => void;
  edgeToEdge?: boolean;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  channel,
  adjacentChannels,
  viewerPlan,
  isFavorite,
  onToggleFavorite,
  onPrevChannel,
  onNextChannel,
  onOpenGuide,
  onOpenChannelList,
  controlsVisible = true,
  onUserActivity,
  edgeToEdge = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamState, setStreamState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [reconnecting, setReconnecting] = useState(false);
  const [errorReason, setErrorReason] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [webEmbedFallbackUrl, setWebEmbedFallbackUrl] = useState<string | null>(null);
  const [qualityMode, setQualityMode] = useQualityMode();
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;

  const isLocked = channel ? PLAN_RANK[viewerPlan] < PLAN_RANK[channel.minPlan] : false;
  const isSocialChannel = channel ? isSocialLiveUrl(channel.streamUrl) : false;
  const isPlutoChannel = channel ? isPlutoTvUrl(channel.streamUrl) : false;
  const isWebEmbedChannel = channel ? isWebChannelEmbedUrl(channel.streamUrl) : false;

  // Attach HLS.js or native video stream (skipped when channel uses YouTube / Facebook / TikTok embed)
  useEffect(() => {
    const video = videoRef.current;
    if (!channel || isLocked || isSocialChannel) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (isSocialChannel && !isLocked) {
        setStreamState('playing');
        setIsPlaying(true);
        setAutoplayMuted(false);
      }
      return;
    }
    if (!video) return;

    let cancelled = false;
    let tokenRefreshTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let stallTimer: number | null = null;
    let retryCount = 0;
    let mediaRetryCount = 0;
    let currentIdToken = '';
    let activeCanPlayHandler: (() => void) | null = null;
    let activeErrorHandler: (() => void) | null = null;
    let activeAbrUnlockHandler: (() => void) | null = null;

    setStreamState('loading');
    setReconnecting(false);
    setErrorReason('');
    setWebEmbedFallbackUrl(null);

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

    const resetRecoveryState = () => {
      retryCount = 0;
      mediaRetryCount = 0;
      clearReconnectTimer();
      clearStallTimer();
      setReconnecting(false);
    };

    const scheduleSilentReconnect = (
      action: () => void,
      fallbackErrorMessage: string
    ) => {
      if (cancelled) return;
      clearReconnectTimer();
      retryCount += 1;
      if (retryCount > MAX_AUTO_RECONNECT_ATTEMPTS) {
        setReconnecting(false);
        setStreamState('error');
        setErrorReason(fallbackErrorMessage);
        return;
      }
      setReconnecting(true);
      const delay = getReconnectDelayMs(retryCount);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        if (!cancelled) action();
      }, delay);
    };

    const cleanup = () => {
      cancelled = true;
      clearReconnectTimer();
      clearStallTimer();
      if (tokenRefreshTimer !== null) {
        window.clearInterval(tokenRefreshTimer);
        tokenRefreshTimer = null;
      }
      if (activeCanPlayHandler) {
        video.removeEventListener('canplay', activeCanPlayHandler);
        activeCanPlayHandler = null;
      }
      if (activeErrorHandler) {
        video.removeEventListener('error', activeErrorHandler);
        activeErrorHandler = null;
      }
      if (activeAbrUnlockHandler) {
        video.removeEventListener('loadeddata', activeAbrUnlockHandler);
        activeAbrUnlockHandler = null;
      }
      video.removeEventListener('waiting', onVideoWaiting);
      video.removeEventListener('stalled', onVideoWaiting);
      video.removeEventListener('playing', onVideoPlayingClear);
      video.removeEventListener('loadeddata', onVideoFrameReady);
      video.removeEventListener('canplay', onVideoFrameReady);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    // Stall watchdog: gently kicks HLS segment loading if video freezes > 9s on Wi-Fi dips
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

    // Reveal the decoded frame immediately instead of waiting for play() promise resolution
    const onVideoFrameReady = () => {
      if (cancelled) return;
      if (video.readyState >= 2) {
        setStreamState('playing');
      }
    };

    const onVideoPlayingClear = () => {
      if (cancelled) return;
      setStreamState('playing');
      resetRecoveryState();
    };

    video.addEventListener('waiting', onVideoWaiting);
    video.addEventListener('stalled', onVideoWaiting);
    video.addEventListener('playing', onVideoPlayingClear);
    video.addEventListener('loadeddata', onVideoFrameReady);
    video.addEventListener('canplay', onVideoFrameReady);

    const url = channel.streamUrl.trim();
    const isHttpMixedContent =
      url.toLowerCase().startsWith('http://') &&
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:';
    const isHlsUrl = isPlutoChannel || url.toLowerCase().includes('.m3u8') || isHttpMixedContent;

    const tryAutoplay = () => {
      if (cancelled) return;
      video.volume = 1;
      video.muted = false;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            if (cancelled) return;
            setIsPlaying(true);
            setAutoplayMuted(false);
            setStreamState('playing');
          })
          .catch(() => {
            if (cancelled) return;
            // Browser autoplay policy blocked unmuted autoplay -> start muted and unmute on first interaction
            video.muted = true;
            setAutoplayMuted(true);
            video
              .play()
              .then(() => {
                if (cancelled) return;
                setIsPlaying(true);
                setStreamState('playing');
              })
              .catch(() => {
                if (cancelled) return;
                setIsPlaying(false);
                setStreamState('playing');
              });
          });
      }
    };

    const buildProxiedHlsUrl = (targetUrl: string) =>
      `/api/hls-proxy?cid=${encodeURIComponent(channel.id)}&url=${encodeURIComponent(targetUrl)}`;

    const bindFastStartAndAbrUnlock = (hls: Hls) => {
      let unlocked = false;
      const unlockAbr = () => {
        if (unlocked || cancelled || hlsRef.current !== hls) return;
        unlocked = true;
        hls.nextLoadLevel = -1;
        applyQualityCapToHls(hls, qualityModeRef.current);
      };

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled || hlsRef.current !== hls) return;
        applyFastStartToHls(hls, qualityModeRef.current);
        tryAutoplay();
      });

      // Unlock ABR immediately after the very first segment finishes buffering so it ramps to HD
      if (activeAbrUnlockHandler) {
        video.removeEventListener('loadeddata', activeAbrUnlockHandler);
      }
      activeAbrUnlockHandler = unlockAbr;
      hls.once(Hls.Events.FRAG_BUFFERED, unlockAbr);
      video.addEventListener('loadeddata', unlockAbr, { once: true });
    };

    const ensureFreshBearerToken = async (): Promise<boolean> => {
      try {
        currentIdToken = (await auth.currentUser?.getIdToken()) || '';
      } catch {
        currentIdToken = '';
      }
      if (cancelled) return false;
      if (!currentIdToken) {
        setStreamState('error');
        setErrorReason('Inicia sesión nuevamente para reproducir esta señal protegida.');
        return false;
      }
      if (tokenRefreshTimer === null) {
        tokenRefreshTimer = window.setInterval(() => {
          void auth.currentUser
            ?.getIdToken()
            .then((fresh) => {
              if (fresh) currentIdToken = fresh;
            })
            .catch(() => {});
        }, 40 * 60_000);
      }
      return true;
    };

    const startPlutoLivePlayback = async () => {
      if (cancelled) return;
      const authed = await ensureFreshBearerToken();
      if (!authed || cancelled) return;

      let sourceUrl = '';
      const quick = extractPlutoQuickStreamParams(url);
      if (quick) {
        sourceUrl = `/api/pluto-stream?kind=${quick.kind}&id=${encodeURIComponent(quick.id)}&region=${quick.region}`;
      } else {
        try {
          const res = await fetch(`/api/pluto-resolve?url=${encodeURIComponent(url)}`, {
            headers: { Authorization: `Bearer ${currentIdToken}` },
          });
          const data = (await res.json()) as { ok?: boolean; proxyM3u8Url?: string };
          if (cancelled) return;
          if (!res.ok || !data.ok || !data.proxyM3u8Url) {
            setStreamState('error');
            setErrorReason('No se pudo conectar con este canal de Pluto TV en este momento.');
            return;
          }
          sourceUrl = data.proxyM3u8Url;
        } catch {
          if (!cancelled) {
            setStreamState('error');
            setErrorReason('No se pudo conectar con Pluto TV. Reintenta en unos segundos.');
          }
          return;
        }
      }

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      const hls = new Hls({
        ...buildOptimizedHlsConfig(qualityModeRef.current, 'live'),
        xhrSetup: (xhr: XMLHttpRequest, requestUrl: string) => {
          if (requestUrl.includes('/api/pluto-stream') && currentIdToken) {
            xhr.setRequestHeader('Authorization', `Bearer ${currentIdToken}`);
          }
        },
      });
      hlsRef.current = hls;
      hls.loadSource(sourceUrl);
      hls.attachMedia(video);
      bindFastStartAndAbrUnlock(hls);

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          scheduleSilentReconnect(() => {
            if (retryCount <= 3 && hlsRef.current === hls) {
              hls.startLoad();
            } else {
              void startPlutoLivePlayback();
            }
          }, 'Señal de Pluto TV temporalmente no disponible.');
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          mediaRetryCount += 1;
          if (mediaRetryCount > 2) {
            hls.swapAudioCodec();
            mediaRetryCount = 0;
          }
          hls.recoverMediaError();
        } else {
          scheduleSilentReconnect(
            () => void startPlutoLivePlayback(),
            'Señal de Pluto TV temporalmente no disponible.'
          );
        }
      });
    };

    const startHlsPlayback = async (useProxy: boolean, allowProxyFallback: boolean) => {
      if (cancelled) return;

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      if (useProxy) {
        const authed = await ensureFreshBearerToken();
        if (!authed || cancelled) return;
      }

      const baseConfig = buildOptimizedHlsConfig(qualityModeRef.current, 'live');
      const hls = new Hls({
        ...baseConfig,
        ...(useProxy
          ? {
              xhrSetup: (xhr: XMLHttpRequest, requestUrl: string) => {
                if (requestUrl.includes('/api/hls-proxy') && currentIdToken) {
                  xhr.setRequestHeader('Authorization', `Bearer ${currentIdToken}`);
                }
              },
            }
          : {}),
      });
      hlsRef.current = hls;

      const sourceUrl = useProxy ? buildProxiedHlsUrl(url) : url;
      hls.loadSource(sourceUrl);
      hls.attachMedia(video);
      bindFastStartAndAbrUnlock(hls);

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          // Automatic fallback to secure server-side HLS relay when direct HTTPS stream fails CORS/network
          if (!useProxy && allowProxyFallback && auth.currentUser) {
            proxyRequiredChannelIds.add(channel.id);
            void startHlsPlayback(true, false);
            return;
          }
          scheduleSilentReconnect(() => {
            if (retryCount <= 3 && hlsRef.current === hls) {
              hls.startLoad();
            } else {
              void startHlsPlayback(useProxy, allowProxyFallback);
            }
          }, 'Señal temporalmente inaccesible o fuera de línea.');
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          mediaRetryCount += 1;
          if (mediaRetryCount > 2) {
            hls.swapAudioCodec();
            mediaRetryCount = 0;
          }
          hls.recoverMediaError();
        } else {
          scheduleSilentReconnect(
            () => void startHlsPlayback(useProxy, allowProxyFallback),
            'No se pudo decodificar la señal de video.'
          );
        }
      });
    };

    const startWebEmbedPlayback = async () => {
      if (cancelled) return;
      const authed = await ensureFreshBearerToken();
      if (!authed || cancelled) return;

      let directHlsUrl: string | null = null;
      let fallbackEmbed: string | null = null;

      try {
        const res = await fetch(`/api/football-resolve?url=${encodeURIComponent(url)}`, {
          headers: { Authorization: `Bearer ${currentIdToken}` },
        });
        const data = (await res.json()) as {
          ok?: boolean;
          directHlsUrl?: string | null;
          cleanEmbedUrl?: string | null;
          unwrappedUrl?: string | null;
        };
        if (cancelled) return;
        if (res.ok && data.ok) {
          directHlsUrl = data.directHlsUrl || null;
          fallbackEmbed = data.cleanEmbedUrl || data.unwrappedUrl || null;
        }
      } catch {
        if (cancelled) return;
      }

      if (directHlsUrl && Hls.isSupported()) {
        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
        setWebEmbedFallbackUrl(null);
        const hls = new Hls(buildOptimizedHlsConfig(qualityModeRef.current, 'live'));
        hlsRef.current = hls;
        hls.loadSource(directHlsUrl);
        hls.attachMedia(video);
        bindFastStartAndAbrUnlock(hls);

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (cancelled || !data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            scheduleSilentReconnect(() => {
              if (retryCount <= 2 && hlsRef.current === hls) {
                hls.startLoad();
              } else if (retryCount <= MAX_AUTO_RECONNECT_ATTEMPTS) {
                void startWebEmbedPlayback();
              }
            }, 'Señal deportiva temporalmente no disponible.');
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            mediaRetryCount += 1;
            if (mediaRetryCount > 2) {
              hls.swapAudioCodec();
              mediaRetryCount = 0;
            }
            hls.recoverMediaError();
          } else if (fallbackEmbed) {
            hls.destroy();
            hlsRef.current = null;
            setReconnecting(false);
            setWebEmbedFallbackUrl(fallbackEmbed);
            setStreamState('playing');
            setIsPlaying(true);
            setAutoplayMuted(false);
          } else {
            scheduleSilentReconnect(
              () => void startWebEmbedPlayback(),
              'Señal deportiva temporalmente no disponible.'
            );
          }
        });
        return;
      }

      // Clean sandboxed iframe fallback if this web page doesn't expose a direct .m3u8
      const embedTarget = fallbackEmbed || url;
      setReconnecting(false);
      setWebEmbedFallbackUrl(embedTarget);
      setStreamState('playing');
      setIsPlaying(true);
      setAutoplayMuted(false);
    };

    if (isPlutoChannel && Hls.isSupported()) {
      void startPlutoLivePlayback();
    } else if (isWebEmbedChannel) {
      void startWebEmbedPlayback();
    } else if (isHlsUrl && Hls.isSupported()) {
      const preferProxy = isHttpMixedContent || proxyRequiredChannelIds.has(channel.id);
      void startHlsPlayback(preferProxy, !preferProxy);
    } else {
      video.src = url;
      activeCanPlayHandler = () => tryAutoplay();
      activeErrorHandler = () => {
        if (cancelled) return;
        setStreamState('error');
        setErrorReason('No se pudo cargar la señal del canal.');
      };
      video.addEventListener('canplay', activeCanPlayHandler, { once: true });
      video.addEventListener('error', activeErrorHandler, { once: true });
    }

    return cleanup;
  }, [
    channel?.id,
    channel?.streamUrl,
    isLocked,
    isSocialChannel,
    isPlutoChannel,
    isWebEmbedChannel,
    reloadNonce,
  ]);

  // Apply quality mode cap smoothly without reloading the active channel
  useEffect(() => {
    applyQualityCapToHls(hlsRef.current, qualityMode);
  }, [qualityMode]);

  // Warm the Firebase ID token in memory so proxied/Pluto/sports zaps don't stall waiting on auth
  useEffect(() => {
    if (!auth.currentUser) return;
    void auth.currentUser.getIdToken().catch(() => {});
  }, [channel?.id]);

  // Zero-byte DNS/TCP/TLS preconnect to adjacent channel origins after zapping settles
  useEffect(() => {
    if (!adjacentChannels || adjacentChannels.length === 0 || typeof document === 'undefined') return;

    const injected: HTMLLinkElement[] = [];
    const timer = window.setTimeout(() => {
      const seen = new Set<string>();
      const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

      for (const nextCh of adjacentChannels) {
        if (seen.size >= 4) break;
        const raw = nextCh.streamUrl?.trim();
        if (!raw || isSocialLiveUrl(raw) || isPlutoTvUrl(raw) || isWebChannelEmbedUrl(raw)) continue;
        try {
          const parsed = new URL(raw);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
          if (parsed.origin === currentOrigin || seen.has(parsed.origin)) continue;
          seen.add(parsed.origin);

          const dnsLink = document.createElement('link');
          dnsLink.rel = 'dns-prefetch';
          dnsLink.href = parsed.origin;
          document.head.appendChild(dnsLink);
          injected.push(dnsLink);

          const preconnectLink = document.createElement('link');
          preconnectLink.rel = 'preconnect';
          preconnectLink.href = parsed.origin;
          preconnectLink.crossOrigin = 'anonymous';
          document.head.appendChild(preconnectLink);
          injected.push(preconnectLink);
        } catch {
          // Skip malformed URLs
        }
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      for (const node of injected) {
        node.remove();
      }
    };
  }, [channel?.id, adjacentChannels]);

  // Stop downloading video segments when app/screen is hidden to avoid silent megabyte drain
  useEffect(() => {
    let pausedByVisibility = false;
    const onVisibility = () => {
      const video = videoRef.current;
      const hls = hlsRef.current;
      if (!video || isLocked || isSocialChannel) return;

      if (document.visibilityState === 'hidden') {
        if (!video.paused) {
          pausedByVisibility = true;
          video.pause();
        }
        hls?.stopLoad();
      } else if (document.visibilityState === 'visible') {
        hls?.startLoad();
        if (pausedByVisibility) {
          pausedByVisibility = false;
          video.play().then(() => setIsPlaying(true)).catch(() => {});
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isLocked, isSocialChannel]);

  // Automatically unmute on first TV remote keypress or click if browser policy started muted
  useEffect(() => {
    if (!autoplayMuted) return;
    const unmuteOnInteract = () => {
      const video = videoRef.current;
      if (video && video.muted) {
        video.muted = false;
        video.volume = 1;
        setAutoplayMuted(false);
      }
    };
    window.addEventListener('keydown', unmuteOnInteract, { once: true });
    window.addEventListener('pointerdown', unmuteOnInteract, { once: true });
    return () => {
      window.removeEventListener('keydown', unmuteOnInteract);
      window.removeEventListener('pointerdown', unmuteOnInteract);
    };
  }, [autoplayMuted]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.muted = false;
      video.volume = 1;
      setAutoplayMuted(false);
      video
        .play()
        .then(() => {
          setIsPlaying(true);
          setStreamState('playing');
        })
        .catch(() => {
          video.muted = true;
          setAutoplayMuted(true);
          video
            .play()
            .then(() => {
              setIsPlaying(true);
              setStreamState('playing');
            })
            .catch(() => {});
        });
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, []);

  const unmuteManually = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.volume = 1;
    setAutoplayMuted(false);
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Keyboard shortcuts for player (F = fullscreen, Space = play/pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
        onUserActivity?.();
      } else if (e.key === ' ' && !isLocked && !isSocialChannel) {
        e.preventDefault();
        togglePlay();
        onUserActivity?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLocked, isSocialChannel, toggleFullscreen, togglePlay, onUserActivity]);

  const showBar = controlsVisible || !isPlaying || streamState !== 'playing';

  if (!channel) {
    return (
      <div
        className={`w-full flex flex-col items-center justify-center p-8 text-center space-y-3 bg-black ${
          edgeToEdge ? 'h-screen' : 'aspect-video rounded-2xl border border-amber-200/15'
        }`}
      >
        <Tv className="w-10 h-10 text-amber-300/70" />
        <p className="text-lg font-display font-semibold text-white">Selecciona un canal para comenzar</p>
        <p className="text-sm text-slate-300">Usa las flechas o CH+ / CH- del control remoto para sintonizar.</p>
      </div>
    );
  }

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const elapsed = Date.now() - start.time;
    if (elapsed > 650) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Swipe Up / Down -> Next / Previous channel
    if (absY > 55 && absY > absX * 1.25) {
      if (dy < 0) {
        onNextChannel();
      } else {
        onPrevChannel();
      }
      return;
    }

    // Swipe Right -> Open quick channel drawer
    if (dx > 65 && absX > absY * 1.35 && onOpenChannelList) {
      onOpenChannelList();
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={onUserActivity}
      onClick={onUserActivity}
      onFocusCapture={onUserActivity}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`relative w-full flex items-center justify-center overflow-hidden bg-black select-none ${
        edgeToEdge
          ? 'h-screen h-[100dvh] w-full rounded-none border-0'
          : 'aspect-video rounded-2xl border border-amber-200/20 shadow-[0_20px_60px_rgba(0,0,0,0.6)]'
      }`}
    >
      {/* Underlying live video element OR social/web live embed */}
      {!isLocked && isSocialChannel ? (
        <SocialLiveStage
          streamUrl={channel.streamUrl}
          title={channel.name}
          subtitle={channel.currentProgram}
          coverUrl={channel.artworkUrl || getChannelLlaneroScene(channel).src}
          className="w-full h-full"
        />
      ) : !isLocked && webEmbedFallbackUrl ? (
        <iframe
          key={`${channel.id}-${reloadNonce}`}
          src={webEmbedFallbackUrl}
          title={channel.name}
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          allowFullScreen
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
          className="w-full h-full border-0 bg-black"
        />
      ) : (
        !isLocked && (
          <>
            <video
              ref={videoRef}
              playsInline
              onClick={() => {
                if (!isPlaying) {
                  togglePlay();
                } else if (autoplayMuted) {
                  unmuteManually();
                }
              }}
              onLoadedData={() => setStreamState('playing')}
              onCanPlay={() => setStreamState('playing')}
              onPlaying={() => {
                setIsPlaying(true);
                setStreamState('playing');
              }}
              onPause={() => setIsPlaying(false)}
              className="w-full h-full object-contain bg-black"
            />

            {/* Big centered 1-click Play button when Live TV playback is paused */}
            {streamState === 'playing' && !isPlaying && (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                  onUserActivity?.();
                }}
                aria-label={`Reproducir ${channel.name}`}
                className="tv-focus absolute z-20 inline-flex items-center gap-3 px-8 py-4 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-lg sm:text-xl font-bold shadow-[0_20px_55px_rgba(0,0,0,0.82)] cursor-pointer"
              >
                <Play className="w-6 h-6 fill-current shrink-0" />
                <span>Reproducir en Vivo</span>
              </button>
            )}

            {/* Big centered 1-click Unmute button if browser/Smart TV autoplay started muted */}
            {streamState === 'playing' && isPlaying && autoplayMuted && (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={(e) => {
                  e.stopPropagation();
                  unmuteManually();
                  onUserActivity?.();
                }}
                aria-label="Activar sonido del canal"
                className="tv-focus absolute z-20 inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-base sm:text-lg font-bold shadow-[0_20px_55px_rgba(0,0,0,0.82)] cursor-pointer"
              >
                <Volume2 className="w-5 h-5 shrink-0" />
                <span>Activar Sonido</span>
              </button>
            )}

            {/* Discreet anti-cut auto-reconnect indicator (no black screen interruption) */}
            {reconnecting && streamState === 'playing' && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute top-5 left-5 z-20 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-black/78 border border-amber-300/35 text-amber-200 text-xs font-semibold backdrop-blur-md"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Reconectando señal...</span>
              </div>
            )}
          </>
        )
      )}

      {/* Varied Las Majaguas & Llanero channel artwork backdrop shown while loading, locked, or offline */}
      {(isLocked || (!isSocialChannel && streamState !== 'playing')) && (() => {
        const scene = getChannelLlaneroScene(channel);
        return (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#07110E]">
          <img
            src={scene.src}
            alt={`${scene.label} — ${channel.name}`}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-[#07110E]/60 to-black/50" />

          <div className="relative z-10 text-center px-6 max-w-md space-y-4">
            <div className="space-y-1">
              <img
                src={BRAND_LOGO_PATH}
                alt="Majaguas.net16"
                referrerPolicy="no-referrer"
                className="h-12 w-auto object-contain mx-auto opacity-90 drop-shadow-[0_3px_14px_rgba(0,0,0,0.9)]"
              />
              <p className="text-[11px] font-medium text-amber-200/85 tracking-wide">
                {scene.label} · Portuguesa
              </p>
            </div>
            {isLocked ? (
              <>
                <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 mx-auto flex items-center justify-center text-amber-400">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-xl font-semibold text-white">
                    Disponible desde el Plan {channel.minPlan}
                  </h3>
                  <p className="text-sm text-slate-300">
                    Tu suscripción actual es <strong className="text-white">{viewerPlan}</strong>. Contacta a
                    Majaguas.net16 C.A para mejorar tu plan de televisión.
                  </p>
                </div>
              </>
            ) : streamState === 'loading' ? (
              <>
                <div className="w-11 h-11 rounded-full border-2 border-[#6BBF1A]/30 border-t-[#85E62E] animate-spin mx-auto" />
                <div className="space-y-1">
                  <p className="font-display text-xl font-semibold text-white">
                    Sintonizando CH {String(channel.number).padStart(3, '0')} · {channel.name}
                  </p>
                  <p className="text-xs text-slate-300">Conectando señal {channel.quality} en vivo</p>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 mx-auto flex items-center justify-center text-slate-300">
                  <Radio className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-semibold text-white">
                    Señal en espera — {channel.name}
                  </h3>
                  <p className="text-xs text-slate-300">{errorReason}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setReloadNonce((n) => n + 1);
                  }}
                  className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-sm font-semibold transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Reintentar señal
                </button>
              </>
            )}
          </div>
        </div>
        );
      })()}

      {/* Streamlined Broadcast OSD & Action Bar (Auto-hides cleanly after 4s inactivity, TV overscan-safe padding) */}
      <div
        aria-hidden={!showBar}
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/74 to-transparent pt-20 pb-7 md:pb-8 px-6 md:px-12 transition-all duration-300 ${
          showBar
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          {/* Left: Channel & Live Program Info */}
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <span className="font-mono tabular-nums font-semibold text-[#85E62E]">
                CH {String(channel.number).padStart(3, '0')}
              </span>
              <span aria-hidden="true">·</span>
              <span>{channel.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{channel.quality}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{channel.programSchedule}</span>
            </div>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-white truncate">
              {channel.name}
            </h2>
            <p className="text-sm text-slate-200 truncate">
              Ahora: <span className="font-medium text-white">{channel.currentProgram}</span>
              {channel.nextProgram && (
                <span className="text-slate-400"> · A continuación: {channel.nextProgram}</span>
              )}
            </p>
          </div>

          {/* Right: Clean Compact Action Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isLocked && !isSocialChannel && streamState === 'playing' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                  onUserActivity?.();
                }}
                aria-label={isPlaying ? 'Pausar canal' : 'Reproducir canal'}
                className="tv-focus h-10 px-3.5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isPlaying ? 'Pausar' : 'Play'}</span>
              </button>
            )}

            {/* Compact CH-/CH+ shown ONLY on mobile/tablet touch screens (hidden on Smart TV & desktop) */}
            <div className="flex lg:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPrevChannel();
                }}
                aria-label="Canal anterior"
                className="tv-focus h-10 px-3 rounded-lg bg-white/12 hover:bg-white/22 border border-white/10 text-white text-xs font-mono font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer backdrop-blur-md"
              >
                <ChevronDown className="w-4 h-4" />
                <span>CH-</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNextChannel();
                }}
                aria-label="Canal siguiente"
                className="tv-focus h-10 px-3 rounded-lg bg-white/12 hover:bg-white/22 border border-white/10 text-white text-xs font-mono font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer backdrop-blur-md"
              >
                <span>CH+</span>
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>

            {autoplayMuted && streamState === 'playing' && !isLocked && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  unmuteManually();
                }}
                className="tv-focus h-10 inline-flex items-center gap-2 px-3.5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Activar audio
              </button>
            )}

            {!isLocked && !isSocialChannel && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setQualityMode(cycleQualityMode(qualityMode));
                  onUserActivity?.();
                }}
                title={`Modo de consumo: ${QUALITY_PROFILES[qualityMode].label} (${QUALITY_PROFILES[qualityMode].approxUsage})`}
                aria-label="Cambiar modo de calidad y ahorro de datos"
                className={`tv-focus h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer backdrop-blur-md ${
                  qualityMode === 'eco'
                    ? 'bg-[#6BBF1A]/22 border-[#6BBF1A] text-[#85E62E]'
                    : 'bg-white/12 border-white/10 text-white hover:bg-white/22'
                }`}
              >
                <Gauge className="w-4 h-4" />
                <span>{QUALITY_PROFILES[qualityMode].shortLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(channel);
              }}
              aria-label={isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
              className={`tv-focus h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer backdrop-blur-md ${
                isFavorite
                  ? 'bg-[#6BBF1A]/22 border-[#6BBF1A] text-[#85E62E]'
                  : 'bg-white/12 border-white/10 text-white hover:bg-white/22'
              }`}
            >
              <Star className={`w-4 h-4 ${isFavorite ? 'fill-[#85E62E]' : ''}`} />
              <span>{isFavorite ? 'Favorito' : 'Guardar'}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenGuide();
              }}
              className="tv-focus h-10 px-3.5 rounded-lg bg-white/12 hover:bg-white/22 border border-white/10 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer backdrop-blur-md"
            >
              Guía EPG
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFullscreen();
              }}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="tv-focus w-10 h-10 rounded-lg bg-white/12 hover:bg-white/22 border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer backdrop-blur-md"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
