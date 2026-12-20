import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Play,
  Maximize,
  Minimize,
  Search,
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  FOOTBALL_COMPETITIONS,
  type FootballCompetition,
  type FootballHighlight,
} from '../types/tv';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';

interface FootballHighlightsSectionProps {
  highlights: FootballHighlight[];
  isAdmin: boolean;
  initialHighlightId?: string | null;
  onOpenAdminUpload?: () => void;
}

function buildYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    videoId
  )}?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`;
}

const HighlightThumbImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const finalSrc = !failed && src ? src : ARTWORK_ASSETS.sports;

  return (
    <img
      src={finalSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed) setFailed(true);
      }}
      className={className}
    />
  );
};

export const FootballHighlightsSection: React.FC<FootballHighlightsSectionProps> = ({
  highlights,
  isAdmin,
  initialHighlightId,
  onOpenAdminUpload,
}) => {
  const [selectedCompetition, setSelectedCompetition] = useState<'Todos' | FootballCompetition>(
    'Todos'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [activeId, setActiveId] = useState<string>(() =>
    initialHighlightId && highlights.some((h) => h.id === initialHighlightId)
      ? initialHighlightId
      : highlights[0]?.id || ''
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialHighlightId && highlights.some((h) => h.id === initialHighlightId)) {
      setActiveId(initialHighlightId);
    }
  }, [initialHighlightId, highlights]);

  useEffect(() => {
    if (highlights.length === 0) {
      setActiveId('');
      return;
    }
    if (!highlights.some((h) => h.id === activeId)) {
      setActiveId(highlights[0].id);
    }
  }, [highlights, activeId]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const availableCompetitions = useMemo(() => {
    const set = new Set(highlights.map((h) => h.competition));
    return FOOTBALL_COMPETITIONS.filter((c) => set.has(c));
  }, [highlights]);

  const filteredHighlights = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return highlights.filter((item) => {
      const compOk =
        selectedCompetition === 'Todos' || item.competition === selectedCompetition;
      const queryOk =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.homeTeam.toLowerCase().includes(q) ||
        item.awayTeam.toLowerCase().includes(q) ||
        item.competition.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q);
      return compOk && queryOk;
    });
  }, [highlights, selectedCompetition, searchTerm]);

  const activeHighlight = useMemo(
    () => highlights.find((h) => h.id === activeId) || highlights[0] || null,
    [highlights, activeId]
  );

  const activeIndex = useMemo(
    () => (activeHighlight ? filteredHighlights.findIndex((h) => h.id === activeHighlight.id) : -1),
    [filteredHighlights, activeHighlight]
  );

  const stepHighlight = (delta: -1 | 1) => {
    const list = filteredHighlights.length > 0 ? filteredHighlights : highlights;
    if (list.length <= 1) return;
    const currentIdx = Math.max(0, list.findIndex((h) => h.id === activeHighlight?.id));
    const nextIdx = (currentIdx + delta + list.length) % list.length;
    setActiveId(list[nextIdx].id);
    setReloadKey(0);
  };

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  if (highlights.length === 0) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-amber-200/20 bg-[#0A1712] p-8 md:p-12 text-center shadow-2xl">
        <img
          src={ARTWORK_ASSETS.sports}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#07110E]/82 to-[#07110E]/68" />
        <div className="relative z-10 max-w-xl mx-auto space-y-4">
          <img
            src={BRAND_LOGO_PATH}
            alt="Majaguas.net16 C.A"
            referrerPolicy="no-referrer"
            className="h-11 w-auto object-contain mx-auto"
          />
          <p className="text-xs font-semibold text-amber-300">
            Zona Deportiva · Resúmenes y Goles en Video
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white text-balance">
            Resúmenes de Fútbol
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            Aquí aparecerán los resúmenes, goles y mejores jugadas de Liga FUTVE, Champions League,
            LaLiga, Premier League, Copa Libertadores y los torneos locales para verlos directo en tu
            Smart TV sin salir de la aplicación.
          </p>
          {isAdmin && onOpenAdminUpload && (
            <div className="pt-2">
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={onOpenAdminUpload}
                className="tv-focus h-11 px-5 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-lg"
              >
                <Plus className="w-4 h-4" />
                Publicar primer resumen desde YouTube
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  const hasMatchup = Boolean(activeHighlight?.homeTeam && activeHighlight?.awayTeam);

  return (
    <section className="space-y-6 pb-6">
      {/* ACTIVE MATCH SUMMARY PLAYER STAGE (Compact Smart TV safe viewport) */}
      {activeHighlight && (
        <div className="rounded-2xl overflow-hidden border border-amber-200/20 bg-[#08130F] shadow-[0_24px_70px_rgba(0,0,0,0.78)]">
          {/* Embedded YouTube Player (plays inside the app without redirecting) */}
          <div
            ref={stageRef}
            className="relative w-full bg-black flex items-center justify-center"
          >
            <div className="w-full aspect-video max-h-[58vh] bg-black">
              <iframe
                key={`${activeHighlight.youtubeVideoId}-${reloadKey}`}
                src={buildYouTubeEmbedUrl(activeHighlight.youtubeVideoId)}
                title={activeHighlight.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0 bg-black"
              />
            </div>
          </div>

          {/* Match Scoreboard & Smart TV Control Bar */}
          <div className="p-4 sm:p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-t border-white/10">
            <div className="min-w-0 space-y-1.5">
              {/* Clean unboxed typographic metadata */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#85E62E]">
                  <Trophy className="w-3.5 h-3.5 shrink-0" />
                  {activeHighlight.competition}
                </span>
                {activeHighlight.matchDate && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-200">
                      <Calendar className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
                      {activeHighlight.matchDate}
                    </span>
                  </>
                )}
                {activeHighlight.featured && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-amber-300 font-medium">Partido destacado</span>
                  </>
                )}
              </div>

              {/* Matchup scoreboard if teams entered, otherwise match title */}
              {hasMatchup ? (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h1 className="font-display text-xl md:text-2xl font-bold text-white leading-tight">
                    {activeHighlight.homeTeam}
                  </h1>
                  {activeHighlight.score ? (
                    <span className="font-mono tabular-nums text-xl md:text-2xl font-extrabold text-[#85E62E] tracking-wide">
                      {activeHighlight.score}
                    </span>
                  ) : (
                    <span className="text-sm font-semibold text-slate-400">vs</span>
                  )}
                  <span className="font-display text-xl md:text-2xl font-bold text-white leading-tight">
                    {activeHighlight.awayTeam}
                  </span>
                </div>
              ) : (
                <h1 className="font-display text-xl md:text-2xl font-bold text-white leading-tight">
                  {activeHighlight.title}
                </h1>
              )}

              {hasMatchup &&
                activeHighlight.title.toLowerCase() !==
                  `${activeHighlight.homeTeam} vs ${activeHighlight.awayTeam}`.toLowerCase() && (
                  <p className="text-xs sm:text-sm text-slate-300 font-medium">
                    {activeHighlight.title}
                  </p>
                )}

              {activeHighlight.notes && (
                <p className="text-xs sm:text-sm text-slate-300/85 leading-relaxed max-w-3xl">
                  {activeHighlight.notes}
                </p>
              )}
            </div>

            <div className="shrink-0 flex flex-wrap items-center gap-2">
              {filteredHighlights.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepHighlight(-1)}
                    aria-label="Resumen anterior"
                    className="tv-focus h-10 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Anterior
                  </button>
                  <button
                    type="button"
                    onClick={() => stepHighlight(1)}
                    aria-label="Siguiente resumen"
                    className="tv-focus h-10 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    Siguiente
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                title="Recargar reproductor"
                className="tv-focus h-10 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-amber-300" />
                Recargar
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="tv-focus h-10 px-4 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {isFullscreen ? (
                  <>
                    <Minimize className="w-4 h-4" />
                    Salir
                  </>
                ) : (
                  <>
                    <Maximize className="w-4 h-4" />
                    Pantalla Completa
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HEADER, SEARCH & COMPETITION FILTERS */}
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-amber-300">
              Goles y mejores jugadas · Reproducción directa
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              Resúmenes de Fútbol{' '}
              <span className="font-mono tabular-nums text-base font-semibold text-slate-400">
                ({filteredHighlights.length})
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar equipo, partido o torneo..."
                className="tv-focus w-full h-10 pl-10 pr-9 rounded-xl bg-[#0D1B16]/90 border border-amber-200/18 text-sm text-white placeholder:text-slate-400"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpiar búsqueda de resúmenes"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {isAdmin && onOpenAdminUpload && (
              <button
                type="button"
                onClick={onOpenAdminUpload}
                className="tv-focus h-10 px-4 rounded-xl bg-[#6BBF1A]/18 hover:bg-[#6BBF1A]/28 border border-[#85E62E]/40 text-[#B7F86E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Subir Resumen
              </button>
            )}
          </div>
        </div>

        {/* Interactive Competition Filter Tabs */}
        {availableCompetitions.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto tv-scroll pb-1">
            <button
              type="button"
              onClick={() => setSelectedCompetition('Todos')}
              className={`tv-focus px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                selectedCompetition === 'Todos'
                  ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold'
                  : 'bg-[#0D1B16]/85 border-amber-200/14 text-slate-200 hover:text-white hover:border-amber-300/35'
              }`}
            >
              Todos
            </button>
            {availableCompetitions.map((comp) => {
              const active = selectedCompetition === comp;
              return (
                <button
                  key={comp}
                  type="button"
                  onClick={() => setSelectedCompetition(comp)}
                  className={`tv-focus px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold'
                      : 'bg-[#0D1B16]/85 border-amber-200/14 text-slate-200 hover:text-white hover:border-amber-300/35'
                  }`}
                >
                  {comp}
                </button>
              );
            })}
          </div>
        )}

        {/* Match Summary Grid */}
        {filteredHighlights.length === 0 ? (
          <div className="rounded-2xl bg-[#0D1B16]/85 border border-amber-200/15 p-10 text-center space-y-2">
            <Trophy className="w-8 h-8 text-amber-300/75 mx-auto" />
            <p className="font-display text-base font-semibold text-white">
              No encontramos resúmenes con ese filtro
            </p>
            <p className="text-xs text-slate-300">
              Prueba seleccionando otro torneo o borra el texto de búsqueda.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredHighlights.map((item, idx) => {
              const isSelected = activeHighlight?.id === item.id;
              const teamsLabel =
                item.homeTeam && item.awayTeam
                  ? `${item.homeTeam} vs ${item.awayTeam}`
                  : item.title;

              return (
                <button
                  key={item.id}
                  type="button"
                  data-tv-autofocus={idx === 0 && activeIndex === -1 ? 'true' : undefined}
                  onClick={() => {
                    setActiveId(item.id);
                    setReloadKey(0);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`tv-focus group text-left rounded-xl overflow-hidden border transition-all duration-150 cursor-pointer flex flex-col ${
                    isSelected
                      ? 'border-[#85E62E] bg-[#102619] ring-1 ring-[#85E62E]/45 shadow-[0_14px_38px_rgba(107,191,26,0.2)]'
                      : 'border-amber-200/14 bg-[#0D1B16]/90 hover:border-amber-300/45 hover:-translate-y-0.5'
                  }`}
                >
                  {/* 16:9 YouTube Match Thumbnail */}
                  <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                    <HighlightThumbImage
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-black/25 to-black/15" />

                    {/* Centered Play Trigger */}
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span
                        className={`w-11 h-11 rounded-full bg-[#7EE32A] text-[#051004] flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.65)] transition-all duration-200 ${
                          isSelected
                            ? 'opacity-100 scale-100'
                            : 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100'
                        }`}
                      >
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </div>

                    {/* Bottom Scrim Score / Status Row */}
                    <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                      <span className="text-[11px] font-semibold text-amber-200 truncate">
                        {item.competition}
                      </span>
                      {item.score ? (
                        <span className="font-mono tabular-nums text-xs font-extrabold text-[#85E62E] shrink-0">
                          {item.score}
                        </span>
                      ) : isSelected ? (
                        <span className="text-[11px] font-semibold text-[#85E62E] shrink-0">
                          Reproduciendo
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Clean Metadata Caption */}
                  <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <h3 className="font-display text-sm sm:text-[15px] font-bold text-white line-clamp-1 group-hover:text-[#9AF048] transition-colors">
                        {teamsLabel}
                      </h3>
                      {item.notes ? (
                        <p className="text-xs text-slate-300/85 line-clamp-2 leading-snug">
                          {item.notes}
                        </p>
                      ) : item.title !== teamsLabel ? (
                        <p className="text-xs text-slate-300/85 line-clamp-1">{item.title}</p>
                      ) : null}
                    </div>

                    <div className="pt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate font-mono tabular-nums">
                        {item.matchDate || 'Resumen HD'}
                      </span>
                      {isSelected && (
                        <span className="text-[#85E62E] font-semibold shrink-0">En pantalla</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
