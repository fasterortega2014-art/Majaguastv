import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Calendar,
  Maximize,
  Minimize,
  Radio,
  Sparkles,
  Play,
} from 'lucide-react';
import { EVENT_CATEGORIES, type CommunityEvent, type EventCategory } from '../types/tv';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';
import { resolveLiveStream } from '../lib/liveEmbeds';
import { SocialLiveStage } from './SocialLiveStage';

interface CommunityEventsSectionProps {
  events: CommunityEvent[];
  initialEventId?: string | null;
}

const STATUS_META = {
  live: { label: 'EN VIVO AHORA', color: 'text-red-400' },
  upcoming: { label: 'Próximamente', color: 'text-amber-300' },
  replay: { label: 'Repetición', color: 'text-[#85E62E]' },
} as const;

export const CommunityEventsSection: React.FC<CommunityEventsSectionProps> = ({
  events,
  initialEventId,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | EventCategory>('Todos');
  const [activeEventId, setActiveEventId] = useState<string>(
    () => (initialEventId && events.some((e) => e.id === initialEventId) ? initialEventId : events[0]?.id || '')
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialEventId && events.some((e) => e.id === initialEventId)) {
      setActiveEventId(initialEventId);
    }
  }, [initialEventId, events]);

  useEffect(() => {
    if (events.length === 0) {
      setActiveEventId('');
      return;
    }
    if (!events.some((e) => e.id === activeEventId)) {
      setActiveEventId(events[0].id);
    }
  }, [events, activeEventId]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const activeEvent = useMemo(
    () => events.find((e) => e.id === activeEventId) || events[0] || null,
    [events, activeEventId]
  );

  const filteredEvents = useMemo(
    () =>
      events.filter(
        (e) => selectedCategory === 'Todos' || e.category === selectedCategory
      ),
    [events, selectedCategory]
  );

  const availableCategories = useMemo(() => {
    const set = new Set(events.map((e) => e.category));
    return EVENT_CATEGORIES.filter((c) => set.has(c));
  }, [events]);

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  if (events.length === 0) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-amber-200/20 bg-[#0A1712] p-8 md:p-12 text-center shadow-2xl">
        <img
          src={ARTWORK_ASSETS.centralAzucareroMajaguas}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#07110E]/82 to-[#07110E]/65" />
        <div className="relative z-10 max-w-xl mx-auto space-y-4">
          <img
            src={BRAND_LOGO_PATH}
            alt="Majaguas.net16 C.A"
            referrerPolicy="no-referrer"
            className="h-12 w-auto object-contain mx-auto"
          />
          <p className="text-xs font-semibold text-amber-300">
            Canal Comunitario · Las Majaguas y Portuguesa
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white">
            Eventos en Vivo de Nuestras Comunidades
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            Aquí transmitimos en tiempo real juegos deportivos, toros coleados, fiestas patronales,
            actos culturales y eventos de Las Majaguas, La Esperanza, Tocuyano, Santa Fe, Apiza,
            Masato, Algarrobito y Quebrada Honda. En cuanto comience una transmisión aparecerá
            automáticamente en esta pantalla.
          </p>
        </div>
      </section>
    );
  }

  const activeResolved = activeEvent ? resolveLiveStream(activeEvent.streamUrl) : null;
  const activeStatus = activeEvent ? STATUS_META[activeEvent.status] || STATUS_META.live : null;

  return (
    <section className="space-y-6">
      {/* ACTIVE COMMUNITY EVENT STAGE (Centered & viewport-fitted for Smart TV) */}
      {activeEvent && activeResolved && activeStatus && (
        <div className="max-w-5xl mx-auto rounded-2xl overflow-hidden border border-amber-200/20 bg-[#08130F] shadow-[0_24px_70px_rgba(0,0,0,0.78)]">
          {/* Player Viewport */}
          <div
            ref={stageRef}
            className={`relative w-full bg-black flex items-center justify-center ${
              isFullscreen ? 'h-screen h-[100dvh]' : 'aspect-video max-h-[64vh]'
            }`}
          >
            <SocialLiveStage
              streamUrl={activeEvent.streamUrl}
              title={activeEvent.title}
              subtitle={`${activeEvent.community} · ${activeEvent.category}`}
              coverUrl={activeEvent.coverUrl || ARTWORK_ASSETS.centralAzucareroMajaguas}
              className="w-full h-full"
            />
          </div>

          {/* Event Info & Fullscreen Bar */}
          <div className="p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border-t border-white/10">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className={`font-semibold inline-flex items-center gap-1 ${activeStatus.color}`}>
                  <Radio className="w-3.5 h-3.5" />
                  {activeStatus.label}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-amber-200 font-medium">
                  <MapPin className="w-3.5 h-3.5" />
                  {activeEvent.community}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-300">{activeEvent.category}</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-400">{activeResolved.platformLabel}</span>
                {activeEvent.eventDate && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-300">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {activeEvent.eventDate}
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-display text-xl md:text-2xl font-bold text-white leading-tight">
                {activeEvent.title}
              </h1>

              {activeEvent.description && (
                <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                  {activeEvent.description}
                </p>
              )}
            </div>

            <div className="shrink-0 flex items-center gap-2.5">
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={toggleFullscreen}
                className="tv-focus h-11 px-4 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {isFullscreen ? (
                  <>
                    <Minimize className="w-4 h-4" />
                    Salir de Pantalla Completa
                  </>
                ) : (
                  <>
                    <Maximize className="w-4 h-4" />
                    Ver en Pantalla Completa
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FILTER BAR & COMMUNITY EVENTS GRID */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300" />
              Transmisiones de Nuestros Pueblos ({filteredEvents.length})
            </h2>
            <p className="text-xs text-slate-400">
              Juegos, fiestas patronales, toros coleados y actividades locales en vivo.
            </p>
          </div>

          {availableCategories.length > 1 && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0D1B16]/90 border border-amber-200/15 overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setSelectedCategory('Todos')}
                className={`tv-focus px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  selectedCategory === 'Todos'
                    ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Todos
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`tv-focus px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEvents.map((evt) => {
            const isSelected = activeEvent?.id === evt.id;
            const st = STATUS_META[evt.status] || STATUS_META.live;
            const res = resolveLiveStream(evt.streamUrl);
            const cover = evt.coverUrl || ARTWORK_ASSETS.centralAzucareroMajaguas;

            return (
              <button
                key={evt.id}
                type="button"
                onClick={() => {
                  setActiveEventId(evt.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`tv-focus group text-left rounded-2xl overflow-hidden border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#85E62E] bg-[#102619] shadow-[0_14px_38px_rgba(107,191,26,0.2)]'
                    : 'border-amber-200/15 bg-[#0D1B16]/88 hover:border-amber-300/45'
                }`}
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#07110E]">
                  <img
                    src={cover}
                    alt={evt.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#08130F] via-black/30 to-black/25" />

                  <img
                    src={BRAND_LOGO_PATH}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="absolute top-2.5 right-3 h-5 w-auto object-contain opacity-90"
                  />

                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="w-12 h-12 rounded-full bg-[#6BBF1A] text-[#071104] flex items-center justify-center shadow-xl">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>

                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[11px]">
                    <span className={`font-bold ${st.color}`}>{st.label}</span>
                    <span className="text-slate-200 font-medium">{res.platformLabel}</span>
                  </div>
                </div>

                <div className="p-4 space-y-1">
                  <div className="flex items-center gap-2 text-[11px] text-amber-200/90">
                    <span className="truncate">{evt.community}</span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-slate-300 shrink-0">{evt.category}</span>
                  </div>
                  <h3 className="font-display text-base font-bold text-white line-clamp-1">
                    {evt.title}
                  </h3>
                  {evt.description && (
                    <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                      {evt.description}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
