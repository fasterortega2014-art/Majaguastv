import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Megaphone, Phone, Sparkles, AlertTriangle, Film } from 'lucide-react';
import type { BroadcastMessage } from '../types/tv';
import { BRAND_LOGO_PATH } from '../lib/defaultChannels';

interface BroadcastVisualProps {
  broadcast: BroadcastMessage;
  preview?: boolean;
  onVideoEnded?: () => void;
}

const CATEGORY_META = {
  aviso: {
    label: 'Aviso Majaguas.net16',
    accentBorder: 'border-[#85E62E]/50',
    accentBar: 'bg-[#85E62E]',
    accentText: 'text-[#85E62E]',
    headerBg: 'from-[#102617]/95 to-[#08150E]/92',
  },
  publicidad: {
    label: 'Publicidad Local',
    accentBorder: 'border-amber-300/55',
    accentBar: 'bg-amber-400',
    accentText: 'text-amber-300',
    headerBg: 'from-[#22190A]/95 to-[#0B1410]/92',
  },
  urgente: {
    label: 'Comunicado Urgente',
    accentBorder: 'border-red-400/60',
    accentBar: 'bg-red-400',
    accentText: 'text-red-300',
    headerBg: 'from-[#2A0E12]/95 to-[#110B0D]/92',
  },
} as const;

const SidePromoVideo: React.FC<{
  mediaUrl: string;
  preview?: boolean;
  onEnded?: () => void;
}> = ({ mediaUrl, preview, onEnded }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    setVideoError(false);
    const video = videoRef.current;
    if (!video || !mediaUrl) return;

    let hls: Hls | null = null;
    const isHls = mediaUrl.toLowerCase().includes('.m3u8');

    const startPlayback = () => {
      // Try with audio first for commercial spots on TV, fall back to muted if autoplay policy blocks
      video.muted = Boolean(preview);
      video.volume = 0.85;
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
      hls.loadSource(mediaUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, startPlayback);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) setVideoError(true);
      });
    } else {
      video.src = mediaUrl;
      video.addEventListener('canplay', startPlayback, { once: true });
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [mediaUrl, preview]);

  if (!mediaUrl || videoError) {
    return (
      <div className="w-full aspect-video bg-gradient-to-br from-[#13261B] to-[#08120E] flex flex-col items-center justify-center p-4 text-center gap-2">
        <Film className="w-7 h-7 text-amber-300/80" />
        <p className="text-xs text-slate-300">
          {videoError
            ? 'No se pudo reproducir el enlace de video'
            : 'Agrega un enlace MP4 / WebM / M3U8 para el spot'}
        </p>
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      playsInline
      autoPlay
      loop={Boolean(preview)}
      muted={Boolean(preview)}
      onError={() => setVideoError(true)}
      onEnded={onEnded}
      className="w-full aspect-video object-cover bg-black"
    />
  );
};

/**
 * Pure presentation renderer for a single live broadcast graphic
 * (used both on subscribers' TV screens and inside AdminPanel Live Preview).
 */
export const BroadcastGraphic: React.FC<BroadcastVisualProps> = ({
  broadcast,
  preview = false,
  onVideoEnded,
}) => {
  const [imgError, setImgError] = useState(false);
  const meta = CATEGORY_META[broadcast.category] || CATEGORY_META.aviso;

  useEffect(() => {
    setImgError(false);
  }, [broadcast.mediaUrl]);

  const CategoryIcon =
    broadcast.category === 'urgente'
      ? AlertTriangle
      : broadcast.category === 'publicidad'
        ? Sparkles
        : Megaphone;

  // 1. SCROLLING TEXT TICKER (Cintillo de letras que pasa por la pantalla)
  if (broadcast.kind === 'ticker') {
    const positionClass = preview
      ? broadcast.position === 'top'
        ? 'top-3 inset-x-3'
        : 'bottom-3 inset-x-3'
      : broadcast.position === 'top'
        ? 'top-5 inset-x-4 md:inset-x-8'
        : 'bottom-5 inset-x-4 md:inset-x-8';

    const tickerLine = [
      broadcast.title,
      broadcast.message,
      broadcast.contactInfo ? broadcast.contactInfo : '',
    ]
      .filter(Boolean)
      .join('   ·   ');

    return (
      <div
        role="status"
        aria-live="polite"
        className={`${preview ? 'absolute' : 'fixed'} ${positionClass} z-[60] pointer-events-none`}
      >
        <div
          className={`relative overflow-hidden rounded-xl bg-gradient-to-r ${meta.headerBg} backdrop-blur-2xl border ${meta.accentBorder} shadow-[0_14px_45px_rgba(0,0,0,0.82)]`}
        >
          <div className="flex items-center">
            {/* Left Broadcast Station / Sponsor Plate */}
            <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 bg-black/55 border-r border-white/12">
              <img
                src={BRAND_LOGO_PATH}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="h-6 w-auto object-contain hidden sm:block"
              />
              <div className="min-w-0">
                <div className={`flex items-center gap-1.5 text-[10px] font-semibold ${meta.accentText}`}>
                  <CategoryIcon className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-[160px]">{meta.label}</span>
                </div>
                <p className="text-xs font-display font-bold text-white truncate max-w-[160px]">
                  {broadcast.sponsorName}
                </p>
              </div>
            </div>

            {/* Smooth Marquee Track */}
            <div className="flex-1 overflow-hidden py-3 px-4">
              <div className="tv-marquee-track items-center gap-12 text-sm md:text-base font-medium text-white whitespace-nowrap">
                <span>{tickerLine}</span>
                <span aria-hidden="true" className={meta.accentText}>
                  ◆
                </span>
                <span>{tickerLine}</span>
                <span aria-hidden="true" className={meta.accentText}>
                  ◆
                </span>
              </div>
            </div>
          </div>

          {/* Smooth Remaining-Time Countdown Line */}
          {!preview && (
            <div className="h-[3px] w-full bg-white/10">
              <div
                key={`${broadcast.id}-${broadcast.broadcastNonce}`}
                className={`h-full w-full ${meta.accentBar} tv-countdown-bar`}
                style={{ animationDuration: `${broadcast.durationSec}s` }}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. SIDE IMAGE PRODUCT / BUSINESS CARD OR 3. SIDE PROMO VIDEO SPOT
  const sidePositionClass = preview
    ? broadcast.position === 'left'
      ? 'left-3 bottom-3 w-[230px]'
      : 'right-3 bottom-3 w-[230px]'
    : broadcast.position === 'left'
      ? 'left-5 md:left-8 bottom-7 w-[330px] sm:w-[390px] max-w-[90vw]'
      : 'right-5 md:right-8 bottom-7 w-[330px] sm:w-[390px] max-w-[90vw]';

  return (
    <aside
      role="status"
      aria-live="polite"
      className={`${preview ? 'absolute' : 'fixed'} ${sidePositionClass} z-[60] pointer-events-none`}
    >
      <div
        className={`relative overflow-hidden rounded-2xl bg-gradient-to-b ${meta.headerBg} backdrop-blur-2xl border ${meta.accentBorder} shadow-[0_22px_65px_rgba(0,0,0,0.88)]`}
      >
        {/* Top Brand / Sponsor Header */}
        <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-black/45 border-b border-white/10">
          <div className="min-w-0">
            <div className={`flex items-center gap-1.5 text-[11px] font-semibold ${meta.accentText}`}>
              <CategoryIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{meta.label}</span>
            </div>
            <p className="font-display text-xs font-bold text-white truncate">
              {broadcast.sponsorName}
            </p>
          </div>
          <img
            src={BRAND_LOGO_PATH}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="h-6 w-auto object-contain shrink-0 opacity-90"
          />
        </div>

        {/* Media Slot: Either Promotional Product Image or Live Commercial Video */}
        {broadcast.kind === 'video_spot' ? (
          <div className="relative bg-black">
            <SidePromoVideo
              mediaUrl={broadcast.mediaUrl}
              preview={preview}
              onEnded={onVideoEnded}
            />
          </div>
        ) : (
          broadcast.mediaUrl &&
          !imgError && (
            <div className="relative aspect-video w-full overflow-hidden bg-[#091410]">
              <img
                src={broadcast.mediaUrl}
                alt={broadcast.title}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
            </div>
          )
        )}

        {/* Headline, Copy & Optional Contact Info */}
        <div className="p-4 space-y-1.5">
          <h3
            className={`font-display font-bold text-white leading-snug ${
              preview ? 'text-xs' : 'text-base md:text-lg'
            }`}
          >
            {broadcast.title}
          </h3>
          <p
            className={`text-slate-200/90 leading-relaxed ${
              preview ? 'text-[11px] line-clamp-2' : 'text-xs md:text-sm'
            }`}
          >
            {broadcast.message}
          </p>
          {broadcast.contactInfo && (
            <div className="pt-1.5 mt-1 border-t border-white/10 flex items-center gap-1.5 text-xs font-medium text-amber-200">
              <Phone className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span className="truncate">{broadcast.contactInfo}</span>
            </div>
          )}
        </div>

        {/* Smooth Remaining-Time Countdown Line */}
        {!preview && (
          <div className="h-[3px] w-full bg-white/10">
            <div
              key={`${broadcast.id}-${broadcast.broadcastNonce}`}
              className={`h-full w-full ${meta.accentBar} tv-countdown-bar`}
              style={{ animationDuration: `${broadcast.durationSec}s` }}
            />
          </div>
        )}
      </div>
    </aside>
  );
};

interface LiveBroadcastOverlayProps {
  broadcasts: BroadcastMessage[];
}

/**
 * Watches real-time Firestore active broadcasts and displays the newest unseen broadcast
 * on subscribers' screens for its configured durationSec (seconds), automatically dismissing
 * afterward without interrupting TV playback or stealing D-pad focus.
 */
export const LiveBroadcastOverlay: React.FC<LiveBroadcastOverlayProps> = ({ broadcasts }) => {
  const [visibleBroadcast, setVisibleBroadcast] = useState<BroadcastMessage | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const activeList = broadcasts.filter((b) => b.isActive);

    // If the currently displayed broadcast was stopped/deactivated by admin, hide immediately!
    if (visibleBroadcast) {
      const stillActive = activeList.find((b) => b.id === visibleBroadcast.id);
      if (!stillActive) {
        if (timerRef.current) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        setVisibleBroadcast(null);
      }
    }

    if (activeList.length === 0) return;

    // Pick the most recently updated active broadcast that hasn't been shown yet for this nonce
    const latest = activeList[0];
    const key = `${latest.id}:${latest.broadcastNonce}`;

    if (seenKeysRef.current.has(key)) {
      return;
    }

    // Mark as shown for this nonce and display for durationSec seconds
    seenKeysRef.current.add(key);
    setVisibleBroadcast(latest);

    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }

    const durationMs = Math.max(5, Math.min(300, latest.durationSec || 20)) * 1000;
    timerRef.current = window.setTimeout(() => {
      setVisibleBroadcast((current) =>
        current && `${current.id}:${current.broadcastNonce}` === key ? null : current
      );
      timerRef.current = null;
    }, durationMs);
  }, [broadcasts, visibleBroadcast]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!visibleBroadcast) return null;

  return (
    <BroadcastGraphic
      broadcast={visibleBroadcast}
      onVideoEnded={() => {
        // If a promotional video finishes slightly before durationSec, keep it cleanly or dismiss smoothly
      }}
    />
  );
};
