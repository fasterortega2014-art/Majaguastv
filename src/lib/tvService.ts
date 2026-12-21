import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  auth,
  handleFirestoreError,
  OperationType,
  BOOTSTRAPPED_ADMIN_EMAIL,
  usernameToAuthEmail,
} from './firebase';
import {
  SCHEMA_LIMITS,
  CHANNEL_CATEGORIES,
  VIDEO_QUALITIES,
  PLAN_TIERS,
  BROADCAST_LIMITS,
  RADIO_LIMITS,
  EVENT_LIMITS,
  COMPANY_VIDEO_LIMITS,
  INDUSTRY_VIDEO_CATEGORIES,
  INDUSTRY_VIDEO_LIMITS,
  FOOTBALL_HIGHLIGHT_LIMITS,
  type Channel,
  type Movie,
  type MovieGenre,
  type MovieLanguage,
  type Subscriber,
  type WatchHistoryItem,
  type ChannelCategory,
  type PlanTier,
  type VideoQuality,
  type SubscriberStatus,
  type BroadcastMessage,
  type BroadcastKind,
  type BroadcastCategory,
  type BroadcastPosition,
  type BroadcastScheduleMode,
  type RadioGenre,
  type RadioStation,
  type CommunityEvent,
  type EventCategory,
  type EventPlatform,
  type EventStatus,
  type CompanyVideo,
  type CompanyVideoCategory,
  type CompanyVideoSource,
  type IndustryVideo,
  type IndustryVideoCategory,
  type FootballCompetition,
  type FootballHighlight,
} from '../types/tv';
import {
  detectEventPlatform,
  extractYouTubeVideoId,
  getYouTubePosterUrl,
} from './liveEmbeds';
import { deleteUploadedMediaAsset, isUploadedMediaUri } from './mediaStorage';

const LOCAL_FAVS_KEY = 'majaguas_tv_favorites_v1';
const LOCAL_HISTORY_KEY = 'majaguas_tv_history_v1';

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned || `id_${Date.now()}`;
}

export async function checkIsAdmin(uid: string, email: string | null, emailVerified: boolean): Promise<boolean> {
  if (!emailVerified) return false;
  if (email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch (error) {
    // Non-admin reading own non-existent admin doc is allowed by rule get(uid == adminId)
    console.warn('Admin verification check skipped:', error);
    return false;
  }
}

export async function fetchSubscriberForUid(uid: string): Promise<Subscriber | null> {
  const path = 'subscribers';
  try {
    const q = query(collection(db, path), where('authUid', '==', uid), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    const data = d.data();
    return {
      id: d.id,
      username: String(data.username || ''),
      authEmail: String(data.authEmail || ''),
      authUid: String(data.authUid || ''),
      fullName: String(data.fullName || ''),
      contractCode: String(data.contractCode || ''),
      plan: (data.plan as PlanTier) || 'Basico',
      maxScreens: Number(data.maxScreens || 1),
      status: (data.status as SubscriberStatus) || 'pending',
      expiresAt: String(data.expiresAt || ''),
      authProvisioned: Boolean(data.authProvisioned),
      createdBy: String(data.createdBy || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Real-time listener for a logged-in subscriber's record so their Smart TV
 * automatically unlocks the moment the ISP administrator approves their request.
 */
export function subscribeSubscriberForUid(
  uid: string,
  onData: (subscriber: Subscriber | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'subscribers';
  const q = query(collection(db, path), where('authUid', '==', uid), limit(1));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(null);
        return;
      }
      const d = snap.docs[0];
      const data = d.data();
      onData({
        id: d.id,
        username: String(data.username || ''),
        authEmail: String(data.authEmail || ''),
        authUid: String(data.authUid || ''),
        fullName: String(data.fullName || ''),
        contractCode: String(data.contractCode || ''),
        plan: (data.plan as PlanTier) || 'Basico',
        maxScreens: Number(data.maxScreens || 1),
        status: (data.status as SubscriberStatus) || 'pending',
        expiresAt: String(data.expiresAt || ''),
        authProvisioned: Boolean(data.authProvisioned),
        createdBy: String(data.createdBy || ''),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Creates a strictly pending access request document at /subscribers/{uid}
 * for a newly self-registered client. Only the ISP admin can approve it.
 */
export async function submitSelfRegistrationRequest(input: {
  uid: string;
  username: string;
  authEmail: string;
  fullName: string;
}): Promise<Subscriber> {
  const cleanUsername = input.username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, SCHEMA_LIMITS.USERNAME_MAX);
  const cleanName = input.fullName.trim().slice(0, SCHEMA_LIMITS.FULL_NAME_MAX);
  const shortUid = input.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'TV2026';
  const contractCode = `SOL-${shortUid}`;
  const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const path = `subscribers/${input.uid}`;

  const docData = {
    username: cleanUsername,
    authEmail: input.authEmail.slice(0, 160),
    authUid: input.uid.slice(0, 128),
    fullName: cleanName,
    contractCode,
    plan: 'Basico' as PlanTier,
    maxScreens: 1,
    status: 'pending' as SubscriberStatus,
    expiresAt,
    authProvisioned: true,
    createdBy: input.uid.slice(0, 128),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'subscribers', input.uid), docData);
    return {
      id: input.uid,
      username: cleanUsername,
      authEmail: docData.authEmail,
      authUid: docData.authUid,
      fullName: cleanName,
      contractCode,
      plan: 'Basico',
      maxScreens: 1,
      status: 'pending',
      expiresAt,
      authProvisioned: true,
      createdBy: docData.createdBy,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeChannels(
  isAdminView: boolean,
  onData: (channels: Channel[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'channels';
  const q = isAdminView
    ? query(collection(db, path), limit(500))
    : query(collection(db, path), where('isActive', '==', true), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Channel[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            number: Number(data.number || 1),
            name: String(data.name || ''),
            category: (data.category as ChannelCategory) || 'Entretenimiento',
            streamUrl: String(data.streamUrl || ''),
            quality: (data.quality as VideoQuality) || 'HD',
            artworkUrl: String(data.artworkUrl || ''),
            currentProgram: String(data.currentProgram || 'Transmisión en Vivo'),
            nextProgram: String(data.nextProgram || ''),
            programSchedule: String(data.programSchedule || '24 Horas'),
            minPlan: (data.minPlan as PlanTier) || 'Basico',
            isActive: Boolean(data.isActive),
          };
        })
        .sort((a, b) => a.number - b.number);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface ChannelInput {
  number: number;
  name: string;
  category: ChannelCategory;
  streamUrl: string;
  quality: VideoQuality;
  artworkUrl: string;
  currentProgram: string;
  nextProgram: string;
  programSchedule: string;
  minPlan: PlanTier;
  isActive: boolean;
}

function normalizeChannelPayload(input: ChannelInput) {
  const safeNumber = Math.max(1, Math.min(9999, Math.floor(Number(input.number) || 1)));
  const safeName =
    input.name
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, SCHEMA_LIMITS.CHANNEL_NAME_MAX) || `Canal ${safeNumber}`;
  let rawStream = input.streamUrl
    .replace(/[\r\n]+/g, '')
    .trim();
  if (rawStream && !/^https?:\/\//i.test(rawStream) && /^[a-zA-Z0-9.-]+(:\d+)?\/.+/.test(rawStream)) {
    rawStream = `http://${rawStream}`;
  }
  const safeStream = rawStream.slice(0, SCHEMA_LIMITS.STREAM_URL_MAX);
  if (safeStream.length < 8 || !SCHEMA_LIMITS.STREAM_URL_REGEX.test(safeStream)) {
    throw new Error('La URL del stream debe comenzar con http:// o https://');
  }
  const rawArt = input.artworkUrl
    .replace(/[\r\n]+/g, '')
    .trim()
    .slice(0, SCHEMA_LIMITS.ARTWORK_URL_MAX);
  const safeArtwork = rawArt === '' || /^(\/|https?:\/\/).+/.test(rawArt) ? rawArt : '';

  const safeCategory: ChannelCategory = CHANNEL_CATEGORIES.includes(input.category)
    ? input.category
    : 'Entretenimiento';
  const safeQuality: VideoQuality = VIDEO_QUALITIES.includes(input.quality)
    ? input.quality
    : 'HD';
  const safeMinPlan: PlanTier = PLAN_TIERS.includes(input.minPlan)
    ? input.minPlan
    : 'Basico';

  return {
    number: safeNumber,
    name: safeName,
    category: safeCategory,
    streamUrl: safeStream,
    quality: safeQuality,
    artworkUrl: safeArtwork,
    currentProgram:
      input.currentProgram
        .replace(/[\r\n]+/g, ' ')
        .trim()
        .slice(0, SCHEMA_LIMITS.PROGRAM_MAX) || 'Transmisión en Vivo',
    nextProgram: input.nextProgram
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, SCHEMA_LIMITS.PROGRAM_MAX),
    programSchedule:
      input.programSchedule
        .replace(/[\r\n]+/g, ' ')
        .trim()
        .slice(0, SCHEMA_LIMITS.SCHEDULE_MAX) || 'En Vivo',
    minPlan: safeMinPlan,
    isActive: Boolean(input.isActive),
  };
}

export async function createChannel(input: ChannelInput, customId?: string): Promise<string> {
  const id = sanitizeId(
    customId ||
      `ch_${input.number}_${input.name.slice(0, 32)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
  );
  const path = `channels/${id}`;
  const payload = normalizeChannelPayload(input);
  const ref = doc(db, 'channels', id);
  try {
    if (customId) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        return id;
      }
    }
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChannel(channelId: string, input: ChannelInput): Promise<void> {
  const path = `channels/${channelId}`;
  const payload = normalizeChannelPayload(input);
  try {
    await updateDoc(doc(db, 'channels', channelId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeChannel(channelId: string): Promise<void> {
  const path = `channels/${channelId}`;
  try {
    await deleteDoc(doc(db, 'channels', channelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// VOD Movies (Firestore)
// ------------------------------------------------------------------
export interface MovieInput {
  title: string;
  genre: MovieGenre;
  year: number;
  durationMin: number;
  synopsis: string;
  streamUrl: string;
  posterUrl: string;
  language?: MovieLanguage;
  subtitleUrl?: string;
  quality: VideoQuality;
  minPlan: PlanTier;
  isActive: boolean;
}

const VALID_MOVIE_LANGUAGES: MovieLanguage[] = [
  'Español',
  'Inglés',
  'Subtitulada',
  'Otro idioma',
];

function normalizeMoviePayload(input: MovieInput) {
  const safeTitle = input.title.trim().slice(0, 80) || 'Película Sin Título';
  const safeStream = input.streamUrl.trim().slice(0, SCHEMA_LIMITS.STREAM_URL_MAX);
  if (!SCHEMA_LIMITS.STREAM_URL_REGEX.test(safeStream)) {
    throw new Error('La URL de la película debe comenzar con http:// o https://');
  }
  const rawPoster = input.posterUrl.trim().slice(0, SCHEMA_LIMITS.ARTWORK_URL_MAX);
  const safePoster =
    rawPoster === '' || /^(\/|https?:\/\/).+/.test(rawPoster) || isUploadedMediaUri(rawPoster)
      ? rawPoster
      : '';

  const rawSub = (input.subtitleUrl || '').trim().slice(0, SCHEMA_LIMITS.STREAM_URL_MAX);
  const safeSub =
    rawSub === '' || /^(\/|https?:\/\/).+/.test(rawSub) || isUploadedMediaUri(rawSub)
      ? rawSub
      : '';

  const safeLanguage: MovieLanguage =
    input.language && VALID_MOVIE_LANGUAGES.includes(input.language)
      ? input.language
      : 'Español';

  return {
    title: safeTitle,
    genre: input.genre,
    year: Math.max(1900, Math.min(2100, Math.floor(Number(input.year) || 2025))),
    durationMin: Math.max(1, Math.min(600, Math.floor(Number(input.durationMin) || 90))),
    synopsis: input.synopsis.trim().slice(0, 360) || 'Disponible en streaming para clientes Majaguas.net16.',
    streamUrl: safeStream,
    posterUrl: safePoster,
    language: safeLanguage,
    subtitleUrl: safeSub,
    quality: input.quality,
    minPlan: input.minPlan,
    isActive: Boolean(input.isActive),
  };
}

export function subscribeMovies(
  isAdminView: boolean,
  onData: (movies: Movie[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'movies';
  const q = isAdminView
    ? query(collection(db, path), limit(100))
    : query(collection(db, path), where('isActive', '==', true), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Movie[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const rawLang = String(data.language || '') as MovieLanguage;
          return {
            id: d.id,
            title: String(data.title || ''),
            genre: (data.genre as MovieGenre) || 'Accion',
            year: Number(data.year || 2025),
            durationMin: Number(data.durationMin || 90),
            synopsis: String(data.synopsis || ''),
            streamUrl: String(data.streamUrl || ''),
            posterUrl: String(data.posterUrl || ''),
            language: VALID_MOVIE_LANGUAGES.includes(rawLang) ? rawLang : 'Español',
            subtitleUrl: String(data.subtitleUrl || ''),
            quality: (data.quality as VideoQuality) || 'HD',
            minPlan: (data.minPlan as PlanTier) || 'Basico',
            isActive: Boolean(data.isActive),
          };
        })
        .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createMovie(input: MovieInput, customId?: string): Promise<string> {
  const id = sanitizeId(
    customId ||
      `mov_${input.title.slice(0, 32)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
  );
  const path = `movies/${id}`;
  const payload = normalizeMoviePayload(input);
  const ref = doc(db, 'movies', id);
  try {
    if (customId) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        return id;
      }
    }
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMovie(movieId: string, input: MovieInput): Promise<void> {
  const path = `movies/${movieId}`;
  const payload = normalizeMoviePayload(input);
  try {
    await updateDoc(doc(db, 'movies', movieId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMovie(
  movieId: string,
  subtitleUrl?: string,
  posterUrl?: string
): Promise<void> {
  const path = `movies/${movieId}`;
  try {
    await deleteDoc(doc(db, 'movies', movieId));
    if (subtitleUrl && isUploadedMediaUri(subtitleUrl)) {
      await deleteUploadedMediaAsset(subtitleUrl).catch(() => {});
    }
    if (posterUrl && isUploadedMediaUri(posterUrl)) {
      await deleteUploadedMediaAsset(posterUrl).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listSubscribersAdmin(): Promise<Subscriber[]> {
  const path = 'subscribers';
  const statusOrder: Record<SubscriberStatus, number> = {
    pending: 0,
    active: 1,
    suspended: 2,
    expired: 3,
  };
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          username: String(data.username || ''),
          authEmail: String(data.authEmail || ''),
          authUid: String(data.authUid || ''),
          fullName: String(data.fullName || ''),
          contractCode: String(data.contractCode || ''),
          plan: (data.plan as PlanTier) || 'Basico',
          maxScreens: Number(data.maxScreens || 1),
          status: (data.status as SubscriberStatus) || 'pending',
          expiresAt: String(data.expiresAt || ''),
          authProvisioned: Boolean(data.authProvisioned),
          createdBy: String(data.createdBy || ''),
        };
      })
      .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || a.fullName.localeCompare(b.fullName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface SubscriberInput {
  username: string;
  fullName: string;
  contractCode: string;
  plan: PlanTier;
  maxScreens: number;
  status: SubscriberStatus;
  expiresAt: string;
  authUid?: string;
  authProvisioned?: boolean;
}

export async function createSubscriberRecord(input: SubscriberInput): Promise<Subscriber> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador.');
  }

  const cleanUsername = input.username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, SCHEMA_LIMITS.USERNAME_MAX);
  if (cleanUsername.length < SCHEMA_LIMITS.USERNAME_MIN) {
    throw new Error('El usuario debe tener al menos 3 caracteres válidos.');
  }

  const cleanName = input.fullName.trim().slice(0, SCHEMA_LIMITS.FULL_NAME_MAX);
  if (cleanName.length < SCHEMA_LIMITS.FULL_NAME_MIN) {
    throw new Error('Ingresa el nombre completo del cliente.');
  }

  const cleanContract = input.contractCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, SCHEMA_LIMITS.CONTRACT_MAX);
  if (cleanContract.length < SCHEMA_LIMITS.CONTRACT_MIN) {
    throw new Error('El código de contrato debe tener al menos 3 caracteres.');
  }

  const cleanExpires = SCHEMA_LIMITS.DATE_REGEX.test(input.expiresAt)
    ? input.expiresAt
    : new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

  const authEmail = usernameToAuthEmail(cleanUsername);
  const id = sanitizeId(`sub_${cleanUsername}_${Date.now().toString(36)}`);
  const path = `subscribers/${id}`;
  const maxScreens = Math.max(1, Math.min(5, Math.floor(Number(input.maxScreens) || 2)));

  const docData = {
    username: cleanUsername,
    authEmail,
    authUid: (input.authUid || '').slice(0, 128),
    fullName: cleanName,
    contractCode: cleanContract,
    plan: input.plan,
    maxScreens,
    status: input.status,
    expiresAt: cleanExpires,
    authProvisioned: Boolean(input.authProvisioned),
    createdBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'subscribers', id), docData);
    return {
      id,
      username: cleanUsername,
      authEmail,
      authUid: docData.authUid,
      fullName: cleanName,
      contractCode: cleanContract,
      plan: input.plan,
      maxScreens,
      status: input.status,
      expiresAt: cleanExpires,
      authProvisioned: docData.authProvisioned,
      createdBy: adminUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSubscriberRecord(
  subscriberId: string,
  updates: Partial<Omit<Subscriber, 'id' | 'createdBy'>>
): Promise<void> {
  const path = `subscribers/${subscriberId}`;
  const safeUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.username !== undefined) {
    const clean = updates.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
    safeUpdates.username = clean;
    safeUpdates.authEmail = usernameToAuthEmail(clean);
  }
  if (updates.fullName !== undefined) {
    safeUpdates.fullName = updates.fullName.trim().slice(0, 80);
  }
  if (updates.contractCode !== undefined) {
    safeUpdates.contractCode = updates.contractCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  }
  if (updates.plan !== undefined) safeUpdates.plan = updates.plan;
  if (updates.maxScreens !== undefined) {
    safeUpdates.maxScreens = Math.max(1, Math.min(5, Math.floor(Number(updates.maxScreens) || 1)));
  }
  if (updates.status !== undefined) safeUpdates.status = updates.status;
  if (updates.expiresAt !== undefined && SCHEMA_LIMITS.DATE_REGEX.test(updates.expiresAt)) {
    safeUpdates.expiresAt = updates.expiresAt;
  }
  if (updates.authUid !== undefined) safeUpdates.authUid = updates.authUid.slice(0, 128);
  if (updates.authProvisioned !== undefined) safeUpdates.authProvisioned = Boolean(updates.authProvisioned);

  try {
    await updateDoc(doc(db, 'subscribers', subscriberId), safeUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeSubscriberRecord(subscriberId: string): Promise<void> {
  const path = `subscribers/${subscriberId}`;
  try {
    await deleteDoc(doc(db, 'subscribers', subscriberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Favorites & Watch History (Firestore for verified users + localStorage fallback)
// ------------------------------------------------------------------
export function readLocalFavorites(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_FAVS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function writeLocalFavorites(ids: string[]): void {
  try {
    localStorage.setItem(LOCAL_FAVS_KEY, JSON.stringify(ids.slice(0, 100)));
  } catch {
    // Ignore storage quota issues
  }
}

export function readLocalHistory(): WatchHistoryItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function writeLocalHistory(items: WatchHistoryItem[]): void {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchUserFavorites(uid: string): Promise<string[]> {
  const path = `users/${uid}/favorites`;
  try {
    const q = query(collection(db, 'users', uid, 'favorites'), where('userId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleUserFavorite(
  uid: string,
  channel: Channel,
  currentlyFavorite: boolean,
  canWriteFirestore: boolean
): Promise<void> {
  if (!canWriteFirestore) return;
  const safeId = sanitizeId(channel.id);
  const path = `users/${uid}/favorites/${safeId}`;
  try {
    if (currentlyFavorite) {
      await deleteDoc(doc(db, 'users', uid, 'favorites', safeId));
    } else {
      await setDoc(doc(db, 'users', uid, 'favorites', safeId), {
        userId: uid,
        channelId: safeId,
        channelName: channel.name.slice(0, SCHEMA_LIMITS.CHANNEL_NAME_MAX),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordWatchHistory(
  uid: string,
  channel: Channel,
  canWriteFirestore: boolean
): Promise<void> {
  if (!canWriteFirestore) return;
  const safeId = sanitizeId(channel.id);
  const path = `users/${uid}/watchHistory/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'watchHistory', safeId), {
      userId: uid,
      channelId: safeId,
      channelName: channel.name.slice(0, SCHEMA_LIMITS.CHANNEL_NAME_MAX),
      channelNumber: Math.max(1, Math.min(9999, Math.floor(channel.number))),
      watchedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ------------------------------------------------------------------
// Real-Time Broadcasts, Scrolling Tickers & Local Business Ads
// ------------------------------------------------------------------
export interface BroadcastInput {
  kind: BroadcastKind;
  category: BroadcastCategory;
  sponsorName: string;
  title: string;
  message: string;
  contactInfo: string;
  whatsappNumber?: string;
  mediaUrl: string;
  position: BroadcastPosition;
  durationSec: number;
  scheduleMode?: BroadcastScheduleMode;
  scheduleTimes?: string[];
  repeatEveryMin?: number;
  isActive: boolean;
  broadcastNonce?: number;
}

function normalizeScheduleTimes(raw?: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    const cleaned = String(item || '').trim();
    if (BROADCAST_LIMITS.TIME_REGEX.test(cleaned)) {
      unique.add(cleaned);
    }
  }
  return Array.from(unique).sort().slice(0, BROADCAST_LIMITS.MAX_DAILY_TIMES);
}

function normalizeBroadcastPayload(input: BroadcastInput) {
  const safeSponsor =
    input.sponsorName.trim().slice(0, BROADCAST_LIMITS.SPONSOR_MAX) || 'Majaguas.net16 C.A';
  const safeTitle =
    input.title.trim().slice(0, BROADCAST_LIMITS.TITLE_MAX) || 'Aviso en Vivo';
  const safeMessage =
    input.message.trim().slice(0, BROADCAST_LIMITS.MESSAGE_MAX) || safeTitle;
  const safeContact = input.contactInfo.trim().slice(0, BROADCAST_LIMITS.CONTACT_MAX);
  const safeWhatsapp = (input.whatsappNumber || '')
    .trim()
    .replace(/[^\d+\-\s()]/g, '')
    .slice(0, BROADCAST_LIMITS.WHATSAPP_MAX);

  const rawMedia = input.mediaUrl.trim().slice(0, BROADCAST_LIMITS.MEDIA_URL_MAX);
  const safeMedia =
    rawMedia === '' ||
    /^(\/|https?:\/\/).+/.test(rawMedia) ||
    /^media:\/\/[a-zA-Z0-9_-]{3,80}$/.test(rawMedia)
      ? rawMedia
      : '';

  if (input.kind === 'video_spot' && !safeMedia) {
    throw new Error(
      'Para un spot de video publicitario debes subir un video desde tu dispositivo o pegar un enlace válido (.mp4, .webm o .m3u8).'
    );
  }

  const safeDuration = Math.max(
    BROADCAST_LIMITS.DURATION_MIN,
    Math.min(BROADCAST_LIMITS.DURATION_MAX, Math.floor(Number(input.durationSec) || 20))
  );

  const safeScheduleMode: BroadcastScheduleMode =
    input.scheduleMode === 'daily_times' || input.scheduleMode === 'interval'
      ? input.scheduleMode
      : 'manual';

  const safeScheduleTimes =
    safeScheduleMode === 'daily_times' ? normalizeScheduleTimes(input.scheduleTimes) : [];

  if (safeScheduleMode === 'daily_times' && safeScheduleTimes.length === 0) {
    throw new Error('Agrega al menos un horario diario válido (ej. 08:30, 13:00, 20:00).');
  }

  const safeRepeatEveryMin =
    safeScheduleMode === 'interval'
      ? Math.max(
          BROADCAST_LIMITS.REPEAT_MIN,
          Math.min(BROADCAST_LIMITS.REPEAT_MAX, Math.floor(Number(input.repeatEveryMin) || 120))
        )
      : 0;

  const safeNonce = Math.max(
    1,
    Math.min(1_000_000, Math.floor(Number(input.broadcastNonce) || 1))
  );

  return {
    kind: input.kind,
    category: input.category,
    sponsorName: safeSponsor,
    title: safeTitle,
    message: safeMessage,
    contactInfo: safeContact,
    whatsappNumber: safeWhatsapp,
    mediaUrl: safeMedia,
    position: input.position,
    durationSec: safeDuration,
    scheduleMode: safeScheduleMode,
    scheduleTimes: safeScheduleTimes,
    repeatEveryMin: safeRepeatEveryMin,
    isActive: Boolean(input.isActive),
    broadcastNonce: safeNonce,
  };
}

export function subscribeBroadcasts(
  isAdminView: boolean,
  onData: (broadcasts: BroadcastMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'broadcasts';
  const q = isAdminView
    ? query(collection(db, path), limit(40))
    : query(collection(db, path), where('isActive', '==', true), limit(15));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: BroadcastMessage[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const updatedAtVal = data.updatedAt as { toMillis?: () => number } | null | undefined;
          const updatedAtMs =
            typeof updatedAtVal?.toMillis === 'function' ? updatedAtVal.toMillis() : Date.now();
          const rawMode = String(data.scheduleMode || 'manual');
          const scheduleMode: BroadcastScheduleMode =
            rawMode === 'daily_times' || rawMode === 'interval' ? rawMode : 'manual';
          return {
            id: d.id,
            kind: (data.kind as BroadcastKind) || 'ticker',
            category: (data.category as BroadcastCategory) || 'aviso',
            sponsorName: String(data.sponsorName || 'Majaguas.net16 C.A'),
            title: String(data.title || ''),
            message: String(data.message || ''),
            contactInfo: String(data.contactInfo || ''),
            whatsappNumber: String(data.whatsappNumber || ''),
            mediaUrl: String(data.mediaUrl || ''),
            position: (data.position as BroadcastPosition) || 'bottom-right',
            durationSec: Number(data.durationSec || 20),
            scheduleMode,
            scheduleTimes: normalizeScheduleTimes(
              Array.isArray(data.scheduleTimes) ? (data.scheduleTimes as string[]) : []
            ),
            repeatEveryMin: Number(data.repeatEveryMin || 0),
            isActive: Boolean(data.isActive),
            broadcastNonce: Number(data.broadcastNonce || 1),
            createdBy: String(data.createdBy || ''),
            updatedAtMs,
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createBroadcast(input: BroadcastInput): Promise<string> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador.');
  }
  const id = sanitizeId(`bcast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `broadcasts/${id}`;
  const payload = normalizeBroadcastPayload({ ...input, broadcastNonce: 1 });
  try {
    await setDoc(doc(db, 'broadcasts', id), {
      ...payload,
      createdBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBroadcast(
  broadcastId: string,
  input: BroadcastInput
): Promise<void> {
  const path = `broadcasts/${broadcastId}`;
  const payload = normalizeBroadcastPayload(input);
  try {
    await updateDoc(doc(db, 'broadcasts', broadcastId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function relaunchBroadcast(broadcast: BroadcastMessage): Promise<void> {
  const path = `broadcasts/${broadcast.id}`;
  const nextNonce = Math.min(1_000_000, (broadcast.broadcastNonce || 1) + 1);
  try {
    await updateDoc(doc(db, 'broadcasts', broadcast.id), {
      isActive: true,
      broadcastNonce: nextNonce,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function stopBroadcast(broadcastId: string): Promise<void> {
  const path = `broadcasts/${broadcastId}`;
  try {
    await updateDoc(doc(db, 'broadcasts', broadcastId), {
      isActive: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeBroadcast(broadcastId: string): Promise<void> {
  const path = `broadcasts/${broadcastId}`;
  try {
    await deleteDoc(doc(db, 'broadcasts', broadcastId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Local Portuguesa & Llanera Radio Stations (/radios/{radioId})
// ------------------------------------------------------------------
export interface RadioStationInput {
  name: string;
  frequency: string;
  city: string;
  genre: RadioGenre;
  tagline: string;
  streamUrl: string;
  coverUrl: string;
  sortOrder: number;
  isActive: boolean;
}

function normalizeRadioPayload(input: RadioStationInput) {
  const safeName = input.name.trim().slice(0, RADIO_LIMITS.NAME_MAX);
  const safeFrequency = input.frequency.trim().slice(0, RADIO_LIMITS.FREQUENCY_MAX);
  const safeCity = input.city.trim().slice(0, RADIO_LIMITS.CITY_MAX) || 'Portuguesa';
  const safeTagline = input.tagline.trim().slice(0, RADIO_LIMITS.TAGLINE_MAX);
  const safeStreamUrl = input.streamUrl.trim().slice(0, RADIO_LIMITS.URL_MAX);
  const rawCover = input.coverUrl.trim().slice(0, RADIO_LIMITS.URL_MAX);
  const safeCoverUrl = rawCover === '' || /^(\/|https?:\/\/).+/.test(rawCover) ? rawCover : '';

  if (!safeName) {
    throw new Error('Escribe el nombre de la emisora.');
  }
  if (!/^https?:\/\/.+/.test(safeStreamUrl) || safeStreamUrl.length < 8) {
    throw new Error('La URL de transmisión de radio debe comenzar por https:// o http://.');
  }

  return {
    name: safeName,
    frequency: safeFrequency,
    city: safeCity,
    genre: input.genre,
    tagline: safeTagline,
    streamUrl: safeStreamUrl,
    coverUrl: safeCoverUrl,
    sortOrder: Math.max(0, Math.min(9999, Math.floor(Number(input.sortOrder) || 1))),
    isActive: Boolean(input.isActive),
  };
}

export function subscribeRadios(
  isAdminView: boolean,
  onData: (stations: RadioStation[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'radios';
  const q = isAdminView
    ? query(collection(db, path), limit(80))
    : query(collection(db, path), where('isActive', '==', true), limit(80));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: RadioStation[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            frequency: String(data.frequency || ''),
            city: String(data.city || 'Portuguesa'),
            genre: (data.genre as RadioGenre) || 'Llanera',
            tagline: String(data.tagline || ''),
            streamUrl: String(data.streamUrl || ''),
            coverUrl: String(data.coverUrl || ''),
            sortOrder: Number(data.sortOrder || 0),
            isActive: Boolean(data.isActive),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createRadioStation(input: RadioStationInput, customId?: string): Promise<string> {
  const id = sanitizeId(
    customId || `radio_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `radios/${id}`;
  const payload = normalizeRadioPayload(input);
  const ref = doc(db, 'radios', id);
  try {
    if (customId) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        return id;
      }
    }
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRadioStation(
  radioId: string,
  input: RadioStationInput
): Promise<void> {
  const path = `radios/${radioId}`;
  const payload = normalizeRadioPayload(input);
  try {
    await updateDoc(doc(db, 'radios', radioId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeRadioStation(radioId: string): Promise<void> {
  const path = `radios/${radioId}`;
  try {
    await deleteDoc(doc(db, 'radios', radioId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ------------------------------------------------------------------
// Community Live Events (/events/{eventId}) — YouTube / Facebook / TikTok / HLS
// ------------------------------------------------------------------
export interface CommunityEventInput {
  title: string;
  community: string;
  category: EventCategory;
  description: string;
  streamUrl: string;
  coverUrl: string;
  eventDate: string;
  status: EventStatus;
  isActive: boolean;
}

function normalizeCommunityEventPayload(input: CommunityEventInput) {
  const safeTitle = input.title.trim().slice(0, EVENT_LIMITS.TITLE_MAX);
  const safeCommunity =
    input.community.trim().slice(0, EVENT_LIMITS.COMMUNITY_MAX) || 'Las Majaguas';
  const safeDesc = input.description.trim().slice(0, EVENT_LIMITS.DESCRIPTION_MAX);
  const safeUrl = input.streamUrl.trim().slice(0, EVENT_LIMITS.URL_MAX);
  const rawCover = input.coverUrl.trim().slice(0, EVENT_LIMITS.URL_MAX);
  const safeCover = rawCover === '' || /^(\/|https?:\/\/).+/.test(rawCover) ? rawCover : '';
  const safeDate = input.eventDate.trim().slice(0, EVENT_LIMITS.DATE_MAX);

  if (!safeTitle) {
    throw new Error('Escribe el título del evento comunitario.');
  }
  if (!/^https?:\/\/.+/.test(safeUrl) || safeUrl.length < 8) {
    throw new Error('Pega un enlace válido de YouTube, Facebook, TikTok o transmisión .m3u8.');
  }

  const platform: EventPlatform = detectEventPlatform(safeUrl);

  return {
    title: safeTitle,
    community: safeCommunity,
    category: input.category,
    description: safeDesc,
    streamUrl: safeUrl,
    platform,
    coverUrl: safeCover,
    eventDate: safeDate,
    status: input.status,
    isActive: Boolean(input.isActive),
  };
}

const EVENT_STATUS_RANK: Record<EventStatus, number> = {
  live: 0,
  upcoming: 1,
  replay: 2,
};

export function subscribeCommunityEvents(
  isAdminView: boolean,
  onData: (events: CommunityEvent[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'events';
  const q = isAdminView
    ? query(collection(db, path), limit(40))
    : query(collection(db, path), where('isActive', '==', true), limit(30));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CommunityEvent[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const updatedAtVal = data.updatedAt as { toMillis?: () => number } | null | undefined;
          const updatedAtMs =
            typeof updatedAtVal?.toMillis === 'function' ? updatedAtVal.toMillis() : Date.now();
          return {
            id: d.id,
            title: String(data.title || ''),
            community: String(data.community || 'Las Majaguas'),
            category: (data.category as EventCategory) || 'Comunidad',
            description: String(data.description || ''),
            streamUrl: String(data.streamUrl || ''),
            platform: (data.platform as EventPlatform) || 'direct',
            coverUrl: String(data.coverUrl || ''),
            eventDate: String(data.eventDate || ''),
            status: (data.status as EventStatus) || 'live',
            isActive: Boolean(data.isActive),
            createdBy: String(data.createdBy || ''),
            updatedAtMs,
          };
        })
        .sort((a, b) => {
          const statusDiff = EVENT_STATUS_RANK[a.status] - EVENT_STATUS_RANK[b.status];
          if (statusDiff !== 0) return statusDiff;
          return b.updatedAtMs - a.updatedAtMs;
        });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCommunityEvent(input: CommunityEventInput): Promise<string> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador.');
  }
  const id = sanitizeId(`evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `events/${id}`;
  const payload = normalizeCommunityEventPayload(input);
  try {
    await setDoc(doc(db, 'events', id), {
      ...payload,
      createdBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCommunityEvent(
  eventId: string,
  input: CommunityEventInput
): Promise<void> {
  const path = `events/${eventId}`;
  const payload = normalizeCommunityEventPayload(input);
  try {
    await updateDoc(doc(db, 'events', eventId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeCommunityEvent(eventId: string): Promise<void> {
  const path = `events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================
// Corporate Channel Videos (/companyVideos/{videoId})
// Canal Majaguas.net16 TV — Field Work, Fiber Connections & ISP Info
// ============================================================
export interface CompanyVideoInput {
  title: string;
  category: CompanyVideoCategory;
  description: string;
  sector: string;
  videoUrl: string;
  coverUrl: string;
  sortOrder: number;
  isActive: boolean;
}

function normalizeCompanyVideoPayload(input: CompanyVideoInput) {
  const safeTitle = input.title.trim().slice(0, COMPANY_VIDEO_LIMITS.TITLE_MAX);
  const safeSector = input.sector.trim().slice(0, COMPANY_VIDEO_LIMITS.SECTOR_MAX);
  const safeDesc = input.description.trim().slice(0, COMPANY_VIDEO_LIMITS.DESCRIPTION_MAX);
  const safeUrl = input.videoUrl.trim().slice(0, COMPANY_VIDEO_LIMITS.URL_MAX);
  const safeCover = input.coverUrl.trim().slice(0, COMPANY_VIDEO_LIMITS.URL_MAX);
  const safeSort = Math.max(0, Math.min(9999, Math.round(Number(input.sortOrder) || 0)));

  if (!safeTitle) {
    throw new Error('Ingresa un título para el video del canal empresarial.');
  }
  const uploaded = isUploadedMediaUri(safeUrl);
  if (!uploaded && !SCHEMA_LIMITS.STREAM_URL_REGEX.test(safeUrl)) {
    throw new Error(
      'Sube un video desde tu dispositivo o pega un enlace válido (YouTube, Facebook, TikTok, .mp4 o .m3u8).'
    );
  }
  if (
    safeCover &&
    !safeCover.startsWith('/') &&
    !isUploadedMediaUri(safeCover) &&
    !SCHEMA_LIMITS.STREAM_URL_REGEX.test(safeCover)
  ) {
    throw new Error('La portada debe comenzar por https:// o ser una portada interna.');
  }

  const sourceType: CompanyVideoSource = uploaded ? 'uploaded' : detectEventPlatform(safeUrl);

  return {
    title: safeTitle,
    category: input.category,
    description: safeDesc,
    sector: safeSector,
    videoUrl: safeUrl,
    sourceType,
    coverUrl: safeCover,
    sortOrder: safeSort,
    isActive: Boolean(input.isActive),
  };
}

export function subscribeCompanyVideos(
  isAdminView: boolean,
  onData: (videos: CompanyVideo[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'companyVideos';
  const q = isAdminView
    ? query(collection(db, path), limit(80))
    : query(collection(db, path), where('isActive', '==', true), limit(60));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CompanyVideo[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const updatedAtVal = data.updatedAt as { toMillis?: () => number } | null | undefined;
          const updatedAtMs =
            typeof updatedAtVal?.toMillis === 'function' ? updatedAtVal.toMillis() : Date.now();
          return {
            id: d.id,
            title: String(data.title || ''),
            category: (data.category as CompanyVideoCategory) || 'Informativos',
            description: String(data.description || ''),
            sector: String(data.sector || ''),
            videoUrl: String(data.videoUrl || ''),
            sourceType: (data.sourceType as CompanyVideoSource) || 'direct',
            coverUrl: String(data.coverUrl || ''),
            sortOrder: Number(data.sortOrder || 0),
            isActive: Boolean(data.isActive),
            createdBy: String(data.createdBy || ''),
            updatedAtMs,
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder || b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCompanyVideo(input: CompanyVideoInput): Promise<string> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador.');
  }
  const id = sanitizeId(`corp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `companyVideos/${id}`;
  const payload = normalizeCompanyVideoPayload(input);
  try {
    await setDoc(doc(db, 'companyVideos', id), {
      ...payload,
      createdBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCompanyVideo(
  videoId: string,
  input: CompanyVideoInput
): Promise<void> {
  const path = `companyVideos/${videoId}`;
  const payload = normalizeCompanyVideoPayload(input);
  try {
    await updateDoc(doc(db, 'companyVideos', videoId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeCompanyVideo(videoId: string, existingVideoUrl?: string): Promise<void> {
  const path = `companyVideos/${videoId}`;
  try {
    await deleteDoc(doc(db, 'companyVideos', videoId));
    if (existingVideoUrl && isUploadedMediaUri(existingVideoUrl)) {
      await deleteUploadedMediaAsset(existingVideoUrl).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================
// TV Industria Majaguas Videos (/industryVideos/{videoId})
// Production Processes, Machinery, Quality & Informative Channel
// ============================================================
export interface IndustryVideoInput {
  title: string;
  category: IndustryVideoCategory;
  description: string;
  area: string;
  videoUrl: string;
  coverUrl: string;
  sortOrder: number;
  isActive: boolean;
}

function normalizeIndustryVideoPayload(input: IndustryVideoInput) {
  const safeTitle = input.title.trim().slice(0, INDUSTRY_VIDEO_LIMITS.TITLE_MAX);
  const safeArea = input.area.trim().slice(0, INDUSTRY_VIDEO_LIMITS.AREA_MAX);
  const safeDesc = input.description.trim().slice(0, INDUSTRY_VIDEO_LIMITS.DESCRIPTION_MAX);
  const safeUrl = input.videoUrl.trim().slice(0, INDUSTRY_VIDEO_LIMITS.URL_MAX);
  const safeCover = input.coverUrl.trim().slice(0, INDUSTRY_VIDEO_LIMITS.URL_MAX);
  const safeSort = Math.max(0, Math.min(9999, Math.round(Number(input.sortOrder) || 0)));
  const safeCategory: IndustryVideoCategory = INDUSTRY_VIDEO_CATEGORIES.includes(input.category)
    ? input.category
    : 'Proceso Productivo';

  if (!safeTitle) {
    throw new Error('Ingresa un título para el video de TV Industria Majaguas.');
  }
  const uploaded = isUploadedMediaUri(safeUrl);
  if (!uploaded && !SCHEMA_LIMITS.STREAM_URL_REGEX.test(safeUrl)) {
    throw new Error(
      'Sube un video desde tu dispositivo o pega un enlace válido (YouTube, Facebook, TikTok, .mp4 o .m3u8).'
    );
  }
  if (
    safeCover &&
    !safeCover.startsWith('/') &&
    !isUploadedMediaUri(safeCover) &&
    !SCHEMA_LIMITS.STREAM_URL_REGEX.test(safeCover)
  ) {
    throw new Error('La portada debe comenzar por https:// o ser una imagen subida.');
  }

  const sourceType: CompanyVideoSource = uploaded ? 'uploaded' : detectEventPlatform(safeUrl);

  return {
    title: safeTitle,
    category: safeCategory,
    description: safeDesc,
    area: safeArea,
    videoUrl: safeUrl,
    sourceType,
    coverUrl: safeCover,
    sortOrder: safeSort,
    isActive: Boolean(input.isActive),
  };
}

export function subscribeIndustryVideos(
  isAdminView: boolean,
  onData: (videos: IndustryVideo[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'industryVideos';
  const q = isAdminView
    ? query(collection(db, path), limit(80))
    : query(collection(db, path), where('isActive', '==', true), limit(60));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: IndustryVideo[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const updatedAtVal = data.updatedAt as { toMillis?: () => number } | null | undefined;
          const updatedAtMs =
            typeof updatedAtVal?.toMillis === 'function' ? updatedAtVal.toMillis() : Date.now();
          return {
            id: d.id,
            title: String(data.title || ''),
            category: INDUSTRY_VIDEO_CATEGORIES.includes(data.category as IndustryVideoCategory)
              ? (data.category as IndustryVideoCategory)
              : 'Proceso Productivo',
            description: String(data.description || ''),
            area: String(data.area || ''),
            videoUrl: String(data.videoUrl || ''),
            sourceType: (data.sourceType as CompanyVideoSource) || 'direct',
            coverUrl: String(data.coverUrl || ''),
            sortOrder: Number(data.sortOrder || 0),
            isActive: Boolean(data.isActive),
            createdBy: String(data.createdBy || ''),
            updatedAtMs,
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder || b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createIndustryVideo(input: IndustryVideoInput): Promise<string> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador.');
  }
  const id = sanitizeId(`ind_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `industryVideos/${id}`;
  const payload = normalizeIndustryVideoPayload(input);
  try {
    await setDoc(doc(db, 'industryVideos', id), {
      ...payload,
      createdBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateIndustryVideo(
  videoId: string,
  input: IndustryVideoInput
): Promise<void> {
  const path = `industryVideos/${videoId}`;
  const payload = normalizeIndustryVideoPayload(input);
  try {
    await updateDoc(doc(db, 'industryVideos', videoId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeIndustryVideo(
  videoId: string,
  existingVideoUrl?: string
): Promise<void> {
  const path = `industryVideos/${videoId}`;
  try {
    await deleteDoc(doc(db, 'industryVideos', videoId));
    if (existingVideoUrl && isUploadedMediaUri(existingVideoUrl)) {
      await deleteUploadedMediaAsset(existingVideoUrl).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================
// Football Match Highlights (/footballHighlights/{highlightId})
// YouTube Match Summaries & Goals for Smart TV Subscribers
// ============================================================
export interface FootballHighlightInput {
  title: string;
  homeTeam: string;
  awayTeam: string;
  score: string;
  competition: FootballCompetition;
  matchDate: string;
  youtubeUrl: string;
  thumbnailUrl?: string;
  notes: string;
  featured: boolean;
  isActive: boolean;
}

function normalizeFootballHighlightPayload(input: FootballHighlightInput) {
  const safeYoutubeUrl = input.youtubeUrl.trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.URL_MAX);
  const isUploaded = isUploadedMediaUri(safeYoutubeUrl);
  if (!safeYoutubeUrl || (!isUploaded && !SCHEMA_LIMITS.STREAM_URL_REGEX.test(safeYoutubeUrl))) {
    throw new Error(
      'Pega un enlace válido de YouTube, Google Drive, video directo (.mp4 / .m3u8) o sube un video desde tu dispositivo.'
    );
  }

  const videoId = isUploaded ? '' : extractYouTubeVideoId(safeYoutubeUrl) || '';

  const safeHome = input.homeTeam.trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.TEAM_MAX);
  const safeAway = input.awayTeam.trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.TEAM_MAX);
  const safeScore = input.score.trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.SCORE_MAX);
  const fallbackTitle =
    safeHome && safeAway
      ? `${safeHome} vs ${safeAway}${safeScore ? ` (${safeScore})` : ''}`
      : 'Resumen de Fútbol';
  const safeTitle = (input.title.trim() || fallbackTitle).slice(0, FOOTBALL_HIGHLIGHT_LIMITS.TITLE_MAX);
  const safeDate = input.matchDate.trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.DATE_MAX);
  const safeNotes = input.notes.trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.NOTES_MAX);

  const rawThumb = (input.thumbnailUrl || '').trim().slice(0, FOOTBALL_HIGHLIGHT_LIMITS.URL_MAX);
  const autoThumb = !isUploaded ? getYouTubePosterUrl(safeYoutubeUrl) || '' : '';
  const safeThumb =
    rawThumb &&
    (rawThumb.startsWith('/') ||
      SCHEMA_LIMITS.STREAM_URL_REGEX.test(rawThumb) ||
      isUploadedMediaUri(rawThumb))
      ? rawThumb
      : autoThumb;

  return {
    title: safeTitle,
    homeTeam: safeHome,
    awayTeam: safeAway,
    score: safeScore,
    competition: input.competition,
    matchDate: safeDate,
    youtubeUrl: safeYoutubeUrl,
    youtubeVideoId: videoId,
    thumbnailUrl: safeThumb,
    notes: safeNotes,
    featured: Boolean(input.featured),
    isActive: Boolean(input.isActive),
  };
}

export function subscribeFootballHighlights(
  isAdminView: boolean,
  onData: (highlights: FootballHighlight[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'footballHighlights';
  const q = isAdminView
    ? query(collection(db, path), limit(100))
    : query(collection(db, path), where('isActive', '==', true), limit(80));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: FootballHighlight[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const updatedAtVal = data.updatedAt as { toMillis?: () => number } | null | undefined;
          const updatedAtMs =
            typeof updatedAtVal?.toMillis === 'function' ? updatedAtVal.toMillis() : Date.now();
          const ytUrl = String(data.youtubeUrl || '');
          const ytId = String(data.youtubeVideoId || '') || extractYouTubeVideoId(ytUrl) || '';
          return {
            id: d.id,
            title: String(data.title || ''),
            homeTeam: String(data.homeTeam || ''),
            awayTeam: String(data.awayTeam || ''),
            score: String(data.score || ''),
            competition: (data.competition as FootballCompetition) || 'Otros Torneos',
            matchDate: String(data.matchDate || ''),
            youtubeUrl: ytUrl,
            youtubeVideoId: ytId,
            thumbnailUrl:
              String(data.thumbnailUrl || '') ||
              (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : ''),
            notes: String(data.notes || ''),
            featured: Boolean(data.featured),
            isActive: Boolean(data.isActive),
            createdBy: String(data.createdBy || ''),
            updatedAtMs,
          };
        })
        .sort((a, b) => {
          if (a.featured !== b.featured) return a.featured ? -1 : 1;
          return b.updatedAtMs - a.updatedAtMs;
        });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createFootballHighlight(input: FootballHighlightInput): Promise<string> {
  const adminUid = auth.currentUser?.uid;
  if (!adminUid) {
    throw new Error('Debes iniciar sesión como administrador.');
  }
  const id = sanitizeId(`fut_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `footballHighlights/${id}`;
  const payload = normalizeFootballHighlightPayload(input);
  try {
    await setDoc(doc(db, 'footballHighlights', id), {
      ...payload,
      createdBy: adminUid.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFootballHighlight(
  highlightId: string,
  input: FootballHighlightInput
): Promise<void> {
  const path = `footballHighlights/${highlightId}`;
  const payload = normalizeFootballHighlightPayload(input);
  try {
    await updateDoc(doc(db, 'footballHighlights', highlightId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFootballHighlight(
  highlightId: string,
  existingVideoUrl?: string
): Promise<void> {
  const path = `footballHighlights/${highlightId}`;
  try {
    await deleteDoc(doc(db, 'footballHighlights', highlightId));
    if (existingVideoUrl && isUploadedMediaUri(existingVideoUrl)) {
      await deleteUploadedMediaAsset(existingVideoUrl).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
