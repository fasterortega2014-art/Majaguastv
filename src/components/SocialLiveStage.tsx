import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import QRCode from 'qrcode';
import { ExternalLink, RefreshCw, Radio, Smartphone, AlertCircle } from 'lucide-react';
import { resolveLiveStream } from '../lib/liveEmbeds';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';

interface SocialLiveStageProps {
  streamUrl: string;
  title: string;
  subtitle?: string;
  coverUrl?: string;
  className?: string;
}

/**
 * Universal live player for Community Events & Social IPTV channels:
 * - YouTube Live / Videos -> Full-bleed native iframe embed
 * - Facebook Live / Videos -> Official Facebook Video Plugin embed
 * - TikTok Videos -> Official TikTok v2 embed
 * - TikTok Live -> Scannable QR Code + Direct Launch card (since TikTok blocks TV iframes)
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
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [videoError, setVideoError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);

  // Generate local QR code for TikTok Live (zero external requests)
  useEffect(() => {
    let active = true;
    if (resolved.mode !== 'tiktok_live_qr' || !resolved.originalUrl) {
      setQrDataUrl('');
      return;
    }

    QRCode.toDataURL(resolved.originalUrl, {
      width: 240,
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
  }, [resolved.mode, resolved.originalUrl]);

  // Direct HLS / MP4 playback when mode === 'hls_video'
  useEffect(() => {
    if (resolved.mode !== 'hls_video') return;
    const video = videoRef.current;
    if (!video || !resolved.originalUrl) return;

    setVideoError(null);
    let hls: Hls | null = null;
    const isHls = resolved.originalUrl.toLowerCase().includes('.m3u8');

    const startPlay = () => {
      const p = video.play();
      if (p !== undefined) {
        p.catch(() => {
          video.muted = true;
          video.play().catch(() => {});
        });
      }
    };

    if (isHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hls.loadSource(resolved.originalUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, startPlay);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          setVideoError('No se pudo conectar con la señal en vivo. Reintenta en unos segundos.');
        }
      });
    } else {
      video.src = resolved.originalUrl;
      video.addEventListener('canplay', startPlay, { once: true });
    }

    return () => {
      if (hls) hls.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [resolved.mode, resolved.originalUrl, reloadKey]);

  // 1. IFRAME EMBED (YouTube Live, Facebook Live, TikTok Video)
  if (resolved.mode === 'iframe' && resolved.embedUrl) {
    return (
      <div className={`relative bg-black overflow-hidden ${className}`}>
        <iframe
          key={`${resolved.embedUrl}-${reloadKey}`}
          src={resolved.embedUrl}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="w-full h-full border-0 bg-black"
        />
      </div>
    );
  }

  // 2. TIKTOK LIVE FALLBACK STAGE (Scannable QR + Direct Launch)
  if (resolved.mode === 'tiktok_live_qr') {
    const bgSrc = coverUrl || ARTWORK_ASSETS.centralAzucareroMajaguas;
    return (
      <div className={`relative bg-[#07110E] overflow-hidden flex items-center justify-center p-6 ${className}`}>
        <img
          src={bgSrc}
          alt={title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#06100C]/92 via-[#091812]/86 to-black/90" />

        <div className="relative z-10 max-w-2xl w-full rounded-2xl bg-[#0B1914]/90 backdrop-blur-xl border border-amber-200/20 p-6 md:p-8 flex flex-col sm:flex-row items-center gap-6 shadow-2xl">
          {qrDataUrl && (
            <div className="shrink-0 flex flex-col items-center gap-2">
              <div className="rounded-xl bg-white p-2.5 shadow-xl">
                <img
                  src={qrDataUrl}
                  alt="Código QR para ver el evento en TikTok Live"
                  className="w-36 h-36 sm:w-40 sm:h-40 block"
                />
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#85E62E]">
                <Smartphone className="w-3.5 h-3.5" />
                Escanea con tu teléfono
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
                Transmisión por TikTok Live
              </span>
            </div>

            <h3 className="font-display text-xl md:text-2xl font-bold text-white leading-tight">
              {title}
            </h3>

            {subtitle && <p className="text-sm text-amber-200/90">{subtitle}</p>}

            <p className="text-xs text-slate-300 leading-relaxed">
              TikTok restringe reproducir sus transmisiones en vivo dentro de reproductores de TV. Escanea el código QR para abrirlo al instante en tu celular o pulsa el botón para abrirlo directamente.
            </p>

            <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <a
                href={resolved.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tv-focus inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                Abrir TikTok Live
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. DIRECT HLS (.m3u8) / MP4 VIDEO STREAM
  return (
    <div className={`relative bg-black overflow-hidden ${className}`}>
      <video
        ref={videoRef}
        playsInline
        autoPlay
        controls
        onError={() => setVideoError('No se pudo reproducir el video en vivo.')}
        className="w-full h-full object-contain bg-black"
      />
      {videoError && (
        <div className="absolute inset-0 bg-black/82 flex flex-col items-center justify-center p-6 text-center gap-3">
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
