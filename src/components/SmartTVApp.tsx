import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Star,
  Clock,
  LogOut,
  Lock,
  Tv,
  Play,
  ShieldCheck,
  Film,
  X,
  ListVideo,
  RotateCcw,
  CalendarClock,
  Gauge,
  LayoutGrid,
  Newspaper,
  Globe,
  Trophy,
  Heart,
  Clapperboard,
  Flag,
  Popcorn,
  Compass,
  Smile,
  Music,
  Flame,
  Ghost,
  Rocket,
  Theater,
  Laugh,
  Palette,
  BookOpen,
  Users,
  Video,
  Radio,
  UserCircle,
  Building2,
  Factory,
  Home,
  Download,
} from 'lucide-react';
import {
  CHANNEL_CATEGORIES,
  MOVIE_GENRES,
  PLAN_RANK,
  type BroadcastMessage,
  type Channel,
  type ChannelCategory,
  type CommunityEvent,
  type CompanyVideo,
  type FootballHighlight,
  type IndustryVideo,
  type Movie,
  type MovieGenre,
  type RadioStation,
  type ViewerSession,
  type WatchHistoryItem,
} from '../types/tv';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';
import { VideoPlayer } from './VideoPlayer';
import { VodPlayer } from './VodPlayer';
import { ChannelCard } from './ChannelCard';
import { ChannelCoverArtwork } from './ChannelCoverArtwork';
import { MoviePosterArtwork } from './MoviePosterArtwork';
import { AdminPanel, type AdminTab } from './AdminPanel';
import { RadioSection } from './RadioSection';
import { CommunityEventsSection } from './CommunityEventsSection';
import { CompanyChannelSection } from './CompanyChannelSection';
import { IndustryChannelSection } from './IndustryChannelSection';
import { FootballHighlightsSection } from './FootballHighlightsSection';
import { HomeHubSection } from './HomeHubSection';
import { MajaguasLogo } from './MajaguasLogo';
import { ChristmasHeaderGarland } from './ChristmasDecor';
import { LiveBroadcastOverlay } from './LiveBroadcastOverlay';
import { PWAInstallButton } from './PWAInstallButton';
import { DownloaderInstallModal } from './DownloaderInstallModal';
import { getShortApkDisplayHost, useTvDistributionSettings } from '../lib/tvDistribution';
import { focusFirstInteractiveElement } from '../hooks/useGlobalSpatialNavigation';
import {
  QUALITY_MODE_ORDER,
  QUALITY_PROFILES,
  useQualityMode,
} from '../lib/bandwidthManager';

type NavSection =
  | 'home'
  | 'live'
  | 'company'
  | 'industry'
  | 'events'
  | 'football'
  | 'movies'
  | 'radio'
  | 'epg'
  | 'favorites'
  | 'account'
  | 'admin';

declare global {
  interface Window {
    __majaguasHandleBack?: () => 'handled' | 'exit';
  }
}

const DOUBLE_BACK_EXIT_WINDOW_MS = 2500;

const NAV_SECTION_META: Record<
  NavSection,
  { Icon: React.ComponentType<{ className?: string }>; colorClass: string }
> = {
  home: { Icon: Home, colorClass: 'text-[#85E62E]' },
  live: { Icon: Tv, colorClass: 'text-emerald-300' },
  company: { Icon: Building2, colorClass: 'text-teal-300' },
  industry: { Icon: Factory, colorClass: 'text-amber-300' },
  events: { Icon: Video, colorClass: 'text-rose-400' },
  football: { Icon: Trophy, colorClass: 'text-[#85E62E]' },
  movies: { Icon: Clapperboard, colorClass: 'text-violet-400' },
  radio: { Icon: Radio, colorClass: 'text-amber-300' },
  epg: { Icon: LayoutGrid, colorClass: 'text-sky-400' },
  favorites: { Icon: Star, colorClass: 'text-yellow-300' },
  account: { Icon: UserCircle, colorClass: 'text-emerald-300' },
  admin: { Icon: ShieldCheck, colorClass: 'text-amber-300' },
};

const CHANNEL_CATEGORY_META: Record<
  'Todos' | ChannelCategory,
  { Icon: React.ComponentType<{ className?: string }>; colorClass: string }
> = {
  Todos: { Icon: LayoutGrid, colorClass: 'text-[#85E62E]' },
  Noticias: { Icon: Newspaper, colorClass: 'text-sky-400' },
  Latinos: { Icon: Globe, colorClass: 'text-amber-300' },
  Deportes: { Icon: Trophy, colorClass: 'text-orange-400' },
  Novelas: { Icon: Heart, colorClass: 'text-rose-400' },
  Cine: { Icon: Clapperboard, colorClass: 'text-violet-400' },
  Nacionales: { Icon: Flag, colorClass: 'text-yellow-300' },
  Entretenimiento: { Icon: Popcorn, colorClass: 'text-emerald-300' },
  Documentales: { Icon: Compass, colorClass: 'text-teal-300' },
  Infantil: { Icon: Smile, colorClass: 'text-pink-400' },
  Musica: { Icon: Music, colorClass: 'text-fuchsia-400' },
};

const MOVIE_GENRE_META: Record<
  'Todas' | MovieGenre,
  { Icon: React.ComponentType<{ className?: string }>; colorClass: string }
> = {
  Todas: { Icon: LayoutGrid, colorClass: 'text-[#85E62E]' },
  Accion: { Icon: Flame, colorClass: 'text-orange-400' },
  Suspenso: { Icon: Clock, colorClass: 'text-amber-300' },
  Terror: { Icon: Ghost, colorClass: 'text-rose-400' },
  'Ciencia Ficcion': { Icon: Rocket, colorClass: 'text-sky-400' },
  Drama: { Icon: Theater, colorClass: 'text-violet-400' },
  Comedia: { Icon: Laugh, colorClass: 'text-yellow-300' },
  Animacion: { Icon: Palette, colorClass: 'text-pink-400' },
  Documental: { Icon: BookOpen, colorClass: 'text-teal-300' },
  Familia: { Icon: Users, colorClass: 'text-emerald-300' },
};

interface SmartTVAppProps {
  session: ViewerSession;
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
  favoriteIds: string[];
  watchHistory: WatchHistoryItem[];
  onToggleFavorite: (channel: Channel) => void;
  onChannelWatched: (channel: Channel) => void;
  onLogout: () => void;
}

const HUD_AUTO_HIDE_MS = 4000;
const ZAP_BANNER_MS = 3200;
const LAST_CHANNEL_STORAGE_KEY = 'majaguas_tv_last_channel_v1';

function readSavedChannelId(): string {
  try {
    return localStorage.getItem(LAST_CHANNEL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function getDaysUntilExpiry(expiresAt: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) return null;
  const [y, m, d] = expiresAt.split('-').map(Number);
  const expDate = new Date(y, m - 1, d, 23, 59, 59);
  const diffMs = expDate.getTime() - Date.now();
  return Math.ceil(diffMs / 86_400_000);
}

export const SmartTVApp: React.FC<SmartTVAppProps> = ({
  session,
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
  favoriteIds,
  watchHistory,
  onToggleFavorite,
  onChannelWatched,
  onLogout,
}) => {
  const [section, setSection] = useState<NavSection>(() => {
    if (session.isAdmin && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (window.location.hash === '#admin' || params.get('admin') === '1') {
        return 'admin';
      }
    }
    return 'home';
  });
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab | undefined>(undefined);
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | ChannelCategory>('Todos');
  const [epgCategory, setEpgCategory] = useState<'Todos' | ChannelCategory>('Todos');
  const [epgSearch, setEpgSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<'Todas' | MovieGenre>('Todas');
  const [movieSearch, setMovieSearch] = useState('');
  const [activeMovieId, setActiveMovieId] = useState<string | null>(null);
  const [selectedCompanyVideoId, setSelectedCompanyVideoId] = useState<string | null>(null);
  const [selectedIndustryVideoId, setSelectedIndustryVideoId] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedFootballId, setSelectedFootballId] = useState<string | null>(null);
  const [selectedRadioId, setSelectedRadioId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentChannelId, setCurrentChannelId] = useState<string>(
    () => readSavedChannelId() || channels[0]?.id || ''
  );
  const [previousChannelId, setPreviousChannelId] = useState<string | null>(null);
  const [dialBuffer, setDialBuffer] = useState<string>('');
  const [logoError, setLogoError] = useState(false);
  const [renewalDismissed, setRenewalDismissed] = useState(false);
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [qualityMode, setQualityMode] = useQualityMode();
  const tvDistribution = useTvDistributionSettings();
  const [downloaderModalOpen, setDownloaderModalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('instalar-tv') === '1' || params.get('downloader') === '1';
  });

  // Fullscreen Live TV HUD & Translucent Quick-Zap Drawer state
  const [hudVisible, setHudVisible] = useState<boolean>(true);
  const [channelDrawerOpen, setChannelDrawerOpen] = useState<boolean>(false);
  const [zapBannerChannel, setZapBannerChannel] = useState<Channel | null>(null);
  const [exitPromptVisible, setExitPromptVisible] = useState<boolean>(false);

  const dialTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const zapTimerRef = useRef<number | null>(null);
  const exitPromptTimerRef = useRef<number | null>(null);
  const lastBackPressRef = useRef<number>(0);
  const mainRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  const playableChannels = useMemo(
    () => channels.filter((c) => c.isActive || session.isAdmin),
    [channels, session.isAdmin]
  );

  const playableMovies = useMemo(
    () => movies.filter((m) => m.isActive || session.isAdmin),
    [movies, session.isAdmin]
  );

  const playableRadios = useMemo(
    () => radios.filter((r) => r.isActive || session.isAdmin),
    [radios, session.isAdmin]
  );

  const playableEvents = useMemo(
    () => events.filter((e) => e.isActive || session.isAdmin),
    [events, session.isAdmin]
  );

  const playableCompanyVideos = useMemo(
    () => companyVideos.filter((v) => v.isActive),
    [companyVideos]
  );

  const playableIndustryVideos = useMemo(
    () => industryVideos.filter((v) => v.isActive),
    [industryVideos]
  );

  const hasLiveCommunityEvent = useMemo(
    () => playableEvents.some((e) => e.isActive && e.status === 'live'),
    [playableEvents]
  );

  const activeMovie = useMemo(
    () => playableMovies.find((m) => m.id === activeMovieId) || null,
    [playableMovies, activeMovieId]
  );

  const filteredMovies = useMemo(() => {
    const q = movieSearch.trim().toLowerCase();
    return playableMovies.filter((m) => {
      const matchesGenre = selectedGenre === 'Todas' || m.genre === selectedGenre;
      if (!matchesGenre) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q) ||
        String(m.year).includes(q)
      );
    });
  }, [playableMovies, selectedGenre, movieSearch]);

  // Keep selected channel valid when channel list changes
  useEffect(() => {
    if (playableChannels.length === 0) return;
    if (!playableChannels.some((c) => c.id === currentChannelId)) {
      setCurrentChannelId(playableChannels[0].id);
    }
  }, [playableChannels, currentChannelId]);

  const activeChannel = useMemo(
    () => playableChannels.find((c) => c.id === currentChannelId) || playableChannels[0] || null,
    [playableChannels, currentChannelId]
  );

  const clearHudTimer = useCallback(() => {
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
  }, []);

  const scheduleHudAutoHide = useCallback(() => {
    clearHudTimer();
    hudTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, HUD_AUTO_HIDE_MS);
  }, [clearHudTimer]);

  const showHudTemporarily = useCallback(
    (focusHeader = false) => {
      setHudVisible(true);
      scheduleHudAutoHide();
      if (focusHeader) {
        window.requestAnimationFrame(() => {
          focusFirstInteractiveElement(headerRef.current || undefined);
        });
      }
    },
    [scheduleHudAutoHide]
  );

  const triggerZapBanner = useCallback((channel: Channel) => {
    setZapBannerChannel(channel);
    if (zapTimerRef.current) window.clearTimeout(zapTimerRef.current);
    zapTimerRef.current = window.setTimeout(() => {
      setZapBannerChannel(null);
    }, ZAP_BANNER_MS);
  }, []);

  // Start / pause 4-second HUD auto-hide timer in Live TV mode
  useEffect(() => {
    if (section !== 'live') {
      clearHudTimer();
      setHudVisible(true);
      setChannelDrawerOpen(false);
      return;
    }

    if (channelDrawerOpen) {
      clearHudTimer();
      return;
    }

    if (hudVisible) {
      scheduleHudAutoHide();
    }

    return clearHudTimer;
  }, [section, hudVisible, channelDrawerOpen, scheduleHudAutoHide, clearHudTimer]);

  // Keep live digital TV clock ticking every 30s & cleanup timers on unmount
  useEffect(() => {
    const clockInterval = window.setInterval(() => {
      setClockTick(Date.now());
    }, 30_000);

    return () => {
      window.clearInterval(clockInterval);
      if (dialTimerRef.current) window.clearTimeout(dialTimerRef.current);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      if (zapTimerRef.current) window.clearTimeout(zapTimerRef.current);
    };
  }, []);

  // Auto-focus active channel inside the translucent Quick-Zap drawer when opened
  useEffect(() => {
    if (!channelDrawerOpen) return;
    const raf = window.requestAnimationFrame(() => {
      const drawer = drawerRef.current;
      if (!drawer) return;
      const activeBtn = drawer.querySelector<HTMLElement>(
        `[data-drawer-channel-id="${currentChannelId}"]`
      );
      if (activeBtn) {
        activeBtn.focus({ preventScroll: true });
        activeBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        focusFirstInteractiveElement(drawer);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [channelDrawerOpen, currentChannelId]);

  // Ensure focus never drops onto document.body when switching non-live sections
  useEffect(() => {
    if (section === 'live') return;
    const raf = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        focusFirstInteractiveElement(mainRef.current || undefined);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [section]);

  // Lock background scroll and immediately focus the Smart TV Cinema Theater when a movie opens
  useEffect(() => {
    if (!activeMovieId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = window.requestAnimationFrame(() => {
      focusFirstInteractiveElement();
    });
    const timer = window.setTimeout(() => {
      focusFirstInteractiveElement();
    }, 150);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [activeMovieId]);

  const selectChannel = useCallback(
    (channel: Channel, options?: { jumpToLive?: boolean; showZapBanner?: boolean; closeDrawer?: boolean }) => {
      setCurrentChannelId((prev) => {
        if (prev && prev !== channel.id) {
          setPreviousChannelId(prev);
        }
        return channel.id;
      });
      try {
        localStorage.setItem(LAST_CHANNEL_STORAGE_KEY, channel.id);
      } catch {
        // Ignore storage errors
      }
      onChannelWatched(channel);
      if (options?.showZapBanner !== false) {
        triggerZapBanner(channel);
      }
      if (options?.closeDrawer) {
        setChannelDrawerOpen(false);
        setHudVisible(false);
      }
      if (options?.jumpToLive) {
        setSection('live');
        setChannelDrawerOpen(false);
        setHudVisible(false);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [onChannelWatched, triggerZapBanner]
  );

  const recallPreviousChannel = useCallback(() => {
    if (!previousChannelId) return;
    const prevChannel = playableChannels.find((c) => c.id === previousChannelId);
    if (prevChannel && prevChannel.id !== currentChannelId) {
      selectChannel(prevChannel, { showZapBanner: true, closeDrawer: true });
    }
  }, [previousChannelId, playableChannels, currentChannelId, selectChannel]);

  const stepChannel = useCallback(
    (delta: 1 | -1) => {
      if (playableChannels.length === 0) return;
      const idx = playableChannels.findIndex((c) => c.id === activeChannel?.id);
      const nextIdx = (idx + delta + playableChannels.length) % playableChannels.length;
      const nextChannel = playableChannels[nextIdx];
      selectChannel(nextChannel, { showZapBanner: true });
    },
    [playableChannels, activeChannel?.id, selectChannel]
  );

  // Adjacent channels for zero-byte DNS/TCP/TLS preconnect warming during live zapping
  const adjacentChannels = useMemo(() => {
    if (playableChannels.length <= 1) return [];
    const idx = playableChannels.findIndex((c) => c.id === activeChannel?.id);
    if (idx < 0) return playableChannels.slice(0, 3);
    const result: Channel[] = [];
    const seen = new Set<string>(activeChannel?.id ? [activeChannel.id] : []);
    for (const offset of [-1, 1, 2]) {
      const candidate = playableChannels[(idx + offset + playableChannels.length) % playableChannels.length];
      if (candidate && !seen.has(candidate.id)) {
        seen.add(candidate.id);
        result.push(candidate);
      }
    }
    return result;
  }, [playableChannels, activeChannel?.id]);

  // Smart TV Remote Control Engine (Capture phase so Live TV CH+/CH-, Up/Down zapping, Left/OK drawer & 4s HUD work seamlessly)
  useEffect(() => {
    const onCaptureKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTextField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      const key = e.key;
      const code = e.keyCode || e.which || 0;

      // 1. Direct physical CH+ / CH- buttons (works anywhere in Live TV, even when HUD or drawer is hidden/visible)
      const isChannelUp =
        key === 'ChannelUp' ||
        key === 'PageUp' ||
        key === 'MediaTrackNext' ||
        key === ']' ||
        code === 166 ||
        code === 427 ||
        code === 33;
      const isChannelDown =
        key === 'ChannelDown' ||
        key === 'PageDown' ||
        key === 'MediaTrackPrevious' ||
        key === '[' ||
        code === 167 ||
        code === 428 ||
        code === 34;

      if (!isTextField && isChannelUp) {
        e.preventDefault();
        e.stopPropagation();
        if (section !== 'live') setSection('live');
        stepChannel(1);
        return;
      }

      if (!isTextField && isChannelDown) {
        e.preventDefault();
        e.stopPropagation();
        if (section !== 'live') setSection('live');
        stepChannel(-1);
        return;
      }

      // 2. Direct 0-9 Numeric Channel Dial in Live TV (when not typing in search)
      if (!isTextField && section === 'live' && key >= '0' && key <= '9') {
        const nextDigits = (dialBuffer + key).slice(0, 4);
        setDialBuffer(nextDigits);
        if (dialTimerRef.current) window.clearTimeout(dialTimerRef.current);
        dialTimerRef.current = window.setTimeout(() => {
          const targetNum = Number(nextDigits);
          const match = playableChannels.find((c) => c.number === targetNum);
          if (match) {
            selectChannel(match, { showZapBanner: true });
          }
          setDialBuffer('');
        }, 1100);
        return;
      }

      // 3. EPG shortcut (G)
      if (!isTextField && (key === 'g' || key === 'G') && section !== 'admin') {
        e.preventDefault();
        e.stopPropagation();
        setChannelDrawerOpen(false);
        setSection((prev) => (prev === 'epg' ? 'live' : 'epg'));
        return;
      }

      // 4. Unified Smart TV Back / Escape handling across ALL sections (requires double-press to exit)
      const isBackOrEscape =
        key === 'Escape' ||
        key === 'Back' ||
        key === 'BrowserBack' ||
        key === 'GoBack' ||
        key === 'XF86Back' ||
        code === 27 ||
        code === 4 ||
        code === 10009 ||
        code === 461;

      if (isBackOrEscape) {
        // If typing in an input field, blur the input first on Back/Escape
        if (isTextField && target) {
          e.preventDefault();
          e.stopPropagation();
          target.blur();
          return;
        }
        const outcome = handleBackActionRef.current();
        if (outcome === 'handled') {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // Second press within 2.5s -> let browser/TV exit cleanly
        return;
      }

      if (section !== 'live') return;

      const isUp = key === 'ArrowUp' || key === 'Up' || key === 'DPadUp' || code === 38 || code === 19;
      const isDown = key === 'ArrowDown' || key === 'Down' || key === 'DPadDown' || code === 40 || code === 20;
      const isLeft = key === 'ArrowLeft' || key === 'Left' || key === 'DPadLeft' || code === 37 || code === 21;
      const isRight = key === 'ArrowRight' || key === 'Right' || key === 'DPadRight' || code === 39 || code === 22;
      const isOkOrEnter =
        key === 'Enter' ||
        key === 'NumpadEnter' ||
        key === 'Select' ||
        key === 'DPadCenter' ||
        code === 13 ||
        code === 23 ||
        code === 66;
      const isMenu = key === 'ContextMenu' || key === 'Menu' || code === 82;

      // 5. Translucent Channel Drawer open state
      if (channelDrawerOpen) {
        // Pressing Right while focused on a vertical channel row closes the drawer cleanly
        if (isRight && target?.hasAttribute('data-drawer-channel-id')) {
          e.preventDefault();
          e.stopPropagation();
          setChannelDrawerOpen(false);
          return;
        }
        return;
      }

      // 6. Pure Fullscreen Live Watching Mode (HUD hidden & drawer closed):
      //    Up/Down = Direct CH+/CH- zapping
      //    Left / OK = Open Translucent Quick-Zap Channel Drawer
      //    Right / Menu = Reveal Top Bar & Player Controls for 4 seconds
      if (!hudVisible) {
        if (isUp) {
          e.preventDefault();
          e.stopPropagation();
          stepChannel(1);
          return;
        }
        if (isDown) {
          e.preventDefault();
          e.stopPropagation();
          stepChannel(-1);
          return;
        }
        if (isLeft || isOkOrEnter) {
          e.preventDefault();
          e.stopPropagation();
          setChannelDrawerOpen(true);
          return;
        }
        if (isRight || isMenu) {
          e.preventDefault();
          e.stopPropagation();
          showHudTemporarily(true);
          return;
        }
        return;
      }

      // 7. HUD Visible Mode: keep resetting 4s auto-hide timer on any navigation key
      if (isMenu) {
        e.preventDefault();
        e.stopPropagation();
        setHudVisible(false);
        return;
      }
      if (isUp || isDown || isLeft || isRight || isOkOrEnter) {
        scheduleHudAutoHide();
      }
    };

    window.addEventListener('keydown', onCaptureKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onCaptureKeyDown, { capture: true });
  }, [
    section,
    hudVisible,
    channelDrawerOpen,
    dialBuffer,
    playableChannels,
    stepChannel,
    selectChannel,
    showHudTemporarily,
    scheduleHudAutoHide,
  ]);

  // Unified Back Action Handler:
  // Closes open drawer / movie / live HUD / secondary section first;
  // Once on root Inicio screen, requires pressing Back TWICE within 2.5s to exit.
  const handleBackAction = useCallback((): 'handled' | 'exit' => {
    if (channelDrawerOpen) {
      setChannelDrawerOpen(false);
      setHudVisible(false);
      return 'handled';
    }
    if (activeMovieId) {
      setActiveMovieId(null);
      return 'handled';
    }
    if (selectedFootballId) {
      setSelectedFootballId(null);
      return 'handled';
    }
    if (section === 'live' && hudVisible) {
      setHudVisible(false);
      return 'handled';
    }
    if (section !== 'home') {
      setSection('home');
      window.scrollTo({ top: 0, behavior: 'auto' });
      return 'handled';
    }

    const now = Date.now();
    if (lastBackPressRef.current > 0 && now - lastBackPressRef.current < DOUBLE_BACK_EXIT_WINDOW_MS) {
      if (exitPromptTimerRef.current) {
        window.clearTimeout(exitPromptTimerRef.current);
        exitPromptTimerRef.current = null;
      }
      lastBackPressRef.current = 0;
      setExitPromptVisible(false);
      return 'exit';
    }

    lastBackPressRef.current = now;
    setExitPromptVisible(true);
    if (exitPromptTimerRef.current) {
      window.clearTimeout(exitPromptTimerRef.current);
    }
    exitPromptTimerRef.current = window.setTimeout(() => {
      setExitPromptVisible(false);
      lastBackPressRef.current = 0;
      exitPromptTimerRef.current = null;
    }, DOUBLE_BACK_EXIT_WINDOW_MS);

    return 'handled';
  }, [channelDrawerOpen, activeMovieId, selectedFootballId, section, hudVisible]);

  const handleBackActionRef = useRef(handleBackAction);
  useEffect(() => {
    handleBackActionRef.current = handleBackAction;
  }, [handleBackAction]);

  // Browser / PWA hardware Back button guard (popstate) + Android TV WebView JS bridge
  useEffect(() => {
    window.__majaguasHandleBack = () => handleBackActionRef.current();

    const pushGuardState = () => {
      try {
        window.history.pushState({ majaguasBackGuard: true }, '', window.location.href);
      } catch {
        // Ignore restricted history API contexts
      }
    };

    pushGuardState();

    const onPopState = () => {
      const outcome = handleBackActionRef.current();
      if (outcome === 'handled') {
        pushGuardState();
      } else {
        // Confirmed 2nd Back press within 2.5s -> exit cleanly
        window.history.back();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (exitPromptTimerRef.current) {
        window.clearTimeout(exitPromptTimerRef.current);
      }
      delete window.__majaguasHandleBack;
    };
  }, []);

  const filteredChannels = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return playableChannels.filter((c) => {
      const catOk = selectedCategory === 'Todos' || c.category === selectedCategory;
      const qOk =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.currentProgram.toLowerCase().includes(q) ||
        String(c.number).includes(q);
      return catOk && qOk;
    });
  }, [playableChannels, selectedCategory, searchTerm]);

  const epgCategoryCounts = useMemo(() => {
    const counts: Partial<Record<'Todos' | ChannelCategory, number>> = {
      Todos: playableChannels.length,
    };
    for (const ch of playableChannels) {
      counts[ch.category] = (counts[ch.category] || 0) + 1;
    }
    return counts;
  }, [playableChannels]);

  const epgAvailableCategories = useMemo(
    () => CHANNEL_CATEGORIES.filter((cat) => (epgCategoryCounts[cat] || 0) > 0),
    [epgCategoryCounts]
  );

  const epgFilteredChannels = useMemo(() => {
    const q = epgSearch.trim().toLowerCase();
    return playableChannels.filter((c) => {
      const catOk = epgCategory === 'Todos' || c.category === epgCategory;
      const qOk =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.currentProgram.toLowerCase().includes(q) ||
        c.nextProgram.toLowerCase().includes(q) ||
        String(c.number).includes(q);
      return catOk && qOk;
    });
  }, [playableChannels, epgCategory, epgSearch]);

  const favoriteChannels = useMemo(
    () => playableChannels.filter((c) => favoriteIds.includes(c.id)),
    [playableChannels, favoriteIds]
  );

  const playableFootballHighlights = useMemo(
    () => footballHighlights.filter((h) => h.isActive || session.isAdmin),
    [footballHighlights, session.isAdmin]
  );

  const navItems: { id: NavSection; label: string }[] = session.isAdmin
    ? [
        { id: 'home', label: 'Inicio' },
        { id: 'live', label: 'En Vivo' },
        { id: 'company', label: 'Canal 16' },
        { id: 'industry', label: 'TV Industria' },
        { id: 'events', label: 'Eventos' },
        { id: 'football', label: 'Fútbol' },
        { id: 'movies', label: 'Películas' },
        { id: 'radio', label: 'Radio FM' },
        { id: 'epg', label: 'Guía EPG' },
        { id: 'admin', label: 'Panel ISP' },
      ]
    : [
        { id: 'home', label: 'Inicio' },
        { id: 'live', label: 'En Vivo' },
        { id: 'company', label: 'Canal 16' },
        { id: 'industry', label: 'TV Industria' },
        { id: 'events', label: 'Eventos' },
        { id: 'football', label: 'Fútbol' },
        { id: 'movies', label: 'Películas' },
        { id: 'radio', label: 'Radio FM' },
        { id: 'epg', label: 'Guía EPG' },
        { id: 'favorites', label: 'Favoritos' },
        { id: 'account', label: 'Mi Cuenta' },
      ];

  const currentClock = useMemo(
    () =>
      new Intl.DateTimeFormat('es-VE', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(clockTick)),
    [clockTick]
  );

  // Realistic 60-minute broadcast slot window & progress for the Cable-Box Zapping OSD
  const programSlotProgress = useMemo(() => {
    const now = new Date(clockTick);
    const mins = now.getMinutes();
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const fmt = new Intl.DateTimeFormat('es-VE', { hour: '2-digit', minute: '2-digit' });
    return {
      percent: Math.max(4, Math.min(98, Math.round((mins / 60) * 100))),
      startLabel: fmt.format(start),
      endLabel: fmt.format(end),
    };
  }, [clockTick]);

  const daysUntilExpiry = useMemo(
    () => (session.isAdmin ? null : getDaysUntilExpiry(session.expiresAt)),
    [session.isAdmin, session.expiresAt]
  );
  const showRenewalReminder =
    !session.isAdmin &&
    !renewalDismissed &&
    daysUntilExpiry !== null &&
    daysUntilExpiry >= 0 &&
    daysUntilExpiry <= 5;

  const previousChannelObj = useMemo(
    () => (previousChannelId ? playableChannels.find((c) => c.id === previousChannelId) || null : null),
    [previousChannelId, playableChannels]
  );

  const isLiveFullscreen = section === 'live';
  const showTopHeader = !isLiveFullscreen || (hudVisible && !channelDrawerOpen);

  return (
    <div
      className={`relative text-[#F4F7F5] flex flex-col ${
        isLiveFullscreen
          ? 'w-full h-screen h-[100dvh] overflow-hidden bg-black'
          : 'min-h-screen bg-[#07110E]'
      }`}
    >
      {/* Persistent Atmospheric Venezuelan Llanos Sunset Backdrop (only on non-live catalog/panel views) */}
      {!isLiveFullscreen && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <img
            src={ARTWORK_ASSETS.llanosBackdrop}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[#07110E]/82 via-[#0A1812]/72 to-[#14140B]/78" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07110E]/92 via-transparent to-[#07110E]/65" />
        </div>
      )}

      {/* Top Navigation Bar: floats over video & auto-hides after 4s in Live TV, sticky on secondary views */}
      <header
        ref={headerRef}
        aria-hidden={!showTopHeader}
        onMouseMove={isLiveFullscreen ? () => showHudTemporarily(false) : undefined}
        onFocusCapture={isLiveFullscreen ? () => scheduleHudAutoHide() : undefined}
        className={
          isLiveFullscreen
            ? `fixed top-0 inset-x-0 z-40 bg-gradient-to-b from-black/92 via-[#07110E]/75 to-transparent backdrop-blur-md transition-all duration-300 ${
                showTopHeader
                  ? 'opacity-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 -translate-y-4 pointer-events-none'
              }`
            : 'sticky top-0 z-40 bg-[#08130F]/88 backdrop-blur-xl border-b border-amber-200/15'
        }
      >
        {!isLiveFullscreen && (
          <>
            <div className="h-0.5 w-full bg-gradient-to-r from-[#6BBF1A] via-[#F59E0B] to-[#6BBF1A] opacity-85" />
            <ChristmasHeaderGarland />
          </>
        )}
        <div className="max-w-[1440px] mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-3 lg:gap-5">
          {/* Zone 1: Single-line Seamless Transparent Brand Logo */}
          <button
            type="button"
            onClick={() => {
              setSection('home');
              setChannelDrawerOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="tv-focus inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer rounded-lg py-1.5"
          >
            <MajaguasLogo
              imgClassName="h-9 md:h-10 w-auto object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
              fallbackClassName="font-display text-lg font-bold tracking-tight text-white"
            />
          </button>

          {/* Zone 2: Clean Single-Line Centered Smart TV Navigation Strip */}
          <nav
            aria-label="Navegación principal Smart TV"
            className="flex-1 min-w-0 flex items-center justify-start lg:justify-center gap-1 xl:gap-2.5 overflow-x-auto tv-scroll py-2 px-1.5 -my-2"
          >
            {navItems.map((item) => {
              const active = section === item.id;
              const { Icon, colorClass } = NAV_SECTION_META[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setChannelDrawerOpen(false);
                  }}
                  className={`tv-focus relative py-2 px-2 xl:px-2.5 text-xs xl:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded-lg inline-flex items-center gap-1.5 ${
                    active
                      ? 'text-white font-semibold'
                      : 'text-slate-300/90 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0 transition-colors ${
                      active ? colorClass : `${colorClass} opacity-80`
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.id === 'events' && hasLiveCommunityEvent && (
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
                  )}
                  {active && (
                    <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-[#85E62E] to-amber-300" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick Actions */}
          <div className="shrink-0 flex items-center gap-2.5">
            {isLiveFullscreen && (
              <span className="hidden lg:inline font-mono tabular-nums text-xs text-amber-200/90 pr-1">
                {currentClock}
              </span>
            )}
            {isLiveFullscreen && previousChannelObj && (
              <button
                type="button"
                onClick={recallPreviousChannel}
                title={`Volver a CH ${previousChannelObj.number} ${previousChannelObj.name}`}
                className="tv-focus h-9 px-3 rounded-lg bg-white/10 hover:bg-white/16 border border-white/15 text-xs font-medium text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden xl:inline">CH {previousChannelObj.number}</span>
              </button>
            )}
            {isLiveFullscreen && (
              <button
                type="button"
                onClick={() => setChannelDrawerOpen(true)}
                className="tv-focus h-9 px-3 rounded-lg bg-[#6BBF1A]/20 hover:bg-[#6BBF1A]/32 border border-[#85E62E]/40 text-xs font-semibold text-[#B7F86E] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ListVideo className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Canales</span>
              </button>
            )}
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onLogout}
              className="tv-focus h-9 px-3.5 rounded-lg bg-white/10 hover:bg-amber-400/18 border border-white/15 text-xs font-medium text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Numeric Smart TV Remote Channel Dial OSD */}
      {dialBuffer && (
        <div className="fixed top-20 right-8 z-50 rounded-xl bg-black/85 backdrop-blur-xl border border-[#85E62E] px-6 py-3 shadow-2xl pointer-events-none">
          <p className="text-[11px] text-amber-200/85">Sintonizando canal</p>
          <p className="font-mono tabular-nums text-3xl font-bold text-[#85E62E] tracking-wider">
            CH {dialBuffer}
          </p>
        </div>
      )}

      {/* Modern Cable-Box Bottom Zapping OSD Banner (auto-hides smoothly in 3.2s) */}
      {isLiveFullscreen && zapBannerChannel && !channelDrawerOpen && (
        <div
          key={zapBannerChannel.id}
          aria-live="polite"
          className="hidden lg:block fixed bottom-6 inset-x-4 sm:inset-x-8 z-50 max-w-4xl mx-auto pointer-events-none osd-enter-anim"
        >
          <div className="rounded-2xl bg-[#06110D]/90 backdrop-blur-2xl border border-amber-200/22 shadow-[0_22px_65px_rgba(0,0,0,0.88)] overflow-hidden">
            {/* Subtle top emerald-to-gold broadcast accent line */}
            <div className="h-0.5 w-full bg-gradient-to-r from-[#6BBF1A] via-[#85E62E] to-amber-300" />

            <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
              {/* Left: Channel Network Emblem + Large CH Number */}
              <div className="flex items-center gap-3.5 shrink-0">
                <div className="w-24 sm:w-28 h-14 sm:h-16 rounded-xl overflow-hidden bg-[#0E1C17] border border-amber-200/22 shadow-md shrink-0">
                  <ChannelCoverArtwork channel={zapBannerChannel} variant="banner" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-semibold text-amber-200/80 tracking-wide">
                    CANAL
                  </span>
                  <span className="font-mono tabular-nums text-3xl sm:text-4xl font-extrabold text-[#85E62E] leading-none tracking-tight">
                    {String(zapBannerChannel.number).padStart(3, '0')}
                  </span>
                </div>
              </div>

              {/* Center: Channel Name, Quality Profile, Current Program, Live Progress & Up Next */}
              <div className="min-w-0 flex-1 space-y-1.5 sm:border-l sm:border-white/10 sm:pl-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate leading-tight">
                    {zapBannerChannel.name}
                  </h2>
                  <div className="flex items-center gap-2 shrink-0">
                    {favoriteIds.includes(zapBannerChannel.id) && (
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    )}
                    <span className="font-mono tabular-nums text-sm sm:text-base font-semibold text-amber-200">
                      {currentClock}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
                  <span className="text-amber-200/95 font-medium">{zapBannerChannel.category}</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="font-mono text-white font-semibold">{zapBannerChannel.quality}</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-[#85E62E] font-medium">
                    {QUALITY_PROFILES[qualityMode].shortLabel}
                  </span>
                  {zapBannerChannel.programSchedule && (
                    <>
                      <span aria-hidden="true" className="text-slate-500">·</span>
                      <span className="text-slate-400">{zapBannerChannel.programSchedule}</span>
                    </>
                  )}
                </div>

                <p className="text-sm font-semibold text-white truncate">
                  {zapBannerChannel.currentProgram || 'Transmisión en Vivo'}
                </p>

                {/* Broadcast Program Progress Bar */}
                <div className="flex items-center gap-2.5 pt-0.5">
                  <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                    {programSlotProgress.startLabel}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#6BBF1A] via-[#85E62E] to-amber-300"
                      style={{ width: `${programSlotProgress.percent}%` }}
                    />
                  </div>
                  <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                    {programSlotProgress.endLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-slate-400 pt-0.5">
                  <p className="truncate">
                    {zapBannerChannel.nextProgram
                      ? `A continuación: ${zapBannerChannel.nextProgram}`
                      : 'Señal por Fibra · Majaguas.net16 C.A'}
                  </p>
                  <span className="hidden md:inline font-mono text-[11px] text-slate-400/90 shrink-0">
                    ↑↓ Cambiar · OK Lista
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 1: TRUE 100% EDGE-TO-EDGE CENTERED FULLSCREEN LIVE TV */}
      {isLiveFullscreen && (
        <div className="relative w-full h-screen h-[100dvh] overflow-hidden bg-black flex items-center justify-center">
          <VideoPlayer
            channel={activeChannel}
            adjacentChannels={adjacentChannels}
            viewerPlan={session.plan}
            isFavorite={activeChannel ? favoriteIds.includes(activeChannel.id) : false}
            onToggleFavorite={onToggleFavorite}
            onPrevChannel={() => stepChannel(-1)}
            onNextChannel={() => stepChannel(1)}
            onOpenGuide={() => {
              setChannelDrawerOpen(false);
              setSection('epg');
            }}
            onOpenChannelList={() => setChannelDrawerOpen(true)}
            controlsVisible={hudVisible && !channelDrawerOpen}
            onUserActivity={() => {
              if (!channelDrawerOpen) {
                showHudTemporarily(false);
              }
            }}
            edgeToEdge
          />

          {/* Translucent Left Quick-Zap Channel Sidebar Drawer (opens on Left or OK) */}
          {channelDrawerOpen && (
            <div className="fixed inset-0 z-50 flex">
              <div
                ref={drawerRef}
                role="dialog"
                aria-modal="true"
                aria-label="Lista rápida de canales"
                className="relative z-10 w-[420px] sm:w-[490px] max-w-[94vw] h-full bg-[#07110E]/86 backdrop-blur-2xl border-r border-amber-200/18 shadow-[24px_0_70px_rgba(0,0,0,0.88)] flex flex-col"
              >
                {/* Drawer Header with Transparent Majaguas Branding */}
                <div className="px-5 py-4 border-b border-amber-200/14 flex items-center justify-between gap-3 bg-gradient-to-r from-[#0C1D14]/90 via-[#09150F]/80 to-black/45">
                  <div className="flex items-center gap-3 min-w-0">
                    <MajaguasLogo
                      imgClassName="h-9 w-auto object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                      fallbackClassName="font-display text-sm font-bold text-white"
                    />
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-bold text-white leading-tight truncate">
                        Canales en Vivo
                      </h2>
                      <p className="text-xs text-amber-200/80 font-mono tabular-nums mt-0.5 truncate">
                        {filteredChannels.length} de {playableChannels.length} canales · {currentClock}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChannelDrawerOpen(false)}
                    aria-label="Cerrar lista de canales"
                    className="tv-focus w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Category Filter Tabs + Quick Search */}
                <div className="px-4 py-3 border-b border-white/10 space-y-2.5 bg-black/20">
                  <div className="flex items-center gap-1.5 overflow-x-auto tv-scroll pb-1">
                    {(['Todos', ...CHANNEL_CATEGORIES] as const).map((cat) => {
                      const active = selectedCategory === cat;
                      const { Icon, colorClass } = CHANNEL_CATEGORY_META[cat];
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          className={`tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                            active
                              ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold shadow-sm'
                              : 'bg-white/[0.06] border-white/10 text-slate-200 hover:bg-white/[0.12] hover:border-white/20 hover:text-white'
                          }`}
                        >
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? 'text-[#061104]' : colorClass
                            }`}
                          />
                          <span>{cat}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Filtrar canal o número..."
                      className="tv-focus w-full h-9 pl-9 pr-3 rounded-lg bg-black/50 border border-white/12 text-xs text-white placeholder:text-slate-400"
                    />
                  </div>
                </div>

                {/* Scrollable Channel Rows with Logo, CH Number & Current Program */}
                <div className="flex-1 overflow-y-auto tv-scroll p-2.5 space-y-1.5">
                  {filteredChannels.length === 0 ? (
                    <div className="py-12 px-4 text-center space-y-2">
                      <Tv className="w-7 h-7 text-amber-300/70 mx-auto" />
                      <p className="text-sm font-medium text-white">Sin canales en este filtro</p>
                      <p className="text-xs text-slate-400">
                        Cambia de categoría o borra el texto de búsqueda.
                      </p>
                    </div>
                  ) : (
                    filteredChannels.map((ch) => {
                      const isSelected = ch.id === activeChannel?.id;
                      const isFav = favoriteIds.includes(ch.id);
                      const locked = PLAN_RANK[session.plan] < PLAN_RANK[ch.minPlan];

                      return (
                        <button
                          key={ch.id}
                          type="button"
                          data-drawer-channel-id={ch.id}
                          onClick={() =>
                            selectChannel(ch, { showZapBanner: true, closeDrawer: true })
                          }
                          className={`tv-focus tv-rail-item group w-full p-2 rounded-xl text-left flex items-center gap-3.5 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-500/22 border border-emerald-400/55 text-white shadow-lg shadow-black/30'
                              : 'bg-white/[0.045] hover:bg-white/[0.11] border border-amber-200/10 hover:border-amber-200/25 text-slate-100'
                          }`}
                        >
                          {/* Varied Las Majaguas & Llanero Scenic Cover + Transparent Majaguas Logo */}
                          <div
                            className={`relative w-28 h-16 rounded-lg overflow-hidden shrink-0 border shadow-md ${
                              isSelected ? 'border-emerald-400/70' : 'border-amber-200/20'
                            }`}
                          >
                            <ChannelCoverArtwork channel={ch} variant="thumb" />
                          </div>

                          {/* Channel Number, Name & Current Program */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
                                  isSelected ? 'text-emerald-400' : 'text-amber-300'
                                }`}
                              >
                                CH {String(ch.number).padStart(3, '0')}
                              </span>
                              <span className="text-sm font-semibold text-white truncate">
                                {ch.name}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300/80 truncate mt-0.5">
                              {ch.currentProgram}
                            </p>
                          </div>

                          {/* Status / Quality */}
                          <div className="shrink-0 flex flex-col items-end gap-1">
                            {isSelected ? (
                              <span className="text-[11px] font-semibold text-emerald-400">
                                Al aire
                              </span>
                            ) : locked ? (
                              <Lock className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <span className="font-mono text-[11px] text-slate-400">
                                {ch.quality}
                              </span>
                            )}
                            {isFav && <Star className="w-3 h-3 fill-amber-400 text-amber-400" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Drawer Footer Remote Hint */}
                <div className="px-5 py-2.5 border-t border-white/10 bg-black/40 text-[11px] text-slate-300/80 flex items-center justify-between">
                  <span>
                    <strong className="font-mono text-emerald-300">↑ ↓</strong> Recorrer ·{' '}
                    <strong className="font-mono text-emerald-300">OK</strong> Sintonizar
                  </span>
                  <span>
                    <strong className="font-mono text-amber-200">→ / Atrás</strong> Cerrar
                  </span>
                </div>
              </div>

              {/* Clicking dimmed backdrop closes drawer */}
              <div
                onClick={() => setChannelDrawerOpen(false)}
                className="flex-1 bg-black/45 backdrop-blur-[2px] cursor-pointer"
              />
            </div>
          )}
        </div>
      )}

      {/* Main Content Viewport for Secondary Sections (Movies, EPG, Favorites, Account, Admin) */}
      {!isLiveFullscreen && (
        <main
          ref={mainRef}
          className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-5 md:px-10 py-6 md:py-8"
        >
          {/* VIEW 0: NETFLIX-STYLE INICIO HOME HUB */}
          {section === 'home' && (
            <HomeHubSection
              viewerName={session.displayName}
              viewerPlan={session.plan}
              activeChannel={activeChannel}
              channels={playableChannels}
              favoriteIds={favoriteIds}
              watchHistory={watchHistory}
              companyVideos={playableCompanyVideos}
              industryVideos={playableIndustryVideos}
              events={playableEvents}
              footballHighlights={playableFootballHighlights}
              movies={playableMovies}
              radios={playableRadios}
              onSelectChannel={(ch) => selectChannel(ch, { jumpToLive: true })}
              onOpenLiveTv={() => {
                setSection('live');
                setChannelDrawerOpen(false);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              onOpenGuide={() => {
                setSection('epg');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenCompanyVideo={(videoId) => {
                setSelectedCompanyVideoId(videoId || null);
                setSection('company');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenIndustryVideo={(videoId) => {
                setSelectedIndustryVideoId(videoId || null);
                setSection('industry');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenEvent={(eventId) => {
                setSelectedEventId(eventId || null);
                setSection('events');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenFootball={(highlightId) => {
                setSelectedFootballId(highlightId || null);
                setSection('football');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenMovie={(movieId) => {
                setActiveMovieId(movieId || null);
                setSection('movies');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenRadio={(stationId) => {
                setSelectedRadioId(stationId || null);
                setSection('radio');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {/* VIEW 1B: VOD MOVIES CATALOG & PLAYER */}
          {section === 'movies' && (
            <div className="space-y-7 pb-6">
              {/* Cinema Header + Search */}
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-amber-300">Cine a la carta · Streaming VOD</p>
                  <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1 text-balance">
                    Películas en Streaming
                  </h1>
                  <p className="text-xs text-slate-300/80 mt-1 font-mono tabular-nums">
                    {filteredMovies.length} de {playableMovies.length} títulos disponibles · Plan {session.plan}
                  </p>
                </div>

                <div className="relative w-full lg:w-80 shrink-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={movieSearch}
                    onChange={(e) => setMovieSearch(e.target.value)}
                    placeholder="Buscar película por título o género..."
                    className="tv-focus w-full h-10 pl-10 pr-9 rounded-xl bg-[#0D1B16]/90 border border-amber-200/18 text-sm text-white placeholder:text-slate-400"
                  />
                  {movieSearch && (
                    <button
                      type="button"
                      onClick={() => setMovieSearch('')}
                      aria-label="Limpiar búsqueda de películas"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Active Movie Player — Full-Viewport Smart TV Cinema Theater (portaled above header z-40) */}
              {activeMovie &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Reproductor de ${activeMovie.title}`}
                    className="fixed inset-0 z-[100] bg-black flex flex-col w-screen h-screen h-[100dvh] overflow-hidden"
                  >
                    <VodPlayer
                      movie={activeMovie}
                      viewerPlan={session.plan}
                      theaterMode
                      onClose={() => setActiveMovieId(null)}
                    />
                  </div>,
                  document.body
                )}

              {/* Featured Cinema Spotlight (when browsing catalog without active player) */}
              {!activeMovie && !movieSearch.trim() && filteredMovies.length > 0 && (() => {
                const featured = filteredMovies[0];
                const featuredLocked = PLAN_RANK[session.plan] < PLAN_RANK[featured.minPlan];
                const hasUniqueSynopsis =
                  Boolean(featured.synopsis?.trim()) &&
                  featured.synopsis.trim().toLowerCase() !== featured.title.trim().toLowerCase();

                return (
                  <section className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#08120E] shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
                    <div className="grid grid-cols-1 md:grid-cols-[1fr_190px] lg:grid-cols-[1fr_210px] items-stretch">
                      <div className="relative p-5 sm:p-6 flex flex-col justify-center space-y-3 z-10">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                          <span className="text-[#85E62E] font-semibold">Destacada en cartelera</span>
                          <span aria-hidden="true" className="text-slate-500">·</span>
                          <span className="text-amber-300 font-medium">{featured.genre}</span>
                          <span aria-hidden="true" className="text-slate-500">·</span>
                          <span className="font-mono tabular-nums">{featured.year}</span>
                          <span aria-hidden="true" className="text-slate-500">·</span>
                          <span className="font-mono tabular-nums">{featured.durationMin} min</span>
                          <span aria-hidden="true" className="text-slate-500">·</span>
                          <span className="font-mono">{featured.quality}</span>
                        </div>

                        <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight text-balance max-w-2xl">
                          {featured.title}
                        </h2>

                        <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-xl line-clamp-2">
                          {hasUniqueSynopsis
                            ? featured.synopsis
                            : `Disponible en streaming ${featured.quality} para clientes de Majaguas.net16 TV.`}
                        </p>

                        <div className="pt-0.5 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            data-tv-autofocus="true"
                            onClick={() => {
                              setActiveMovieId(featured.id);
                            }}
                            className="tv-focus inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:brightness-110 text-[#051004] text-sm font-bold shadow-[0_10px_28px_rgba(107,191,26,0.28)] transition-all cursor-pointer whitespace-nowrap"
                          >
                            {featuredLocked ? (
                              <>
                                <Lock className="w-4 h-4 shrink-0" />
                                <span>Requiere Plan {featured.minPlan}</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-4 h-4 fill-current shrink-0" />
                                <span>Reproducir ahora</span>
                              </>
                            )}
                          </button>
                          <span className="text-xs text-slate-400">
                            {featured.language || 'Español'}
                            {featured.subtitleUrl ? ' · Subtítulos ES' : ''}
                          </span>
                        </div>
                      </div>

                      {/* Theatrical Poster Showcase Frame */}
                      <div className="hidden md:flex items-center justify-center p-4 bg-gradient-to-l from-white/[0.03] to-transparent">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMovieId(featured.id);
                          }}
                          className="tv-focus group relative w-32 lg:w-36 aspect-[2/3] rounded-xl overflow-hidden border border-white/15 shadow-[0_18px_40px_rgba(0,0,0,0.65)] cursor-pointer"
                        >
                          <MoviePosterArtwork movie={featured} variant="poster" />
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })()}

              {/* Genre Filter Bar */}
              <div className="flex items-center gap-1.5 overflow-x-auto tv-scroll pb-1">
                {(['Todas', ...MOVIE_GENRES] as const).map((genre) => {
                  const active = selectedGenre === genre;
                  const { Icon, colorClass } = MOVIE_GENRE_META[genre];
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => setSelectedGenre(genre)}
                      className={`tv-focus inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                        active
                          ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold shadow-sm'
                          : 'bg-[#0D1B16]/82 backdrop-blur-sm text-slate-200 border-amber-200/14 hover:text-white hover:border-amber-300/35'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-[#061104]' : colorClass
                        }`}
                      />
                      <span>{genre}</span>
                    </button>
                  );
                })}
              </div>

              {/* Pro Theatrical 2:3 Cinema Poster Grid */}
              {filteredMovies.length === 0 ? (
                <div className="rounded-xl bg-[#0D1B16]/82 backdrop-blur-md border border-amber-200/15 p-10 text-center space-y-2">
                  <Film className="w-8 h-8 text-amber-300/70 mx-auto" />
                  <p className="font-display text-base font-semibold text-white">
                    {movieSearch.trim()
                      ? 'No encontramos películas con esa búsqueda'
                      : 'No hay películas en este género todavía'}
                  </p>
                  <p className="text-sm text-slate-300">
                    Prueba otro filtro o agrega nuevas películas desde el Panel ISP.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                  {filteredMovies.map((mov) => {
                    const locked = PLAN_RANK[session.plan] < PLAN_RANK[mov.minPlan];
                    const isCurrent = mov.id === activeMovie?.id;
                    return (
                      <button
                        key={mov.id}
                        type="button"
                        onClick={() => {
                          setActiveMovieId(mov.id);
                        }}
                        className={`tv-focus group rounded-xl overflow-hidden bg-[#0A1511]/92 border text-left transition-all duration-200 cursor-pointer flex flex-col ${
                          isCurrent
                            ? 'border-[#85E62E] ring-1 ring-[#85E62E]/50'
                            : 'border-white/10 hover:border-[#85E62E]/55 hover:-translate-y-1'
                        }`}
                      >
                        {/* 2:3 Vertical Cinema Poster */}
                        <div className="relative aspect-[2/3] w-full bg-[#070E0B] overflow-hidden">
                          <MoviePosterArtwork movie={mov} variant="poster" />

                          {/* Subtle hover/focus scrim + centered theatrical play trigger */}
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 group-focus-visible:bg-black/40 transition-colors duration-200 flex items-center justify-center">
                            {locked ? (
                              <span className="w-11 h-11 rounded-full bg-[#08120E]/85 border border-amber-300/40 text-amber-300 flex items-center justify-center opacity-90 group-hover:scale-105 transition-transform">
                                <Lock className="w-4 h-4" />
                              </span>
                            ) : (
                              <span
                                className={`w-12 h-12 rounded-full bg-[#7EE32A] text-[#051004] flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.65)] transition-all duration-200 ${
                                  isCurrent
                                    ? 'opacity-100 scale-100'
                                    : 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100'
                                }`}
                              >
                                <Play className="w-5 h-5 fill-current ml-0.5" />
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Clean Uncluttered Caption Block (Zero Duplicate Titles) */}
                        <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between bg-[#0A1511]">
                          <p className="font-display text-sm sm:text-[15px] font-semibold text-white line-clamp-1 leading-snug group-hover:text-[#9AF048] transition-colors">
                            {mov.title}
                          </p>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span className="truncate">
                              {mov.genre} · <span className="font-mono tabular-nums">{mov.year}</span> ·{' '}
                              <span className="font-mono">{mov.quality}</span>
                            </span>
                            {isCurrent && (
                              <span className="text-[#85E62E] font-semibold shrink-0">Al aire</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: ELECTRONIC PROGRAM GUIDE (EPG) — VISUAL SMART TV GRID */}
          {section === 'epg' && (
            <section className="space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-amber-300">Programación en tiempo real</p>
                  <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                    Guía de Canales EPG
                  </h1>
                  <p className="text-xs text-slate-300/85 mt-1 font-mono tabular-nums">
                    {epgFilteredChannels.length} de {playableChannels.length} canales · Hora local: {currentClock} · Plan {session.plan}
                  </p>
                </div>

                <div className="relative w-full lg:w-80 shrink-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={epgSearch}
                    onChange={(e) => setEpgSearch(e.target.value)}
                    placeholder="Buscar canal, programa o número..."
                    className="tv-focus w-full h-10 pl-10 pr-9 rounded-xl bg-[#0D1B16]/90 border border-amber-200/18 text-sm text-white placeholder:text-slate-400"
                  />
                  {epgSearch && (
                    <button
                      type="button"
                      onClick={() => setEpgSearch('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Pro Genre Filter Tabs with Icons & Channel Counts */}
              <div className="flex items-center gap-2 overflow-x-auto tv-scroll pb-1">
                {(['Todos', ...epgAvailableCategories] as const).map((cat) => {
                  const active = epgCategory === cat;
                  const { Icon, colorClass } = CHANNEL_CATEGORY_META[cat];
                  const count = epgCategoryCounts[cat] || 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setEpgCategory(cat)}
                      className={`tv-focus inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                        active
                          ? 'bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] border-[#85E62E] text-[#061104] font-semibold shadow-sm'
                          : 'bg-[#0D1B16]/88 border-amber-200/14 text-slate-200 hover:bg-[#13261F] hover:border-amber-300/35 hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${active ? 'text-[#061104]' : colorClass}`}
                      />
                      <span>{cat}</span>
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

              {/* Visual Smart TV Grid of Channels */}
              {epgFilteredChannels.length === 0 ? (
                <div className="rounded-2xl bg-[#0D1B16]/85 border border-amber-200/15 p-12 text-center space-y-2">
                  <Tv className="w-8 h-8 text-amber-300/80 mx-auto" />
                  <p className="font-display text-lg font-semibold text-white">
                    No se encontraron canales en esta categoría
                  </p>
                  <p className="text-sm text-slate-300">
                    Prueba otro género o borra el texto de búsqueda para ver toda la programación.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {epgFilteredChannels.map((ch) => {
                    const locked = PLAN_RANK[session.plan] < PLAN_RANK[ch.minPlan];
                    const isCurrent = ch.id === activeChannel?.id;
                    const catMeta = CHANNEL_CATEGORY_META[ch.category] || CHANNEL_CATEGORY_META.Todos;
                    const CatIcon = catMeta.Icon;

                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => selectChannel(ch, { jumpToLive: true })}
                        className={`tv-focus group rounded-xl overflow-hidden text-left transition-all duration-150 cursor-pointer flex flex-col border ${
                          isCurrent
                            ? 'bg-[#102619] border-[#85E62E] ring-1 ring-[#85E62E]/50 shadow-[0_14px_34px_rgba(107,191,26,0.18)]'
                            : 'bg-[#0D1B16]/90 border-amber-200/14 hover:border-amber-300/45 hover:-translate-y-0.5 hover:bg-[#11241D]'
                        }`}
                      >
                        {/* 16:9 Channel Visual Header */}
                        <div className="relative aspect-[16/9] w-full bg-[#07110E] overflow-hidden">
                          <ChannelCoverArtwork
                            channel={ch}
                            variant="card"
                            showLocationLabel={false}
                            className="transition-transform duration-200 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/95 via-[#06100C]/30 to-transparent" />

                          <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono tabular-nums text-xs font-bold text-[#85E62E]">
                                CH {String(ch.number).padStart(3, '0')}
                              </span>
                              <h3 className="font-display text-base font-bold text-white truncate leading-snug">
                                {ch.name}
                              </h3>
                            </div>
                            {locked ? (
                              <span className="w-8 h-8 rounded-lg bg-black/65 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                                <Lock className="w-4 h-4" />
                              </span>
                            ) : (
                              <span className="w-8 h-8 rounded-lg bg-[#6BBF1A] group-hover:bg-[#84DF2C] text-[#061104] flex items-center justify-center shrink-0 shadow-md transition-colors">
                                <Play className="w-4 h-4 fill-current" />
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Program Schedule Details */}
                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs text-amber-200/90">
                              <CatIcon className={`w-3.5 h-3.5 shrink-0 ${catMeta.colorClass}`} />
                              <span className="truncate">{ch.category}</span>
                              <span aria-hidden="true" className="text-slate-500">·</span>
                              <span className="font-mono tabular-nums text-slate-300 shrink-0">{ch.quality}</span>
                              {ch.programSchedule && (
                                <>
                                  <span aria-hidden="true" className="text-slate-500">·</span>
                                  <span className="font-mono tabular-nums text-slate-400 truncate">
                                    {ch.programSchedule}
                                  </span>
                                </>
                              )}
                            </div>

                            <p className="text-sm font-semibold text-white line-clamp-1 leading-snug">
                              {ch.currentProgram || 'Transmisión en Vivo'}
                            </p>

                            {ch.nextProgram && (
                              <p className="text-xs text-slate-400 line-clamp-1">
                                A continuación: {ch.nextProgram}
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-white/8 flex items-center justify-between text-xs">
                            <span
                              className={`font-medium ${
                                locked
                                  ? 'text-amber-300'
                                  : isCurrent
                                    ? 'text-[#85E62E]'
                                    : 'text-slate-300 group-hover:text-white'
                              }`}
                            >
                              {locked
                                ? `Disponible en Plan ${ch.minPlan}`
                                : isCurrent
                                  ? 'Viendo ahora'
                                  : 'Sintonizar canal'}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-400">
                              #{ch.number}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* VIEW 3: FAVORITES & RECENTLY WATCHED */}
          {section === 'favorites' && (
            <div className="space-y-10">
              <section className="space-y-5">
                <div>
                  <p className="text-xs font-semibold text-amber-300">Tu selección personal</p>
                  <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                    Canales Favoritos
                  </h1>
                </div>

                {favoriteChannels.length === 0 ? (
                  <div className="rounded-xl bg-[#0D1B16]/82 backdrop-blur-md border border-amber-200/15 p-10 text-center space-y-3">
                    <Star className="w-9 h-9 text-amber-300/70 mx-auto" />
                    <h2 className="font-display text-lg font-semibold text-white">
                      Aún no has guardado favoritos
                    </h2>
                    <p className="text-sm text-slate-300 max-w-md mx-auto">
                      Marca la estrella en cualquier canal para acceder a tus señales preferidas en un clic
                      desde tu Smart TV.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSection('live')}
                      className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-semibold cursor-pointer"
                    >
                      Explorar Canales en Vivo
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                    {favoriteChannels.map((ch) => (
                      <ChannelCard
                        key={ch.id}
                        channel={ch}
                        isSelected={ch.id === activeChannel?.id}
                        isFavorite={true}
                        viewerPlan={session.plan}
                        onSelect={(channel) => selectChannel(channel, { jumpToLive: true })}
                        onToggleFavorite={onToggleFavorite}
                      />
                    ))}
                  </div>
                )}
              </section>

              {watchHistory.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center gap-2 text-white">
                    <Clock className="w-4 h-4 text-amber-300" />
                    <h2 className="font-display text-lg font-semibold">Vistos Recientemente</h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {watchHistory.slice(0, 8).map((item) => {
                      const ch = playableChannels.find((c) => c.id === item.channelId);
                      if (!ch) return null;
                      return (
                        <button
                          key={item.channelId}
                          type="button"
                          onClick={() => selectChannel(ch, { jumpToLive: true })}
                          className="tv-focus group rounded-xl bg-[#0D1B16]/82 backdrop-blur-sm border border-amber-200/14 hover:border-amber-300/40 p-3 text-left flex items-center gap-3 transition-colors cursor-pointer"
                        >
                          <div className="w-20 h-11 rounded-lg overflow-hidden border border-amber-200/20 shrink-0">
                            <ChannelCoverArtwork channel={ch} variant="thumb" showLocationLabel={false} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-mono tabular-nums text-xs text-[#85E62E]">
                              CH {String(ch.number).padStart(3, '0')}
                            </p>
                            <p className="text-sm font-medium text-white truncate mt-0.5">{ch.name}</p>
                          </div>
                          <Play className="w-4 h-4 text-amber-300/80 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* VIEW 4: SUBSCRIBER ACCOUNT */}
          {section === 'account' && (
            <section className="max-w-3xl space-y-6">
              <div>
                <p className="text-xs font-semibold text-amber-300">Suscripción Majaguas.net16 C.A</p>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-white mt-1">
                  Mi Cuenta Smart TV
                </h1>
              </div>

              <div className="rounded-2xl bg-[#0D1B16]/85 backdrop-blur-md border border-amber-200/18 divide-y divide-amber-200/10 shadow-xl shadow-black/30">
                <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="font-display text-xl font-semibold text-white">{session.displayName}</p>
                    <p className="text-sm text-slate-300 mt-0.5">
                      {session.username} · {session.email}
                    </p>
                  </div>
                  {session.isAdmin && (
                    <button
                      type="button"
                      onClick={() => setSection('admin')}
                      className="tv-focus h-10 px-4 rounded-lg bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] text-[#061104] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      Abrir Panel ISP
                    </button>
                  )}
                </div>

                <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-6">
                  <div>
                    <p className="text-xs text-slate-300/75">Contrato</p>
                    <p className="font-mono tabular-nums text-sm font-semibold text-white mt-1">
                      {session.contractCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-300/75">Plan de Televisión</p>
                    <p className="text-sm font-semibold text-[#85E62E] mt-1">{session.plan}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-300/75">Pantallas permitidas</p>
                    <p className="font-mono tabular-nums text-sm font-semibold text-amber-200 mt-1">
                      {session.maxScreens} dispositivos
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-300/75">Vigencia</p>
                    <p className="font-mono tabular-nums text-sm font-semibold text-white mt-1">
                      {session.expiresAt}
                    </p>
                  </div>
                </div>

                <div className="p-6 space-y-3">
                  <div className="flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-[#85E62E]" />
                    <h2 className="font-display text-sm font-semibold text-white">
                      Calidad de Video y Ahorro de Megas
                    </h2>
                  </div>
                  <p className="text-xs text-slate-300/85">
                    Ajusta el consumo de internet en este dispositivo sin perder nitidez. Por defecto usamos{' '}
                    <strong className="text-white">HD Óptimo 720p</strong> para ahorrar hasta 50% de megas.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    {QUALITY_MODE_ORDER.map((modeId) => {
                      const profile = QUALITY_PROFILES[modeId];
                      const active = qualityMode === modeId;
                      return (
                        <button
                          key={modeId}
                          type="button"
                          onClick={() => setQualityMode(modeId)}
                          className={`tv-focus rounded-xl p-3.5 text-left border transition-colors cursor-pointer space-y-1 ${
                            active
                              ? 'bg-[#6BBF1A]/18 border-[#85E62E] text-white'
                              : 'bg-[#091511]/80 border-amber-200/14 text-slate-200 hover:border-amber-300/35'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-semibold text-white">
                              {profile.label}
                            </span>
                            <span className="font-mono text-[11px] text-[#85E62E] shrink-0">
                              {profile.approxUsage}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300/85 leading-relaxed">
                            {profile.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Download className="w-4 h-4 text-[#85E62E] shrink-0" />
                      <h2 className="font-display text-sm font-semibold text-white">
                        Instalar App en Smart TV (Downloader)
                      </h2>
                    </div>
                    <p className="text-xs text-slate-300/85 leading-relaxed">
                      {tvDistribution.downloaderCode ? (
                        <>
                          Código Downloader:{' '}
                          <span className="font-mono tabular-nums font-bold text-[#85E62E] text-sm">
                            {tvDistribution.downloaderCode}
                          </span>{' '}
                          · Enlace corto:{' '}
                          <span className="font-mono text-amber-200">{getShortApkDisplayHost()}</span>
                        </>
                      ) : (
                        <>
                          Enlace corto para Downloader:{' '}
                          <span className="font-mono text-amber-200">{getShortApkDisplayHost()}</span> ·
                          APK v{tvDistribution.apkVersion}
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDownloaderModalOpen(true)}
                    className="tv-focus h-10 px-4 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    Ver código y QR
                  </button>
                </div>

                <div className="p-6 space-y-3">
                  <h2 className="font-display text-sm font-semibold text-amber-200">
                    Atajos de Control Remoto Smart TV
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-200">
                    <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                      <span>Cambiar canal arriba / abajo</span>
                      <span className="font-mono text-amber-200">CH+ / CH- / ↑ ↓</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                      <span>Lista rápida de canales</span>
                      <span className="font-mono text-amber-200">← / OK</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                      <span>Mostrar menú y controles</span>
                      <span className="font-mono text-amber-200">→ / Menú</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                      <span>Sintonizar canal por número</span>
                      <span className="font-mono text-amber-200">Teclas 0 – 9</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                      <span>Abrir / Cerrar Guía EPG</span>
                      <span className="font-mono text-amber-200">Tecla G</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-amber-200/10">
                      <span>Pausar / Reanudar video</span>
                      <span className="font-mono text-amber-200">Barra espaciadora</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* VIEW 4B: PORTUGUESA & LLANERA FM RADIO */}
          {section === 'radio' && (
            <RadioSection stations={playableRadios} initialStationId={selectedRadioId} />
          )}

          {/* VIEW 4C: COMMUNITY LIVE EVENTS (YOUTUBE, FACEBOOK, TIKTOK, HLS) */}
          {section === 'events' && (
            <CommunityEventsSection events={playableEvents} initialEventId={selectedEventId} />
          )}

          {/* VIEW 4D: CANAL 16 MAJAGUAS.NET16 CORPORATE CHANNEL */}
          {section === 'company' && (
            <CompanyChannelSection
              videos={playableCompanyVideos}
              isAdmin={session.isAdmin}
              initialVideoId={selectedCompanyVideoId}
              onOpenAdminUpload={() => {
                setAdminInitialTab('company');
                setSection('admin');
              }}
            />
          )}

          {/* VIEW 4D-2: TV INDUSTRIA MAJAGUAS */}
          {section === 'industry' && (
            <IndustryChannelSection
              videos={playableIndustryVideos}
              isAdmin={session.isAdmin}
              initialVideoId={selectedIndustryVideoId}
              onOpenAdminUpload={() => {
                setAdminInitialTab('industry');
                setSection('admin');
              }}
            />
          )}

          {/* VIEW 4E: FOOTBALL MATCH HIGHLIGHTS (FULL-SCREEN IN-APP VIDEO PLAYER) */}
          {section === 'football' && (
            <FootballHighlightsSection
              highlights={playableFootballHighlights}
              isAdmin={session.isAdmin}
              activeTheaterHighlightId={selectedFootballId}
              onSelectTheaterHighlight={setSelectedFootballId}
              onOpenAdminUpload={() => {
                setSelectedFootballId(null);
                setAdminInitialTab('football');
                setSection('admin');
              }}
            />
          )}

          {/* VIEW 5: ISP ADMIN CONSOLE */}
          {section === 'admin' && session.isAdmin && (
            <AdminPanel
              channels={channels}
              usingFirestoreChannels={usingFirestoreChannels}
              movies={movies}
              usingFirestoreMovies={usingFirestoreMovies}
              radios={radios}
              usingFirestoreRadios={usingFirestoreRadios}
              broadcasts={broadcasts}
              events={events}
              companyVideos={companyVideos}
              industryVideos={industryVideos}
              footballHighlights={footballHighlights}
              initialTab={adminInitialTab}
            />
          )}
        </main>
      )}

      {/* DISCREET ISP RENEWAL REMINDER (5 DAYS BEFORE EXPIRY) */}
      {showRenewalReminder && (
        <div
          role="status"
          className="fixed bottom-5 left-5 z-50 max-w-xs rounded-xl bg-[#1A1408]/92 backdrop-blur-xl border border-amber-400/45 px-3.5 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.82)] flex items-start gap-2.5"
        >
          <CalendarClock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold text-amber-200">
              {daysUntilExpiry === 0
                ? 'Tu mensualidad vence hoy'
                : `Tu mensualidad vence en ${daysUntilExpiry} día${daysUntilExpiry === 1 ? '' : 's'}`}
            </p>
            <p className="text-[11px] text-slate-200/90 leading-snug">
              Contrato <span className="font-mono">{session.contractCode}</span> · Renueva a tiempo con Majaguas.net16 C.A para seguir disfrutando sin cortes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRenewalDismissed(true)}
            aria-label="Cerrar recordatorio"
            className="tv-focus text-amber-200/70 hover:text-white cursor-pointer p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* REAL-TIME ON-SCREEN ISP BROADCASTS & LOCAL BUSINESS ADS */}
      {section !== 'admin' && <LiveBroadcastOverlay broadcasts={broadcasts} />}

      {/* DOUBLE-BACK TO EXIT CONFIRMATION TOAST (SMART TV & MOBILE) */}
      {exitPromptVisible && (
        <div
          role="status"
          aria-live="assertive"
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[120] px-5 py-3 rounded-xl bg-[#07130E]/95 backdrop-blur-xl border border-[#85E62E]/55 shadow-[0_18px_45px_rgba(0,0,0,0.88)] flex items-center gap-3 pointer-events-none"
        >
          <RotateCcw className="w-4 h-4 text-[#85E62E] shrink-0" />
          <span className="text-sm font-medium text-white whitespace-nowrap">
            Presiona <strong className="text-[#85E62E] font-semibold">ATRÁS</strong> otra vez para salir de MAJAGUAS.NET16 TV
          </span>
        </div>
      )}
      <DownloaderInstallModal
        open={downloaderModalOpen}
        onClose={() => setDownloaderModalOpen(false)}
      />
    </div>
  );
};
