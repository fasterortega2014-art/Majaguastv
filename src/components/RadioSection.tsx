import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Radio,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RefreshCw,
  MapPin,
  Volume2,
  AlertCircle,
  LayoutGrid,
  Music,
  Newspaper,
  Heart,
  Disc3,
  Headphones,
  Snowflake,
} from 'lucide-react';
import { RADIO_GENRES, type RadioGenre, type RadioStation } from '../types/tv';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';
import { useSeasonalSettings } from '../lib/seasonalTheme';

interface RadioSectionProps {
  stations: RadioStation[];
  initialStationId?: string | null;
}

const LAST_RADIO_STORAGE_KEY = 'majaguas_tv_last_radio_v1';

const RADIO_GENRE_META: Record<
  'Todas' | RadioGenre,
  { Icon: React.ComponentType<{ className?: string }>; colorClass: string }
> = {
  Todas: { Icon: LayoutGrid, colorClass: 'text-[#85E62E]' },
  Llanera: { Icon: Music, colorClass: 'text-amber-300' },
  'Portuguesa FM': { Icon: MapPin, colorClass: 'text-emerald-300' },
  Noticias: { Icon: Newspaper, colorClass: 'text-sky-400' },
  Romantica: { Icon: Heart, colorClass: 'text-rose-400' },
  Tropical: { Icon: Disc3, colorClass: 'text-orange-400' },
  Variada: { Icon: Headphones, colorClass: 'text-violet-400' },
};

function readSavedRadioId(): string {
  try {
    return localStorage.getItem(LAST_RADIO_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

const FESTIVE_RADIO_PATTERN = /gaita|parranda|navidad|diciembre|rumba|fiesta|salsa|candela|tropical|llanera|portuguesa/i;

export const RadioSection: React.FC<RadioSectionProps> = ({ stations, initialStationId }) => {
  const { christmasEnabled } = useSeasonalSettings();
  const [selectedGenre, setSelectedGenre] = useState<'Todas' | 'Gaitas y Parrandas' | RadioGenre>('Todas');
  const [activeId, setActiveId] = useState<string>(
    () =>
      (initialStationId && stations.some((s) => s.id === initialStationId)
        ? initialStationId
        : readSavedRadioId()) ||
      stations[0]?.id ||
      ''
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState<number>(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  useEffect(() => {
    if (initialStationId && stations.some((s) => s.id === initialStationId)) {
      setActiveId(initialStationId);
    }
  }, [initialStationId, stations]);

  // Keep active station valid when station list changes
  useEffect(() => {
    if (stations.length === 0) return;
    if (!stations.some((s) => s.id === activeId)) {
      setActiveId(stations[0].id);
    }
  }, [stations, activeId]);

  const activeStation = useMemo(
    () => stations.find((s) => s.id === activeId) || stations[0] || null,
    [stations, activeId]
  );

  const availableGenres = useMemo(() => {
    const present = new Set(stations.map((s) => s.genre));
    return RADIO_GENRES.filter((g) => present.has(g));
  }, [stations]);

  useEffect(() => {
    if (!christmasEnabled && selectedGenre === 'Gaitas y Parrandas') {
      setSelectedGenre('Todas');
    }
  }, [christmasEnabled, selectedGenre]);

  const filteredStations = useMemo(() => {
    if (selectedGenre === 'Todas') return stations;
    if (selectedGenre === 'Gaitas y Parrandas') {
      const matched = stations.filter((s) =>
        FESTIVE_RADIO_PATTERN.test(`${s.name} ${s.tagline} ${s.genre} ${s.city}`)
      );
      return matched.length > 0 ? matched : stations;
    }
    return stations.filter((s) => s.genre === selectedGenre);
  }, [stations, selectedGenre]);

  const cleanupAudio = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
  }, []);

  // Connect & stream active radio station whenever user plays or switches station
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeStation) return;

    cleanupAudio();
    setStreamError(null);

    if (!isPlaying) {
      setIsBuffering(false);
      return;
    }

    setIsBuffering(true);
    const url = activeStation.streamUrl;
    const isHls = url.toLowerCase().includes('.m3u8');

    const beginPlay = () => {
      const p = audio.play();
      if (p !== undefined) {
        p.catch(() => {
          setIsBuffering(false);
          setStreamError('Presiona Reproducir para iniciar el audio de esta emisora.');
          setIsPlaying(false);
        });
      }
    };

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(audio);
      hls.on(Hls.Events.MANIFEST_PARSED, beginPlay);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          setIsBuffering(false);
          setStreamError('Señal de radio temporalmente fuera de línea. Prueba otra emisora o reintenta.');
        }
      });
    } else {
      audio.src = url;
      audio.load();
      beginPlay();
    }

    return cleanupAudio;
  }, [activeStation?.id, activeStation?.streamUrl, isPlaying, retryToken, cleanupAudio]);

  const selectAndPlay = useCallback((station: RadioStation) => {
    setActiveId(station.id);
    setStreamError(null);
    setIsPlaying(true);
    setRetryToken((n) => n + 1);
    try {
      localStorage.setItem(LAST_RADIO_STORAGE_KEY, station.id);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const stepStation = useCallback(
    (delta: 1 | -1) => {
      if (stations.length === 0) return;
      const idx = stations.findIndex((s) => s.id === activeStation?.id);
      const nextIdx = (idx + delta + stations.length) % stations.length;
      selectAndPlay(stations[nextIdx]);
    },
    [stations, activeStation?.id, selectAndPlay]
  );

  const togglePlay = () => {
    if (!activeStation) return;
    setStreamError(null);
    setIsPlaying((prev) => !prev);
  };

  if (stations.length === 0) {
    return (
      <section className="rounded-2xl bg-[#0D1B16]/88 border border-amber-200/15 p-10 text-center space-y-2">
        <Radio className="w-8 h-8 text-amber-300 mx-auto" />
        <h2 className="font-display text-xl font-bold text-white">Sin emisoras activas</h2>
        <p className="text-sm text-slate-300">
          El administrador de Majaguas.net16 C.A puede activar emisoras de Portuguesa desde el Panel ISP.
        </p>
      </section>
    );
  }

  const coverSrc = activeStation?.coverUrl || ARTWORK_ASSETS.llanosBackdrop;

  return (
    <section className="space-y-6">
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => {
          setIsBuffering(false);
          setStreamError(null);
        }}
        onWaiting={() => setIsBuffering(true)}
        onError={() => {
          if (isPlaying) {
            setIsBuffering(false);
            setStreamError('No se pudo conectar con la emisora ahora. Reintenta o elige otra estación.');
          }
        }}
      />

      {/* NOW PLAYING HERO STAGE */}
      {activeStation && (
        <div className="relative overflow-hidden rounded-2xl border border-amber-200/20 bg-[#0A1611] shadow-[0_24px_70px_rgba(0,0,0,0.72)]">
          <img
            src={coverSrc}
            alt={activeStation.name}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#06100C]/96 via-[#07140F]/84 to-[#07140F]/55" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-transparent to-[#06100C]/45" />

          <div className="relative z-10 p-6 md:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-3">
                <img
                  src={BRAND_LOGO_PATH}
                  alt="Majaguas.net16"
                  referrerPolicy="no-referrer"
                  className="h-8 w-auto object-contain"
                />
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span className="text-xs font-medium text-amber-200">
                  Radio Local de Portuguesa y Nacionales de Venezuela
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                {activeStation.frequency && (
                  <span className="font-mono tabular-nums text-2xl md:text-3xl font-bold text-[#85E62E]">
                    {activeStation.frequency}
                  </span>
                )}
                <h1 className="font-display text-2xl md:text-4xl font-bold text-white leading-tight">
                  {activeStation.name}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs md:text-sm text-slate-200">
                <span className="inline-flex items-center gap-1.5 text-amber-200">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  {activeStation.city}
                </span>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span>{activeStation.genre}</span>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#85E62E]">
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  {isBuffering
                    ? 'Conectando señal...'
                    : isPlaying
                      ? 'Sonando en vivo'
                      : 'Listo para escuchar'}
                </span>
              </div>

              {activeStation.tagline && (
                <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                  {activeStation.tagline}
                </p>
              )}

              {streamError && (
                <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2 max-w-xl">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-300" />
                  <span className="flex-1">{streamError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setStreamError(null);
                      setIsPlaying(true);
                      setRetryToken((n) => n + 1);
                    }}
                    className="tv-focus inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 text-[#120D03] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Reintentar
                  </button>
                </div>
              )}
            </div>

            {/* PLAYBACK CONTROLS & LIVE EQUALIZER */}
            <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-4 shrink-0">
              {isPlaying && !isBuffering && !streamError && (
                <div
                  aria-hidden="true"
                  className="flex items-end gap-1 h-7 px-2"
                >
                  <span className="radio-eq-bar w-1 h-full rounded-full bg-[#85E62E]" style={{ animationDelay: '0ms' }} />
                  <span className="radio-eq-bar w-1 h-full rounded-full bg-amber-300" style={{ animationDelay: '180ms' }} />
                  <span className="radio-eq-bar w-1 h-full rounded-full bg-[#85E62E]" style={{ animationDelay: '90ms' }} />
                  <span className="radio-eq-bar w-1 h-full rounded-full bg-amber-300" style={{ animationDelay: '270ms' }} />
                  <span className="radio-eq-bar w-1 h-full rounded-full bg-[#85E62E]" style={{ animationDelay: '140ms' }} />
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => stepStation(-1)}
                  aria-label="Emisora anterior"
                  className="tv-focus h-12 w-12 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
                >
                  <SkipBack className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={togglePlay}
                  className="tv-focus h-12 px-6 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] font-bold text-sm inline-flex items-center gap-2.5 cursor-pointer transition-colors whitespace-nowrap shadow-lg"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-5 h-5 fill-current" />
                      Pausar Radio
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5 fill-current" />
                      Escuchar en Vivo
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => stepStation(1)}
                  aria-label="Emisora siguiente"
                  className="tv-focus h-12 w-12 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
                >
                  <SkipForward className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GENRE FILTER SEGMENTED BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            Emisoras de Portuguesa y Nacionales de Venezuela ({filteredStations.length})
          </h2>
          <p className="text-xs text-slate-400">
            Selecciona cualquier estación con el control remoto para sintonizar al instante.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0D1B16]/90 border border-amber-200/15 overflow-x-auto max-w-full">
          {christmasEnabled && (
            <button
              type="button"
              onClick={() => setSelectedGenre('Gaitas y Parrandas')}
              className={`tv-focus inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                selectedGenre === 'Gaitas y Parrandas'
                  ? 'bg-gradient-to-r from-amber-400 to-amber-300 text-[#091105] font-semibold'
                  : 'text-amber-200 hover:text-white'
              }`}
            >
              <Snowflake
                className={`w-3.5 h-3.5 shrink-0 ${
                  selectedGenre === 'Gaitas y Parrandas' ? 'text-[#091105]' : 'text-amber-300'
                }`}
              />
              <span>Gaitas y Parrandas</span>
            </button>
          )}
          {(['Todas', ...availableGenres] as const).map((genre) => {
            const active = selectedGenre === genre;
            const { Icon, colorClass } = RADIO_GENRE_META[genre];
            return (
              <button
                key={genre}
                type="button"
                onClick={() => setSelectedGenre(genre)}
                className={`tv-focus inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#071104]' : colorClass}`} />
                <span>{genre}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STATION CARDS GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredStations.map((station) => {
          const isCurrent = activeStation?.id === station.id;
          const cardCover = station.coverUrl || ARTWORK_ASSETS.llanosHorizon;

          return (
            <button
              key={station.id}
              type="button"
              onClick={() => selectAndPlay(station)}
              className={`tv-focus group text-left relative overflow-hidden rounded-2xl border transition-all cursor-pointer ${
                isCurrent
                  ? 'border-[#85E62E] bg-[#102619] shadow-[0_14px_38px_rgba(107,191,26,0.2)]'
                  : 'border-amber-200/15 bg-[#0D1B16]/88 hover:border-amber-300/45'
              }`}
            >
              <div className="relative aspect-[16/8] w-full overflow-hidden bg-[#07110E]">
                <img
                  src={cardCover}
                  alt={station.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08130F] via-[#08130F]/35 to-black/30" />

                <img
                  src={BRAND_LOGO_PATH}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute top-2.5 right-3 h-5 w-auto object-contain opacity-85"
                />

                <div className="absolute bottom-2.5 left-3.5 right-3.5 flex items-end justify-between gap-2">
                  <span className="font-mono tabular-nums text-sm font-bold text-[#85E62E] drop-shadow">
                    {station.frequency || 'FM En Vivo'}
                  </span>
                  <span className="text-[11px] font-medium text-amber-200">
                    {isCurrent && isPlaying ? 'Sonando' : station.genre}
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-1">
                <h3 className="font-display text-base font-bold text-white truncate">
                  {station.name}
                </h3>
                <p className="text-xs text-amber-200/85 truncate">{station.city}</p>
                {station.tagline && (
                  <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed pt-0.5">
                    {station.tagline}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
