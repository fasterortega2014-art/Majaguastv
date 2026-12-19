import React from 'react';
import { useSeasonalSettings } from '../lib/seasonalTheme';

interface SnowFlakeSpec {
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
  opacity: number;
}

// 20 lightweight, deterministic slow-falling soft flakes (compositor-only, Smart TV safe)
const SNOW_FLAKES: SnowFlakeSpec[] = [
  { leftPct: 4, sizePx: 3, durationSec: 15, delaySec: -2, driftPx: 14, opacity: 0.35 },
  { leftPct: 9, sizePx: 4, durationSec: 18, delaySec: -9, driftPx: -12, opacity: 0.42 },
  { leftPct: 14, sizePx: 2.5, durationSec: 13, delaySec: -5, driftPx: 10, opacity: 0.28 },
  { leftPct: 19, sizePx: 3.5, durationSec: 16, delaySec: -12, driftPx: -16, opacity: 0.45 },
  { leftPct: 24, sizePx: 3, durationSec: 14, delaySec: -3, driftPx: 12, opacity: 0.32 },
  { leftPct: 29, sizePx: 4.5, durationSec: 19, delaySec: -14, driftPx: -14, opacity: 0.48 },
  { leftPct: 34, sizePx: 2.5, durationSec: 12, delaySec: -7, driftPx: 11, opacity: 0.3 },
  { leftPct: 39, sizePx: 3.5, durationSec: 17, delaySec: -1, driftPx: -15, opacity: 0.38 },
  { leftPct: 45, sizePx: 3, durationSec: 15, delaySec: -10, driftPx: 13, opacity: 0.34 },
  { leftPct: 50, sizePx: 4, durationSec: 20, delaySec: -6, driftPx: -11, opacity: 0.46 },
  { leftPct: 55, sizePx: 2.5, durationSec: 13.5, delaySec: -11, driftPx: 12, opacity: 0.28 },
  { leftPct: 61, sizePx: 3.5, durationSec: 16.5, delaySec: -4, driftPx: -14, opacity: 0.4 },
  { leftPct: 66, sizePx: 3, durationSec: 14.5, delaySec: -8, driftPx: 15, opacity: 0.35 },
  { leftPct: 71, sizePx: 4.5, durationSec: 18.5, delaySec: -15, driftPx: -12, opacity: 0.44 },
  { leftPct: 76, sizePx: 2.5, durationSec: 12.5, delaySec: -2.5, driftPx: 10, opacity: 0.3 },
  { leftPct: 81, sizePx: 3.5, durationSec: 17.5, delaySec: -13, driftPx: -15, opacity: 0.42 },
  { leftPct: 86, sizePx: 3, durationSec: 15.5, delaySec: -6.5, driftPx: 13, opacity: 0.34 },
  { leftPct: 91, sizePx: 4, durationSec: 19.5, delaySec: -11.5, driftPx: -13, opacity: 0.46 },
  { leftPct: 95, sizePx: 2.5, durationSec: 13, delaySec: -4.5, driftPx: 9, opacity: 0.3 },
  { leftPct: 98, sizePx: 3.5, durationSec: 16, delaySec: -9.5, driftPx: -11, opacity: 0.36 },
];

interface SubtleSnowfallProps {
  /** 'fixed' covers the full viewport (Inicio / Login); 'absolute' stays inside its container */
  positioning?: 'fixed' | 'absolute';
  className?: string;
}

/**
 * Whisper-light snowfall strictly for Inicio & Login screens when global Modo Navidad is ON.
 * Never mounted over Live TV or VOD video playback.
 */
export const SubtleSnowfall: React.FC<SubtleSnowfallProps> = ({
  positioning = 'fixed',
  className = '',
}) => {
  const { christmasEnabled } = useSeasonalSettings();
  if (!christmasEnabled) return null;

  return (
    <div
      aria-hidden="true"
      className={`${positioning} inset-0 z-[15] overflow-hidden pointer-events-none select-none ${className}`}
    >
      {SNOW_FLAKES.map((flake, idx) => (
        <span
          key={idx}
          className="christmas-snowflake absolute -top-3 rounded-full bg-white shadow-[0_0_6px_rgba(255,250,235,0.65)]"
          style={
            {
              left: `${flake.leftPct}%`,
              width: `${flake.sizePx}px`,
              height: `${flake.sizePx}px`,
              animationDuration: `${flake.durationSec}s`,
              animationDelay: `${flake.delaySec}s`,
              '--flake-drift': `${flake.driftPx}px`,
              '--flake-opacity': String(flake.opacity),
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};

interface FairyBulbSpec {
  x: number;
  y: number;
  color: string;
  glow: string;
  delaySec: number;
}

// Ultra-thin strung warm fairy bulbs spanning viewBox 0 0 1440 16
const FAIRY_BULBS: FairyBulbSpec[] = Array.from({ length: 28 }, (_, i) => {
  const x = Math.round(24 + i * 51.5);
  // Subtle scalloped wave y between 4.5 and 10.5
  const sag = Math.sin((i % 4) * (Math.PI / 3)) * 5.2;
  const y = Number((4.5 + sag).toFixed(1));
  const palette = [
    { color: '#FDE68A', glow: 'rgba(253, 230, 138, 0.75)' }, // Warm champagne gold
    { color: '#FBBF24', glow: 'rgba(251, 191, 36, 0.72)' },  // Warm amber
    { color: '#FEF3C7', glow: 'rgba(254, 243, 199, 0.78)' }, // Soft warm white
    { color: '#FB7185', glow: 'rgba(251, 113, 133, 0.58)' }, // Subtle festive ruby
    { color: '#86EFAC', glow: 'rgba(134, 239, 172, 0.58)' }, // Soft emerald pine
  ];
  const tone = palette[i % palette.length];
  return {
    x,
    y,
    color: tone.color,
    glow: tone.glow,
    delaySec: Number(((i * 0.37) % 2.8).toFixed(2)),
  };
});

/**
 * Ultra-thin warm twinkling fairy-light garland placed along the top edge of the
 * main navigation header whenever global Modo Navidad is enabled (never over Live TV video).
 */
export const ChristmasHeaderGarland: React.FC = () => {
  const { christmasEnabled } = useSeasonalSettings();
  if (!christmasEnabled) return null;

  return (
    <div
      aria-hidden="true"
      className="relative w-full h-3 overflow-hidden pointer-events-none select-none"
    >
      <svg
        viewBox="0 0 1440 16"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        {/* Ultra-fine dark pine wire curving gently across the top border */}
        <path
          d="M0 3 Q 90 12, 180 3 T 360 3 T 540 3 T 720 3 T 900 3 T 1080 3 T 1260 3 T 1440 3"
          fill="none"
          stroke="rgba(251, 191, 36, 0.24)"
          strokeWidth="1"
        />
        {FAIRY_BULBS.map((bulb, i) => (
          <g
            key={i}
            className="christmas-fairy-bulb"
            style={{ animationDelay: `${bulb.delaySec}s` }}
          >
            <circle cx={bulb.x} cy={bulb.y} r="4.8" fill={bulb.glow} opacity="0.32" />
            <circle cx={bulb.x} cy={bulb.y} r="1.9" fill={bulb.color} />
          </g>
        ))}
      </svg>
    </div>
  );
};
