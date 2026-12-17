import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Star,
  Clock,
  LogOut,
  Lock,
  Tv,
  Play,
  ShieldCheck,
  Film,
} from 'lucide-react';
import {
  CHANNEL_CATEGORIES,
  MOVIE_GENRES,
  PLAN_RANK,
  type Channel,
  type ChannelCategory,
  type Movie,
  type MovieGenre,
  type ViewerSession,
  type WatchHistoryItem,
} from '../types/tv';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';
import { VideoPlayer } from './VideoPlayer';
import { VodPlayer } from './VodPlayer';
import { ChannelCard } from './ChannelCard';
import { AdminPanel } from './AdminPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { focusFirstInteractiveElement } from '../hooks/useGlobalSpatialNavigation';

type NavSection = 'live' | 'movies' | 'epg' | 'favorites' | 'account' | 'admin';

interface SmartTVAppProps {
  session: ViewerSession;
  channels: Channel[];
  usingFirestoreChannels: boolean;
  movies: Movie[];
  usingFirestoreMovies: boolean;
  favoriteIds: string[];
  watchHistory: WatchHistoryItem[];
  onToggleFavorite: (channel: Channel) => void;
  onChannelWatched: (channel: Channel) => void;
  onLogout: () => void;
}

export const SmartTVApp: React.FC<SmartTVAppProps> = ({
  session,
  channels,
  usingFirestoreChannels,
  movies,
  usingFirestoreMovies,
  favoriteIds,
  watchHistory,
  onToggleFavorite,
  onChannelWatched,
  onLogout,
}) => {
  const [section, setSection] = useState<NavSection>('live');
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | ChannelCategory>('Todos');
  const [selectedGenre, setSelectedGenre] = useState<'Todas' | MovieGenre>('Todas');
  const [activeMovieId, setActiveMovieId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentChannelId, setCurrentChannelId] = useState<string>(channels[0]?.id || '');
  const [dialBuffer, setDialBuffer] = useState<string>('');
  const [logoError, setLogoError] = useState(false);

  const dialTimerRef = useRef<number | null>(null);

  const playableChannels = useMemo(
    () => channels.filter((c) => c.isActive || session.isAdmin),
    [channels, session.isAdmin]
  );

  const playableMovies = useMemo(
    () => movies.filter((m) => m.isActive || session.isAdmin),
    [movies, session.isAdmin]
  );

  const activeMovie = useMemo(
    () => playableMovies.find((m) => m.id === activeMovieId) || null,
    [playableMovies, activeMovieId]
  );

  const filteredMovies = useMemo(
    () =>
      playableMovies.filter(
        (m) => selectedGenre === 'Todas' || m.genre === selectedGenre
      ),
    [playableMovies, selectedGenre]
  );

  // Keep selected channel valid when channel list changes
  useEffect(() => {
    if (playableChannels.length === 0) return;
    if (!playableChannels.some((c) => c.id === currentChannelId)) {
      setCurrentChannelId(playableChannels[0].id);
    }
  }, [playableChannels, currentChannelId]);

  const mainRef = useRef<HTMLElement | null>(null);

  // When switching TV sections, ensure focus never drops onto document.body
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        focusFirstInteractiveElement(mainRef.current || undefined);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [section]);

  const activeChannel = useMemo(
    () => playableChannels.find((c) => c.id === currentChannelId) || playableChannels[0] || null,
    [playableChannels, currentChannelId]
  );

  const selectChannel = (channel: Channel, jumpToLive = false) => {
    setCurrentChannelId(channel.id);
    onChannelWatched(channel);
    if (jumpToLive) {
      setSection('live');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const stepChannel = (delta: 1 | -1) => {
    if (playableChannels.length === 0) return;
    const idx = playableChannels.findIndex((c) => c.id === activeChannel?.id);
    const nextIdx = (idx + delta + playableChannels.length) % playableChannels.length;
    selectChannel(playableChannels[nextIdx]);
  };

  // Smart TV Remote Shortcuts: 0-9 Direct Channel Dial OSD, PageUp/PageDown zapping, G = Guide
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key >= '0' && e.key <= '9' && section === 'live') {
        const nextDigits = (dialBuffer + e.key).slice(0, 4);
        setDialBuffer(nextDigits);
        if (dialTimerRef.current) window.clearTimeout(dialTimerRef.current);
        dialTimerRef.current = window.setTimeout(() => {
          const targetNum = Number(nextDigits);
          const match = playableChannels.find((c) => c.number === targetNum);
          if (match) {
            selectChannel(match);
          }
          setDialBuffer('');
        }, 1100);
      } else if (e.key === 'PageUp' || e.key === ']') {
        e.preventDefault();
        stepChannel(1);
      } else if (e.key === 'PageDown' || e.key === '[') {
        e.preventDefault();
        stepChannel(-1);
      } else if ((e.key === 'g' || e.key === 'G') && section !== 'admin') {
        e.preventDefault();
        setSection((prev) => (prev === 'epg' ? 'live' : 'epg'));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const filteredChannels = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return playableChannels.filter((c) => {
      const catOk = selectedCategory === 'Todos' || c.category === selectedCategory;
      const qOk =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.currentProgram.toLowerCase().includes(q) ||
        String(c.number).includes(q);
      return catOk && qOk;
    });
  }, [playableChannels, selectedCategory, searchTerm]);

  const favoriteChannels = useMemo(
    () => playableChannels.filter((c) => favoriteIds.includes(c.id)),
    [playableChannels, favoriteIds]
  );

  const navItems: { id: NavSection; label: string }[] = session.isAdmin
    ? [
        { id: 'live', label: 'En Vivo' },
        { id: 'movies', label: 'Películas' },
        { id: 'epg', label: 'Guía EPG' },
        { id: 'account', label: 'Mi Cuenta' },
        { id: 'admin', label: 'Panel ISP' },
      ]
    : [
        { id: 'live', label: 'En Vivo' },
        { id: 'movies', label: 'Películas' },
        { id: 'epg', label: 'Guía EPG' },
        { id: 'favorites', label: 'Favoritos' },
        { id: 'account', label: 'Mi Cuenta' },
      ];

  const currentClock = new Intl.DateTimeFormat('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  return (
    <div className="relative min-h-screen bg-[#07110E] text-[#F4F7F5] flex flex-col">
      {/* Persistent Atmospheric Venezuelan Llanos Sunset Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <img
          src={ARTWORK_ASSETS.llanosBackdrop}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#07110E]/82 via-[#0A1812]/72 to-[#14140B]/78" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E]/92 via-transparent to-[#07110E]/65" />
      </div>

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#08130F]/84 backdrop-blur-xl border-b border-amber-200/15">
        <div className="h-0.5 w-full bg-gradient-to-r from-[#6BBF1A] via-[#F59E0B] to-[#6BBF1A] opacity-85" />
        <div className="max-w-[1440px] mx-auto px-5 md:px-10 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Seamless Transparent Brand Logo */}
          <button
            type="button"
            onClick={() => setSection('live')}
            className="tv-focus inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer rounded-lg py-1"
          >
            {!logoError ? (
              <img
                src={BRAND_LOGO_PATH}
                alt="Majaguas.net16 C.A"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-10 md:h-11 w-auto object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
              />
            ) : (
              <span className="font-display text-lg font-bold tracking-tight text-white">
                Majaguas<span className="text-[#85E62E]">.net16</span>
              </span>
            )}
          </button>

          {/* Zone 2: 4-5 Clean Single-Line Typography Nav Links */}
          <nav
            aria-label="Navegación principal Smart TV"
            className="flex items-center gap-5 md:gap-7 overflow-x-auto tv-scroll"
          >
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`tv-focus relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-white' : 'text-slate-300/80 hover:text-amber-200'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-gradient-to-r from-[#85E62E] to-amber-300" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Install App (when available) + Primary Action */}
          <div className="shrink-0 flex items-center gap-2.5">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onLogout}
              className="tv-focus h-9 px-3.5 rounded-lg bg-white/8 hover:bg-amber-400/15 border border-amber-200/18 text-xs font-medium text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Numeric Smart TV Remote Channel Dial OSD */}
      {dialBuffer && (
        <div className="fixed top-20 right-8 z-50 rounded-xl bg-[#0B1713]/95 backdrop-blur-lg border border-[#85E62E] px-6 py-3 shadow-2xl">
          <p className="text-[11px] text-amber-200/80">Sintonizando canal</p>
          <p className="font-mono tabular-nums text-3xl font-bold text-[#85E62E] tracking-wider">
            CH {dialBuffer}
          </p>
        </div>
      )}

      {/* Main Content Viewport */}
      <main ref={mainRef} className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-5 md:px-10 py-6 md:py-8">
        {/* VIEW 1: LIVE TV (HERO PLAYER + QUICK ZAP SIDEBAR + CHANNEL CATALOG) */}
        {section === 'live' && (
          <div className="space-y-9">
            {/* Hero Broadcast Stage: Dominant 16:9 Player + Quick Zap Sidebar */}
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
              <div className="xl:col-span-9">
                <VideoPlayer
                  channel={activeChannel}
                  viewerPlan={session.plan}
                  isFavorite={activeChannel ? favoriteIds.includes(activeChannel.id) : false}
                  onToggleFavorite={onToggleFavorite}
                  onPrevChannel={() => stepChannel(-1)}
                  onNextChannel={() => stepChannel(1)}
                  onOpenGuide={() => setSection('epg')}
                />
              </div>

              {/* Right Quick-Zap TV Channel Rail */}
              <aside className="xl:col-span-3 rounded-2xl bg-[#0D1B16]/82 backdrop-blur-md border border-amber-200/15 flex flex-col overflow-hidden max-h-[540px] xl:max-h-none shadow-xl shadow-black/30">
                <div className="px-4 py-3.5 border-b border-amber-200/12 flex items-center justify-between bg-[#0A1612]/60">
                  <span className="font-display text-sm font-semibold text-white">
                    Cambio Rápido
                  </span>
                  <span className="font-mono tabular-nums text-xs text-amber-200/80">
                    {playableChannels.length} canales · {currentClock}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto tv-scroll p-1.5 space-y-1">
                  {playableChannels.map((ch, idx) => {
                    const isSelected = ch.id === activeChannel?.id;
                    const locked = PLAN_RANK[session.plan] < PLAN_RANK[ch.minPlan];
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        data-tv-autofocus={idx === 0 ? 'true' : undefined}
                        onClick={() => selectChannel(ch)}
                        className={`tv-focus tv-rail-item w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-gradient-to-r from-[#6BBF1A]/22 to-amber-400/10 text-white'
                            : 'hover:bg-white/[0.05] text-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <span
                            className={`font-mono tabular-nums text-xs font-semibold w-8 shrink-0 ${
                              isSelected ? 'text-[#85E62E]' : 'text-amber-200/75'
                            }`}
                          >
                            {String(ch.number).padStart(3, '0')}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{ch.name}</p>
                            <p className="text-xs text-slate-300/75 truncate">{ch.currentProgram}</p>
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5">
                          {locked ? (
                            <Lock className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <span className="font-mono text-[11px] text-slate-300/75">{ch.quality}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>
            </section>

            {/* Category Filter Toolbar + Search */}
            <section className="space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-1.5 overflow-x-auto tv-scroll pb-1">
                  {(['Todos', ...CHANNEL_CATEGORIES] as const).map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`tv-focus px-3.5 py-2 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] text-[#061104] font-semibold shadow-md shadow-[#6BBF1A]/25'
                            : 'bg-[#0D1B16]/82 backdrop-blur-sm text-slate-200 border border-amber-200/14 hover:text-white hover:border-amber-300/35'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full lg:w-72 shrink-0">
                  <Search className="w-4 h-4 text-amber-200/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar canal o programa..."
                    className="tv-focus w-full h-10 pl-10 pr-4 rounded-lg bg-[#0D1B16]/85 backdrop-blur-sm border border-amber-200/16 text-sm text-white placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Channel Grid */}
              {filteredChannels.length === 0 ? (
                <div className="rounded-xl bg-[#0D1B16]/82 backdrop-blur-md border border-amber-200/15 p-10 text-center space-y-2">
                  <Tv className="w-8 h-8 text-amber-300/70 mx-auto" />
                  <p className="font-display text-base font-semibold text-white">
                    Sin resultados en esta categoría
                  </p>
                  <p className="text-sm text-slate-300">
                    Prueba otro filtro o limpia el término de búsqueda.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {filteredChannels.map((ch) => (
                    <ChannelCard
                      key={ch.id}
                      channel={ch}
                      isSelected={ch.id === activeChannel?.id}
                      isFavorite={favoriteIds.includes(ch.id)}
                      viewerPlan={session.plan}
                      onSelect={(channel) => {
                        selectChannel(channel);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* VIEW 1B: VOD MOVIES CATALOG & PLAYER */}
        {section === 'movies' && (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-amber-300">Cine a la carta · Streaming VOD</p>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                  Películas en Streaming
                </h1>
              </div>
              <p className="text-xs text-slate-300/85">
                {playableMovies.length} títulos disponibles · Plan {session.plan}
              </p>
            </div>

            {activeMovie && (
              <section className="space-y-4">
                <VodPlayer
                  movie={activeMovie}
                  viewerPlan={session.plan}
                  onClose={() => setActiveMovieId(null)}
                />
                <div className="rounded-xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/15 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex items-center gap-2 text-xs text-slate-300">
                      <span className="text-amber-300 font-medium">{activeMovie.genre}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{activeMovie.year}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{activeMovie.durationMin} min</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{activeMovie.quality}</span>
                    </div>
                    <h2 className="font-display text-xl font-semibold text-white">
                      {activeMovie.title}
                    </h2>
                    <p className="text-sm text-slate-200/90 leading-relaxed">{activeMovie.synopsis}</p>
                  </div>
                </div>
              </section>
            )}

            {/* Genre Filter Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto tv-scroll pb-1">
              {(['Todas', ...MOVIE_GENRES] as const).map((genre) => {
                const active = selectedGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSelectedGenre(genre)}
                    className={`tv-focus px-3.5 py-2 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] text-[#061104] font-semibold'
                        : 'bg-[#0D1B16]/82 backdrop-blur-sm text-slate-200 border border-amber-200/14 hover:text-white hover:border-amber-300/35'
                    }`}
                  >
                    {genre}
                  </button>
                );
              })}
            </div>

            {/* Movies Grid */}
            {filteredMovies.length === 0 ? (
              <div className="rounded-xl bg-[#0D1B16]/82 backdrop-blur-md border border-amber-200/15 p-10 text-center space-y-2">
                <Film className="w-8 h-8 text-amber-300/70 mx-auto" />
                <p className="font-display text-base font-semibold text-white">
                  No hay películas en este género todavía
                </p>
                <p className="text-sm text-slate-300">
                  Prueba otro género o enlaza nuevas películas desde el Panel ISP.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {filteredMovies.map((mov) => {
                  const locked = PLAN_RANK[session.plan] < PLAN_RANK[mov.minPlan];
                  const isCurrent = mov.id === activeMovie?.id;
                  return (
                    <button
                      key={mov.id}
                      type="button"
                      onClick={() => {
                        setActiveMovieId(mov.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`tv-focus group rounded-xl overflow-hidden bg-[#0E1C17]/88 backdrop-blur-sm border text-left transition-all duration-150 cursor-pointer flex flex-col ${
                        isCurrent
                          ? 'border-[#85E62E] ring-1 ring-[#85E62E]/50'
                          : 'border-amber-200/12 hover:border-amber-300/40 hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="relative aspect-video w-full bg-[#091410] overflow-hidden">
                        {mov.posterUrl ? (
                          <img
                            src={mov.posterUrl}
                            alt={mov.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-[#13261F] to-[#08120E]">
                            <Film className="w-7 h-7 text-amber-300/80 mb-2" />
                            <span className="font-display text-sm font-semibold text-white text-center">
                              {mov.title}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-black/30 to-transparent" />
                        <div className="absolute bottom-3 inset-x-3 flex items-end justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-base font-semibold text-white truncate">
                              {mov.title}
                            </p>
                            <p className="text-xs text-slate-200/85 mt-0.5">
                              {mov.genre} · <span className="font-mono tabular-nums">{mov.year}</span> ·{' '}
                              <span className="font-mono tabular-nums">{mov.durationMin} min</span>
                            </p>
                          </div>
                          {locked ? (
                            <Lock className="w-4 h-4 text-amber-400 shrink-0 mb-0.5" />
                          ) : (
                            <span className="w-8 h-8 rounded-lg bg-[#6BBF1A] text-[#061104] flex items-center justify-center shrink-0">
                              <Play className="w-4 h-4 fill-current" />
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                        <p className="text-xs text-slate-300/85 line-clamp-2 leading-relaxed">
                          {mov.synopsis}
                        </p>
                        <div className="flex items-center justify-between text-xs text-slate-300/75 pt-1">
                          <span className="font-mono">{mov.quality} · Plan {mov.minPlan}</span>
                          {isCurrent && <span className="text-[#85E62E] font-medium">Reproduciendo</span>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* VIEW 2: ELECTRONIC PROGRAM GUIDE (EPG) */}
        {section === 'epg' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-amber-300">Programación en tiempo real</p>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                  Guía de Canales EPG
                </h1>
              </div>
              <p className="text-xs text-amber-200/80 font-mono tabular-nums">
                Hora local: {currentClock} · Plan activo: {session.plan}
              </p>
            </div>

            <div className="rounded-xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/15 overflow-x-auto shadow-xl shadow-black/30">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-amber-200/12 text-xs text-amber-200/75 bg-[#091511]/60">
                    <th className="py-3.5 px-4 font-medium">Canal</th>
                    <th className="py-3.5 px-4 font-medium">Categoría</th>
                    <th className="py-3.5 px-4 font-medium">Horario</th>
                    <th className="py-3.5 px-4 font-medium">Al Aire Ahora</th>
                    <th className="py-3.5 px-4 font-medium">A Continuación</th>
                    <th className="py-3.5 px-4 font-medium text-right">Sintonizar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-200/8 text-sm">
                  {playableChannels.map((ch) => {
                    const locked = PLAN_RANK[session.plan] < PLAN_RANK[ch.minPlan];
                    const isCurrent = ch.id === activeChannel?.id;
                    return (
                      <tr
                        key={ch.id}
                        className={`transition-colors ${
                          isCurrent ? 'bg-[#6BBF1A]/15' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="font-mono tabular-nums text-xs font-semibold text-[#85E62E] mr-2.5">
                            {String(ch.number).padStart(3, '0')}
                          </span>
                          <span className="font-medium text-white">{ch.name}</span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-amber-200/85 whitespace-nowrap">
                          {ch.category} · {ch.quality}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                          {ch.programSchedule}
                        </td>
                        <td className="py-3.5 px-4 text-white font-medium">{ch.currentProgram}</td>
                        <td className="py-3.5 px-4 text-slate-300/75">{ch.nextProgram || '—'}</td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => selectChannel(ch, true)}
                            className="tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-[#6BBF1A] hover:text-[#061104] border border-amber-200/15 hover:border-transparent text-xs font-medium text-white transition-colors cursor-pointer"
                          >
                            {locked ? (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                Plan {ch.minPlan}
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                Ver ahora
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* VIEW 3: FAVORITES & RECENTLY WATCHED */}
        {section === 'favorites' && (
          <div className="space-y-10">
            <section className="space-y-5">
              <div>
                <p className="text-xs font-semibold text-amber-300">Tu selección personal</p>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                  Canales Favoritos
                </h1>
              </div>

              {favoriteChannels.length === 0 ? (
                <div className="rounded-xl bg-[#0D1B16]/82 backdrop-blur-md border border-amber-200/15 p-10 text-center space-y-3">
                  <Star className="w-9 h-9 text-amber-300/70 mx-auto" />
                  <h2 className="font-display text-lg font-semibold text-white">
                    Aún no has guardado favoritos
                  </h2>
                  <p className="text-sm text-slate-300 max-w-md mx-auto">
                    Marca la estrella en cualquier canal para acceder a tus señales preferidas en un clic
                    desde tu Smart TV.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('live')}
                    className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-semibold cursor-pointer"
                  >
                    Explorar Canales en Vivo
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {favoriteChannels.map((ch) => (
                    <ChannelCard
                      key={ch.id}
                      channel={ch}
                      isSelected={ch.id === activeChannel?.id}
                      isFavorite={true}
                      viewerPlan={session.plan}
                      onSelect={(channel) => selectChannel(channel, true)}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ))}
                </div>
              )}
            </section>

            {watchHistory.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-white">
                  <Clock className="w-4 h-4 text-amber-300" />
                  <h2 className="font-display text-lg font-semibold">Vistos Recientemente</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {watchHistory.slice(0, 8).map((item) => {
                    const ch = playableChannels.find((c) => c.id === item.channelId);
                    if (!ch) return null;
                    return (
                      <button
                        key={item.channelId}
                        type="button"
                        onClick={() => selectChannel(ch, true)}
                        className="tv-focus rounded-xl bg-[#0D1B16]/82 backdrop-blur-sm border border-amber-200/14 hover:border-amber-300/40 p-4 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-mono tabular-nums text-xs text-[#85E62E]">
                            CH {String(ch.number).padStart(3, '0')}
                          </p>
                          <p className="text-sm font-medium text-white truncate mt-0.5">{ch.name}</p>
                        </div>
                        <Play className="w-4 h-4 text-amber-300/80 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* VIEW 4: SUBSCRIBER ACCOUNT */}
        {section === 'account' && (
          <section className="max-w-3xl space-y-6">
            <div>
              <p className="text-xs font-semibold text-amber-300">Suscripción Majaguas.net16 C.A</p>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                Mi Cuenta Smart TV
              </h1>
            </div>

            <div className="rounded-2xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/18 divide-y divide-amber-200/10 shadow-xl shadow-black/30">
              <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="font-display text-xl font-semibold text-white">{session.displayName}</p>
                  <p className="text-sm text-slate-300 mt-0.5">
                    {session.username} · {session.email}
                  </p>
                </div>
                {session.isAdmin && (
                  <button
                    type="button"
                    onClick={() => setSection('admin')}
                    className="tv-focus h-10 px-4 rounded-lg bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Abrir Panel ISP
                  </button>
                )}
              </div>

              <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-6">
                <div>
                  <p className="text-xs text-slate-300/75">Contrato</p>
                  <p className="font-mono tabular-nums text-sm font-semibold text-white mt-1">
                    {session.contractCode}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-300/75">Plan de Televisión</p>
                  <p className="text-sm font-semibold text-[#85E62E] mt-1">{session.plan}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-300/75">Pantallas permitidas</p>
                  <p className="font-mono tabular-nums text-sm font-semibold text-amber-200 mt-1">
                    {session.maxScreens} dispositivos
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-300/75">Vigencia</p>
                  <p className="font-mono tabular-nums text-sm font-semibold text-white mt-1">
                    {session.expiresAt}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-3">
                <h2 className="font-display text-sm font-semibold text-amber-200">
                  Atajos de Control Remoto y Teclado
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-200">
                  <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                    <span>Cambiar canal arriba / abajo</span>
                    <span className="font-mono text-amber-200">PageUp / PageDown</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                    <span>Sintonizar canal por número</span>
                    <span className="font-mono text-amber-200">Teclas 0 – 9</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                    <span>Pantalla completa</span>
                    <span className="font-mono text-amber-200">Tecla F</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                    <span>Silenciar / Activar sonido</span>
                    <span className="font-mono text-amber-200">Tecla M</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                    <span>Abrir / Cerrar Guía EPG</span>
                    <span className="font-mono text-amber-200">Tecla G</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                    <span>Pausar / Reanudar video</span>
                    <span className="font-mono text-amber-200">Barra espaciadora</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* VIEW 5: ISP ADMIN CONSOLE */}
        {section === 'admin' && session.isAdmin && (
          <AdminPanel
            channels={channels}
            usingFirestoreChannels={usingFirestoreChannels}
            movies={movies}
            usingFirestoreMovies={usingFirestoreMovies}
          />
        )}
      </main>
    </div>
  );
};
