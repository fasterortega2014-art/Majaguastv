import React, { useEffect, useState } from 'react';
import {
  Users,
  Tv,
  Plus,
  Search,
  Trash2,
  Edit3,
  Upload,
  CheckCircle2,
  AlertCircle,
  PauseCircle,
  PlayCircle,
  X,
  Database,
  Film,
  RefreshCw,
  Megaphone,
  Radio,
  Video,
  Subtitles,
  Languages,
  Building2,
  Snowflake,
  Save,
  ImagePlus,
  Download,
  Copy,
  Check,
  ExternalLink,
  Trophy,
  Factory,
  Loader2,
} from 'lucide-react';
import {
  CHANNEL_CATEGORIES,
  MOVIE_GENRES,
  MOVIE_LANGUAGES,
  PLAN_TIERS,
  VIDEO_QUALITIES,
  type BroadcastMessage,
  type Channel,
  type ChannelCategory,
  type CommunityEvent,
  type CompanyVideo,
  type FootballHighlight,
  type IndustryVideo,
  type Movie,
  type MovieGenre,
  type MovieLanguage,
  type PlanTier,
  type RadioStation,
  type Subscriber,
  type SubscriberStatus,
  type VideoQuality,
} from '../types/tv';
import { BroadcastAdminTab } from './BroadcastAdminTab';
import { RadioAdminTab } from './RadioAdminTab';
import { EventsAdminTab } from './EventsAdminTab';
import { CompanyChannelAdminTab } from './CompanyChannelAdminTab';
import { IndustryChannelAdminTab } from './IndustryChannelAdminTab';
import { FootballAdminTab } from './FootballAdminTab';
import { MoviePosterArtwork, isGenericPlaceholderPoster } from './MoviePosterArtwork';
import {
  listSubscribersAdmin,
  createSubscriberRecord,
  updateSubscriberRecord,
  removeSubscriberRecord,
  createChannel,
  updateChannel,
  removeChannel,
  createMovie,
  updateMovie,
  removeMovie,
} from '../lib/tvService';
import {
  auth,
  FIREBASE_PROJECT_ID,
  FIREBASE_DATABASE_ID,
  provisionSubscriberAuthAccount,
  usernameToAuthEmail,
} from '../lib/firebase';
import {
  DEFAULT_CHANNELS,
  DEFAULT_MOVIES,
  SAMPLE_FREE_M3U_PLAYLIST,
  ARTWORK_ASSETS,
  parseM3UPlaylistDetailed,
  type ParsedM3UChannel,
  type ParsedM3UResult,
} from '../lib/defaultChannels';
import {
  uploadAdMediaFile,
  uploadSubtitleVtt,
  isUploadedMediaUri,
  deleteUploadedMediaAsset,
} from '../lib/mediaStorage';
import {
  decodeSubtitleBuffer,
  parseSubtitles,
  cuesToWebVtt,
  translateCuesToSpanish,
  loadSubtitlesFromUrl,
} from '../lib/subtitles';
import {
  DEFAULT_CHRISTMAS_GREETING,
  saveGlobalSeasonalSettings,
  useSeasonalSettings,
} from '../lib/seasonalTheme';
import {
  AFTVNEWS_SHORTENER_URL,
  DEFAULT_APK_VERSION,
  getShortApkFullUrl,
  isSelfLoopApkUrl,
  saveTvDistributionSettings,
  useTvDistributionSettings,
} from '../lib/tvDistribution';
import { DownloaderInstallModal } from './DownloaderInstallModal';
import { PlutoCatalogModal } from './PlutoCatalogModal';
import {
  getYouTubePosterUrl,
  isPlutoTvUrl,
  isWebChannelEmbedUrl,
  suggestChannelNameFromWebUrl,
} from '../lib/liveEmbeds';

interface AdminPanelProps {
  channels: Channel[];
  usingFirestoreChannels: boolean;
  movies: Movie[];
  usingFirestoreMovies: boolean;
  radios: RadioStation[];
  usingFirestoreRadios: boolean;
  broadcasts: BroadcastMessage[];
  events: CommunityEvent[];
  companyVideos: CompanyVideo[];
  industryVideos: IndustryVideo[];
  footballHighlights: FootballHighlight[];
  initialTab?: AdminTab;
}

export type AdminTab =
  | 'subscribers'
  | 'channels'
  | 'football'
  | 'movies'
  | 'company'
  | 'industry'
  | 'events'
  | 'radios'
  | 'broadcasts'
  | 'settings';

const ARTWORK_PRESETS = [
  { label: 'Horizonte del Llano (Predeterminado)', value: '' },
  { label: 'Atardecer Llanero', value: ARTWORK_ASSETS.llanosBackdrop },
  { label: 'Estero y Palmas del Llano', value: ARTWORK_ASSETS.llanosHorizon },
  { label: 'Estadio Deportes', value: ARTWORK_ASSETS.sports },
  { label: 'Cine Nocturno', value: ARTWORK_ASSETS.cinema },
  { label: 'Estudio Noticias', value: ARTWORK_ASSETS.news },
  { label: 'Naturaleza 4K', value: ARTWORK_ASSETS.nature },
  { label: 'Infantil / Familia', value: ARTWORK_ASSETS.kids },
];

export const AdminPanel: React.FC<AdminPanelProps> = ({
  channels,
  usingFirestoreChannels,
  movies,
  usingFirestoreMovies,
  radios,
  usingFirestoreRadios,
  broadcasts,
  events,
  companyVideos,
  industryVideos,
  footballHighlights,
  initialTab,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab || 'subscribers');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(true);
  const [busySubId, setBusySubId] = useState<string | null>(null);
  const [subInlineError, setSubInlineError] = useState<{ text: string; isQuota?: boolean } | null>(null);
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | SubscriberStatus>('all');
  const [channelSearch, setChannelSearch] = useState('');
  const [movieSearch, setMovieSearch] = useState('');

  const [banner, setBanner] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(
    null
  );

  const firestoreUpgradeUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIREBASE_DATABASE_ID}/data?openUpgradeDialog=true`;

  const formatAdminFirestoreError = (
    err: unknown,
    fallback: string
  ): { text: string; isQuota: boolean; isPermission: boolean } => {
    let raw = err instanceof Error ? err.message : String(err || '');
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        raw = parsed.error;
      }
    } catch {
      // Plain error string
    }
    const lower = raw.toLowerCase();
    if (
      lower.includes('quota exceeded') ||
      lower.includes('resource-exhausted') ||
      lower.includes('free daily')
    ) {
      return {
        text: 'Se alcanzó el límite diario gratuito de escrituras en Firestore (se reinicia a medianoche hora Pacífico / 4:00 AM Venezuela). Tip: subir videos pesados directo desde tu equipo consume mucha cuota; usa mejor enlaces de Instagram, YouTube o Google Drive.',
        isQuota: true,
        isPermission: false,
      };
    }
    if (
      lower.includes('permission-denied') ||
      lower.includes('insufficient permissions') ||
      lower.includes('missing or insufficient')
    ) {
      return {
        text: 'Permiso rechazado por la sesión actual. Cierra sesión y vuelve a entrar con tu cuenta de Google administradora (majaguas55@gmail.com) para refrescar el permiso.',
        isQuota: false,
        isPermission: true,
      };
    }
    return {
      text: raw || fallback,
      isQuota: false,
      isPermission: false,
    };
  };

  // Global Seasonal Christmas Mode (synced live via Firestore /appSettings/seasonal)
  const seasonal = useSeasonalSettings();
  const [greetingDraft, setGreetingDraft] = useState<string>(seasonal.christmasGreeting);
  const [savingSeasonal, setSavingSeasonal] = useState(false);

  useEffect(() => {
    setGreetingDraft(seasonal.christmasGreeting);
  }, [seasonal.christmasGreeting]);

  const handleToggleGlobalChristmas = async () => {
    const nextEnabled = !seasonal.christmasEnabled;
    setSavingSeasonal(true);
    try {
      await saveGlobalSeasonalSettings({
        christmasEnabled: nextEnabled,
        christmasGreeting: greetingDraft.trim() || DEFAULT_CHRISTMAS_GREETING,
      });
      setBanner({
        type: 'success',
        text: nextEnabled
          ? 'Modo Navidad activado en tiempo real en todos los televisores y pantallas de inicio.'
          : 'Modo Navidad desactivado en todos los televisores. La app volvió al estilo clásico.',
      });
    } catch {
      setBanner({
        type: 'error',
        text: 'No se pudo actualizar el Modo Navidad global. Verifica tu conexión e inténtalo de nuevo.',
      });
    } finally {
      setSavingSeasonal(false);
    }
  };

  const handleSaveChristmasGreeting = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = greetingDraft.trim() || DEFAULT_CHRISTMAS_GREETING;
    setSavingSeasonal(true);
    try {
      await saveGlobalSeasonalSettings({
        christmasEnabled: seasonal.christmasEnabled,
        christmasGreeting: clean,
      });
      setGreetingDraft(clean);
      setBanner({
        type: 'success',
        text: 'Saludo navideño guardado y actualizado en todas las pantallas de bienvenida.',
      });
    } catch {
      setBanner({
        type: 'error',
        text: 'No se pudo guardar el saludo navideño. Inténtalo de nuevo.',
      });
    } finally {
      setSavingSeasonal(false);
    }
  };

  // Smart TV Downloader Code & APK Distribution (synced live via /appSettings/tvDistribution)
  const tvDist = useTvDistributionSettings();
  const [downloaderCodeDraft, setDownloaderCodeDraft] = useState(tvDist.downloaderCode);
  const [apkUrlDraft, setApkUrlDraft] = useState(tvDist.apkDownloadUrl);
  const [apkVersionDraft, setApkVersionDraft] = useState(tvDist.apkVersion);
  const [savingTvDist, setSavingTvDist] = useState(false);
  const [copiedShortApk, setCopiedShortApk] = useState(false);
  const [showDownloaderPreview, setShowDownloaderPreview] = useState(false);

  useEffect(() => {
    setDownloaderCodeDraft(tvDist.downloaderCode);
    setApkUrlDraft(tvDist.apkDownloadUrl);
    setApkVersionDraft(tvDist.apkVersion);
  }, [tvDist.downloaderCode, tvDist.apkDownloadUrl, tvDist.apkVersion]);

  const handleSaveTvDistribution = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTvDist(true);
    try {
      const saved = await saveTvDistributionSettings({
        downloaderCode: downloaderCodeDraft,
        apkDownloadUrl: apkUrlDraft,
        apkVersion: apkVersionDraft || DEFAULT_APK_VERSION,
      });
      setDownloaderCodeDraft(saved.downloaderCode);
      setApkUrlDraft(saved.apkDownloadUrl);
      setApkVersionDraft(saved.apkVersion);
      setBanner({
        type: 'success',
        text: saved.downloaderCode
          ? `Código Downloader ${saved.downloaderCode} guardado y visible ahora para todos los clientes.`
          : 'Configuración del APK para Smart TV guardada correctamente.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo guardar la configuración de Downloader. Inténtalo de nuevo.',
      });
    } finally {
      setSavingTvDist(false);
    }
  };

  const handleCopyShortApkUrl = async () => {
    try {
      await navigator.clipboard.writeText(getShortApkFullUrl());
      setCopiedShortApk(true);
      window.setTimeout(() => setCopiedShortApk(false), 2200);
    } catch {
      // Ignore clipboard errors
    }
  };

  // Subscriber Modal State
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscriber | null>(null);
  const [subFullName, setSubFullName] = useState('');
  const [subUsername, setSubUsername] = useState('');
  const [subPassword, setSubPassword] = useState('');
  const [subContract, setSubContract] = useState('');
  const [subPlan, setSubPlan] = useState<PlanTier>('Familiar');
  const [subScreens, setSubScreens] = useState(2);
  const [subStatus, setSubStatus] = useState<SubscriberStatus>('active');
  const [subExpires, setSubExpires] = useState(
    new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10)
  );
  const [savingSub, setSavingSub] = useState(false);

  // Channel Modal State
  const [chModalOpen, setChModalOpen] = useState(false);
  const [editingCh, setEditingCh] = useState<Channel | null>(null);
  const [chNumber, setChNumber] = useState(111);
  const [chName, setChName] = useState('');
  const [chCategory, setChCategory] = useState<ChannelCategory>('Deportes');
  const [chStreamUrl, setChStreamUrl] = useState('');
  const [chQuality, setChQuality] = useState<VideoQuality>('HD');
  const [chArtwork, setChArtwork] = useState('');
  const [chCurrentProg, setChCurrentProg] = useState('Transmisión en Vivo');
  const [chNextProg, setChNextProg] = useState('Programación Continua');
  const [chSchedule, setChSchedule] = useState('20:00 - 22:00');
  const [chMinPlan, setChMinPlan] = useState<PlanTier>('Basico');
  const [chIsActive, setChIsActive] = useState(true);
  const [savingCh, setSavingCh] = useState(false);

  // Movie Modal State
  const [movModalOpen, setMovModalOpen] = useState(false);
  const [editingMov, setEditingMov] = useState<Movie | null>(null);
  const [movTitle, setMovTitle] = useState('');
  const [movGenre, setMovGenre] = useState<MovieGenre>('Accion');
  const [movYear, setMovYear] = useState(2025);
  const [movDuration, setMovDuration] = useState(95);
  const [movSynopsis, setMovSynopsis] = useState('');
  const [movStreamUrl, setMovStreamUrl] = useState('');
  const [movPosterUrl, setMovPosterUrl] = useState('');
  const [posterUploading, setPosterUploading] = useState(false);
  const [posterUploadPct, setPosterUploadPct] = useState(0);
  const [posterError, setPosterError] = useState<string | null>(null);
  const [movLanguage, setMovLanguage] = useState<MovieLanguage>('Español');
  const [movSubtitleUrl, setMovSubtitleUrl] = useState('');
  const [movAutoTranslateSub, setMovAutoTranslateSub] = useState(true);

  // Pluto TV Catalog Browser & Auto-Fill Metadata State
  const [plutoModalOpen, setPlutoModalOpen] = useState(false);
  const [plutoModalMode, setPlutoModalMode] = useState<'vod' | 'live'>('vod');
  const [resolvingPlutoMovie, setResolvingPlutoMovie] = useState(false);
  const [resolvingPlutoChannel, setResolvingPlutoChannel] = useState(false);

  const handleAutoFillPlutoMovie = async (targetUrl?: string) => {
    const raw = (targetUrl ?? movStreamUrl).trim();
    if (!isPlutoTvUrl(raw)) return;
    setResolvingPlutoMovie(true);
    try {
      const token = (await auth.currentUser?.getIdToken()) || '';
      if (!token) return;
      const res = await fetch(`/api/pluto-resolve?url=${encodeURIComponent(raw)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        title?: string;
        genre?: MovieGenre;
        year?: number;
        durationMin?: number;
        synopsis?: string;
        posterUrl?: string;
        canonicalUrl?: string;
      };
      if (res.ok && data.ok) {
        if (data.title) setMovTitle(data.title);
        if (data.genre) setMovGenre(data.genre);
        if (data.year) setMovYear(data.year);
        if (data.durationMin) setMovDuration(data.durationMin);
        if (data.synopsis) setMovSynopsis(data.synopsis);
        if (data.posterUrl) setMovPosterUrl(data.posterUrl);
        if (data.canonicalUrl) setMovStreamUrl(data.canonicalUrl);
      }
    } catch {
      // Allow manual completion if network lookup fails
    } finally {
      setResolvingPlutoMovie(false);
    }
  };

  const handleAutoFillPlutoChannel = async (targetUrl?: string) => {
    const raw = (targetUrl ?? chStreamUrl).trim();
    if (!isPlutoTvUrl(raw)) return;
    setResolvingPlutoChannel(true);
    try {
      const token = (await auth.currentUser?.getIdToken()) || '';
      if (!token) return;
      const res = await fetch(`/api/pluto-resolve?url=${encodeURIComponent(raw)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        title?: string;
        category?: ChannelCategory;
        synopsis?: string;
        posterUrl?: string;
        canonicalUrl?: string;
      };
      if (res.ok && data.ok) {
        if (data.title) setChName(data.title);
        if (data.category) setChCategory(data.category);
        if (data.synopsis) setChCurrentProg(data.synopsis);
        if (data.posterUrl) setChArtwork(data.posterUrl);
        if (data.canonicalUrl) setChStreamUrl(data.canonicalUrl);
      }
    } catch {
      // Allow manual completion if network lookup fails
    } finally {
      setResolvingPlutoChannel(false);
    }
  };
  const [subProcessing, setSubProcessing] = useState(false);
  const [subProgressPct, setSubProgressPct] = useState(0);
  const [subProgressLabel, setSubProgressLabel] = useState('');
  const [subError, setSubError] = useState<string | null>(null);
  const [subSummary, setSubSummary] = useState('');
  const [movQuality, setMovQuality] = useState<VideoQuality>('FHD');
  const [movMinPlan, setMovMinPlan] = useState<PlanTier>('Basico');
  const [movIsActive, setMovIsActive] = useState(true);
  const [savingMov, setSavingMov] = useState(false);
  const [seedingChristmasMovies, setSeedingChristmasMovies] = useState(false);
  const [clearingMovies, setClearingMovies] = useState(false);
  const [confirmClearMovies, setConfirmClearMovies] = useState(false);

  // M3U Import State
  const [m3uOpen, setM3uOpen] = useState(false);
  const [m3uText, setM3uText] = useState('');
  const [m3uIncludeAll, setM3uIncludeAll] = useState(false);
  const [m3uPreview, setM3uPreview] = useState<ParsedM3UChannel[]>([]);
  const [m3uStats, setM3uStats] = useState<Omit<ParsedM3UResult, 'channels'> | null>(null);
  const [importingM3u, setImportingM3u] = useState(false);
  const [seedingChannels, setSeedingChannels] = useState(false);
  const [cleaningChannels, setCleaningChannels] = useState(false);
  const [confirmResetSpanish, setConfirmResetSpanish] = useState(false);

  const loadSubscribers = async () => {
    setLoadingSubs(true);
    try {
      const list = await listSubscribersAdmin();
      setSubscribers(list);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cargar la lista de clientes.',
      });
    } finally {
      setLoadingSubs(false);
    }
  };

  useEffect(() => {
    loadSubscribers();
  }, []);

  const openNewSubscriber = () => {
    setEditingSub(null);
    setSubFullName('');
    setSubUsername('');
    setSubPassword('');
    const nextCode = `MJ-${new Date().getFullYear()}-${String(subscribers.length + 1).padStart(4, '0')}`;
    setSubContract(nextCode);
    setSubPlan('Familiar');
    setSubScreens(2);
    setSubStatus('active');
    setSubExpires(new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));
    setSubModalOpen(true);
  };

  const openEditSubscriber = (sub: Subscriber) => {
    setEditingSub(sub);
    setSubFullName(sub.fullName);
    setSubUsername(sub.username);
    setSubPassword('');
    setSubContract(sub.contractCode);
    setSubPlan(sub.plan);
    setSubScreens(sub.maxScreens);
    setSubStatus(sub.status);
    setSubExpires(sub.expiresAt);
    setSubModalOpen(true);
  };

  const handleSaveSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingSub(true);
    try {
      if (editingSub) {
        await updateSubscriberRecord(editingSub.id, {
          fullName: subFullName,
          username: subUsername,
          contractCode: subContract,
          plan: subPlan,
          maxScreens: subScreens,
          status: subStatus,
          expiresAt: subExpires,
        });
        setBanner({ type: 'success', text: `Cliente ${subFullName} actualizado correctamente.` });
      } else {
        if (subPassword.length < 6) {
          throw new Error('La contraseña inicial del cliente debe tener al menos 6 caracteres.');
        }
        const authEmail = usernameToAuthEmail(subUsername);
        const provision = await provisionSubscriberAuthAccount(authEmail, subPassword);

        await createSubscriberRecord({
          username: subUsername,
          fullName: subFullName,
          contractCode: subContract,
          plan: subPlan,
          maxScreens: subScreens,
          status: subStatus,
          expiresAt: subExpires,
          authUid: provision.uid,
          authProvisioned: provision.ok,
        });

        if (provision.ok) {
          setBanner({
            type: 'success',
            text: `Cliente ${subFullName} creado y listo para iniciar sesión en Smart TV con el usuario "${subUsername}".`,
          });
        } else if (provision.reason === 'auth/operation-not-allowed') {
          setBanner({
            type: 'warning',
            text: `Ficha guardada para "${subUsername}", pero falta activar Correo/Contraseña en Firebase Console (pestaña Configuración) para habilitar su acceso directo.`,
          });
        } else {
          setBanner({
            type: 'warning',
            text: `Ficha guardada en base de datos para "${subUsername}" (Firebase Auth devolvió: ${provision.reason}).`,
          });
        }
      }
      setSubModalOpen(false);
      await loadSubscribers();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar el cliente.',
      });
    } finally {
      setSavingSub(false);
    }
  };

  const handleApproveSubscriber = async (sub: Subscriber) => {
    const freshExpiry = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    setBusySubId(sub.id);
    setSubInlineError(null);
    const payload = {
      status: 'active' as SubscriberStatus,
      plan: sub.plan || ('Basico' as PlanTier),
      expiresAt: freshExpiry,
    };
    try {
      try {
        await updateSubscriberRecord(sub.id, payload);
      } catch (firstErr) {
        const check = formatAdminFirestoreError(firstErr, '');
        if (check.isPermission && auth.currentUser) {
          // Refresh Google ID token once and retry automatically
          await auth.currentUser.getIdToken(true);
          await updateSubscriberRecord(sub.id, payload);
        } else {
          throw firstErr;
        }
      }
      setSubscribers((prev) =>
        prev.map((item) =>
          item.id === sub.id ? { ...item, status: 'active', expiresAt: freshExpiry } : item
        )
      );
      setBanner({
        type: 'success',
        text: `Acceso aprobado para ${sub.fullName}. Su Smart TV se desbloqueará automáticamente.`,
      });
    } catch (err) {
      const formatted = formatAdminFirestoreError(err, 'No se pudo aprobar la solicitud.');
      setSubInlineError({ text: formatted.text, isQuota: formatted.isQuota });
      setBanner({ type: 'error', text: formatted.text });
    } finally {
      setBusySubId(null);
    }
  };

  const handleToggleSubStatus = async (sub: Subscriber) => {
    if (sub.status === 'pending') {
      await handleApproveSubscriber(sub);
      return;
    }
    const nextStatus: SubscriberStatus = sub.status === 'active' ? 'suspended' : 'active';
    setBusySubId(sub.id);
    setSubInlineError(null);
    try {
      await updateSubscriberRecord(sub.id, { status: nextStatus });
      setSubscribers((prev) =>
        prev.map((item) => (item.id === sub.id ? { ...item, status: nextStatus } : item))
      );
      setBanner({
        type: 'success',
        text:
          nextStatus === 'active'
            ? `Servicio reactivado para ${sub.fullName}.`
            : `Servicio suspendido para ${sub.fullName}.`,
      });
    } catch (err) {
      const formatted = formatAdminFirestoreError(err, 'No se pudo actualizar el estado.');
      setSubInlineError({ text: formatted.text, isQuota: formatted.isQuota });
      setBanner({ type: 'error', text: formatted.text });
    } finally {
      setBusySubId(null);
    }
  };

  const handleDeleteSubscriber = async (sub: Subscriber) => {
    setBusySubId(sub.id);
    setSubInlineError(null);
    try {
      await removeSubscriberRecord(sub.id);
      setSubscribers((prev) => prev.filter((item) => item.id !== sub.id));
      setBanner({ type: 'success', text: `Cliente ${sub.fullName} eliminado.` });
    } catch (err) {
      const formatted = formatAdminFirestoreError(err, 'No se pudo eliminar el cliente.');
      setSubInlineError({ text: formatted.text, isQuota: formatted.isQuota });
      setBanner({ type: 'error', text: formatted.text });
    } finally {
      setBusySubId(null);
    }
  };

  // Channel CRUD
  const openNewChannel = () => {
    setEditingCh(null);
    const maxNum = channels.reduce((acc, c) => Math.max(acc, c.number), 100);
    setChNumber(maxNum + 1);
    setChName('');
    setChCategory('Entretenimiento');
    setChStreamUrl('');
    setChQuality('HD');
    setChArtwork('');
    setChCurrentProg('Transmisión en Vivo');
    setChNextProg('Programación Continua');
    setChSchedule('20:00 - 22:00');
    setChMinPlan('Basico');
    setChIsActive(true);
    setChModalOpen(true);
  };

  const openEditChannel = (ch: Channel) => {
    setEditingCh(ch);
    setChNumber(ch.number);
    setChName(ch.name);
    setChCategory(ch.category);
    setChStreamUrl(ch.streamUrl);
    setChQuality(ch.quality);
    setChArtwork(ch.artworkUrl);
    setChCurrentProg(ch.currentProgram);
    setChNextProg(ch.nextProgram);
    setChSchedule(ch.programSchedule);
    setChMinPlan(ch.minPlan);
    setChIsActive(ch.isActive);
    setChModalOpen(true);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingCh(true);
    try {
      const payload = {
        number: chNumber,
        name: chName,
        category: chCategory,
        streamUrl: chStreamUrl,
        quality: chQuality,
        artworkUrl: chArtwork,
        currentProgram: chCurrentProg,
        nextProgram: chNextProg,
        programSchedule: chSchedule,
        minPlan: chMinPlan,
        isActive: chIsActive,
      };
      if (editingCh && usingFirestoreChannels) {
        await updateChannel(editingCh.id, payload);
        setBanner({ type: 'success', text: `Canal ${chName} actualizado.` });
      } else {
        await createChannel(payload);
        setBanner({ type: 'success', text: `Canal ${chName} publicado en la grilla IPTV.` });
      }
      setChModalOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar el canal.',
      });
    } finally {
      setSavingCh(false);
    }
  };

  const handleDeleteChannel = async (ch: Channel) => {
    try {
      await removeChannel(ch.id);
      setBanner({ type: 'success', text: `Canal ${ch.name} eliminado de Firestore.` });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar el canal.',
      });
    }
  };

  const handleSeedInitialCatalog = async () => {
    setSeedingChannels(true);
    setBanner(null);
    try {
      const existingIds = new Set(usingFirestoreChannels ? channels.map((c) => c.id) : []);
      for (const ch of DEFAULT_CHANNELS) {
        const payload = {
          number: ch.number,
          name: ch.name,
          category: ch.category,
          streamUrl: ch.streamUrl,
          quality: ch.quality,
          artworkUrl: ch.artworkUrl,
          currentProgram: ch.currentProgram,
          nextProgram: ch.nextProgram,
          programSchedule: ch.programSchedule,
          minPlan: ch.minPlan,
          isActive: true,
        };
        if (existingIds.has(ch.id)) {
          await updateChannel(ch.id, payload);
        } else {
          await createChannel(payload, ch.id);
        }
      }
      setBanner({
        type: 'success',
        text: `Se cargaron ${DEFAULT_CHANNELS.length} canales en vivo en español (Noticias, Latinos, Deportes, Novelas y Cine) en Firestore.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al cargar el paquete de canales en español.',
      });
    } finally {
      setSeedingChannels(false);
    }
  };

  const NON_SPANISH_PATTERN =
    /\b(ajman|alarabiya|al arabiya|al mashhad|al qamar|al shallal|al sharqiya|al wousta|al yaum|al yawm|arabia|arabiya|arabic|dubai|fujairah|mbc|nour tv|ntv uae|peace tv|pulse95|sharjah|sky news arabia|spacetoon|watar|fatafeat|osn|star world|star movies|fann|cinema 1|cinema 2|a2 cnn|albkanale|alpo|cna|cufo|fieri|news 24|ora news|panorama tv|report tv|rtsh|syri|tropoja|albania|johaniter|vizion plus|zjarr|cindie|english|bangla|chinese|urdu|persia|bollywood)\b|\.ae\b|\.al\b|alarabiya\.net|edgenextcdn\.net|omxx\.net|itworkscdn\.net|kwikmotion\.com|skynewsarabia\.com|spacetoongo\.com|albportal\.net|mediadesk\.al|balkanweb\.com|syritv\.al|prostream\.al|future\.al|digicom\.al/i;

  const nonSpanishChannels = usingFirestoreChannels
    ? channels.filter((ch) => {
        if (DEFAULT_CHANNELS.some((d) => d.id === ch.id)) return false;
        return NON_SPANISH_PATTERN.test(`${ch.name} ${ch.streamUrl} ${ch.currentProgram}`);
      })
    : [];

  const handleRemoveNonSpanishChannels = async () => {
    if (!usingFirestoreChannels || nonSpanishChannels.length === 0) return;
    setCleaningChannels(true);
    setBanner(null);
    try {
      for (const ch of nonSpanishChannels) {
        await removeChannel(ch.id);
      }
      setBanner({
        type: 'success',
        text: `Se eliminaron ${nonSpanishChannels.length} canales árabes / no españoles de tu grilla.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudieron eliminar los canales no españoles.',
      });
    } finally {
      setCleaningChannels(false);
    }
  };

  const handleResetToSpanishOnly = async () => {
    setCleaningChannels(true);
    setConfirmResetSpanish(false);
    setBanner(null);
    try {
      const defaultIds = new Set(DEFAULT_CHANNELS.map((c) => c.id));
      const existingIds = new Set(usingFirestoreChannels ? channels.map((c) => c.id) : []);

      // 1. Delete every channel in Firestore that is not in the curated 100%-Spanish catalog
      let removedCount = 0;
      if (usingFirestoreChannels) {
        for (const ch of channels) {
          if (!defaultIds.has(ch.id)) {
            await removeChannel(ch.id);
            removedCount += 1;
          }
        }
      }

      // 2. Ensure all 40 verified Spanish-only channels exist and are up to date
      for (const ch of DEFAULT_CHANNELS) {
        const payload = {
          number: ch.number,
          name: ch.name,
          category: ch.category,
          streamUrl: ch.streamUrl,
          quality: ch.quality,
          artworkUrl: ch.artworkUrl,
          currentProgram: ch.currentProgram,
          nextProgram: ch.nextProgram,
          programSchedule: ch.programSchedule,
          minPlan: ch.minPlan,
          isActive: true,
        };
        if (existingIds.has(ch.id)) {
          await updateChannel(ch.id, payload);
        } else {
          await createChannel(payload, ch.id);
        }
      }

      setBanner({
        type: 'success',
        text: `Limpieza completada: se eliminaron ${removedCount} canales extranjeros/anteriores y quedaron activos los ${DEFAULT_CHANNELS.length} canales 100% en español.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo limpiar la grilla de canales.',
      });
    } finally {
      setCleaningChannels(false);
    }
  };

  const handleParseM3U = (raw: string, includeAllOverride?: boolean) => {
    setM3uText(raw);
    const useAll = includeAllOverride ?? m3uIncludeAll;
    const maxNum = channels.reduce((acc, c) => Math.max(acc, c.number), 810);
    const parsed = parseM3UPlaylistDetailed(raw, maxNum + 1, useAll);
    setM3uPreview(parsed.channels);
    setM3uStats({
      skippedHttp: parsed.skippedHttp,
      skippedGeo: parsed.skippedGeo,
      skippedDuplicate: parsed.skippedDuplicate,
      skippedTooLong: parsed.skippedTooLong,
    });
  };

  const handleImportM3U = async () => {
    if (m3uPreview.length === 0) return;
    setImportingM3u(true);
    setBanner(null);
    try {
      for (const item of m3uPreview) {
        await createChannel({
          number: item.number,
          name: item.name,
          category: item.category,
          streamUrl: item.streamUrl,
          quality: item.quality,
          artworkUrl: item.artworkUrl,
          currentProgram: 'Transmisión en Vivo',
          nextProgram: 'Programación Continua',
          programSchedule: '24 Horas',
          minPlan: item.minPlan,
          isActive: true,
        });
      }
      setBanner({
        type: 'success',
        text: `Importación completada: ${m3uPreview.length} canales añadidos a Majaguas.net16 TV.`,
      });
      setM3uOpen(false);
      setM3uText('');
      setM3uPreview([]);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error durante la importación M3U.',
      });
    } finally {
      setImportingM3u(false);
    }
  };

  // Movie CRUD
  const openNewMovie = () => {
    setEditingMov(null);
    setMovTitle('');
    setMovGenre('Accion');
    setMovYear(2025);
    setMovDuration(95);
    setMovSynopsis('');
    setMovStreamUrl('');
    setMovPosterUrl('');
    setPosterUploading(false);
    setPosterUploadPct(0);
    setPosterError(null);
    setMovLanguage('Español');
    setMovSubtitleUrl('');
    setMovAutoTranslateSub(false);
    setSubProcessing(false);
    setSubProgressPct(0);
    setSubProgressLabel('');
    setSubError(null);
    setSubSummary('');
    setMovQuality('FHD');
    setMovMinPlan('Basico');
    setMovIsActive(true);
    setMovModalOpen(true);
  };

  const openEditMovie = (mov: Movie) => {
    setEditingMov(mov);
    setMovTitle(mov.title);
    setMovGenre(mov.genre);
    setMovYear(mov.year);
    setMovDuration(mov.durationMin);
    setMovSynopsis(mov.synopsis);
    setMovStreamUrl(mov.streamUrl);
    setMovPosterUrl(isGenericPlaceholderPoster(mov.posterUrl) ? '' : mov.posterUrl);
    setPosterUploading(false);
    setPosterUploadPct(0);
    setPosterError(null);
    setMovLanguage(mov.language || 'Español');
    setMovSubtitleUrl(mov.subtitleUrl || '');
    setMovAutoTranslateSub((mov.language || 'Español') !== 'Español');
    setSubProcessing(false);
    setSubProgressPct(0);
    setSubProgressLabel('');
    setSubError(null);
    setSubSummary(
      mov.subtitleUrl
        ? isUploadedMediaUri(mov.subtitleUrl)
          ? 'Archivo de subtítulos en español cargado en el servidor'
          : 'Enlace externo de subtítulos configurado'
        : ''
    );
    setMovQuality(mov.quality);
    setMovMinPlan(mov.minPlan);
    setMovIsActive(mov.isActive);
    setMovModalOpen(true);
  };

  const handleMoviePosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/') && !/\.(jpg|jpeg|png|webp|gif)$/i.test(file.name)) {
      setPosterError('Selecciona una imagen JPG, PNG o WebP para la portada.');
      return;
    }

    setPosterError(null);
    setPosterUploading(true);
    setPosterUploadPct(12);

    try {
      const previousPoster = movPosterUrl;
      const uploaded = await uploadAdMediaFile(file, (pct) => {
        setPosterUploadPct(pct);
      });
      if (previousPoster && isUploadedMediaUri(previousPoster) && previousPoster !== editingMov?.posterUrl) {
        await deleteUploadedMediaAsset(previousPoster).catch(() => {});
      }
      setMovPosterUrl(uploaded.mediaUri);
    } catch (err) {
      setPosterError(err instanceof Error ? err.message : 'No se pudo subir la imagen de portada.');
    } finally {
      setPosterUploading(false);
    }
  };

  const handleSubtitleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSubError(null);
    setSubProcessing(true);
    setSubProgressPct(5);
    setSubProgressLabel('Leyendo archivo de subtítulos...');

    try {
      const buffer = await file.arrayBuffer();
      const rawText = decodeSubtitleBuffer(buffer);
      let cues = parseSubtitles(rawText);
      if (cues.length === 0) {
        throw new Error('No se encontraron líneas válidas de tiempo (.srt o .vtt) en este archivo.');
      }

      if (movAutoTranslateSub) {
        cues = await translateCuesToSpanish(cues, {
          sourceLanguage: movLanguage,
          movieTitle: movTitle,
          onProgress: (pct, label) => {
            setSubProgressPct(Math.min(82, Math.round(pct * 0.8)));
            setSubProgressLabel(label);
          },
        });
      }

      const vttText = cuesToWebVtt(cues);
      const previousUri = movSubtitleUrl;
      const uploaded = await uploadSubtitleVtt(vttText, file.name || movTitle || 'pelicula', (pct, label) => {
        setSubProgressPct(movAutoTranslateSub ? 82 + Math.round(pct * 0.18) : pct);
        setSubProgressLabel(label);
      });

      if (previousUri && isUploadedMediaUri(previousUri) && previousUri !== editingMov?.subtitleUrl) {
        await deleteUploadedMediaAsset(previousUri).catch(() => {});
      }

      setMovSubtitleUrl(uploaded.mediaUri);
      setSubSummary(
        `${uploaded.fileName} · ${cues.length} líneas${movAutoTranslateSub ? ' traducidas al español' : ' en español'}`
      );
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'No se pudo procesar el archivo de subtítulos.');
    } finally {
      setSubProcessing(false);
    }
  };

  const handleTranslateExternalSubtitleUrl = async () => {
    const trimmed = movSubtitleUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      setSubError('Pega primero un enlace https:// a un archivo .srt o .vtt para traducirlo al español.');
      return;
    }

    setSubError(null);
    setSubProcessing(true);
    setSubProgressPct(8);
    setSubProgressLabel('Descargando subtítulos originales...');

    try {
      const originalCues = await loadSubtitlesFromUrl(trimmed);
      if (originalCues.length === 0) {
        throw new Error('El enlace no contiene subtítulos .srt o .vtt válidos.');
      }

      const spanishCues = await translateCuesToSpanish(originalCues, {
        sourceLanguage: movLanguage,
        movieTitle: movTitle,
        onProgress: (pct, label) => {
          setSubProgressPct(Math.min(82, Math.round(pct * 0.8)));
          setSubProgressLabel(label);
        },
      });

      const vttText = cuesToWebVtt(spanishCues);
      const uploaded = await uploadSubtitleVtt(vttText, movTitle || 'pelicula_es', (pct, label) => {
        setSubProgressPct(82 + Math.round(pct * 0.18));
        setSubProgressLabel(label);
      });

      setMovSubtitleUrl(uploaded.mediaUri);
      setSubSummary(`${uploaded.fileName} · ${spanishCues.length} líneas traducidas al español`);
    } catch (err) {
      setSubError(
        err instanceof Error ? err.message : 'No se pudo traducir el enlace de subtítulos al español.'
      );
    } finally {
      setSubProcessing(false);
    }
  };

  const handleSaveMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingMov(true);
    try {
      const payload = {
        title: movTitle,
        genre: movGenre,
        year: movYear,
        durationMin: movDuration,
        synopsis: movSynopsis,
        streamUrl: movStreamUrl,
        posterUrl: movPosterUrl,
        language: movLanguage,
        subtitleUrl: movSubtitleUrl,
        quality: movQuality,
        minPlan: movMinPlan,
        isActive: movIsActive,
      };
      if (editingMov && usingFirestoreMovies) {
        const oldSub = editingMov.subtitleUrl || '';
        const oldPoster = editingMov.posterUrl || '';
        await updateMovie(editingMov.id, payload);
        if (oldSub && isUploadedMediaUri(oldSub) && oldSub !== movSubtitleUrl) {
          await deleteUploadedMediaAsset(oldSub).catch(() => {});
        }
        if (oldPoster && isUploadedMediaUri(oldPoster) && oldPoster !== movPosterUrl) {
          await deleteUploadedMediaAsset(oldPoster).catch(() => {});
        }
        setBanner({ type: 'success', text: `Película "${movTitle}" actualizada.` });
      } else {
        await createMovie(payload);
        setBanner({ type: 'success', text: `Película "${movTitle}" publicada en el catálogo VOD.` });
      }
      setMovModalOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar la película.',
      });
    } finally {
      setSavingMov(false);
    }
  };

  const handleDeleteMovie = async (mov: Movie) => {
    try {
      await removeMovie(mov.id, mov.subtitleUrl, mov.posterUrl);
      setBanner({ type: 'success', text: `Película "${mov.title}" eliminada.` });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la película.',
      });
    }
  };

  const handleDeleteAllMovies = async () => {
    if (!usingFirestoreMovies || movies.length === 0) return;
    setClearingMovies(true);
    setConfirmClearMovies(false);
    setBanner(null);
    try {
      const count = movies.length;
      for (const m of movies) {
        await removeMovie(m.id, m.subtitleUrl);
      }
      setBanner({
        type: 'success',
        text: `Se eliminaron todas las películas (${count}) de tu base de datos Firestore.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudieron eliminar las películas.',
      });
    } finally {
      setClearingMovies(false);
    }
  };

  const filteredSubscribers = subscribers.filter((s) => {
    const matchesStatus = subStatusFilter === 'all' || s.status === subStatusFilter;
    const q = subSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.username.toLowerCase().includes(q) ||
      s.contractCode.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const filteredChannels = channels.filter((c) => {
    const q = channelSearch.trim().toLowerCase();
    return (
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      String(c.number).includes(q)
    );
  });

  const filteredMovies = movies.filter((m) => {
    const q = movieSearch.trim().toLowerCase();
    return !q || m.title.toLowerCase().includes(q) || m.genre.toLowerCase().includes(q);
  });

  const pendingSubscribersCount = subscribers.filter((s) => s.status === 'pending').length;
  const activeSubscribersCount = subscribers.filter((s) => s.status === 'active').length;
  const activeChannelsCount = channels.filter((c) => c.isActive).length;
  const activeMoviesCount = movies.filter((m) => m.isActive).length;

  return (
    <div className="space-y-5">
      {/* Header & Primary Action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-amber-300">Consola ISP · Majaguas.net16 C.A</p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
            Administración de Clientes, Canales, Fútbol y Películas
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {activeTab === 'subscribers' && (
            <>
              <button
                type="button"
                onClick={() => void loadSubscribers()}
                disabled={loadingSubs}
                className="tv-focus h-10 px-3.5 rounded-lg bg-[#0D1B16]/85 hover:bg-white/14 disabled:opacity-60 border border-amber-200/18 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 text-amber-300 ${loadingSubs ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
              <button
                type="button"
                onClick={openNewSubscriber}
                className="tv-focus h-10 px-4 rounded-lg bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nuevo Cliente
              </button>
            </>
          )}
          {activeTab === 'channels' && (
            <>
              <button
                type="button"
                onClick={handleSeedInitialCatalog}
                disabled={seedingChannels}
                className="tv-focus h-10 px-4 rounded-lg bg-[#0D1B16]/85 hover:bg-white/14 disabled:opacity-60 border border-amber-200/18 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Database className="w-4 h-4 text-[#85E62E]" />
                {seedingChannels ? 'Cargando...' : `Paquete Español (${DEFAULT_CHANNELS.length})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlutoModalMode('live');
                  setPlutoModalOpen(true);
                }}
                className="tv-focus h-10 px-4 rounded-lg bg-[#0D1B16]/85 hover:bg-white/14 border border-amber-200/25 text-amber-200 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Tv className="w-4 h-4 text-amber-300" />
                Explorar Pluto TV
              </button>
              <button
                type="button"
                onClick={() => setM3uOpen(true)}
                className="tv-focus h-10 px-4 rounded-lg bg-[#0D1B16]/85 hover:bg-white/14 border border-amber-200/18 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-4 h-4 text-amber-300" />
                Importar M3U
              </button>
              <button
                type="button"
                onClick={openNewChannel}
                className="tv-focus h-10 px-4 rounded-lg bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nuevo Canal
              </button>
            </>
          )}
          {activeTab === 'movies' && (
            <>
              <button
                type="button"
                disabled={seedingChristmasMovies}
                onClick={async () => {
                  setSeedingChristmasMovies(true);
                  try {
                    const existingUrls = new Set(
                      (usingFirestoreMovies ? movies : []).map((m) => m.streamUrl.trim())
                    );
                    const toAdd = DEFAULT_MOVIES.filter(
                      (m) => !existingUrls.has(m.streamUrl.trim())
                    );
                    if (toAdd.length === 0) {
                      setBanner({
                        type: 'warning',
                        text: `Las ${DEFAULT_MOVIES.length} películas del catálogo gratuito (Navidad, Infantil 3D, Acción, Comedia, Suspenso y Terror) ya están cargadas.`,
                      });
                    } else {
                      let added = 0;
                      for (const mov of toAdd) {
                        await createMovie(
                          {
                            title: mov.title,
                            genre: mov.genre,
                            year: mov.year,
                            durationMin: mov.durationMin,
                            synopsis: mov.synopsis,
                            streamUrl: mov.streamUrl,
                            posterUrl: mov.posterUrl,
                            language: mov.language || 'Español',
                            subtitleUrl: mov.subtitleUrl || '',
                            quality: mov.quality,
                            minPlan: mov.minPlan,
                            isActive: true,
                          },
                          mov.id
                        );
                        added += 1;
                      }
                      setBanner({
                        type: 'success',
                        text: `Se publicaron ${added} películas verificadas (Navidad, Infantil 3D, Acción, Comedia, Suspenso y Terror) en tu catálogo VOD.`,
                      });
                    }
                  } catch {
                    setBanner({
                      type: 'error',
                      text: 'No se pudo publicar el catálogo de películas en Firestore. Inténtalo nuevamente.',
                    });
                  } finally {
                    setSeedingChristmasMovies(false);
                  }
                }}
                className="tv-focus h-10 px-4 rounded-lg bg-amber-400/18 hover:bg-amber-400/28 border border-amber-300/40 text-amber-200 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Database className="w-4 h-4 text-amber-300" />
                {seedingChristmasMovies
                  ? 'Cargando...'
                  : `Cargar Catálogo Gratis (${DEFAULT_MOVIES.length})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlutoModalMode('vod');
                  setPlutoModalOpen(true);
                }}
                className="tv-focus h-10 px-4 rounded-lg bg-[#0D1B16]/85 hover:bg-white/14 border border-amber-200/30 text-amber-200 text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Film className="w-4 h-4 text-amber-300" />
                Explorar Pluto TV
              </button>
              <button
                type="button"
                onClick={openNewMovie}
                className="tv-focus h-10 px-4 rounded-lg bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nueva Película
              </button>
            </>
          )}
        </div>
      </div>

      {/* Flat Single-Elevation KPI Strip (Tabular Numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/15 p-4">
          <p className="text-xs text-slate-300/80">Solicitudes pendientes</p>
          <p
            className={`font-mono tabular-nums text-2xl font-semibold mt-1.5 ${
              pendingSubscribersCount > 0 ? 'text-amber-300' : 'text-white'
            }`}
          >
            {pendingSubscribersCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/15 p-4">
          <p className="text-xs text-slate-300/80">Clientes activos</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#85E62E] mt-1.5">
            {activeSubscribersCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/15 p-4">
          <p className="text-xs text-slate-300/80">Canales al aire</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-white mt-1.5">
            {activeChannelsCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/15 p-4">
          <p className="text-xs text-slate-300/80">Total clientes registrados</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-white mt-1.5">
            {subscribers.length}
          </p>
        </div>
      </div>

      {/* Segmented Navigation Tabs (Always Visible Above the Fold) */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#0D1B16]/90 backdrop-blur-md border border-amber-200/18 rounded-xl w-full">
        <button
          type="button"
          onClick={() => setActiveTab('subscribers')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'subscribers'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          Clientes ISP
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('channels')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'channels'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Tv className="w-4 h-4 shrink-0" />
          Canales IPTV
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('football')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'football'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Trophy className="w-4 h-4 shrink-0" />
          Resúmenes Fútbol
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('movies')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'movies'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Film className="w-4 h-4 shrink-0" />
          Películas VOD
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('company')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'company'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Building2 className="w-4 h-4 shrink-0" />
          Canal 16 Empresa
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('industry')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'industry'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Factory className="w-4 h-4 shrink-0" />
          TV Industria
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'events'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Video className="w-4 h-4 shrink-0" />
          Eventos en Vivo
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('radios')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'radios'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Radio className="w-4 h-4 shrink-0" />
          Radio FM
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('broadcasts')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'broadcasts'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-slate-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Megaphone className="w-4 h-4 shrink-0" />
          Avisos y Publicidad
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`tv-focus px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
              : 'text-amber-200 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          Navidad y APK
        </button>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3.5 text-sm flex items-start justify-between gap-4 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : banner.type === 'warning'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-red-500/10 border-red-500/30 text-red-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Cerrar aviso"
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <DownloaderInstallModal
        open={showDownloaderPreview}
        onClose={() => setShowDownloaderPreview(false)}
      />

      <PlutoCatalogModal
        open={plutoModalOpen}
        initialMode={plutoModalMode}
        existingMovies={usingFirestoreMovies ? movies : []}
        existingChannels={usingFirestoreChannels ? channels : []}
        onClose={() => setPlutoModalOpen(false)}
        onSuccessBanner={(text) => setBanner({ type: 'success', text })}
      />

      {/* TAB 1: SUBSCRIBERS */}
      {activeTab === 'subscribers' && (
        <section className="space-y-4">
          {subInlineError && (
            <div
              role="alert"
              className="rounded-xl bg-red-500/15 border border-red-400/40 p-4 text-sm text-red-100 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p className="leading-relaxed">{subInlineError.text}</p>
                  {subInlineError.isQuota && (
                    <a
                      href={firestoreUpgradeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-xs font-semibold text-amber-100"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Ver cuota en Firebase Console
                    </a>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubInlineError(null)}
                aria-label="Cerrar error"
                className="text-red-200/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {pendingSubscribersCount > 0 && (
            <div className="rounded-xl bg-amber-500/12 border border-amber-300/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-display text-sm font-semibold text-amber-200">
                  Tienes {pendingSubscribersCount}{' '}
                  {pendingSubscribersCount === 1
                    ? 'solicitud nueva esperando aprobación'
                    : 'solicitudes nuevas esperando aprobación'}
                </p>
                <p className="text-xs text-slate-200/85 mt-0.5">
                  Haz clic en Aprobar para dar acceso inmediato a la programación de Smart TV.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubStatusFilter('pending')}
                className="tv-focus h-9 px-3.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-100 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver Pendientes ({pendingSubscribersCount})
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Buscar por nombre, usuario o contrato..."
                className="tv-focus w-full h-10 pl-10 pr-4 rounded-lg bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 rounded-lg overflow-x-auto max-w-full">
              {(['all', 'pending', 'active', 'suspended', 'expired'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setSubStatusFilter(status)}
                  className={`tv-focus px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    subStatusFilter === status
                      ? status === 'pending'
                        ? 'bg-amber-400/25 text-amber-200'
                        : 'bg-white/12 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {status === 'all'
                    ? 'Todos'
                    : status === 'pending'
                      ? `Pendientes${pendingSubscribersCount > 0 ? ` (${pendingSubscribersCount})` : ''}`
                      : status === 'active'
                        ? 'Activos'
                        : status === 'suspended'
                          ? 'Suspendidos'
                          : 'Vencidos'}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 overflow-x-auto">
            {loadingSubs ? (
              <div className="p-8 space-y-3">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="h-10 rounded bg-white/5 animate-pulse" />
                ))}
              </div>
            ) : filteredSubscribers.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Users className="w-9 h-9 text-slate-500 mx-auto" />
                <h3 className="font-display text-lg font-semibold text-white">
                  {subscribers.length === 0
                    ? 'Aún no hay clientes registrados'
                    : 'No hay clientes que coincidan con el filtro'}
                </h3>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Crea el primer usuario y contraseña para que tus clientes de fibra óptica ingresen a
                  MAJAGUAS.NET16 TV en su Smart TV.
                </p>
                {subscribers.length === 0 && (
                  <button
                    type="button"
                    onClick={openNewSubscriber}
                    className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-sm font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Registrar Primer Cliente
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-xs text-slate-400">
                    <th className="py-3.5 px-4 font-medium">Contrato</th>
                    <th className="py-3.5 px-4 font-medium">Cliente / Usuario</th>
                    <th className="py-3.5 px-4 font-medium">Plan</th>
                    <th className="py-3.5 px-4 font-medium text-right">Pantallas</th>
                    <th className="py-3.5 px-4 font-medium">Vencimiento</th>
                    <th className="py-3.5 px-4 font-medium">Estado</th>
                    <th className="py-3.5 px-4 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 text-sm">
                  {filteredSubscribers.map((sub) => (
                    <tr key={sub.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-300">
                        {sub.contractCode}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-white">{sub.fullName}</p>
                        <p className="text-xs text-slate-400 font-mono">
                          {sub.username} · {sub.authProvisioned ? 'Acceso activo' : 'Pendiente Auth'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-200">{sub.plan}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                        {sub.maxScreens}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-300">
                        {sub.expiresAt}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium">
                        {sub.status === 'pending' ? (
                          <span className="text-amber-300 font-semibold">Pendiente</span>
                        ) : sub.status === 'active' ? (
                          <span className="text-[#85E62E]">Activo</span>
                        ) : sub.status === 'suspended' ? (
                          <span className="text-amber-400">Suspendido</span>
                        ) : (
                          <span className="text-red-400">Vencido</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {sub.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleApproveSubscriber(sub)}
                              title="Aprobar acceso del cliente"
                              className="tv-focus h-8 px-3 rounded-lg bg-[#6BBF1A] hover:bg-[#85E62E] disabled:opacity-60 text-[#061104] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              {busySubId === sub.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              {busySubId === sub.id ? 'Aprobando...' : 'Aprobar'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleToggleSubStatus(sub)}
                              title={sub.status === 'active' ? 'Suspender cliente' : 'Reactivar cliente'}
                              className="tv-focus p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50 cursor-pointer"
                            >
                              {busySubId === sub.id ? (
                                <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                              ) : sub.status === 'active' ? (
                                <PauseCircle className="w-4 h-4 text-amber-400" />
                              ) : (
                                <PlayCircle className="w-4 h-4 text-emerald-400" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busySubId === sub.id}
                            onClick={() => openEditSubscriber(sub)}
                            title="Editar cliente"
                            className="tv-focus p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busySubId === sub.id}
                            onClick={() => void handleDeleteSubscriber(sub)}
                            title="Eliminar cliente"
                            className="tv-focus p-2 rounded-lg text-slate-300 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: CHANNELS */}
      {activeTab === 'channels' && (
        <section className="space-y-4">
          {!usingFirestoreChannels && (
            <div className="rounded-xl bg-[#12181F] border border-[#6BBF1A]/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-display font-semibold text-white">
                  Guardar paquete de {DEFAULT_CHANNELS.length} canales en español en Firestore
                </p>
                <p className="text-sm text-slate-400">
                  Incluye canales en vivo de Noticias, Latinos, Deportes, Novelas y Cine 24/7 listos para editar
                  o ampliar con tus propias listas M3U.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSeedInitialCatalog}
                disabled={seedingChannels}
                className="tv-focus h-10 px-4 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-60 text-[#071104] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Database className="w-4 h-4" />
                {seedingChannels ? 'Guardando...' : `Guardar ${DEFAULT_CHANNELS.length} Canales Español`}
              </button>
            </div>
          )}

          {usingFirestoreChannels && (
            <div className="rounded-xl bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-display text-sm font-semibold text-white">
                  {nonSpanishChannels.length > 0
                    ? `Se detectaron ${nonSpanishChannels.length} canales árabes o en otro idioma`
                    : 'Limpieza rápida de grilla en español'}
                </p>
                <p className="text-xs text-slate-400">
                  {nonSpanishChannels.length > 0
                    ? 'Elimina en un clic todos los canales árabes, albaneses o en otros idiomas, o deja únicamente el paquete verificado de 40 canales en español.'
                    : 'Si tienes canales importados en otros idiomas o enlaces antiguos, puedes restablecer tu grilla para dejar únicamente los 40 canales verificados en español.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {nonSpanishChannels.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRemoveNonSpanishChannels}
                    disabled={cleaningChannels}
                    className="tv-focus h-9 px-3.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 disabled:opacity-60 border border-red-500/35 text-red-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {cleaningChannels
                      ? 'Eliminando...'
                      : `Eliminar No Españoles (${nonSpanishChannels.length})`}
                  </button>
                )}
                {!confirmResetSpanish ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetSpanish(true)}
                    disabled={cleaningChannels}
                    className="tv-focus h-9 px-3.5 rounded-lg bg-white/8 hover:bg-white/14 disabled:opacity-60 border border-white/12 text-slate-200 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    Dejar Solo Español ({DEFAULT_CHANNELS.length})
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetToSpanishOnly}
                      disabled={cleaningChannels}
                      className="tv-focus h-9 px-3.5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-60 text-[#071104] text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {cleaningChannels ? 'Limpiando...' : 'Confirmar Solo Español'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetSpanish(false)}
                      className="tv-focus h-9 px-3 rounded-lg bg-white/8 hover:bg-white/14 text-slate-300 text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={channelSearch}
              onChange={(e) => setChannelSearch(e.target.value)}
              placeholder="Buscar canal por número, nombre o categoría..."
              className="tv-focus w-full h-10 pl-10 pr-4 rounded-lg bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="rounded-xl bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-3.5 px-4 font-medium">N.º</th>
                  <th className="py-3.5 px-4 font-medium">Canal / Programación</th>
                  <th className="py-3.5 px-4 font-medium">Categoría</th>
                  <th className="py-3.5 px-4 font-medium">Calidad</th>
                  <th className="py-3.5 px-4 font-medium">Plan Mínimo</th>
                  <th className="py-3.5 px-4 font-medium">Estado</th>
                  <th className="py-3.5 px-4 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-sm">
                {filteredChannels.map((ch) => (
                  <tr key={ch.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#80D926]">
                      {String(ch.number).padStart(3, '0')}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <p className="font-medium text-white truncate">{ch.name}</p>
                      <p className="text-xs text-slate-400 truncate">{ch.currentProgram}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">{ch.category}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-300">{ch.quality}</td>
                    <td className="py-3.5 px-4 text-slate-300">{ch.minPlan}</td>
                    <td className="py-3.5 px-4 text-xs font-medium">
                      {ch.isActive ? (
                        <span className="text-emerald-400">Al aire</span>
                      ) : (
                        <span className="text-slate-400">Oculto</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditChannel(ch)}
                          title="Editar canal"
                          className="tv-focus p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {usingFirestoreChannels && (
                          <button
                            type="button"
                            onClick={() => handleDeleteChannel(ch)}
                            title="Eliminar canal"
                            className="tv-focus p-2 rounded-lg text-slate-300 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: MOVIES VOD */}
      {activeTab === 'movies' && (
        <section className="space-y-4">
          {usingFirestoreMovies && movies.length > 0 && (
            <div className="rounded-xl bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-display text-sm font-semibold text-white">
                  Vaciar catálogo de películas guardadas
                </p>
                <p className="text-xs text-slate-400">
                  Elimina en un clic todas las películas actualmente almacenadas en Firestore para dejar el
                  catálogo vacío o cargar tus propios títulos.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!confirmClearMovies ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearMovies(true)}
                    disabled={clearingMovies}
                    className="tv-focus h-9 px-3.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 disabled:opacity-60 border border-red-500/35 text-red-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar Todas ({movies.length})
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleDeleteAllMovies}
                      disabled={clearingMovies}
                      className="tv-focus h-9 px-3.5 rounded-lg bg-red-500 hover:bg-red-400 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {clearingMovies ? 'Eliminando...' : 'Confirmar Eliminación'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearMovies(false)}
                      className="tv-focus h-9 px-3 rounded-lg bg-white/8 hover:bg-white/14 text-slate-300 text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={movieSearch}
              onChange={(e) => setMovieSearch(e.target.value)}
              placeholder="Buscar película por título o género..."
              className="tv-focus w-full h-10 pl-10 pr-4 rounded-lg bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="rounded-xl bg-[#0D1B16]/88 backdrop-blur-md border border-amber-200/15 overflow-x-auto">
            {filteredMovies.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Film className="w-9 h-9 text-slate-500 mx-auto" />
                <h3 className="font-display text-lg font-semibold text-white">
                  {movies.length === 0
                    ? 'No hay películas cargadas'
                    : 'No hay películas que coincidan con la búsqueda'}
                </h3>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Cuando quieras agregar tus propias películas en streaming (.m3u8 o .mp4), usa el botón
                  Nueva Película.
                </p>
              </div>
            ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-3.5 px-4 font-medium">Película</th>
                  <th className="py-3.5 px-4 font-medium">Género</th>
                  <th className="py-3.5 px-4 font-medium text-right">Año</th>
                  <th className="py-3.5 px-4 font-medium text-right">Duración</th>
                  <th className="py-3.5 px-4 font-medium">Calidad</th>
                  <th className="py-3.5 px-4 font-medium">Plan</th>
                  <th className="py-3.5 px-4 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-sm">
                {filteredMovies.map((mov) => (
                  <tr key={mov.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-12 rounded-md overflow-hidden border border-white/10 shrink-0 bg-[#070E0B]">
                          <MoviePosterArtwork movie={mov} variant="mini" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">{mov.title}</p>
                          <p className="text-xs text-slate-400 truncate">
                            {mov.language || 'Español'}
                            {mov.subtitleUrl ? ' · Subtítulos ES cargados' : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">{mov.genre}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                      {mov.year}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                      {mov.durationMin} min
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-300">{mov.quality}</td>
                    <td className="py-3.5 px-4 text-slate-300">{mov.minPlan}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditMovie(mov)}
                          title="Editar película"
                          className="tv-focus p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {usingFirestoreMovies && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMovie(mov)}
                            title="Eliminar película"
                            className="tv-focus p-2 rounded-lg text-slate-300 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>
        </section>
      )}

      {/* TAB 4A: PORTUGUESA & LLANERA FM RADIO STATIONS */}
      {activeTab === 'radios' && (
        <RadioAdminTab
          radios={radios}
          usingFirestoreRadios={usingFirestoreRadios}
          onBanner={setBanner}
        />
      )}

      {/* TAB 4B: REAL-TIME BROADCASTS & LOCAL BUSINESS ADS */}
      {activeTab === 'broadcasts' && (
        <BroadcastAdminTab broadcasts={broadcasts} onBanner={setBanner} />
      )}

      {/* TAB 4C: COMMUNITY LIVE EVENTS (YOUTUBE, FACEBOOK, TIKTOK, HLS) */}
      {activeTab === 'events' && (
        <EventsAdminTab events={events} onBanner={setBanner} />
      )}

      {/* TAB 4D: CANAL 16 MAJAGUAS.NET16 CORPORATE CHANNEL */}
      {activeTab === 'company' && (
        <CompanyChannelAdminTab videos={companyVideos} onBanner={setBanner} />
      )}

      {/* TAB 4D-2: TV INDUSTRIA MAJAGUAS (ADMIN-ONLY UPLOADS) */}
      {activeTab === 'industry' && (
        <IndustryChannelAdminTab videos={industryVideos} onBanner={setBanner} />
      )}

      {/* TAB 4E: FOOTBALL MATCH HIGHLIGHTS (YOUTUBE) */}
      {activeTab === 'football' && (
        <FootballAdminTab highlights={footballHighlights} onBanner={setBanner} />
      )}

      {/* TAB 4F: GLOBAL CHRISTMAS MODE & SMART TV DOWNLOADER APK SETTINGS */}
      {activeTab === 'settings' && (
        <section className="space-y-5">
          {/* Global Christmas Mode Control Bar */}
          <div
            className={`rounded-xl border p-4 sm:p-5 transition-colors ${
              seasonal.christmasEnabled
                ? 'bg-[#102019]/92 border-amber-300/35'
                : 'bg-[#0D1B16]/85 border-amber-200/15'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    seasonal.christmasEnabled
                      ? 'bg-amber-400/18 border-amber-300/40 text-amber-300'
                      : 'bg-white/6 border-white/10 text-slate-400'
                  }`}
                >
                  <Snowflake className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <h2 className="font-display text-sm sm:text-base font-bold text-white">
                      Modo Navidad Global
                    </h2>
                    <span
                      className={`text-xs font-semibold ${
                        seasonal.christmasEnabled ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {seasonal.christmasEnabled
                        ? '· Activo en todos los televisores'
                        : '· Desactivado (Estilo Clásico)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300/85 mt-0.5">
                    Controla a la vez el gorro en el logo, nieve sutil en Inicio y Login, guirnalda
                    superior, saludo de bienvenida y fila de Gaitas y Parrandas en todos tus clientes.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={savingSeasonal}
                onClick={() => void handleToggleGlobalChristmas()}
                className={`tv-focus h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors ${
                  seasonal.christmasEnabled
                    ? 'bg-amber-400 hover:bg-amber-300 text-[#091105]'
                    : 'bg-[#6BBF1A] hover:bg-[#7ED725] text-[#061104]'
                }`}
              >
                <Snowflake className="w-4 h-4" />
                {savingSeasonal
                  ? 'Actualizando...'
                  : seasonal.christmasEnabled
                    ? 'Apagar Modo Navidad'
                    : 'Activar Modo Navidad'}
              </button>
            </div>

            {seasonal.christmasEnabled && (
              <form
                onSubmit={handleSaveChristmasGreeting}
                className="mt-3.5 pt-3.5 border-t border-amber-200/15 flex flex-col sm:flex-row sm:items-center gap-2.5"
              >
                <label
                  htmlFor="admin-christmas-greeting"
                  className="text-xs font-medium text-amber-200/90 whitespace-nowrap shrink-0"
                >
                  Saludo de bienvenida:
                </label>
                <input
                  id="admin-christmas-greeting"
                  type="text"
                  maxLength={120}
                  value={greetingDraft}
                  onChange={(e) => setGreetingDraft(e.target.value)}
                  placeholder={DEFAULT_CHRISTMAS_GREETING}
                  className="tv-focus flex-1 h-9 px-3 rounded-lg bg-[#07110E]/85 border border-amber-200/20 text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={savingSeasonal}
                  className="tv-focus h-9 px-3.5 rounded-lg bg-white/10 hover:bg-white/18 border border-amber-200/25 text-xs font-semibold text-amber-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar saludo
                </button>
              </form>
            )}
          </div>

          {/* Smart TV Downloader Code & Direct APK Distribution Control Bar */}
          <div className="rounded-xl bg-[#0D1B16]/85 border border-[#6BBF1A]/30 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#6BBF1A]/15 border border-[#6BBF1A]/40 text-[#85E62E] flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <h2 className="font-display text-sm sm:text-base font-bold text-white">
                      Código Downloader y APK para Smart TV
                    </h2>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#85E62E]">
                      {tvDist.downloaderCode
                        ? `· Código activo: ${tvDist.downloaderCode}`
                        : '· Enlace directo: majaguastv.vercel.app/apk'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300/85 mt-0.5 leading-relaxed">
                    1) Pega abajo el enlace directo de tu APK (GitHub Releases o Google Drive). 2) Abre{' '}
                    <span className="font-mono text-amber-200">go.aftvnews.com</span>, pega{' '}
                    <span className="font-mono text-[#85E62E]">https://majaguastv.vercel.app/apk</span>{' '}
                    para obtener tu código numérico oficial y guárdalo aquí.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyShortApkUrl()}
                  className="tv-focus h-9 px-3 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedShortApk ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#85E62E]" />
                      Enlace /apk copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#85E62E]" />
                      Copiar enlace /apk
                    </>
                  )}
                </button>
                <a
                  href={AFTVNEWS_SHORTENER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="tv-focus h-9 px-3 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Generar código en AFTVnews
                </a>
                <button
                  type="button"
                  onClick={() => setShowDownloaderPreview(true)}
                  className="tv-focus h-9 px-3 rounded-lg bg-[#6BBF1A]/18 hover:bg-[#6BBF1A]/28 border border-[#6BBF1A]/45 text-xs font-semibold text-[#85E62E] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Tv className="w-3.5 h-3.5" />
                  Ver guía / WhatsApp
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveTvDistribution}
              className="pt-3.5 border-t border-white/10 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-3 space-y-1">
                <label
                  htmlFor="admin-downloader-code"
                  className="block text-xs font-medium text-slate-200"
                >
                  Código Downloader (números)
                </label>
                <input
                  id="admin-downloader-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={downloaderCodeDraft}
                  onChange={(e) =>
                    setDownloaderCodeDraft(e.target.value.replace(/\D/g, '').slice(0, 12))
                  }
                  placeholder="Ej. 482910"
                  className="tv-focus w-full h-9 px-3 rounded-lg bg-[#07110E]/85 border border-amber-200/20 font-mono tabular-nums text-sm font-semibold text-[#85E62E] placeholder:text-slate-500"
                />
              </div>

              <div className="md:col-span-5 space-y-1">
                <label htmlFor="admin-apk-url" className="block text-xs font-medium text-slate-200">
                  Enlace directo del archivo .apk (GitHub Release o Google Drive)
                </label>
                <input
                  id="admin-apk-url"
                  type="url"
                  maxLength={512}
                  value={apkUrlDraft}
                  onChange={(e) => setApkUrlDraft(e.target.value)}
                  placeholder="Ej. https://github.com/usuario/repo/releases/download/latest/majaguas-net16-tv.apk"
                  className={`tv-focus w-full h-9 px-3 rounded-lg bg-[#07110E]/85 border text-xs sm:text-sm text-white placeholder:text-slate-500 ${
                    isSelfLoopApkUrl(apkUrlDraft) ? 'border-amber-400' : 'border-amber-200/20'
                  }`}
                />
                {isSelfLoopApkUrl(apkUrlDraft) && (
                  <p className="text-[11px] text-amber-300 leading-snug">
                    No pegues majaguastv.vercel.app/apk aquí: pega el enlace de tu archivo .apk en
                    Google Drive o GitHub Releases (o bórralo para detección automática).
                  </p>
                )}
              </div>

              <div className="md:col-span-2 space-y-1">
                <label
                  htmlFor="admin-apk-version"
                  className="block text-xs font-medium text-slate-200"
                >
                  Versión APK
                </label>
                <input
                  id="admin-apk-version"
                  type="text"
                  maxLength={24}
                  value={apkVersionDraft}
                  onChange={(e) => setApkVersionDraft(e.target.value)}
                  placeholder={DEFAULT_APK_VERSION}
                  className="tv-focus w-full h-9 px-3 rounded-lg bg-[#07110E]/85 border border-amber-200/20 font-mono tabular-nums text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={savingTvDist}
                  className="tv-focus w-full h-9 px-3.5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingTvDist ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* MODAL: CREATE / EDIT SUBSCRIBER */}
      {subModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#12181F] border border-white/15 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-white">
                {editingSub ? 'Editar Cliente ISP' : 'Nuevo Cliente Smart TV'}
              </h3>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSubscriber} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Nombre completo</label>
                  <input
                    required
                    value={subFullName}
                    onChange={(e) => setSubFullName(e.target.value)}
                    placeholder="ej. María González"
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Código de contrato</label>
                  <input
                    required
                    value={subContract}
                    onChange={(e) => setSubContract(e.target.value)}
                    placeholder="MJ-2026-0001"
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Usuario Smart TV</label>
                  <input
                    required
                    value={subUsername}
                    onChange={(e) => setSubUsername(e.target.value)}
                    placeholder="ej. maria.gonzalez"
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                  />
                </div>
                {!editingSub && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300">
                      Contraseña inicial (mín. 6)
                    </label>
                    <input
                      required
                      type="text"
                      minLength={6}
                      value={subPassword}
                      onChange={(e) => setSubPassword(e.target.value)}
                      placeholder="ej. Majaguas2026"
                      className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Plan de TV</label>
                  <select
                    value={subPlan}
                    onChange={(e) => setSubPlan(e.target.value as PlanTier)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {PLAN_TIERS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Pantallas</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={subScreens}
                    onChange={(e) => setSubScreens(Number(e.target.value))}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Estado</label>
                  <select
                    value={subStatus}
                    onChange={(e) => setSubStatus(e.target.value as SubscriberStatus)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    <option value="pending">Pendiente de aprobación</option>
                    <option value="active">Activo</option>
                    <option value="suspended">Suspendido</option>
                    <option value="expired">Vencido</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Fecha de vencimiento</label>
                <input
                  type="date"
                  required
                  value={subExpires}
                  onChange={(e) => setSubExpires(e.target.value)}
                  className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setSubModalOpen(false)}
                  className="tv-focus h-10 px-4 rounded-lg bg-white/8 hover:bg-white/15 text-sm text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingSub}
                  className="tv-focus h-10 px-5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-60 text-[#071104] text-sm font-semibold cursor-pointer"
                >
                  {savingSub ? 'Guardando...' : editingSub ? 'Guardar Cambios' : 'Crear Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT CHANNEL */}
      {chModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-[#0D1B16]/95 backdrop-blur-xl border border-amber-200/20 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-white">
                {editingCh ? 'Editar Canal IPTV' : 'Agregar Canal IPTV'}
              </h3>
              <button
                type="button"
                onClick={() => setChModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveChannel} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Número</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={9999}
                    value={chNumber}
                    onChange={(e) => setChNumber(Number(e.target.value))}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-medium text-slate-300">Nombre del canal</label>
                  <input
                    required
                    value={chName}
                    onChange={(e) => setChName(e.target.value)}
                    placeholder="ej. Majaguas Deportes 2 HD"
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-300">
                    URL del Stream (HLS .m3u8, Pelota Libre, Pluto TV, YouTube Live, Facebook o TikTok)
                  </label>
                  {isPlutoTvUrl(chStreamUrl) && (
                    <button
                      type="button"
                      disabled={resolvingPlutoChannel}
                      onClick={() => handleAutoFillPlutoChannel()}
                      className="tv-focus h-7 px-2.5 rounded-md bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${resolvingPlutoChannel ? 'animate-spin' : ''}`} />
                      <span>{resolvingPlutoChannel ? 'Leyendo Pluto TV...' : 'Autocompletar Pluto TV'}</span>
                    </button>
                  )}
                </div>
                <input
                  required
                  type="text"
                  value={chStreamUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setChStreamUrl(nextUrl);
                    if (isPlutoTvUrl(nextUrl) && !chName.trim()) {
                      void handleAutoFillPlutoChannel(nextUrl);
                    } else if (isWebChannelEmbedUrl(nextUrl)) {
                      if (!chName.trim()) {
                        const suggested = suggestChannelNameFromWebUrl(nextUrl);
                        if (suggested) setChName(suggested);
                      }
                      if (/futbol|pelota|sport|espn|fox|tnt|tyc|directv|dsports/i.test(nextUrl)) {
                        setChCategory('Deportes');
                        if (!chArtwork.trim()) setChArtwork(ARTWORK_ASSETS.sports);
                      }
                    }
                  }}
                  placeholder="https://futbollibreaqui.org/en-vivo/... , Pluto TV o .m3u8"
                  className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Categoría</label>
                  <select
                    value={chCategory}
                    onChange={(e) => setChCategory(e.target.value as ChannelCategory)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {CHANNEL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Calidad</label>
                  <select
                    value={chQuality}
                    onChange={(e) => setChQuality(e.target.value as VideoQuality)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {VIDEO_QUALITIES.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Plan mínimo</label>
                  <select
                    value={chMinPlan}
                    onChange={(e) => setChMinPlan(e.target.value as PlanTier)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {PLAN_TIERS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Programa actual (EPG)</label>
                  <input
                    required
                    value={chCurrentProg}
                    onChange={(e) => setChCurrentProg(e.target.value)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Siguiente programa</label>
                  <input
                    value={chNextProg}
                    onChange={(e) => setChNextProg(e.target.value)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Horario EPG</label>
                  <input
                    value={chSchedule}
                    onChange={(e) => setChSchedule(e.target.value)}
                    placeholder="20:00 - 22:00"
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Portada rápida</label>
                  <select
                    value={ARTWORK_PRESETS.some((p) => p.value === chArtwork) ? chArtwork : '__custom'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom') setChArtwork(e.target.value);
                    }}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {ARTWORK_PRESETS.map((preset) => (
                      <option key={preset.label} value={preset.value}>
                        {preset.label}
                      </option>
                    ))}
                    <option value="__custom">URL personalizada</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={chIsActive}
                  onChange={(e) => setChIsActive(e.target.checked)}
                  className="accent-[#6BBF1A] w-4 h-4"
                />
                Canal activo y visible para clientes Smart TV
              </label>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setChModalOpen(false)}
                  className="tv-focus h-10 px-4 rounded-lg bg-white/8 hover:bg-white/15 text-sm text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCh}
                  className="tv-focus h-10 px-5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-60 text-[#071104] text-sm font-semibold cursor-pointer"
                >
                  {savingCh ? 'Guardando...' : 'Guardar Canal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT MOVIE */}
      {movModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-[#0D1B16]/95 backdrop-blur-xl border border-amber-200/20 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-white">
                {editingMov ? 'Editar Película VOD' : 'Enlazar Película en Streaming'}
              </h3>
              <button
                type="button"
                onClick={() => setMovModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMovie} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Título de la película</label>
                <input
                  required
                  value={movTitle}
                  onChange={(e) => setMovTitle(e.target.value)}
                  placeholder="ej. Sintel — Edición 4K"
                  className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-300">
                    URL del Video (Pluto TV, .m3u8, .mp4, YouTube, Google Drive o Archive.org)
                  </label>
                  {isPlutoTvUrl(movStreamUrl) && (
                    <button
                      type="button"
                      disabled={resolvingPlutoMovie}
                      onClick={() => handleAutoFillPlutoMovie()}
                      className="tv-focus h-7 px-2.5 rounded-md bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${resolvingPlutoMovie ? 'animate-spin' : ''}`} />
                      <span>{resolvingPlutoMovie ? 'Leyendo Pluto TV...' : 'Autocompletar Pluto TV'}</span>
                    </button>
                  )}
                </div>
                <input
                  required
                  type="url"
                  value={movStreamUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setMovStreamUrl(nextUrl);
                    if (isPlutoTvUrl(nextUrl) && !movTitle.trim()) {
                      void handleAutoFillPlutoMovie(nextUrl);
                    } else if (!movPosterUrl.trim() || isGenericPlaceholderPoster(movPosterUrl)) {
                      const ytThumb = getYouTubePosterUrl(nextUrl);
                      if (ytThumb) setMovPosterUrl(ytThumb);
                    }
                  }}
                  placeholder="https://pluto.tv/latam/on-demand/movies/... o https://.../pelicula.mp4"
                  className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                />
                <p className="text-[11px] text-slate-400">
                  Acepta links de Pluto TV (películas y episodios), enlaces directos (.mp4 / .m3u8), YouTube, Google Drive, Vimeo o Archive.org.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Género</label>
                  <select
                    value={movGenre}
                    onChange={(e) => setMovGenre(e.target.value as MovieGenre)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {MOVIE_GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Año</label>
                  <input
                    required
                    type="number"
                    min={1900}
                    max={2100}
                    value={movYear}
                    onChange={(e) => setMovYear(Number(e.target.value))}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Duración (min)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={600}
                    value={movDuration}
                    onChange={(e) => setMovDuration(Number(e.target.value))}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Calidad</label>
                  <select
                    value={movQuality}
                    onChange={(e) => setMovQuality(e.target.value as VideoQuality)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {VIDEO_QUALITIES.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Plan mínimo</label>
                  <select
                    value={movMinPlan}
                    onChange={(e) => setMovMinPlan(e.target.value as PlanTier)}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {PLAN_TIERS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Movie Poster Studio Uploader & Live Preview */}
              <div className="rounded-xl bg-[#091511] border border-amber-200/18 p-4">
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-24 aspect-[2/3] rounded-lg overflow-hidden border border-white/15 shrink-0 bg-[#070E0B] shadow-md">
                    <MoviePosterArtwork
                      movie={{
                        id: editingMov?.id || 'preview',
                        title: movTitle.trim() || 'Título de Película',
                        genre: movGenre,
                        year: movYear,
                        durationMin: movDuration,
                        quality: movQuality,
                        posterUrl: movPosterUrl,
                        streamUrl: movStreamUrl,
                      }}
                      variant="poster"
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5 w-full">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white">Carátula / Portada de la Película</p>
                      <div className="flex items-center gap-2">
                        <label className="tv-focus inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-xs font-semibold cursor-pointer whitespace-nowrap">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{posterUploading ? `Subiendo ${posterUploadPct}%` : 'Subir Portada'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            disabled={posterUploading}
                            onChange={handleMoviePosterUpload}
                            className="sr-only"
                          />
                        </label>
                        {movPosterUrl && !posterUploading && (
                          <button
                            type="button"
                            onClick={() => {
                              setMovPosterUrl('');
                              setPosterError(null);
                            }}
                            className="tv-focus h-8 px-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-slate-300 text-xs cursor-pointer whitespace-nowrap"
                          >
                            Auto
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={isUploadedMediaUri(movPosterUrl) ? '' : movPosterUrl}
                      onChange={(e) => {
                        setPosterError(null);
                        setMovPosterUrl(e.target.value);
                      }}
                      placeholder={
                        isUploadedMediaUri(movPosterUrl)
                          ? 'Portada subida desde tu equipo (lista para publicar)'
                          : 'https://.../caratula.jpg (o déjalo vacío para portada automática)'
                      }
                      disabled={posterUploading}
                      className="tv-focus w-full h-9 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-xs font-mono text-white placeholder:text-slate-500"
                    />

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Sube una foto de la carátula desde tu equipo, pega un enlace directo de imagen o déjalo vacío para usar automáticamente la miniatura de YouTube o una portada de cine por género.
                    </p>

                    {isUploadedMediaUri(movPosterUrl) && !posterUploading && (
                      <p className="text-xs text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Portada personalizada cargada en el servidor.</span>
                      </p>
                    )}

                    {posterError && (
                      <p className="text-xs text-red-300 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{posterError}</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Idioma original del audio</label>
                  <select
                    value={movLanguage}
                    onChange={(e) => {
                      const nextLang = e.target.value as MovieLanguage;
                      setMovLanguage(nextLang);
                      setMovAutoTranslateSub(nextLang === 'Inglés' || nextLang === 'Otro idioma');
                    }}
                    className="tv-focus w-full h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                  >
                    {MOVIE_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 flex flex-col justify-end">
                  <label className="flex items-center gap-2 text-xs text-slate-200 h-10 px-3 rounded-lg bg-[#0A1612] border border-amber-200/15 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={movAutoTranslateSub}
                      onChange={(e) => setMovAutoTranslateSub(e.target.checked)}
                      className="accent-[#6BBF1A] w-4 h-4 shrink-0"
                    />
                    <span className="truncate">Traducir .SRT/.VTT al español al subir</span>
                  </label>
                </div>
              </div>

              {/* Spanish Subtitles Upload & Auto-Translate Box */}
              <div className="rounded-xl bg-[#091511] border border-amber-200/18 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Subtitles className="w-4 h-4 text-[#80D926] shrink-0" />
                    <p className="text-xs font-semibold text-white">
                      Subtítulos en Español (.SRT o .VTT)
                    </p>
                  </div>
                  <label className="tv-focus inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{subProcessing ? 'Procesando...' : 'Subir .SRT / .VTT'}</span>
                    <input
                      type="file"
                      accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
                      disabled={subProcessing}
                      onChange={handleSubtitleFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  Si el video .m3u8 trae subtítulos integrados en inglés u otro idioma, el reproductor los
                  traduce al español automáticamente. También puedes subir un archivo .SRT/.VTT desde tu
                  equipo o pegar un enlace externo:
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={movSubtitleUrl}
                    onChange={(e) => setMovSubtitleUrl(e.target.value)}
                    placeholder="https://.../subtitulos.vtt o sube un archivo .srt arriba"
                    disabled={subProcessing}
                    className="tv-focus flex-1 h-9 px-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-xs font-mono text-white placeholder:text-slate-500"
                  />
                  {/^https?:\/\//i.test(movSubtitleUrl.trim()) && (
                    <button
                      type="button"
                      disabled={subProcessing}
                      onClick={handleTranslateExternalSubtitleUrl}
                      className="tv-focus h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Languages className="w-3.5 h-3.5" />
                      Traducir al Español
                    </button>
                  )}
                  {movSubtitleUrl && !subProcessing && (
                    <button
                      type="button"
                      onClick={() => {
                        setMovSubtitleUrl('');
                        setSubSummary('');
                        setSubError(null);
                      }}
                      title="Quitar subtítulos"
                      className="tv-focus h-9 px-2.5 rounded-lg bg-white/8 hover:bg-red-500/20 text-slate-300 hover:text-red-300 text-xs cursor-pointer shrink-0"
                    >
                      Quitar
                    </button>
                  )}
                </div>

                {subProcessing && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs text-[#80D926]">
                      <span>{subProgressLabel || 'Procesando subtítulos...'}</span>
                      <span className="font-mono tabular-nums">{subProgressPct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#6BBF1A] transition-all duration-300"
                        style={{ width: `${Math.max(5, subProgressPct)}%` }}
                      />
                    </div>
                  </div>
                )}

                {subSummary && !subProcessing && (
                  <p className="text-xs text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{subSummary}</span>
                  </p>
                )}

                {subError && (
                  <p className="text-xs text-red-300 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{subError}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Sinopsis</label>
                <textarea
                  required
                  rows={3}
                  maxLength={360}
                  value={movSynopsis}
                  onChange={(e) => setMovSynopsis(e.target.value)}
                  placeholder="Resumen breve que verán tus clientes en su Smart TV..."
                  className="tv-focus w-full p-3 rounded-lg bg-[#0A1612] border border-amber-200/18 text-sm text-white"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={movIsActive}
                  onChange={(e) => setMovIsActive(e.target.checked)}
                  className="accent-[#6BBF1A] w-4 h-4"
                />
                Película activa y visible en el catálogo Smart TV
              </label>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setMovModalOpen(false)}
                  className="tv-focus h-10 px-4 rounded-lg bg-white/8 hover:bg-white/15 text-sm text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingMov}
                  className="tv-focus h-10 px-5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-60 text-[#071104] text-sm font-semibold cursor-pointer"
                >
                  {savingMov ? 'Guardando...' : 'Guardar Película'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: M3U BULK IMPORT */}
      {m3uOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-[#0D1B16]/95 backdrop-blur-xl border border-amber-200/20 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-white">
                Importar Lista IPTV (.M3U / .M3U8)
              </h3>
              <button
                type="button"
                onClick={() => setM3uOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-sm text-slate-300">
                  Pega tu lista <span className="font-mono text-white">#EXTM3U</span> (hasta 100 canales) o
                  prueba con nuestra lista gratuita en español:
                </p>
                <button
                  type="button"
                  onClick={() => handleParseM3U(SAMPLE_FREE_M3U_PLAYLIST)}
                  className="tv-focus px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-medium text-[#80D926] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cargar M3U de Prueba Gratis
                </button>
              </div>
              <textarea
                rows={7}
                value={m3uText}
                onChange={(e) => handleParseM3U(e.target.value)}
                placeholder={'#EXTM3U\n#EXTINF:-1 group-title="Deportes",Canal Deportivo HD\nhttps://ejemplo.com/live/deportes.m3u8'}
                className="tv-focus w-full p-3 rounded-xl bg-[#0A1612] border border-amber-200/18 text-xs font-mono text-white placeholder:text-slate-500"
              />
              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={m3uIncludeAll}
                  onChange={(e) => {
                    setM3uIncludeAll(e.target.checked);
                    handleParseM3U(m3uText, e.target.checked);
                  }}
                  className="accent-[#6BBF1A] w-4 h-4"
                />
                Incluir también enlaces http://, duplicados y marcados como geobloqueados
              </label>
              {m3uStats &&
                (m3uStats.skippedHttp > 0 ||
                  m3uStats.skippedGeo > 0 ||
                  m3uStats.skippedDuplicate > 0 ||
                  m3uStats.skippedTooLong > 0) && (
                  <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
                    Filtrados automáticamente para evitar fallos de reproducción:{' '}
                    {[
                      m3uStats.skippedHttp > 0 ? `${m3uStats.skippedHttp} enlaces http:// inseguros` : '',
                      m3uStats.skippedGeo > 0 ? `${m3uStats.skippedGeo} geobloqueados` : '',
                      m3uStats.skippedDuplicate > 0 ? `${m3uStats.skippedDuplicate} duplicados` : '',
                      m3uStats.skippedTooLong > 0 ? `${m3uStats.skippedTooLong} URLs inválidas` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    .
                  </p>
                )}
              {m3uPreview.length > 0 && (
                <div className="rounded-xl bg-[#0A0E12] border border-white/10 p-3 max-h-44 overflow-y-auto space-y-1.5">
                  <p className="text-xs font-medium text-[#80D926]">
                    {m3uPreview.length} canales HTTPS válidos listos para importar:
                  </p>
                  {m3uPreview.map((item) => (
                    <div
                      key={`${item.number}-${item.name}`}
                      className="flex items-center justify-between text-xs text-slate-300 py-1 border-b border-white/5 last:border-none"
                    >
                      <span className="truncate">
                        <span className="font-mono text-slate-400 mr-2">#{item.number}</span>
                        {item.name}
                      </span>
                      <span className="text-slate-400 shrink-0 ml-2">
                        {item.category} · {item.quality}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setM3uOpen(false)}
                className="tv-focus h-10 px-4 rounded-lg bg-white/8 hover:bg-white/15 text-sm text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleImportM3U}
                disabled={m3uPreview.length === 0 || importingM3u}
                className="tv-focus h-10 px-5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-50 text-[#071104] text-sm font-semibold cursor-pointer"
              >
                {importingM3u ? 'Importando...' : `Importar ${m3uPreview.length} Canales`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
