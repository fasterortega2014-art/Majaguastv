import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Tv,
  Building2,
  Clapperboard,
  Radio,
  Star,
  ChevronLeft,
  ChevronRight,
  Lock,
  MapPin,
  Video,
  LayoutGrid,
  Snowflake,
  MonitorPlay,
  Music,
  Trophy,
  Factory,
} from 'lucide-react';
import {
  PLAN_RANK,
  type Channel,
  type CommunityEvent,
  type CompanyVideo,
  type FootballHighlight,
  type IndustryVideo,
  type Movie,
  type PlanTier,
  type RadioStation,
  type WatchHistoryItem,
} from '../types/tv';
import { ARTWORK_ASSETS, resolveBundledAssetUrl } from '../lib/defaultChannels';
import { useResolvedMediaUrl } from '../lib/mediaStorage';
import { useHeroTheme, useSeasonalSettings } from '../lib/seasonalTheme';
import { ChannelCoverArtwork } from './ChannelCoverArtwork';
import { MoviePosterArtwork } from './MoviePosterArtwork';
import { SubtleSnowfall } from './ChristmasDecor';

interface HomeHubSectionProps {
  viewerName: string;
  viewerPlan: PlanTier;
  activeChannel: Channel | null;
  channels: Channel[];
  favoriteIds: string[];
  watchHistory: WatchHistoryItem[];
  companyVideos: CompanyVideo[];
  industryVideos: IndustryVideo[];
  events: CommunityEvent[];
  footballHighlights: FootballHighlight[];
  movies: Movie[];
  radios: RadioStation[];
  onSelectChannel: (channel: Channel) => void;
  onOpenLiveTv: () => void;
  onOpenGuide: () => void;
  onOpenCompanyVideo: (videoId?: string) => void;
  onOpenIndustryVideo: (videoId?: string) => void;
  onOpenEvent: (eventId?: string) => void;
  onOpenFootball: (highlightId?: string) => void;
  onOpenMovie: (movieId?: string) => void;
  onOpenRadio: (stationId?: string) => void;
}

interface RailHeaderProps {
  title: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColorClass: string;
  actionLabel?: string;
  onAction?: () => void;
  onScrollLeft: () => void;
  onScrollRight: () => void;
}

const RailHeader: React.FC<RailHeaderProps> = ({
  title,
  subtitle,
  icon: Icon,
  iconColorClass,
  actionLabel,
  onAction,
  onScrollLeft,
  onScrollRight,
}) => (
  <div className="flex items-end justify-between gap-4">
    <div className="min-w-0">
      <div className="flex items-center gap-2.5">
        <Icon className={`w-5 h-5 shrink-0 ${iconColorClass}`} />
        <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">{title}</h2>
      </div>
      {subtitle && <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>}
    </div>

    <div className="flex items-center gap-2 shrink-0">
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="tv-focus text-xs font-medium text-amber-200/90 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] transition-colors whitespace-nowrap cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
      <div className="hidden md:flex items-center gap-1">
        <button
          type="button"
          onClick={onScrollLeft}
          aria-label={`Desplazar ${title} a la izquierda`}
          className="tv-focus w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onScrollRight}
          aria-label={`Desplazar ${title} a la derecha`}
          className="tv-focus w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  </div>
);

const ResolvedCoverImage: React.FC<{
  src?: string;
  fallback: string;
  alt: string;
  className?: string;
}> = ({ src, fallback, alt, className = '' }) => {
  const { resolvedUrl } = useResolvedMediaUrl(src || '');
  const [failedSrc, setFailedSrc] = useState<string>('');
  const safeFallback = resolveBundledAssetUrl(fallback);
  const candidate = resolvedUrl && resolvedUrl !== failedSrc ? resolvedUrl : safeFallback;

  useEffect(() => {
    setFailedSrc('');
  }, [src]);

  return (
    <img
      src={candidate}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (candidate !== safeFallback) {
          setFailedSrc(candidate);
        }
      }}
      className={className}
    />
  );
};

export const HomeHubSection: React.FC<HomeHubSectionProps> = ({
  viewerName,
  viewerPlan,
  activeChannel,
  channels,
  favoriteIds,
  watchHistory,
  companyVideos,
  industryVideos,
  events,
  footballHighlights,
  movies,
  radios,
  onSelectChannel,
  onOpenLiveTv,
  onOpenGuide,
  onOpenCompanyVideo,
  onOpenIndustryVideo,
  onOpenEvent,
  onOpenFootball,
  onOpenMovie,
  onOpenRadio,
}) => {
  const { christmasEnabled, christmasGreeting } = useSeasonalSettings();
  const [heroTheme, selectHeroTheme] = useHeroTheme();
  const holidayRailRef = useRef<HTMLDivElement | null>(null);
  const channelsRailRef = useRef<HTMLDivElement | null>(null);
  const companyRailRef = useRef<HTMLDivElement | null>(null);
  const industryRailRef = useRef<HTMLDivElement | null>(null);
  const eventsRailRef = useRef<HTMLDivElement | null>(null);
  const footballRailRef = useRef<HTMLDivElement | null>(null);
  const moviesRailRef = useRef<HTMLDivElement | null>(null);
  const radioRailRef = useRef<HTMLDivElement | null>(null);

  const scrollRail = (ref: React.RefObject<HTMLDivElement | null>, direction: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const distance = Math.max(320, el.clientWidth * 0.72);
    el.scrollBy({ left: direction * distance, behavior: 'smooth' });
  };

  // Determine the single dominant Hero spotlight (Live Event -> Canal 16 Video -> Active TV Channel)
  const liveEvent = useMemo(
    () => events.find((e) => e.isActive && e.status === 'live') || null,
    [events]
  );
  const featuredCompanyVideo = companyVideos[0] || null;
  const heroChannel = activeChannel || channels[0] || null;

  // Build personalized channel rail: Favorites -> Watch History -> Featured Live Channels
  const personalChannels = useMemo(() => {
    const seen = new Set<string>();
    const list: Channel[] = [];

    for (const id of favoriteIds) {
      const ch = channels.find((c) => c.id === id);
      if (ch && !seen.has(ch.id)) {
        seen.add(ch.id);
        list.push(ch);
      }
    }

    for (const h of watchHistory) {
      const ch = channels.find((c) => c.id === h.channelId);
      if (ch && !seen.has(ch.id)) {
        seen.add(ch.id);
        list.push(ch);
      }
    }

    for (const ch of channels) {
      if (list.length >= 14) break;
      if (!seen.has(ch.id)) {
        seen.add(ch.id);
        list.push(ch);
      }
    }

    return list;
  }, [channels, favoriteIds, watchHistory]);

  const hasFavoritesOrHistory = favoriteIds.length > 0 || watchHistory.length > 0;

  // Prioritize Portuguesa & Llanera stations first in the Radio rail
  const featuredRadios = useMemo(() => {
    const local = radios.filter(
      (r) =>
        r.genre === 'Portuguesa FM' ||
        r.genre === 'Llanera' ||
        r.city.toLowerCase().includes('portuguesa') ||
        r.city.toLowerCase().includes('acarigua') ||
        r.city.toLowerCase().includes('guanare') ||
        r.city.toLowerCase().includes('majaguas')
    );
    const others = radios.filter((r) => !local.some((l) => l.id === r.id));
    return [...local, ...others].slice(0, 14);
  }, [radios]);

  // Special Christmas Rail: Gaitas, Parrandas, Llanera/Tropical FM + Family Movies
  const holidayItems = useMemo(() => {
    if (!christmasEnabled) return [];
    const festiveRegex = /gaita|parranda|navidad|diciembre|rumba|fiesta|salsa|candela|tropical|llanera|portuguesa/i;

    const festiveRadios = [
      ...radios.filter((r) => festiveRegex.test(`${r.name} ${r.tagline} ${r.genre} ${r.city}`)),
      ...radios.filter((r) => !festiveRegex.test(`${r.name} ${r.tagline} ${r.genre} ${r.city}`)),
    ].slice(0, 6);

    const familyMovies = [
      ...movies.filter((m) => m.genre === 'Familia' || m.genre === 'Animacion' || m.genre === 'Comedia'),
      ...movies.filter((m) => m.genre !== 'Familia' && m.genre !== 'Animacion' && m.genre !== 'Comedia'),
    ].slice(0, 6);

    const combined: Array<
      | { kind: 'radio'; id: string; station: RadioStation }
      | { kind: 'movie'; id: string; movie: Movie }
    > = [];

    const maxLen = Math.max(festiveRadios.length, familyMovies.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (festiveRadios[i]) {
        combined.push({ kind: 'radio', id: `xmas-r-${festiveRadios[i].id}`, station: festiveRadios[i] });
      }
      if (familyMovies[i]) {
        combined.push({ kind: 'movie', id: `xmas-m-${familyMovies[i].id}`, movie: familyMovies[i] });
      }
    }
    return combined.slice(0, 12);
  }, [christmasEnabled, radios, movies]);

  const heroBackdropImage =
    heroTheme === 'navidad'
      ? ARTWORK_ASSETS.heroSmartTvNavidad
      : ARTWORK_ASSETS.heroSmartTvRemote;

  const heroKicker = liveEvent
    ? `Evento en vivo · ${liveEvent.community}`
    : featuredCompanyVideo
      ? `Canal 16 · ${featuredCompanyVideo.category}${featuredCompanyVideo.sector ? ` · ${featuredCompanyVideo.sector}` : ''}`
      : heroChannel
        ? `CH ${String(heroChannel.number).padStart(3, '0')} · ${heroChannel.category} · ${heroChannel.quality}`
        : `Bienvenido, ${viewerName}`;

  const heroTitle = liveEvent
    ? liveEvent.title
    : featuredCompanyVideo
      ? featuredCompanyVideo.title
      : heroChannel
        ? heroChannel.name
        : 'MAJAGUAS.NET16 TV';

  const heroDescription = liveEvent
    ? liveEvent.description || `Transmisión comunitaria desde ${liveEvent.community} en directo para toda Portuguesa.`
    : featuredCompanyVideo
      ? featuredCompanyVideo.description ||
        'Trabajos de campo, nuevas conexiones de fibra óptica e informativos oficiales de Majaguas.net16 C.A.'
      : heroChannel
        ? `${heroChannel.currentProgram}${heroChannel.nextProgram ? ` · A continuación: ${heroChannel.nextProgram}` : ''}`
        : 'Televisión en vivo, películas VOD, radio de Portuguesa y eventos de nuestra comunidad.';

  return (
    <div className="relative space-y-10 pb-8">
      {/* Whisper-light snowfall strictly on Inicio (never on Live TV or VOD players) */}
      <SubtleSnowfall positioning="fixed" />

      {/* DOMINANT CINEMATIC HERO BANNER */}
      <section className="relative rounded-2xl overflow-hidden border border-amber-200/20 bg-[#091510] min-h-[360px] sm:min-h-[420px] lg:min-h-[460px] flex items-end shadow-[0_24px_60px_rgba(0,0,0,0.68)]">
        <img
          src={heroBackdropImage}
          alt={
            heroTheme === 'navidad'
              ? 'Sala Smart TV de Navidad con control remoto — Majaguas.net16 TV'
              : 'Control remoto Smart TV en sala moderna — Majaguas.net16 TV'
          }
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-right sm:object-center transition-opacity duration-300"
        />

        {/* Balanced left-weighted cinema scrim so the TV & hand holding remote shine cleanly on the right */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#050E0A]/94 via-[#07140F]/65 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050E0A]/92 via-[#06100C]/25 to-transparent" />

        {/* Discreet Hero Theme Selector (only shown when global Modo Navidad is enabled) */}
        {christmasEnabled && (
          <div className="absolute top-4 right-4 sm:top-5 sm:right-5 z-20 flex items-center gap-1 p-1 rounded-xl bg-[#06110D]/78 backdrop-blur-xl border border-amber-200/20">
            <button
              type="button"
              onClick={() => selectHeroTheme('navidad')}
              className={`tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                heroTheme === 'navidad'
                  ? 'bg-gradient-to-r from-amber-400 to-amber-300 text-[#091105] font-semibold shadow-sm'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5 shrink-0" />
              <span>Navidad</span>
            </button>
            <button
              type="button"
              onClick={() => selectHeroTheme('remote')}
              className={`tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                heroTheme === 'remote'
                  ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] text-[#061104] font-semibold shadow-sm'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
            >
              <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
              <span>Control TV</span>
            </button>
          </div>
        )}

        <div className="relative z-10 w-full p-6 sm:p-10 lg:p-12 pt-16 sm:pt-12 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3.5">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
              {liveEvent ? (
                <span className="inline-flex items-center gap-2 text-rose-400">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  <span>{heroKicker}</span>
                </span>
              ) : (
                <span className="text-amber-300">{heroKicker}</span>
              )}
            </div>

            <h1
              className="font-display font-extrabold tracking-tight text-white leading-[1.08]"
              style={{ fontSize: 'clamp(1.85rem, 3.6vw, 3.15rem)' }}
            >
              {heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-slate-200/90 leading-relaxed line-clamp-2 max-w-xl">
              {heroDescription}
            </p>

            {/* Single Primary CTA + Crisp Secondary Action */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              {liveEvent ? (
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={() => onOpenEvent(liveEvent.id)}
                  className="tv-focus h-11 px-6 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-bold inline-flex items-center gap-2.5 whitespace-nowrap cursor-pointer shadow-lg shadow-[#6BBF1A]/25"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Ver Evento en Vivo</span>
                </button>
              ) : featuredCompanyVideo ? (
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={() => onOpenCompanyVideo(featuredCompanyVideo.id)}
                  className="tv-focus h-11 px-6 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-bold inline-flex items-center gap-2.5 whitespace-nowrap cursor-pointer shadow-lg shadow-[#6BBF1A]/25"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Ver en Canal 16</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={onOpenLiveTv}
                  className="tv-focus h-11 px-6 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-bold inline-flex items-center gap-2.5 whitespace-nowrap cursor-pointer shadow-lg shadow-[#6BBF1A]/25"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Ver TV en Vivo</span>
                </button>
              )}

              {(liveEvent || featuredCompanyVideo) ? (
                <button
                  type="button"
                  onClick={onOpenLiveTv}
                  className="tv-focus h-11 px-5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/18 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer backdrop-blur-md"
                >
                  <Tv className="w-4 h-4 text-[#85E62E]" />
                  <span>Ir a TV en Vivo</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenGuide}
                  className="tv-focus h-11 px-5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/18 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer backdrop-blur-md"
                >
                  <LayoutGrid className="w-4 h-4 text-sky-300" />
                  <span>Guía de Canales</span>
                </button>
              )}
            </div>
          </div>

          {/* Subtle subscriber context & active channel quick-jump on desktop */}
          {heroChannel && (liveEvent || featuredCompanyVideo) && (
            <button
              type="button"
              onClick={() => onSelectChannel(heroChannel)}
              className="tv-focus hidden lg:flex items-center gap-3.5 p-3 rounded-xl bg-[#07110E]/80 backdrop-blur-xl border border-amber-200/20 hover:border-[#85E62E]/60 text-left max-w-xs shrink-0 cursor-pointer"
            >
              <div className="w-20 h-12 rounded-lg overflow-hidden shrink-0 border border-white/15">
                <ChannelCoverArtwork channel={heroChannel} variant="thumb" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-mono tabular-nums text-[#85E62E] font-semibold">
                  Continuar CH {String(heroChannel.number).padStart(3, '0')}
                </p>
                <p className="text-sm font-semibold text-white truncate">{heroChannel.name}</p>
                <p className="text-xs text-slate-300/80 truncate">{heroChannel.currentProgram}</p>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* HOLIDAY SPECIAL RAIL: GAITAS, PARRANDAS Y CINE EN FAMILIA (ONLY WHEN GLOBAL MODO NAVIDAD IS ON) */}
      {christmasEnabled && holidayItems.length > 0 && (
        <section className="space-y-3.5">
          <RailHeader
            title="Especial de Navidad · Gaitas, Parrandas y Familia"
            subtitle={christmasGreeting}
            icon={Music}
            iconColorClass="text-amber-300"
            actionLabel="Escuchar Radio FM"
            onAction={() => onOpenRadio()}
            onScrollLeft={() => scrollRail(holidayRailRef, -1)}
            onScrollRight={() => scrollRail(holidayRailRef, 1)}
          />

          <div
            ref={holidayRailRef}
            className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
          >
            {holidayItems.map((item) => {
              if (item.kind === 'radio') {
                const station = item.station;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenRadio(station.id)}
                    className="tv-focus group w-[256px] sm:w-[276px] shrink-0 rounded-xl overflow-hidden bg-[#101C16]/94 border border-amber-300/24 hover:border-amber-300/65 text-left transition-all cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                      <ResolvedCoverImage
                        src={station.coverUrl}
                        fallback={ARTWORK_ASSETS.heroSmartTvNavidad}
                        alt={station.name}
                        className="w-full h-full object-cover opacity-80 transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-[#06100C]/35 to-transparent" />
                      <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-amber-300 truncate">
                            Gaitas y Parrandas · {station.frequency || 'FM'}
                          </p>
                          <p className="font-display text-sm font-bold text-white truncate leading-snug">
                            {station.name}
                          </p>
                        </div>
                        <span className="w-8 h-8 rounded-lg bg-amber-400 text-[#091105] flex items-center justify-center shrink-0">
                          <Play className="w-4 h-4 fill-current" />
                        </span>
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center gap-1.5 text-xs text-slate-300 truncate">
                      <Radio className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="truncate">{station.city}</span>
                      <span aria-hidden="true" className="text-slate-500">·</span>
                      <span className="text-emerald-300 shrink-0">{station.genre}</span>
                    </div>
                  </button>
                );
              }

              const mov = item.movie;
              const locked = PLAN_RANK[viewerPlan] < PLAN_RANK[mov.minPlan];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMovie(mov.id)}
                  className="tv-focus group w-[256px] sm:w-[276px] shrink-0 rounded-xl overflow-hidden bg-[#101C16]/94 border border-amber-300/24 hover:border-amber-300/65 text-left transition-all cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                    <MoviePosterArtwork movie={mov} variant="backdrop" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-black/25 to-transparent" />
                    <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-rose-300 truncate">
                          Cine en Familia · {mov.genre}
                        </p>
                        <p className="font-display text-sm font-bold text-white truncate leading-snug">
                          {mov.title}
                        </p>
                      </div>
                      {locked ? (
                        <Lock className="w-4 h-4 text-amber-300 shrink-0 mb-0.5" />
                      ) : (
                        <span className="w-8 h-8 rounded-lg bg-[#6BBF1A] text-[#061104] flex items-center justify-center shrink-0">
                          <Play className="w-4 h-4 fill-current" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center gap-1.5 text-xs text-slate-300 truncate">
                    <Clapperboard className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                    <span className="font-mono tabular-nums">{mov.year}</span>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="font-mono tabular-nums">{mov.durationMin} min</span>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="text-amber-200">{mov.quality}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* RAIL 1: FAVORITES / RECENTLY WATCHED / LIVE CHANNELS */}
      <section className="space-y-3.5">
        <RailHeader
          title={hasFavoritesOrHistory ? 'Tus Favoritos y Recientes' : 'Canales Destacados En Vivo'}
          subtitle={`${channels.length} señales disponibles en tu plan ${viewerPlan}`}
          icon={hasFavoritesOrHistory ? Star : Tv}
          iconColorClass={hasFavoritesOrHistory ? 'text-yellow-300' : 'text-[#85E62E]'}
          actionLabel="Ver Guía EPG"
          onAction={onOpenGuide}
          onScrollLeft={() => scrollRail(channelsRailRef, -1)}
          onScrollRight={() => scrollRail(channelsRailRef, 1)}
        />

        <div
          ref={channelsRailRef}
          className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
        >
          {personalChannels.map((ch) => {
            const isFav = favoriteIds.includes(ch.id);
            const locked = PLAN_RANK[viewerPlan] < PLAN_RANK[ch.minPlan];
            const isCurrent = ch.id === activeChannel?.id;

            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelectChannel(ch)}
                className={`tv-focus group w-[256px] sm:w-[276px] shrink-0 rounded-xl overflow-hidden bg-[#0D1B16]/92 border text-left transition-all cursor-pointer flex flex-col ${
                  isCurrent
                    ? 'border-[#85E62E] ring-1 ring-[#85E62E]/45'
                    : 'border-amber-200/14 hover:border-amber-300/45'
                }`}
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                  <ChannelCoverArtwork channel={ch} variant="card" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono tabular-nums text-[11px] font-bold text-[#85E62E]">
                        CH {String(ch.number).padStart(3, '0')}
                      </span>
                      <p className="font-display text-sm font-bold text-white truncate leading-snug">
                        {ch.name}
                      </p>
                    </div>
                    {locked ? (
                      <Lock className="w-4 h-4 text-amber-300 shrink-0 mb-0.5" />
                    ) : isFav ? (
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0 mb-0.5" />
                    ) : null}
                  </div>
                </div>
                <div className="px-3.5 py-2.5 space-y-1">
                  <p className="text-xs font-medium text-slate-100 truncate">
                    {ch.currentProgram || 'Transmisión en Vivo'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {ch.category} · <span className="font-mono">{ch.quality}</span>
                    {isCurrent ? ' · Al aire' : ''}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* RAIL 2: CANAL 16 MAJAGUAS.NET16 CORPORATE VIDEOS */}
      {companyVideos.length > 0 && (
        <section className="space-y-3.5">
          <RailHeader
            title="Canal 16 · Majaguas.net16"
            subtitle="Conexiones de fibra, trabajos en campo e informativos de nuestra empresa"
            icon={Building2}
            iconColorClass="text-emerald-400"
            actionLabel="Abrir Canal 16"
            onAction={() => onOpenCompanyVideo()}
            onScrollLeft={() => scrollRail(companyRailRef, -1)}
            onScrollRight={() => scrollRail(companyRailRef, 1)}
          />

          <div
            ref={companyRailRef}
            className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
          >
            {companyVideos.slice(0, 12).map((vid) => (
              <button
                key={vid.id}
                type="button"
                onClick={() => onOpenCompanyVideo(vid.id)}
                className="tv-focus group w-[270px] sm:w-[295px] shrink-0 rounded-xl overflow-hidden bg-[#0D1B16]/92 border border-amber-200/14 hover:border-[#85E62E]/55 text-left transition-all cursor-pointer flex flex-col"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                  <ResolvedCoverImage
                    src={vid.coverUrl}
                    fallback={ARTWORK_ASSETS.centralAzucareroMajaguas}
                    alt={vid.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-black/25 to-transparent" />
                  <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-emerald-300 truncate">
                        {vid.category}
                        {vid.sector ? ` · ${vid.sector}` : ''}
                      </p>
                      <p className="font-display text-sm font-bold text-white truncate leading-snug">
                        {vid.title}
                      </p>
                    </div>
                    <span className="w-8 h-8 rounded-lg bg-[#6BBF1A] text-[#061104] flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4 fill-current" />
                    </span>
                  </div>
                </div>
                {vid.description && (
                  <div className="px-3.5 py-2.5">
                    <p className="text-xs text-slate-300/85 line-clamp-1">{vid.description}</p>
                  </div>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* RAIL 2B: TV INDUSTRIA MAJAGUAS */}
      {industryVideos.length > 0 && (
        <section className="space-y-3.5">
          <RailHeader
            title="TV Industria Majaguas"
            subtitle="Proceso productivo, maquinaria, calidad e informativos de nuestra industria"
            icon={Factory}
            iconColorClass="text-amber-300"
            actionLabel="Abrir TV Industria"
            onAction={() => onOpenIndustryVideo()}
            onScrollLeft={() => scrollRail(industryRailRef, -1)}
            onScrollRight={() => scrollRail(industryRailRef, 1)}
          />

          <div
            ref={industryRailRef}
            className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
          >
            {industryVideos.slice(0, 12).map((vid) => (
              <button
                key={vid.id}
                type="button"
                onClick={() => onOpenIndustryVideo(vid.id)}
                className="tv-focus group w-[270px] sm:w-[295px] shrink-0 rounded-xl overflow-hidden bg-[#0D1B16]/92 border border-amber-200/18 hover:border-amber-300/65 text-left transition-all cursor-pointer flex flex-col"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                  <ResolvedCoverImage
                    src={vid.coverUrl}
                    fallback={ARTWORK_ASSETS.centralAzucareroMajaguas}
                    alt={vid.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-black/25 to-transparent" />
                  <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-amber-300 truncate">
                        {vid.category}
                        {vid.area ? ` · ${vid.area}` : ''}
                      </p>
                      <p className="font-display text-sm font-bold text-white truncate leading-snug">
                        {vid.title}
                      </p>
                    </div>
                    <span className="w-8 h-8 rounded-lg bg-amber-400 text-[#120C02] flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4 fill-current" />
                    </span>
                  </div>
                </div>
                {vid.description && (
                  <div className="px-3.5 py-2.5">
                    <p className="text-xs text-slate-300/85 line-clamp-1">{vid.description}</p>
                  </div>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* RAIL 3: COMMUNITY LIVE EVENTS (WHEN AVAILABLE) */}
      {events.length > 0 && (
        <section className="space-y-3.5">
          <RailHeader
            title="Eventos de Nuestra Comunidad"
            subtitle="Transmisiones en vivo, deportes, toros coleados y fiestas patronales"
            icon={Video}
            iconColorClass="text-rose-400"
            actionLabel="Ver Eventos"
            onAction={() => onOpenEvent()}
            onScrollLeft={() => scrollRail(eventsRailRef, -1)}
            onScrollRight={() => scrollRail(eventsRailRef, 1)}
          />

          <div
            ref={eventsRailRef}
            className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
          >
            {events.slice(0, 10).map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onOpenEvent(ev.id)}
                className="tv-focus group w-[270px] sm:w-[295px] shrink-0 rounded-xl overflow-hidden bg-[#0D1B16]/92 border border-amber-200/14 hover:border-rose-400/50 text-left transition-all cursor-pointer flex flex-col"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                  <ResolvedCoverImage
                    src={ev.coverUrl}
                    fallback={ARTWORK_ASSETS.llanosBackdrop}
                    alt={ev.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-black/30 to-transparent" />
                  <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold truncate">
                        {ev.status === 'live' ? (
                          <span className="text-rose-400">En vivo · {ev.community}</span>
                        ) : (
                          <span className="text-amber-300">
                            {ev.category} · {ev.community}
                          </span>
                        )}
                      </p>
                      <p className="font-display text-sm font-bold text-white truncate leading-snug">
                        {ev.title}
                      </p>
                    </div>
                    <span className="w-8 h-8 rounded-lg bg-white/15 group-hover:bg-[#6BBF1A] group-hover:text-[#061104] text-white flex items-center justify-center shrink-0 transition-colors">
                      <Play className="w-4 h-4 fill-current" />
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* RAIL 3B: FÚTBOL EN VIVO Y RESÚMENES */}
      {footballHighlights.length > 0 && (
        <section className="space-y-3.5">
          <RailHeader
            title="Fútbol en Vivo y Resúmenes"
            subtitle="Partidos en directo, goles y resúmenes completos en pantalla completa"
            icon={Trophy}
            iconColorClass="text-[#85E62E]"
            actionLabel="Ver Todos"
            onAction={() => onOpenFootball()}
            onScrollLeft={() => scrollRail(footballRailRef, -1)}
            onScrollRight={() => scrollRail(footballRailRef, 1)}
          />

          <div
            ref={footballRailRef}
            className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
          >
            {[...footballHighlights]
              .sort(
                (a, b) =>
                  Number(b.matchDate.trim().toUpperCase().startsWith('EN VIVO')) -
                  Number(a.matchDate.trim().toUpperCase().startsWith('EN VIVO'))
              )
              .slice(0, 12)
              .map((item) => {
                const isLive = item.matchDate.trim().toUpperCase().startsWith('EN VIVO');
                const label =
                  item.homeTeam && item.awayTeam
                    ? `${item.homeTeam} vs ${item.awayTeam}`
                    : item.title;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenFootball(item.id)}
                    className="tv-focus group w-[270px] sm:w-[295px] shrink-0 rounded-xl overflow-hidden bg-[#0D1B16]/92 border border-amber-200/14 hover:border-[#85E62E]/55 text-left transition-all cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                      <ResolvedCoverImage
                        src={item.thumbnailUrl}
                        fallback={ARTWORK_ASSETS.sports}
                        alt={item.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-black/25 to-transparent" />
                      {isLive && (
                        <div className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-600/95 text-[10px] font-bold uppercase tracking-wider text-white shadow">
                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                          EN VIVO
                        </div>
                      )}
                      <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-amber-200 truncate">
                            {item.competition}
                            {item.score ? ` · ${item.score}` : ''}
                          </p>
                          <p className="font-display text-sm font-bold text-white truncate leading-snug">
                            {label}
                          </p>
                        </div>
                        <span className="w-8 h-8 rounded-lg bg-[#6BBF1A] text-[#061104] flex items-center justify-center shrink-0">
                          <Play className="w-4 h-4 fill-current" />
                        </span>
                      </div>
                    </div>
                    {(item.matchDate || item.notes) && (
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-300/85">
                        <span className="truncate">{item.notes || item.title}</span>
                        {item.matchDate && (
                          <span
                            className={`font-mono tabular-nums text-[11px] shrink-0 ${
                              isLive ? 'text-red-400 font-bold' : 'text-slate-400'
                            }`}
                          >
                            {item.matchDate}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
          </div>
        </section>
      )}

      {/* RAIL 4: PELÍCULAS NUEVAS VOD */}
      {movies.length > 0 && (
        <section className="space-y-3.5">
          <RailHeader
            title="Películas Nuevas"
            subtitle="Cine a la carta en HD y Full HD sin cortes"
            icon={Clapperboard}
            iconColorClass="text-violet-400"
            actionLabel="Ver Catálogo"
            onAction={() => onOpenMovie()}
            onScrollLeft={() => scrollRail(moviesRailRef, -1)}
            onScrollRight={() => scrollRail(moviesRailRef, 1)}
          />

          <div
            ref={moviesRailRef}
            className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
          >
            {movies.slice(0, 14).map((mov) => {
              const locked = PLAN_RANK[viewerPlan] < PLAN_RANK[mov.minPlan];
              return (
                <button
                  key={mov.id}
                  type="button"
                  onClick={() => onOpenMovie(mov.id)}
                  className="tv-focus group w-[170px] sm:w-[192px] shrink-0 rounded-xl overflow-hidden bg-[#0A1511]/92 border border-white/10 hover:border-[#85E62E]/55 text-left transition-all duration-200 hover:-translate-y-1 cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#070E0B]">
                    <MoviePosterArtwork movie={mov} variant="poster" />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 group-focus-visible:bg-black/40 transition-colors duration-200 flex items-center justify-center">
                      {locked ? (
                        <span className="w-10 h-10 rounded-full bg-[#08120E]/85 border border-amber-300/40 text-amber-300 flex items-center justify-center">
                          <Lock className="w-4 h-4" />
                        </span>
                      ) : (
                        <span className="w-11 h-11 rounded-full bg-[#7EE32A] text-[#051004] flex items-center justify-center opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100 shadow-[0_10px_24px_rgba(0,0,0,0.6)] transition-all duration-200">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="p-3 space-y-0.5 bg-[#0A1511]">
                    <p className="font-display text-sm font-semibold text-white truncate group-hover:text-[#9AF048] transition-colors">
                      {mov.title}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {mov.genre} · <span className="font-mono tabular-nums">{mov.year}</span> ·{' '}
                      <span className="font-mono">{mov.quality}</span>
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* RAIL 5: RADIO DE PORTUGUESA Y VENEZUELA */}
      {featuredRadios.length > 0 && (
        <section className="space-y-3.5">
          <RailHeader
            title="Radio de Portuguesa y Venezuela"
            subtitle="Música llanera, emisoras locales y circuitos nacionales en vivo"
            icon={Radio}
            iconColorClass="text-amber-300"
            actionLabel="Todas las Emisoras"
            onAction={() => onOpenRadio()}
            onScrollLeft={() => scrollRail(radioRailRef, -1)}
            onScrollRight={() => scrollRail(radioRailRef, 1)}
          />

          <div
            ref={radioRailRef}
            className="flex gap-4 overflow-x-auto tv-scroll py-2 px-1 -mx-1 scroll-smooth"
          >
            {featuredRadios.map((station) => (
              <button
                key={station.id}
                type="button"
                onClick={() => onOpenRadio(station.id)}
                className="tv-focus group w-[236px] sm:w-[252px] shrink-0 rounded-xl overflow-hidden bg-[#0D1B16]/92 border border-amber-200/14 hover:border-amber-300/50 text-left transition-all cursor-pointer flex flex-col"
              >
                <div className="relative h-28 w-full overflow-hidden bg-[#07110E]">
                  <ResolvedCoverImage
                    src={station.coverUrl}
                    fallback={ARTWORK_ASSETS.llanosBackdrop}
                    alt={station.name}
                    className="w-full h-full object-cover opacity-70 transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-[#06100C]/45 to-transparent" />
                  <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono tabular-nums text-xs font-bold text-amber-300">
                        {station.frequency}
                      </p>
                      <p className="font-display text-sm font-bold text-white truncate">
                        {station.name}
                      </p>
                    </div>
                    <span className="w-7 h-7 rounded-lg bg-amber-400/20 border border-amber-300/40 text-amber-200 group-hover:bg-[#6BBF1A] group-hover:text-[#061104] group-hover:border-[#85E62E] flex items-center justify-center shrink-0 transition-colors">
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </span>
                  </div>
                </div>
                <div className="px-3.5 py-2.5 flex items-center gap-1.5 text-[11px] text-slate-300/85 truncate">
                  <MapPin className="w-3 h-3 text-emerald-300 shrink-0" />
                  <span className="truncate">{station.city}</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-amber-200/90 shrink-0">{station.genre}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
