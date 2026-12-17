import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  RefreshCw,
  Lock,
  Film,
  X,
} from 'lucide-react';
import type { Movie, PlanTier } from '../types/tv';
import { PLAN_RANK } from '../types/tv';

interface VodPlayerProps {
  movie: Movie;
  viewerPlan: PlanTier;
  onClose?: () => void;
}

function formatDuration(sec: number): string {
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

export const VodPlayer: React.FC<VodPlayerProps> = ({ movie, viewerPlan, onClose }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamState, setStreamState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [reloadNonce, setReloadNonce] = useState(0);

  const isLocked = PLAN_RANK[viewerPlan] < PLAN_RANK[movie.minPlan];

  useEffect(() => {
    const video = videoRef.current;
    if (!video || isLocked) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      return;
    }

    setStreamState('loading');
    setCurrentTime(0);
    setDuration(0);

    const cleanup = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    const url = movie.streamUrl;
    const isHlsUrl = url.toLowerCase().includes('.m3u8');

    const tryAutoplay = () => {
      video.volume = volume;
      video.muted = isMuted;
      const p = video.play();
      if (p !== undefined) {
        p.then(() => {
          setIsPlaying(true);
          setStreamState('playing');
        }).catch(() => {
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

    const onTimeUpdate = () => setCurrentTime(video.currentTime || 0);
    const onLoadedMeta = () => setDuration(video.duration || 0);

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMeta);

    if (isHlsUrl && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, maxBufferLength: 30 });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => tryAutoplay());
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setStreamState('error');
          }
        }
      });
    } else {
      video.src = url;
      const onCanPlay = () => tryAutoplay();
      const onError = () => setStreamState('error');
      video.addEventListener('canplay', onCanPlay, { once: true });
      video.addEventListener('error', onError, { once: true });
      return () => {
        video.removeEventListener('canplay', onCanPlay);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie.id, movie.streamUrl, isLocked, reloadNonce]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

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

  const seekBy = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const next = Math.max(0, Math.min(video.duration, video.currentTime + deltaSeconds));
    video.currentTime = next;
    setCurrentTime(next);
  };

  const handleScrub = (nextSec: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleVolume = (val: number) => {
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

  return (
    <div
      ref={containerRef}
      className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#050C09] border border-amber-200/20 shadow-[0_20px_60px_rgba(0,0,0,0.6)] group select-none"
    >
      {!isLocked && (
        <video
          ref={videoRef}
          playsInline
          preload="metadata"
          onPlaying={() => {
            setIsPlaying(true);
            setStreamState('playing');
          }}
          className="w-full h-full object-contain bg-black"
        />
      )}

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar reproductor de película"
          className="tv-focus absolute top-4 right-4 z-30 w-10 h-10 rounded-lg bg-[#07110E]/80 hover:bg-[#07110E] border border-amber-200/20 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      {(isLocked || streamState !== 'playing') && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#07110E]">
          {movie.posterUrl && (
            <img
              src={movie.posterUrl}
              alt={movie.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-40"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-[#07110E]/65 to-[#07110E]/45" />

          <div className="relative z-10 text-center px-6 max-w-md space-y-4">
            {isLocked ? (
              <>
                <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 mx-auto flex items-center justify-center text-amber-400">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-xl font-semibold text-white">
                    Incluida desde el Plan {movie.minPlan}
                  </h3>
                  <p className="text-sm text-slate-300">
                    Tu plan actual es <strong className="text-white">{viewerPlan}</strong>. Mejora tu plan
                    con Majaguas.net16 C.A para ver esta película.
                  </p>
                </div>
              </>
            ) : streamState === 'loading' ? (
              <>
                <div className="w-10 h-10 rounded-full border-2 border-[#6BBF1A]/30 border-t-[#80D926] animate-spin mx-auto" />
                <div className="space-y-1">
                  <p className="font-display text-lg font-semibold text-white">Cargando {movie.title}</p>
                  <p className="text-xs text-slate-300">Preparando streaming VOD {movie.quality}</p>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 mx-auto flex items-center justify-center text-slate-300">
                  <Film className="w-6 h-6" />
                </div>
                <p className="font-display text-lg font-semibold text-white">
                  No se pudo cargar el video
                </p>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-sm font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Reintentar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* VOD Controls Overlay */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-14 pb-5 px-5 md:px-7">
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="text-[#80D926] font-medium">Cine VOD</span>
                <span aria-hidden="true">·</span>
                <span>{movie.genre}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{movie.year}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{movie.quality}</span>
              </div>
              <h2 className="font-display text-xl md:text-2xl font-bold text-white truncate">
                {movie.title}
              </h2>
            </div>

            {isMuted && streamState === 'playing' && !isLocked && (
              <button
                type="button"
                onClick={toggleMute}
                className="tv-focus self-start sm:self-end inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Activar audio
              </button>
            )}
          </div>

          {/* Interactive Timeline Scrubber */}
          {!isLocked && (
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums text-xs text-slate-300 w-12 shrink-0">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 100}
                step={1}
                value={currentTime}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label="Línea de tiempo de película"
                className="flex-1 accent-[#6BBF1A] cursor-pointer"
              />
              <span className="font-mono tabular-nums text-xs text-slate-400 w-12 text-right shrink-0">
                {duration > 0 ? formatDuration(duration) : `${movie.durationMin}m`}
              </span>
            </div>
          )}

          {/* Transport Controls */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                disabled={isLocked}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                disabled={isLocked}
                aria-label="Retroceder 10 segundos"
                className="tv-focus h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                10s
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                disabled={isLocked}
                aria-label="Adelantar 10 segundos"
                className="tv-focus h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                10s
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <div className="hidden sm:flex items-center gap-2 ml-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                  className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolume(Number(e.target.value))}
                  aria-label="Volumen"
                  className="w-20 accent-[#6BBF1A] cursor-pointer"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
