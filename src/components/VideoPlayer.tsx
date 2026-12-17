import React, { useEffect, useRef, useState } from 'react';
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
  ListVideo,
  Volume2,
  Gauge,
} from 'lucide-react';
import type { Channel, PlanTier } from '../types/tv';
import { PLAN_RANK } from '../types/tv';
import { BRAND_LOGO_PATH, getChannelLlaneroScene } from '../lib/defaultChannels';
import { isSocialLiveUrl } from '../lib/liveEmbeds';
import { SocialLiveStage } from './SocialLiveStage';
import {
  QUALITY_PROFILES,
  applyQualityCapToHls,
  buildOptimizedHlsConfig,
  cycleQualityMode,
  useQualityMode,
} from '../lib/bandwidthManager';

interface VideoPlayerProps {
  channel: Channel | null;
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

  const [isPlaying, setIsPlaying] = useState(true);
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamState, setStreamState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [errorReason, setErrorReason] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [qualityMode, setQualityMode] = useQualityMode();
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;

  const isLocked = channel ? PLAN_RANK[viewerPlan] < PLAN_RANK[channel.minPlan] : false;
  const isSocialChannel = channel ? isSocialLiveUrl(channel.streamUrl) : false;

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

    setStreamState('loading');
    setErrorReason('');

    const cleanup = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    const url = channel.streamUrl;
    const isHlsUrl = url.toLowerCase().includes('.m3u8');

    const tryAutoplay = () => {
      video.volume = 1;
      video.muted = false;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
            setAutoplayMuted(false);
            setStreamState('playing');
          })
          .catch(() => {
            // Browser autoplay policy blocked unmuted autoplay -> start muted and unmute on first interaction
            video.muted = true;
            setAutoplayMuted(true);
            video
              .play()
              .then(() => {
                setIsPlaying(true);
                setStreamState('playing');
              })
              .catch(() => {
                setIsPlaying(false);
                setStreamState('playing');
              });
          });
      }
    };

    if (isHlsUrl && Hls.isSupported()) {
      const hls = new Hls(buildOptimizedHlsConfig(qualityModeRef.current, 'live'));
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyQualityCapToHls(hls, qualityModeRef.current);
        tryAutoplay();
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setStreamState('error');
            setErrorReason('Señal temporalmente inaccesible o restringida por origen.');
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setStreamState('error');
            setErrorReason('No se pudo decodificar la señal de video.');
          }
        }
      });
    } else {
      video.src = url;
      const onCanPlay = () => tryAutoplay();
      const onError = () => {
        setStreamState('error');
        setErrorReason('No se pudo cargar la señal del canal.');
      };
      video.addEventListener('canplay', onCanPlay, { once: true });
      video.addEventListener('error', onError, { once: true });
      return () => {
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('error', onError);
        cleanup();
      };
    }

    return cleanup;
  }, [channel?.id, channel?.streamUrl, isLocked, isSocialChannel, reloadNonce]);

  // Apply quality mode cap smoothly without reloading the active channel
  useEffect(() => {
    applyQualityCapToHls(hlsRef.current, qualityMode);
  }, [qualityMode]);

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

  // Keyboard shortcuts for player (F = fullscreen, Space = play/pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
        onUserActivity?.();
      } else if (e.key === ' ' && !isLocked) {
        e.preventDefault();
        togglePlay();
        onUserActivity?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const unmuteManually = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.volume = 1;
    setAutoplayMuted(false);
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

  return (
    <div
      ref={containerRef}
      onMouseMove={onUserActivity}
      onClick={onUserActivity}
      onFocusCapture={onUserActivity}
      className={`relative w-full overflow-hidden bg-black select-none ${
        edgeToEdge
          ? 'h-screen w-screen rounded-none border-0'
          : 'aspect-video rounded-2xl border border-amber-200/20 shadow-[0_20px_60px_rgba(0,0,0,0.6)]'
      }`}
    >
      {/* Underlying live video element OR social live embed (YouTube / Facebook / TikTok) */}
      {!isLocked && isSocialChannel ? (
        <SocialLiveStage
          streamUrl={channel.streamUrl}
          title={channel.name}
          subtitle={channel.currentProgram}
          coverUrl={channel.artworkUrl || getChannelLlaneroScene(channel).src}
          className="w-full h-full"
        />
      ) : (
        !isLocked && (
          <video
            ref={videoRef}
            playsInline
            onPlaying={() => {
              setIsPlaying(true);
              setStreamState('playing');
            }}
            className="w-full h-full object-contain bg-black"
          />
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

      {/* Broadcast OSD & Controls Overlay (Auto-hides cleanly after 4s inactivity; zero volume slider) */}
      <div
        aria-hidden={!showBar}
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-20 pb-6 px-6 md:px-10 transition-all duration-300 ${
          showBar
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <div className="max-w-[1440px] mx-auto flex flex-col gap-4">
          {/* Channel & EPG Metadata Row */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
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

            {autoplayMuted && streamState === 'playing' && !isLocked && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  unmuteManually();
                }}
                className="tv-focus self-start sm:self-end inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Activar audio
              </button>
            )}
          </div>

          {/* Clean Smart TV Control Bar (no on-screen volume slider; TV remote controls physical volume) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/15">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                disabled={isLocked}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                className="tv-focus w-10 h-10 rounded-lg bg-white/12 hover:bg-white/22 disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPrevChannel();
                }}
                aria-label="Canal anterior"
                className="tv-focus h-10 px-3.5 rounded-lg bg-white/12 hover:bg-white/22 text-white text-xs font-mono font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
                CH-
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNextChannel();
                }}
                aria-label="Canal siguiente"
                className="tv-focus h-10 px-3.5 rounded-lg bg-white/12 hover:bg-white/22 text-white text-xs font-mono font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                CH+
                <ChevronUp className="w-4 h-4" />
              </button>

              {onOpenChannelList && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChannelList();
                  }}
                  className="tv-focus h-10 px-3.5 rounded-lg bg-[#6BBF1A]/20 hover:bg-[#6BBF1A]/32 border border-[#85E62E]/40 text-[#B7F86E] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ListVideo className="w-4 h-4" />
                  Canales
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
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
                  className={`tv-focus h-10 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    qualityMode === 'eco'
                      ? 'bg-[#6BBF1A]/20 border-[#6BBF1A] text-[#85E62E]'
                      : 'bg-white/12 border-transparent text-white hover:bg-white/22'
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
                className={`tv-focus h-10 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  isFavorite
                    ? 'bg-[#6BBF1A]/20 border-[#6BBF1A] text-[#85E62E]'
                    : 'bg-white/12 border-transparent text-white hover:bg-white/22'
                }`}
              >
                <Star className={`w-4 h-4 ${isFavorite ? 'fill-[#85E62E]' : ''}`} />
                <span className="hidden md:inline">{isFavorite ? 'Favorito' : 'Guardar'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenGuide();
                }}
                className="tv-focus h-10 px-3.5 rounded-lg bg-white/12 hover:bg-white/22 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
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
                className="tv-focus w-10 h-10 rounded-lg bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300/80">
            <span>
              <strong className="font-mono text-amber-200">↑ / ↓ / CH+ / CH-</strong> Cambiar canal
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono text-amber-200">← / OK</strong> Lista rápida de canales
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono text-amber-200">→ / Menú</strong> Mostrar controles
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono text-amber-200">0–9</strong> Sintonizar directo
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
