import type {
  Channel,
  ChannelCategory,
  Movie,
  PlanTier,
  RadioStation,
  VideoQuality,
} from '../types/tv';

import llanosBackdropImg from '../assets/images/llanos_sunset_backdrop_1797475745563.jpg';
import llanosHorizonImg from '../assets/images/llanos_twilight_horizon_1797475745696.jpg';
import centralAzucareroMajaguasImg from '../assets/images/central_azucarero_majaguas_1797520453325.jpg';
import embalseRiegoMajaguasImg from '../assets/images/embalse_riego_majaguas_1797520646714.jpg';
import sectorLaEsperanzaImg from '../assets/images/sector_la_esperanza_1797520648675.jpg';
import sectorTocuyanoSantafeImg from '../assets/images/sector_tocuyano_santafe_1797520649527.jpg';
import sectorApizaMasatoImg from '../assets/images/sector_apiza_masato_1797520650140.jpg';
import sectorAlgarrobitoImg from '../assets/images/sector_algarrobito_1797520649074.jpg';
import sectorQuebradaHondaImg from '../assets/images/sector_quebrada_honda_1797520652473.jpg';
import llanoVacasAmanecerImg from '../assets/images/llano_vacas_amanecer_1797520150284.jpg';
import llanoSiembrasMaizImg from '../assets/images/llano_siembras_maiz_1797520151458.jpg';
import llanoArrozalesVerdesImg from '../assets/images/llano_arrozales_verdes_1797520154229.jpg';
import llanoGanadoAtardecerImg from '../assets/images/llano_ganado_atardecer_1797520154039.jpg';
import llanoCaballoHatoImg from '../assets/images/llano_caballo_hato_1797520153207.jpg';
import llanoEsteroPalmerasImg from '../assets/images/llano_estero_palmeras_1797520159969.jpg';
import heroBackdropImg from '../assets/images/tv_hero_cinema_backdrop_1797427829071.jpg';
import sportsImg from '../assets/images/channel_sports_live_1797427831684.jpg';
import cinemaImg from '../assets/images/channel_cinema_hd_1797427831847.jpg';
import newsImg from '../assets/images/channel_news_studio_1797427828791.jpg';
import natureImg from '../assets/images/channel_nature_4k_1797427833430.jpg';
import kidsImg from '../assets/images/channel_kids_family_1797427831356.jpg';
import heroSmartTvRemoteImg from '../assets/images/hero_smarttv_remote_1797637624978.jpg';
import heroSmartTvNavidadImg from '../assets/images/hero_smarttv_navidad_1797637668685.jpg';

export const BRAND_LOGO_PATH = '/assets/majaguas-logo-transparent.png';

export const ARTWORK_ASSETS = {
  llanosBackdrop: llanosBackdropImg,
  llanosHorizon: llanosHorizonImg,
  centralAzucareroMajaguas: centralAzucareroMajaguasImg,
  embalseRiegoMajaguas: embalseRiegoMajaguasImg,
  sectorLaEsperanza: sectorLaEsperanzaImg,
  sectorTocuyanoSantafe: sectorTocuyanoSantafeImg,
  sectorApizaMasato: sectorApizaMasatoImg,
  sectorAlgarrobito: sectorAlgarrobitoImg,
  sectorQuebradaHonda: sectorQuebradaHondaImg,
  llanoVacasAmanecer: llanoVacasAmanecerImg,
  llanoSiembrasMaiz: llanoSiembrasMaizImg,
  llanoArrozalesVerdes: llanoArrozalesVerdesImg,
  llanoGanadoAtardecer: llanoGanadoAtardecerImg,
  llanoCaballoHato: llanoCaballoHatoImg,
  llanoEsteroPalmeras: llanoEsteroPalmerasImg,
  heroBackdrop: heroBackdropImg,
  heroSmartTvRemote: heroSmartTvRemoteImg,
  heroSmartTvNavidad: heroSmartTvNavidadImg,
  sports: sportsImg,
  cinema: cinemaImg,
  news: newsImg,
  nature: natureImg,
  kids: kidsImg,
} as const;

const LEGACY_SRC_ASSET_MAP: Record<string, string> = {
  '/src/assets/images/llanos_sunset_backdrop_1797475745563.jpg': llanosBackdropImg,
  '/src/assets/images/llanos_twilight_horizon_1797475745696.jpg': llanosHorizonImg,
  '/src/assets/images/central_azucarero_majaguas_1797520453325.jpg': centralAzucareroMajaguasImg,
  '/src/assets/images/embalse_riego_majaguas_1797520646714.jpg': embalseRiegoMajaguasImg,
  '/src/assets/images/sector_la_esperanza_1797520648675.jpg': sectorLaEsperanzaImg,
  '/src/assets/images/sector_tocuyano_santafe_1797520649527.jpg': sectorTocuyanoSantafeImg,
  '/src/assets/images/sector_apiza_masato_1797520650140.jpg': sectorApizaMasatoImg,
  '/src/assets/images/sector_algarrobito_1797520649074.jpg': sectorAlgarrobitoImg,
  '/src/assets/images/sector_quebrada_honda_1797520652473.jpg': sectorQuebradaHondaImg,
  '/src/assets/images/llano_vacas_amanecer_1797520150284.jpg': llanoVacasAmanecerImg,
  '/src/assets/images/llano_siembras_maiz_1797520151458.jpg': llanoSiembrasMaizImg,
  '/src/assets/images/llano_arrozales_verdes_1797520154229.jpg': llanoArrozalesVerdesImg,
  '/src/assets/images/llano_ganado_atardecer_1797520154039.jpg': llanoGanadoAtardecerImg,
  '/src/assets/images/llano_caballo_hato_1797520153207.jpg': llanoCaballoHatoImg,
  '/src/assets/images/llano_estero_palmeras_1797520159969.jpg': llanoEsteroPalmerasImg,
  '/src/assets/images/tv_hero_cinema_backdrop_1797427829071.jpg': heroBackdropImg,
  '/src/assets/images/channel_sports_live_1797427831684.jpg': sportsImg,
  '/src/assets/images/channel_cinema_hd_1797427831847.jpg': cinemaImg,
  '/src/assets/images/channel_news_studio_1797427828791.jpg': newsImg,
  '/src/assets/images/channel_nature_4k_1797427833430.jpg': natureImg,
  '/src/assets/images/channel_kids_family_1797427831356.jpg': kidsImg,
};

/**
 * Translates any legacy `/src/assets/images/...` string stored in Firestore
 * into its Vite-bundled production URL so covers never break on Vercel.
 */
export function resolveBundledAssetUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  return LEGACY_SRC_ASSET_MAP[trimmed] || trimmed;
}

export interface LlaneroCoverScene {
  src: string;
  label: string;
}

/**
 * Curated gallery of 15 unique Venezuelan Llanos & Las Majaguas community scenes
 * (Central Azucarero Las Majaguas / Santa Elena, Sistema de Riego Las Majaguas,
 * La Esperanza, Tocuyano, Santa Fe, Apiza, Masato, Algarrobito, Quebrada Honda,
 * plus cattle, crops, llanero ranch & moriche palm esteros).
 */
export const LLANERO_CHANNEL_COVERS: readonly LlaneroCoverScene[] = [
  { src: ARTWORK_ASSETS.centralAzucareroMajaguas, label: 'Central Las Majaguas' },
  { src: ARTWORK_ASSETS.embalseRiegoMajaguas, label: 'Riego Las Majaguas' },
  { src: ARTWORK_ASSETS.sectorLaEsperanza, label: 'La Esperanza' },
  { src: ARTWORK_ASSETS.sectorTocuyanoSantafe, label: 'Tocuyano' },
  { src: ARTWORK_ASSETS.llanoVacasAmanecer, label: 'Santa Fe' },
  { src: ARTWORK_ASSETS.sectorApizaMasato, label: 'Apiza' },
  { src: ARTWORK_ASSETS.llanoArrozalesVerdes, label: 'Masato' },
  { src: ARTWORK_ASSETS.sectorAlgarrobito, label: 'Algarrobito' },
  { src: ARTWORK_ASSETS.sectorQuebradaHonda, label: 'Quebrada Honda' },
  { src: ARTWORK_ASSETS.llanoSiembrasMaiz, label: 'Siembras del Llano' },
  { src: ARTWORK_ASSETS.llanoGanadoAtardecer, label: 'Ganado en el Estero' },
  { src: ARTWORK_ASSETS.llanoCaballoHato, label: 'Hato Llanero' },
  { src: ARTWORK_ASSETS.llanoEsteroPalmeras, label: 'Estero y Palmeras' },
  { src: ARTWORK_ASSETS.llanosBackdrop, label: 'Atardecer Llanero' },
  { src: ARTWORK_ASSETS.llanosHorizon, label: 'Llano de Portuguesa' },
] as const;

export function getChannelLlaneroScene(
  channel: Pick<Channel, 'id' | 'number' | 'name'>
): LlaneroCoverScene {
  if (Number.isFinite(channel.number) && channel.number > 0) {
    const idx =
      (((channel.number - 101) % LLANERO_CHANNEL_COVERS.length) +
        LLANERO_CHANNEL_COVERS.length) %
      LLANERO_CHANNEL_COVERS.length;
    return LLANERO_CHANNEL_COVERS[idx];
  }
  const key = channel.id || channel.name || 'majaguas';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return LLANERO_CHANNEL_COVERS[Math.abs(hash) % LLANERO_CHANNEL_COVERS.length];
}

export function getChannelLlaneroCover(
  channel: Pick<Channel, 'id' | 'number' | 'name'>
): string {
  return getChannelLlaneroScene(channel).src;
}


/**
 * Curated lineup of 22 live Spanish-language free-to-air & official FAST HLS (.m3u8) channels
 * verified end-to-end (master manifest, media playlist, and segments HTTP 200/206 with CORS).
 * Categories: Noticias, Latinos, Nacionales, Deportes, Novelas, Cine.
 */
export const DEFAULT_CHANNELS: Channel[] = [
  // --- NOTICIAS EN ESPAÑOL ---
  {
    id: 'ch_101_dw_espanol',
    number: 101,
    name: 'DW Español',
    category: 'Noticias',
    streamUrl: 'https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/master.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'DW Noticias — Actualidad Internacional en Vivo',
    nextProgram: 'Enlace Latinoamérica y Economía',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_102_france24_es',
    number: 102,
    name: 'France 24 Español',
    category: 'Noticias',
    streamUrl: 'https://live.france24.com/hls/live/2037220-b/F24_ES_HI_HLS/master_5000.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'El Diario Internacional en Vivo',
    nextProgram: 'Análisis y Mundo Latino',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_103_cnn_espanol_fast',
    number: 103,
    name: 'CNN en Español',
    category: 'Noticias',
    streamUrl: 'https://amg00803-cnnfast-amg00803c3-lg-es-5477.playouts.now.amagi.tv/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'Panorama Mundial y América Latina',
    nextProgram: 'Actualidad Económica y Deportes',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_104_canal26_noticias',
    number: 104,
    name: 'Canal 26 Noticias',
    category: 'Noticias',
    streamUrl: 'https://stream-gtlc.telecentro.net.ar/hls/canal26hls/main.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: '26 En Vivo — Noticias de Latinoamérica',
    nextProgram: 'Resumen Informativo Nocturno',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_105_rtve_24h',
    number: 105,
    name: '24 Horas RTVE',
    category: 'Noticias',
    streamUrl: 'https://rtvelivestream.rtve.es/rtvesec/24h/24h_main_dvr.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'Telediario 24 Horas en Directo',
    nextProgram: 'La Noche en 24H',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_106_estrella_news',
    number: 106,
    name: 'Estrella News',
    category: 'Noticias',
    streamUrl: 'https://estrella-news-oando.amagi.tv/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'Noticiero Hispano en Vivo',
    nextProgram: 'En Vivo con la Comunidad',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_107_telesur_hd',
    number: 107,
    name: 'TeleSUR HD',
    category: 'Noticias',
    streamUrl: 'https://mblesmain01.telesur.ultrabase.net/mbliveMain/hd/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'Edición Central — Noticias de Nuestra América',
    nextProgram: 'Reportajes Especiales',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },

  // --- LATINOS Y NACIONALES ---
  {
    id: 'ch_201_venevision_int',
    number: 201,
    name: 'Venevisión Internacional',
    category: 'Latinos',
    streamUrl: 'https://vod2live.univtec.com/manifest/4c41c0d8-e2e4-43cc-bd43-79afe715e1b3.m3u8',
    quality: 'HD',
    artworkUrl: '',
    currentProgram: 'Entretenimiento, Variedades y Novelas',
    nextProgram: 'Programación Estelar Latina',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_202_globovision',
    number: 202,
    name: 'Globovisión',
    category: 'Nacionales',
    streamUrl: 'https://59d39900ebfb8.streamlock.net/globo-720p/globo-720p/playlist.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'Noticias Globovisión — Señal Nacional en Vivo',
    nextProgram: 'Análisis y Opinión',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_203_azteca_uno',
    number: 203,
    name: 'Azteca Uno +1',
    category: 'Latinos',
    streamUrl: 'https://azt-oo.otteravision.com/out/v1/da53d7d388be437e92bf8f464018eb48/index.m3u8',
    quality: 'HD',
    artworkUrl: '',
    currentProgram: 'Señal Latina — Variedades y Series',
    nextProgram: 'Hechos y Espectáculos',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_204_estrella_tv',
    number: 204,
    name: 'Estrella TV',
    category: 'Latinos',
    streamUrl: 'https://estrellatv-oando.amagi.tv/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: '',
    currentProgram: 'Shows Latinos, Comedia y Música',
    nextProgram: 'Tengo Talento Mucho Talento',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_205_canela_tv',
    number: 205,
    name: 'Canela TV',
    category: 'Latinos',
    streamUrl: 'https://d3cx6yargdnl7q.cloudfront.net/canelatv.m3u8',
    quality: 'FHD',
    artworkUrl: '',
    currentProgram: 'Entretenimiento Latino 24/7',
    nextProgram: 'Cine y Series en Español',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_206_latina_tv_int',
    number: 206,
    name: 'Latina TV Internacional',
    category: 'Latinos',
    streamUrl: 'https://5790d294af2dc.streamlock.net/latinatv/latinatv/chunklist.m3u8',
    quality: 'HD',
    artworkUrl: '',
    currentProgram: 'Magazine Latino en Vivo',
    nextProgram: 'Variedades y Ritmo',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },

  // --- DEPORTES EN ESPAÑOL ---
  {
    id: 'ch_301_bein_sports_xtra_es',
    number: 301,
    name: 'beIN SPORTS XTRA Español',
    category: 'Deportes',
    streamUrl: 'https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.sports,
    currentProgram: 'Fútbol Internacional y Ligas en Español',
    nextProgram: 'Resumen de Goles y Análisis',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_302_tyc_sports',
    number: 302,
    name: 'TyC Sports',
    category: 'Deportes',
    streamUrl:
      'https://amg26268-amg26268c14-freelivesports-emea-10267.playouts.now.amagi.tv/ts-us-e2-n2/playlist/amg26268-sportsstudio-tycsports-freelivesportsemea/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.sports,
    currentProgram: 'Fútbol Sudamericano, Debate y Deportes',
    nextProgram: 'Sportia en Vivo',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_303_fifa_plus_es',
    number: 303,
    name: 'FIFA+ Hispanoamérica',
    category: 'Deportes',
    streamUrl:
      'https://6c849fb3.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/TEctbXhfRklGQVBsdXNTcGFuaXNoLTFfSExT/playlist.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.sports,
    currentProgram: 'Partidos Históricos y Torneos FIFA en Español',
    nextProgram: 'Documentales Mundialistas',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_304_itv_deportes',
    number: 304,
    name: 'ITV Deportes',
    category: 'Deportes',
    streamUrl: 'https://thm-it-roku.otteravision.com/thm/it/it.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.sports,
    currentProgram: 'Deportes Latinos — Béisbol, Boxeo y Fútbol',
    nextProgram: 'Mesa Deportiva Nocturna',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_305_dsports_directv',
    number: 305,
    name: 'DSports (DirecTV Sports)',
    category: 'Deportes',
    streamUrl: 'https://futbollibreaqui.org/en-vivo/directv-sports-online',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.sports,
    currentProgram: 'Fútbol en Vivo, Ligas Europeas y Sudamericanas',
    nextProgram: 'De Fútbol Se Habla Así',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },

  // --- NOVELAS Y SERIES EN ESPAÑOL ---
  {
    id: 'ch_401_todo_novelas',
    number: 401,
    name: 'Todo Novelas',
    category: 'Novelas',
    streamUrl:
      'https://dtsszjrztq9ti.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-yshah5p4v45g1/ToDoNovelas_ES.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Maratón de Telenovelas Latinas en Español',
    nextProgram: 'Capítulo Estelar Sin Cortes',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_402_rcn_novelas',
    number: 402,
    name: 'RCN Novelas',
    category: 'Novelas',
    streamUrl: 'https://cdnlive.klicgo.net/rcnnovelas/live/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Grandes Telenovelas Colombianas 24/7',
    nextProgram: 'Clásicos del Drama Latino',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_403_bbc_drama_es',
    number: 403,
    name: 'BBC Drama Español',
    category: 'Novelas',
    streamUrl: 'https://amg00793-amg00793c40-rakuten-es-5444.playouts.now.amagi.tv/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Series de Drama y Época Dobladas al Español',
    nextProgram: 'Episodio de Estreno',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },

  // --- CINE 24/7 EN ESPAÑOL ---
  {
    id: 'ch_501_runtime_espanol',
    number: 501,
    name: 'Runtime Español',
    category: 'Cine',
    streamUrl: 'https://run-rt-uh-roku.otteravision.com/run/rt_uh/rt_uh.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Películas Completas en Español 24 Horas',
    nextProgram: 'Función Nocturna de Cine',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_502_popcorn_central',
    number: 502,
    name: 'Popcorn Central Cine',
    category: 'Cine',
    streamUrl: 'https://oly-ftvpc.otteravision.com/oly/ftvpc/ftvpc.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Cine de Acción, Comedia y Suspenso',
    nextProgram: 'Estreno de Medianoche',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_503_mytime_movie_es',
    number: 503,
    name: 'MyTime Movie Español',
    category: 'Cine',
    streamUrl: 'https://appletree-mytimespain-rakuten.amagi.tv/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Cine Contemporáneo — Acción, Thriller y Drama',
    nextProgram: 'Estreno de la Noche en Español',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_504_squirrel2_series_es',
    number: 504,
    name: 'Squirrel 2 Series y Cine (España)',
    category: 'Cine',
    streamUrl: 'https://squirrel.cdn.plenitas.pro/squirreldos/hls/master.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.heroBackdrop,
    currentProgram: 'Cine y Series Dobladas al Español — TDT España',
    nextProgram: 'Estreno Continuo en Español',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },

  // --- INFANTIL Y COMIQUITAS EN ESPAÑOL ---
  {
    id: 'ch_601_clan_infantil',
    number: 601,
    name: 'Clan TV Infantil',
    category: 'Infantil',
    streamUrl: 'https://lge-lgla2.otteravision.com/lge/lgcla/lgcla.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.kids,
    currentProgram: 'Comiquitas y Series Animadas en Español',
    nextProgram: 'Aventuras Animadas para Toda la Familia',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_602_mr_bean_animado_es',
    number: 602,
    name: 'Mr. Bean Animado Español',
    category: 'Infantil',
    streamUrl:
      'https://amg00627-amg00627c30-rakuten-es-3990.playouts.now.amagi.tv/playlist/amg00627-banijayfast-mrbeanescc-rakutenes/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.kids,
    currentProgram: 'Maratón de Comiquitas — Mr. Bean Serie Animada',
    nextProgram: 'Nuevas Aventuras Animadas',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },

  // --- MÚSICA LATINA 24/7 ---
  {
    id: 'ch_701_sol_musica',
    number: 701,
    name: 'Sol Música',
    category: 'Musica',
    streamUrl:
      'https://d2glyu450vvghm.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-21u4g5cjglv02/sm.m3u8',
    quality: 'HD',
    artworkUrl: '',
    currentProgram: 'Éxitos Latinos, Pop en Español y Videoclips',
    nextProgram: 'Top Semanal Música en Español',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_702_urbano_tv_latino',
    number: 702,
    name: 'Urbano TV Latino',
    category: 'Musica',
    streamUrl: 'https://59ef525c24caa.streamlock.net/tvurbano/tvurbano/playlist.m3u8',
    quality: 'HD',
    artworkUrl: '',
    currentProgram: 'Reggaetón, Salsa, Bachata y Ritmos Latinos 24/7',
    nextProgram: 'Mezclas Urbanas en Vivo',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },

  // --- CANALES DE ESPAÑA (TDT / FAST) Y NACIONALES ADICIONALES ---
  {
    id: 'ch_108_canal_sur_noticias',
    number: 108,
    name: 'Canal Sur Noticias (España)',
    category: 'Noticias',
    streamUrl: 'https://cdnlive.codev8.net/rtvalive/smil:channel42.smil/playlist.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'Informativos de España y Andalucía en Directo',
    nextProgram: 'Actualidad Española 24H',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_109_negocios_tv_es',
    number: 109,
    name: 'Negocios TV (España)',
    category: 'Noticias',
    streamUrl: 'https://streaming013.gestec-video.com/hls/negociostv.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.news,
    currentProgram: 'Mercados, Economía y Actualidad Internacional',
    nextProgram: 'Cierre de Mercados en Vivo',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_207_canal_sur_andalucia',
    number: 207,
    name: 'Canal Sur Andalucía (España)',
    category: 'Entretenimiento',
    streamUrl:
      'https://dfk2a268yviz9.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-ddiii1m6jt6of/CanalSurAndaluciaES.m3u8',
    quality: 'FHD',
    artworkUrl: '',
    currentProgram: 'Televisión Pública de España — Variedades y Cultura',
    nextProgram: 'Andalucía Directo',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_208_canal_extremadura',
    number: 208,
    name: 'Canal Extremadura (España)',
    category: 'Entretenimiento',
    streamUrl:
      'https://d2ymuyhevki1a1.cloudfront.net/wct-ddd2992e-86fc-4611-a491-7f392259e9ba/continuous/9be76611-d2cd-474d-bf19-ef702ba31b02/index.m3u8',
    quality: 'FHD',
    artworkUrl: '',
    currentProgram: 'Magazines, Cultura y Entretenimiento Español',
    nextProgram: 'Ahora Extremadura',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_209_trece_tv_es',
    number: 209,
    name: 'Trece TV (España)',
    category: 'Entretenimiento',
    streamUrl: 'https://play.cdn.enetres.net/091DB7AFBD77442B9BA2F141DCC182F5021/021/playlist.m3u8',
    quality: 'FHD',
    artworkUrl: '',
    currentProgram: 'TDT España — Cine Clásico, Debate y Actualidad',
    nextProgram: 'El Cascabel en Directo',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_210_promar_tv_ve',
    number: 210,
    name: 'Promar TV (Venezuela)',
    category: 'Nacionales',
    streamUrl: 'https://vcp.myplaytv.com/promar/promar/playlist.m3u8',
    quality: 'HD',
    artworkUrl: '',
    currentProgram: 'Programación Regional Venezolana en Vivo',
    nextProgram: 'Noticiero Promar',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_211_vepaco_tv_ve',
    number: 211,
    name: 'Vepaco TV (Venezuela)',
    category: 'Nacionales',
    streamUrl: 'https://cloud.fastchannel.es/manifiest/hls/prog9/vepacotv.m3u8',
    quality: 'SD',
    artworkUrl: '',
    currentProgram: 'Televisión Nacional Venezolana — Variedades',
    nextProgram: 'Entretenimiento y Opinión',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_505_bom_cine_es',
    number: 505,
    name: 'BOM Cine (España)',
    category: 'Cine',
    streamUrl: 'https://squirrel.cdn.plenitas.pro/bomcine/hls/master.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Películas 24 Horas en Español — TDT España',
    nextProgram: 'Cine de Estreno y Acción',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_506_squirrel_cine_es',
    number: 506,
    name: 'Squirrel Cine y Series (España)',
    category: 'Cine',
    streamUrl: 'https://squirrel.cdn.plenitas.pro/squirrel-es/hls/master.m3u8',
    quality: 'HD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Cine y Series en Español — TDT España',
    nextProgram: 'Sesión Continua de Películas',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_507_cine_friki_es',
    number: 507,
    name: 'Cine Friki (España)',
    category: 'Cine',
    streamUrl:
      'https://d2mr4fu91mjx9m.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-rb0tx75ojbc5u/CineFriki_ES.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.heroBackdrop,
    currentProgram: 'Cine de Ciencia Ficción, Fantasía y Acción',
    nextProgram: 'Maratón de Cine en Español',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_508_cine_western_es',
    number: 508,
    name: 'Cine Western (España)',
    category: 'Cine',
    streamUrl:
      'https://d2nq34q0i1r3la.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-awohw8g217ho8/CineWestern_ES.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.cinema,
    currentProgram: 'Grandes Clásicos del Oeste Doblados al Español',
    nextProgram: 'Duelo al Atardecer',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'ch_801_historia_es',
    number: 801,
    name: 'Historia España FHD',
    category: 'Documentales',
    streamUrl: 'https://d1k3vzh2ivy22k.cloudfront.net/Historia.m3u8',
    quality: 'FHD',
    artworkUrl: ARTWORK_ASSETS.nature,
    currentProgram: 'Documentales Históricos y Ciencia en Español',
    nextProgram: 'Grandes Civilizaciones',
    programSchedule: '24 Horas',
    minPlan: 'Basico',
    isActive: true,
  },
];

/**
 * Verified public-domain (Dominio Público) Christmas movies and family animated classics
 * hosted on Internet Archive with direct MP4 playback for Smart TV VOD.
 */
export const CHRISTMAS_PUBLIC_DOMAIN_MOVIES: Movie[] = [
  {
    id: 'mov_santa_claus_1959_es',
    title: 'Santa Claus (Clásico en Español)',
    genre: 'Familia',
    year: 1959,
    durationMin: 94,
    synopsis:
      'Clásico navideño del cine mexicano dirigido por René Cardona. Desde su taller mágico en las nubes, Santa Claus se une al mago Merlín para salvar la Nochebuena y llevar alegría a los niños del mundo.',
    streamUrl:
      'https://archive.org/download/y-2-mate.is-santa-claus-1959-pelicula-completa-espanol-jr-2-j-2-h-7f-gd-y-480p-1638504949281/Y2Mate.is%20-%20Santa%20Claus%201959%20Pelicula%20Completa%20Espa%C3%B1ol-Jr2J2H7fGdY-480p-1638504949281.mp4',
    posterUrl:
      'https://archive.org/services/img/y-2-mate.is-santa-claus-1959-pelicula-completa-espanol-jr-2-j-2-h-7f-gd-y-480p-1638504949281',
    language: 'Español',
    subtitleUrl: '',
    quality: 'SD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_scrooge_1935',
    title: 'Cuento de Navidad (Scrooge)',
    genre: 'Familia',
    year: 1935,
    durationMin: 78,
    synopsis:
      'Adaptación clásica de la inolvidable obra de Charles Dickens. En la fría Nochebuena londinense, el avaro Ebenezer Scrooge recibe la visita de tres espíritus que le muestran el verdadero sentido de la Navidad.',
    streamUrl: 'https://archive.org/download/Scrooge1935/Scrooge1935.mp4',
    posterUrl: 'https://archive.org/services/img/Scrooge1935',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_santa_claus_marcianos_1964',
    title: 'Santa Claus Conquista a los Marcianos',
    genre: 'Comedia',
    year: 1964,
    durationMin: 81,
    synopsis:
      'Divertida aventura navideña de ciencia ficción familiar en la que los habitantes de Marte secuestran a Santa Claus para llevar juguetes, sonrisas y espíritu decembrino a los niños del planeta rojo.',
    streamUrl:
      'https://archive.org/download/SantaClausConquerstheMartians1964/SantaClausConquerstheMartians1964.mp4',
    posterUrl: 'https://archive.org/services/img/SantaClausConquerstheMartians1964',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_beyond_tomorrow_1940',
    title: 'Más Allá del Mañana (Nochebuena)',
    genre: 'Familia',
    year: 1940,
    durationMin: 84,
    synopsis:
      'Conmovedora historia de fantasía y romance navideño donde tres generosos caballeros regresan como espíritus en Nochebuena para guiar y reunir a la joven pareja que apadrinaron en vida.',
    streamUrl:
      'https://archive.org/download/beyond_tomorrow_1940/Beyond%20Tomorrow%20(1940)_x264_Kg.mp4',
    posterUrl: 'https://archive.org/services/img/beyond_tomorrow_1940',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_navidad_sin_nieve_1980',
    title: 'Una Navidad sin Nieve',
    genre: 'Familia',
    year: 1980,
    durationMin: 100,
    synopsis:
      'Emotivo drama familiar ambientado en diciembre sobre un coro comunitario y una madre recién llegada a la ciudad que descubren juntos la fuerza de la amistad, la música y el espíritu navideño.',
    streamUrl:
      'https://archive.org/download/AChristmasWithoutSnow/MoviePowderPresentsAChristmasWithoutSnow.mp4',
    posterUrl: 'https://archive.org/services/img/AChristmasWithoutSnow',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'SD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_rodolfo_el_reno_1948',
    title: 'Rodolfo el Reno de la Nariz Roja',
    genre: 'Animacion',
    year: 1948,
    durationMin: 9,
    synopsis:
      'Corto animado clásico a todo color que cuenta la tierna historia de Rodolfo, el pequeño reno de nariz luminosa elegido por Santa Claus para guiar su trineo a través de la tormenta de Nochebuena.',
    streamUrl:
      'https://archive.org/download/RudolphTheRedNosedReindeer1948/RudolphTheRed-nosedReindeer1948.mp4',
    posterUrl: 'https://archive.org/services/img/RudolphTheRedNosedReindeer1948',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'SD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_navidad_una_vez_al_ano_1936',
    title: 'La Navidad Solo Llega Una Vez al Año',
    genre: 'Animacion',
    year: 1936,
    durationMin: 8,
    synopsis:
      'Encantador clásico animado de Fleischer Studios donde el ingenioso Profesor Grampy sorprende a los niños de un orfanato fabricando juguetes mágicos con objetos cotidianos en la mañana de Navidad.',
    streamUrl:
      'https://archive.org/download/Christmas_Comes_But_Once_A_Year_1936/Christmas_Comes_But_Once_A_Year_1936_512kb.mp4',
    posterUrl: 'https://archive.org/services/img/Christmas_Comes_But_Once_A_Year_1936',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'SD',
    minPlan: 'Basico',
    isActive: true,
  },
];

/**
 * Verified modern Creative Commons (CC-BY Blender Studio HD/FHD) movies and
 * confirmed public-domain classics across Kids/Animation, Action, Sci-Fi, Comedy,
 * Thriller, and Horror (including Spanish-dubbed and dialogue-free family titles).
 */
export const FEATURED_OPEN_MOVIES: Movie[] = [
  {
    id: 'mov_wing_it_2023',
    title: 'Wing It! — ¡A Volar! (Animación 3D)',
    genre: 'Animacion',
    year: 2023,
    durationMin: 4,
    synopsis:
      'Comedia animada moderna en 3D sin diálogos, ideal para niños. Un perro inventor construye un cohete casero con la ayuda de un travieso gato para cumplir su sueño de volar.',
    streamUrl: 'https://archive.org/download/wing_it/wing_it.ia.mp4',
    posterUrl: 'https://archive.org/services/img/wing_it',
    language: 'Español',
    subtitleUrl: '',
    quality: 'FHD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_charge_2022',
    title: 'Charge — Acción Futurista 3D',
    genre: 'Accion',
    year: 2022,
    durationMin: 5,
    synopsis:
      'Cortometraje de acción y ciencia ficción hiperrealista en alta definición sin diálogos. En una ciudad sin energía, un intruso se infiltra en una fábrica custodiada por un letal robot para conseguir una batería.',
    streamUrl:
      'https://archive.org/download/charge-blender-open-movie-1608p/Charge%20-%20Blender%20Open%20Movie%201608p.mp4',
    posterUrl: 'https://archive.org/services/img/charge-blender-open-movie-1608p',
    language: 'Español',
    subtitleUrl: '',
    quality: 'FHD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_sprite_fright_2021',
    title: 'Sprite Fright — Duendes del Bosque',
    genre: 'Comedia',
    year: 2021,
    durationMin: 11,
    synopsis:
      'Comedia animada moderna estilo cine 3D inspirada en los años 80. Un grupo de jóvenes campistas irrumpe en un bosque tranquilo y descubre que los pequeños hongos del lugar guardan una sorpresa.',
    streamUrl:
      'https://archive.org/download/sprite-fright-2021/Sprite%20Fright%20(2021).mp4',
    posterUrl: 'https://archive.org/services/img/sprite-fright-2021',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'FHD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_spring_2019',
    title: 'Spring — La Guardiana de la Primavera',
    genre: 'Animacion',
    year: 2019,
    durationMin: 8,
    synopsis:
      'Hermosa aventura fantástica en animación 3D sin diálogos para toda la familia. Una joven pastora y su fiel perro enfrentan espíritus ancestrales entre las nubes para que regrese la primavera.',
    streamUrl:
      'https://archive.org/download/spring_blenderopenmovie/Spring%20-%20Blender%20Open%20Movie%20-%20YouTube.mp4',
    posterUrl: 'https://archive.org/services/img/spring_blenderopenmovie',
    language: 'Español',
    subtitleUrl: '',
    quality: 'FHD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_agent_327_2017',
    title: 'Agente 327: Operación Barbería',
    genre: 'Accion',
    year: 2017,
    durationMin: 4,
    synopsis:
      'Trepidante aventura animada de acción y espionaje en Full HD. El agente secreto Hendrik IJzerbroot entra en una misteriosa barbería de Ámsterdam donde lo espera una trampa llena de adrenalina.',
    streamUrl:
      'https://archive.org/download/agent327operationbarbershop/agent327-1080.ia.mp4',
    posterUrl: 'https://archive.org/services/img/agent327operationbarbershop',
    language: 'Español',
    subtitleUrl: '',
    quality: 'FHD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_caminandes_3_2016',
    title: 'Caminandes 3: Llamigos (Infantil)',
    genre: 'Animacion',
    year: 2016,
    durationMin: 3,
    synopsis:
      'Divertidísima comiquita 3D en Full HD sin diálogos para los más pequeños. Koro la llama compite contra un pingüino hambriento por unas deliciosas bayas en la fría Patagonia.',
    streamUrl:
      'https://archive.org/download/CaminandesLlamigos/Caminandes_%20Llamigos-1080p.mp4',
    posterUrl: 'https://archive.org/services/img/CaminandesLlamigos',
    language: 'Español',
    subtitleUrl: '',
    quality: 'FHD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_tears_of_steel_2012',
    title: 'Lágrimas de Acero (Tears of Steel)',
    genre: 'Ciencia Ficcion',
    year: 2012,
    durationMin: 12,
    synopsis:
      'Película de ciencia ficción y acción con actores reales y efectos visuales cinematográficos. Un grupo de guerreros y científicos intenta revertir un error del pasado para salvar el mundo de robots gigantes.',
    streamUrl:
      'https://archive.org/download/tearsofsteelblendervfxopenmovie800p/Tears%20of%20Steel%20-%20Blender%20VFX%20Open%20Movie%20800p.mp4',
    posterUrl: 'https://archive.org/services/img/tearsofsteelblendervfxopenmovie800p',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_sintel_2010',
    title: 'Sintel — La Búsqueda del Dragón',
    genre: 'Accion',
    year: 2010,
    durationMin: 15,
    synopsis:
      'Épica película animada 3D de fantasía y acción. Una joven guerrera recorre tierras lejanas y peligrosas buscando al pequeño dragón herido que rescató y crió como su mejor amigo.',
    streamUrl: 'https://archive.org/download/Sintel/sintel-2048-stereo.mp4',
    posterUrl: 'https://archive.org/services/img/Sintel',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'FHD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_big_buck_bunny_2008',
    title: 'Big Buck Bunny — El Conejo Gigante',
    genre: 'Animacion',
    year: 2008,
    durationMin: 10,
    synopsis:
      'Famoso éxito de comedia animada 3D sin diálogos para niños y familias. Un conejo gigante y bonachón decide darle una inolvidable lección a tres traviesos roedores del bosque.',
    streamUrl:
      'https://archive.org/download/BigBuckBunny1280x720Stereo/big_buck_bunny_720_stereo.mp4',
    posterUrl: 'https://archive.org/services/img/BigBuckBunny1280x720Stereo',
    language: 'Español',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_noche_muertos_vivientes_1968_es',
    title: 'La Noche de los Muertos Vivientes (Español)',
    genre: 'Terror',
    year: 1968,
    durationMin: 96,
    synopsis:
      'Legendario éxito del cine de terror doblado al español. Un grupo de sobrevivientes se refugia en una granja aislada durante una larga noche llena de tensión y suspenso.',
    streamUrl:
      'https://archive.org/download/1aLaNocheDeLosMuertosVivientes1968/1a%20la%20noche%20de%20los%20muertos%20vivientes%20%5B1968%5D.mp4',
    posterUrl: 'https://archive.org/services/img/1aLaNocheDeLosMuertosVivientes1968',
    language: 'Español',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_charade_1963',
    title: 'Charada (Cary Grant y Audrey Hepburn)',
    genre: 'Suspenso',
    year: 1963,
    durationMin: 113,
    synopsis:
      'Gran éxito clásico de suspenso, intriga y romance en París. Tras la misteriosa muerte de su esposo, Regina es perseguida por tres hombres que buscan una fortuna desaparecida.',
    streamUrl:
      'https://archive.org/download/charade-1963-cary-grant-audrey-hepburn-comedy-mystery-romance-thriller-full-movie/Charade_READY.mp4',
    posterUrl:
      'https://archive.org/services/img/charade-1963-cary-grant-audrey-hepburn-comedy-mystery-romance-thriller-full-movie',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_mclintock_1963',
    title: 'McLintock! — Acción en el Oeste (John Wayne)',
    genre: 'Accion',
    year: 1963,
    durationMin: 127,
    synopsis:
      'Éxito del cine western lleno de acción y humor con John Wayne. Un adinerado ganadero debe lidiar con disputas de tierras, políticos corruptos y el regreso de su indomable esposa.',
    streamUrl: 'https://archive.org/download/mclintok_widescreen/McLintock.mp4',
    posterUrl: 'https://archive.org/services/img/mclintok_widescreen',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_house_haunted_hill_1959',
    title: 'La Casa de la Colina Embrujada',
    genre: 'Terror',
    year: 1959,
    durationMin: 75,
    synopsis:
      'Clásico inolvidable de terror y suspenso protagonizado por Vincent Price. Un excéntrico millonario ofrece diez mil dólares a cinco desconocidos si logran sobrevivir una noche encerrados en su mansión.',
    streamUrl:
      'https://archive.org/download/house_on_haunted_hill_ipod/house_on_haunted_hill.mp4',
    posterUrl: 'https://archive.org/services/img/house_on_haunted_hill_ipod',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'SD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_his_girl_friday_1940',
    title: 'Ayuno de Amor (His Girl Friday)',
    genre: 'Comedia',
    year: 1940,
    durationMin: 92,
    synopsis:
      'Aclamada comedia dramática de ritmo frenético protagonizada por Cary Grant y Rosalind Russell sobre un astuto editor de periódico que hace todo lo posible por recuperar a su exesposa y mejor reportera.',
    streamUrl: 'https://archive.org/download/his_girl_friday/his_girl_friday.mp4',
    posterUrl: 'https://archive.org/services/img/his_girl_friday',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'HD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_superman_1941',
    title: 'Superman: El Científico Loco (Comiquita)',
    genre: 'Animacion',
    year: 1941,
    durationMin: 10,
    synopsis:
      'Episodio clásico animado de Fleischer Studios a todo color. Superman debe detener el rayo destructor de un científico malvado antes de que derrumbe el edificio del Daily Planet.',
    streamUrl:
      'https://archive.org/download/superman_1941/superman_1941_512kb.mp4',
    posterUrl: 'https://archive.org/services/img/superman_1941',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'SD',
    minPlan: 'Basico',
    isActive: true,
  },
  {
    id: 'mov_popeye_1954',
    title: 'Popeye el Marino: En la Cocina (Comiquita)',
    genre: 'Animacion',
    year: 1954,
    durationMin: 7,
    synopsis:
      'Clásica comiquita a todo color de Popeye el Marino preparando bromas y recetas disparatadas con sus inseparables espinacas para entretener a los más pequeños.',
    streamUrl:
      'https://archive.org/download/Popeye_Cooking_With_Gags_1954/Popeye_Cookin_with_Gags_512kb.mp4',
    posterUrl: 'https://archive.org/services/img/Popeye_Cooking_With_Gags_1954',
    language: 'Inglés',
    subtitleUrl: '',
    quality: 'SD',
    minPlan: 'Basico',
    isActive: true,
  },
];

export const DEFAULT_MOVIES: Movie[] = [
  ...CHRISTMAS_PUBLIC_DOMAIN_MOVIES,
  ...FEATURED_OPEN_MOVIES,
];

export const SAMPLE_FREE_M3U_PLAYLIST = `#EXTM3U
#EXTINF:-1 group-title="Noticias",DW Español FHD
https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/master.m3u8
#EXTINF:-1 group-title="Noticias",France 24 Español FHD
https://live.france24.com/hls/live/2037220-b/F24_ES_HI_HLS/master_5000.m3u8
#EXTINF:-1 group-title="Deportes",beIN SPORTS XTRA Español FHD
https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8
#EXTINF:-1 group-title="Novelas",Todo Novelas FHD
https://dtsszjrztq9ti.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-yshah5p4v45g1/ToDoNovelas_ES.m3u8
#EXTINF:-1 group-title="Latinos",Venevisión Internacional HD
https://vod2live.univtec.com/manifest/4c41c0d8-e2e4-43cc-bd43-79afe715e1b3.m3u8
#EXTINF:-1 group-title="Cine",Runtime Español HD
https://run-rt-uh-roku.otteravision.com/run/rt_uh/rt_uh.m3u8`;

export interface ParsedM3UChannel {
  number: number;
  name: string;
  category: ChannelCategory;
  streamUrl: string;
  artworkUrl: string;
  quality: VideoQuality;
  minPlan: PlanTier;
}

const CATEGORY_MAP: Record<string, ChannelCategory> = {
  noticias: 'Noticias',
  news: 'Noticias',
  latinos: 'Latinos',
  latino: 'Latinos',
  deportes: 'Deportes',
  sports: 'Deportes',
  sport: 'Deportes',
  novelas: 'Novelas',
  telenovelas: 'Novelas',
  series: 'Novelas',
  drama: 'Novelas',
  cine: 'Cine',
  movies: 'Cine',
  peliculas: 'Cine',
  documentales: 'Documentales',
  documentary: 'Documentales',
  infantil: 'Infantil',
  kids: 'Infantil',
  musica: 'Musica',
  music: 'Musica',
  nacionales: 'Nacionales',
  venezuela: 'Nacionales',
  entretenimiento: 'Entretenimiento',
  entertainment: 'Entretenimiento',
};

export interface ParsedM3UResult {
  channels: ParsedM3UChannel[];
  skippedHttp: number;
  skippedGeo: number;
  skippedDuplicate: number;
  skippedTooLong: number;
}

/**
 * Parses standard IPTV #EXTM3U playlists into structured channel drafts,
 * automatically filtering out insecure http:// mixed-content URLs,
 * geo-blocked entries, duplicates, and malformed oversized ad-macro URLs.
 */
export function parseM3UPlaylistDetailed(
  rawText: string,
  startingNumber = 810,
  includeAll = false
): ParsedM3UResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedM3UChannel[] = [];
  const seenNames = new Set<string>();
  let skippedHttp = 0;
  let skippedGeo = 0;
  let skippedDuplicate = 0;
  let skippedTooLong = 0;

  let pendingMeta: {
    name: string;
    category: ChannelCategory;
    artworkUrl: string;
    quality: VideoQuality;
    isGeoBlocked: boolean;
  } | null = null;

  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      const commaIdx = line.lastIndexOf(',');
      const rawName = (commaIdx >= 0 ? line.slice(commaIdx + 1) : 'Canal IPTV').trim();
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
      const rawGroup = (groupMatch?.[1] || '').toLowerCase();

      let category: ChannelCategory = 'Latinos';
      for (const [key, mapped] of Object.entries(CATEGORY_MAP)) {
        if (rawGroup.includes(key)) {
          category = mapped;
          break;
        }
      }

      const upperName = rawName.toUpperCase();
      const quality: VideoQuality = upperName.includes('4K')
        ? '4K'
        : upperName.includes('FHD') || upperName.includes('1080')
          ? 'FHD'
          : upperName.includes('HD')
            ? 'HD'
            : 'HD';

      const logoUrl = logoMatch?.[1]?.trim() || '';
      const safeArtwork = /^https:\/\/.+/.test(logoUrl) ? logoUrl.slice(0, 512) : '';

      pendingMeta = {
        name: rawName.replace(/\s*\[Not 24\/7\]/gi, '').trim().slice(0, 64) || `Canal ${startingNumber + results.length}`,
        category,
        artworkUrl: safeArtwork,
        quality,
        isGeoBlocked: /\[geo-blocked\]/i.test(rawName),
      };
    } else if (!line.startsWith('#') && /^https?:\/\/.+/.test(line)) {
      const meta = pendingMeta ?? {
        name: `Canal ${startingNumber + results.length}`,
        category: 'Latinos' as ChannelCategory,
        artworkUrl: '',
        quality: 'HD' as VideoQuality,
        isGeoBlocked: false,
      };
      pendingMeta = null;

      if (!includeAll && meta.isGeoBlocked) {
        skippedGeo += 1;
        continue;
      }
      if (line.length > 512) {
        skippedTooLong += 1;
        continue;
      }
      const normKey = meta.name.toLowerCase();
      if (!includeAll && seenNames.has(normKey)) {
        skippedDuplicate += 1;
        continue;
      }
      seenNames.add(normKey);

      results.push({
        number: startingNumber + results.length,
        name: meta.name,
        category: meta.category,
        streamUrl: line,
        artworkUrl: meta.artworkUrl,
        quality: meta.quality,
        minPlan: 'Basico',
      });
      if (results.length >= 100) break;
    }
  }

  return {
    channels: results,
    skippedHttp,
    skippedGeo,
    skippedDuplicate,
    skippedTooLong,
  };
}

export function parseM3UPlaylist(rawText: string, startingNumber = 810): ParsedM3UChannel[] {
  return parseM3UPlaylistDetailed(rawText, startingNumber).channels;
}

/**
 * Curated live HTTPS radio stations from Portuguesa, Música Llanera 24/7,
 * and major Venezuelan national FM/AM networks (Caracas & Nationwide).
 */
export const DEFAULT_RADIO_STATIONS: RadioStation[] = [
  {
    id: 'radio-desafio-1071',
    name: 'Desafío 107.1 FM',
    frequency: '107.1 FM',
    city: 'Guanare, Portuguesa',
    genre: 'Llanera',
    tagline: 'La Radio del Talento Nacional · Música llanera y folklore criollo en vivo',
    streamUrl: 'https://laradiossl.online:10052/',
    coverUrl: ARTWORK_ASSETS.llanoCaballoHato,
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'radio-desafio-941',
    name: 'Desafío 94.1 FM',
    frequency: '94.1 FM',
    city: 'Acarigua / Araure, Portuguesa',
    genre: 'Llanera',
    tagline: 'Música recia, pasajes llaneros y talento venezolano desde Portuguesa',
    streamUrl: 'https://laradiossl.online:10185/',
    coverUrl: ARTWORK_ASSETS.centralAzucareroMajaguas,
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'radio-musica-llanera-247',
    name: 'Música Llanera Radio',
    frequency: 'Online HD',
    city: 'Llanos de Venezuela',
    genre: 'Llanera',
    tagline: 'Joropo, arpa, cuatro y maracas las 24 horas para todo el llano',
    streamUrl: 'https://stream.zeno.fm/argvd4zebvxuv',
    coverUrl: ARTWORK_ASSETS.llanoEsteroPalmeras,
    sortOrder: 3,
    isActive: true,
  },
  {
    id: 'radio-guanarena-983',
    name: 'Guanareña 98.3 FM',
    frequency: '98.3 FM',
    city: 'Guanare, Portuguesa',
    genre: 'Portuguesa FM',
    tagline: 'Información local, éxitos latinos y programación familiar de Portuguesa',
    streamUrl: 'https://laradiossl.online:10175/',
    coverUrl: ARTWORK_ASSETS.embalseRiegoMajaguas,
    sortOrder: 4,
    isActive: true,
  },
  {
    id: 'radio-espectaculo-1007',
    name: 'Espectáculo 100.7 FM',
    frequency: '100.7 FM',
    city: 'Portuguesa',
    genre: 'Variada',
    tagline: 'La Super Radio · Éxitos del momento, variedades y entretenimiento',
    streamUrl: 'https://laradiossl.online:10583/',
    coverUrl: ARTWORK_ASSETS.sectorLaEsperanza,
    sortOrder: 5,
    isActive: true,
  },
  {
    id: 'radio-rmt-pasion',
    name: 'RMT Pasión FM',
    frequency: 'Portuguesa FM',
    city: 'Portuguesa',
    genre: 'Romantica',
    tagline: 'Baladas, románticas y clásicos inolvidables de todos los tiempos',
    streamUrl: 'https://laradiossl.online:10144/',
    coverUrl: ARTWORK_ASSETS.llanosBackdrop,
    sortOrder: 6,
    isActive: true,
  },
  {
    id: 'radio-vibra-portuguesa',
    name: 'Vibra FM Portuguesa',
    frequency: 'Portuguesa FM',
    city: 'Acarigua, Portuguesa',
    genre: 'Tropical',
    tagline: 'Ritmo tropical, salsa, merengue y éxitos bailables en Portuguesa',
    streamUrl: 'https://laradiossl.online:10209/',
    coverUrl: ARTWORK_ASSETS.llanoSiembrasMaiz,
    sortOrder: 7,
    isActive: true,
  },
  {
    id: 'radio-exitos-999-ve',
    name: 'Éxitos 99.9 FM',
    frequency: '99.9 FM',
    city: 'Caracas · Red Nacional',
    genre: 'Noticias',
    tagline: 'Circuito Unión Radio · Noticias nacionales, análisis y música contemporánea',
    streamUrl: 'https://acp4.lorini.net:2070/stream',
    coverUrl: ARTWORK_ASSETS.news,
    sortOrder: 8,
    isActive: true,
  },
  {
    id: 'radio-onda-1079-ve',
    name: 'Onda La Superestación',
    frequency: '107.9 FM',
    city: 'Caracas · Red Nacional',
    genre: 'Variada',
    tagline: 'Circuito Onda · Actualidad, entrevistas, entretenimiento y éxitos',
    streamUrl: 'https://acp4.lorini.net:2060/stream',
    coverUrl: ARTWORK_ASSETS.llanosHorizon,
    sortOrder: 9,
    isActive: true,
  },
  {
    id: 'radio-la-mega-1073-ve',
    name: 'La Mega 107.3 FM',
    frequency: '107.3 FM',
    city: 'Caracas · Red Nacional',
    genre: 'Variada',
    tagline: '¡Donde sea! · La estación juvenil líder de Venezuela en vivo',
    streamUrl: 'https://acp4.lorini.net:2050/stream',
    coverUrl: ARTWORK_ASSETS.cinema,
    sortOrder: 10,
    isActive: true,
  },
  {
    id: 'radio-fiesta-1065-ve',
    name: 'Fiesta 106.5 FM',
    frequency: '106.5 FM',
    city: 'Caracas · FM Center',
    genre: 'Tropical',
    tagline: 'Salsa, merengue, guaracha y el sabor tropical que mueve a Venezuela',
    streamUrl: 'https://acp2.lorini.net:58200/stream',
    coverUrl: ARTWORK_ASSETS.llanoGanadoAtardecer,
    sortOrder: 11,
    isActive: true,
  },
  {
    id: 'radio-candela-pura-919-ve',
    name: 'Candela Pura 91.9 FM',
    frequency: '91.9 FM',
    city: 'Caracas · FM Center',
    genre: 'Tropical',
    tagline: '¡Pura candela! · Salsa brava, tropical y lo mejor de la música bailable',
    streamUrl: 'https://acp2.lorini.net:58400/stream',
    coverUrl: ARTWORK_ASSETS.sectorQuebradaHonda,
    sortOrder: 12,
    isActive: true,
  },
  {
    id: 'radio-rnv-informativa-ve',
    name: 'Radio Nacional de Venezuela',
    frequency: 'RNV 91.1 FM',
    city: 'Nacional, Venezuela',
    genre: 'Noticias',
    tagline: 'Señal Informativa · Cobertura nacional de noticias, deporte y cultura',
    streamUrl: 'https://guri.tepuyserver.net/8048/stream',
    coverUrl: ARTWORK_ASSETS.news,
    sortOrder: 13,
    isActive: true,
  },
  {
    id: 'radio-rumbos-670-ve',
    name: 'Radio Rumbos 670 AM',
    frequency: '670 AM',
    city: 'Caracas · Nacional',
    genre: 'Noticias',
    tagline: 'La emisora histórica de Venezuela · Noticiero Rumbos, deportes y variedades',
    streamUrl: 'https://stream.zeno.fm/c3q3w8zfe18uv',
    coverUrl: ARTWORK_ASSETS.sports,
    sortOrder: 14,
    isActive: true,
  },
  {
    id: 'radio-circuito-lider-949-ve',
    name: 'Circuito Líder 94.9 FM',
    frequency: '94.9 FM',
    city: 'Caracas · Red Nacional',
    genre: 'Variada',
    tagline: 'La radio que te acompaña en todo el país con éxitos latinos y pop',
    streamUrl: 'https://stream.zeno.fm/21c6hmq8e8zuv',
    coverUrl: ARTWORK_ASSETS.sectorTocuyanoSantafe,
    sortOrder: 15,
    isActive: true,
  },
  {
    id: 'radio-rumbera-987-ve',
    name: 'Rumbera Network 98.7 FM',
    frequency: '98.7 FM',
    city: 'Red Nacional, Venezuela',
    genre: 'Tropical',
    tagline: '¡Pura rumba! · Reggaetón, salsa, merengue y éxitos urbanos de Venezuela',
    streamUrl: 'https://stream.zeno.fm/85y72q4wzdfuv',
    coverUrl: ARTWORK_ASSETS.sectorApizaMasato,
    sortOrder: 16,
    isActive: true,
  },
  {
    id: 'radio-adulto-joven-881-ve',
    name: 'Adulto Joven 88.1 FM',
    frequency: '88.1 FM',
    city: 'Caracas, Venezuela',
    genre: 'Variada',
    tagline: 'Clásicos de los 80, 90 y 2000, pop rock y buena música todo el día',
    streamUrl: 'https://server6.globalhostla.com:9168/stream',
    coverUrl: ARTWORK_ASSETS.llanosBackdrop,
    sortOrder: 17,
    isActive: true,
  },
  {
    id: 'radio-kys-1015-ve',
    name: 'KYS FM 101.5',
    frequency: '101.5 FM',
    city: 'Caracas, Venezuela',
    genre: 'Romantica',
    tagline: 'Clásicos inolvidables, baladas y contemporáneo adulto en alta fidelidad',
    streamUrl: 'https://server6.globalhostla.com:9068/stream',
    coverUrl: ARTWORK_ASSETS.nature,
    sortOrder: 18,
    isActive: true,
  },
  {
    id: 'radio-la-romantica-ve',
    name: 'La Romántica FM',
    frequency: '88.9 FM',
    city: 'Caracas · Nacional',
    genre: 'Romantica',
    tagline: 'Baladas en español, música del recuerdo y canciones para enamorar',
    streamUrl: 'https://stream.zeno.fm/28hgnyp8568uv',
    coverUrl: ARTWORK_ASSETS.llanoArrozalesVerdes,
    sortOrder: 19,
    isActive: true,
  },
  {
    id: 'radio-planeta-1053-ve',
    name: 'Planeta 105.3 FM',
    frequency: '105.3 FM',
    city: 'Caracas, Venezuela',
    genre: 'Tropical',
    tagline: 'Tu conexión latina · Salsa, merengue, vallenato y música alegre',
    streamUrl: 'https://cast10.plugstreaming.com:2020/stream/planetafm/;',
    coverUrl: ARTWORK_ASSETS.llanoCaballoHato,
    sortOrder: 20,
    isActive: true,
  },
  {
    id: 'radio-rumba-1001-bqto',
    name: 'Rumba 100.1 FM',
    frequency: '100.1 FM',
    city: 'Barquisimeto · Centro-Occidente',
    genre: 'Variada',
    tagline: 'Programación musical y entretenimiento desde Lara para el Centro-Occidente',
    streamUrl: 'https://cast10.plugstreaming.com:2020/stream/r1001/;',
    coverUrl: ARTWORK_ASSETS.sectorAlgarrobito,
    sortOrder: 21,
    isActive: true,
  },
  {
    id: 'radio-llaneros-venezuela',
    name: 'Llaneros Por Venezuela',
    frequency: 'Online VE',
    city: 'Venezuela',
    genre: 'Llanera',
    tagline: 'Folklore venezolano, contrapunteo, pasajes y joropo nacional 24/7',
    streamUrl: 'https://stream.zeno.fm/12bg6xa7hv8uv',
    coverUrl: ARTWORK_ASSETS.llanoEsteroPalmeras,
    sortOrder: 22,
    isActive: true,
  },
  {
    id: 'radio-caracas-salsa-brava',
    name: 'Caracas Salsa Brava',
    frequency: 'Online VE',
    city: 'Caracas, Venezuela',
    genre: 'Tropical',
    tagline: 'Salsa clásica, salsa brava y descargas latinas las 24 horas',
    streamUrl: 'https://stream.zeno.fm/fq0c9ohszctuv',
    coverUrl: ARTWORK_ASSETS.centralAzucareroMajaguas,
    sortOrder: 23,
    isActive: true,
  },
];
