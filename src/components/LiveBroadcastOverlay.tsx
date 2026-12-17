import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Megaphone, Phone, Sparkles, AlertTriangle, Film } from 'lucide-react';
import type { BroadcastMessage, BroadcastPosition } from '../types/tv';
import { BRAND_LOGO_PATH } from '../lib/defaultChannels';
import { useResolvedMediaUrl } from '../lib/mediaStorage';
import { WhatsAppQrCode } from './WhatsAppQrCode';

interface BroadcastVisualProps {
  broadcast: BroadcastMessage;
  preview?: boolean;
  onVideoEnded?: () => void;
}

const PLAYED_SLOTS_STORAGE_KEY = 'majaguas_tv_played_ad_slots_v1';

const CATEGORY_META = {
  aviso: {
    label: 'Aviso Majaguas.net16',
    accentBorder: 'border-[#85E62E]/50',
    accentBar: 'bg-[#85E62E]',
    accentText: 'text-[#85E62E]',
    headerBg: 'from-[#0D2115]/94 to-[#07120C]/92',
  },
  publicidad: {
    label: 'Publicidad Local',
    accentBorder: 'border-amber-300/55',
    accentBar: 'bg-amber-400',
    accentText: 'text-amber-300',
    headerBg: 'from-[#1F1708]/94 to-[#09120E]/92',
  },
  urgente: {
    label: 'Comunicado Urgente',
    accentBorder: 'border-red-400/60',
    accentBar: 'bg-red-400',
    accentText: 'text-red-300',
    headerBg: 'from-[#280D11]/94 to-[#100A0C]/92',
  },
} as const;

function normalizeCorner(position: BroadcastPosition): 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' {
  switch (position) {
    case 'bottom-left':
    case 'left':
      return 'bottom-left';
    case 'top-right':
      return 'top-right';
    case 'top-left':
      return 'top-left';
    case 'bottom-right':
    case 'right':
    default:
      return 'bottom-right';
  }
}

function getLocalDateKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readPlayedSlots(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PLAYED_SLOTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    if (!parsed || typeof parsed !== 'object') return {};
    const cutoff = Date.now() - 26 * 3600_000;
    const pruned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (typeof ts === 'number' && ts > cutoff) {
        pruned[k] = ts;
      }
    }
    return pruned;
  } catch {
    return {};
  }
}

function markSlotPlayed(slotKey: string): void {
  try {
    const map = readPlayedSlots();
    map[slotKey] = Date.now();
    localStorage.setItem(PLAYED_SLOTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function hasSlotPlayed(slotKey: string): boolean {
  const map = readPlayedSlots();
  return Boolean(map[slotKey]);
}

/**
 * Returns the next upcoming HH:mm slot for a daily-scheduled campaign (for Admin UI hints).
 */
export function getNextScheduledSlotLabel(broadcast: BroadcastMessage): string | null {
  if (!broadcast.isActive) return null;
  if (broadcast.scheduleMode === 'interval' && broadcast.repeatEveryMin > 0) {
    return `Cada ${broadcast.repeatEveryMin} min`;
  }
  if (broadcast.scheduleMode === 'daily_times' && broadcast.scheduleTimes.length > 0) {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const sorted = [...broadcast.scheduleTimes].sort();
    for (const t of sorted) {
      const [hh, mm] = t.split(':').map(Number);
      if (hh * 60 + mm >= nowMin) {
        return `Hoy ${t}`;
      }
    }
    return `Mañana ${sorted[0]}`;
  }
  return null;
}

const SidePromoVideo: React.FC<{
  mediaUrl: string;
  preview?: boolean;
  onEnded?: () => void;
}> = ({ mediaUrl, preview, onEnded }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoError, setVideoError] = useState(false);
  const { resolvedUrl, loading: mediaLoading, error: mediaLoadError } =
    useResolvedMediaUrl(mediaUrl);

  useEffect(() => {
    setVideoError(false);
    const video = videoRef.current;
    if (!video || !resolvedUrl) return;

    let hls: Hls | null = null;
    const isHls = resolvedUrl.toLowerCase().includes('.m3u8');

    const startPlayback = () => {
      video.muted = Boolean(preview);
      video.volume = 0.82;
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
      hls.loadSource(resolvedUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, startPlayback);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) setVideoError(true);
      });
    } else {
      video.src = resolvedUrl;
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
  }, [resolvedUrl, preview]);

  if (mediaLoading) {
    return (
      <div className="w-full aspect-video bg-gradient-to-br from-[#13261B] to-[#08120E] flex flex-col items-center justify-center p-2.5 text-center gap-1.5">
        <div className="w-5 h-5 rounded-full border-2 border-amber-300/30 border-t-[#85E62E] animate-spin" />
        <p className="text-[10px] text-slate-300 leading-tight">Cargando video...</p>
      </div>
    );
  }

  if (!resolvedUrl || videoError || mediaLoadError) {
    return (
      <div className="w-full aspect-video bg-gradient-to-br from-[#13261B] to-[#08120E] flex flex-col items-center justify-center p-2.5 text-center gap-1">
        <Film className="w-5 h-5 text-amber-300/80" />
        <p className="text-[10px] text-slate-300 leading-tight">
          {videoError || mediaLoadError ? 'Video no disponible' : 'Video MP4 / WebM / M3U8'}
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
 * Pure presentation renderer for a single live broadcast graphic.
 * Corner image cards and promo video spots are intentionally compact so they sit cleanly
 * in a screen corner without obstructing live TV video.
 */
export const BroadcastGraphic: React.FC<BroadcastVisualProps> = ({
  broadcast,
  preview = false,
  onVideoEnded,
}) => {
  const [imgError, setImgError] = useState(false);
  const { resolvedUrl: resolvedImageUrl, loading: imageLoading } = useResolvedMediaUrl(
    broadcast.kind === 'image_card' ? broadcast.mediaUrl : ''
  );
  const meta = CATEGORY_META[broadcast.category] || CATEGORY_META.aviso;

  useEffect(() => {
    setImgError(false);
  }, [broadcast.mediaUrl, resolvedImageUrl]);

  const CategoryIcon =
    broadcast.category === 'urgente'
      ? AlertTriangle
      : broadcast.category === 'publicidad'
        ? Sparkles
        : Megaphone;

  // 1. SLIM SCROLLING TEXT TICKER (Cintillo discreto por borde inferior o superior)
  if (broadcast.kind === 'ticker') {
    const positionClass = preview
      ? broadcast.position === 'top'
        ? 'top-2 inset-x-2'
        : 'bottom-2 inset-x-2'
      : broadcast.position === 'top'
        ? 'top-3.5 inset-x-3 md:inset-x-6'
        : 'bottom-3.5 inset-x-3 md:inset-x-6';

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
          className={`relative overflow-hidden rounded-lg bg-gradient-to-r ${meta.headerBg} backdrop-blur-xl border ${meta.accentBorder} shadow-[0_10px_35px_rgba(0,0,0,0.82)]`}
        >
          <div className="flex items-center">
            <div className="shrink-0 flex items-center gap-2 px-3 py-2 bg-black/55 border-r border-white/12">
              <img
                src={BRAND_LOGO_PATH}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className={`${preview ? 'h-4' : 'h-5'} w-auto object-contain hidden sm:block`}
              />
              <div className="min-w-0">
                <div className={`flex items-center gap-1 text-[9px] font-semibold ${meta.accentText}`}>
                  <CategoryIcon className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate max-w-[130px]">{meta.label}</span>
                </div>
                <p className="text-[11px] font-display font-bold text-white truncate max-w-[130px]">
                  {broadcast.sponsorName}
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-hidden py-2 px-3">
              <div
                className={`tv-marquee-track items-center gap-10 font-medium text-white whitespace-nowrap ${
                  preview ? 'text-[11px]' : 'text-xs md:text-sm'
                }`}
              >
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

            {broadcast.whatsappNumber && (
              <div className="shrink-0 px-2.5 py-1.5 bg-black/55 border-l border-white/12">
                <WhatsAppQrCode
                  whatsappNumber={broadcast.whatsappNumber}
                  sponsorName={broadcast.sponsorName}
                  title={broadcast.title}
                  size={preview ? 28 : 42}
                />
              </div>
            )}
          </div>

          {!preview && (
            <div className="h-[2px] w-full bg-white/10">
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

  // 2. COMPACT CORNER IMAGE CARD OR 3. COMPACT CORNER VIDEO SPOT (Unobtrusive PiP Corner)
  const corner = normalizeCorner(broadcast.position);

  const cornerClasses: Record<typeof corner, string> = preview
    ? {
        'bottom-right': 'right-2.5 bottom-2.5 w-[150px]',
        'bottom-left': 'left-2.5 bottom-2.5 w-[150px]',
        'top-right': 'right-2.5 top-2.5 w-[150px]',
        'top-left': 'left-2.5 top-2.5 w-[150px]',
      }
    : {
        'bottom-right': 'right-4 md:right-6 bottom-5 w-[224px] sm:w-[252px] max-w-[66vw]',
        'bottom-left': 'left-4 md:left-6 bottom-5 w-[224px] sm:w-[252px] max-w-[66vw]',
        'top-right': 'right-4 md:right-6 top-5 w-[224px] sm:w-[252px] max-w-[66vw]',
        'top-left': 'left-4 md:left-6 top-5 w-[224px] sm:w-[252px] max-w-[66vw]',
      };

  return (
    <aside
      role="status"
      aria-live="polite"
      className={`${preview ? 'absolute' : 'fixed'} ${cornerClasses[corner]} z-[60] pointer-events-none`}
    >
      <div
        className={`relative overflow-hidden rounded-xl bg-gradient-to-b ${meta.headerBg} backdrop-blur-xl border ${meta.accentBorder} shadow-[0_14px_40px_rgba(0,0,0,0.84)]`}
      >
        {/* Slim Corner Brand Header */}
        <div
          className={`flex items-center justify-between gap-1.5 bg-black/50 border-b border-white/10 ${
            preview ? 'px-2 py-1' : 'px-2.5 py-1.5'
          }`}
        >
          <div className="min-w-0">
            <div
              className={`flex items-center gap-1 font-semibold ${meta.accentText} ${
                preview ? 'text-[8px]' : 'text-[10px]'
              }`}
            >
              <CategoryIcon className={preview ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
              <span className="truncate">{broadcast.sponsorName}</span>
            </div>
          </div>
          <img
            src={BRAND_LOGO_PATH}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`${preview ? 'h-3.5' : 'h-4'} w-auto object-contain shrink-0 opacity-90`}
          />
        </div>

        {/* Compact 16:9 Media Frame */}
        {broadcast.kind === 'video_spot' ? (
          <div className="relative bg-black">
            <SidePromoVideo
              mediaUrl={broadcast.mediaUrl}
              preview={preview}
              onEnded={onVideoEnded}
            />
          </div>
        ) : imageLoading ? (
          <div className="relative aspect-video w-full overflow-hidden bg-[#091410] flex items-center justify-center">
            <div className="w-4 h-4 rounded-full border-2 border-amber-300/30 border-t-[#85E62E] animate-spin" />
          </div>
        ) : (
          resolvedImageUrl &&
          !imgError && (
            <div className="relative aspect-video w-full overflow-hidden bg-[#091410]">
              <img
                src={resolvedImageUrl}
                alt={broadcast.title}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
            </div>
          )
        )}

        {/* Compact Copy Footer + Optional Scannable WhatsApp QR */}
        <div
          className={`flex items-center gap-2 ${
            preview ? 'px-2 py-1.5' : 'px-2.5 py-2'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <h3
              className={`font-display font-bold text-white leading-tight line-clamp-1 ${
                preview ? 'text-[10px]' : 'text-xs sm:text-[13px]'
              }`}
            >
              {broadcast.title}
            </h3>
            <p
              className={`text-slate-200/90 leading-snug line-clamp-2 ${
                preview ? 'text-[9px]' : 'text-[11px]'
              }`}
            >
              {broadcast.message}
            </p>
            {(broadcast.contactInfo || broadcast.whatsappNumber) && (
              <div
                className={`pt-1 mt-0.5 border-t border-white/10 flex items-center gap-1 font-mono font-medium text-amber-200 ${
                  preview ? 'text-[8px]' : 'text-[10px]'
                }`}
              >
                <Phone
                  className={
                    preview ? 'w-2.5 h-2.5 shrink-0 text-amber-300' : 'w-3 h-3 shrink-0 text-amber-300'
                  }
                />
                <span className="truncate">
                  {broadcast.contactInfo || broadcast.whatsappNumber}
                </span>
              </div>
            )}
          </div>

          {broadcast.whatsappNumber && (
            <WhatsAppQrCode
              whatsappNumber={broadcast.whatsappNumber}
              sponsorName={broadcast.sponsorName}
              title={broadcast.title}
              size={preview ? 36 : 56}
            />
          )}
        </div>

        {/* Thin Smooth Remaining-Time Line */}
        {!preview && (
          <div className="h-[2px] w-full bg-white/10">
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

interface QueuedBroadcast {
  broadcast: BroadcastMessage;
  triggerKey: string;
}

interface LiveBroadcastOverlayProps {
  broadcasts: BroadcastMessage[];
}

/**
 * Real-time broadcast & scheduled advertising engine.
 * - `manual`: plays immediately whenever admin pushes/relaunches (keyed by id + broadcastNonce).
 * - `daily_times`: automatically triggers at each configured HH:mm slot (e.g. 3x/day) on every TV,
 *   plus plays immediately whenever admin clicks "Transmitir ahora".
 * - `interval`: automatically triggers every N minutes on a synchronized clock window.
 * - Queues simultaneous ads sequentially so paying local sponsors never overwrite each other.
 */
export const LiveBroadcastOverlay: React.FC<LiveBroadcastOverlayProps> = ({ broadcasts }) => {
  const [currentItem, setCurrentItem] = useState<QueuedBroadcast | null>(null);
  const queueRef = useRef<QueuedBroadcast[]>([]);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const baselineNoncesRef = useRef<Map<string, number>>(new Map());
  const initializedRef = useRef<boolean>(false);
  const timerRef = useRef<number | null>(null);
  const broadcastsRef = useRef<BroadcastMessage[]>(broadcasts);

  broadcastsRef.current = broadcasts;

  const startNextFromQueue = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const next = queueRef.current.shift() || null;
    setCurrentItem(next);

    if (!next) return;

    const durationMs = Math.max(5, Math.min(300, next.broadcast.durationSec || 20)) * 1000;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setCurrentItem(null);
      if (queueRef.current.length > 0) {
        timerRef.current = window.setTimeout(() => {
          startNextFromQueue();
        }, 1400);
      }
    }, durationMs);
  };

  const enqueueBroadcast = (broadcast: BroadcastMessage, triggerKey: string, persistSlot = false) => {
    if (seenKeysRef.current.has(triggerKey)) return;
    if (persistSlot && hasSlotPlayed(triggerKey)) {
      seenKeysRef.current.add(triggerKey);
      return;
    }

    seenKeysRef.current.add(triggerKey);
    if (persistSlot) {
      markSlotPlayed(triggerKey);
    }

    queueRef.current.push({ broadcast, triggerKey });

    // Start playing immediately if nothing is on screen right now
    setCurrentItem((active) => {
      if (active) return active;
      const first = queueRef.current.shift() || null;
      if (first) {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        const durationMs = Math.max(5, Math.min(300, first.broadcast.durationSec || 20)) * 1000;
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          setCurrentItem(null);
          if (queueRef.current.length > 0) {
            timerRef.current = window.setTimeout(() => {
              startNextFromQueue();
            }, 1400);
          }
        }, durationMs);
      }
      return first;
    });
  };

  const evaluateSchedules = () => {
    const activeList = broadcastsRef.current.filter((b) => b.isActive);
    const now = new Date();
    const dateKey = getLocalDateKey(now);
    const currentMinOfDay = now.getHours() * 60 + now.getMinutes();

    for (const item of activeList) {
      // 1. Check immediate push / manual relaunch
      const prevNonce = baselineNoncesRef.current.get(item.id);
      const nonceKey = `push:${item.id}:${item.broadcastNonce}`;

      if (item.scheduleMode === 'manual') {
        enqueueBroadcast(item, nonceKey, false);
      } else {
        // For scheduled ads, if admin explicitly clicked "Transmitir ahora" (nonce increased after load),
        // or if freshly created within last 90 seconds, play once right away as confirmation/launch.
        const nonceIncreased = prevNonce !== undefined && item.broadcastNonce > prevNonce;
        const freshlyCreated = Date.now() - item.updatedAtMs < 90_000;
        if (nonceIncreased || (!initializedRef.current && freshlyCreated)) {
          enqueueBroadcast(item, nonceKey, true);
        }
      }

      baselineNoncesRef.current.set(item.id, item.broadcastNonce);

      // 2. Check automatic daily_times slots (e.g. 08:30, 13:00, 20:00)
      if (item.scheduleMode === 'daily_times' && item.scheduleTimes.length > 0) {
        for (const timeStr of item.scheduleTimes) {
          const [hh, mm] = timeStr.split(':').map(Number);
          if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
          const slotMin = hh * 60 + mm;
          const delta = currentMinOfDay - slotMin;
          // 2-minute trigger window so TVs opening at 20:01 still catch the 20:00 commercial once
          if (delta >= 0 && delta <= 2) {
            const slotKey = `daily:${item.id}:${dateKey}:${timeStr}`;
            enqueueBroadcast(item, slotKey, true);
          }
        }
      }

      // 3. Check automatic interval rotation (every N minutes)
      if (item.scheduleMode === 'interval' && item.repeatEveryMin >= 15) {
        const periodMs = item.repeatEveryMin * 60_000;
        const windowIndex = Math.floor(now.getTime() / periodMs);
        const elapsedInWindowMs = now.getTime() - windowIndex * periodMs;
        // Fire within first 2 minutes of each interval window
        if (elapsedInWindowMs <= 120_000) {
          const slotKey = `interval:${item.id}:${windowIndex}`;
          enqueueBroadcast(item, slotKey, true);
        }
      }
    }

    initializedRef.current = true;
  };

  // Re-evaluate whenever Firestore broadcasts change, and stop immediately if admin stops current ad
  useEffect(() => {
    const activeIds = new Set(broadcasts.filter((b) => b.isActive).map((b) => b.id));

    // Remove stopped ads from queue
    queueRef.current = queueRef.current.filter((q) => activeIds.has(q.broadcast.id));

    // Hide currently displayed ad immediately if admin deactivated/deleted it
    if (currentItem && !activeIds.has(currentItem.broadcast.id)) {
      startNextFromQueue();
    }

    evaluateSchedules();
  }, [broadcasts]);

  // Lightweight local clock tick (every 15 seconds) — zero Firestore reads!
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      evaluateSchedules();
    }, 15_000);

    return () => {
      window.clearInterval(intervalId);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!currentItem) return null;

  return <BroadcastGraphic broadcast={currentItem.broadcast} />;
};
