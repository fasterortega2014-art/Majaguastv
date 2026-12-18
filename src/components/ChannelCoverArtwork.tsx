import React, { useMemo, useState } from 'react';
import type { Channel, ChannelCategory } from '../types/tv';
import { BRAND_LOGO_PATH, getChannelLlaneroScene } from '../lib/defaultChannels';
import { useResolvedMediaUrl } from '../lib/mediaStorage';

interface ChannelCoverArtworkProps {
  channel: Pick<Channel, 'id' | 'number' | 'name'> &
    Partial<Pick<Channel, 'category' | 'artworkUrl' | 'quality'>>;
  variant?: 'thumb' | 'card' | 'banner';
  showLocationLabel?: boolean;
  className?: string;
}

interface CategoryVisualTheme {
  glow: string;
  badgeBorder: string;
  accentText: string;
  gradientOverlay: string;
}

const CATEGORY_VISUAL_THEMES: Record<ChannelCategory, CategoryVisualTheme> = {
  Noticias: {
    glow: 'from-sky-500/35 via-blue-900/35 to-[#061018]/92',
    badgeBorder: 'border-sky-400/55',
    accentText: 'text-sky-300',
    gradientOverlay: 'bg-gradient-to-br from-sky-950/75 via-[#07131C]/62 to-[#050C12]/88',
  },
  Latinos: {
    glow: 'from-amber-500/35 via-yellow-900/30 to-[#140F06]/92',
    badgeBorder: 'border-amber-400/55',
    accentText: 'text-amber-300',
    gradientOverlay: 'bg-gradient-to-br from-amber-950/72 via-[#171207]/60 to-[#0B0905]/88',
  },
  Deportes: {
    glow: 'from-orange-500/38 via-red-900/32 to-[#170B06]/92',
    badgeBorder: 'border-orange-400/60',
    accentText: 'text-orange-300',
    gradientOverlay: 'bg-gradient-to-br from-orange-950/74 via-[#190D07]/60 to-[#0C0705]/88',
  },
  Novelas: {
    glow: 'from-rose-500/36 via-pink-950/32 to-[#16080E]/92',
    badgeBorder: 'border-rose-400/55',
    accentText: 'text-rose-300',
    gradientOverlay: 'bg-gradient-to-br from-rose-950/74 via-[#180A10]/60 to-[#0C0609]/88',
  },
  Cine: {
    glow: 'from-violet-500/36 via-indigo-950/32 to-[#0E0918]/92',
    badgeBorder: 'border-violet-400/55',
    accentText: 'text-violet-300',
    gradientOverlay: 'bg-gradient-to-br from-violet-950/74 via-[#110C1D]/62 to-[#08060F]/88',
  },
  Nacionales: {
    glow: 'from-yellow-500/32 via-emerald-950/35 to-[#07150E]/92',
    badgeBorder: 'border-yellow-300/55',
    accentText: 'text-yellow-300',
    gradientOverlay: 'bg-gradient-to-br from-emerald-950/72 via-[#13190B]/58 to-[#07110C]/88',
  },
  Entretenimiento: {
    glow: 'from-emerald-500/36 via-teal-950/32 to-[#071510]/92',
    badgeBorder: 'border-emerald-400/55',
    accentText: 'text-emerald-300',
    gradientOverlay: 'bg-gradient-to-br from-emerald-950/74 via-[#091812]/60 to-[#050E0A]/88',
  },
  Documentales: {
    glow: 'from-teal-500/36 via-cyan-950/32 to-[#061515]/92',
    badgeBorder: 'border-teal-400/55',
    accentText: 'text-teal-300',
    gradientOverlay: 'bg-gradient-to-br from-teal-950/74 via-[#081718]/60 to-[#050D0E]/88',
  },
  Infantil: {
    glow: 'from-pink-500/36 via-fuchsia-950/30 to-[#160914]/92',
    badgeBorder: 'border-pink-400/55',
    accentText: 'text-pink-300',
    gradientOverlay: 'bg-gradient-to-br from-pink-950/72 via-[#180B16]/60 to-[#0C060B]/88',
  },
  Musica: {
    glow: 'from-fuchsia-500/36 via-purple-950/32 to-[#130818]/92',
    badgeBorder: 'border-fuchsia-400/55',
    accentText: 'text-fuchsia-300',
    gradientOverlay: 'bg-gradient-to-br from-fuchsia-950/74 via-[#150A1B]/60 to-[#0B060E]/88',
  },
};

const DEFAULT_THEME: CategoryVisualTheme = {
  glow: 'from-[#6BBF1A]/35 via-emerald-950/35 to-[#07130E]/92',
  badgeBorder: 'border-[#85E62E]/55',
  accentText: 'text-[#85E62E]',
  gradientOverlay: 'bg-gradient-to-br from-[#0E2416]/76 via-[#091710]/62 to-[#050D09]/88',
};

/**
 * Curated recognizable broadcast call-signs for well-known channels so every
 * card has an authentic cable-TV identity mark instead of generic clones.
 */
const KNOWN_CALLSIGNS: Array<{ match: RegExp; code: string; sub?: string }> = [
  { match: /\bdw\b/i, code: 'DW', sub: 'ESPAÑOL' },
  { match: /france\s*24/i, code: 'F24', sub: 'FRANCE 24' },
  { match: /\bcnn\b/i, code: 'CNN', sub: 'ESPAÑOL' },
  { match: /canal\s*26/i, code: '26', sub: 'NOTICIAS' },
  { match: /24\s*horas|rtve/i, code: '24H', sub: 'RTVE' },
  { match: /estrella\s*news/i, code: 'EN', sub: 'ESTRELLA' },
  { match: /telesur/i, code: 'tS', sub: 'TELESUR' },
  { match: /canal\s*sur/i, code: 'CS', sub: 'CANAL SUR' },
  { match: /euronews/i, code: 'ENW', sub: 'EURONEWS' },
  { match: /\brt\b/i, code: 'RT', sub: 'ESPAÑOL' },
  { match: /venevision|venevisión/i, code: 'VV', sub: 'VENEVISIÓN' },
  { match: /televen/i, code: 'TLV', sub: 'TELEVEN' },
  { match: /globovision|globovisión/i, code: 'GV', sub: 'GLOBOVISIÓN' },
  { match: /\bvtv\b/i, code: 'VTV', sub: 'VENEZUELA' },
  { match: /vive\s*tv/i, code: 'VIVE', sub: 'TV' },
  { match: /tves/i, code: 'TVES', sub: 'VENEZUELA' },
  { match: /meridiano/i, code: 'MTV', sub: 'MERIDIANO' },
  { match: /tlt|la\s*tele\s*tuya/i, code: 'TLT', sub: 'DEPORTES' },
  { match: /espn/i, code: 'ESPN', sub: 'DEPORTES' },
  { match: /fox\s*sports/i, code: 'FOX', sub: 'SPORTS' },
  { match: /tyc\s*sports/i, code: 'TyC', sub: 'SPORTS' },
  { match: /directv|dsports/i, code: 'DSP', sub: 'SPORTS' },
  { match: /gol\s*tv/i, code: 'GOL', sub: 'TV' },
  { match: /red\s*bull/i, code: 'RB', sub: 'RED BULL TV' },
  { match: /beIN/i, code: 'beIN', sub: 'SPORTS' },
  { match: /telemundo/i, code: 'TMD', sub: 'TELEMUNDO' },
  { match: /univision|univisión/i, code: 'UNI', sub: 'UNIVISIÓN' },
  { match: /caracol/i, code: 'CAR', sub: 'CARACOL' },
  { match: /\brcn\b/i, code: 'RCN', sub: 'COLOMBIA' },
  { match: /azteca/i, code: 'AZT', sub: 'TV AZTECA' },
  { match: /las\s*estrellas/i, code: '★', sub: 'ESTRELLAS' },
  { match: /novel[ií]sima/i, code: 'NOV', sub: 'NOVELÍSIMA' },
  { match: /tlnovelas/i, code: 'TLN', sub: 'NOVELAS' },
  { match: /runtime/i, code: 'RT', sub: 'RUNTIME' },
  { match: /pluto/i, code: 'PLT', sub: 'PLUTO TV' },
  { match: /cine\s*cl[aá]sico/i, code: 'CC', sub: 'CLÁSICO' },
  { match: /hbo/i, code: 'HBO', sub: 'CINE' },
  { match: /tnt/i, code: 'TNT', sub: 'CINE' },
  { match: /discovery/i, code: 'DSC', sub: 'DISCOVERY' },
  { match: /nat\s*geo|national/i, code: 'NG', sub: 'NAT GEO' },
  { match: /history/i, code: 'H', sub: 'HISTORY' },
  { match: /disney/i, code: 'DSN', sub: 'DISNEY' },
  { match: /cartoon/i, code: 'CN', sub: 'CARTOON' },
  { match: /nickelodeon|\bnick\b/i, code: 'NICK', sub: 'INFANTIL' },
  { match: /mtv/i, code: 'MTV', sub: 'MÚSICA' },
  { match: /htv/i, code: 'HTV', sub: 'MÚSICA' },
  { match: /majaguas/i, code: 'M16', sub: 'MAJAGUAS' },
];

const STOP_WORDS = new Set(['de', 'del', 'la', 'el', 'en', 'tv', 'hd', 'fhd', '4k', 'es', 'espanol', 'español', 'canal']);

function deriveChannelMonogram(name: string, number: number): { code: string; sub?: string } {
  const clean = name.replace(/\([^)]*\)/g, '').trim();
  for (const entry of KNOWN_CALLSIGNS) {
    if (entry.match.test(clean)) {
      return { code: entry.code, sub: entry.sub };
    }
  }

  const words = clean
    .split(/[\s\-_/·]+/)
    .map((w) => w.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]/g, ''))
    .filter(Boolean);

  if (words.length === 0) {
    return { code: `CH${number}` };
  }

  if (words.length === 1) {
    const w = words[0];
    if (w.length <= 4) {
      return { code: w.toUpperCase() };
    }
    return { code: w.slice(0, 3).toUpperCase(), sub: w.toUpperCase().slice(0, 10) };
  }

  const meaningful = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
  const source = meaningful.length >= 2 ? meaningful : words;

  if (source[0].length <= 3 && /^\d+$/.test(source[1] || '')) {
    return { code: `${source[0].toUpperCase()}${source[1]}` };
  }

  const initials = source
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return {
    code: initials || clean.slice(0, 3).toUpperCase(),
    sub: source[0].length >= 4 ? source[0].toUpperCase().slice(0, 10) : undefined,
  };
}

function isCustomChannelLogo(artworkUrl?: string): boolean {
  if (!artworkUrl) return false;
  const trimmed = artworkUrl.trim();
  if (!trimmed) return false;
  // Built-in default genre stock images are backdrops, not individual network logos
  if (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.includes('channel_sports_live_') ||
    trimmed.includes('channel_cinema_hd_') ||
    trimmed.includes('channel_news_studio_') ||
    trimmed.includes('channel_nature_4k_') ||
    trimmed.includes('channel_kids_family_') ||
    trimmed.includes('llano_') ||
    trimmed.includes('llanos_') ||
    trimmed.includes('sector_') ||
    trimmed.includes('central_azucarero_') ||
    trimmed.includes('embalse_riego_')
  ) {
    return false;
  }
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('media://') ||
    trimmed.startsWith('/assets/')
  );
}

/**
 * Renders a distinct broadcast network emblem for each IPTV channel:
 * - Uses the channel's official/uploaded logo when available (`https://` or `media://`).
 * - Otherwise builds a crisp typographic network call-sign badge (e.g. DW, F24, CNN, VV, TLV)
 *   styled with category-coded broadcast optics over a subtle Venezuelan Llanos backdrop,
 *   making every channel instantly recognizable at 10-foot Smart TV distance.
 */
export const ChannelCoverArtwork: React.FC<ChannelCoverArtworkProps> = ({
  channel,
  variant = 'thumb',
  showLocationLabel = false,
  className = '',
}) => {
  const [bgFailed, setBgFailed] = useState(false);
  const [customLogoFailed, setCustomLogoFailed] = useState(false);
  const [brandCornerFailed, setBrandCornerFailed] = useState(false);

  const hasCustomLogo = isCustomChannelLogo(channel.artworkUrl);
  const { resolvedUrl: resolvedCustomLogo } = useResolvedMediaUrl(
    hasCustomLogo && channel.artworkUrl ? channel.artworkUrl : ''
  );

  const scene = getChannelLlaneroScene(channel);
  const theme = (channel.category && CATEGORY_VISUAL_THEMES[channel.category]) || DEFAULT_THEME;
  const monogram = useMemo(
    () => deriveChannelMonogram(channel.name, channel.number),
    [channel.name, channel.number]
  );

  const showCustomImg = hasCustomLogo && Boolean(resolvedCustomLogo) && !customLogoFailed;

  const badgeDimensions =
    variant === 'card'
      ? 'min-w-[84px] max-w-[72%] px-4 py-2.5 rounded-xl -translate-y-3'
      : variant === 'banner'
        ? 'min-w-[66px] max-w-[84%] px-3 py-1.5 rounded-lg'
        : 'min-w-[60px] max-w-[84%] px-2.5 py-1 rounded-lg';

  const codeTextSize =
    variant === 'card'
      ? monogram.code.length >= 4
        ? 'text-xl'
        : 'text-2xl'
      : variant === 'banner'
        ? monogram.code.length >= 4
          ? 'text-base'
          : 'text-lg'
        : monogram.code.length >= 4
          ? 'text-xs'
          : 'text-sm';

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br from-[#102319] via-[#09150F] to-[#15120A] ${className}`}
    >
      {/* Subtle Venezuelan Llanos atmospheric texture */}
      {!bgFailed && (
        <img
          src={scene.src}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setBgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55 transition-transform duration-300 group-hover:scale-105"
        />
      )}

      {/* Category-tinted broadcast contrast scrim */}
      <div className={`absolute inset-0 ${theme.gradientOverlay}`} />

      {/* Subtle top-left category light bloom */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 bg-gradient-to-tr ${theme.glow} opacity-65`}
      />

      {/* Centered Network Identity Mark (Official Logo OR Distinct Typographic Broadcast Emblem) */}
      <div className="absolute inset-0 flex items-center justify-center p-2 pointer-events-none">
        {showCustomImg ? (
          <div
            className={`flex items-center justify-center bg-[#06110C]/80 backdrop-blur-md border ${theme.badgeBorder} shadow-[0_8px_24px_rgba(0,0,0,0.65)] ${
              variant === 'card'
                ? 'h-16 w-28 p-2.5 rounded-xl -translate-y-3'
                : 'h-11 w-20 p-1.5 rounded-lg'
            }`}
          >
            <img
              src={resolvedCustomLogo}
              alt={`Logo de ${channel.name}`}
              referrerPolicy="no-referrer"
              onError={() => setCustomLogoFailed(true)}
              className="max-h-full max-w-full object-contain drop-shadow"
            />
          </div>
        ) : (
          <div
            className={`flex flex-col items-center justify-center bg-[#06100C]/82 backdrop-blur-md border ${theme.badgeBorder} shadow-[0_8px_24px_rgba(0,0,0,0.62)] ${badgeDimensions}`}
          >
            <span
              className={`font-display font-extrabold tracking-tight text-white leading-none ${codeTextSize}`}
            >
              {monogram.code}
            </span>
            {variant === 'card' && monogram.sub && (
              <span
                className={`mt-1 text-[9px] font-semibold tracking-wider truncate max-w-full ${theme.accentText}`}
              >
                {monogram.sub}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Discreet corner Majaguas.net16 brand bug on large cards only */}
      {variant === 'card' && !brandCornerFailed && (
        <img
          src={BRAND_LOGO_PATH}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBrandCornerFailed(true)}
          className="absolute top-2.5 right-2.5 z-10 h-4 w-auto object-contain opacity-65 pointer-events-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
        />
      )}

      {/* Optional subtle local landmark caption */}
      {showLocationLabel && variant !== 'card' && (
        <span className="absolute inset-x-1.5 bottom-0.5 z-10 text-center text-[9px] font-medium tracking-tight text-amber-100/85 truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] pointer-events-none">
          {scene.label}
        </span>
      )}
    </div>
  );
};
