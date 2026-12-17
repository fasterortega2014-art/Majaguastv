import React, { useState } from 'react';
import type { Channel } from '../types/tv';
import { BRAND_LOGO_PATH, getChannelLlaneroScene } from '../lib/defaultChannels';

interface ChannelCoverArtworkProps {
  channel: Pick<Channel, 'id' | 'number' | 'name'>;
  variant?: 'thumb' | 'card' | 'banner';
  showLocationLabel?: boolean;
  className?: string;
}

/**
 * Renders a varied Venezuelan Llanos & Las Majaguas community scenic cover
 * (Central Azucarero Las Majaguas, Sistema de Riego Las Majaguas, La Esperanza,
 * Tocuyano, Santa Fe, Apiza, Masato, Algarrobito, Quebrada Honda, cattle & crops)
 * layered with the transparent Majaguas.net16 brand logo.
 */
export const ChannelCoverArtwork: React.FC<ChannelCoverArtworkProps> = ({
  channel,
  variant = 'thumb',
  showLocationLabel = true,
  className = '',
}) => {
  const [bgFailed, setBgFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const scene = getChannelLlaneroScene(channel);

  const logoSizeClass =
    variant === 'card'
      ? 'w-[54%] max-h-[38%] -translate-y-2.5 opacity-85 group-hover:opacity-95 drop-shadow-[0_3px_12px_rgba(0,0,0,0.92)]'
      : variant === 'banner'
        ? 'w-[78%] max-h-[58%] -translate-y-1.5 opacity-90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]'
        : 'w-[78%] max-h-[56%] -translate-y-1.5 opacity-85 group-hover:opacity-95 drop-shadow-[0_2px_7px_rgba(0,0,0,0.95)]';

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br from-[#12271B] via-[#0B1912] to-[#1D160A] ${className}`}
    >
      {/* Varied Las Majaguas & Venezuelan Llanos photograph */}
      {!bgFailed && (
        <img
          src={scene.src}
          alt={`${scene.label} — portada de ${channel.name}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setBgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
        />
      )}

      {/* Measured contrast scrim so both the scenic landscape and transparent logo stand out */}
      <div
        className={
          variant === 'card'
            ? 'absolute inset-0 bg-gradient-to-t from-[#05100B]/90 via-[#07160F]/22 to-[#06110C]/35'
            : 'absolute inset-0 bg-gradient-to-t from-[#05100B]/82 via-[#07150E]/18 to-[#06110C]/18'
        }
      />

      {/* Transparent Majaguas.net16 Logo Watermark */}
      <div className="absolute inset-0 flex items-center justify-center p-1.5 pointer-events-none">
        {!logoFailed ? (
          <img
            src={BRAND_LOGO_PATH}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className={`object-contain transition-opacity duration-200 ${logoSizeClass}`}
          />
        ) : (
          <span className="font-display text-[10px] font-bold tracking-tight text-white/90 drop-shadow">
            Majaguas<span className="text-[#85E62E]">.net16</span>
          </span>
        )}
      </div>

      {/* Subtle unboxed Portuguesa / Las Majaguas local landmark caption */}
      {showLocationLabel && variant !== 'card' && (
        <span className="absolute inset-x-1.5 bottom-0.5 z-10 text-center text-[9px] font-medium tracking-tight text-amber-100/95 truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] pointer-events-none">
          {scene.label}
        </span>
      )}
    </div>
  );
};
