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

export type MovieLanguage = 'Español' | 'Inglés' | 'Subtitulada' | 'Otro idioma';

export const MOVIE_LANGUAGES: MovieLanguage[] = [
  'Español',
  'Inglés',
  'Subtitulada',
  'Otro idioma',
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
  language?: MovieLanguage;
  subtitleUrl?: string;
  quality: VideoQuality;
  minPlan: PlanTier;
  isActive: boolean;
}

export type BroadcastKind = 'ticker' | 'image_card' | 'video_spot';
export type BroadcastCategory = 'aviso' | 'publicidad' | 'urgente';
export type BroadcastPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'right'
  | 'left'
  | 'bottom'
  | 'top';
export type BroadcastScheduleMode = 'manual' | 'daily_times' | 'interval';

export interface BroadcastMessage {
  id: string;
  kind: BroadcastKind;
  category: BroadcastCategory;
  sponsorName: string;
  title: string;
  message: string;
  contactInfo: string;
  whatsappNumber: string;
  mediaUrl: string;
  position: BroadcastPosition;
  durationSec: number;
  scheduleMode: BroadcastScheduleMode;
  scheduleTimes: string[];
  repeatEveryMin: number;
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
  WHATSAPP_MAX: 24,
  MEDIA_URL_MAX: 512,
  DURATION_MIN: 5,
  DURATION_MAX: 300,
  MAX_DAILY_TIMES: 6,
  TIME_REGEX: /^([01]\d|2[0-3]):[0-5]\d$/,
  REPEAT_MIN: 15,
  REPEAT_MAX: 720,
} as const;

export type RadioGenre =
  | 'Llanera'
  | 'Portuguesa FM'
  | 'Noticias'
  | 'Romantica'
  | 'Tropical'
  | 'Variada';

export const RADIO_GENRES: RadioGenre[] = [
  'Llanera',
  'Portuguesa FM',
  'Noticias',
  'Romantica',
  'Tropical',
  'Variada',
];

export interface RadioStation {
  id: string;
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

export const RADIO_LIMITS = {
  NAME_MAX: 64,
  FREQUENCY_MAX: 24,
  CITY_MAX: 64,
  TAGLINE_MAX: 120,
  URL_MAX: 512,
} as const;

export type EventCategory =
  | 'Deportes'
  | 'Fiestas Patronales'
  | 'Toros Coleados'
  | 'Comunidad'
  | 'Musica en Vivo'
  | 'Escolar';

export type EventPlatform = 'youtube' | 'facebook' | 'tiktok' | 'instagram' | 'direct';
export type EventStatus = 'live' | 'upcoming' | 'replay';

export const EVENT_CATEGORIES: EventCategory[] = [
  'Deportes',
  'Fiestas Patronales',
  'Toros Coleados',
  'Comunidad',
  'Musica en Vivo',
  'Escolar',
];

export const MAJAGUAS_COMMUNITIES: string[] = [
  'Las Majaguas',
  'Central Las Majaguas',
  'La Esperanza',
  'Tocuyano',
  'Santa Fe',
  'Apiza',
  'Masato',
  'Algarrobito',
  'Quebrada Honda',
  'Agua Blanca',
  'San Rafael de Onoto',
  'Acarigua / Araure',
  'Guanare',
];

export interface CommunityEvent {
  id: string;
  title: string;
  community: string;
  category: EventCategory;
  description: string;
  streamUrl: string;
  platform: EventPlatform;
  coverUrl: string;
  eventDate: string;
  status: EventStatus;
  isActive: boolean;
  createdBy: string;
  updatedAtMs: number;
}

export const EVENT_LIMITS = {
  TITLE_MAX: 90,
  COMMUNITY_MAX: 64,
  DESCRIPTION_MAX: 260,
  DATE_MAX: 40,
  URL_MAX: 512,
} as const;

export type CompanyVideoCategory =
  | 'Conexiones'
  | 'Trabajos'
  | 'Informativos'
  | 'Promociones'
  | 'Tutoriales';

export type CompanyVideoSource = 'uploaded' | 'direct' | 'youtube' | 'facebook' | 'tiktok' | 'instagram';

export const COMPANY_VIDEO_CATEGORIES: CompanyVideoCategory[] = [
  'Conexiones',
  'Trabajos',
  'Informativos',
  'Promociones',
  'Tutoriales',
];

export interface CompanyVideo {
  id: string;
  title: string;
  category: CompanyVideoCategory;
  description: string;
  sector: string;
  videoUrl: string;
  sourceType: CompanyVideoSource;
  coverUrl: string;
  sortOrder: number;
  isActive: boolean;
  createdBy: string;
  updatedAtMs: number;
}

export const COMPANY_VIDEO_LIMITS = {
  TITLE_MAX: 90,
  SECTOR_MAX: 64,
  DESCRIPTION_MAX: 300,
  URL_MAX: 512,
} as const;

export type IndustryVideoCategory =
  | 'Proceso Productivo'
  | 'Informativos'
  | 'Calidad y Seguridad'
  | 'Maquinaria'
  | 'Comunidad'
  | 'Capacitacion';

export const INDUSTRY_VIDEO_CATEGORIES: IndustryVideoCategory[] = [
  'Proceso Productivo',
  'Informativos',
  'Calidad y Seguridad',
  'Maquinaria',
  'Comunidad',
  'Capacitacion',
];

export interface IndustryVideo {
  id: string;
  title: string;
  category: IndustryVideoCategory;
  description: string;
  area: string;
  videoUrl: string;
  sourceType: CompanyVideoSource;
  coverUrl: string;
  sortOrder: number;
  isActive: boolean;
  createdBy: string;
  updatedAtMs: number;
}

export const INDUSTRY_VIDEO_LIMITS = {
  TITLE_MAX: 90,
  AREA_MAX: 64,
  DESCRIPTION_MAX: 300,
  URL_MAX: 512,
} as const;

export type FootballCompetition =
  | 'Liga FUTVE'
  | 'Champions League'
  | 'LaLiga'
  | 'Premier League'
  | 'Serie A'
  | 'Copa Libertadores'
  | 'Eliminatorias / Selecciones'
  | 'Mundial'
  | 'Fútbol Local / Majaguas'
  | 'Otros Torneos';

export const FOOTBALL_COMPETITIONS: FootballCompetition[] = [
  'Liga FUTVE',
  'Champions League',
  'LaLiga',
  'Premier League',
  'Serie A',
  'Copa Libertadores',
  'Eliminatorias / Selecciones',
  'Mundial',
  'Fútbol Local / Majaguas',
  'Otros Torneos',
];

export interface FootballHighlight {
  id: string;
  title: string;
  homeTeam: string;
  awayTeam: string;
  score: string;
  competition: FootballCompetition;
  matchDate: string;
  youtubeUrl: string;
  youtubeVideoId: string;
  thumbnailUrl: string;
  notes: string;
  featured: boolean;
  isActive: boolean;
  createdBy: string;
  updatedAtMs: number;
}

export const FOOTBALL_HIGHLIGHT_LIMITS = {
  TITLE_MAX: 100,
  TEAM_MAX: 40,
  SCORE_MAX: 16,
  DATE_MAX: 32,
  URL_MAX: 512,
  NOTES_MAX: 280,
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
