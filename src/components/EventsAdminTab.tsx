import React, { useMemo, useState } from 'react';
import {
  Video,
  Plus,
  Edit3,
  Trash2,
  Megaphone,
  Radio,
  CheckCircle2,
  AlertTriangle,
  X,
  PauseCircle,
  PlayCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  EVENT_CATEGORIES,
  EVENT_LIMITS,
  MAJAGUAS_COMMUNITIES,
  type CommunityEvent,
  type EventCategory,
  type EventStatus,
} from '../types/tv';
import {
  createBroadcast,
  createCommunityEvent,
  updateCommunityEvent,
  removeCommunityEvent,
} from '../lib/tvService';
import { LLANERO_CHANNEL_COVERS } from '../lib/defaultChannels';
import { resolveLiveStream } from '../lib/liveEmbeds';

interface EventsAdminTabProps {
  events: CommunityEvent[];
  onBanner: (banner: { type: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

const COVER_PRESETS = LLANERO_CHANNEL_COVERS.slice(0, 9);

export const EventsAdminTab: React.FC<EventsAdminTabProps> = ({ events, onBanner }) => {
  const [editing, setEditing] = useState<CommunityEvent | null>(null);
  const [title, setTitle] = useState('');
  const [community, setCommunity] = useState('Las Majaguas');
  const [category, setCategory] = useState<EventCategory>('Deportes');
  const [description, setDescription] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState(COVER_PRESETS[0]?.src || '');
  const [eventDate, setEventDate] = useState('Hoy · En Vivo');
  const [status, setStatus] = useState<EventStatus>('live');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testingTikTok, setTestingTikTok] = useState(false);
  const [tiktokCheckResult, setTiktokCheckResult] = useState<{
    tone: 'live' | 'offline' | 'error';
    text: string;
  } | null>(null);

  const resolvedPreview = useMemo(
    () => (streamUrl.trim() ? resolveLiveStream(streamUrl) : null),
    [streamUrl]
  );

  const handleTestTikTokLive = async () => {
    if (!streamUrl.trim()) return;
    setTestingTikTok(true);
    setTiktokCheckResult(null);
    try {
      const res = await fetch(
        `/api/tiktok-live?url=${encodeURIComponent(streamUrl.trim())}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        username?: string;
        title?: string;
        isLive?: boolean;
        viewerCount?: number;
        error?: string;
      };
      if (data.ok && data.isLive) {
        if (!title.trim() && data.title) {
          setTitle(data.title.slice(0, EVENT_LIMITS.TITLE_MAX));
        }
        setTiktokCheckResult({
          tone: 'live',
          text: `¡@${data.username} está EN VIVO ahora! (${data.viewerCount ?? 0} viendo) · Video listo para verse directo en la app.`,
        });
      } else if (data.ok && !data.isLive) {
        setTiktokCheckResult({
          tone: 'offline',
          text: `Cuenta @${data.username} encontrada, pero no está transmitiendo en este momento. Puedes publicarla igual y el TV arrancará solo cuando inicie.`,
        });
      } else {
        setTiktokCheckResult({
          tone: 'error',
          text: data.error || 'No se pudo verificar esa cuenta de TikTok.',
        });
      }
    } catch {
      setTiktokCheckResult({
        tone: 'error',
        text: 'No se pudo contactar el verificador de TikTok Live.',
      });
    } finally {
      setTestingTikTok(false);
    }
  };

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setCommunity('Las Majaguas');
    setCategory('Deportes');
    setDescription('');
    setStreamUrl('');
    setCoverUrl(COVER_PRESETS[0]?.src || '');
    setEventDate('Hoy · En Vivo');
    setStatus('live');
    setIsActive(true);
  };

  const loadForEdit = (evt: CommunityEvent) => {
    setEditing(evt);
    setTitle(evt.title);
    setCommunity(evt.community);
    setCategory(evt.category);
    setDescription(evt.description);
    setStreamUrl(evt.streamUrl);
    setCoverUrl(evt.coverUrl);
    setEventDate(evt.eventDate);
    setStatus(evt.status);
    setIsActive(evt.isActive);
    onBanner(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onBanner(null);
    setSaving(true);
    try {
      const payload = {
        title,
        community,
        category,
        description,
        streamUrl,
        coverUrl,
        eventDate,
        status,
        isActive,
      };
      if (editing) {
        await updateCommunityEvent(editing.id, payload);
        onBanner({
          type: 'success',
          text: `Evento "${title.trim()}" actualizado en Canal Comunitario.`,
        });
      } else {
        await createCommunityEvent(payload);
        onBanner({
          type: 'success',
          text: `Evento "${title.trim()}" publicado en tiempo real en la sección Eventos.`,
        });
      }
      resetForm();
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo publicar el evento.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAnnounceOnAllTVs = async (evt: CommunityEvent) => {
    onBanner(null);
    setBusyId(evt.id);
    try {
      await createBroadcast({
        kind: 'image_card',
        category: 'aviso',
        sponsorName: `Canal Comunitario · ${evt.community}`,
        title: `¡EN VIVO! ${evt.title}`,
        message: `Entra ahora a la sección Eventos en tu TV para ver esta transmisión desde ${evt.community}.`,
        contactInfo: evt.eventDate || evt.category,
        whatsappNumber: '',
        mediaUrl: evt.coverUrl || COVER_PRESETS[0]?.src || '',
        position: 'bottom-right',
        durationSec: 25,
        scheduleMode: 'manual',
        scheduleTimes: [],
        repeatEveryMin: 0,
        isActive: true,
        broadcastNonce: 1,
      });
      onBanner({
        type: 'success',
        text: `Aviso enviado en vivo a todos los televisores anunciando "${evt.title}".`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo anunciar el evento.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (evt: CommunityEvent) => {
    setBusyId(evt.id);
    try {
      await updateCommunityEvent(evt.id, {
        title: evt.title,
        community: evt.community,
        category: evt.category,
        description: evt.description,
        streamUrl: evt.streamUrl,
        coverUrl: evt.coverUrl,
        eventDate: evt.eventDate,
        status: evt.status,
        isActive: !evt.isActive,
      });
      onBanner({
        type: 'success',
        text: `Evento "${evt.title}" ${evt.isActive ? 'ocultado' : 'activado'}.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al actualizar el evento.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (evt: CommunityEvent) => {
    setBusyId(evt.id);
    try {
      await removeCommunityEvent(evt.id);
      if (editing?.id === evt.id) resetForm();
      onBanner({ type: 'success', text: `Evento "${evt.title}" eliminado.` });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar el evento.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: CREATE / EDIT LIVE COMMUNITY EVENT */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Video className="w-5 h-5 text-[#85E62E]" />
              {editing ? 'Editar Evento Comunitario' : 'Publicar Evento en Vivo de tu Pueblo'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Pega el enlace en vivo de YouTube, Facebook Live, TikTok o señal directa (.m3u8) y todos tus suscriptores lo verán al instante.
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

        {/* STREAM URL + AUTO PLATFORM DETECTION */}
        <div className="space-y-2 rounded-xl bg-[#07110E]/80 border border-amber-200/15 p-3.5">
          <label htmlFor="evt-url" className="block text-xs font-semibold text-white">
            Enlace del En Vivo (YouTube Live, Facebook Live, TikTok o .m3u8) *
          </label>
          <input
            id="evt-url"
            type="url"
            required
            maxLength={EVENT_LIMITS.URL_MAX}
            value={streamUrl}
            onChange={(e) => {
              setStreamUrl(e.target.value);
              setTiktokCheckResult(null);
            }}
            placeholder="https://www.tiktok.com/@usuario/live · https://youtube.com/live/... · https://facebook.com/..."
            className="tv-focus w-full px-3.5 py-2.5 rounded-lg bg-[#0A1712] border border-white/12 text-xs font-mono text-white placeholder-slate-500 focus:border-[#85E62E]"
          />

          {resolvedPreview ? (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#85E62E]">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>{resolvedPreview.platformLabel} detectado:</strong>{' '}
                    {resolvedPreview.mode === 'tiktok_live'
                      ? 'La app extrae el video en vivo de TikTok y lo reproduce directo dentro del Smart TV (si aún no empieza, espera automáticamente).'
                      : 'Se reproducirá directamente a pantalla completa dentro de la app en todos los Smart TV y teléfonos.'}
                  </span>
                </div>
                {resolvedPreview.mode === 'tiktok_live' && (
                  <button
                    type="button"
                    disabled={testingTikTok}
                    onClick={() => void handleTestTikTokLive()}
                    className="tv-focus shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#6BBF1A]/20 hover:bg-[#6BBF1A]/32 border border-[#85E62E]/45 text-[#B7F86E] text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {testingTikTok ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Verificar TikTok Live
                  </button>
                )}
              </div>

              {tiktokCheckResult && (
                <div
                  className={`rounded-lg px-3 py-2 text-[11px] border flex items-start gap-2 ${
                    tiktokCheckResult.tone === 'live'
                      ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                      : tiktokCheckResult.tone === 'offline'
                        ? 'bg-amber-500/12 border-amber-300/35 text-amber-200'
                        : 'bg-red-500/12 border-red-400/35 text-red-200'
                  }`}
                >
                  {tiktokCheckResult.tone === 'live' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#85E62E]" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <span>{tiktokCheckResult.text}</span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Compatible con <span className="text-[#85E62E]">TikTok Live</span> (pega{' '}
              <span className="font-mono text-slate-200">https://www.tiktok.com/@usuario/live</span>),{' '}
              <span className="text-[#85E62E]">YouTube Live</span>,{' '}
              <span className="text-[#85E62E]">Facebook Live</span> y enlaces <span className="font-mono">.m3u8</span>. También funcionan directo en cualquier canal de <strong>Canales IPTV</strong> (ej. CH 100).
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="evt-title" className="block text-xs font-semibold text-slate-300">
            Título del evento *
          </label>
          <input
            id="evt-title"
            type="text"
            required
            maxLength={EVENT_LIMITS.TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Final de Softbol Las Majaguas vs La Esperanza · Fiestas Patronales"
            className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label htmlFor="evt-community" className="block text-xs font-semibold text-slate-300">
              Comunidad / Pueblo *
            </label>
            <input
              id="evt-community"
              list="majaguas-communities-list"
              type="text"
              required
              maxLength={EVENT_LIMITS.COMMUNITY_MAX}
              value={community}
              onChange={(e) => setCommunity(e.target.value)}
              placeholder="Ej. La Esperanza, Tocuyano, Santa Fe..."
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
            <datalist id="majaguas-communities-list">
              {MAJAGUAS_COMMUNITIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="evt-category" className="block text-xs font-semibold text-slate-300">
              Tipo de evento
            </label>
            <select
              id="evt-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as EventCategory)}
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white focus:border-[#85E62E]"
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">
              Estado de transmisión
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#07110E] border border-white/10">
              {(
                [
                  { id: 'live', label: 'En Vivo' },
                  { id: 'upcoming', label: 'Próx.' },
                  { id: 'replay', label: 'Repetic.' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatus(st.id)}
                  className={`tv-focus py-1.5 px-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    status === st.id
                      ? st.id === 'live'
                        ? 'bg-red-500 text-white font-semibold'
                        : 'bg-[#6BBF1A] text-[#071104] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="evt-date" className="block text-xs font-semibold text-slate-300">
              Fecha / Hora visible
            </label>
            <input
              id="evt-date"
              type="text"
              maxLength={EVENT_LIMITS.DATE_MAX}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              placeholder="Ej. Sábado 4:00 PM · Hoy En Vivo"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="evt-desc" className="block text-xs font-semibold text-slate-300">
            Descripción breve (opcional)
          </label>
          <textarea
            id="evt-desc"
            rows={2}
            maxLength={EVENT_LIMITS.DESCRIPTION_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej. Transmisión en vivo desde la manga de coleo / estadio comunal con cobertura Majaguas.net16"
            className="tv-focus w-full px-3.5 py-2 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E] resize-none"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            Portada del evento (sectores de Las Majaguas)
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
            {saving ? 'Publicando...' : editing ? 'Guardar Cambios' : 'Publicar Evento'}
          </button>
        </div>
      </form>

      {/* RIGHT: PUBLISHED COMMUNITY EVENTS */}
      <div className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Eventos Comunitarios ({events.length})
          </h3>
          <p className="text-xs text-slate-400">
            Activa un evento y pulsa «Avisar en todos los TVs» para que los suscriptores se enteren al instante.
          </p>
        </div>

        {events.length === 0 ? (
          <div className="rounded-xl bg-[#07110E]/75 border border-white/10 p-8 text-center space-y-2">
            <Radio className="w-7 h-7 text-amber-300/75 mx-auto" />
            <p className="text-sm font-semibold text-white">Sin eventos publicados todavía</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Pega el enlace de un juego de béisbol, softbol, toros coleados o fiesta patronal en YouTube Live, Facebook Live o TikTok a la izquierda.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
            {events.map((evt) => {
              const isBusy = busyId === evt.id;
              const res = resolveLiveStream(evt.streamUrl);

              return (
                <div
                  key={evt.id}
                  className={`rounded-xl p-3.5 border space-y-2.5 ${
                    evt.isActive && evt.status === 'live'
                      ? 'bg-[#132219] border-red-400/40'
                      : 'bg-[#07110E]/85 border-white/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-300">
                        <span
                          className={`font-semibold ${
                            evt.status === 'live'
                              ? 'text-red-400'
                              : evt.status === 'upcoming'
                                ? 'text-amber-300'
                                : 'text-[#85E62E]'
                          }`}
                        >
                          {evt.status === 'live'
                            ? 'EN VIVO'
                            : evt.status === 'upcoming'
                              ? 'Próximamente'
                              : 'Repetición'}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-200">{evt.community}</span>
                        <span className="text-slate-600">·</span>
                        <span>{res.platformLabel}</span>
                      </div>
                      <p className="text-sm font-semibold text-white truncate mt-0.5">{evt.title}</p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">{evt.streamUrl}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/10">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAnnounceOnAllTVs(evt)}
                      className="tv-focus inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      Avisar en todos los TVs
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(evt)}
                      className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {evt.isActive ? (
                        <>
                          <PauseCircle className="w-3.5 h-3.5 text-amber-300" />
                          Ocultar
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-3.5 h-3.5 text-[#85E62E]" />
                          Mostrar
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => loadForEdit(evt)}
                      className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 text-xs cursor-pointer disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(evt)}
                      aria-label={`Eliminar ${evt.title}`}
                      className="tv-focus ml-auto inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/24 text-red-300 text-xs cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
