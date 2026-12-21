import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import QRCode from 'qrcode';
import {
  Play,
  ExternalLink,
  RefreshCw,
  Radio,
  Smartphone,
  AlertCircle,
  Loader2,
  Users,
  Volume2,
} from 'lucide-react';
import { resolveLiveStream } from '../lib/liveEmbeds';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';
import {
  applyQualityCapToHls,
  buildOptimizedHlsConfig,
  useQualityMode,
} from '../lib/bandwidthManager';

interface SocialLiveStageProps {
  streamUrl: string;
  title: string;
  subtitle?: string;
  coverUrl?: string;
  className?: string;
}

interface TikTokLiveApiPayload {
  ok: boolean;
  username?: string;
  nickname?: string;
  title?: string;
  isLive?: boolean;
  viewerCount?: number;
  coverUrl?: string;
  proxyHlsUrl?: string | null;
  error?: string;
}

interface InstagramResolvePayload {
  ok: boolean;
  kind?: 'reel' | 'p' | 'tv';
  shortcode?: string;
  embedUrl?: string;
  error?: string;
}

/**
 * Universal live player for Community Events & Social IPTV channels:
 * - YouTube Live / Videos -> Full-bleed native iframe embed
 * - Facebook Live / Videos -> Official Facebook Video Plugin embed
 * - TikTok Videos -> Official TikTok v2 embed
 * - TikTok Live -> Extracts live HLS stream via /api/tiktok-live and plays directly in-app via HLS.js
 *   (with automatic offline polling + QR fallback if the broadcaster is not live yet)
 * - Direct HLS (.m3u8) / MP4 -> Native HLS.js hardware-accelerated <video>
 */
export const SocialLiveStage: React.FC<SocialLiveStageProps> = ({
  streamUrl,
  title,
  subtitle,
  coverUrl,
  className = 'w-full h-full',
}) => {
  const resolved = useMemo(() => resolveLiveStream(streamUrl), [streamUrl]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [qualityMode] = useQualityMode();
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [videoError, setVideoError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [mutedAutoplay, setMutedAutoplay] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  // TikTok Live dynamic HLS extraction state
  const [tiktokLoading, setTiktokLoading] = useState<boolean>(false);
  const [tiktokInfo, setTiktokInfo] = useState<TikTokLiveApiPayload | null>(null);

  // Instagram /share/... shortlink resolution state
  const [igLoading, setIgLoading] = useState<boolean>(false);
  const [igInfo, setIgInfo] = useState<InstagramResolvePayload | null>(null);

  useEffect(() => {
    if (resolved.mode !== 'instagram_share' || !resolved.originalUrl) {
      setIgInfo(null);
      setIgLoading(false);
      return;
    }

    let cancelled = false;
    setIgLoading(true);
    setIgInfo(null);

    fetch(`/api/instagram-resolve?url=${encodeURIComponent(resolved.originalUrl)}`, {
      cache: 'no-store',
    })
      .then((res) => res.json() as Promise<InstagramResolvePayload>)
      .then((data) => {
        if (cancelled) return;
        setIgInfo(data);
        setIgLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setIgInfo({
          ok: false,
          error: 'No se pudo abrir el enlace compartido de Instagram. Pega el enlace directo del Reel (/reel/...).',
        });
        setIgLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [resolved.mode, resolved.originalUrl, reloadKey]);

  // Resolve TikTok Live stream URL server-side via /api/tiktok-live
  useEffect(() => {
    if (resolved.mode !== 'tiktok_live' || !resolved.originalUrl) {
      setTiktokInfo(null);
      setTiktokLoading(false);
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;

    const fetchTikTokLive = async (silent = false) => {
      if (!silent) {
        setTiktokLoading(true);
      }
      try {
        const res = await fetch(
          `/api/tiktok-live?url=${encodeURIComponent(resolved.originalUrl)}`,
          { cache: 'no-store' }
        );
        const data = (await res.json()) as TikTokLiveApiPayload;
        if (cancelled) return;
        setTiktokInfo(data);
        setTiktokLoading(false);

        // If broadcaster is offline right now, auto-check every 20s so the TV starts automatically once they go live
        if (!data.isLive || !data.proxyHlsUrl) {
          pollTimer = window.setTimeout(() => {
            if (!cancelled) void fetchTikTokLive(true);
          }, 20_000);
        }
      } catch {
        if (cancelled) return;
        setTiktokInfo({
          ok: false,
          isLive: false,
          error: 'No se pudo conectar con el servidor de señal de TikTok Live.',
        });
        setTiktokLoading(false);
      }
    };

    void fetchTikTokLive(false);

    return () => {
      cancelled = true;
      if (pollTimer) window.clearTimeout(pollTimer);
    };
  }, [resolved.mode, resolved.originalUrl, reloadKey]);

  const activeHlsSource = useMemo(() => {
    if (resolved.mode === 'hls_video') return resolved.originalUrl;
    if (resolved.mode === 'tiktok_live' && tiktokInfo?.isLive && tiktokInfo.proxyHlsUrl) {
      return tiktokInfo.proxyHlsUrl;
    }
    return '';
  }, [resolved.mode, resolved.originalUrl, tiktokInfo]);

  // Generate local QR code when TikTok Live is offline or an Instagram link cannot embed
  useEffect(() => {
    let active = true;
    const needsTikTokFallback =
      resolved.mode === 'tiktok_live' && !tiktokLoading && !activeHlsSource;
    const needsInstagramFallback =
      resolved.mode === 'instagram_share' && !igLoading && !igInfo?.embedUrl;
    const needsFallbackQr =
      (needsTikTokFallback || needsInstagramFallback) && Boolean(resolved.originalUrl);

    if (!needsFallbackQr) {
      setQrDataUrl('');
      return;
    }

    QRCode.toDataURL(resolved.originalUrl, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#05140C', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [resolved.mode, resolved.originalUrl, tiktokLoading, activeHlsSource, igLoading, igInfo?.embedUrl]);

  // HLS / MP4 video playback (powers BOTH Direct Streams AND In-App TikTok Live!)
  useEffect(() => {
    if (!activeHlsSource) return;
    const video = videoRef.current;
    if (!video) return;

    setVideoError(null);
    setMutedAutoplay(false);
    let hls: Hls | null = null;
    const isHls =
      activeHlsSource.toLowerCase().includes('.m3u8') ||
      activeHlsSource.startsWith('/api/tiktok-stream');

    const startPlay = () => {
      video.muted = false;
      const p = video.play();
      if (p !== undefined) {
        p.then(() => {
          setIsPlaying(true);
          setMutedAutoplay(false);
        }).catch(() => {
          video.muted = true;
          setMutedAutoplay(true);
          video
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        });
      }
    };

    if (isHls && Hls.isSupported()) {
      hls = new Hls(buildOptimizedHlsConfig(qualityModeRef.current, 'live'));
      hlsRef.current = hls;
      hls.loadSource(activeHlsSource);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyQualityCapToHls(hls, qualityModeRef.current);
        startPlay();
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls?.startLoad();
          } else {
            setVideoError(
              resolved.mode === 'tiktok_live'
                ? 'La señal de TikTok Live se pausó o terminó. Pulsa Reintentar para reconectar.'
                : 'No se pudo conectar con la señal en vivo. Reintenta en unos segundos.'
            );
          }
        }
      });
    } else {
      video.src = activeHlsSource;
      video.addEventListener('canplay', startPlay, { once: true });
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        video.pause();
        hls?.stopLoad();
      } else if (document.visibilityState === 'visible') {
        hls?.startLoad();
        video.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (hls) {
        hls.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [activeHlsSource, resolved.mode, reloadKey]);

  useEffect(() => {
    applyQualityCapToHls(hlsRef.current, qualityMode);
  }, [qualityMode]);

  const handleUnmute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.volume = 1;
    setMutedAutoplay(false);
    video.play().catch(() => {});
  };

  // 1. IFRAME EMBED (YouTube, Facebook, TikTok Video, Instagram Reel/Post)
  const effectiveEmbedUrl =
    resolved.mode === 'iframe'
      ? resolved.embedUrl
      : resolved.mode === 'instagram_share' && igInfo?.ok && igInfo.embedUrl
        ? igInfo.embedUrl
        : null;

  if (effectiveEmbedUrl) {
    const isInstagram = resolved.platform === 'instagram';
    if (isInstagram) {
      return (
        <div className={`relative bg-[#07110E] overflow-hidden flex items-center justify-center p-2 sm:p-3 ${className}`}>
          <div className="relative h-full w-full max-w-[420px] sm:max-w-[460px] mx-auto rounded-xl bg-black overflow-hidden border border-white/10 shadow-2xl">
            <iframe
              key={`${effectiveEmbedUrl}-${reloadKey}`}
              src={effectiveEmbedUrl}
              title={title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0 bg-white"
            />
          </div>
          <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="tv-focus inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 border border-white/15 text-[11px] font-medium text-slate-200 cursor-pointer"
              title="Recargar video de Instagram"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recargar
            </button>
            <a
              href={resolved.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tv-focus inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 border border-white/15 text-[11px] font-medium text-amber-200"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Instagram
            </a>
          </div>
        </div>
      );
    }

    return (
      <div className={`relative bg-black overflow-hidden flex items-center justify-center ${className}`}>
        <div className="relative h-full max-h-full aspect-video max-w-full mx-auto bg-black overflow-hidden">
          <iframe
            key={`${effectiveEmbedUrl}-${reloadKey}`}
            src={effectiveEmbedUrl}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="w-full h-full border-0 bg-black"
          />
        </div>
      </div>
    );
  }

  // 1B. INSTAGRAM /share/... LOADING & FALLBACK
  if (resolved.mode === 'instagram_share' && igLoading) {
    return (
      <div className={`relative bg-[#07110E] overflow-hidden flex flex-col items-center justify-center p-6 gap-3 ${className}`}>
        <Loader2 className="w-9 h-9 text-amber-300 animate-spin" />
        <p className="font-display text-base font-semibold text-white">
          Cargando video de Instagram...
        </p>
        <p className="text-xs text-slate-400">
          Resolviendo enlace compartido para reproducirlo dentro de Majaguas TV
        </p>
      </div>
    );
  }

  if (resolved.mode === 'instagram_share' && !igInfo?.embedUrl) {
    const bgSrc = coverUrl || ARTWORK_ASSETS.centralAzucareroMajaguas;
    return (
      <div className={`relative bg-[#07110E] overflow-hidden flex items-center justify-center p-6 ${className}`}>
        <img
          src={bgSrc}
          alt={title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#06100C]/92 via-[#091812]/88 to-black/94" />
        <div className="relative z-10 max-w-xl w-full rounded-2xl bg-[#0B1914]/92 backdrop-blur-xl border border-amber-200/20 p-6 flex flex-col sm:flex-row items-center gap-5 shadow-2xl">
          {qrDataUrl && (
            <div className="shrink-0 flex flex-col items-center gap-2">
              <div className="rounded-xl bg-white p-2 shadow-xl">
                <img
                  src={qrDataUrl}
                  alt="Código QR para abrir en Instagram"
                  className="w-28 h-28 sm:w-32 sm:h-32 block"
                />
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                <Smartphone className="w-3.5 h-3.5" />
                Ver en celular
              </span>
            </div>
          )}
          <div className="space-y-2.5 text-center sm:text-left">
            <p className="text-xs font-semibold text-amber-300">Instagram</p>
            <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">{title}</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {igInfo?.error ||
                'Para que el video se reproduzca directo dentro de la app, pega el enlace de un Reel o publicación específica de Instagram (ejemplo: instagram.com/reel/...).'}
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="tv-focus inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reintentar
              </button>
              <a
                href={resolved.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tv-focus inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir en Instagram
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. TIKTOK LIVE LOADING STATE
  if (resolved.mode === 'tiktok_live' && tiktokLoading) {
    return (
      <div className={`relative bg-[#07110E] overflow-hidden flex flex-col items-center justify-center p-6 gap-3 ${className}`}>
        <Loader2 className="w-9 h-9 text-[#85E62E] animate-spin" />
        <p className="font-display text-base font-semibold text-white">
          Sintonizando señal en vivo de TikTok...
        </p>
        <p className="text-xs text-slate-400">
          Extrayendo transmisión directa para reproducir dentro de Majaguas TV
        </p>
      </div>
    );
  }

  // 3. TIKTOK LIVE OFFLINE / FALLBACK STAGE (when creator is not broadcasting or TikTok throttles)
  if (resolved.mode === 'tiktok_live' && !activeHlsSource) {
    const bgSrc = tiktokInfo?.coverUrl || coverUrl || ARTWORK_ASSETS.centralAzucareroMajaguas;
    const isOffline = Boolean(tiktokInfo?.ok && !tiktokInfo?.isLive);

    return (
      <div className={`relative bg-[#07110E] overflow-hidden flex items-center justify-center p-6 ${className}`}>
        <img
          src={bgSrc}
          alt={title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#06100C]/92 via-[#091812]/86 to-black/92" />

        <div className="relative z-10 max-w-2xl w-full rounded-2xl bg-[#0B1914]/92 backdrop-blur-xl border border-amber-200/20 p-6 md:p-8 flex flex-col sm:flex-row items-center gap-6 shadow-2xl">
          {qrDataUrl && (
            <div className="shrink-0 flex flex-col items-center gap-2">
              <div className="rounded-xl bg-white p-2.5 shadow-xl">
                <img
                  src={qrDataUrl}
                  alt="Código QR para ver el evento en TikTok"
                  className="w-32 h-32 sm:w-36 sm:h-36 block"
                />
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#85E62E]">
                <Smartphone className="w-3.5 h-3.5" />
                Abrir en teléfono
              </span>
            </div>
          )}

          <div className="space-y-3 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2.5">
              <img
                src={BRAND_LOGO_PATH}
                alt="Majaguas.net16"
                referrerPolicy="no-referrer"
                className="h-6 w-auto object-contain"
              />
              <span className="text-xs font-semibold text-amber-300 flex items-center gap-1">
                <Radio className="w-3.5 h-3.5" />
                {isOffline
                  ? `Esperando señal de @${tiktokInfo?.username || 'TikTok'}`
                  : 'TikTok Live'}
              </span>
            </div>

            <h3 className="font-display text-xl md:text-2xl font-bold text-white leading-tight">
              {title}
            </h3>

            {subtitle && <p className="text-sm text-amber-200/90">{subtitle}</p>}

            <p className="text-xs text-slate-300 leading-relaxed">
              {isOffline
                ? `La cuenta @${tiktokInfo?.username} no está transmitiendo en este momento. Esta pantalla verifica automáticamente cada 20 segundos y arrancará el video en cuanto inicien el En Vivo.`
                : tiktokInfo?.error ||
                  'No se pudo recibir la señal directa de TikTok en este instante. Pulsa Reintentar o escanea el QR para abrirlo en tu celular.'}
            </p>

            <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="tv-focus inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                {isOffline ? 'Comprobar ahora' : 'Reintentar señal'}
              </button>
              <a
                href={resolved.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tv-focus inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                Abrir TikTok
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. IN-APP HLS VIDEO STREAM (Direct .m3u8/MP4 OR Live TikTok HLS Stream!)
  return (
    <div className={`relative bg-black overflow-hidden flex items-center justify-center ${className}`}>
      <video
        ref={videoRef}
        playsInline
        autoPlay
        controls
        onPlaying={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() =>
          setVideoError(
            resolved.mode === 'tiktok_live'
              ? 'La señal en vivo de TikTok se desconectó. Pulsa Reintentar.'
              : 'No se pudo reproducir el video en vivo.'
          )
        }
        className="w-full h-full object-contain bg-black"
      />

      {/* Subtle TikTok Live In-App Status Bar */}
      {resolved.mode === 'tiktok_live' && tiktokInfo?.isLive && !videoError && (
        <div className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-2 rounded-lg bg-black/70 backdrop-blur-md border border-white/15 px-3 py-1.5 text-xs text-white">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
          <span className="font-semibold text-red-300">TIKTOK EN VIVO</span>
          {tiktokInfo.username && (
            <>
              <span className="text-slate-500">·</span>
              <span className="font-mono text-amber-200">@{tiktokInfo.username}</span>
            </>
          )}
          {typeof tiktokInfo.viewerCount === 'number' && tiktokInfo.viewerCount > 0 && (
            <>
              <span className="text-slate-500">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-200">
                <Users className="w-3 h-3 text-[#85E62E]" />
                {tiktokInfo.viewerCount}
              </span>
            </>
          )}
        </div>
      )}

      {/* Centered 1-click Play button if paused */}
      {!isPlaying && !videoError && (
        <button
          type="button"
          data-tv-autofocus="true"
          onClick={handleUnmute}
          className="tv-focus absolute z-20 inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-base sm:text-lg font-bold shadow-[0_18px_45px_rgba(0,0,0,0.82)] cursor-pointer"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>Reproducir</span>
        </button>
      )}

      {/* Centered 1-click Unmute button if browser/TV autoplay policy started muted */}
      {isPlaying && mutedAutoplay && !videoError && (
        <button
          type="button"
          data-tv-autofocus="true"
          onClick={handleUnmute}
          className="tv-focus absolute z-20 inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-base font-bold shadow-[0_18px_45px_rgba(0,0,0,0.82)] cursor-pointer"
        >
          <Volume2 className="w-5 h-5" />
          <span>Activar Sonido</span>
        </button>
      )}

      {videoError && (
        <div className="absolute inset-0 z-30 bg-black/84 flex flex-col items-center justify-center p-6 text-center gap-3">
          <AlertCircle className="w-8 h-8 text-amber-300" />
          <p className="text-sm text-slate-200 max-w-md">{videoError}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6BBF1A] text-[#071104] text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar señal
          </button>
        </div>
      )}
    </div>
  );
};
