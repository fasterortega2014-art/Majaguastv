import React, { useMemo, useState } from 'react';
import {
  Megaphone,
  Type,
  Image as ImageIcon,
  Film,
  Send,
  StopCircle,
  RefreshCw,
  Edit3,
  Trash2,
  Sparkles,
  AlertTriangle,
  Clock,
  Tv,
  X,
} from 'lucide-react';
import {
  BROADCAST_LIMITS,
  type BroadcastCategory,
  type BroadcastKind,
  type BroadcastMessage,
  type BroadcastPosition,
} from '../types/tv';
import {
  createBroadcast,
  updateBroadcast,
  relaunchBroadcast,
  stopBroadcast,
  removeBroadcast,
} from '../lib/tvService';
import { ARTWORK_ASSETS, LLANERO_CHANNEL_COVERS } from '../lib/defaultChannels';
import { BroadcastGraphic } from './LiveBroadcastOverlay';

interface BroadcastAdminTabProps {
  broadcasts: BroadcastMessage[];
  onBanner: (banner: { type: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

const DURATION_PRESETS = [15, 25, 45, 60, 120] as const;

const KIND_META: Record<
  BroadcastKind,
  { label: string; shortLabel: string; description: string; icon: React.ComponentType<{ className?: string }> }
> = {
  ticker: {
    label: 'Cintillo de Texto',
    shortLabel: 'Cintillo',
    description: 'Letras animadas pasando por abajo o arriba',
    icon: Type,
  },
  image_card: {
    label: 'Imagen a un Lado',
    shortLabel: 'Imagen',
    description: 'Foto de producto o negocio en tarjeta lateral',
    icon: ImageIcon,
  },
  video_spot: {
    label: 'Video Publicitario',
    shortLabel: 'Video',
    description: 'Spot MP4 / WebM / M3U8 flotando a un lado',
    icon: Film,
  },
};

const QUICK_LOCAL_IMAGES = LLANERO_CHANNEL_COVERS.slice(0, 6);

export const BroadcastAdminTab: React.FC<BroadcastAdminTabProps> = ({ broadcasts, onBanner }) => {
  const [editing, setEditing] = useState<BroadcastMessage | null>(null);
  const [kind, setKind] = useState<BroadcastKind>('image_card');
  const [category, setCategory] = useState<BroadcastCategory>('publicidad');
  const [sponsorName, setSponsorName] = useState('Majaguas.net16 C.A');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [position, setPosition] = useState<BroadcastPosition>('right');
  const [durationSec, setDurationSec] = useState<number>(25);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleKindChange = (nextKind: BroadcastKind) => {
    setKind(nextKind);
    if (nextKind === 'ticker') {
      if (position === 'left' || position === 'right') {
        setPosition('bottom');
      }
    } else {
      if (position === 'top' || position === 'bottom') {
        setPosition('right');
      }
    }
  };

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setMessage('');
    setContactInfo('');
    setMediaUrl('');
    setDurationSec(25);
  };

  const loadForEdit = (item: BroadcastMessage) => {
    setEditing(item);
    setKind(item.kind);
    setCategory(item.category);
    setSponsorName(item.sponsorName);
    setTitle(item.title);
    setMessage(item.message);
    setContactInfo(item.contactInfo);
    setMediaUrl(item.mediaUrl);
    setPosition(item.position);
    setDurationSec(item.durationSec);
    onBanner(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onBanner(null);

    if (!title.trim() || !message.trim()) {
      onBanner({
        type: 'warning',
        text: 'Escribe un titular y el mensaje antes de transmitir a los suscriptores.',
      });
      return;
    }

    if (kind === 'video_spot' && !mediaUrl.trim()) {
      onBanner({
        type: 'warning',
        text: 'Para un video publicitario pega un enlace directo (.mp4, .webm o .m3u8).',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        kind,
        category,
        sponsorName: sponsorName.trim() || 'Majaguas.net16 C.A',
        title: title.trim(),
        message: message.trim(),
        contactInfo: contactInfo.trim(),
        mediaUrl: kind === 'ticker' ? '' : mediaUrl.trim(),
        position,
        durationSec,
        isActive: true,
        broadcastNonce: editing ? Math.min(1_000_000, editing.broadcastNonce + 1) : 1,
      };

      if (editing) {
        await updateBroadcast(editing.id, payload);
        onBanner({
          type: 'success',
          text: `"${payload.title}" actualizado y transmitido en vivo a todos los televisores (${payload.durationSec}s).`,
        });
      } else {
        await createBroadcast(payload);
        onBanner({
          type: 'success',
          text: `"${payload.title}" enviado en tiempo real a todos los suscriptores (${payload.durationSec}s).`,
        });
      }
      resetForm();
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo enviar el aviso en vivo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRelaunch = async (item: BroadcastMessage) => {
    onBanner(null);
    setBusyId(item.id);
    try {
      await relaunchBroadcast(item);
      onBanner({
        type: 'success',
        text: `Re-transmitiendo "${item.title}" ahora mismo en todas las pantallas (${item.durationSec}s).`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al re-transmitir el anuncio.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleStop = async (item: BroadcastMessage) => {
    onBanner(null);
    setBusyId(item.id);
    try {
      await stopBroadcast(item.id);
      onBanner({
        type: 'warning',
        text: `"${item.title}" detenido y retirado de las pantallas conectadas.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al detener la transmisión.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: BroadcastMessage) => {
    onBanner(null);
    setBusyId(item.id);
    try {
      await removeBroadcast(item.id);
      if (editing?.id === item.id) {
        resetForm();
      }
      onBanner({
        type: 'success',
        text: `Campaña "${item.title}" eliminada del historial.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la campaña.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const previewBroadcast: BroadcastMessage = useMemo(
    () => ({
      id: editing?.id || 'preview',
      kind,
      category,
      sponsorName: sponsorName.trim() || 'Majaguas.net16 C.A',
      title:
        title.trim() ||
        (category === 'publicidad'
          ? 'Tu negocio aquí en Majaguas TV'
          : category === 'urgente'
            ? 'Comunicado importante para suscriptores'
            : 'Información en vivo de Majaguas.net16'),
      message:
        message.trim() ||
        (kind === 'ticker'
          ? 'Este mensaje pasará suavemente en la pantalla de todos tus clientes conectados.'
          : 'Muestra ofertas, productos, promociones o avisos del servicio por los segundos que elijas.'),
      contactInfo: contactInfo.trim(),
      mediaUrl: kind === 'ticker' ? '' : mediaUrl.trim(),
      position,
      durationSec,
      isActive: true,
      broadcastNonce: 1,
      createdBy: 'preview',
      updatedAtMs: Date.now(),
    }),
    [editing?.id, kind, category, sponsorName, title, message, contactInfo, mediaUrl, position, durationSec]
  );

  const activeCount = broadcasts.filter((b) => b.isActive).length;

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: REAL-TIME COMPOSER FORM */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-7 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-[#85E62E]" />
              {editing ? 'Editar y Re-transmitir Campaña' : 'Enviar Aviso o Publicidad en Vivo'}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Aparece al instante en los Smart TV y teléfonos de tus clientes sin cortar el canal que están viendo.
            </p>
          </div>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="tv-focus shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar
            </button>
          )}
        </div>

        {/* 1. FORMAT SELECTOR */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            1. Formato en pantalla
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(['ticker', 'image_card', 'video_spot'] as BroadcastKind[]).map((k) => {
              const info = KIND_META[k];
              const Icon = info.icon;
              const selected = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKindChange(k)}
                  className={`tv-focus text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#6BBF1A]/18 border-[#85E62E] text-white'
                      : 'bg-[#07110E]/75 border-white/10 text-slate-300 hover:border-amber-200/30 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${selected ? 'text-[#85E62E]' : 'text-slate-400'}`}
                    />
                    <span className="text-sm font-semibold">{info.label}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">{info.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. CATEGORY & SPONSOR */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              2. Tipo de comunicado
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#07110E]/85 border border-white/10">
              <button
                type="button"
                onClick={() => setCategory('aviso')}
                className={`tv-focus py-2 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  category === 'aviso'
                    ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" />
                Aviso ISP
              </button>
              <button
                type="button"
                onClick={() => setCategory('publicidad')}
                className={`tv-focus py-2 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  category === 'publicidad'
                    ? 'bg-amber-400 text-[#120D03] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Publicidad
              </button>
              <button
                type="button"
                onClick={() => setCategory('urgente')}
                className={`tv-focus py-2 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  category === 'urgente'
                    ? 'bg-red-500 text-white font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Urgente
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="bcast-sponsor" className="block text-xs font-semibold text-slate-300">
              Nombre del negocio o remitente
            </label>
            <input
              id="bcast-sponsor"
              type="text"
              maxLength={BROADCAST_LIMITS.SPONSOR_MAX}
              value={sponsorName}
              onChange={(e) => setSponsorName(e.target.value)}
              placeholder="Ej. Majaguas.net16 C.A o Bodegón La Esperanza"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        {/* 3. TITLE & MESSAGE */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="bcast-title" className="font-semibold text-slate-300">
                Titular principal *
              </label>
              <span className="text-slate-500 font-mono">
                {title.length}/{BROADCAST_LIMITS.TITLE_MAX}
              </span>
            </div>
            <input
              id="bcast-title"
              type="text"
              required
              maxLength={BROADCAST_LIMITS.TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                category === 'publicidad'
                  ? 'Ej. ¡Oferta en queso llanero y víveres hoy!'
                  : 'Ej. Aviso de mantenimiento en sector La Esperanza'
              }
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="bcast-msg" className="font-semibold text-slate-300">
                Texto del aviso o promoción *
              </label>
              <span className="text-slate-500 font-mono">
                {message.length}/{BROADCAST_LIMITS.MESSAGE_MAX}
              </span>
            </div>
            <textarea
              id="bcast-msg"
              required
              rows={3}
              maxLength={BROADCAST_LIMITS.MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                kind === 'ticker'
                  ? 'Escribe el mensaje completo que pasará en cintillo por la pantalla de tus suscriptores...'
                  : 'Describe brevemente el producto, precio, horario o información importante...'
              }
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E] resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bcast-contact" className="block text-xs font-semibold text-slate-300">
              WhatsApp, teléfono o dirección (opcional)
            </label>
            <input
              id="bcast-contact"
              type="text"
              maxLength={BROADCAST_LIMITS.CONTACT_MAX}
              value={contactInfo}
              onChange={(e) => setContactInfo(e.target.value)}
              placeholder="Ej. WhatsApp 0414-0000000 · Frente al Central Las Majaguas"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        {/* 4. MEDIA URL FOR IMAGE CARD OR VIDEO SPOT */}
        {kind !== 'ticker' && (
          <div className="space-y-2.5 rounded-xl bg-[#07110E]/75 border border-white/10 p-4">
            <label htmlFor="bcast-media" className="block text-xs font-semibold text-slate-200">
              {kind === 'video_spot'
                ? 'Enlace del video publicitario (.mp4, .webm o .m3u8) *'
                : 'Enlace de la imagen del producto o negocio (.jpg, .png, .webp)'}
            </label>
            <input
              id="bcast-media"
              type="text"
              required={kind === 'video_spot'}
              maxLength={BROADCAST_LIMITS.MEDIA_URL_MAX}
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder={
                kind === 'video_spot'
                  ? 'https://ejemplo.com/spot-publicidad.mp4'
                  : 'https://ejemplo.com/foto-producto.jpg'
              }
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#0A1712] border border-white/12 text-sm text-white font-mono placeholder-slate-500 focus:border-[#85E62E]"
            />

            {kind === 'image_card' && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] text-slate-400">
                  O elige una foto local de Las Majaguas para avisos del servicio:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_LOCAL_IMAGES.map((scene) => (
                    <button
                      key={scene.src}
                      type="button"
                      onClick={() => setMediaUrl(scene.src)}
                      className={`tv-focus px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                        mediaUrl === scene.src
                          ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {scene.label}
                    </button>
                  ))}
                  {mediaUrl && (
                    <button
                      type="button"
                      onClick={() => setMediaUrl('')}
                      className="tv-focus px-2.5 py-1 rounded-lg text-[11px] bg-white/5 border border-white/10 text-slate-400 hover:text-white cursor-pointer"
                    >
                      Sin imagen
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5. POSITION & DURATION */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              Posición en el televisor
            </label>
            {kind === 'ticker' ? (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: 'bottom', label: 'Franja Inferior' },
                    { value: 'top', label: 'Franja Superior' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPosition(opt.value)}
                    className={`tv-focus py-2 px-3 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                      position === opt.value
                        ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-white font-semibold'
                        : 'bg-[#07110E] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: 'right', label: 'Lado Derecho' },
                    { value: 'left', label: 'Lado Izquierdo' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPosition(opt.value)}
                    className={`tv-focus py-2 px-3 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                      position === opt.value
                        ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-white font-semibold'
                        : 'bg-[#07110E] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="bcast-duration" className="block text-xs font-semibold text-slate-300">
              Tiempo en pantalla (segundos)
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {DURATION_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDurationSec(sec)}
                  className={`tv-focus px-2.5 py-2 rounded-lg text-xs font-mono border cursor-pointer transition-colors ${
                    durationSec === sec
                      ? 'bg-[#6BBF1A] text-[#071104] border-[#85E62E] font-bold'
                      : 'bg-[#07110E] border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
              <input
                id="bcast-duration"
                type="number"
                min={BROADCAST_LIMITS.DURATION_MIN}
                max={BROADCAST_LIMITS.DURATION_MAX}
                value={durationSec}
                onChange={(e) =>
                  setDurationSec(
                    Math.max(
                      BROADCAST_LIMITS.DURATION_MIN,
                      Math.min(BROADCAST_LIMITS.DURATION_MAX, Number(e.target.value) || 20)
                    )
                  )
                }
                aria-label="Segundos personalizados"
                className="tv-focus w-16 px-2 py-2 rounded-lg bg-[#07110E] border border-white/12 text-xs font-mono text-white text-center"
              />
            </div>
          </div>
        </div>

        {/* SUBMIT BUTTON */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/10">
          <p className="text-xs text-slate-400">
            Al presionar transmitir, aparecerá en segundos en todos los equipos conectados.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] disabled:opacity-60 text-[#071104] text-sm font-bold cursor-pointer transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            {saving
              ? 'Transmitiendo...'
              : editing
                ? 'Guardar y Re-transmitir'
                : 'Transmitir en Vivo Ahora'}
          </button>
        </div>
      </form>

      {/* RIGHT: LIVE TV PREVIEW + SAVED CAMPAIGNS */}
      <div className="xl:col-span-5 space-y-6">
        {/* LIVE SMART TV PREVIEW MONITOR */}
        <div className="rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
              <Tv className="w-4 h-4 text-[#85E62E]" />
              Vista Previa en Smart TV
            </h3>
            <span className="text-xs font-mono text-amber-200">{durationSec}s en pantalla</span>
          </div>

          <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-white/15 bg-black shadow-inner">
            <img
              src={ARTWORK_ASSETS.centralAzucareroMajaguas}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/45" />
            <div className="absolute top-2.5 left-3 flex items-center gap-1.5 text-[10px] font-mono text-white/80">
              <span className="w-1.5 h-1.5 rounded-full bg-[#85E62E]" />
              CH 101 · EN VIVO
            </div>
            <BroadcastGraphic broadcast={previewBroadcast} preview />
          </div>
        </div>

        {/* SAVED CAMPAIGNS / HISTORY */}
        <div className="rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Avisos y Publicidades Guardadas ({broadcasts.length})
              </h3>
              <p className="text-xs text-slate-400">
                {activeCount > 0
                  ? `${activeCount} activa${activeCount > 1 ? 's' : ''} lista${activeCount > 1 ? 's' : ''} para pantallas conectadas`
                  : 'Ninguna campaña activa en este momento'}
              </p>
            </div>
          </div>

          {broadcasts.length === 0 ? (
            <div className="rounded-xl bg-[#07110E]/70 border border-white/10 p-6 text-center space-y-1.5">
              <Megaphone className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-slate-300">Aún no has enviado avisos</p>
              <p className="text-xs text-slate-400">
                Crea tu primer cintillo de texto, tarjeta con foto o video comercial a la izquierda.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
              {broadcasts.map((item) => {
                const kindInfo = KIND_META[item.kind] || KIND_META.ticker;
                const KindIcon = kindInfo.icon;
                const isBusy = busyId === item.id;

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl p-3.5 border transition-colors space-y-2.5 ${
                      item.isActive
                        ? 'bg-[#10241A]/90 border-[#85E62E]/40'
                        : 'bg-[#07110E]/80 border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-slate-300">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              item.isActive ? 'text-[#85E62E]' : 'text-slate-400'
                            }`}
                          >
                            <KindIcon className="w-3 h-3" />
                            {kindInfo.shortLabel}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="truncate text-amber-200/90">{item.sponsorName}</span>
                          <span className="text-slate-600">·</span>
                          <span className="inline-flex items-center gap-0.5 font-mono text-slate-400">
                            <Clock className="w-3 h-3" />
                            {item.durationSec}s
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white truncate mt-0.5">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-300 line-clamp-2 mt-0.5">{item.message}</p>
                      </div>
                      {item.isActive && (
                        <span className="shrink-0 text-[10px] font-semibold text-[#85E62E] uppercase tracking-wider">
                          Al aire
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRelaunch(item)}
                        className="tv-focus inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Transmitir ahora
                      </button>

                      {item.isActive && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStop(item)}
                          className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          <StopCircle className="w-3.5 h-3.5" />
                          Detener
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => loadForEdit(item)}
                        className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-slate-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(item)}
                        aria-label={`Eliminar ${item.title}`}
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
      </div>
    </section>
  );
};
