import { useCallback, useEffect, useState } from 'react';
import type Hls from 'hls.js';
import type { HlsConfig } from 'hls.js';

export type StreamQualityMode = 'eco' | 'smart' | 'full';

export interface QualityProfile {
  id: StreamQualityMode;
  label: string;
  shortLabel: string;
  approxUsage: string;
  description: string;
  maxHeight: number;
  maxBitrateBps: number;
  liveBufferSec: number;
  vodBufferSec: number;
  defaultEstimateBps: number;
}

export const QUALITY_PROFILES: Record<StreamQualityMode, QualityProfile> = {
  eco: {
    id: 'eco',
    label: 'Ahorro 480p',
    shortLabel: 'Ahorro',
    approxUsage: '~0.45 GB/hora',
    description: 'Consumo mínimo de megas con imagen clara. Ideal para datos móviles o Wi-Fi básico.',
    maxHeight: 480,
    maxBitrateBps: 1_200_000,
    liveBufferSec: 12,
    vodBufferSec: 20,
    defaultEstimateBps: 420_000,
  },
  smart: {
    id: 'smart',
    label: 'HD Óptimo 720p',
    shortLabel: 'HD Óptimo',
    approxUsage: '~0.9 GB/hora',
    description: 'Calidad HD nítida ahorrando hasta 50% de megas en TV y teléfonos. Recomendado.',
    maxHeight: 720,
    maxBitrateBps: 2_500_000,
    liveBufferSec: 16,
    vodBufferSec: 28,
    defaultEstimateBps: 650_000,
  },
  full: {
    id: 'full',
    label: 'Máxima Full HD',
    shortLabel: 'Full HD',
    approxUsage: '~2.2–3.5 GB/hora',
    description: 'Resolución completa 1080p / 4K sin tope de bitrate. Ideal para fibra óptica.',
    maxHeight: 2160,
    maxBitrateBps: Number.POSITIVE_INFINITY,
    liveBufferSec: 20,
    vodBufferSec: 34,
    defaultEstimateBps: 1_200_000,
  },
};

export const MAX_AUTO_RECONNECT_ATTEMPTS = 5;

const RECONNECT_DELAYS_MS = [1_500, 3_000, 5_000, 8_000, 12_000];

export function getReconnectDelayMs(attempt: number): number {
  const safeIdx = Math.max(0, Math.min(RECONNECT_DELAYS_MS.length - 1, attempt - 1));
  return RECONNECT_DELAYS_MS[safeIdx];
}

export const QUALITY_MODE_ORDER: StreamQualityMode[] = ['eco', 'smart', 'full'];

const QUALITY_STORAGE_KEY = 'majaguas_tv_quality_mode_v1';
const QUALITY_EVENT = 'majaguas-tv-quality-change';

export function readQualityMode(): StreamQualityMode {
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'eco' || raw === 'smart' || raw === 'full') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'smart';
}

export function writeQualityMode(mode: StreamQualityMode): void {
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<StreamQualityMode>(QUALITY_EVENT, { detail: mode }));
  }
}

export function cycleQualityMode(current: StreamQualityMode): StreamQualityMode {
  if (current === 'smart') return 'eco';
  if (current === 'eco') return 'full';
  return 'smart';
}

export function useQualityMode(): [StreamQualityMode, (mode: StreamQualityMode) => void] {
  const [mode, setModeState] = useState<StreamQualityMode>(() => readQualityMode());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<StreamQualityMode>).detail;
      if (next === 'eco' || next === 'smart' || next === 'full') {
        setModeState(next);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === QUALITY_STORAGE_KEY) {
        setModeState(readQualityMode());
      }
    };
    window.addEventListener(QUALITY_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(QUALITY_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setMode = useCallback((next: StreamQualityMode) => {
    setModeState(next);
    writeQualityMode(next);
  }, []);

  return [mode, setMode];
}

/**
 * Builds an HLS.js config tuned to eliminate wasted megabytes:
 * - capLevelToPlayerSize prevents downloading 1080p/4K onto smaller screens
 * - compact forward/back buffers eliminate wasted downloads during channel zapping
 * - startFragPrefetch: false prevents speculative pre-fetching of unused fragments
 * - conservative ABR step-up prevents sudden bitrate spikes
 */
export function buildOptimizedHlsConfig(
  mode: StreamQualityMode,
  kind: 'live' | 'vod'
): Partial<HlsConfig> {
  const profile = QUALITY_PROFILES[mode];
  const isLive = kind === 'live';

  return {
    enableWorker: true,
    // Disable aggressive low-latency mode so household Wi-Fi dips never stall playback
    lowLatencyMode: false,
    capLevelToPlayerSize: true,
    capLevelOnFPSDrop: true,
    // Prefetch first fragment immediately in parallel with MediaSource setup on live zapping
    startFragPrefetch: isLive,
    // Always start with the fast-start ABR level then ramp smoothly to HD
    startLevel: -1,
    maxBufferLength: isLive ? profile.liveBufferSec : profile.vodBufferSec,
    maxMaxBufferLength: isLive ? 30 : 48,
    backBufferLength: isLive ? 8 : 18,
    maxBufferHole: 0.7,
    nudgeOffset: 0.2,
    nudgeMaxRetry: 5,
    abrEwmaDefaultEstimate: profile.defaultEstimateBps,
    abrEwmaFastLive: 2.0,
    abrEwmaSlowLive: 7.0,
    abrBandWidthFactor: 0.88,
    abrBandWidthUpFactor: 0.72,
    // Resilient yet snappy timeouts so dead streams fail over fast instead of hanging
    manifestLoadingTimeOut: 9_000,
    manifestLoadingMaxRetry: 3,
    manifestLoadingRetryDelay: 600,
    manifestLoadingMaxRetryTimeout: 8_000,
    levelLoadingTimeOut: 9_000,
    levelLoadingMaxRetry: 3,
    levelLoadingRetryDelay: 600,
    levelLoadingMaxRetryTimeout: 8_000,
    fragLoadingTimeOut: 12_000,
    fragLoadingMaxRetry: 5,
    fragLoadingRetryDelay: 600,
    fragLoadingMaxRetryTimeout: 10_000,
    ...(isLive
      ? {
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: 7,
        }
      : {}),
  };
}

/**
 * Picks a lightweight fast-start level (>= 360p when available) for the very first live segment
 * so the image appears quickly on screen, then lets ABR ramp seamlessly to HD/Full HD.
 */
export function applyFastStartToHls(hls: Hls | null, mode: StreamQualityMode): void {
  if (!hls || !hls.levels || hls.levels.length <= 1) return;
  applyQualityCapToHls(hls, mode);

  let fastIdx = -1;
  let fastBitrate = Number.POSITIVE_INFINITY;
  let lowestIdx = 0;
  let lowestBitrate = Number.POSITIVE_INFINITY;

  for (let i = 0; i < hls.levels.length; i += 1) {
    const lvl = hls.levels[i];
    const br = lvl.bitrate || 0;
    const h = lvl.height || 0;
    if (br > 0 && br < lowestBitrate) {
      lowestBitrate = br;
      lowestIdx = i;
    }
    // Prefer the lightest crisp resolution (>= 360p, <= 540p) for instant first frame
    if (h >= 360 && h <= 540 && br > 0 && br < fastBitrate) {
      fastBitrate = br;
      fastIdx = i;
    }
  }

  const chosenStart = fastIdx >= 0 ? fastIdx : lowestIdx;
  const maxAllowed = hls.autoLevelCapping >= 0 ? hls.autoLevelCapping : hls.levels.length - 1;
  const safeStart = Math.min(chosenStart, maxAllowed);

  hls.startLevel = safeStart;
  hls.nextLoadLevel = safeStart;
}

/**
 * Dynamically caps HLS adaptive bitrate levels to the chosen quality profile
 * without interrupting or reloading the stream.
 */
export function applyQualityCapToHls(hls: Hls | null, mode: StreamQualityMode): void {
  if (!hls || !hls.levels || hls.levels.length === 0) return;

  if (mode === 'full') {
    hls.autoLevelCapping = -1;
    return;
  }

  const profile = QUALITY_PROFILES[mode];
  let bestEligibleIdx = -1;
  let bestEligibleScore = -1;
  let lowestIdx = 0;
  let lowestBitrate = Number.POSITIVE_INFINITY;

  for (let i = 0; i < hls.levels.length; i += 1) {
    const level = hls.levels[i];
    const height = level.height || 0;
    const bitrate = level.bitrate || 0;

    if (bitrate > 0 && bitrate < lowestBitrate) {
      lowestBitrate = bitrate;
      lowestIdx = i;
    }

    const heightOk = height === 0 || height <= profile.maxHeight;
    const bitrateOk = bitrate === 0 || bitrate <= profile.maxBitrateBps;

    if (heightOk && bitrateOk) {
      const score = height * 10_000_000 + bitrate;
      if (score > bestEligibleScore) {
        bestEligibleScore = score;
        bestEligibleIdx = i;
      }
    }
  }

  const capIdx = bestEligibleIdx >= 0 ? bestEligibleIdx : lowestIdx;
  hls.autoLevelCapping = capIdx;

  // If currently playing a higher-bitrate level than the chosen cap, switch down smoothly on next segment
  if (hls.currentLevel > capIdx && hls.currentLevel !== -1) {
    hls.nextLevel = capIdx;
  }
}
