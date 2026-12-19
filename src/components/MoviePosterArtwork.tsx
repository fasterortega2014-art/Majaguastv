import React, { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Clock,
  Ghost,
  Rocket,
  Drama,
  Smile,
  Palette,
  BookOpen,
  Users,
  Clapperboard,
} from 'lucide-react';
import type { Movie, MovieGenre } from '../types/tv';
import { extractYouTubeVideoId } from '../lib/liveEmbeds';
import { useResolvedMediaUrl } from '../lib/mediaStorage';

interface MoviePosterArtworkProps {
  movie: Pick<Movie, 'title' | 'genre'> &
    Partial<Pick<Movie, 'id' | 'posterUrl' | 'streamUrl' | 'year' | 'quality' | 'durationMin'>>;
  variant?: 'poster' | 'backdrop' | 'mini';
  className?: string;
}

interface GenrePalette {
  surface: string;
  accentHex: string;
  secondaryHex: string;
  eyebrowClass: string;
  ruleClass: string;
  iconClass: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const GENRE_PALETTES: Record<MovieGenre, GenrePalette> = {
  Accion: {
    surface: 'from-[#2A100D] via-[#120A0A] to-[#070709]',
    accentHex: '#F97316',
    secondaryHex: '#DC2626',
    eyebrowClass: 'text-orange-300',
    ruleClass: 'bg-orange-400/70',
    iconClass: 'text-orange-300/90',
    Icon: Flame,
  },
  Suspenso: {
    surface: 'from-[#101C26] via-[#0B1117] to-[#06090D]',
    accentHex: '#EAB308',
    secondaryHex: '#38BDF8',
    eyebrowClass: 'text-amber-300',
    ruleClass: 'bg-amber-300/70',
    iconClass: 'text-amber-300/90',
    Icon: Clock,
  },
  Terror: {
    surface: 'from-[#230B11] via-[#11070A] to-[#060507]',
    accentHex: '#E11D48',
    secondaryHex: '#7F1D1D',
    eyebrowClass: 'text-rose-300',
    ruleClass: 'bg-rose-400/70',
    iconClass: 'text-rose-300/90',
    Icon: Ghost,
  },
  'Ciencia Ficcion': {
    surface: 'from-[#0E1E36] via-[#0A1121] to-[#050811]',
    accentHex: '#38BDF8',
    secondaryHex: '#6366F1',
    eyebrowClass: 'text-sky-300',
    ruleClass: 'bg-sky-300/75',
    iconClass: 'text-sky-300/90',
    Icon: Rocket,
  },
  Drama: {
    surface: 'from-[#1B162C] via-[#100D1A] to-[#07060C]',
    accentHex: '#C084FC',
    secondaryHex: '#D97706',
    eyebrowClass: 'text-violet-300',
    ruleClass: 'bg-violet-300/70',
    iconClass: 'text-violet-300/90',
    Icon: Drama,
  },
  Comedia: {
    surface: 'from-[#281E0B] via-[#151008] to-[#080706]',
    accentHex: '#FACC15',
    secondaryHex: '#FB923C',
    eyebrowClass: 'text-yellow-300',
    ruleClass: 'bg-yellow-300/75',
    iconClass: 'text-yellow-300/90',
    Icon: Smile,
  },
  Animacion: {
    surface: 'from-[#24132C] via-[#120D1F] to-[#080712]',
    accentHex: '#F472B6',
    secondaryHex: '#38BDF8',
    eyebrowClass: 'text-pink-300',
    ruleClass: 'bg-pink-300/75',
    iconClass: 'text-pink-300/90',
    Icon: Palette,
  },
  Documental: {
    surface: 'from-[#0D2422] via-[#081515] to-[#050C0C]',
    accentHex: '#2DD4BF',
    secondaryHex: '#84CC16',
    eyebrowClass: 'text-teal-300',
    ruleClass: 'bg-teal-300/75',
    iconClass: 'text-teal-300/90',
    Icon: BookOpen,
  },
  Familia: {
    surface: 'from-[#0E252F] via-[#0B1721] to-[#060C12]',
    accentHex: '#38BDF8',
    secondaryHex: '#85E62E',
    eyebrowClass: 'text-cyan-300',
    ruleClass: 'bg-cyan-300/75',
    iconClass: 'text-cyan-300/90',
    Icon: Users,
  },
};

const DEFAULT_PALETTE: GenrePalette = {
  surface: 'from-[#13241B] via-[#0A1510] to-[#060B08]',
  accentHex: '#85E62E',
  secondaryHex: '#F59E0B',
  eyebrowClass: 'text-[#85E62E]',
  ruleClass: 'bg-[#85E62E]/75',
  iconClass: 'text-[#85E62E]/90',
  Icon: Clapperboard,
};

/**
 * Detects built-in generic stock placeholders (like the old default cinema bridge photo)
 * so movies never repeat identical generic stock backgrounds across the catalog.
 */
export function isGenericPlaceholderPoster(url?: string): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.includes('channel_cinema_hd_') ||
    trimmed.includes('channel_sports_live_') ||
    trimmed.includes('channel_news_studio_') ||
    trimmed.includes('channel_nature_4k_') ||
    trimmed.includes('channel_kids_family_') ||
    trimmed.includes('tv_hero_cinema_backdrop_') ||
    trimmed.includes('llanos_sunset_backdrop_') ||
    trimmed.includes('llano_')
  );
}

/**
 * Extracts an Internet Archive cover image URL if the stream points to archive.org.
 */
function getArchiveOrgPosterUrl(streamUrl?: string): string {
  if (!streamUrl) return '';
  try {
    const parsed = new URL(streamUrl.trim());
    if (!parsed.hostname.toLowerCase().includes('archive.org')) return '';
    const match = parsed.pathname.match(/^\/(?:details|download|embed)\/([^/?#]+)/i);
    if (match?.[1]) {
      return `https://archive.org/services/img/${encodeURIComponent(match[1])}`;
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Returns the best real poster URL for a movie:
 * 1. Explicit custom poster URL (uploaded media:// or https://, excluding old generic bridge placeholders)
 * 2. Auto-derived YouTube cover thumbnail if streamUrl is a YouTube link
 * 3. Auto-derived Archive.org cover image if streamUrl is an Archive.org link
 * 4. Empty string -> triggers the bespoke theatrical MoviePosterArtwork canvas
 */
export function resolveAutoMoviePoster(
  movie: Partial<Pick<Movie, 'posterUrl' | 'streamUrl'>>
): { primaryUrl: string; fallbackUrl: string } {
  const explicit = (movie.posterUrl || '').trim();
  if (explicit && !isGenericPlaceholderPoster(explicit)) {
    return { primaryUrl: explicit, fallbackUrl: '' };
  }

  const ytId = movie.streamUrl ? extractYouTubeVideoId(movie.streamUrl) : null;
  if (ytId) {
    return {
      primaryUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      fallbackUrl: `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`,
    };
  }

  const archiveCover = getArchiveOrgPosterUrl(movie.streamUrl);
  if (archiveCover) {
    return { primaryUrl: archiveCover, fallbackUrl: '' };
  }

  return { primaryUrl: '', fallbackUrl: '' };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Renders a cinema-grade movie poster or widescreen backdrop:
 * - Displays custom uploaded (`media://`) or external (`https://`) movie posters cleanly.
 * - Automatically resolves YouTube & Archive.org cover thumbnails even for legacy entries
 *   that previously stored the old generic bridge placeholder.
 * - Renders a distinctive, studio-styled editorial cinema poster tailored to each movie's
 *   genre and title when no external cover image is available or if an image fails to load.
 */
export const MoviePosterArtwork: React.FC<MoviePosterArtworkProps> = ({
  movie,
  variant = 'poster',
  className = '',
}) => {
  const { primaryUrl, fallbackUrl } = useMemo(
    () => resolveAutoMoviePoster({ posterUrl: movie.posterUrl, streamUrl: movie.streamUrl }),
    [movie.posterUrl, movie.streamUrl]
  );

  const { resolvedUrl: resolvedPrimary } = useResolvedMediaUrl(primaryUrl);
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);

  useEffect(() => {
    setFailedPrimary(false);
    setFailedFallback(false);
  }, [primaryUrl, fallbackUrl]);

  const activeImgSrc = !failedPrimary
    ? resolvedPrimary
    : !failedFallback && fallbackUrl
      ? fallbackUrl
      : '';

  const palette = GENRE_PALETTES[movie.genre] || DEFAULT_PALETTE;
  const GenreIcon = palette.Icon;

  const seed = useMemo(
    () => hashSeed(`${movie.id || ''}_${movie.title}_${movie.genre}`),
    [movie.id, movie.title, movie.genre]
  );

  // Subtle deterministic lighting position & angle per movie so adjacent titles always feel unique
  const glowX = 20 + (seed % 60);
  const glowY = 16 + ((seed >> 4) % 36);
  const secondaryX = 85 - (seed % 50);
  const secondaryY = 72 + ((seed >> 6) % 20);
  const patternStyle = seed % 3;

  if (activeImgSrc) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-[#070E0B] ${className}`}>
        <img
          src={activeImgSrc}
          alt={movie.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (!failedPrimary) {
              setFailedPrimary(true);
            } else {
              setFailedFallback(true);
            }
          }}
          className="w-full h-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-105"
        />
      </div>
    );
  }

  // Bespoke studio-grade editorial cinema poster (zero generic stock bridge)
  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-b ${palette.surface} select-none ${className}`}
    >
      {/* Atmospheric cinema key-light + rim-light mesh */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-55 transition-opacity duration-300 group-hover:opacity-70"
        style={{
          backgroundImage: `radial-gradient(circle at ${glowX}% ${glowY}%, ${palette.accentHex}38 0%, transparent 56%), radial-gradient(circle at ${secondaryX}% ${secondaryY}%, ${palette.secondaryHex}2C 0%, transparent 54%)`,
        }}
      />

      {/* Subtle architectural cinema geometry (varied per movie seed) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 300 450"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-[0.16] pointer-events-none"
      >
        {patternStyle === 0 && (
          <>
            <circle cx="150" cy="175" r="108" fill="none" stroke="white" strokeWidth="0.8" />
            <circle cx="150" cy="175" r="74" fill="none" stroke="white" strokeWidth="0.6" strokeDasharray="4 6" />
            <line x1="28" y1="175" x2="272" y2="175" stroke="white" strokeWidth="0.5" />
          </>
        )}
        {patternStyle === 1 && (
          <>
            <polygon points="150,58 258,225 150,392 42,225" fill="none" stroke="white" strokeWidth="0.7" />
            <polygon points="150,96 226,225 150,354 74,225" fill="none" stroke="white" strokeWidth="0.5" />
          </>
        )}
        {patternStyle === 2 && (
          <>
            <line x1="0" y1="115" x2="300" y2="55" stroke="white" strokeWidth="0.7" />
            <line x1="0" y1="165" x2="300" y2="105" stroke="white" strokeWidth="0.5" />
            <circle cx="220" cy="145" r="88" fill="none" stroke="white" strokeWidth="0.7" />
          </>
        )}
      </svg>

      {/* Hairline inner cinema frame */}
      {variant !== 'mini' && (
        <div
          aria-hidden="true"
          className="absolute inset-2.5 rounded-lg border border-white/[0.08] pointer-events-none"
        />
      )}

      {/* Poster Content */}
      {variant === 'mini' ? (
        <div className="relative z-10 w-full h-full flex items-center justify-center p-1.5">
          <GenreIcon className={`w-4 h-4 ${palette.iconClass}`} />
        </div>
      ) : variant === 'backdrop' ? (
        <div className="relative z-10 w-full h-full flex flex-col justify-between p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide ${palette.eyebrowClass}`}>
              <GenreIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{movie.genre}</span>
            </span>
            {movie.quality && (
              <span className="font-mono text-[10px] font-semibold text-white/75 tracking-wider">
                {movie.quality}
              </span>
            )}
          </div>
          <div className="space-y-1.5 pb-10">
            <div className={`w-7 h-0.5 rounded-full ${palette.ruleClass}`} />
            <p className="font-display text-lg sm:text-xl font-bold text-white leading-tight line-clamp-2 text-balance drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
              {movie.title}
            </p>
          </div>
        </div>
      ) : (
        /* Vertical 2:3 Theatrical Poster Layout */
        <div className="relative z-10 w-full h-full flex flex-col justify-between p-4 sm:p-5">
          {/* Top Genre & Format Header */}
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${palette.eyebrowClass}`}>
              <GenreIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{movie.genre}</span>
            </span>
            {movie.quality && (
              <span className="font-mono text-[10px] font-semibold text-white/70 tracking-wider shrink-0">
                {movie.quality}
              </span>
            )}
          </div>

          {/* Center Emblem + Editorial Title Composition */}
          <div className="my-auto py-3 space-y-3">
            <div className={`w-8 h-0.5 rounded-full ${palette.ruleClass}`} />
            <p className="font-display text-lg sm:text-xl font-bold text-white leading-[1.15] tracking-tight line-clamp-3 text-balance drop-shadow-[0_3px_14px_rgba(0,0,0,0.8)]">
              {movie.title}
            </p>
          </div>

          {/* Bottom Cinema Billing Line */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-white/70 font-mono tabular-nums">
            <span>{movie.year || 'VOD'}</span>
            <span>{movie.durationMin ? `${movie.durationMin} min` : 'Cine HD'}</span>
          </div>
        </div>
      )}
    </div>
  );
};
