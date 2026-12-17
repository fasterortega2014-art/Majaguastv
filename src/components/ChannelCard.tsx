import React, { useState } from 'react';
import { Star, Lock, Tv } from 'lucide-react';
import type { Channel, PlanTier } from '../types/tv';
import { PLAN_RANK } from '../types/tv';
import { ARTWORK_ASSETS } from '../lib/defaultChannels';

interface ChannelCardProps {
  channel: Channel;
  isSelected: boolean;
  isFavorite: boolean;
  viewerPlan: PlanTier;
  onSelect: (channel: Channel) => void;
  onToggleFavorite: (channel: Channel) => void;
}

export const ChannelCard: React.FC<ChannelCardProps> = ({
  channel,
  isSelected,
  isFavorite,
  viewerPlan,
  onSelect,
  onToggleFavorite,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const isLocked = PLAN_RANK[viewerPlan] < PLAN_RANK[channel.minPlan];
  const hasImage = Boolean(channel.artworkUrl) && !imgFailed;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(channel)}
      onKeyDown={(e) => {
        const code = e.keyCode || e.which || 0;
        if (e.key === 'Enter' || e.key === ' ' || code === 13 || code === 23 || code === 66) {
          e.preventDefault();
          onSelect(channel);
        }
      }}
      className={`tv-focus group relative rounded-xl overflow-hidden bg-[#0E1C17]/88 backdrop-blur-sm border transition-all duration-150 cursor-pointer text-left shadow-lg shadow-black/25 focus:ring-4 focus:ring-emerald-400 focus:scale-105 ${
        isSelected
          ? 'border-[#85E62E] ring-1 ring-[#85E62E]/50'
          : 'border-amber-200/12 hover:border-amber-300/40 hover:-translate-y-0.5'
      }`}
    >
      {/* 16:9 Broadcast Thumbnail or Llanos Sunset Broadcast Card Fallback */}
      <div className="relative aspect-video w-full bg-[#091410] overflow-hidden">
        {hasImage ? (
          <img
            src={channel.artworkUrl}
            alt={channel.name}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        ) : (
          <div className="relative w-full h-full flex flex-col items-center justify-center p-4 overflow-hidden">
            <img
              src={ARTWORK_ASSETS.llanosHorizon}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-55 transition-transform duration-300 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-br from-[#071410]/70 via-[#0E1E16]/55 to-[#1E150A]/65" />
            <Tv className="relative z-10 w-6 h-6 text-amber-300/90 mb-1.5 drop-shadow" />
            <span className="relative z-10 font-mono tabular-nums text-[11px] text-amber-200/90">
              CANAL {String(channel.number).padStart(3, '0')}
            </span>
            <span className="relative z-10 font-display text-base font-semibold text-white text-center truncate max-w-full px-2 mt-0.5 drop-shadow">
              {channel.name}
            </span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-black/25 to-transparent" />

        {/* Channel Number & Favorite Action */}
        <div className="absolute top-2.5 inset-x-3 flex items-center justify-between">
          <span className="font-mono tabular-nums text-xs font-semibold text-amber-200 bg-[#07110E]/80 border border-amber-200/20 px-2 py-0.5 rounded">
            {String(channel.number).padStart(3, '0')}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(channel);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
              }
            }}
            aria-label={isFavorite ? `Quitar ${channel.name} de favoritos` : `Agregar ${channel.name} a favoritos`}
            className="tv-focus w-8 h-8 rounded-lg bg-[#07110E]/70 hover:bg-[#07110E]/90 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
          >
            <Star className={`w-4 h-4 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>
        </div>

        {/* Bottom scrim title */}
        <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-white truncate">{channel.name}</p>
            <p className="text-xs text-slate-200/85 truncate">{channel.currentProgram}</p>
          </div>
          {isLocked && <Lock className="w-4 h-4 text-amber-400 shrink-0 mb-0.5" />}
        </div>
      </div>

      {/* Clean unboxed metadata strip (Zero-Pill discipline) */}
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-300/85">
        <div className="flex items-center gap-1.5 truncate">
          <span className="text-amber-200/90">{channel.category}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{channel.quality}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{channel.programSchedule}</span>
        </div>
        {isSelected && <span className="text-[#85E62E] font-medium shrink-0">Al aire</span>}
      </div>
    </div>
  );
};
