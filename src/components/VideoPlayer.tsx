import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Star,
  ChevronUp,
  ChevronDown,
  RefreshCw,
  Tv,
  Lock,
  Radio,
} from 'lucide-react';
import type { Channel, PlanTier } from '../types/tv';
import { PLAN_RANK } from '../types/tv';
import { ARTWORK_ASSETS } from '../lib/defaultChannels';

interface VideoPlayerProps {
  channel: Channel | null;
  viewerPlan: PlanTier;
  isFavorite: boolean;
  onToggleFavorite: (channel: Channel) => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  onOpenGuide: () => void;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  channel,
  viewerPlan,
  isFavorite,
  onToggleFavorite,
  onPrevChannel,
  onNextChannel,
  onOpenGuide,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamState, setStreamState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [errorReason, setErrorReason] = useState<string>('');
  const [showOverlay, setShowOverlay] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isLocked = channel ? PLAN_RANK[viewerPlan] < PLAN_RANK[channel.minPlan] : false;

  const bumpOverlay = () => {
    setShowOverlay(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setShowOverlay(false);
    }, 4500);
  };

  useEffect(() => {
    bumpOverlay();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [channel?.id]);

  // Attach HLS.js or native video stream
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel || isLocked) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      return;
    }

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
      video.volume = volume;
      video.muted = isMuted;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
            setStreamState('playing');
          })
          .catch(() => {
            // Browser autoplay policy blocked unmuted autoplay -> fall back to muted autoplay seamlessly
            video.muted = true;
            setIsMuted(true);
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
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 20,
      });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel?.id, channel?.streamUrl, isLocked, reloadNonce]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard shortcuts for player (M = mute, F = fullscreen, Space = play/pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
        bumpOverlay();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
        bumpOverlay();
      } else if (e.key === ' ' && !isLocked) {
        e.preventDefault();
        togglePlay();
        bumpOverlay();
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

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleVolumeChange = (val: number) => {
    const video = videoRef.current;
    setVolume(val);
    if (video) {
      video.volume = val;
      video.muted = val === 0;
      setIsMuted(val === 0);
    }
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

  if (!channel) {
    return (
      <div className="aspect-video w-full rounded-2xl bg-[#0E1C17]/85 backdrop-blur-md border border-amber-200/15 flex flex-col items-center justify-center p-8 text-center space-y-3">
        <Tv className="w-10 h-10 text-amber-300/70" />
        <p className="text-lg font-display font-semibold text-white">Selecciona un canal para comenzar</p>
        <p className="text-sm text-slate-300">Usa la guía o las flechas del control remoto para sintonizar.</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpOverlay}
      onClick={bumpOverlay}
      onFocusCapture={bumpOverlay}
      className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#050C09] border border-amber-200/20 shadow-[0_20px_60px_rgba(0,0,0,0.6)] group select-none"
    >
      {/* Underlying live video element */}
      {!isLocked && (
        <video
          ref={videoRef}
          playsInline
          onPlaying={() => {
            setIsPlaying(true);
            setStreamState('playing');
          }}
          className="w-full h-full object-contain bg-black"
        />
      )}

      {/* Channel artwork backdrop shown while loading, locked, or offline */}
      {(isLocked || streamState !== 'playing') && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#07110E]">
          <img
            src={channel.artworkUrl || ARTWORK_ASSETS.llanosHorizon}
            alt={channel.name}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-[#07110E]/65 to-[#07110E]/45" />

          <div className="relative z-10 text-center px-6 max-w-md space-y-4">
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
                <div className="w-10 h-10 rounded-full border-2 border-[#6BBF1A]/30 border-t-[#80D926] animate-spin mx-auto" />
                <div className="space-y-1">
                  <p className="font-display text-lg font-semibold text-white">
                    Sintonizando {String(channel.number).padStart(3, '0')} · {channel.name}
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
      )}

      {/* Broadcast OSD & Controls Overlay (Measured Scrim) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/65 to-transparent pt-16 pb-5 px-5 md:px-7 transition-opacity duration-200 ${
          showOverlay || !isPlaying || streamState !== 'playing'
            ? 'opacity-100'
            : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        <div className="flex flex-col gap-4">
          {/* Channel & EPG Metadata Row (Zero-Pill Clean Typography) */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2.5 text-xs text-slate-300">
                <span className="font-mono tabular-nums font-semibold text-[#80D926]">
                  CH {String(channel.number).padStart(3, '0')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{channel.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{channel.quality}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{channel.programSchedule}</span>
              </div>
              <h2 className="font-display text-xl md:text-2xl font-bold text-white truncate">
                {channel.name}
              </h2>
              <p className="text-sm text-slate-200 truncate">
                Ahora: <span className="font-medium text-white">{channel.currentProgram}</span>
                {channel.nextProgram && (
                  <span className="text-slate-400"> · A continuación: {channel.nextProgram}</span>
                )}
              </p>
            </div>

            {isMuted && streamState === 'playing' && !isLocked && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMute();
                }}
                className="tv-focus self-start sm:self-end inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Activar audio
              </button>
            )}
          </div>

          {/* Control Bar */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/15">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                disabled={isLocked}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer"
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
                title="Canal anterior"
                className="tv-focus h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-mono font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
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
                title="Canal siguiente"
                className="tv-focus h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-mono font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                CH+
                <ChevronUp className="w-4 h-4" />
              </button>

              <div className="hidden sm:flex items-center gap-2 ml-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMute();
                  }}
                  aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                  className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="Volumen"
                  className="tv-focus w-20 rounded-md accent-[#6BBF1A] cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(channel);
                }}
                aria-label={isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                className={`tv-focus h-10 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  isFavorite
                    ? 'bg-[#6BBF1A]/20 border-[#6BBF1A] text-[#80D926]'
                    : 'bg-white/10 border-transparent text-white hover:bg-white/20'
                }`}
              >
                <Star className={`w-4 h-4 ${isFavorite ? 'fill-[#80D926]' : ''}`} />
                <span className="hidden md:inline">{isFavorite ? 'Favorito' : 'Guardar'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenGuide();
                }}
                className="tv-focus h-10 px-3.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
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
                className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
