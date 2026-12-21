import React, { useRef, useState } from 'react';
import {
  Building2,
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
  COMPANY_VIDEO_CATEGORIES,
  COMPANY_VIDEO_LIMITS,
  MAJAGUAS_COMMUNITIES,
  type CompanyVideo,
  type CompanyVideoCategory,
} from '../types/tv';
import {
  createCompanyVideo,
  updateCompanyVideo,
  removeCompanyVideo,
} from '../lib/tvService';
import { LLANERO_CHANNEL_COVERS } from '../lib/defaultChannels';
import {
  uploadAdMediaFile,
  isUploadedMediaUri,
  deleteUploadedMediaAsset,
  formatBytes,
} from '../lib/mediaStorage';

interface CompanyChannelAdminTabProps {
  videos: CompanyVideo[];
  onBanner: (banner: { type: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

const COVER_PRESETS = LLANERO_CHANNEL_COVERS.slice(0, 8);
const SECTOR_PRESETS = [
  'Toda Portuguesa',
  ...MAJAGUAS_COMMUNITIES.slice(0, 7),
];

export const CompanyChannelAdminTab: React.FC<CompanyChannelAdminTabProps> = ({
  videos,
  onBanner,
}) => {
  const [editing, setEditing] = useState<CompanyVideo | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CompanyVideoCategory>('Conexiones');
  const [sector, setSector] = useState('Las Majaguas');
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
    setCategory('Conexiones');
    setSector('Las Majaguas');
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

  const loadForEdit = (vid: CompanyVideo) => {
    setEditing(vid);
    setTitle(vid.title);
    setCategory(vid.category);
    setSector(vid.sector || 'Las Majaguas');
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
        if (cleanName) setTitle(cleanName.slice(0, COMPANY_VIDEO_LIMITS.TITLE_MAX));
      }
      onBanner({
        type: 'success',
        text: `Video "${result.fileName}" subido. Pulsa "Publicar en Canal 16" para mostrarlo en los televisores.`,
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
      onBanner({ type: 'success', text: 'Foto de portada cargada y optimizada para Smart TV.' });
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

    if (!videoUrl.trim()) {
      onBanner({
        type: 'error',
        text:
          inputMode === 'upload'
            ? 'Primero sube un video desde tu teléfono o computadora.'
            : 'Pega el enlace del video (YouTube, Facebook, TikTok, .mp4 o .m3u8).',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        category,
        description,
        sector,
        videoUrl,
        coverUrl,
        sortOrder,
        isActive,
      };
      if (editing) {
        await updateCompanyVideo(editing.id, payload);
        onBanner({ type: 'success', text: `Video "${title.trim()}" actualizado en Canal 16.` });
      } else {
        await createCompanyVideo(payload);
        onBanner({
          type: 'success',
          text: `Video "${title.trim()}" publicado al instante en Canal Majaguas.net16.`,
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

  const handleToggleActive = async (vid: CompanyVideo) => {
    setBusyId(vid.id);
    try {
      await updateCompanyVideo(vid.id, {
        title: vid.title,
        category: vid.category,
        description: vid.description,
        sector: vid.sector,
        videoUrl: vid.videoUrl,
        coverUrl: vid.coverUrl,
        sortOrder: vid.sortOrder,
        isActive: !vid.isActive,
      });
      onBanner({
        type: 'success',
        text: `"${vid.title}" ${vid.isActive ? 'pausado' : 'activado'} en Canal 16.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cambiar el estado.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveOrder = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= videos.length) return;
    const current = videos[index];
    const swap = videos[targetIdx];
    setBusyId(current.id);
    try {
      await Promise.all([
        updateCompanyVideo(current.id, {
          title: current.title,
          category: current.category,
          description: current.description,
          sector: current.sector,
          videoUrl: current.videoUrl,
          coverUrl: current.coverUrl,
          sortOrder: targetIdx + 1,
          isActive: current.isActive,
        }),
        updateCompanyVideo(swap.id, {
          title: swap.title,
          category: swap.category,
          description: swap.description,
          sector: swap.sector,
          videoUrl: swap.videoUrl,
          coverUrl: swap.coverUrl,
          sortOrder: index + 1,
          isActive: swap.isActive,
        }),
      ]);
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo reordenar el video.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (vid: CompanyVideo) => {
    setBusyId(vid.id);
    try {
      await removeCompanyVideo(vid.id, vid.videoUrl);
      if (vid.coverUrl && isUploadedMediaUri(vid.coverUrl)) {
        await deleteUploadedMediaAsset(vid.coverUrl).catch(() => {});
      }
      if (editing?.id === vid.id) resetForm();
      onBanner({ type: 'success', text: `Video "${vid.title}" eliminado de Canal 16.` });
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
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: ADD / UPLOAD COMPANY VIDEO FORM */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#85E62E]" />
              {editing ? 'Editar Video de Canal 16' : 'Agregar Video a Canal Majaguas.net16'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Publica videos de conexiones de fibra, trabajos técnicos en campo, promociones e informativos de tu empresa.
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

        {/* SOURCE MODE TOGGLE: UPLOAD FROM DEVICE vs EXTERNAL URL */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            ¿Cómo quieres agregar el video?
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setInputMode('upload')}
              className={`tv-focus py-2.5 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 border transition-colors cursor-pointer ${
                inputMode === 'upload'
                  ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-white'
                  : 'bg-[#07110E] border-white/12 text-slate-300 hover:text-white'
              }`}
            >
              <Upload className="w-4 h-4 text-[#85E62E]" />
              Subir desde mi dispositivo
            </button>
            <button
              type="button"
              onClick={() => setInputMode('url')}
              className={`tv-focus py-2.5 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 border transition-colors cursor-pointer ${
                inputMode === 'url'
                  ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-white'
                  : 'bg-[#07110E] border-white/12 text-slate-300 hover:text-white'
              }`}
            >
              <Link2 className="w-4 h-4 text-amber-300" />
              Pegar Enlace (Instagram/YouTube/MP4)
            </button>
          </div>
        </div>

        {inputMode === 'upload' ? (
          <div className="rounded-xl bg-[#07110E] border border-dashed border-[#85E62E]/40 p-4 space-y-3">
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              onChange={handleVideoFileSelect}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-semibold text-white">
                  {uploadedFileSummary ? 'Video listo para publicar' : 'Selecciona el video de tu teléfono o PC'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {uploadedFileSummary ||
                    'MP4, WebM o MOV hasta 25 MB (para videos más largos usa Instagram, YouTube, Facebook, TikTok o Google Drive).'}
                </p>
              </div>
              <button
                type="button"
                disabled={uploadingVideo}
                onClick={() => videoInputRef.current?.click()}
                className="tv-focus inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#84DF2C] disabled:opacity-60 text-[#061104] text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {uploadingVideo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {uploadingVideo ? 'Subiendo...' : uploadedFileSummary ? 'Cambiar Video' : 'Elegir Video'}
              </button>
            </div>

            {uploadingVideo && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#85E62E] transition-all duration-200"
                    style={{ width: `${uploadPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#85E62E]">{uploadStatus}</p>
              </div>
            )}

            {!uploadingVideo && isUploadedMediaUri(videoUrl) && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Archivo guardado en la nube ({uploadedFileSummary || 'Listo'})</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <label htmlFor="corp-video-url" className="block text-xs font-semibold text-slate-300">
              Enlace del video (Instagram Reel, YouTube, Facebook, TikTok, .mp4 o .m3u8) *
            </label>
            <input
              id="corp-video-url"
              type="url"
              maxLength={COMPANY_VIDEO_LIMITS.URL_MAX}
              value={isUploadedMediaUri(videoUrl) ? '' : videoUrl}
              onChange={(e) => {
                setVideoUrl(e.target.value);
                setUploadedFileSummary('');
              }}
              placeholder="https://www.youtube.com/watch?v=... o https://.../instalacion.mp4"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-xs font-mono text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
            <p className="text-[11px] text-slate-400">
              Ideal para videos largos de alta duración sin límite de peso.
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="corp-title" className="block text-xs font-semibold text-slate-300">
            Título del video *
          </label>
          <input
            id="corp-title"
            type="text"
            required
            maxLength={COMPANY_VIDEO_LIMITS.TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Instalación de fibra óptica en Sector La Esperanza"
            className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label htmlFor="corp-category" className="block text-xs font-semibold text-slate-300">
              Tipo de contenido
            </label>
            <select
              id="corp-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as CompanyVideoCategory)}
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white focus:border-[#85E62E]"
            >
              {COMPANY_VIDEO_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="corp-sector" className="block text-xs font-semibold text-slate-300">
              Comunidad / Sector
            </label>
            <input
              id="corp-sector"
              type="text"
              maxLength={COMPANY_VIDEO_LIMITS.SECTOR_MAX}
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              placeholder="Ej. Las Majaguas, Agua Blanca..."
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        {/* Quick Sector Chips */}
        <div className="flex flex-wrap gap-1.5">
          {SECTOR_PRESETS.map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => setSector(loc)}
              className={`tv-focus px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition-colors ${
                sector === loc
                  ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-white'
                  : 'bg-[#07110E] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              {loc}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="corp-desc" className="block text-xs font-semibold text-slate-300">
            Descripción informativa (opcional)
          </label>
          <textarea
            id="corp-desc"
            rows={2}
            maxLength={COMPANY_VIDEO_LIMITS.DESCRIPTION_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Cuenta brevemente el trabajo realizado, plan disponible o aviso para los clientes..."
            className="tv-focus w-full px-3.5 py-2 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E] resize-none"
          />
        </div>

        {/* Cover Image Presets or Custom Upload */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-300">
              Miniatura / Portada del video
            </label>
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
              className="tv-focus inline-flex items-center gap-1 text-[11px] font-semibold text-[#85E62E] hover:text-white cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              {uploadingCover ? 'Subiendo foto...' : 'Subir foto propia'}
            </button>
          </div>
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
            Emitir en Canal 16 ahora
          </label>

          <button
            type="submit"
            disabled={saving || uploadingVideo}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] disabled:opacity-60 text-[#071104] text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Publicando...' : editing ? 'Guardar Cambios' : 'Publicar en Canal 16'}
          </button>
        </div>
      </form>

      {/* RIGHT: PLAYLIST OF PUBLISHED COMPANY VIDEOS */}
      <div className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Programación de Canal 16 ({videos.length})
          </h3>
          <p className="text-xs text-slate-400">
            Los videos activos se reproducen en orden continuo en todos los Smart TV de tus clientes.
          </p>
        </div>

        {videos.length === 0 ? (
          <div className="rounded-xl bg-[#07110E]/80 border border-white/10 p-8 text-center space-y-2">
            <Building2 className="w-7 h-7 text-amber-300/75 mx-auto" />
            <p className="text-sm font-semibold text-white">Aún no hay videos en tu canal</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Sube tu primer video de instalación de fibra, mantenimiento o informativo empresarial desde el formulario de la izquierda.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {videos.map((vid, idx) => {
              const isBusy = busyId === vid.id;
              return (
                <div
                  key={vid.id}
                  className="rounded-xl bg-[#07110E]/85 border border-white/10 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
                      <span className="font-mono tabular-nums font-bold text-[#85E62E]">
                        #{idx + 1}
                      </span>
                      <span>·</span>
                      <span className="text-amber-200">{vid.category}</span>
                      {vid.sector && (
                        <>
                          <span>·</span>
                          <span>{vid.sector}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className={vid.isActive ? 'text-emerald-400' : 'text-amber-400'}>
                        {vid.isActive ? 'Al aire' : 'Pausado'}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-white truncate mt-0.5">{vid.title}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">
                      {vid.sourceType === 'uploaded' ? 'Video subido desde dispositivo' : vid.videoUrl}
                    </p>
                  </div>

                  <div className="shrink-0 flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isBusy || idx === 0}
                      onClick={() => handleMoveOrder(idx, -1)}
                      title="Subir en el orden"
                      className="tv-focus p-1.5 rounded-lg bg-white/6 hover:bg-white/15 disabled:opacity-30 text-slate-200 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || idx === videos.length - 1}
                      onClick={() => handleMoveOrder(idx, 1)}
                      title="Bajar en el orden"
                      className="tv-focus p-1.5 rounded-lg bg-white/6 hover:bg-white/15 disabled:opacity-30 text-slate-200 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(vid)}
                      title={vid.isActive ? 'Pausar video' : 'Activar video'}
                      className="tv-focus p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer disabled:opacity-50"
                    >
                      {vid.isActive ? (
                        <PauseCircle className="w-4 h-4 text-amber-300" />
                      ) : (
                        <PlayCircle className="w-4 h-4 text-[#85E62E]" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => loadForEdit(vid)}
                      title="Editar video"
                      className="tv-focus p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer disabled:opacity-50"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(vid)}
                      title="Eliminar video"
                      className="tv-focus p-1.5 rounded-lg bg-red-500/12 hover:bg-red-500/24 text-red-300 cursor-pointer disabled:opacity-50"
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
    </section>
  );
};
