import React, { useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Plus,
  Edit3,
  Trash2,
  Megaphone,
  CheckCircle2,
  AlertTriangle,
  X,
  PauseCircle,
  PlayCircle,
  Loader2,
  Sparkles,
  Star,
  Play,
  Upload,
} from 'lucide-react';
import {
  FOOTBALL_COMPETITIONS,
  FOOTBALL_HIGHLIGHT_LIMITS,
  SCHEMA_LIMITS,
  type FootballCompetition,
  type FootballHighlight,
} from '../types/tv';
import {
  createBroadcast,
  createFootballHighlight,
  updateFootballHighlight,
  removeFootballHighlight,
} from '../lib/tvService';
import {
  extractGoogleDriveFileId,
  extractYouTubeVideoId,
  getYouTubePosterUrl,
  resolveVodEmbedUrl,
} from '../lib/liveEmbeds';
import {
  isUploadedMediaUri,
  uploadAdMediaFile,
  useResolvedMediaUrl,
} from '../lib/mediaStorage';
import { ARTWORK_ASSETS } from '../lib/defaultChannels';

interface FootballAdminTabProps {
  highlights: FootballHighlight[];
  onBanner: (banner: { type: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

function getTodayLabel(): string {
  try {
    return new Intl.DateTimeFormat('es-VE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isDirectMediaStreamUrl(rawUrl: string): boolean {
  const clean = rawUrl.trim().toLowerCase().split('?')[0].split('#')[0];
  return /\.(m3u8|mp4|webm|mov|m4v|ogg|ts)$/.test(clean);
}

function getSafeHttpsWebEmbedUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || isDirectMediaStreamUrl(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function detectSourceSummary(url: string): {
  valid: boolean;
  label: string;
  detail: string;
  youtubeId: string | null;
  gdriveId: string | null;
  webEmbedUrl: string | null;
  isUploaded: boolean;
} {
  const trimmed = url.trim();
  if (!trimmed) {
    return {
      valid: false,
      label: '',
      detail: '',
      youtubeId: null,
      gdriveId: null,
      webEmbedUrl: null,
      isUploaded: false,
    };
  }
  if (isUploadedMediaUri(trimmed)) {
    return {
      valid: true,
      label: 'Video subido desde tu dispositivo',
      detail: 'Se reproduce 100% directo dentro de la app sin bloqueos externos.',
      youtubeId: null,
      gdriveId: null,
      webEmbedUrl: null,
      isUploaded: true,
    };
  }
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return {
      valid: true,
      label: 'Video / En Vivo de YouTube detectado',
      detail: `ID ${ytId} · Pulsa «Probar video aquí» para confirmar que permite verlo completo dentro de la app.`,
      youtubeId: ytId,
      gdriveId: null,
      webEmbedUrl: null,
      isUploaded: false,
    };
  }
  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return {
      valid: true,
      label: 'Video de Google Drive listo',
      detail: 'Se reproduce 100% nativo en pantalla completa dentro de la app (asegúrate que el enlace sea público).',
      youtubeId: null,
      gdriveId: driveId,
      webEmbedUrl: null,
      isUploaded: false,
    };
  }
  const thirdParty = resolveVodEmbedUrl(trimmed);
  if (thirdParty) {
    return {
      valid: true,
      label: `Video de ${thirdParty.providerLabel} listo`,
      detail: 'Se reproduce incrustado en pantalla completa dentro de la app sin salir.',
      youtubeId: null,
      gdriveId: null,
      webEmbedUrl: null,
      isUploaded: false,
    };
  }
  if (isDirectMediaStreamUrl(trimmed) && SCHEMA_LIMITS.STREAM_URL_REGEX.test(trimmed)) {
    return {
      valid: true,
      label: 'Señal / video directo (.m3u8 / .mp4)',
      detail: 'Se reproduce 100% nativo en pantalla completa dentro de la app.',
      youtubeId: null,
      gdriveId: null,
      webEmbedUrl: null,
      isUploaded: false,
    };
  }
  const webEmbed = getSafeHttpsWebEmbedUrl(trimmed);
  if (webEmbed) {
    return {
      valid: true,
      label: 'Reproductor web incrustado (HTTPS)',
      detail:
        'Se abre dentro de la app en modo protegido sin ventanas emergentes. Pulsa «Probar video aquí» para verificar que el servidor permita reproducción incrustada.',
      youtubeId: null,
      gdriveId: null,
      webEmbedUrl: webEmbed,
      isUploaded: false,
    };
  }
  return {
    valid: false,
    label: 'Enlace no reconocido',
    detail:
      'Pega un enlace que comience por https:// (YouTube, reproductor embed HTTPS, Google Drive, .m3u8 o .mp4) o sube un video.',
    youtubeId: null,
    gdriveId: null,
    webEmbedUrl: null,
    isUploaded: false,
  };
}

const AdminThumbPreview: React.FC<{ src: string; alt: string; className?: string }> = ({
  src,
  alt,
  className = '',
}) => {
  const { resolvedUrl } = useResolvedMediaUrl(src);
  return (
    <img
      src={resolvedUrl || ARTWORK_ASSETS.sports}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={(e) => {
        e.currentTarget.src = ARTWORK_ASSETS.sports;
      }}
      className={className}
    />
  );
};

export const FootballAdminTab: React.FC<FootballAdminTabProps> = ({ highlights, onBanner }) => {
  const [editing, setEditing] = useState<FootballHighlight | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [title, setTitle] = useState('');
  const [homeTeam, setHomeTeam] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [score, setScore] = useState('');
  const [competition, setCompetition] = useState<FootballCompetition>('Champions League');
  const [matchDate, setMatchDate] = useState<string>(() => getTodayLabel());
  const [notes, setNotes] = useState('');
  const [featured, setFeatured] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [showLiveTest, setShowLiveTest] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sourceInfo = useMemo(() => detectSourceSummary(youtubeUrl), [youtubeUrl]);

  const previewThumbnail = useMemo(() => {
    const trimmed = youtubeUrl.trim();
    if (!trimmed || sourceInfo.isUploaded) return '';
    const ytPoster = getYouTubePosterUrl(trimmed);
    if (ytPoster) return ytPoster;
    if (sourceInfo.gdriveId) {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(sourceInfo.gdriveId)}&sz=w1000`;
    }
    return '';
  }, [youtubeUrl, sourceInfo.isUploaded, sourceInfo.gdriveId]);

  const { resolvedUrl: resolvedUploadedVideoUrl } = useResolvedMediaUrl(
    sourceInfo.isUploaded ? youtubeUrl : ''
  );

  const resetForm = () => {
    setEditing(null);
    setYoutubeUrl('');
    setTitle('');
    setHomeTeam('');
    setAwayTeam('');
    setScore('');
    setCompetition('Champions League');
    setMatchDate(getTodayLabel());
    setNotes('');
    setFeatured(false);
    setIsActive(true);
    setShowLiveTest(false);
    setUploadStatus('');
  };

  const loadForEdit = (item: FootballHighlight) => {
    setEditing(item);
    setYoutubeUrl(item.youtubeUrl);
    setTitle(item.title);
    setHomeTeam(item.homeTeam);
    setAwayTeam(item.awayTeam);
    setScore(item.score);
    setCompetition(item.competition);
    setMatchDate(item.matchDate);
    setNotes(item.notes);
    setFeatured(item.featured);
    setIsActive(item.isActive);
    setShowLiveTest(false);
    onBanner(null);
  };

  const handleFetchYoutubeTitle = async (urlOverride?: string) => {
    const candidate = (urlOverride ?? youtubeUrl).trim();
    const vid = extractYouTubeVideoId(candidate);
    if (!vid) return;
    setLoadingMeta(true);
    try {
      const canonical = `https://www.youtube.com/watch?v=${vid}`;
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`
      );
      if (res.ok) {
        const data = (await res.json()) as { title?: string };
        if (data.title && typeof data.title === 'string') {
          setTitle(data.title.trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.TITLE_MAX));
        }
      }
    } catch {
      // Optional enhancement: ignore network/CORS errors silently
    } finally {
      setLoadingMeta(false);
    }
  };

  const handleYoutubeUrlChange = (nextUrl: string) => {
    setYoutubeUrl(nextUrl);
    setShowLiveTest(false);
    if (!title.trim() && extractYouTubeVideoId(nextUrl)) {
      void handleFetchYoutubeTitle(nextUrl);
    }
  };

  const handleUploadLocalVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onBanner(null);
    setUploadingVideo(true);
    setUploadStatus('Preparando video...');
    try {
      const uploaded = await uploadAdMediaFile(file, (_pct, label) => {
        setUploadStatus(label);
      });
      if (uploaded.mediaKind !== 'video') {
        throw new Error('Selecciona un archivo de video (.mp4, .webm o .mov).');
      }
      setYoutubeUrl(uploaded.mediaUri);
      if (!title.trim()) {
        setTitle(
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[_-]+/g, ' ')
            .trim()
            .slice(0, FOOTBALL_HIGHLIGHT_LIMITS.TITLE_MAX)
        );
      }
      setShowLiveTest(true);
      onBanner({
        type: 'success',
        text: 'Video cargado listo. Completa los equipos/torneo si deseas y pulsa «Publicar Resumen».',
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo subir el archivo de video.',
      });
    } finally {
      setUploadingVideo(false);
      setUploadStatus('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onBanner(null);
    if (!sourceInfo.valid) {
      onBanner({
        type: 'error',
        text: 'Pega un enlace válido de YouTube, Google Drive, video directo (.mp4/.m3u8) o sube un video desde tu dispositivo.',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        homeTeam,
        awayTeam,
        score,
        competition,
        matchDate,
        youtubeUrl,
        thumbnailUrl: previewThumbnail || editing?.thumbnailUrl || '',
        notes,
        featured,
        isActive,
      };

      if (editing) {
        await updateFootballHighlight(editing.id, payload);
        onBanner({
          type: 'success',
          text: `Resumen "${title.trim() || `${homeTeam} vs ${awayTeam}`}" actualizado.`,
        });
      } else {
        await createFootballHighlight(payload);
        onBanner({
          type: 'success',
          text: `Resumen publicado al instante en la sección Fútbol para ver completo en todos los Smart TV.`,
        });
      }
      resetForm();
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar el resumen de fútbol.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAnnounceOnAllTVs = async (item: FootballHighlight) => {
    onBanner(null);
    setBusyId(item.id);
    try {
      const matchup =
        item.homeTeam && item.awayTeam
          ? `${item.homeTeam} ${item.score || 'vs'} ${item.awayTeam}`
          : item.title;
      await createBroadcast({
        kind: 'image_card',
        category: 'aviso',
        sponsorName: `Zona Fútbol · ${item.competition}`,
        title: `Nuevo resumen: ${matchup}`.slice(0, 80),
        message: `Ya disponible el video completo en la sección Fútbol de tu Smart TV para ver todos los goles.`,
        contactInfo: item.matchDate || item.competition,
        whatsappNumber: '',
        mediaUrl: item.thumbnailUrl || ARTWORK_ASSETS.sports,
        position: 'bottom-right',
        durationSec: 20,
        scheduleMode: 'manual',
        scheduleTimes: [],
        repeatEveryMin: 0,
        isActive: true,
        broadcastNonce: 1,
      });
      onBanner({
        type: 'success',
        text: `Aviso enviado en vivo a todos los Smart TVs anunciando "${matchup}".`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo enviar el aviso a los televisores.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (item: FootballHighlight) => {
    setBusyId(item.id);
    try {
      await updateFootballHighlight(item.id, {
        title: item.title,
        homeTeam: item.homeTeam,
        awayTeam: item.awayTeam,
        score: item.score,
        competition: item.competition,
        matchDate: item.matchDate,
        youtubeUrl: item.youtubeUrl,
        thumbnailUrl: item.thumbnailUrl,
        notes: item.notes,
        featured: item.featured,
        isActive: !item.isActive,
      });
      onBanner({
        type: 'success',
        text: `Resumen "${item.title}" ${item.isActive ? 'ocultado' : 'publicado'}.`,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cambiar la visibilidad.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (item: FootballHighlight) => {
    setBusyId(item.id);
    try {
      await updateFootballHighlight(item.id, {
        title: item.title,
        homeTeam: item.homeTeam,
        awayTeam: item.awayTeam,
        score: item.score,
        competition: item.competition,
        matchDate: item.matchDate,
        youtubeUrl: item.youtubeUrl,
        thumbnailUrl: item.thumbnailUrl,
        notes: item.notes,
        featured: !item.featured,
        isActive: item.isActive,
      });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo actualizar el destacado.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: FootballHighlight) => {
    setBusyId(item.id);
    try {
      await removeFootballHighlight(item.id, item.youtubeUrl);
      if (editing?.id === item.id) resetForm();
      onBanner({ type: 'success', text: `Resumen "${item.title}" eliminado.` });
    } catch (err) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar el resumen.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const testEmbedUrl = useMemo(() => {
    if (!showLiveTest || !sourceInfo.valid) return null;
    if (sourceInfo.youtubeId) {
      const origin =
        typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
          ? `&origin=${encodeURIComponent(window.location.origin)}`
          : '';
      return `https://www.youtube.com/embed/${encodeURIComponent(sourceInfo.youtubeId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${origin}`;
    }
    const embed = resolveVodEmbedUrl(youtubeUrl);
    if (embed?.embedUrl) return embed.embedUrl;
    if (sourceInfo.webEmbedUrl) return sourceInfo.webEmbedUrl;
    return null;
  }, [showLiveTest, sourceInfo, youtubeUrl]);

  const testNativeUrl = useMemo(() => {
    if (!showLiveTest || !sourceInfo.valid || testEmbedUrl) return null;
    if (sourceInfo.isUploaded) return resolvedUploadedVideoUrl || null;
    if (sourceInfo.gdriveId) {
      return `/api/gdrive-stream?id=${encodeURIComponent(sourceInfo.gdriveId)}`;
    }
    return youtubeUrl.trim();
  }, [showLiveTest, sourceInfo, testEmbedUrl, resolvedUploadedVideoUrl, youtubeUrl]);

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: ADD / EDIT FOOTBALL SUMMARY */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#85E62E]" />
              {editing ? 'Editar Partido / Resumen' : 'Publicar Partido en Vivo o Resumen'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Pega un enlace autorizado de <strong className="text-white">YouTube / Live</strong>,{' '}
              <strong className="text-white">reproductor web HTTPS</strong>,{' '}
              <strong className="text-white">Google Drive</strong> o señal{' '}
              <strong className="text-white">.m3u8 / .mp4</strong> para verlo en pantalla completa
              dentro de la app.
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

        {/* LIVE MATCH VS HIGHLIGHT MODE SWITCH */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#07110E] border border-white/10 w-fit">
          <button
            type="button"
            onClick={() => {
              setMatchDate('EN VIVO');
              setFeatured(true);
            }}
            className={`tv-focus px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              matchDate.trim().toUpperCase().startsWith('EN VIVO')
                ? 'bg-red-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-current" />
            Partido en Vivo
          </button>
          <button
            type="button"
            onClick={() => {
              if (matchDate.trim().toUpperCase().startsWith('EN VIVO')) {
                setMatchDate(getTodayLabel());
              }
            }}
            className={`tv-focus px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              !matchDate.trim().toUpperCase().startsWith('EN VIVO')
                ? 'bg-[#6BBF1A] text-[#051004]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Resumen / Repetición
          </button>
        </div>

        {/* VIDEO LINK + DIRECT UPLOAD + LIVE IN-APP PLAYBACK TEST */}
        <div className="space-y-2.5 rounded-xl bg-[#07110E]/80 border border-amber-200/15 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="fut-yt-url" className="block text-xs font-semibold text-white">
              Enlace del partido o resumen (YouTube, Embed HTTPS, .m3u8, Drive o MP4) *
            </label>
            <div className="flex items-center gap-2.5">
              {sourceInfo.youtubeId && (
                <button
                  type="button"
                  disabled={loadingMeta}
                  onClick={() => void handleFetchYoutubeTitle()}
                  className="tv-focus inline-flex items-center gap-1 text-[11px] font-semibold text-[#85E62E] hover:text-white cursor-pointer disabled:opacity-50"
                >
                  {loadingMeta ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  Traer título
                </button>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                onChange={handleUploadLocalVideo}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingVideo}
                onClick={() => fileInputRef.current?.click()}
                className="tv-focus inline-flex items-center gap-1 text-[11px] font-semibold text-amber-200 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {uploadingVideo ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Upload className="w-3 h-3" />
                )}
                Subir MP4 (hasta 8 MB)
              </button>
            </div>
          </div>

          <input
            id="fut-yt-url"
            type="text"
            required
            maxLength={FOOTBALL_HIGHLIGHT_LIMITS.URL_MAX}
            value={youtubeUrl}
            onChange={(e) => handleYoutubeUrlChange(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=...  o  https://drive.google.com/file/d/..."
            className="tv-focus w-full px-3.5 py-2.5 rounded-lg bg-[#0A1712] border border-white/12 text-xs font-mono text-white placeholder-slate-500 focus:border-[#85E62E]"
          />

          {uploadingVideo && uploadStatus && (
            <p className="text-[11px] text-[#85E62E] inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              {uploadStatus}
            </p>
          )}

          {youtubeUrl.trim() ? (
            sourceInfo.valid ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center gap-3">
                  <AdminThumbPreview
                    src={previewThumbnail}
                    alt="Vista previa del resumen"
                    className="w-24 aspect-video rounded-lg object-cover border border-[#85E62E]/40 shrink-0 bg-black"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#85E62E] inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        {sourceInfo.label}
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowLiveTest((v) => !v)}
                        className="tv-focus inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#6BBF1A]/20 hover:bg-[#6BBF1A]/35 border border-[#85E62E]/40 text-[#B7F86E] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        {showLiveTest ? 'Ocultar prueba' : 'Probar video aquí'}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">{sourceInfo.detail}</p>
                  </div>
                </div>

                {/* Live in-app playback test player so admin confirms zero YouTube Error 150 before publishing */}
                {showLiveTest && (
                  <div className="space-y-1.5">
                    <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-black border border-white/15">
                      {testEmbedUrl ? (
                        <iframe
                          key={testEmbedUrl}
                          src={testEmbedUrl}
                          title="Prueba de reproducción en app"
                          sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
                          allowFullScreen
                          referrerPolicy="strict-origin-when-cross-origin"
                          className="w-full h-full border-0 bg-black"
                        />
                      ) : testNativeUrl ? (
                        <video
                          key={testNativeUrl}
                          src={testNativeUrl}
                          controls
                          playsInline
                          className="w-full h-full object-contain bg-black"
                        />
                      ) : null}
                    </div>
                    {sourceInfo.youtubeId && (
                      <p className="text-[11px] text-amber-200/90 leading-snug">
                        Si ves el video reproduciéndose arriba, tus clientes lo verán completo en su
                        Smart TV. Si YouTube muestra «Video no disponible», ese canal bloqueó
                        apps externas: usa otro video de YouTube público, Google Drive o sube el
                        MP4.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-amber-300 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {sourceInfo.detail}
              </p>
            )
          ) : (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Acepta <span className="text-slate-200">YouTube</span> (enlaces normales,{' '}
              <span className="font-mono text-slate-200">youtu.be</span> o Shorts),{' '}
              <span className="text-slate-200">Google Drive</span> público (sin bloqueos de
              YouTube), enlaces <span className="font-mono text-slate-200">.mp4/.m3u8</span> o
              videos subidos directo desde tu equipo.
            </p>
          )}
        </div>

        {/* MATCHUP & SCOREBOARD */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5 space-y-1">
            <label htmlFor="fut-home" className="block text-xs font-semibold text-slate-300">
              Equipo Local
            </label>
            <input
              id="fut-home"
              type="text"
              maxLength={FOOTBALL_HIGHLIGHT_LIMITS.TEAM_MAX}
              value={homeTeam}
              onChange={(e) => setHomeTeam(e.target.value)}
              placeholder="Ej. Real Madrid"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="fut-score" className="block text-xs font-semibold text-slate-300">
              Marcador
            </label>
            <input
              id="fut-score"
              type="text"
              maxLength={FOOTBALL_HIGHLIGHT_LIMITS.SCORE_MAX}
              value={score}
              onChange={(e) => setScore(e.target.value)}
              placeholder="2 - 1"
              className="tv-focus w-full px-2.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm font-mono tabular-nums text-center font-bold text-[#85E62E] placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>

          <div className="sm:col-span-5 space-y-1">
            <label htmlFor="fut-away" className="block text-xs font-semibold text-slate-300">
              Equipo Visitante
            </label>
            <input
              id="fut-away"
              type="text"
              maxLength={FOOTBALL_HIGHLIGHT_LIMITS.TEAM_MAX}
              value={awayTeam}
              onChange={(e) => setAwayTeam(e.target.value)}
              placeholder="Ej. Barcelona"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="fut-title" className="block text-xs font-semibold text-slate-300">
            Título del resumen{' '}
            {homeTeam.trim() && awayTeam.trim() ? '(opcional si ya pusiste equipos)' : '*'}
          </label>
          <input
            id="fut-title"
            type="text"
            required={!(homeTeam.trim() && awayTeam.trim())}
            maxLength={FOOTBALL_HIGHLIGHT_LIMITS.TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Real Madrid vs Barcelona · Resumen Completo y Goles"
            className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label htmlFor="fut-comp" className="block text-xs font-semibold text-slate-300">
              Torneo / Liga
            </label>
            <select
              id="fut-comp"
              value={competition}
              onChange={(e) => setCompetition(e.target.value as FootballCompetition)}
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white focus:border-[#85E62E]"
            >
              {FOOTBALL_COMPETITIONS.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="fut-date" className="block text-xs font-semibold text-slate-300">
              Fecha o Jornada
            </label>
            <input
              id="fut-date"
              type="text"
              maxLength={FOOTBALL_HIGHLIGHT_LIMITS.DATE_MAX}
              value={matchDate}
              onChange={(e) => setMatchDate(e.target.value)}
              placeholder="Ej. 20 Dic 2026 · Jornada 18"
              className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E]"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="fut-notes" className="block text-xs font-semibold text-slate-300">
            Goles o nota breve (opcional)
          </label>
          <textarea
            id="fut-notes"
            rows={2}
            maxLength={FOOTBALL_HIGHLIGHT_LIMITS.NOTES_MAX}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Goles de Vinícius (24'), Bellingham (68') y Yamal (81')."
            className="tv-focus w-full px-3.5 py-2.5 rounded-xl bg-[#07110E] border border-white/12 text-sm text-white placeholder-slate-500 focus:border-[#85E62E] resize-none"
          />
        </div>

        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[#6BBF1A] w-4 h-4"
              />
              Visible para clientes
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="accent-amber-400 w-4 h-4"
              />
              Destacar de primero
            </label>
          </div>

          <button
            type="submit"
            disabled={saving || uploadingVideo}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6BBF1A] hover:bg-[#7AD621] disabled:opacity-60 text-[#071104] text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Publicando...' : editing ? 'Guardar Cambios' : 'Publicar Resumen'}
          </button>
        </div>
      </form>

      {/* RIGHT: PUBLISHED FOOTBALL HIGHLIGHTS LIST */}
      <div className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Resúmenes Publicados{' '}
            <span className="font-mono tabular-nums text-slate-400">({highlights.length})</span>
          </h3>
          <p className="text-xs text-slate-400">
            Al tocar cualquier tarjeta, tus clientes ven el video completo en pantalla completa sin
            salir de la app.
          </p>
        </div>

        {highlights.length === 0 ? (
          <div className="rounded-xl bg-[#07110E]/75 border border-white/10 p-8 text-center space-y-2">
            <Trophy className="w-7 h-7 text-amber-300/75 mx-auto" />
            <p className="text-sm font-semibold text-white">Aún no hay resúmenes publicados</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Pega el enlace de YouTube o Google Drive a la izquierda, pruébalo en un clic y pulsa
              «Publicar Resumen».
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
            {highlights.map((item) => {
              const isBusy = busyId === item.id;
              const matchup =
                item.homeTeam && item.awayTeam
                  ? `${item.homeTeam} ${item.score || 'vs'} ${item.awayTeam}`
                  : item.title;

              return (
                <div
                  key={item.id}
                  className={`rounded-xl p-3.5 border space-y-2.5 ${
                    item.featured && item.isActive
                      ? 'bg-[#12241A] border-[#85E62E]/40'
                      : 'bg-[#07110E]/85 border-white/10'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <AdminThumbPreview
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="w-24 aspect-video rounded-lg object-cover border border-white/10 shrink-0 bg-black"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-300">
                        <span className="font-semibold text-amber-200">{item.competition}</span>
                        {item.matchDate && (
                          <>
                            <span className="text-slate-600">·</span>
                            <span className="font-mono tabular-nums">{item.matchDate}</span>
                          </>
                        )}
                        <span className="text-slate-600">·</span>
                        <span className={item.isActive ? 'text-[#85E62E]' : 'text-slate-400'}>
                          {item.isActive ? 'Visible' : 'Oculto'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-white truncate mt-0.5">{matchup}</p>
                      {matchup !== item.title && (
                        <p className="text-xs text-slate-300/80 truncate">{item.title}</p>
                      )}
                      <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                        {isUploadedMediaUri(item.youtubeUrl)
                          ? 'Video MP4 subido directo en la app'
                          : item.youtubeUrl}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAnnounceOnAllTVs(item)}
                      className="tv-focus inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#6BBF1A] hover:bg-[#7AD621] text-[#071104] text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      Avisar en TVs
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleFeatured(item)}
                      title={item.featured ? 'Quitar destacado' : 'Destacar de primero'}
                      className={`tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                        item.featured
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-300/35'
                          : 'bg-white/8 hover:bg-white/15 text-slate-200'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          item.featured ? 'fill-amber-300 text-amber-300' : ''
                        }`}
                      />
                      {item.featured ? 'Destacado' : 'Destacar'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(item)}
                      className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {item.isActive ? (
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
                      onClick={() => loadForEdit(item)}
                      className="tv-focus inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 text-xs cursor-pointer disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(item)}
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
    </section>
  );
};
