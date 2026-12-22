import React, { useRef, useState } from 'react';
import {
  Factory,
  Upload,
  Link2,
  Plus,
  Edit3,
  Trash2,
  PlayCircle,
  PauseCircle,
  X,
  CheckCircle2,
  Loader2,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
} from 'lucide-react';
import {
  INDUSTRY_VIDEO_CATEGORIES,
  INDUSTRY_VIDEO_LIMITS,
  type IndustryVideo,
  type IndustryVideoCategory,
} from '../types/tv';
import {
  createIndustryVideo,
  updateIndustryVideo,
  removeIndustryVideo,
} from '../lib/tvService';
import { LLANERO_CHANNEL_COVERS } from '../lib/defaultChannels';
import {
  uploadAdMediaFile,
  isUploadedMediaUri,
  deleteUploadedMediaAsset,
  formatBytes,
} from '../lib/mediaStorage';

interface IndustryChannelAdminTabProps {
  videos: IndustryVideo[];
  onBanner: (banner: { type: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

const COVER_PRESETS = LLANERO_CHANNEL_COVERS.slice(0, 8);
const AREA_PRESETS = [
  'Planta Principal',
  'Línea de Producción',
  'Control de Calidad',
  'Mantenimiento',
  'Despacho y Logística',
  'Administración',
  'Comunidad Las Majaguas',
];

export const IndustryChannelAdminTab: React.FC<IndustryChannelAdminTabProps> = ({
  videos,
  onBanner,
}) => {
  const [editing, setEditing] = useState<IndustryVideo | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<IndustryVideoCategory>('Proceso Productivo');
  const [area, setArea] = useState('Planta Principal');
  const [description, setDescription] = useState('');
  const [inputMode, setInputMode] = useState<'upload' | 'url'>('upload');
  const [videoUrl, setVideoUrl] = useState('');
  const [uploadedFileSummary, setUploadedFileSummary] = useState('');
  const [coverUrl, setCoverUrl] = useState(COVER_PRESETS[0]?.src || '');
  const [sortOrder, setSortOrder] = useState<number>(videos.length + 1);
  const [isActive, setIsActive] = useState(true);

  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setCategory('Proceso Productivo');
    setArea('Planta Principal');
    setDescription('');
    setInputMode('upload');
    setVideoUrl('');
    setUploadedFileSummary('');
    setCoverUrl(COVER_PRESETS[0]?.src || '');
    setSortOrder(videos.length + 1);
    setIsActive(true);
    setUploadPct(0);
    setUploadStatus('');
  };

  const loadForEdit = (vid: IndustryVideo) => {
    setEditing(vid);
    setTitle(vid.title);
    setCategory(vid.category);
    setArea(vid.area || 'Planta Principal');
    setDescription(vid.description);
    const isUp = isUploadedMediaUri(vid.videoUrl);
    setInputMode(isUp ? 'upload' : 'url');
    setVideoUrl(vid.videoUrl);
    setUploadedFileSummary(isUp ? 'Video cargado desde dispositivo' : '');
    setCoverUrl(vid.coverUrl || COVER_PRESETS[0]?.src || '');
    setSortOrder(vid.sortOrder);
    setIsActive(vid.isActive);
    onBanner(null);
  };

  const handleVideoFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    onBanner(null);
    setUploadingVideo(true);
    setUploadPct(5);
    setUploadStatus('Preparando video...');

    try {
      const prevUri = videoUrl;
      const result = await uploadAdMediaFile(file, (pct, label) => {
        setUploadPct(pct);
        setUploadStatus(label);
      });

      if (result.mediaKind !== 'video') {
        await deleteUploadedMediaAsset(result.mediaUri).catch(() => {});
        throw new Error('Selecciona un archivo de video (MP4, WebM o MOV).');
      }

      if (prevUri && isUploadedMediaUri(prevUri) && prevUri !== editing?.videoUrl) {
        await deleteUploadedMediaAsset(prevUri).catch(() => {});
      }

      setVideoUrl(result.mediaUri);
      setUploadedFileSummary(`${result.fileName} · ${formatBytes(result.byteSize)}`);
      if (!title.trim()) {
        const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (cleanName) setTitle(cleanName.slice(0, INDUSTRY_VIDEO_LIMITS.TITLE_MAX));
      }
      onBanner({
        type: 'success',
        text: `Video "${result.fileName}" subido. Pulsa "Publicar en TV Industria Majaguas" para mostrarlo en los televisores.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo subir el video desde tu dispositivo.',
      });
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleCoverFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    onBanner(null);
    setUploadingCover(true);
    try {
      const result = await uploadAdMediaFile(file);
      if (result.mediaKind !== 'image') {
        await deleteUploadedMediaAsset(result.mediaUri).catch(() => {});
        throw new Error('La portada debe ser una imagen (JPG, PNG o WebP).');
      }
      setCoverUrl(result.mediaUri);
      onBanner({ type: 'success', text: 'Foto de portada cargada para TV Industria Majaguas.' });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo subir la imagen de portada.',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onBanner(null);

    if (!title.trim()) {
      onBanner({ type: 'error', text: 'Escribe un título para el video.' });
      return;
    }
    if (!videoUrl.trim()) {
      onBanner({
        type: 'error',
        text:
          inputMode === 'upload'
            ? 'Primero sube un video desde tu dispositivo (MP4/WebM) o cambia a "Pegar Enlace".'
            : 'Pega un enlace de video (Instagram Reel, YouTube, Facebook, TikTok, Google Drive, .mp4 o .m3u8).',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        category,
        area: area.trim(),
        description: description.trim(),
        videoUrl: videoUrl.trim(),
        coverUrl: coverUrl.trim(),
        sortOrder: Number(sortOrder) || 1,
        isActive,
      };

      if (editing) {
        const oldUrl = editing.videoUrl;
        await updateIndustryVideo(editing.id, payload);
        if (oldUrl && oldUrl !== payload.videoUrl && isUploadedMediaUri(oldUrl)) {
          await deleteUploadedMediaAsset(oldUrl).catch(() => {});
        }
        onBanner({ type: 'success', text: `Video "${title.trim()}" actualizado en TV Industria Majaguas.` });
      } else {
        await createIndustryVideo(payload);
        onBanner({
          type: 'success',
          text: `¡Listo! "${title.trim()}" ya está disponible en TV Industria Majaguas para todos los clientes.`,
        });
      }
      resetForm();
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar el video.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (vid: IndustryVideo) => {
    setBusyId(vid.id);
    onBanner(null);
    try {
      await updateIndustryVideo(vid.id, {
        title: vid.title,
        category: vid.category,
        area: vid.area,
        description: vid.description,
        videoUrl: vid.videoUrl,
        coverUrl: vid.coverUrl,
        sortOrder: vid.sortOrder,
        isActive: !vid.isActive,
      });
      onBanner({
        type: 'success',
        text: `"${vid.title}" ${vid.isActive ? 'pausado' : 'activado'} en TV Industria Majaguas.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cambiar el estado del video.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReorder = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= videos.length) return;
    const current = videos[index];
    const swap = videos[targetIdx];
    setBusyId(current.id);
    try {
      const nextCurrentOrder = swap.sortOrder === current.sortOrder ? targetIdx + 1 : swap.sortOrder;
      const nextSwapOrder = swap.sortOrder === current.sortOrder ? index + 1 : current.sortOrder;
      await Promise.all([
        updateIndustryVideo(current.id, {
          title: current.title,
          category: current.category,
          area: current.area,
          description: current.description,
          videoUrl: current.videoUrl,
          coverUrl: current.coverUrl,
          sortOrder: nextCurrentOrder,
          isActive: current.isActive,
        }),
        updateIndustryVideo(swap.id, {
          title: swap.title,
          category: swap.category,
          area: swap.area,
          description: swap.description,
          videoUrl: swap.videoUrl,
          coverUrl: swap.coverUrl,
          sortOrder: nextSwapOrder,
          isActive: swap.isActive,
        }),
      ]);
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo reordenar la programación.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (vid: IndustryVideo) => {
    setBusyId(vid.id);
    onBanner(null);
    try {
      await removeIndustryVideo(vid.id, vid.videoUrl);
      if (editing?.id === vid.id) resetForm();
      onBanner({ type: 'success', text: `Video "${vid.title}" eliminado de TV Industria Majaguas.` });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar el video.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: PUBLISH / UPLOAD FORM */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-5 rounded-xl bg-[#0D1B16]/90 border border-amber-200/18 p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-400/15 border border-amber-300/35 flex items-center justify-center text-amber-300 shrink-0">
              <Factory className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                {editing ? 'Editar Video de TV Industria Majaguas' : 'Agregar Video a TV Industria Majaguas'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Proceso productivo, maquinaria, calidad e informativos para tus clientes
              </p>
            </div>
          </div>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="tv-focus p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-300 cursor-pointer"
              aria-label="Cancelar edición"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Source mode switch */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07110E] border border-white/10">
          <button
            type="button"
            onClick={() => setInputMode('upload')}
            className={`tv-focus h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              inputMode === 'upload'
                ? 'bg-[#6BBF1A] text-[#061104]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Subir Video Local
          </button>
          <button
            type="button"
            onClick={() => setInputMode('url')}
            className={`tv-focus h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              inputMode === 'url'
                ? 'bg-[#6BBF1A] text-[#061104]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Pegar Enlace
          </button>
        </div>

        {/* Upload or Link input */}
        {inputMode === 'upload' ? (
          <div className="space-y-2">
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={handleVideoFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingVideo}
              onClick={() => videoInputRef.current?.click()}
              className="tv-focus w-full p-4 rounded-xl border border-dashed border-amber-300/35 bg-[#07110E]/80 hover:bg-[#0B1C15] text-left flex items-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <div className="w-10 h-10 rounded-lg bg-amber-400/15 border border-amber-300/30 flex items-center justify-center text-amber-300 shrink-0">
                {uploadingVideo ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white">
                  {uploadingVideo
                    ? `${uploadStatus || 'Subiendo video...'} (${uploadPct}%)`
                    : 'Seleccionar video MP4 / WebM / MOV'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Ideal para clips livianos (hasta 5 MB, máx. 25 MB). Para videos largos usa &ldquo;Pegar Enlace&rdquo; (Instagram, YouTube o Google Drive): cargan al instante y no consumen cuota diaria de la base de datos.
                </p>
              </div>
            </button>

            {uploadingVideo && (
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#85E62E] transition-all duration-200"
                  style={{ width: `${Math.max(8, uploadPct)}%` }}
                />
              </div>
            )}

            {videoUrl && isUploadedMediaUri(videoUrl) && !uploadingVideo && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/12 border border-emerald-400/30 text-xs text-emerald-200">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#85E62E]" />
                  {uploadedFileSummary || 'Video subido listo para publicar'}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              Enlace del video (Instagram Reel, YouTube, Facebook, TikTok, Google Drive, .mp4 o .m3u8)
            </label>
            <input
              type="url"
              value={isUploadedMediaUri(videoUrl) ? '' : videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://www.instagram.com/reel/... o https://www.youtube.com/watch?v=..."
              maxLength={INDUSTRY_VIDEO_LIMITS.URL_MAX}
              className="tv-focus w-full h-10 px-3 rounded-lg bg-[#07110E] border border-amber-200/18 text-xs text-white placeholder:text-slate-500"
            />
          </div>
        )}

        {/* Title */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-300">Título del video</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={INDUSTRY_VIDEO_LIMITS.TITLE_MAX}
            placeholder="Ej: Proceso de molienda y empaquetado paso a paso"
            className="tv-focus w-full h-10 px-3 rounded-lg bg-[#07110E] border border-amber-200/18 text-sm text-white placeholder:text-slate-500"
          />
        </div>

        {/* Category + Area */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Categoría</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as IndustryVideoCategory)}
              className="tv-focus w-full h-10 px-3 rounded-lg bg-[#07110E] border border-amber-200/18 text-sm text-white"
            >
              {INDUSTRY_VIDEO_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Área o Planta</label>
            <input
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              maxLength={INDUSTRY_VIDEO_LIMITS.AREA_MAX}
              list="industry-area-presets"
              placeholder="Ej: Planta Principal"
              className="tv-focus w-full h-10 px-3 rounded-lg bg-[#07110E] border border-amber-200/18 text-sm text-white placeholder:text-slate-500"
            />
            <datalist id="industry-area-presets">
              {AREA_PRESETS.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-300">Descripción breve (opcional)</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={INDUSTRY_VIDEO_LIMITS.DESCRIPTION_MAX}
            placeholder="Explica qué etapa del proceso o información verán los clientes..."
            className="tv-focus w-full p-3 rounded-lg bg-[#07110E] border border-amber-200/18 text-xs text-white placeholder:text-slate-500 resize-none"
          />
        </div>

        {/* Cover photo */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-300">Portada del video</label>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleCoverFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
              className="tv-focus text-[11px] font-semibold text-[#85E62E] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              {uploadingCover ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <ImageIcon className="w-3 h-3" />
              )}
              Subir foto propia
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {COVER_PRESETS.map((preset) => {
              const selected = coverUrl === preset.src;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCoverUrl(preset.src)}
                  title={preset.label}
                  className={`tv-focus relative aspect-video rounded-lg overflow-hidden border cursor-pointer ${
                    selected
                      ? 'border-[#85E62E] ring-1 ring-[#85E62E]'
                      : 'border-white/10 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={preset.src}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Order + Active */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-300">Orden:</label>
            <input
              type="number"
              min={1}
              max={9999}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
              className="tv-focus w-20 h-9 px-2.5 rounded-lg bg-[#07110E] border border-amber-200/18 text-xs font-mono text-white"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 accent-[#6BBF1A]"
            />
            Emitir en TV Industria ahora
          </label>
        </div>

        <button
          type="submit"
          disabled={saving || uploadingVideo || uploadingCover}
          className="tv-focus w-full h-11 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] font-display text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {saving
            ? 'Publicando...'
            : editing
              ? 'Guardar Cambios'
              : 'Publicar en TV Industria Majaguas'}
        </button>
      </form>

      {/* RIGHT: PLAYLIST MANAGEMENT */}
      <div className="xl:col-span-7 rounded-xl bg-[#0D1B16]/90 border border-amber-200/18 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              Programación de TV Industria Majaguas ({videos.length})
            </h3>
            <p className="text-xs text-slate-400">
              Solo tú como administrador puedes subir, ordenar o pausar los videos de este canal.
            </p>
          </div>
        </div>

        {videos.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Factory className="w-10 h-10 text-amber-300/60 mx-auto" />
            <p className="text-sm font-medium text-white">
              Aún no hay videos en TV Industria Majaguas
            </p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Sube el primer video del proceso productivo o pega un enlace de YouTube, Facebook o Google Drive en el formulario de la izquierda.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {videos.map((vid, idx) => {
              const busy = busyId === vid.id;
              return (
                <div
                  key={vid.id}
                  className="p-3.5 rounded-xl bg-[#07110E]/85 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="font-mono tabular-nums font-bold text-amber-300">
                        #{String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>·</span>
                      <span className="text-amber-200 font-medium">{vid.category}</span>
                      {vid.area && (
                        <>
                          <span>·</span>
                          <span>{vid.area}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className={vid.isActive ? 'text-[#85E62E] font-semibold' : 'text-slate-500'}>
                        {vid.isActive ? 'Al aire' : 'Pausado'}
                      </span>
                    </div>
                    <p className="font-display text-sm font-bold text-white truncate">{vid.title}</p>
                    {vid.description && (
                      <p className="text-xs text-slate-400 line-clamp-1">{vid.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy || idx === 0}
                      onClick={() => handleReorder(idx, -1)}
                      title="Subir en la lista"
                      className="tv-focus p-2 rounded-lg bg-white/6 hover:bg-white/12 text-slate-200 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || idx === videos.length - 1}
                      onClick={() => handleReorder(idx, 1)}
                      title="Bajar en la lista"
                      className="tv-focus p-2 rounded-lg bg-white/6 hover:bg-white/12 text-slate-200 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleActive(vid)}
                      title={vid.isActive ? 'Pausar emisión' : 'Activar emisión'}
                      className="tv-focus p-2 rounded-lg bg-white/6 hover:bg-white/12 text-amber-300 disabled:opacity-35 cursor-pointer"
                    >
                      {vid.isActive ? (
                        <PauseCircle className="w-4 h-4" />
                      ) : (
                        <PlayCircle className="w-4 h-4 text-[#85E62E]" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => loadForEdit(vid)}
                      title="Editar video"
                      className="tv-focus p-2 rounded-lg bg-white/6 hover:bg-white/12 text-sky-300 disabled:opacity-35 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(vid)}
                      title="Eliminar video"
                      className="tv-focus p-2 rounded-lg bg-red-500/12 hover:bg-red-500/22 text-red-300 disabled:opacity-35 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
