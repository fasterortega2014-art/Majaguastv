import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  LayoutGrid,
  Factory,
  Cog,
  Megaphone,
  ShieldCheck,
  Users,
  GraduationCap,
  Play,
  SkipBack,
  SkipForward,
  Repeat,
  MapPin,
  Loader2,
  AlertCircle,
  RefreshCw,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  INDUSTRY_VIDEO_CATEGORIES,
  type IndustryVideo,
  type IndustryVideoCategory,
} from '../types/tv';
import { ARTWORK_ASSETS } from '../lib/defaultChannels';
import { isUploadedMediaUri, useResolvedMediaUrl } from '../lib/mediaStorage';
import { extractGoogleDriveFileId } from '../lib/liveEmbeds';
import { SocialLiveStage } from './SocialLiveStage';
import {
  applyQualityCapToHls,
  buildOptimizedHlsConfig,
  useQualityMode,
} from '../lib/bandwidthManager';

interface IndustryChannelSectionProps {
  videos: IndustryVideo[];
  isAdmin?: boolean;
  initialVideoId?: string | null;
  onOpenAdminUpload?: () => void;
}

const INDUSTRY_CATEGORY_META: Record<
  'Todos' | IndustryVideoCategory,
  { Icon: React.ComponentType<{ className?: string }>; label: string; colorClass: string }
> = {
  Todos: { Icon: LayoutGrid, label: 'Todos', colorClass: 'text-amber-300' },
  'Proceso Productivo': { Icon: Factory, label: 'Proceso Productivo', colorClass: 'text-amber-300' },
  Informativos: { Icon: Megaphone, label: 'Informativos', colorClass: 'text-sky-400' },
  'Calidad y Seguridad': { Icon: ShieldCheck, label: 'Calidad y Seguridad', colorClass: 'text-emerald-400' },
  Maquinaria: { Icon: Cog, label: 'Maquinaria', colorClass: 'text-orange-400' },
  Comunidad: { Icon: Users, label: 'Comunidad', colorClass: 'text-[#85E62E]' },
  Capacitacion: { Icon: GraduationCap, label: 'Capacitación', colorClass: 'text-violet-400' },
};

interface DirectIndustryVideoPlayerProps {
  video: IndustryVideo;
  onEnded: () => void;
}

const DirectIndustryVideoPlayer: React.FC<DirectIndustryVideoPlayerProps> = ({
  video,
  onEnded,
}) => {
  const { resolvedUrl, loading: mediaLoading, error: mediaError } = useResolvedMediaUrl(
    video.videoUrl
  );
  const { resolvedUrl: resolvedPoster } = useResolvedMediaUrl(video.coverUrl);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [qualityMode] = useQualityMode();
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;
  const [playError, setPlayError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);

  const gdriveId = useMemo(
    () => (!isUploadedMediaUri(video.videoUrl) ? extractGoogleDriveFileId(video.videoUrl) : null),
    [video.videoUrl]
  );

  const playableSrc = useMemo(() => {
    if (gdriveId) {
      return `/api/gdrive-stream?id=${encodeURIComponent(gdriveId)}`;
    }
    return resolvedUrl;
  }, [gdriveId, resolvedUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !playableSrc) return;

    setPlayError(null);
    setIsMuted(false);
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls =
      !isUploadedMediaUri(video.videoUrl) &&
      !gdriveId &&
      playableSrc.toLowerCase().includes('.m3u8');

    const tryAutoPlay = () => {
      el.muted = false;
      const p = el.play();
      if (p !== undefined) {
        p.then(() => {
          setIsPlaying(true);
          setIsMuted(false);
        }).catch(() => {
          el.muted = true;
          setIsMuted(true);
          el.play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        });
      }
    };

    if (isHls && Hls.isSupported()) {
      const hls = new Hls(buildOptimizedHlsConfig(qualityModeRef.current, 'vod'));
      hlsRef.current = hls;
      hls.loadSource(playableSrc);
      hls.attachMedia(el);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyQualityCapToHls(hls, qualityModeRef.current);
        tryAutoPlay();
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          setPlayError('No se pudo cargar este video ahora. Pulsa Reintentar o avanza al siguiente.');
        }
      });
    } else {
      el.src = playableSrc;
      el.load();
      tryAutoPlay();
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [playableSrc, video.videoUrl, gdriveId, retryKey]);

  useEffect(() => {
    if (hlsRef.current) {
      applyQualityCapToHls(hlsRef.current, qualityMode);
    }
  }, [qualityMode]);

  const handleCenteredPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = false;
    el.volume = 1;
    setIsMuted(false);
    el.play().then(() => setIsPlaying(true)).catch(() => {});
  };

  if (mediaLoading && !gdriveId) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#060E0B] text-slate-200 p-6">
        <Loader2 className="w-8 h-8 text-amber-300 animate-spin" />
        <p className="text-sm font-medium">Cargando video de TV Industria Majaguas...</p>
      </div>
    );
  }

  if ((mediaError && !gdriveId) || playError || !playableSrc) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#060E0B] text-slate-200 p-6 text-center">
        <AlertCircle className="w-8 h-8 text-amber-300" />
        <p className="text-sm font-medium max-w-md">
          {playError || 'No se pudo cargar este video de TV Industria Majaguas.'}
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((n) => n + 1)}
          className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#84DF2C] text-[#061104] text-xs font-bold cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-black flex items-center justify-center">
      <video
        ref={videoRef}
        controls
        playsInline
        preload="metadata"
        poster={resolvedPoster || ARTWORK_ASSETS.centralAzucareroMajaguas}
        onPlaying={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={onEnded}
        onError={() =>
          setPlayError('Error al reproducir este video. Verifica el formato MP4/WebM o avanza al siguiente.')
        }
        className="w-full h-full object-contain bg-black"
      />

      {!isPlaying && (
        <button
          type="button"
          data-tv-autofocus="true"
          onClick={handleCenteredPlay}
          className="tv-focus absolute z-20 inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-base sm:text-lg font-bold shadow-[0_18px_45px_rgba(0,0,0,0.8)] cursor-pointer"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>Reproducir</span>
        </button>
      )}

      {isPlaying && isMuted && (
        <button
          type="button"
          data-tv-autofocus="true"
          onClick={handleCenteredPlay}
          className="tv-focus absolute z-20 inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-base font-bold shadow-[0_18px_45px_rgba(0,0,0,0.8)] cursor-pointer"
        >
          <Volume2 className="w-5 h-5" />
          <span>Activar Sonido</span>
        </button>
      )}

      {/* Discreet Channel Bug (top-right corner) */}
      <div className="pointer-events-none absolute top-3.5 right-4 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/60 backdrop-blur-md border border-amber-300/25">
        <Factory className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="font-mono text-[11px] font-bold text-amber-200 tracking-wide whitespace-nowrap">
          TV INDUSTRIA MAJAGUAS
        </span>
      </div>
    </div>
  );
};

interface IndustryVideoCardCoverProps {
  coverUrl: string;
  alt: string;
}

const IndustryVideoCardCover: React.FC<IndustryVideoCardCoverProps> = ({ coverUrl, alt }) => {
  const { resolvedUrl } = useResolvedMediaUrl(coverUrl);
  const src = resolvedUrl || ARTWORK_ASSETS.centralAzucareroMajaguas;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-300"
    />
  );
};

export const IndustryChannelSection: React.FC<IndustryChannelSectionProps> = ({
  videos,
  isAdmin = false,
  initialVideoId,
  onOpenAdminUpload,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | IndustryVideoCategory>('Todos');
  const [activeId, setActiveId] = useState<string>(() =>
    initialVideoId && videos.some((v) => v.id === initialVideoId)
      ? initialVideoId
      : videos[0]?.id || ''
  );
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);

  useEffect(() => {
    if (initialVideoId && videos.some((v) => v.id === initialVideoId)) {
      setActiveId(initialVideoId);
    }
  }, [initialVideoId, videos]);

  useEffect(() => {
    if (videos.length === 0) {
      setActiveId('');
      return;
    }
    if (!videos.some((v) => v.id === activeId)) {
      setActiveId(videos[0].id);
    }
  }, [videos, activeId]);

  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<'Todos' | IndustryVideoCategory, number>> = {
      Todos: videos.length,
    };
    for (const v of videos) {
      counts[v.category] = (counts[v.category] || 0) + 1;
    }
    return counts;
  }, [videos]);

  const availableCategories = useMemo(
    () => INDUSTRY_VIDEO_CATEGORIES.filter((c) => (categoryCounts[c] || 0) > 0),
    [categoryCounts]
  );

  const filteredVideos = useMemo(
    () => videos.filter((v) => selectedCategory === 'Todos' || v.category === selectedCategory),
    [videos, selectedCategory]
  );

  const activeVideo = useMemo(
    () => videos.find((v) => v.id === activeId) || videos[0] || null,
    [videos, activeId]
  );

  const activeIndex = useMemo(
    () => (activeVideo ? videos.findIndex((v) => v.id === activeVideo.id) : -1),
    [videos, activeVideo]
  );

  const stepVideo = useCallback(
    (delta: 1 | -1) => {
      if (videos.length === 0) return;
      const idx = videos.findIndex((v) => v.id === activeVideo?.id);
      const nextIdx = (idx + delta + videos.length) % videos.length;
      setActiveId(videos[nextIdx].id);
    },
    [videos, activeVideo?.id]
  );

  const handleVideoEnded = useCallback(() => {
    if (!autoAdvance || videos.length <= 1) return;
    stepVideo(1);
  }, [autoAdvance, videos.length, stepVideo]);

  if (videos.length === 0) {
    return (
      <section className="rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/18 p-8 md:p-12 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-400/15 border border-amber-300/35 flex items-center justify-center mx-auto">
          <Factory className="w-7 h-7 text-amber-300" />
        </div>
        <div className="space-y-1.5 max-w-xl mx-auto">
          <p className="text-xs font-semibold text-amber-300">
            TV Industria Majaguas · Las Majaguas, Portuguesa
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white">
            Canal Productivo e Informativo
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Aquí se mostrarán los videos del proceso productivo, maquinaria, control de calidad,
            capacitación y avisos informativos de nuestra industria en Las Majaguas.
          </p>
        </div>
        {isAdmin && onOpenAdminUpload && (
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenAdminUpload}
              className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-bold cursor-pointer shadow-lg"
            >
              <Upload className="w-4 h-4" />
              Subir Primer Video en Panel ISP
            </button>
          </div>
        )}
      </section>
    );
  }

  const activeMeta = activeVideo
    ? INDUSTRY_CATEGORY_META[activeVideo.category] || INDUSTRY_CATEGORY_META['Proceso Productivo']
    : INDUSTRY_CATEGORY_META.Todos;
  const ActiveIcon = activeMeta.Icon;
  const isDirectOrUploaded =
    activeVideo?.sourceType === 'uploaded' || activeVideo?.sourceType === 'direct';

  return (
    <section className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-amber-300">
            TV Industria Majaguas · Señal Oficial
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
            Proceso Productivo e Informativos
          </h1>
          <p className="text-xs text-slate-300/85 mt-1">
            Conoce de cerca las operaciones, maquinaria, control de calidad y noticias de la industria en Las Majaguas.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && onOpenAdminUpload && (
            <button
              type="button"
              onClick={onOpenAdminUpload}
              className="tv-focus h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border bg-amber-400/15 border-amber-300/35 text-amber-200 hover:bg-amber-400/25 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Subir video
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoAdvance((v) => !v)}
            className={`tv-focus h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors cursor-pointer whitespace-nowrap ${
              autoAdvance
                ? 'bg-[#6BBF1A]/20 border-[#85E62E]/45 text-[#B7F86E]'
                : 'bg-[#0D1B16]/88 border-white/15 text-slate-300 hover:text-white'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            {autoAdvance ? 'Emisión Continua Activa' : 'Emisión Continua Pausada'}
          </button>
        </div>
      </div>

      {/* MAIN CENTERED 16:9 TV STAGE */}
      {activeVideo && (
        <div className="max-w-5xl mx-auto rounded-2xl overflow-hidden bg-[#0A1611] border border-amber-200/20 shadow-[0_24px_70px_rgba(0,0,0,0.72)]">
          <div className="relative aspect-video w-full max-h-[64vh] mx-auto bg-black flex items-center justify-center">
            {isDirectOrUploaded ? (
              <DirectIndustryVideoPlayer
                key={activeVideo.id}
                video={activeVideo}
                onEnded={handleVideoEnded}
              />
            ) : (
              <SocialLiveStage
                key={activeVideo.id}
                streamUrl={activeVideo.videoUrl}
                title={activeVideo.title}
                subtitle={activeVideo.area || activeVideo.category}
                coverUrl={activeVideo.coverUrl}
              />
            )}
          </div>

          {/* NOW PLAYING INFO & CONTROLS */}
          <div className="p-4 sm:p-5 bg-[#0D1B16]/95 border-t border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <ActiveIcon className={`w-3.5 h-3.5 ${activeMeta.colorClass}`} />
                  {activeMeta.label}
                </span>
                {activeVideo.area && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-200">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      {activeVideo.area}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-mono tabular-nums text-[#85E62E] font-semibold">
                  Video {activeIndex + 1} de {videos.length}
                </span>
              </div>

              <h2 className="font-display text-lg md:text-xl font-bold text-white leading-snug">
                {activeVideo.title}
              </h2>

              {activeVideo.description && (
                <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-3xl">
                  {activeVideo.description}
                </p>
              )}
            </div>

            {videos.length > 1 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => stepVideo(-1)}
                  className="tv-focus h-10 px-3.5 rounded-xl bg-white/8 hover:bg-white/16 border border-white/14 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <SkipBack className="w-4 h-4" />
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={() => stepVideo(1)}
                  className="tv-focus h-10 px-4 rounded-xl bg-[#6BBF1A] hover:bg-[#84DF2C] text-[#061104] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  Siguiente
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CATEGORY FILTER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-lg font-bold text-white">
          Programación de TV Industria Majaguas ({filteredVideos.length})
        </h3>

        <div className="flex items-center gap-1.5 overflow-x-auto tv-scroll pb-1 max-w-full">
          {(['Todos', ...availableCategories] as const).map((cat) => {
            const active = selectedCategory === cat;
            const { Icon, label, colorClass } = INDUSTRY_CATEGORY_META[cat];
            const count = categoryCounts[cat] || 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`tv-focus inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                  active
                    ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold'
                    : 'bg-[#0D1B16]/88 border-amber-200/14 text-slate-200 hover:bg-[#13261F] hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#061104]' : colorClass}`} />
                <span>{label}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    active ? 'text-[#061104]/80 font-bold' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SMART TV VIDEO GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredVideos.map((vid, idx) => {
          const isCurrent = vid.id === activeVideo?.id;
          const meta =
            INDUSTRY_CATEGORY_META[vid.category] || INDUSTRY_CATEGORY_META['Proceso Productivo'];
          const CatIcon = meta.Icon;

          return (
            <button
              key={vid.id}
              type="button"
              onClick={() => {
                setActiveId(vid.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`tv-focus group text-left rounded-xl overflow-hidden flex flex-col transition-all duration-150 cursor-pointer border ${
                isCurrent
                  ? 'bg-[#102619] border-[#85E62E] ring-1 ring-[#85E62E]/50 shadow-[0_14px_34px_rgba(107,191,26,0.18)]'
                  : 'bg-[#0D1B16]/90 border-amber-200/14 hover:border-amber-300/45 hover:-translate-y-0.5'
              }`}
            >
              <div className="relative aspect-video w-full bg-[#07110E] overflow-hidden">
                <IndustryVideoCardCover coverUrl={vid.coverUrl} alt={vid.title} />
                <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-[#06100C]/25 to-transparent" />
                <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                  <span className="font-mono tabular-nums text-xs font-bold text-amber-300">
                    #{String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-[#6BBF1A] group-hover:bg-[#84DF2C] text-[#061104] flex items-center justify-center shrink-0 shadow-md">
                    <Play className="w-4 h-4 fill-current" />
                  </span>
                </div>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-amber-200/90">
                    <CatIcon className={`w-3.5 h-3.5 shrink-0 ${meta.colorClass}`} />
                    <span className="truncate">{meta.label}</span>
                    {vid.area && (
                      <>
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className="text-slate-300 truncate">{vid.area}</span>
                      </>
                    )}
                  </div>
                  <h4 className="font-display text-sm font-bold text-white line-clamp-2 leading-snug">
                    {vid.title}
                  </h4>
                  {vid.description && (
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {vid.description}
                    </p>
                  )}
                </div>

                <div className="pt-2 border-t border-white/8 flex items-center justify-between text-xs">
                  <span className={isCurrent ? 'text-[#85E62E] font-semibold' : 'text-slate-300'}>
                    {isCurrent ? 'En emisión ahora' : 'Reproducir video'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {vid.sourceType === 'uploaded'
                      ? 'Video local'
                      : vid.sourceType === 'youtube'
                        ? 'YouTube'
                        : vid.sourceType === 'facebook'
                          ? 'Facebook'
                          : vid.sourceType === 'tiktok'
                            ? 'TikTok'
                            : 'Video HD'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
