import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  RefreshCw,
  Lock,
  Film,
  X,
  Subtitles,
  Languages,
  Gauge,
  ArrowLeft,
} from 'lucide-react';
import type { Movie, PlanTier } from '../types/tv';
import { PLAN_RANK } from '../types/tv';
import {
  findActiveCues,
  isSpanishTrackLabel,
  loadSubtitlesFromUrl,
  readSubtitleSizePref,
  stripSubtitleMarkup,
  translateTextsToSpanish,
  writeSubtitleSizePref,
  type SubtitleCue,
  type SubtitleSize,
} from '../lib/subtitles';
import {
  MAX_AUTO_RECONNECT_ATTEMPTS,
  QUALITY_PROFILES,
  applyQualityCapToHls,
  buildOptimizedHlsConfig,
  cycleQualityMode,
  getReconnectDelayMs,
  useQualityMode,
} from '../lib/bandwidthManager';
import {
  extractGoogleDriveFileId,
  extractPlutoQuickStreamParams,
  getGoogleDrivePreviewUrl,
  isPlutoTvUrl,
  resolveVodEmbedUrl,
} from '../lib/liveEmbeds';
import { auth } from '../lib/firebase';
import { useResolvedMediaUrl } from '../lib/mediaStorage';
import { resolveAutoMoviePoster } from './MoviePosterArtwork';

interface VodPlayerProps {
  movie: Movie;
  viewerPlan: PlanTier;
  theaterMode?: boolean;
  onClose?: () => void;
}

interface EmbeddedTrackInfo {
  index: number;
  label: string;
  lang: string;
  isSpanish: boolean;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VodPlayer: React.FC<VodPlayerProps> = ({
  movie,
  viewerPlan,
  theaterMode = false,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const translationCacheRef = useRef<Map<string, string>>(new Map());
  const inflightTranslationsRef = useRef<Set<string>>(new Set());

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamState, setStreamState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [reconnecting, setReconnecting] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [qualityMode, setQualityMode] = useQualityMode();
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;
  const lastResumeSecRef = useRef(0);

  // Spanish Subtitles State
  const [ccEnabled, setCcEnabled] = useState(true);
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>(() => readSubtitleSizePref());
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState(0);
  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState(false);
  const [externalCues, setExternalCues] = useState<SubtitleCue[]>([]);
  const [externalSubState, setExternalSubState] = useState<'none' | 'loading' | 'ready' | 'error'>('none');
  const [embeddedTracks, setEmbeddedTracks] = useState<EmbeddedTrackInfo[]>([]);
  const [selectedEmbeddedIdx, setSelectedEmbeddedIdx] = useState<number>(-1);
  const [autoTranslateEmbedded, setAutoTranslateEmbedded] = useState(true);
  const [liveEmbeddedLines, setLiveEmbeddedLines] = useState<string[]>([]);
  const [translatingLiveCue, setTranslatingLiveCue] = useState(false);

  const [gdriveStage, setGdriveStage] = useState<'proxy' | 'direct' | 'embed'>('proxy');

  const isLocked = PLAN_RANK[viewerPlan] < PLAN_RANK[movie.minPlan];
  const gdriveFileId = useMemo(
    () => extractGoogleDriveFileId(movie.streamUrl),
    [movie.streamUrl]
  );
  const isPlutoMovie = useMemo(
    () => isPlutoTvUrl(movie.streamUrl),
    [movie.streamUrl]
  );

  useEffect(() => {
    setGdriveStage('proxy');
  }, [movie.id, movie.streamUrl, reloadNonce]);

  const vodEmbed = useMemo(() => {
    if (gdriveFileId) {
      if (gdriveStage === 'embed') {
        return {
          embedUrl: getGoogleDrivePreviewUrl(gdriveFileId),
          providerLabel: 'Google Drive',
          providerId: 'gdrive' as const,
        };
      }
      return null;
    }
    return resolveVodEmbedUrl(movie.streamUrl);
  }, [movie.streamUrl, gdriveFileId, gdriveStage]);

  const isEmbedPlayer = Boolean(vodEmbed);
  const autoPoster = useMemo(
    () => resolveAutoMoviePoster({ posterUrl: movie.posterUrl, streamUrl: movie.streamUrl }),
    [movie.posterUrl, movie.streamUrl]
  );
  const { resolvedUrl: resolvedPosterUrl } = useResolvedMediaUrl(autoPoster.primaryUrl);
  const hasExternalUrl = Boolean(movie.subtitleUrl && movie.subtitleUrl.trim());
  const hasAnySubtitles = externalCues.length > 0 || embeddedTracks.length > 0;

  const scheduleControlsHide = useCallback(() => {
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    setControlsVisible(true);
    if (isPlaying && !subtitleMenuOpen && streamState === 'playing' && !isLocked) {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 4200);
    }
  }, [isPlaying, subtitleMenuOpen, streamState, isLocked]);

  useEffect(() => {
    scheduleControlsHide();
    return () => {
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, [scheduleControlsHide]);

  // 1. Load external / uploaded Spanish .VTT / .SRT subtitles when configured
  useEffect(() => {
    translationCacheRef.current.clear();
    inflightTranslationsRef.current.clear();
    setSubtitleOffsetSec(0);
    setLiveEmbeddedLines([]);

    if (!hasExternalUrl || isLocked) {
      setExternalCues([]);
      setExternalSubState('none');
      return;
    }

    let cancelled = false;
    setExternalSubState('loading');

    loadSubtitlesFromUrl(movie.subtitleUrl || '')
      .then((cues) => {
        if (cancelled) return;
        setExternalCues(cues);
        setExternalSubState(cues.length > 0 ? 'ready' : 'error');
        if (cues.length > 0) {
          setCcEnabled(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setExternalCues([]);
        setExternalSubState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [movie.id, movie.subtitleUrl, hasExternalUrl, isLocked]);

  // 2. Helper to translate embedded foreign subtitle cues to Spanish with caching
  const translateAndDisplayEmbedded = useCallback(
    async (rawLines: string[], isAlreadySpanish: boolean) => {
      const cleaned = rawLines.map(stripSubtitleMarkup).filter(Boolean);
      if (cleaned.length === 0) {
        setLiveEmbeddedLines([]);
        return;
      }

      if (isAlreadySpanish || !autoTranslateEmbedded) {
        setLiveEmbeddedLines(cleaned);
        return;
      }

      const cache = translationCacheRef.current;
      const missing: string[] = [];
      for (const line of cleaned) {
        if (!cache.has(line) && !inflightTranslationsRef.current.has(line)) {
          missing.push(line);
        }
      }

      // Immediately show cached Spanish lines if available
      const immediate = cleaned.map((line) => cache.get(line) || line);
      setLiveEmbeddedLines(immediate);

      if (missing.length === 0) return;

      for (const m of missing) inflightTranslationsRef.current.add(m);
      setTranslatingLiveCue(true);

      try {
        const translated = await translateTextsToSpanish(missing, {
          sourceLanguage: movie.language || 'auto',
          movieTitle: movie.title,
        });
        for (let i = 0; i < missing.length; i += 1) {
          cache.set(missing[i], stripSubtitleMarkup(translated[i] || missing[i]));
        }
        setLiveEmbeddedLines(cleaned.map((line) => cache.get(line) || line));
      } catch {
        // Keep original lines gracefully if translation endpoint is temporarily busy
      } finally {
        for (const m of missing) inflightTranslationsRef.current.delete(m);
        setTranslatingLiveCue(false);
      }
    },
    [autoTranslateEmbedded, movie.language, movie.title]
  );

  // 3. Video + HLS initialization & embedded subtitle track auto-detection
  useEffect(() => {
    if (isEmbedPlayer) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      setStreamState('playing');
      setIsPlaying(true);
      return;
    }

    const video = videoRef.current;
    if (!video || isLocked) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let tokenRefreshTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let stallTimer: number | null = null;
    let retryCount = 0;
    let mediaRetryCount = 0;
    let currentIdToken = '';
    setStreamState('loading');
    setReconnecting(false);
    setCurrentTime(0);
    setDuration(0);
    setEmbeddedTracks([]);
    setSelectedEmbeddedIdx(-1);
    setLiveEmbeddedLines([]);
    lastResumeSecRef.current = 0;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const clearStallTimer = () => {
      if (stallTimer !== null) {
        window.clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const onVideoWaiting = () => {
      if (cancelled || video.paused || stallTimer !== null) return;
      stallTimer = window.setTimeout(() => {
        stallTimer = null;
        if (cancelled || video.paused || video.readyState >= 3) return;
        const hls = hlsRef.current;
        if (hls) {
          setReconnecting(true);
          hls.startLoad();
        }
      }, 10_000);
    };

    const onVideoPlayingClear = () => {
      if (cancelled) return;
      retryCount = 0;
      mediaRetryCount = 0;
      clearReconnectTimer();
      clearStallTimer();
      setReconnecting(false);
    };

    video.addEventListener('waiting', onVideoWaiting);
    video.addEventListener('stalled', onVideoWaiting);
    video.addEventListener('playing', onVideoPlayingClear);

    const cleanup = () => {
      cancelled = true;
      clearReconnectTimer();
      clearStallTimer();
      video.removeEventListener('waiting', onVideoWaiting);
      video.removeEventListener('stalled', onVideoWaiting);
      video.removeEventListener('playing', onVideoPlayingClear);
      if (tokenRefreshTimer !== null) {
        window.clearInterval(tokenRefreshTimer);
        tokenRefreshTimer = null;
      }
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
    };

    const rawUrl = movie.streamUrl.trim();
    const url = gdriveFileId
      ? gdriveStage === 'proxy'
        ? `/api/gdrive-stream?id=${encodeURIComponent(gdriveFileId)}`
        : `https://drive.usercontent.google.com/download?id=${encodeURIComponent(gdriveFileId)}&export=download&confirm=t`
      : rawUrl;
    const isHlsUrl = isPlutoMovie || (!gdriveFileId && url.toLowerCase().includes('.m3u8'));

    const tryAutoplay = () => {
      video.volume = volume;
      video.muted = isMuted;
      const p = video.play();
      if (p !== undefined) {
        p.then(() => {
          setIsPlaying(true);
          setStreamState('playing');
        }).catch(() => {
          video.muted = true;
          setIsMuted(true);
          video
            .play()
            .then(() => {
              setIsPlaying(true);
              setStreamState('playing');
            })
            .catch(() => {
              setIsPlaying(false);
              setStreamState('playing');
            });
        });
      }
    };

    const syncNativeTextTracks = () => {
      const tracks = video.textTracks;
      if (!tracks || tracks.length === 0) return;
      const list: EmbeddedTrackInfo[] = [];
      for (let i = 0; i < tracks.length; i += 1) {
        const tr = tracks[i];
        if (tr.kind !== 'subtitles' && tr.kind !== 'captions') continue;
        const lang = tr.language || '';
        const label = tr.label || (lang ? lang.toUpperCase() : `Pista ${i + 1}`);
        list.push({
          index: i,
          label,
          lang,
          isSpanish: isSpanishTrackLabel(lang, label),
        });
      }
      if (list.length > 0) {
        setEmbeddedTracks(list);
        const spanish = list.find((t) => t.isSpanish);
        setSelectedEmbeddedIdx((prev) => (prev >= 0 ? prev : (spanish || list[0]).index));
      }
    };

    const onTimeUpdate = () => {
      const t = video.currentTime || 0;
      setCurrentTime(t);
      if (t > 2) lastResumeSecRef.current = t;
    };
    const onLoadedMeta = () => {
      setDuration(video.duration || 0);
      syncNativeTextTracks();
    };

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMeta);
    video.textTracks?.addEventListener?.('addtrack', syncNativeTextTracks);

    const mountHlsSource = (hlsUrl: string, attachPlutoBearer: boolean) => {
      if (cancelled) return;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      const hls = new Hls({
        ...buildOptimizedHlsConfig(qualityModeRef.current, 'vod'),
        renderTextTracksNatively: true,
        ...(attachPlutoBearer
          ? {
              xhrSetup: (xhr: XMLHttpRequest, requestUrl: string) => {
                if (requestUrl.includes('/api/pluto-stream') && currentIdToken) {
                  xhr.setRequestHeader('Authorization', `Bearer ${currentIdToken}`);
                }
              },
            }
          : {}),
      });
      hlsRef.current = hls;
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        applyQualityCapToHls(hls, qualityModeRef.current);
        if (lastResumeSecRef.current > 2 && Number.isFinite(lastResumeSecRef.current)) {
          try {
            video.currentTime = lastResumeSecRef.current;
          } catch {
            // ignore seek error before buffer ready
          }
        }
        tryAutoplay();
      });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_evt, data) => {
        if (cancelled) return;
        const tracks = data.subtitleTracks || hls.subtitleTracks || [];
        const mapped: EmbeddedTrackInfo[] = tracks.map((t, idx) => ({
          index: idx,
          label: t.name || (t.lang ? t.lang.toUpperCase() : `Subtítulo ${idx + 1}`),
          lang: t.lang || '',
          isSpanish: isSpanishTrackLabel(t.lang, t.name),
        }));
        setEmbeddedTracks(mapped);
        if (mapped.length > 0) {
          const spanish = mapped.find((t) => t.isSpanish);
          const chosen = spanish || mapped[0];
          setSelectedEmbeddedIdx(chosen.index);
          if (!hasExternalUrl) {
            hls.subtitleTrack = chosen.index;
            setCcEnabled(true);
          }
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          mediaRetryCount += 1;
          if (mediaRetryCount > 2) {
            hls.swapAudioCodec();
            mediaRetryCount = 0;
          }
          hls.recoverMediaError();
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          clearReconnectTimer();
          retryCount += 1;
          if (retryCount > MAX_AUTO_RECONNECT_ATTEMPTS) {
            setReconnecting(false);
            setStreamState('error');
            return;
          }
          setReconnecting(true);
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            if (cancelled) return;
            if (retryCount <= 3 && hlsRef.current === hls) {
              hls.startLoad(lastResumeSecRef.current > 2 ? lastResumeSecRef.current : -1);
            } else {
              mountHlsSource(hlsUrl, attachPlutoBearer);
            }
          }, getReconnectDelayMs(retryCount));
        } else {
          setReconnecting(false);
          setStreamState('error');
        }
      });
    };

    if (isPlutoMovie && Hls.isSupported()) {
      void (async () => {
        try {
          currentIdToken = (await auth.currentUser?.getIdToken()) || '';
        } catch {
          currentIdToken = '';
        }
        if (cancelled) return;
        if (!currentIdToken) {
          setStreamState('error');
          return;
        }
        tokenRefreshTimer = window.setInterval(() => {
          void auth.currentUser
            ?.getIdToken()
            .then((fresh) => {
              if (fresh) currentIdToken = fresh;
            })
            .catch(() => {});
        }, 40 * 60_000);

        const quick = extractPlutoQuickStreamParams(rawUrl);
        if (quick) {
          const quickStreamUrl = `/api/pluto-stream?kind=${quick.kind}&id=${encodeURIComponent(quick.id)}&region=${quick.region}`;
          mountHlsSource(quickStreamUrl, true);
          return;
        }

        try {
          const res = await fetch(`/api/pluto-resolve?url=${encodeURIComponent(rawUrl)}`, {
            headers: { Authorization: `Bearer ${currentIdToken}` },
          });
          const data = (await res.json()) as { ok?: boolean; proxyM3u8Url?: string };
          if (cancelled) return;
          if (!res.ok || !data.ok || !data.proxyM3u8Url) {
            setStreamState('error');
            return;
          }
          mountHlsSource(data.proxyM3u8Url, true);
        } catch {
          if (!cancelled) setStreamState('error');
        }
      })();
    } else if (isHlsUrl && Hls.isSupported()) {
      mountHlsSource(url, false);
    } else {
      let started = false;
      const onReady = () => {
        if (cancelled || started) return;
        started = true;
        tryAutoplay();
      };
      const onError = () => {
        if (cancelled || !video.getAttribute('src')) return;
        if (gdriveFileId) {
          if (gdriveStage === 'proxy') {
            setGdriveStage('direct');
            return;
          }
          if (gdriveStage === 'direct') {
            setGdriveStage('embed');
            return;
          }
        }
        setStreamState('error');
      };
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onError);
      video.src = url;
      video.load();
      return () => {
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onError);
        video.removeEventListener('timeupdate', onTimeUpdate);
        video.removeEventListener('loadedmetadata', onLoadedMeta);
        video.textTracks?.removeEventListener?.('addtrack', syncNativeTextTracks);
        cleanup();
      };
    }

    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onLoadedMeta);
      video.textTracks?.removeEventListener?.('addtrack', syncNativeTextTracks);
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie.id, movie.streamUrl, gdriveFileId, gdriveStage, isPlutoMovie, isEmbedPlayer, isLocked, reloadNonce]);

  // Apply adaptive quality cap seamlessly when user switches mode
  useEffect(() => {
    applyQualityCapToHls(hlsRef.current, qualityMode);
  }, [qualityMode]);

  // Stop background segment downloads if tab/screen is hidden
  useEffect(() => {
    const onVisibility = () => {
      const video = videoRef.current;
      const hls = hlsRef.current;
      if (!video || isLocked) return;
      if (document.visibilityState === 'hidden') {
        if (!video.paused) {
          video.pause();
          setIsPlaying(false);
        }
        hls?.stopLoad();
      } else if (document.visibilityState === 'visible') {
        hls?.startLoad();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isLocked]);

  // 4. Bind selected embedded track cuechange listener so cues render in our unified Spanish TV overlay
  useEffect(() => {
    const video = videoRef.current;
    if (!video || externalCues.length > 0 || !ccEnabled || selectedEmbeddedIdx < 0) {
      // Keep all native browser tracks disabled/hidden so native subtitles never double-render
      if (video?.textTracks) {
        for (let i = 0; i < video.textTracks.length; i += 1) {
          video.textTracks[i].mode = 'disabled';
        }
      }
      if (externalCues.length === 0) {
        setLiveEmbeddedLines([]);
      }
      return;
    }

    if (hlsRef.current && hlsRef.current.subtitleTracks?.length > selectedEmbeddedIdx) {
      hlsRef.current.subtitleTrack = selectedEmbeddedIdx;
    }

    const activeInfo = embeddedTracks.find((t) => t.index === selectedEmbeddedIdx);
    const tracks = video.textTracks;
    if (!tracks || tracks.length === 0) return;

    const targetTrack = tracks[selectedEmbeddedIdx] || tracks[0];
    if (!targetTrack) return;

    for (let i = 0; i < tracks.length; i += 1) {
      tracks[i].mode = tracks[i] === targetTrack ? 'hidden' : 'disabled';
    }

    const handleCueChange = () => {
      const activeList = targetTrack.activeCues;
      if (!activeList || activeList.length === 0) {
        setLiveEmbeddedLines([]);
        return;
      }
      const lines: string[] = [];
      for (let i = 0; i < activeList.length; i += 1) {
        const cue = activeList[i] as VTTCue;
        if (typeof cue.text === 'string' && cue.text.trim()) {
          lines.push(cue.text);
        }
      }
      void translateAndDisplayEmbedded(lines, Boolean(activeInfo?.isSpanish));
    };

    handleCueChange();
    targetTrack.addEventListener('cuechange', handleCueChange);
    return () => {
      targetTrack.removeEventListener('cuechange', handleCueChange);
    };
  }, [
    ccEnabled,
    externalCues.length,
    selectedEmbeddedIdx,
    embeddedTracks,
    translateAndDisplayEmbedded,
  ]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Keyboard shortcut: C toggles Spanish subtitles, Space toggles Play/Pause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'c' || e.key === 'C') {
        setCcEnabled((prev) => !prev);
        scheduleControlsHide();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scheduleControlsHide]);

  const activeExternalLines = useMemo(() => {
    if (!ccEnabled || externalCues.length === 0) return [];
    return findActiveCues(externalCues, currentTime, subtitleOffsetSec).map((c) => c.text);
  }, [ccEnabled, externalCues, currentTime, subtitleOffsetSec]);

  const displayedSubtitleLines = useMemo(() => {
    if (!ccEnabled) return [];
    if (externalCues.length > 0) return activeExternalLines;
    return liveEmbeddedLines;
  }, [ccEnabled, externalCues.length, activeExternalLines, liveEmbeddedLines]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
    }
    scheduleControlsHide();
  };

  const seekBy = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const next = Math.max(0, Math.min(video.duration, video.currentTime + deltaSeconds));
    video.currentTime = next;
    setCurrentTime(next);
    scheduleControlsHide();
  };

  const handleScrub = (nextSec: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = nextSec;
    setCurrentTime(nextSec);
    scheduleControlsHide();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
    scheduleControlsHide();
  };

  const handleVolume = (val: number) => {
    const video = videoRef.current;
    setVolume(val);
    if (video) {
      video.volume = val;
      video.muted = val === 0;
      setIsMuted(val === 0);
    }
    scheduleControlsHide();
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleChangeSubtitleSize = (next: SubtitleSize) => {
    setSubtitleSize(next);
    writeSubtitleSizePref(next);
    scheduleControlsHide();
  };

  const subtitleTextClass =
    subtitleSize === 'lg'
      ? 'text-lg sm:text-2xl md:text-3xl'
      : subtitleSize === 'sm'
        ? 'text-xs sm:text-sm md:text-base'
        : 'text-sm sm:text-lg md:text-2xl';

  const triggerEmbedPlay = () => {
    if (vodEmbed?.providerId === 'gdrive') {
      setGdriveStage('proxy');
      setReloadNonce((n) => n + 1);
      return;
    }
    const frame = iframeRef.current;
    if (!frame) return;
    if (vodEmbed?.providerId === 'youtube') {
      try {
        const func = isPlaying ? 'pauseVideo' : 'playVideo';
        frame.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func, args: '' }),
          '*'
        );
        setIsPlaying((prev) => !prev);
      } catch {
        // Fallback to focusing iframe
      }
    }
    try {
      frame.focus();
    } catch {
      // Ignore focus restrictions
    }
  };

  const selectedTrackObj = embeddedTracks.find((t) => t.index === selectedEmbeddedIdx) || null;
  const showOverlayBar = controlsVisible || !isPlaying || subtitleMenuOpen || streamState !== 'playing';

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleControlsHide}
      onClick={() => {
        if (!controlsVisible) scheduleControlsHide();
      }}
      className={
        theaterMode
          ? 'relative w-full h-full flex flex-col bg-black overflow-hidden group select-none'
          : 'relative aspect-video w-full max-h-[72vh] rounded-2xl overflow-hidden bg-[#050C09] border border-amber-200/20 shadow-[0_20px_60px_rgba(0,0,0,0.6)] group select-none'
      }
    >
      {/* Slim Smart TV Cinema Header (always visible for embeds or theaterMode so controls fit 100% on TV) */}
      {(theaterMode || isEmbedPlayer) && (
        <div
          className={`z-30 flex items-center justify-between gap-3 px-4 sm:px-6 h-14 sm:h-16 shrink-0 bg-[#07110E]/96 border-b border-white/10 transition-opacity duration-200 ${
            !isEmbedPlayer && !showOverlayBar && theaterMode ? 'opacity-0 pointer-events-none absolute inset-x-0 top-0' : 'opacity-100'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="tv-focus inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Volver</span>
              </button>
            )}
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-bold text-white truncate leading-tight">
                {movie.title}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {movie.genre} · <span className="font-mono tabular-nums">{movie.year}</span> ·{' '}
                <span className="font-mono tabular-nums">{movie.durationMin} min</span> ·{' '}
                <span className="font-mono">{movie.quality}</span>
                {vodEmbed?.providerLabel ? ` · ${vodEmbed.providerLabel}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isLocked && isEmbedPlayer && (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={triggerEmbedPlay}
                className="tv-focus inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
              >
                {vodEmbed?.providerId === 'gdrive' ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>Reintentar</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                    <span>
                      {vodEmbed?.providerId === 'youtube' && isPlaying
                        ? 'Pausar / Reproducir'
                        : 'Reproducir'}
                    </span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="tv-focus inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Salir' : 'Pantalla Completa'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Viewport-Fitted Centered Video Stage (never overflows TV screen height, zero external redirects) */}
      <div className="relative flex-1 min-h-0 w-full bg-black flex items-center justify-center overflow-hidden">
      {!isLocked && (
        isEmbedPlayer && vodEmbed ? (
          <div className="relative h-full max-h-full aspect-video max-w-full mx-auto bg-black flex items-center justify-center overflow-hidden">
            <iframe
              ref={iframeRef}
              key={`${movie.id}_${reloadNonce}_${gdriveStage}`}
              tabIndex={0}
              src={vodEmbed.embedUrl}
              title={movie.title}
              sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0 bg-black"
            />
            {/* Shield Drive's top-right pop-out redirect icon if fallback preview is ever used */}
            {vodEmbed.providerId === 'gdrive' && (
              <div
                aria-hidden="true"
                className="absolute top-0 right-0 z-20 w-24 h-20 bg-black pointer-events-auto"
              />
            )}
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              preload="auto"
              onClick={togglePlay}
              onPlaying={() => {
                setIsPlaying(true);
                setStreamState('playing');
              }}
              onPause={() => setIsPlaying(false)}
              className="w-full h-full object-contain bg-black cursor-pointer"
            />
            {/* Big, centered 1-click Play button when native video is paused */}
            {streamState === 'playing' && !isPlaying && (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                aria-label="Reproducir película"
                className="tv-focus absolute z-20 inline-flex items-center gap-2.5 px-8 py-4 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-lg font-bold shadow-[0_18px_45px_rgba(0,0,0,0.8)] cursor-pointer"
              >
                <Play className="w-6 h-6 fill-current" />
                <span>Reproducir</span>
              </button>
            )}
            {/* Big, centered 1-click Unmute button if browser/Smart TV autoplay started muted */}
            {streamState === 'playing' && isPlaying && isMuted && (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMute();
                }}
                aria-label="Activar sonido de la película"
                className="tv-focus absolute z-20 inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#76DF24] hover:bg-[#88EE35] text-[#051004] font-display text-base font-bold shadow-[0_18px_45px_rgba(0,0,0,0.8)] cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
                <span>Activar Sonido</span>
              </button>
            )}
            {/* Discreet auto-reconnect indicator */}
            {reconnecting && streamState === 'playing' && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute top-5 left-5 z-20 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-black/78 border border-amber-300/35 text-amber-200 text-xs font-semibold backdrop-blur-md"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Reconectando película...</span>
              </div>
            )}
          </>
        )
      )}

      {onClose && !theaterMode && !isEmbedPlayer && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar reproductor de película"
          className={`tv-focus absolute top-4 right-4 z-30 w-10 h-10 rounded-lg bg-[#07110E]/85 hover:bg-[#07110E] border border-amber-200/25 text-white flex items-center justify-center transition-opacity cursor-pointer ${
            showOverlayBar ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <X className="w-5 h-5" />
        </button>
      )}

      {/* Cinema-Grade Spanish Subtitle Overlay (Safe React Text Nodes Only) */}
      {!isLocked && streamState === 'playing' && ccEnabled && displayedSubtitleLines.length > 0 && (
        <div
          aria-live="polite"
          className={`pointer-events-none absolute inset-x-4 sm:inset-x-10 z-20 flex flex-col items-center gap-1.5 text-center transition-all duration-300 ${
            showOverlayBar ? 'bottom-32 sm:bottom-36' : 'bottom-6 sm:bottom-10'
          }`}
        >
          {displayedSubtitleLines.map((cueText, idx) => (
            <div
              key={`${idx}_${cueText.slice(0, 18)}`}
              className="max-w-4xl rounded-md bg-black/82 px-3.5 py-1.5 shadow-[0_4px_16px_rgba(0,0,0,0.75)]"
            >
              {cueText.split('\n').map((line, lineIdx) => (
                <p
                  key={lineIdx}
                  className={`${subtitleTextClass} font-semibold text-white leading-snug tracking-wide drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]`}
                >
                  {line}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}

      {(isLocked || streamState !== 'playing') && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#07110E]">
          {resolvedPosterUrl && (
            <img
              src={resolvedPosterUrl}
              alt={movie.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-40"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#06100C]/92 via-[#07110E]/65 to-[#07110E]/45" />

          <div className="relative z-10 text-center px-6 max-w-md space-y-4">
            {isLocked ? (
              <>
                <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 mx-auto flex items-center justify-center text-amber-400">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-xl font-semibold text-white">
                    Incluida desde el Plan {movie.minPlan}
                  </h3>
                  <p className="text-sm text-slate-300">
                    Tu plan actual es <strong className="text-white">{viewerPlan}</strong>. Mejora tu plan
                    con Majaguas.net16 C.A para ver esta película.
                  </p>
                </div>
              </>
            ) : streamState === 'loading' ? (
              <>
                <div className="w-10 h-10 rounded-full border-2 border-[#6BBF1A]/30 border-t-[#80D926] animate-spin mx-auto" />
                <div className="space-y-1">
                  <p className="font-display text-lg font-semibold text-white">Cargando {movie.title}</p>
                  <p className="text-xs text-slate-300">
                    {isPlutoMovie
                      ? `Conectando señal oficial de Pluto TV · ${movie.quality}`
                      : `Preparando streaming VOD ${movie.quality}`}
                    {hasExternalUrl ? ' · Cargando subtítulos ES' : ''}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 mx-auto flex items-center justify-center text-slate-300">
                  <Film className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <p className="font-display text-lg font-semibold text-white">
                    No se pudo cargar el video
                  </p>
                  <p className="text-xs text-slate-300/90 leading-relaxed">
                    {isPlutoMovie
                      ? 'Esta película de Pluto TV puede estar temporalmente fuera de catálogo o restringida en esta región. Intenta recargar o elige otro título.'
                      : 'Verifica que el enlace sea un video directo (.mp4 o .m3u8) o un enlace público de Pluto TV, YouTube, Google Drive, Vimeo o Archive.org.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="tv-focus inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-sm font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Reintentar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Subtitle Options Popover (Size, Sync Offset, Embedded Track & Auto-Translate) */}
      {subtitleMenuOpen && !isLocked && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-4 bottom-24 z-30 w-72 rounded-xl bg-[#0A1612]/96 backdrop-blur-xl border border-amber-200/20 p-4 shadow-2xl space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Subtitles className="w-4 h-4 text-[#80D926]" />
              <p className="font-display text-sm font-semibold text-white">Subtítulos en Español</p>
            </div>
            <button
              type="button"
              onClick={() => setSubtitleMenuOpen(false)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Cerrar menú de subtítulos"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">Mostrar subtítulos</span>
            <button
              type="button"
              onClick={() => setCcEnabled((v) => !v)}
              className={`tv-focus h-7 px-3 rounded-md font-semibold cursor-pointer ${
                ccEnabled
                  ? 'bg-[#6BBF1A] text-[#071104]'
                  : 'bg-white/10 text-slate-300 hover:bg-white/20'
              }`}
            >
              {ccEnabled ? 'Activados' : 'Desactivados'}
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs text-slate-400">Tamaño de letra para TV</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'sm', label: 'Pequeño' },
                  { id: 'md', label: 'Mediano' },
                  { id: 'lg', label: 'Grande' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeSubtitleSize(opt.id)}
                  className={`tv-focus h-8 rounded-md text-xs font-medium cursor-pointer ${
                    subtitleSize === opt.id
                      ? 'bg-[#6BBF1A] text-[#071104] font-semibold'
                      : 'bg-white/8 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {externalCues.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Sincronización</span>
                <span className="font-mono text-white">
                  {subtitleOffsetSec > 0 ? `+${subtitleOffsetSec.toFixed(1)}s` : `${subtitleOffsetSec.toFixed(1)}s`}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubtitleOffsetSec((v) => Number((v - 0.5).toFixed(1)))}
                  className="tv-focus h-8 rounded-md bg-white/8 hover:bg-white/15 text-xs font-mono text-white cursor-pointer"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  onClick={() => setSubtitleOffsetSec(0)}
                  className="tv-focus h-8 rounded-md bg-white/8 hover:bg-white/15 text-xs text-slate-200 cursor-pointer"
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => setSubtitleOffsetSec((v) => Number((v + 0.5).toFixed(1)))}
                  className="tv-focus h-8 rounded-md bg-white/8 hover:bg-white/15 text-xs font-mono text-white cursor-pointer"
                >
                  +0.5s
                </button>
              </div>
            </div>
          )}

          {externalCues.length === 0 && embeddedTracks.length > 0 && (
            <div className="space-y-2 border-t border-white/10 pt-2.5">
              <p className="text-xs text-slate-400">Pistas integradas del video</p>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {embeddedTracks.map((tr) => (
                  <button
                    key={tr.index}
                    type="button"
                    onClick={() => {
                      setSelectedEmbeddedIdx(tr.index);
                      setCcEnabled(true);
                    }}
                    className={`tv-focus w-full text-left px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between cursor-pointer ${
                      selectedEmbeddedIdx === tr.index
                        ? 'bg-[#6BBF1A]/20 text-[#85E62E] font-medium'
                        : 'bg-white/5 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <span className="truncate">{tr.label}</span>
                    <span className="text-[11px] text-slate-400 ml-2 shrink-0">
                      {tr.isSpanish ? 'ES' : tr.lang.toUpperCase() || 'EXT'}
                    </span>
                  </button>
                ))}
              </div>

              {selectedTrackObj && !selectedTrackObj.isSpanish && (
                <label className="flex items-center gap-2 text-xs text-slate-200 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoTranslateEmbedded}
                    onChange={(e) => setAutoTranslateEmbedded(e.target.checked)}
                    className="accent-[#6BBF1A] w-3.5 h-3.5"
                  />
                  <span>Traducir pista al español automáticamente</span>
                </label>
              )}
            </div>
          )}

          {!hasAnySubtitles && externalSubState !== 'loading' && (
            <p className="text-xs text-slate-400 leading-relaxed">
              Esta película no tiene pista de subtítulos adjunta todavía. El administrador puede subir un
              archivo .SRT o .VTT desde el Panel ISP.
            </p>
          )}
        </div>
      )}

      {/* VOD Controls Overlay (native HTML5 / HLS only; embedded players use their own controls) */}
      {!isEmbedPlayer && (
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/74 to-transparent pt-14 pb-6 px-6 md:px-10 transition-opacity duration-300 ${
          showOverlayBar ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
                <span className="text-[#80D926] font-medium">Cine VOD</span>
                <span aria-hidden="true">·</span>
                <span>{movie.genre}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{movie.year}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{movie.quality}</span>
                {movie.language && movie.language !== 'Español' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-200">{movie.language}</span>
                  </>
                )}
                {hasAnySubtitles && ccEnabled && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#85E62E] font-medium">
                      {translatingLiveCue ? 'Traduciendo ES...' : 'Subtítulos ES'}
                    </span>
                  </>
                )}
              </div>
              <h2 className="font-display text-xl md:text-2xl font-bold text-white truncate">
                {movie.title}
              </h2>
            </div>

            {isMuted && streamState === 'playing' && !isLocked && (
              <button
                type="button"
                onClick={toggleMute}
                className="tv-focus self-start sm:self-end inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Activar audio
              </button>
            )}
          </div>

          {/* Interactive Timeline Scrubber */}
          {!isLocked && (
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums text-xs text-slate-300 w-12 shrink-0">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 100}
                step={1}
                value={currentTime}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label="Línea de tiempo de película"
                className="flex-1 accent-[#6BBF1A] cursor-pointer"
              />
              <span className="font-mono tabular-nums text-xs text-slate-400 w-12 text-right shrink-0">
                {duration > 0 ? formatDuration(duration) : `${movie.durationMin}m`}
              </span>
            </div>
          )}

          {/* Transport Controls */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-tv-autofocus={!isEmbedPlayer ? 'true' : undefined}
                onClick={togglePlay}
                disabled={isLocked}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                className="tv-focus w-10 h-10 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] disabled:opacity-40 text-[#051004] flex items-center justify-center cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                disabled={isLocked}
                aria-label="Retroceder 10 segundos"
                className="tv-focus h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                10s
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                disabled={isLocked}
                aria-label="Adelantar 10 segundos"
                className="tv-focus h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                10s
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <div className="hidden sm:flex items-center gap-2 ml-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                  className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolume(Number(e.target.value))}
                  aria-label="Volumen"
                  className="w-20 accent-[#6BBF1A] cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!isLocked && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setQualityMode(cycleQualityMode(qualityMode));
                      scheduleControlsHide();
                    }}
                    title={`Modo de consumo: ${QUALITY_PROFILES[qualityMode].label} (${QUALITY_PROFILES[qualityMode].approxUsage})`}
                    aria-label="Cambiar modo de calidad y ahorro de datos"
                    className={`tv-focus h-10 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                      qualityMode === 'eco'
                        ? 'bg-[#6BBF1A]/20 border border-[#6BBF1A] text-[#85E62E]'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <Gauge className="w-4 h-4" />
                    <span className="hidden sm:inline">{QUALITY_PROFILES[qualityMode].shortLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCcEnabled((prev) => !prev);
                      scheduleControlsHide();
                    }}
                    title="Activar o desactivar subtítulos en español (tecla C)"
                    aria-label="Subtítulos en español"
                    className={`tv-focus h-10 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                      ccEnabled && hasAnySubtitles
                        ? 'bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104]'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <Subtitles className="w-4 h-4" />
                    <span>{ccEnabled ? 'Sub ES' : 'CC Off'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSubtitleMenuOpen((open) => !open);
                    }}
                    title="Opciones de subtítulos (tamaño, sincronización, pista)"
                    aria-label="Ajustes de subtítulos"
                    className={`tv-focus w-10 h-10 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                      subtitleMenuOpen
                        ? 'bg-amber-400/25 text-amber-200 border border-amber-300/40'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <Languages className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                className="tv-focus w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
      </div>
    </div>
  );
};
