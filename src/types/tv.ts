export type ChannelCategory =
  | 'Noticias'
  | 'Latinos'
  | 'Deportes'
  | 'Novelas'
  | 'Cine'
  | 'Nacionales'
  | 'Documentales'
  | 'Infantil'
  | 'Musica'
  | 'Entretenimiento';

export type VideoQuality = 'SD' | 'HD' | 'FHD' | '4K';

export type PlanTier = 'Basico' | 'Familiar' | 'Fibra Plus';

export type SubscriberStatus = 'pending' | 'active' | 'suspended' | 'expired';

export const CHANNEL_CATEGORIES: ChannelCategory[] = [
  'Noticias',
  'Latinos',
  'Deportes',
  'Novelas',
  'Cine',
  'Nacionales',
  'Entretenimiento',
  'Documentales',
  'Infantil',
  'Musica',
];

export const PLAN_TIERS: PlanTier[] = ['Basico', 'Familiar', 'Fibra Plus'];

export const PLAN_RANK: Record<PlanTier, number> = {
  Basico: 1,
  Familiar: 2,
  'Fibra Plus': 3,
};

export const VIDEO_QUALITIES: VideoQuality[] = ['SD', 'HD', 'FHD', '4K'];

/**
 * Validation limits synchronized verbatim with firebase-blueprint.json
 */
export const SCHEMA_LIMITS = {
  CHANNEL_NAME_MAX: 64,
  STREAM_URL_MAX: 512,
  ARTWORK_URL_MAX: 512,
  PROGRAM_MAX: 96,
  SCHEDULE_MAX: 32,
  USERNAME_MIN: 3,
  USERNAME_MAX: 40,
  USERNAME_REGEX: /^[a-zA-Z0-9._-]+$/,
  FULL_NAME_MIN: 2,
  FULL_NAME_MAX: 80,
  CONTRACT_MIN: 3,
  CONTRACT_MAX: 32,
  CONTRACT_REGEX: /^[a-zA-Z0-9_-]+$/,
  STREAM_URL_REGEX: /^https?:\/\/.+/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
};

export interface Channel {
  id: string;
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

export interface Subscriber {
  id: string;
  username: string;
  authEmail: string;
  authUid: string;
  fullName: string;
  contractCode: string;
  plan: PlanTier;
  maxScreens: number;
  status: SubscriberStatus;
  expiresAt: string;
  authProvisioned: boolean;
  createdBy: string;
}

export type MovieGenre =
  | 'Accion'
  | 'Suspenso'
  | 'Terror'
  | 'Ciencia Ficcion'
  | 'Drama'
  | 'Comedia'
  | 'Animacion'
  | 'Documental'
  | 'Familia';

export const MOVIE_GENRES: MovieGenre[] = [
  'Accion',
  'Suspenso',
  'Terror',
  'Ciencia Ficcion',
  'Drama',
  'Comedia',
  'Animacion',
  'Documental',
  'Familia',
];

export interface Movie {
  id: string;
  title: string;
  genre: MovieGenre;
  year: number;
  durationMin: number;
  synopsis: string;
  streamUrl: string;
  posterUrl: string;
  quality: VideoQuality;
  minPlan: PlanTier;
  isActive: boolean;
}

export type BroadcastKind = 'ticker' | 'image_card' | 'video_spot';
export type BroadcastCategory = 'aviso' | 'publicidad' | 'urgente';
export type BroadcastPosition = 'right' | 'left' | 'bottom' | 'top';

export interface BroadcastMessage {
  id: string;
  kind: BroadcastKind;
  category: BroadcastCategory;
  sponsorName: string;
  title: string;
  message: string;
  contactInfo: string;
  mediaUrl: string;
  position: BroadcastPosition;
  durationSec: number;
  isActive: boolean;
  broadcastNonce: number;
  createdBy: string;
  updatedAtMs: number;
}

export const BROADCAST_LIMITS = {
  SPONSOR_MAX: 60,
  TITLE_MAX: 80,
  MESSAGE_MAX: 280,
  CONTACT_MAX: 80,
  MEDIA_URL_MAX: 512,
  DURATION_MIN: 5,
  DURATION_MAX: 300,
} as const;

export interface WatchHistoryItem {
  channelId: string;
  channelName: string;
  channelNumber: number;
  watchedAt: number;
}

export interface ViewerSession {
  mode: 'firebase' | 'demo';
  uid: string;
  username: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  emailVerified: boolean;
  plan: PlanTier;
  contractCode: string;
  maxScreens: number;
  status: SubscriberStatus;
  expiresAt: string;
}
