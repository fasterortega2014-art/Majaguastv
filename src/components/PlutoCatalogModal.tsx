import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  Film,
  Tv,
  Plus,
  Check,
  RefreshCw,
  AlertCircle,
  Link2,
} from 'lucide-react';
import type { Channel, ChannelCategory, Movie, MovieGenre, PlanTier } from '../types/tv';
import { PLAN_TIERS } from '../types/tv';
import { auth } from '../lib/firebase';
import { createChannel, createMovie } from '../lib/tvService';

interface PlutoCatalogMovieItem {
  id: string;
  title: string;
  genre: MovieGenre;
  year: number;
  durationMin: number;
  synopsis: string;
  posterUrl: string;
  plutoUrl: string;
}

interface PlutoCatalogChannelItem {
  id: string;
  number: number;
  name: string;
  category: ChannelCategory;
  summary: string;
  logoUrl: string;
  plutoUrl: string;
}

interface PlutoCatalogModalProps {
  open: boolean;
  initialMode: 'vod' | 'live';
  existingMovies: Movie[];
  existingChannels: Channel[];
  onClose: () => void;
  onSuccessBanner: (text: string) => void;
}

export const PlutoCatalogModal: React.FC<PlutoCatalogModalProps> = ({
  open,
  initialMode,
  existingMovies,
  existingChannels,
  onClose,
  onSuccessBanner,
}) => {
  const [mode, setMode] = useState<'vod' | 'live'>(initialMode);
  const [searchInput, setSearchInput] = useState('');
  const [minPlan, setMinPlan] = useState<PlanTier>('Basico');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [movies, setMovies] = useState<PlutoCatalogMovieItem[]>([]);
  const [channels, setChannels] = useState<PlutoCatalogChannelItem[]>([]);
  const [addingIds, setAddingIds] = useState<Set<string>>(new Set());
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  // Direct link paste importer inside the modal
  const [directUrl, setDirectUrl] = useState('');
  const [importingDirect, setImportingDirect] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
    }
  }, [open, initialMode]);

  const existingMovieUrls = useMemo(
    () => new Set(existingMovies.map((m) => m.streamUrl.trim().toLowerCase())),
    [existingMovies]
  );

  const existingChannelUrls = useMemo(
    () => new Set(existingChannels.map((c) => c.streamUrl.trim().toLowerCase())),
    [existingChannels]
  );

  const nextChannelNumber = useMemo(() => {
    if (existingChannels.length === 0) return 201;
    const maxNum = existingChannels.reduce((acc, c) => Math.max(acc, c.number || 0), 200);
    return Math.min(9999, maxNum + 1);
  }, [existingChannels]);

  const fetchCatalog = useCallback(async (targetMode: 'vod' | 'live', query: string) => {
    setLoading(true);
    setError(null);
    try {
      const token = (await auth.currentUser?.getIdToken()) || '';
      if (!token) {
        setError('Inicia sesión como administrador para explorar Pluto TV.');
        return;
      }
      const res = await fetch(
        `/api/pluto-resolve?catalog=${targetMode}&q=${encodeURIComponent(query.trim())}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        items?: unknown[];
      };
      if (!res.ok || !data.ok || !Array.isArray(data.items)) {
        setError(data.error || 'No se pudo cargar el catálogo de Pluto TV.');
        return;
      }
      if (targetMode === 'vod') {
        setMovies(data.items as PlutoCatalogMovieItem[]);
      } else {
        setChannels(data.items as PlutoCatalogChannelItem[]);
      }
    } catch {
      setError('Error de conexión al consultar Pluto TV. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void fetchCatalog(mode, '');
  }, [open, mode, fetchCatalog]);

  if (!open) return null;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchCatalog(mode, searchInput);
  };

  const handleAddMovie = async (item: PlutoCatalogMovieItem) => {
    setAddingIds((prev) => new Set(prev).add(item.id));
    setError(null);
    try {
      const safeId = `pluto_vod_${item.id}`;
      await createMovie(
        {
          title: item.title.slice(0, 80),
          genre: item.genre,
          year: item.year,
          durationMin: item.durationMin,
          synopsis: item.synopsis.slice(0, 360),
          streamUrl: item.plutoUrl,
          posterUrl: item.posterUrl,
          language: 'Español',
          subtitleUrl: '',
          quality: 'HD',
          minPlan,
          isActive: true,
        },
        safeId
      );
      setAddedIds((prev) => new Set(prev).add(item.id));
      onSuccessBanner(`Película "${item.title}" de Pluto TV publicada en tu app.`);
    } catch {
      setError(`No se pudo guardar "${item.title}". Verifica tus permisos de administrador.`);
    } finally {
      setAddingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleAddChannel = async (item: PlutoCatalogChannelItem, idxOffset: number) => {
    setAddingIds((prev) => new Set(prev).add(item.id));
    setError(null);
    try {
      const safeId = `pluto_ch_${item.id}`;
      const assignedNumber = Math.min(9999, nextChannelNumber + idxOffset);
      await createChannel(
        {
          number: assignedNumber,
          name: item.name.slice(0, 64),
          category: item.category,
          streamUrl: item.plutoUrl,
          quality: 'HD',
          artworkUrl: item.logoUrl,
          currentProgram: item.summary.slice(0, 96) || `En vivo · ${item.name}`,
          nextProgram: 'Programación Continua Pluto TV',
          programSchedule: '24 Horas',
          minPlan,
          isActive: true,
        },
        safeId
      );
      setAddedIds((prev) => new Set(prev).add(item.id));
      onSuccessBanner(`Canal "${item.name}" de Pluto TV publicado en En Vivo (CH ${assignedNumber}).`);
    } catch {
      setError(`No se pudo guardar el canal "${item.name}".`);
    } finally {
      setAddingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleImportDirectPlutoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = directUrl.trim();
    if (!trimmed) return;
    setImportingDirect(true);
    setError(null);
    try {
      const token = (await auth.currentUser?.getIdToken()) || '';
      if (!token) {
        setError('Sesión expirada. Vuelve a iniciar sesión.');
        return;
      }
      const res = await fetch(`/api/pluto-resolve?url=${encodeURIComponent(trimmed)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        kind?: 'vod' | 'live';
        id?: string;
        title?: string;
        genre?: MovieGenre;
        category?: ChannelCategory;
        year?: number;
        durationMin?: number;
        synopsis?: string;
        posterUrl?: string;
        canonicalUrl?: string;
      };
      if (!res.ok || !data.ok || !data.id) {
        setError(data.error || 'No se reconoció ese enlace de Pluto TV.');
        return;
      }

      if (data.kind === 'live') {
        await createChannel(
          {
            number: nextChannelNumber,
            name: (data.title || 'Canal Pluto TV').slice(0, 64),
            category: data.category || 'Entretenimiento',
            streamUrl: data.canonicalUrl || trimmed,
            quality: 'HD',
            artworkUrl: data.posterUrl || '',
            currentProgram: (data.synopsis || 'Transmisión en vivo 24/7').slice(0, 96),
            nextProgram: 'Programación Continua Pluto TV',
            programSchedule: '24 Horas',
            minPlan,
            isActive: true,
          },
          `pluto_ch_${data.id}`
        );
        onSuccessBanner(`Canal "${data.title}" de Pluto TV importado y listo en En Vivo.`);
      } else {
        await createMovie(
          {
            title: (data.title || 'Película Pluto TV').slice(0, 80),
            genre: data.genre || 'Accion',
            year: data.year || new Date().getFullYear(),
            durationMin: data.durationMin || 95,
            synopsis: (data.synopsis || 'Película disponible desde Pluto TV.').slice(0, 360),
            streamUrl: data.canonicalUrl || trimmed,
            posterUrl: data.posterUrl || '',
            language: 'Español',
            subtitleUrl: '',
            quality: 'HD',
            minPlan,
            isActive: true,
          },
          `pluto_vod_${data.id}`
        );
        onSuccessBanner(`Película "${data.title}" de Pluto TV publicada en Cine VOD.`);
      }
      setDirectUrl('');
    } catch {
      setError('No se pudo importar ese enlace de Pluto TV. Revisa el link e intenta de nuevo.');
    } finally {
      setImportingDirect(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-[#0B1713] border border-amber-200/20 shadow-[0_24px_70px_rgba(0,0,0,0.75)] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10 bg-[#08120F]">
          <div className="min-w-0">
            <h3 className="font-display text-lg sm:text-xl font-bold text-white truncate">
              Explorar e Importar desde Pluto TV
            </h3>
            <p className="text-xs text-slate-400">
              Agrega películas o canales en vivo de Pluto TV Latinoamérica en 1 clic — tus clientes los ven directo dentro de la app.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar catálogo Pluto TV"
            className="tv-focus w-9 h-9 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Direct Paste Pluto TV Link Strip */}
        <form
          onSubmit={handleImportDirectPlutoUrl}
          className="px-6 py-3.5 bg-[#0E1E18] border-b border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-[#85E62E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              value={directUrl}
              onChange={(e) => setDirectUrl(e.target.value)}
              placeholder="Pega cualquier link de pluto.tv (película, episodio o canal en vivo)..."
              className="tv-focus w-full h-10 pl-9 pr-3 rounded-lg bg-[#08120F] border border-amber-200/18 text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={importingDirect || !directUrl.trim()}
            className="tv-focus h-10 px-4 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-50 text-[#051004] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            {importingDirect ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>{importingDirect ? 'Importando...' : 'Agregar Link Directo'}</span>
          </button>
        </form>

        {/* Controls Bar: Mode Switch + Search + Target Plan */}
        <div className="px-6 py-3.5 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#07100D] border border-white/10 w-fit">
            <button
              type="button"
              onClick={() => {
                setMode('vod');
                setSearchInput('');
              }}
              className={`tv-focus h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                mode === 'vod'
                  ? 'bg-[#6BBF1A] text-[#051004]'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>Películas VOD</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('live');
                setSearchInput('');
              }}
              className={`tv-focus h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                mode === 'live'
                  ? 'bg-[#6BBF1A] text-[#051004]'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Tv className="w-4 h-4" />
              <span>Canales En Vivo</span>
            </button>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 max-w-xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  mode === 'vod'
                    ? 'Buscar película en Pluto TV (ej. acción, comedia, terror)...'
                    : 'Buscar canal de Pluto TV (ej. cine, deportes, novelas)...'
                }
                className="tv-focus w-full h-9 pl-9 pr-3 rounded-lg bg-[#08120F] border border-white/15 text-xs sm:text-sm text-white placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="tv-focus h-9 px-3.5 rounded-lg bg-white/10 hover:bg-white/18 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Buscar
            </button>
            <select
              value={minPlan}
              onChange={(e) => setMinPlan(e.target.value as PlanTier)}
              aria-label="Plan mínimo para lo que agregues"
              className="tv-focus h-9 px-2.5 rounded-lg bg-[#08120F] border border-white/15 text-xs text-slate-200"
            >
              {PLAN_TIERS.map((p) => (
                <option key={p} value={p}>
                  Plan {p}
                </option>
              ))}
            </select>
          </form>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mx-6 mt-3 rounded-xl bg-red-500/12 border border-red-500/35 px-4 py-2.5 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Results Grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-300">
              <div className="w-9 h-9 rounded-full border-2 border-[#6BBF1A]/30 border-t-[#85E62E] animate-spin" />
              <p className="text-sm">Consultando catálogo en español de Pluto TV...</p>
            </div>
          ) : mode === 'vod' ? (
            movies.length === 0 ? (
              <div className="py-14 text-center space-y-2 text-slate-400">
                <Film className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-sm">No se encontraron películas para esa búsqueda.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {movies.map((mov) => {
                  const alreadyInApp =
                    addedIds.has(mov.id) ||
                    existingMovieUrls.has(mov.plutoUrl.toLowerCase()) ||
                    existingMovies.some((m) => m.id === `pluto_vod_${mov.id}`);
                  const busy = addingIds.has(mov.id);
                  return (
                    <div
                      key={mov.id}
                      className="rounded-xl bg-[#0F1F19] border border-white/10 overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-[2/3] bg-[#060E0B] overflow-hidden">
                        {mov.posterUrl ? (
                          <img
                            src={mov.posterUrl}
                            alt={mov.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-600">
                            <Film className="w-8 h-8" />
                          </div>
                        )}
                      </div>
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="space-y-0.5">
                          <p className="font-display text-sm font-semibold text-white line-clamp-2 leading-snug">
                            {mov.title}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {mov.genre} · {mov.durationMin} min
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={alreadyInApp || busy}
                          onClick={() => handleAddMovie(mov)}
                          className={`tv-focus w-full h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                            alreadyInApp
                              ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                              : 'bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] disabled:opacity-60'
                          }`}
                        >
                          {alreadyInApp ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Agregada</span>
                            </>
                          ) : busy ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Guardando...</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Agregar Película</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : channels.length === 0 ? (
            <div className="py-14 text-center space-y-2 text-slate-400">
              <Tv className="w-8 h-8 mx-auto opacity-50" />
              <p className="text-sm">No se encontraron canales en vivo para esa búsqueda.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {channels.map((ch, idx) => {
                const alreadyInApp =
                  addedIds.has(ch.id) ||
                  existingChannelUrls.has(ch.plutoUrl.toLowerCase()) ||
                  existingChannels.some((c) => c.id === `pluto_ch_${ch.id}`);
                const busy = addingIds.has(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="rounded-xl bg-[#0F1F19] border border-white/10 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-lg bg-[#060E0B] border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                        {ch.logoUrl ? (
                          <img
                            src={ch.logoUrl}
                            alt={ch.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Tv className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-sm font-semibold text-white truncate">
                          {ch.name}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {ch.category} · Pluto #{ch.number}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyInApp || busy}
                      onClick={() => handleAddChannel(ch, idx)}
                      className={`tv-focus h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        alreadyInApp
                          ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                          : 'bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] disabled:opacity-60'
                      }`}
                    >
                      {alreadyInApp ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>En App</span>
                        </>
                      ) : busy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Agregar</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
