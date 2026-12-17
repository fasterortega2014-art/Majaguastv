import React from 'react';
import { Star, Lock } from 'lucide-react';
import type { Channel, PlanTier } from '../types/tv';
import { PLAN_RANK } from '../types/tv';
import { getChannelLlaneroScene } from '../lib/defaultChannels';
import { ChannelCoverArtwork } from './ChannelCoverArtwork';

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
  const isLocked = PLAN_RANK[viewerPlan] < PLAN_RANK[channel.minPlan];
  const scene = getChannelLlaneroScene(channel);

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
      {/* 16:9 Varied Llanero Broadcast Cover with Transparent Majaguas Logo */}
      <div className="relative aspect-video w-full bg-[#091410] overflow-hidden">
        <ChannelCoverArtwork channel={channel} variant="card" />

        {/* Channel Number & Favorite Action */}
        <div className="absolute top-2.5 inset-x-3 z-10 flex items-center justify-between">
          <span className="font-mono tabular-nums text-xs font-semibold text-amber-200 bg-[#07110E]/82 border border-amber-200/25 px-2 py-0.5 rounded shadow">
            CH {String(channel.number).padStart(3, '0')}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(channel);
            }}
            onKeyDown={(e) => {
              const code = e.keyCode || e.which || 0;
              if (e.key === 'Enter' || e.key === ' ' || code === 13 || code === 23 || code === 66) {
                e.stopPropagation();
              }
            }}
            aria-label={
              isFavorite ? `Quitar ${channel.name} de favoritos` : `Agregar ${channel.name} a favoritos`
            }
            className="tv-focus w-8 h-8 rounded-lg bg-[#07110E]/75 hover:bg-[#07110E]/95 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
          >
            <Star className={`w-4 h-4 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>
        </div>

        {/* Bottom scrim title */}
        <div className="absolute bottom-2.5 inset-x-3 z-10 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-white truncate drop-shadow">
              {channel.name}
            </p>
            <p className="text-xs text-slate-200/90 truncate drop-shadow">{channel.currentProgram}</p>
          </div>
          {isLocked && <Lock className="w-4 h-4 text-amber-400 shrink-0 mb-0.5" />}
        </div>
      </div>

      {/* Clean unboxed metadata strip (Zero-Pill discipline) */}
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-300/85">
        <div className="flex items-center gap-1.5 truncate">
          <span className="text-amber-200/90">{scene.label}</span>
          <span aria-hidden="true">·</span>
          <span>{channel.category}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{channel.quality}</span>
        </div>
        {isSelected && <span className="text-[#85E62E] font-medium shrink-0">Al aire</span>}
      </div>
    </div>
  );
};
