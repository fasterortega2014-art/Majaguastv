import React, { useMemo, useRef, useState } from 'react';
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
  CalendarClock,
  Repeat,
  Plus,
  Upload,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import {
  BROADCAST_LIMITS,
  type BroadcastCategory,
  type BroadcastKind,
  type BroadcastMessage,
  type BroadcastPosition,
  type BroadcastScheduleMode,
} from '../types/tv';
import {
  createBroadcast,
  updateBroadcast,
  relaunchBroadcast,
  stopBroadcast,
  removeBroadcast,
} from '../lib/tvService';
import {
  uploadAdMediaFile,
  deleteUploadedMediaAsset,
  isUploadedMediaUri,
  formatBytes,
} from '../lib/mediaStorage';
import { ARTWORK_ASSETS, LLANERO_CHANNEL_COVERS } from '../lib/defaultChannels';
import { BroadcastGraphic, getNextScheduledSlotLabel } from './LiveBroadcastOverlay';

interface BroadcastAdminTabProps {
  broadcasts: BroadcastMessage[];
  onBanner: (banner: { type: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

const DURATION_PRESETS = [15, 20, 30, 45, 60] as const;
const INTERVAL_PRESETS = [
  { min: 30, label: '30m' },
  { min: 60, label: '1h' },
  { min: 120, label: '2h' },
  { min: 180, label: '3h' },
  { min: 240, label: '4h' },
] as const;

const DAILY_TIME_PRESETS = [
  {
    label: '3x Día · Prime Llanero (Recomendado)',
    times: ['08:30', '13:00', '20:00'],
  },
  {
    label: '4x Día · Alto Impacto',
    times: ['09:00', '13:00', '18:30', '21:00'],
  },
  {
    label: '2x Día · Almuerzo y Noche',
    times: ['12:30', '20:00'],
  },
] as const;

const CORNER_OPTIONS: ReadonlyArray<{ value: BroadcastPosition; label: string }> = [
  { value: 'top-left', label: 'Esquina Sup. Izq.' },
  { value: 'top-right', label: 'Esquina Sup. Der.' },
  { value: 'bottom-left', label: 'Esquina Inf. Izq.' },
  { value: 'bottom-right', label: 'Esquina Inf. Der.' },
];

const KIND_META: Record<
  BroadcastKind,
  { label: string; shortLabel: string; description: string; icon: React.ComponentType<{ className?: string }> }
> = {
  ticker: {
    label: 'Cintillo de Texto',
    shortLabel: 'Cintillo',
    description: 'Franja delgada animada por el borde',
    icon: Type,
  },
  image_card: {
    label: 'Imagen en Esquina',
    shortLabel: 'Imagen',
    description: 'Mini tarjeta compacta en una esquina',
    icon: ImageIcon,
  },
  video_spot: {
    label: 'Video en Esquina',
    shortLabel: 'Video',
    description: 'Mini spot MP4 / M3U8 discreto en esquina',
    icon: Film,
  },
};

const QUICK_LOCAL_IMAGES = LLANERO_CHANNEL_COVERS.slice(0, 6);

function normalizeCornerForForm(pos: BroadcastPosition): BroadcastPosition {
  if (pos === 'right') return 'bottom-right';
  if (pos === 'left') return 'bottom-left';
  return pos;
}

export const BroadcastAdminTab: React.FC<BroadcastAdminTabProps> = ({ broadcasts, onBanner }) => {
  const [editing, setEditing] = useState<BroadcastMessage | null>(null);
  const [kind, setKind] = useState<BroadcastKind>('image_card');
  const [category, setCategory] = useState<BroadcastCategory>('publicidad');
  const [sponsorName, setSponsorName] = useState('Majaguas.net16 C.A');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [position, setPosition] = useState<BroadcastPosition>('bottom-right');
  const [durationSec, setDurationSec] = useState<number>(20);
  const [scheduleMode, setScheduleMode] = useState<BroadcastScheduleMode>('daily_times');
  const [scheduleTimes, setScheduleTimes] = useState<string[]>(['08:30', '13:00', '20:00']);
  const [newTimeInput, setNewTimeInput] = useState<string>('17:00');
  const [repeatEveryMin, setRepeatEveryMin] = useState<number>(120);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Device Image / Video Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploadedFileMeta, setUploadedFileMeta] = useState<{
    fileName: string;
    byteSize: number;
    mediaKind: 'image' | 'video';
  } | null>(null);

  const handleKindChange = (nextKind: BroadcastKind) => {
    setKind(nextKind);
    if (nextKind === 'ticker') {
      if (position !== 'top' && position !== 'bottom') {
        setPosition('bottom');
      }
    } else if (position === 'top' || position === 'bottom') {
      setPosition('bottom-right');
    }
  };

  const handleAddDailyTime = () => {
    const cleaned = newTimeInput.trim();
    if (!BROADCAST_LIMITS.TIME_REGEX.test(cleaned)) return;
    if (scheduleTimes.includes(cleaned)) return;
    if (scheduleTimes.length >= BROADCAST_LIMITS.MAX_DAILY_TIMES) {
      onBanner({
        type: 'warning',
        text: `Máximo ${BROADCAST_LIMITS.MAX_DAILY_TIMES} horarios diarios por campaña.`,
      });
      return;
    }
    setScheduleTimes((prev) => [...prev, cleaned].sort());
  };

  const handleRemoveDailyTime = (timeToRemove: string) => {
    setScheduleTimes((prev) => prev.filter((t) => t !== timeToRemove));
  };

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setMessage('');
    setContactInfo('');
    setWhatsappNumber('');
    setMediaUrl('');
    setUploadedFileMeta(null);
    setUploadProgress(0);
    setUploadStatus('');
    setDurationSec(20);
  };

  const handleDeviceFileUpload = async (file: File | null) => {
    if (!file) return;
    onBanner(null);
    setUploadingMedia(true);
    setUploadProgress(5);
    setUploadStatus('Leyendo archivo desde tu dispositivo...');

    try {
      const result = await uploadAdMediaFile(file, (pct, label) => {
        setUploadProgress(pct);
        setUploadStatus(label);
      });

      // Automatically match the campaign format to the uploaded file type
      if (result.mediaKind === 'video' && kind !== 'video_spot') {
        setKind('video_spot');
        if (position === 'top' || position === 'bottom') {
          setPosition('bottom-right');
        }
      } else if (result.mediaKind === 'image' && kind !== 'image_card') {
        setKind('image_card');
        if (position === 'top' || position === 'bottom') {
          setPosition('bottom-right');
        }
      }

      setMediaUrl(result.mediaUri);
      setUploadedFileMeta({
        fileName: result.fileName,
        byteSize: result.byteSize,
        mediaKind: result.mediaKind,
      });

      onBanner({
        type: 'success',
        text: `${result.mediaKind === 'video' ? 'Video' : 'Imagen'} "${result.fileName}" cargado (${formatBytes(result.byteSize)}) y listo en la vista previa.`,
      });
    } catch (err) {
      setUploadProgress(0);
      setUploadStatus('');
      onBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo subir el archivo desde tu dispositivo.',
      });
    } finally {
      setUploadingMedia(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleClearMedia = () => {
    setMediaUrl('');
    setUploadedFileMeta(null);
    setUploadProgress(0);
    setUploadStatus('');
  };

  const loadForEdit = (item: BroadcastMessage) => {
    setEditing(item);
    setKind(item.kind);
    setCategory(item.category);
    setSponsorName(item.sponsorName);
    setTitle(item.title);
    setMessage(item.message);
    setContactInfo(item.contactInfo);
    setWhatsappNumber(item.whatsappNumber || '');
    setMediaUrl(item.mediaUrl);
    setUploadedFileMeta(null);
    setUploadProgress(0);
    setUploadStatus('');
    setPosition(
      item.kind === 'ticker'
        ? item.position === 'top'
          ? 'top'
          : 'bottom'
        : normalizeCornerForForm(item.position)
    );
    setDurationSec(item.durationSec);
    setScheduleMode(item.scheduleMode || 'manual');
    setScheduleTimes(
      item.scheduleTimes && item.scheduleTimes.length > 0
        ? item.scheduleTimes
        : ['08:30', '13:00', '20:00']
    );
    setRepeatEveryMin(item.repeatEveryMin >= 15 ? item.repeatEveryMin : 120);
    onBanner(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onBanner(null);

    if (!title.trim() || !message.trim()) {
      onBanner({
        type: 'warning',
        text: 'Escribe un titular y el mensaje antes de guardar o transmitir.',
      });
      return;
    }

    if (kind === 'video_spot' && !mediaUrl.trim()) {
      onBanner({
        type: 'warning',
        text: 'Para un video publicitario sube un archivo desde tu dispositivo o pega un enlace directo (.mp4, .webm o .m3u8).',
      });
      return;
    }

    if (scheduleMode === 'daily_times' && scheduleTimes.length === 0) {
      onBanner({
        type: 'warning',
        text: 'Agrega al menos una hora diaria (ej. 08:30, 13:00, 20:00) o elige envío inmediato.',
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
        whatsappNumber: whatsappNumber.trim(),
        mediaUrl: kind === 'ticker' ? '' : mediaUrl.trim(),
        position,
        durationSec,
        scheduleMode,
        scheduleTimes: scheduleMode === 'daily_times' ? scheduleTimes : [],
        repeatEveryMin: scheduleMode === 'interval' ? repeatEveryMin : 0,
        isActive: true,
        broadcastNonce: editing ? Math.min(1_000_000, editing.broadcastNonce + 1) : 1,
      };

      const scheduleSummary =
        scheduleMode === 'daily_times'
          ? `Programada diariamente a las ${scheduleTimes.join(', ')}`
          : scheduleMode === 'interval'
            ? `Rotación automática cada ${repeatEveryMin} minutos`
            : `Transmitida en vivo por ${payload.durationSec}s`;

      if (editing) {
        await updateBroadcast(editing.id, payload);
        onBanner({
          type: 'success',
          text: `"${payload.title}" actualizada. ${scheduleSummary}.`,
        });
      } else {
        await createBroadcast(payload);
        onBanner({
          type: 'success',
          text: `"${payload.title}" activada en todos los televisores. ${scheduleSummary}.`,
        });
      }
      resetForm();
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar el aviso o publicidad.',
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
        text: `Transmitiendo "${item.title}" ahora mismo en todas las pantallas (${item.durationSec}s).`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al transmitir el anuncio.',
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
        text: `"${item.title}" pausada y retirada de las pantallas conectadas.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al detener la campaña.',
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
      if (isUploadedMediaUri(item.mediaUrl)) {
        const stillReferenced = broadcasts.some(
          (b) => b.id !== item.id && b.mediaUrl === item.mediaUrl
        );
        if (!stillReferenced) {
          await deleteUploadedMediaAsset(item.mediaUrl);
        }
      }
      if (editing?.id === item.id) {
        resetForm();
      }
      onBanner({
        type: 'success',
        text: `Campaña "${item.title}" eliminada.`,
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
            ? 'Comunicado importante'
            : 'Aviso de Majaguas.net16'),
      message:
        message.trim() ||
        (kind === 'ticker'
          ? 'Mensaje discreto pasando en el borde sin interrumpir el canal en vivo.'
          : 'Aparece compacto en la esquina sin tapar la programación del televisor.'),
      contactInfo: contactInfo.trim(),
      whatsappNumber: whatsappNumber.trim(),
      mediaUrl: kind === 'ticker' ? '' : mediaUrl.trim(),
      position,
      durationSec,
      scheduleMode,
      scheduleTimes,
      repeatEveryMin,
      isActive: true,
      broadcastNonce: 1,
      createdBy: 'preview',
      updatedAtMs: Date.now(),
    }),
    [
      editing?.id,
      kind,
      category,
      sponsorName,
      title,
      message,
      contactInfo,
      whatsappNumber,
      mediaUrl,
      position,
      durationSec,
      scheduleMode,
      scheduleTimes,
      repeatEveryMin,
    ]
  );

  const activeCount = broadcasts.filter((b) => b.isActive).length;

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: REAL-TIME COMPOSER + DAILY SCHEDULER */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-7 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-[#85E62E]" />
              {editing ? 'Editar Campaña de TV' : 'Avisos y Publicidad en Esquina'}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Diseño compacto en esquina para no tapar el video y programación automática diaria sin intervención manual.
            </p>
          </div>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="tv-focus shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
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
            {(['image_card', 'video_spot', 'ticker'] as BroadcastKind[]).map((k) => {
              const info = KIND_META[k];
              const Icon = info.icon;
              const selected = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKindChange(k)}
                  className={`tv-focus text-left rounded-xl p-3 border transition-colors cursor-pointer ${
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
                onClick={() => setCategory('publicidad')}
                className={`tv-focus py-2 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  category === 'publicidad'
                    ? 'bg-amber-400 text-[#120D03] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                Publicidad
              </button>
              <button
                type="button"
                onClick={() => setCategory('aviso')}
                className={`tv-focus py-2 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  category === 'aviso'
                    ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                Aviso ISP
              </button>
              <button
                type="button"
                onClick={() => setCategory('urgente')}
                className={`tv-focus py-2 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  category === 'urgente'
                    ? 'bg-red-500 text-white font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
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
              placeholder="Ej. Bodegón La Esperanza · Majaguas.net16"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        {/* 3. TITLE, MESSAGE & CONTACT */}
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="bcast-title" className="font-semibold text-slate-300">
                Titular corto *
              </label>
              <span className="text-slate-500 font-mono tabular-nums">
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
                  ? 'Ej. ¡Combo de quesos y víveres hoy!'
                  : 'Ej. Mantenimiento sector Santa Fe'
              }
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="bcast-msg" className="font-semibold text-slate-300">
                Mensaje breve *
              </label>
              <span className="text-slate-500 font-mono tabular-nums">
                {message.length}/{BROADCAST_LIMITS.MESSAGE_MAX}
              </span>
            </div>
            <textarea
              id="bcast-msg"
              required
              rows={2}
              maxLength={BROADCAST_LIMITS.MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                kind === 'ticker'
                  ? 'Texto completo que pasará suavemente por la pantalla...'
                  : 'Descripción corta (ideal 1-2 líneas para lectura cómoda desde el sofá)...'
              }
              className="tv-focus w-full px-3.5 py-2 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E] resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="bcast-whatsapp" className="block text-xs font-semibold text-emerald-300">
                WhatsApp del anunciante (crea QR escaneable)
              </label>
              <input
                id="bcast-whatsapp"
                type="text"
                maxLength={BROADCAST_LIMITS.WHATSAPP_MAX}
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="Ej. 0414-1234567"
                className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-emerald-400/30 text-sm font-mono text-white placeholder-slate-500 focus:border-[#85E62E]"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="bcast-contact" className="block text-xs font-semibold text-slate-300">
                Dirección o texto de contacto (opcional)
              </label>
              <input
                id="bcast-contact"
                type="text"
                maxLength={BROADCAST_LIMITS.CONTACT_MAX}
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="Ej. Frente al Central Las Majaguas"
                className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
              />
            </div>
          </div>
        </div>

        {/* 4. DEVICE FILE UPLOADER + OPTIONAL URL FOR CORNER IMAGE OR VIDEO */}
        {kind !== 'ticker' && (
          <div className="space-y-3 rounded-xl bg-[#07110E]/80 border border-amber-200/15 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-[#85E62E]" />
                {kind === 'video_spot'
                  ? 'Subir video desde tu dispositivo *'
                  : 'Subir imagen desde tu dispositivo'}
              </label>
              <span className="text-[11px] text-slate-400">
                {kind === 'video_spot'
                  ? 'MP4, WebM o MOV · máx. 25 MB'
                  : 'JPG, PNG, WebP o GIF · optimización automática'}
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept={
                kind === 'video_spot'
                  ? 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,image/*'
                  : 'image/*,video/mp4,video/webm,video/quicktime'
              }
              onChange={(e) => void handleDeviceFileUpload(e.target.files?.[0] || null)}
              className="hidden"
            />

            {/* Drag-and-drop / Tap-to-pick Device Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0] || null;
                void handleDeviceFileUpload(dropped);
              }}
              className={`rounded-xl border border-dashed p-4 transition-colors ${
                dragActive
                  ? 'border-[#85E62E] bg-[#6BBF1A]/12'
                  : 'border-amber-200/25 bg-[#0A1712]/80 hover:border-[#85E62E]/60'
              }`}
            >
              {uploadingMedia ? (
                <div className="space-y-2.5 py-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#85E62E]">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      {uploadStatus || 'Subiendo archivo...'}
                    </span>
                    <span className="font-mono tabular-nums text-amber-200">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#6BBF1A] to-amber-300 transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              ) : isUploadedMediaUri(mediaUrl) ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-[#85E62E] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {uploadedFileMeta?.fileName ||
                          (kind === 'video_spot'
                            ? 'Video subido desde tu dispositivo'
                            : 'Imagen subida desde tu dispositivo')}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {uploadedFileMeta
                          ? `${formatBytes(uploadedFileMeta.byteSize)} · Guardado y listo para todos los televisores`
                          : 'Archivo guardado en la nube · Visible en la vista previa derecha'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#85E62E]" />
                      Cambiar
                    </button>
                    <button
                      type="button"
                      onClick={handleClearMedia}
                      className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-xs text-red-200 cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      Quitar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-white">
                      {kind === 'video_spot'
                        ? 'Selecciona un video corto de tu teléfono o PC'
                        : 'Selecciona una foto o flyer de tu galería o PC'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {kind === 'video_spot'
                        ? 'Arrastra aquí o toca el botón · Se guarda automáticamente para todos los Smart TV'
                        : 'Arrastra aquí o toca el botón · Se optimiza sola para cargar rápido en Smart TV'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="tv-focus shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {kind === 'video_spot' ? 'Elegir Video' : 'Elegir Imagen'}
                  </button>
                </div>
              )}
            </div>

            {/* Optional External URL Fallback */}
            {!isUploadedMediaUri(mediaUrl) && (
              <div className="space-y-1.5">
                <label htmlFor="bcast-media" className="block text-[11px] font-medium text-slate-400">
                  {kind === 'video_spot'
                    ? 'O pega un enlace directo externo (.mp4, .webm o .m3u8):'
                    : 'O pega un enlace externo de imagen (.jpg, .png, .webp):'}
                </label>
                <input
                  id="bcast-media"
                  type="text"
                  maxLength={BROADCAST_LIMITS.MEDIA_URL_MAX}
                  value={mediaUrl}
                  onChange={(e) => {
                    setUploadedFileMeta(null);
                    setMediaUrl(e.target.value);
                  }}
                  placeholder={
                    kind === 'video_spot'
                      ? 'https://ejemplo.com/spot-15seg.mp4'
                      : 'https://ejemplo.com/producto.jpg'
                  }
                  className="tv-focus w-full px-3 py-2 rounded-lg bg-[#0A1712] border border-white/12 text-xs text-white font-mono placeholder-slate-500 focus:border-[#85E62E]"
                />
              </div>
            )}

            {kind === 'image_card' && (
              <div className="space-y-1.5 pt-0.5">
                <p className="text-[11px] text-slate-400">
                  Fotos locales rápidas (Las Majaguas):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_LOCAL_IMAGES.map((scene) => (
                    <button
                      key={scene.src}
                      type="button"
                      onClick={() => {
                        setUploadedFileMeta(null);
                        setMediaUrl(scene.src);
                      }}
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
                      onClick={handleClearMedia}
                      className="tv-focus px-2.5 py-1 rounded-lg text-[11px] bg-white/5 border border-white/10 text-slate-400 hover:text-white cursor-pointer"
                    >
                      Sin foto
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5. CORNER POSITION & DURATION */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              {kind === 'ticker' ? 'Ubicación del cintillo' : 'Esquina del televisor'}
            </label>
            {kind === 'ticker' ? (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: 'bottom', label: 'Borde Inferior' },
                    { value: 'top', label: 'Borde Superior' },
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
              <div className="grid grid-cols-2 gap-1.5">
                {CORNER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPosition(opt.value)}
                    className={`tv-focus py-2 px-2.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors whitespace-nowrap ${
                      normalizeCornerForForm(position) === opt.value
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
              Duración por aparición (segundos)
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {DURATION_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDurationSec(sec)}
                  className={`tv-focus px-2.5 py-2 rounded-lg text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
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
                className="tv-focus w-14 px-2 py-2 rounded-lg bg-[#07110E] border border-white/12 text-xs font-mono tabular-nums text-white text-center"
              />
            </div>
            <p className="text-[11px] text-slate-400">
              Recomendado: 15s–25s para imagen/video en esquina.
            </p>
          </div>
        </div>

        {/* 6. AUTOMATIC SCHEDULING (3X PER DAY / INTERVAL / MANUAL) */}
        <div className="space-y-3 rounded-xl bg-[#07110E]/80 border border-amber-200/15 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-white flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-amber-300" />
              3. Programación Automática en Televisores
            </label>
            <span className="text-[11px] text-slate-400">
              Se dispara sola sin que tengas que entrar al panel
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0B1713] border border-white/10">
            <button
              type="button"
              onClick={() => setScheduleMode('daily_times')}
              className={`tv-focus py-2 px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                scheduleMode === 'daily_times'
                  ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              Horas al Día (3x)
            </button>
            <button
              type="button"
              onClick={() => setScheduleMode('interval')}
              className={`tv-focus py-2 px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                scheduleMode === 'interval'
                  ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Repeat className="w-3.5 h-3.5 shrink-0" />
              Cada X minutos
            </button>
            <button
              type="button"
              onClick={() => setScheduleMode('manual')}
              className={`tv-focus py-2 px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                scheduleMode === 'manual'
                  ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              Solo 1 vez ahora
            </button>
          </div>

          {scheduleMode === 'daily_times' && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {DAILY_TIME_PRESETS.map((preset) => {
                  const activePreset =
                    preset.times.length === scheduleTimes.length &&
                    preset.times.every((t, idx) => scheduleTimes[idx] === t);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setScheduleTimes([...preset.times])}
                      className={`tv-focus px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        activePreset
                          ? 'bg-amber-400/20 border-amber-300 text-amber-200'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {scheduleTimes.map((t) => (
                  <div
                    key={t}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#10241A] border border-[#85E62E]/40 text-xs font-mono tabular-nums text-white"
                  >
                    <Clock className="w-3 h-3 text-[#85E62E]" />
                    <span>{t}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveDailyTime(t)}
                      aria-label={`Quitar horario ${t}`}
                      className="text-slate-400 hover:text-red-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}

                {scheduleTimes.length < BROADCAST_LIMITS.MAX_DAILY_TIMES && (
                  <div className="inline-flex items-center gap-1.5">
                    <input
                      type="time"
                      value={newTimeInput}
                      onChange={(e) => setNewTimeInput(e.target.value)}
                      aria-label="Nueva hora diaria"
                      className="tv-focus px-2.5 py-1.5 rounded-lg bg-[#0B1713] border border-white/15 text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddDailyTime}
                      className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/16 text-xs text-white cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agregar hora
                    </button>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Consejo comercial: <span className="text-amber-200">3 veces al día (08:30, 13:00 y 20:00)</span> cubre
                desayuno/noticias, almuerzo y noche familiar sin saturar al cliente. Si dos negocios coinciden a la misma hora, la app los reproduce uno después del otro automáticamente.
              </p>
            </div>
          )}

          {scheduleMode === 'interval' && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {INTERVAL_PRESETS.map((opt) => (
                  <button
                    key={opt.min}
                    type="button"
                    onClick={() => setRepeatEveryMin(opt.min)}
                    className={`tv-focus px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
                      repeatEveryMin === opt.min
                        ? 'bg-[#6BBF1A] text-[#071104] border-[#85E62E] font-bold'
                        : 'bg-[#0B1713] border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    Cada {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400">
                Ideal para paquetes patrocinados: sale automáticamente en todos los televisores cada {repeatEveryMin} minutos mientras esté activa.
              </p>
            </div>
          )}

          {scheduleMode === 'manual' && (
            <p className="text-[11px] text-slate-400">
              Se envía una sola vez de inmediato a todas las pantallas conectadas (ideal para avisos técnicos rápidos o mantenimientos).
            </p>
          )}
        </div>

        {/* SUBMIT BUTTON */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/10">
          <p className="text-xs text-slate-400">
            {scheduleMode === 'manual'
              ? 'Aparecerá al instante en todos los televisores.'
              : 'Quedará programada en automático y podrás probarla cuando quieras.'}
          </p>
          <button
            type="submit"
            disabled={saving || uploadingMedia}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] disabled:opacity-60 text-[#071104] text-sm font-bold cursor-pointer transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            {uploadingMedia
              ? 'Subiendo archivo...'
              : saving
                ? 'Guardando...'
                : editing
                  ? 'Guardar Cambios'
                  : scheduleMode === 'manual'
                    ? 'Transmitir Ahora'
                    : 'Activar Campaña Programada'}
          </button>
        </div>
      </form>

      {/* RIGHT: LIVE COMPACT CORNER PREVIEW + CAMPAIGN SCHEDULE LIST */}
      <div className="xl:col-span-5 space-y-6">
        <div className="rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
              <Tv className="w-4 h-4 text-[#85E62E]" />
              Vista Real en Pantalla (Tamaño Esquina)
            </h3>
            <span className="text-xs font-mono tabular-nums text-amber-200">
              {durationSec}s
            </span>
          </div>

          <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-white/15 bg-black shadow-inner">
            <img
              src={ARTWORK_ASSETS.centralAzucareroMajaguas}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-black/40" />
            <div className="absolute top-2 left-2.5 text-[10px] font-mono tabular-nums text-white/80">
              CH 101 · EN VIVO
            </div>
            <BroadcastGraphic broadcast={previewBroadcast} preview />
          </div>
          <p className="text-[11px] text-slate-400">
            Así se ve proporcionalmente en un Smart TV: ocupa menos de una esquina para no molestar al espectador.
          </p>
        </div>

        {/* SAVED CAMPAIGNS */}
        <div className="rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Campañas y Horarios ({broadcasts.length})
              </h3>
              <p className="text-xs text-slate-400">
                {activeCount > 0
                  ? `${activeCount} campaña${activeCount > 1 ? 's' : ''} activa${activeCount > 1 ? 's' : ''} en emisión`
                  : 'Ninguna campaña activa ahora'}
              </p>
            </div>
          </div>

          {broadcasts.length === 0 ? (
            <div className="rounded-xl bg-[#07110E]/70 border border-white/10 p-6 text-center space-y-1.5">
              <Megaphone className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-slate-300">Sin campañas todavía</p>
              <p className="text-xs text-slate-400">
                Crea una publicidad programada 3 veces al día o un aviso inmediato desde el formulario.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[470px] overflow-y-auto pr-1">
              {broadcasts.map((item) => {
                const kindInfo = KIND_META[item.kind] || KIND_META.ticker;
                const KindIcon = kindInfo.icon;
                const isBusy = busyId === item.id;
                const nextSlot = getNextScheduledSlotLabel(item);

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl p-3.5 border transition-colors space-y-2 ${
                      item.isActive
                        ? 'bg-[#10241A]/90 border-[#85E62E]/40'
                        : 'bg-[#07110E]/80 border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              item.isActive ? 'text-[#85E62E]' : 'text-slate-400'
                            }`}
                          >
                            <KindIcon className="w-3 h-3" />
                            {kindInfo.shortLabel}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="truncate text-amber-200/90 max-w-[140px]">
                            {item.sponsorName}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {item.durationSec}s
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white truncate mt-0.5">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-300 line-clamp-1 mt-0.5">{item.message}</p>
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                          {item.scheduleMode === 'daily_times' && item.scheduleTimes.length > 0 ? (
                            <>
                              <span className="text-amber-200/90">
                                Diario: {item.scheduleTimes.join(', ')}
                              </span>
                              {nextSlot && (
                                <>
                                  <span className="text-slate-600">·</span>
                                  <span className="text-[#85E62E]">Próx: {nextSlot}</span>
                                </>
                              )}
                            </>
                          ) : item.scheduleMode === 'interval' && item.repeatEveryMin > 0 ? (
                            <span className="text-amber-200/90">
                              Automático cada {item.repeatEveryMin} min
                            </span>
                          ) : (
                            <span>Envío manual inmediato</span>
                          )}
                        </div>
                      </div>
                      {item.isActive && (
                        <span className="shrink-0 text-[10px] font-semibold text-[#85E62E]">
                          Activa
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/10">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRelaunch(item)}
                        className="tv-focus inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Probar / Emitir ya
                      </button>

                      {item.isActive && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStop(item)}
                          className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <StopCircle className="w-3.5 h-3.5" />
                          Pausar
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => loadForEdit(item)}
                        className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-slate-200 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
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
