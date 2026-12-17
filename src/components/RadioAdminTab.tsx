import React, { useState } from 'react';
import {
  Radio,
  Plus,
  Edit3,
  Trash2,
  Database,
  PlayCircle,
  PauseCircle,
  X,
} from 'lucide-react';
import {
  RADIO_GENRES,
  RADIO_LIMITS,
  type RadioGenre,
  type RadioStation,
} from '../types/tv';
import {
  createRadioStation,
  updateRadioStation,
  removeRadioStation,
} from '../lib/tvService';
import {
  DEFAULT_RADIO_STATIONS,
  LLANERO_CHANNEL_COVERS,
} from '../lib/defaultChannels';

interface RadioAdminTabProps {
  radios: RadioStation[];
  usingFirestoreRadios: boolean;
  onBanner: (banner: { type: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

const COVER_PRESETS = LLANERO_CHANNEL_COVERS.slice(0, 8);

export const RadioAdminTab: React.FC<RadioAdminTabProps> = ({
  radios,
  usingFirestoreRadios,
  onBanner,
}) => {
  const [editing, setEditing] = useState<RadioStation | null>(null);
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState('');
  const [city, setCity] = useState('Portuguesa');
  const [genre, setGenre] = useState<RadioGenre>('Llanera');
  const [tagline, setTagline] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState(COVER_PRESETS[0]?.src || '');
  const [sortOrder, setSortOrder] = useState<number>(radios.length + 1);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const resetForm = () => {
    setEditing(null);
    setName('');
    setFrequency('');
    setCity('Portuguesa');
    setGenre('Llanera');
    setTagline('');
    setStreamUrl('');
    setCoverUrl(COVER_PRESETS[0]?.src || '');
    setSortOrder(radios.length + 1);
    setIsActive(true);
  };

  const loadForEdit = (station: RadioStation) => {
    setEditing(station);
    setName(station.name);
    setFrequency(station.frequency);
    setCity(station.city);
    setGenre(station.genre);
    setTagline(station.tagline);
    setStreamUrl(station.streamUrl);
    setCoverUrl(station.coverUrl);
    setSortOrder(station.sortOrder);
    setIsActive(station.isActive);
    onBanner(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onBanner(null);
    setSaving(true);
    try {
      const payload = {
        name,
        frequency,
        city,
        genre,
        tagline,
        streamUrl,
        coverUrl,
        sortOrder,
        isActive,
      };
      if (editing && usingFirestoreRadios) {
        await updateRadioStation(editing.id, payload);
        onBanner({ type: 'success', text: `Emisora "${name.trim()}" actualizada.` });
      } else {
        await createRadioStation(payload, editing?.id);
        onBanner({
          type: 'success',
          text: `Emisora "${name.trim()}" publicada en la sección Radio FM.`,
        });
      }
      resetForm();
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar la emisora.',
      });
    } finally {
      setSaving(false);
    }
  };

  const missingDefaultStations = DEFAULT_RADIO_STATIONS.filter(
    (st) => !radios.some((existing) => existing.id === st.id || existing.streamUrl === st.streamUrl)
  );

  const handleSeedStations = async () => {
    onBanner(null);
    setSeeding(true);
    try {
      const toImport = usingFirestoreRadios ? missingDefaultStations : DEFAULT_RADIO_STATIONS;
      for (const st of toImport) {
        await createRadioStation(
          {
            name: st.name,
            frequency: st.frequency,
            city: st.city,
            genre: st.genre,
            tagline: st.tagline,
            streamUrl: st.streamUrl,
            coverUrl: st.coverUrl,
            sortOrder: st.sortOrder,
            isActive: st.isActive,
          },
          st.id
        );
      }
      onBanner({
        type: 'success',
        text: usingFirestoreRadios
          ? `Se agregaron ${toImport.length} emisoras nacionales nuevas a la sección Radio FM.`
          : `Se guardaron ${toImport.length} emisoras de Portuguesa, Música Llanera y Nacionales de Venezuela.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudieron importar las emisoras.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleActive = async (station: RadioStation) => {
    if (!usingFirestoreRadios) {
      onBanner({
        type: 'warning',
        text: 'Primero haz clic en "Guardar Emisoras de Portuguesa en la Nube" para editar o pausar las emisoras predeterminadas.',
      });
      return;
    }
    setBusyId(station.id);
    try {
      await updateRadioStation(station.id, {
        ...station,
        isActive: !station.isActive,
      });
      onBanner({
        type: 'success',
        text: `${station.name} ${station.isActive ? 'pausada' : 'activada'}.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo actualizar la emisora.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (station: RadioStation) => {
    if (!usingFirestoreRadios) return;
    setBusyId(station.id);
    try {
      await removeRadioStation(station.id);
      if (editing?.id === station.id) resetForm();
      onBanner({ type: 'success', text: `Emisora "${station.name}" eliminada.` });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la emisora.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: ADD / EDIT RADIO STATION FORM */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#85E62E]" />
              {editing ? 'Editar Emisora de Radio' : 'Agregar Emisora Local o Nacional'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Añade emisoras de Portuguesa, música llanera o cadenas nacionales de Venezuela en vivo.
            </p>
          </div>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="tv-focus shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="radio-name" className="block text-xs font-semibold text-slate-300">
              Nombre de la emisora *
            </label>
            <input
              id="radio-name"
              type="text"
              required
              maxLength={RADIO_LIMITS.NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Desafío 107.1 FM o Radio Las Majaguas"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="radio-freq" className="block text-xs font-semibold text-slate-300">
              Dial / Frecuencia
            </label>
            <input
              id="radio-freq"
              type="text"
              maxLength={RADIO_LIMITS.FREQUENCY_MAX}
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              placeholder="Ej. 107.1 FM"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm font-mono text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label htmlFor="radio-city" className="block text-xs font-semibold text-slate-300">
              Ciudad / Municipio *
            </label>
            <input
              id="radio-city"
              type="text"
              required
              maxLength={RADIO_LIMITS.CITY_MAX}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Ej. Acarigua / Guanare / Agua Blanca"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="radio-genre" className="block text-xs font-semibold text-slate-300">
              Género
            </label>
            <select
              id="radio-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value as RadioGenre)}
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white focus:border-[#85E62E]"
            >
              {RADIO_GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="radio-stream" className="block text-xs font-semibold text-slate-300">
            Enlace de audio en vivo (HTTPS .mp3 / Icecast / Zeno / .m3u8) *
          </label>
          <input
            id="radio-stream"
            type="url"
            required
            maxLength={RADIO_LIMITS.URL_MAX}
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
            placeholder="https://laradiossl.online:10052/ o https://stream.zeno.fm/..."
            className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-xs font-mono text-white placeholder-slate-500 focus:border-[#85E62E]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="radio-tagline" className="block text-xs font-semibold text-slate-300">
            Eslogan o descripción corta
          </label>
          <input
            id="radio-tagline"
            type="text"
            maxLength={RADIO_LIMITS.TAGLINE_MAX}
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            placeholder="Ej. Música llanera, joropo y talento de Portuguesa 24 horas"
            className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            Portada Llanera de la emisora
          </label>
          <div className="flex flex-wrap gap-1.5">
            {COVER_PRESETS.map((scene) => (
              <button
                key={scene.src}
                type="button"
                onClick={() => setCoverUrl(scene.src)}
                className={`tv-focus px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition-colors ${
                  coverUrl === scene.src
                    ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-white'
                    : 'bg-[#07110E] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {scene.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="accent-[#6BBF1A] w-4 h-4"
            />
            Visible para suscriptores
          </label>

          <button
            type="submit"
            disabled={saving}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] disabled:opacity-60 text-[#071104] text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Guardando...' : editing ? 'Guardar Cambios' : 'Agregar Emisora'}
          </button>
        </div>
      </form>

      {/* RIGHT: LIST OF PORTUGUESA & LLANERA STATIONS */}
      <div className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Emisoras Configuradas ({radios.length})
            </h3>
            <p className="text-xs text-slate-400">
              {usingFirestoreRadios
                ? 'Sincronizadas en tiempo real con todos los televisores.'
                : 'Mostrando emisoras de Portuguesa, Música Llanera y Nacionales de Venezuela.'}
            </p>
          </div>
          {(!usingFirestoreRadios || missingDefaultStations.length > 0) && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedStations}
              className="tv-focus inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#120D03] text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding
                ? 'Importando...'
                : usingFirestoreRadios
                  ? `Agregar Emisoras Nacionales (+${missingDefaultStations.length})`
                  : `Guardar Paquete Completo (${DEFAULT_RADIO_STATIONS.length})`}
            </button>
          )}
        </div>

        <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
          {radios.map((station) => {
            const isBusy = busyId === station.id;
            return (
              <div
                key={station.id}
                className="rounded-xl bg-[#07110E]/85 border border-white/10 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
                    <span className="font-mono tabular-nums font-bold text-[#85E62E]">
                      {station.frequency || 'FM'}
                    </span>
                    <span>·</span>
                    <span className="text-amber-200">{station.city}</span>
                    <span>·</span>
                    <span>{station.genre}</span>
                  </div>
                  <p className="text-sm font-semibold text-white truncate mt-0.5">{station.name}</p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">{station.streamUrl}</p>
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleActive(station)}
                    title={station.isActive ? 'Pausar emisora' : 'Activar emisora'}
                    className="tv-focus p-2 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer disabled:opacity-50"
                  >
                    {station.isActive ? (
                      <PauseCircle className="w-4 h-4 text-amber-300" />
                    ) : (
                      <PlayCircle className="w-4 h-4 text-[#85E62E]" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => loadForEdit(station)}
                    title="Editar emisora"
                    className="tv-focus p-2 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer disabled:opacity-50"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {usingFirestoreRadios && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(station)}
                      title="Eliminar emisora"
                      className="tv-focus p-2 rounded-lg bg-red-500/12 hover:bg-red-500/24 text-red-300 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
