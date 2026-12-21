import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertTriangle, Clock, LogOut } from 'lucide-react';
import { auth, logoutFirebase, testConnection } from './lib/firebase';
import {
  checkIsAdmin,
  fetchUserFavorites,
  readLocalFavorites,
  readLocalHistory,
  recordWatchHistory,
  subscribeBroadcasts,
  subscribeChannels,
  subscribeCommunityEvents,
  subscribeCompanyVideos,
  subscribeFootballHighlights,
  subscribeIndustryVideos,
  subscribeMovies,
  subscribeRadios,
  subscribeSubscriberForUid,
  toggleUserFavorite,
  writeLocalFavorites,
  writeLocalHistory,
} from './lib/tvService';
import {
  ARTWORK_ASSETS,
  DEFAULT_CHANNELS,
  DEFAULT_MOVIES,
  DEFAULT_RADIO_STATIONS,
  BRAND_LOGO_PATH,
} from './lib/defaultChannels';
import type {
  BroadcastMessage,
  Channel,
  CommunityEvent,
  CompanyVideo,
  FootballHighlight,
  IndustryVideo,
  Movie,
  RadioStation,
  Subscriber,
  ViewerSession,
  WatchHistoryItem,
} from './types/tv';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { SmartTVApp } from './components/SmartTVApp';
import { SplashScreen, shouldShowLaunchSplash } from './components/SplashScreen';
import { useGlobalSpatialNavigation } from './hooks/useGlobalSpatialNavigation';
import { useAutoUpdate } from './hooks/useAutoUpdate';
import { startGlobalSeasonalSync } from './lib/seasonalTheme';
import { startGlobalTvDistributionSync } from './lib/tvDistribution';

function SmartTVRoot() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [subscriberDoc, setSubscriberDoc] = useState<Subscriber | null>(null);
  const [subscriberLoaded, setSubscriberLoaded] = useState(false);
  const [channels, setChannels] = useState<Channel[]>(DEFAULT_CHANNELS);
  const [usingFirestoreChannels, setUsingFirestoreChannels] = useState(false);
  const [movies, setMovies] = useState<Movie[]>(DEFAULT_MOVIES);
  const [usingFirestoreMovies, setUsingFirestoreMovies] = useState(false);
  const [radios, setRadios] = useState<RadioStation[]>(DEFAULT_RADIO_STATIONS);
  const [usingFirestoreRadios, setUsingFirestoreRadios] = useState(false);
  const [broadcasts, setBroadcasts] = useState<BroadcastMessage[]>([]);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [companyVideos, setCompanyVideos] = useState<CompanyVideo[]>([]);
  const [industryVideos, setIndustryVideos] = useState<IndustryVideo[]>([]);
  const [footballHighlights, setFootballHighlights] = useState<FootballHighlight[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => readLocalFavorites());
  const [watchHistory, setWatchHistory] = useState<WatchHistoryItem[]>(() => readLocalHistory());

  useAutoUpdate();

  useEffect(() => {
    testConnection();
    const stopSeasonal = startGlobalSeasonalSync();
    const stopDist = startGlobalTvDistributionSync();
    return () => {
      stopSeasonal();
      stopDist();
    };
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setIsAdminUser(false);
        setSubscriberDoc(null);
        setSubscriberLoaded(false);
        setAuthReady(true);
        return;
      }

      const admin = await checkIsAdmin(user.uid, user.email, user.emailVerified);
      setIsAdminUser(admin);
      if (admin) {
        setSubscriberLoaded(true);
      } else {
        setSubscriberLoaded(false);
      }
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  // Real-time subscriber status listener so pending users auto-unlock upon admin approval
  useEffect(() => {
    if (!authReady || !firebaseUser || isAdminUser) {
      return;
    }

    const unsubscribe = subscribeSubscriberForUid(
      firebaseUser.uid,
      (sub) => {
        setSubscriberDoc(sub);
        setSubscriberLoaded(true);
      },
      () => {
        setSubscriberDoc(null);
        setSubscriberLoaded(true);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, isAdminUser]);

  const session: ViewerSession | null =
    firebaseUser && (isAdminUser || subscriberLoaded)
      ? {
          mode: 'firebase',
          uid: firebaseUser.uid,
          username:
            subscriberDoc?.username ||
            (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'cliente'),
          email: firebaseUser.email || '',
          displayName:
            subscriberDoc?.fullName ||
            firebaseUser.displayName ||
            (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'Cliente'),
          isAdmin: isAdminUser,
          emailVerified: firebaseUser.emailVerified,
          plan: isAdminUser ? 'Fibra Plus' : subscriberDoc?.plan || 'Basico',
          contractCode: subscriberDoc?.contractCode || (isAdminUser ? 'ISP-ADMIN' : 'PENDIENTE'),
          maxScreens: subscriberDoc?.maxScreens || (isAdminUser ? 5 : 1),
          status: isAdminUser ? 'active' : subscriberDoc?.status || 'pending',
          expiresAt: subscriberDoc?.expiresAt || 'Por definir',
        }
      : null;

  const isApprovedViewer = Boolean(session && (session.isAdmin || session.status === 'active'));

  const activeScreenKey = !authReady || (firebaseUser && !isAdminUser && !subscriberLoaded)
    ? 'loading'
    : !session
      ? 'login'
      : !session.isAdmin && session.status === 'pending'
        ? 'pending'
        : !session.isAdmin && session.status !== 'active'
          ? 'paused'
          : 'tv';

  // Global Smart TV D-pad spatial navigation & auto-focus on every screen transition
  useGlobalSpatialNavigation(activeScreenKey);

  // Subscribe to Firestore channels only once auth is ready & viewer is approved
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setChannels(DEFAULT_CHANNELS);
      setUsingFirestoreChannels(false);
      return;
    }

    const unsubscribe = subscribeChannels(
      session.isAdmin,
      (remoteChannels) => {
        if (remoteChannels.length > 0) {
          setChannels(remoteChannels);
          setUsingFirestoreChannels(true);
        } else {
          setChannels(DEFAULT_CHANNELS);
          setUsingFirestoreChannels(false);
        }
      },
      () => {
        setChannels(DEFAULT_CHANNELS);
        setUsingFirestoreChannels(false);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Subscribe to Firestore movies only once auth is ready & viewer is approved
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setMovies(DEFAULT_MOVIES);
      setUsingFirestoreMovies(false);
      return;
    }

    const unsubscribe = subscribeMovies(
      session.isAdmin,
      (remoteMovies) => {
        if (remoteMovies.length > 0) {
          setMovies(remoteMovies);
          setUsingFirestoreMovies(true);
        } else {
          setMovies(DEFAULT_MOVIES);
          setUsingFirestoreMovies(false);
        }
      },
      () => {
        setMovies(DEFAULT_MOVIES);
        setUsingFirestoreMovies(false);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Subscribe to real-time ISP broadcasts & local business ads for approved viewers
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setBroadcasts([]);
      return;
    }

    const unsubscribe = subscribeBroadcasts(
      session.isAdmin,
      (remoteBroadcasts) => {
        setBroadcasts(remoteBroadcasts);
      },
      () => {
        setBroadcasts([]);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Subscribe to Firestore Portuguesa & Llanera radio stations for approved viewers
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setRadios(DEFAULT_RADIO_STATIONS);
      setUsingFirestoreRadios(false);
      return;
    }

    const unsubscribe = subscribeRadios(
      session.isAdmin,
      (remoteRadios) => {
        if (remoteRadios.length > 0) {
          setRadios(remoteRadios);
          setUsingFirestoreRadios(true);
        } else {
          setRadios(DEFAULT_RADIO_STATIONS);
          setUsingFirestoreRadios(false);
        }
      },
      () => {
        setRadios(DEFAULT_RADIO_STATIONS);
        setUsingFirestoreRadios(false);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Subscribe to Firestore live community events (YouTube, Facebook, TikTok, HLS)
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setEvents([]);
      return;
    }

    const unsubscribe = subscribeCommunityEvents(
      session.isAdmin,
      (remoteEvents) => {
        setEvents(remoteEvents);
      },
      () => {
        setEvents([]);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Subscribe to Firestore Canal Majaguas.net16 corporate videos
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setCompanyVideos([]);
      return;
    }

    const unsubscribe = subscribeCompanyVideos(
      session.isAdmin,
      (remoteVideos) => {
        setCompanyVideos(remoteVideos);
      },
      () => {
        setCompanyVideos([]);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Subscribe to Firestore TV Industria Majaguas videos
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setIndustryVideos([]);
      return;
    }

    const unsubscribe = subscribeIndustryVideos(
      session.isAdmin,
      (remoteVideos) => {
        setIndustryVideos(remoteVideos);
      },
      () => {
        setIndustryVideos([]);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Subscribe to Firestore YouTube football match highlights
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || !isApprovedViewer) {
      setFootballHighlights([]);
      return;
    }

    const unsubscribe = subscribeFootballHighlights(
      session.isAdmin,
      (remoteHighlights) => {
        setFootballHighlights(remoteHighlights);
      },
      () => {
        setFootballHighlights([]);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, session?.isAdmin, isApprovedViewer]);

  // Load persisted Firestore favorites for authenticated approved users
  useEffect(() => {
    if (!authReady || !firebaseUser || !isApprovedViewer) return;
    let cancelled = false;
    fetchUserFavorites(firebaseUser.uid)
      .then((ids) => {
        if (!cancelled && ids.length > 0) {
          setFavoriteIds(ids);
          writeLocalFavorites(ids);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser?.uid, isApprovedViewer]);

  const handleLogout = async () => {
    if (firebaseUser) {
      await logoutFirebase();
    }
    setSubscriberDoc(null);
    setSubscriberLoaded(false);
  };

  const handleToggleFavorite = (channel: Channel) => {
    const currentlyFav = favoriteIds.includes(channel.id);
    const next = currentlyFav
      ? favoriteIds.filter((id) => id !== channel.id)
      : [...favoriteIds, channel.id];
    setFavoriteIds(next);
    writeLocalFavorites(next);

    if (session?.mode === 'firebase' && session.emailVerified) {
      toggleUserFavorite(session.uid, channel, currentlyFav, true).catch(() => {});
    }
  };

  const handleChannelWatched = (channel: Channel) => {
    const entry: WatchHistoryItem = {
      channelId: channel.id,
      channelName: channel.name,
      channelNumber: channel.number,
      watchedAt: Date.now(),
    };
    const next = [entry, ...watchHistory.filter((h) => h.channelId !== channel.id)].slice(0, 12);
    setWatchHistory(next);
    writeLocalHistory(next);

    if (session?.mode === 'firebase' && session.emailVerified) {
      recordWatchHistory(session.uid, channel, true).catch(() => {});
    }
  };

  if (!authReady || (firebaseUser && !isAdminUser && !subscriberLoaded)) {
    return (
      <div className="relative min-h-screen bg-[#07110E] flex flex-col items-center justify-center gap-6 p-6 overflow-hidden">
        <img
          src={ARTWORK_ASSETS.llanosBackdrop}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#07110E]/75 to-[#07110E]/70" />
        <img
          src={BRAND_LOGO_PATH}
          alt="Majaguas.net16 C.A"
          referrerPolicy="no-referrer"
          className="relative z-10 h-16 w-auto object-contain drop-shadow-[0_6px_20px_rgba(0,0,0,0.75)]"
        />
        <div className="relative z-10 w-8 h-8 rounded-full border-2 border-amber-300/30 border-t-[#85E62E] animate-spin" />
      </div>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  // Pending admin approval screen (auto-unlocks live when admin approves in Panel ISP)
  if (!session.isAdmin && session.status === 'pending') {
    return (
      <div className="relative min-h-screen bg-[#07110E] text-[#F4F7F5] flex items-center justify-center p-6 overflow-hidden">
        <img
          src={ARTWORK_ASSETS.llanosBackdrop}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#07110E]/78 to-[#07110E]/70" />
        <div className="relative z-10 max-w-lg w-full rounded-2xl bg-[#0B1713]/88 backdrop-blur-xl border border-amber-200/20 p-8 space-y-6 text-center shadow-2xl">
          <img
            src={BRAND_LOGO_PATH}
            alt="Majaguas.net16 C.A"
            referrerPolicy="no-referrer"
            className="h-14 w-auto object-contain mx-auto drop-shadow-[0_4px_16px_rgba(0,0,0,0.7)]"
          />

          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 text-amber-300 text-sm font-semibold">
              <Clock className="w-4 h-4" />
              Solicitud pendiente de aprobación
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              ¡Registro recibido, {session.displayName}!
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed">
              Tu cuenta está esperando autorización del administrador de Majaguas.net16 C.A. En cuanto
              apruebe tu acceso desde su panel, esta pantalla abrirá la televisión automáticamente.
            </p>
          </div>

          <div className="rounded-xl bg-[#07110E]/80 border border-amber-200/15 p-4 grid grid-cols-2 gap-4 text-left">
            <div>
              <p className="text-xs text-slate-400">Cuenta iniciada</p>
              <p className="font-mono text-xs sm:text-sm font-semibold text-[#85E62E] mt-0.5 truncate">
                {session.email || session.username}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">N.º de solicitud</p>
              <p className="font-mono text-sm font-semibold text-amber-200 mt-0.5 truncate">
                {session.contractCode}
              </p>
            </div>
          </div>

          <button
            type="button"
            autoFocus
            data-tv-autofocus="true"
            onClick={handleLogout}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/16 border border-amber-200/15 text-sm font-medium text-white cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Cerrar Sesión
          </button>
        </div>
      </div>
    );
  }

  // Suspended or expired ISP subscriber screen
  if (!session.isAdmin && session.status !== 'active') {
    return (
      <div className="relative min-h-screen bg-[#07110E] text-[#F4F7F5] flex items-center justify-center p-6 overflow-hidden">
        <img
          src={ARTWORK_ASSETS.llanosBackdrop}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#07110E]/80 to-[#07110E]/75" />
        <div className="relative z-10 max-w-lg w-full rounded-2xl bg-[#0B1713]/85 backdrop-blur-xl border border-amber-200/20 p-8 space-y-6 text-center shadow-2xl">
          <img
            src={BRAND_LOGO_PATH}
            alt="Majaguas.net16 C.A"
            referrerPolicy="no-referrer"
            className="h-12 w-auto object-contain mx-auto drop-shadow-[0_4px_16px_rgba(0,0,0,0.7)]"
          />
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-amber-300 text-sm font-medium">
              <AlertTriangle className="w-4 h-4" />
              {session.status === 'suspended' ? 'Servicio suspendido' : 'Suscripción vencida'}
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              Tu acceso a MAJAGUAS.NET16 TV está pausado
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed">
              Contrato <span className="font-mono text-amber-200">{session.contractCode}</span>. Comunícate con
              el departamento administrativo de Majaguas.net16 C.A para reactivar tu servicio de televisión.
            </p>
          </div>
          <button
            type="button"
            autoFocus
            data-tv-autofocus="true"
            onClick={handleLogout}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/16 border border-amber-200/15 text-sm font-medium text-white cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Cerrar Sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <SmartTVApp
      session={session}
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
      favoriteIds={favoriteIds}
      watchHistory={watchHistory}
      onToggleFavorite={handleToggleFavorite}
      onChannelWatched={handleChannelWatched}
      onLogout={handleLogout}
    />
  );
}

export default function App() {
  const [splashVisible, setSplashVisible] = useState<boolean>(() => shouldShowLaunchSplash());

  return (
    <ErrorBoundary>
      {splashVisible && <SplashScreen onComplete={() => setSplashVisible(false)} />}
      <SmartTVRoot />
    </ErrorBoundary>
  );
}
