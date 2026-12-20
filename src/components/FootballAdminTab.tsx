import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  FOOTBALL_COMPETITIONS,
  FOOTBALL_HIGHLIGHT_LIMITS,
  type FootballCompetition,
  type FootballHighlight,
} from '../types/tv';
import {
  createBroadcast,
  createFootballHighlight,
  updateFootballHighlight,
  removeFootballHighlight,
} from '../lib/tvService';
import { extractYouTubeVideoId, getYouTubePosterUrl } from '../lib/liveEmbeds';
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

  const detectedVideoId = useMemo(
    () => (youtubeUrl.trim() ? extractYouTubeVideoId(youtubeUrl) : null),
    [youtubeUrl]
  );

  const previewThumbnail = useMemo(
    () => (youtubeUrl.trim() ? getYouTubePosterUrl(youtubeUrl) : null),
    [youtubeUrl]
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
    if (!title.trim() && extractYouTubeVideoId(nextUrl)) {
      void handleFetchYoutubeTitle(nextUrl);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onBanner(null);
    if (!detectedVideoId) {
      onBanner({
        type: 'error',
        text: 'Pega un enlace válido de YouTube (ejemplo: https://www.youtube.com/watch?v=... o https://youtu.be/...).',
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
        thumbnailUrl: previewThumbnail || '',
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
          text: `Resumen publicado al instante en la sección Fútbol para todos tus clientes.`,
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
        message: `Ya disponible en la sección Fútbol de tu Smart TV para ver todos los goles y mejores jugadas.`,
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
      await removeFootballHighlight(item.id);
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

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT: ADD / EDIT YOUTUBE FOOTBALL SUMMARY */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-6 rounded-2xl bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/15 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#85E62E]" />
              {editing ? 'Editar Resumen de Fútbol' : 'Subir Resumen de Fútbol (YouTube)'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Pega el enlace de YouTube del partido y aparecerá al instante en la sección{' '}
              <strong className="text-white">Fútbol</strong> y en el <strong className="text-white">Inicio</strong> de todos los Smart TV.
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

        {/* YOUTUBE URL + LIVE THUMBNAIL PREVIEW */}
        <div className="space-y-2.5 rounded-xl bg-[#07110E]/80 border border-amber-200/15 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="fut-yt-url" className="block text-xs font-semibold text-white">
              Enlace de YouTube del resumen *
            </label>
            {detectedVideoId && (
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
                Traer título de YouTube
              </button>
            )}
          </div>

          <input
            id="fut-yt-url"
            type="url"
            required
            maxLength={FOOTBALL_HIGHLIGHT_LIMITS.URL_MAX}
            value={youtubeUrl}
            onChange={(e) => handleYoutubeUrlChange(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=... o https://youtu.be/..."
            className="tv-focus w-full px-3.5 py-2.5 rounded-lg bg-[#0A1712] border border-white/12 text-xs font-mono text-white placeholder-slate-500 focus:border-[#85E62E]"
          />

          {youtubeUrl.trim() ? (
            detectedVideoId && previewThumbnail ? (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={previewThumbnail}
                  alt="Vista previa del video de YouTube"
                  referrerPolicy="no-referrer"
                  className="w-28 aspect-video rounded-lg object-cover border border-[#85E62E]/40 shrink-0 bg-black"
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-semibold text-[#85E62E] inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Video de YouTube listo
                  </p>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    ID <span className="font-mono text-amber-200">{detectedVideoId}</span> · La
                    miniatura se genera automáticamente y el video se reproduce dentro de la app sin
                    salir.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-amber-300 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                No reconocemos este enlace como video de YouTube. Copia el link desde el botón
                «Compartir» de YouTube.
              </p>
            )
          ) : (
            <p className="text-[11px] text-slate-400">
              Funciona con enlaces normales de YouTube, enlaces cortos{' '}
              <span className="font-mono text-slate-200">youtu.be</span> y YouTube Shorts.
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
            Título del resumen {homeTeam.trim() && awayTeam.trim() ? '(opcional si ya pusiste equipos)' : '*'}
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
            disabled={saving}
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
            Tus clientes los ven al instante en la pestaña <strong className="text-slate-200">Fútbol</strong> y en el carrusel de <strong className="text-slate-200">Inicio</strong>.
          </p>
        </div>

        {highlights.length === 0 ? (
          <div className="rounded-xl bg-[#07110E]/75 border border-white/10 p-8 text-center space-y-2">
            <Trophy className="w-7 h-7 text-amber-300/75 mx-auto" />
            <p className="text-sm font-semibold text-white">Aún no hay resúmenes publicados</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Pega el enlace de YouTube del primer partido a la izquierda y pulsa «Publicar
              Resumen».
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
                    <img
                      src={item.thumbnailUrl || ARTWORK_ASSETS.sports}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.src = ARTWORK_ASSETS.sports;
                      }}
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
                        {item.youtubeUrl}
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
                      <Star className={`w-3.5 h-3.5 ${item.featured ? 'fill-amber-300 text-amber-300' : ''}`} />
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
