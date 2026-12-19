import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

export type HeroBackdropTheme = 'navidad' | 'remote';

export const DEFAULT_CHRISTMAS_GREETING = '¡Feliz Navidad les desea Majaguas.net16 C.A!';

export interface SeasonalSettings {
  christmasEnabled: boolean;
  christmasGreeting: string;
  loadedFromServer: boolean;
}

const SEASONAL_CACHE_KEY = 'majaguas_tv_seasonal_cache_v1';
const HERO_THEME_STORAGE_KEY = 'majaguas_tv_hero_theme_v1';
const HERO_THEME_EVENT = 'majaguas-hero-theme-changed';
const SEASONAL_DOC_REF = () => doc(db, 'appSettings', 'seasonal');

function readCachedSeasonal(): SeasonalSettings {
  if (typeof window === 'undefined') {
    return {
      christmasEnabled: true,
      christmasGreeting: DEFAULT_CHRISTMAS_GREETING,
      loadedFromServer: false,
    };
  }
  try {
    const raw = localStorage.getItem(SEASONAL_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SeasonalSettings>;
      return {
        christmasEnabled:
          typeof parsed.christmasEnabled === 'boolean' ? parsed.christmasEnabled : true,
        christmasGreeting:
          typeof parsed.christmasGreeting === 'string' && parsed.christmasGreeting.trim().length > 0
            ? parsed.christmasGreeting.trim().slice(0, 120)
            : DEFAULT_CHRISTMAS_GREETING,
        loadedFromServer: false,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    christmasEnabled: true,
    christmasGreeting: DEFAULT_CHRISTMAS_GREETING,
    loadedFromServer: false,
  };
}

function writeCachedSeasonal(settings: SeasonalSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      SEASONAL_CACHE_KEY,
      JSON.stringify({
        christmasEnabled: settings.christmasEnabled,
        christmasGreeting: settings.christmasGreeting,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

let currentSeasonal: SeasonalSettings = readCachedSeasonal();
const seasonalListeners = new Set<(next: SeasonalSettings) => void>();
let firestoreUnsubscribe: (() => void) | null = null;
let subscriberRefCount = 0;

function emitSeasonal(next: SeasonalSettings): void {
  const prevEnabled = currentSeasonal.christmasEnabled;
  currentSeasonal = next;
  writeCachedSeasonal(next);
  seasonalListeners.forEach((listener) => listener(next));

  // If admin re-enabled Christmas globally, reset local hero backdrop to 'navidad'
  if (!prevEnabled && next.christmasEnabled) {
    writeHeroTheme('navidad');
  }
}

/**
 * Keeps a single live Firestore subscription to /appSettings/seasonal
 * so changes in Panel ISP propagate instantly to every connected TV, phone, and login screen.
 */
export function startGlobalSeasonalSync(): () => void {
  subscriberRefCount += 1;

  if (!firestoreUnsubscribe) {
    try {
      firestoreUnsubscribe = onSnapshot(
        SEASONAL_DOC_REF(),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            const christmasEnabled =
              typeof data.christmasEnabled === 'boolean' ? data.christmasEnabled : true;
            const greetingRaw =
              typeof data.christmasGreeting === 'string' ? data.christmasGreeting.trim() : '';
            emitSeasonal({
              christmasEnabled,
              christmasGreeting:
                greetingRaw.length > 0
                  ? greetingRaw.slice(0, 120)
                  : DEFAULT_CHRISTMAS_GREETING,
              loadedFromServer: true,
            });
          } else {
            emitSeasonal({
              ...currentSeasonal,
              loadedFromServer: true,
            });
          }
        },
        () => {
          // Graceful fallback to cached value if offline or rules not yet deployed
        }
      );
    } catch {
      // Ignore Firebase init errors
    }
  }

  return () => {
    subscriberRefCount = Math.max(0, subscriberRefCount - 1);
    if (subscriberRefCount === 0 && firestoreUnsubscribe) {
      firestoreUnsubscribe();
      firestoreUnsubscribe = null;
    }
  };
}

export function useSeasonalSettings(): SeasonalSettings {
  const [settings, setSettings] = useState<SeasonalSettings>(() => currentSeasonal);

  useEffect(() => {
    const stopSync = startGlobalSeasonalSync();
    setSettings(currentSeasonal);
    const onUpdate = (next: SeasonalSettings) => setSettings(next);
    seasonalListeners.add(onUpdate);
    return () => {
      seasonalListeners.delete(onUpdate);
      stopSync();
    };
  }, []);

  return settings;
}

/**
 * Admin-only write to /appSettings/seasonal to toggle Christmas Mode globally for all clients.
 */
export async function saveGlobalSeasonalSettings(input: {
  christmasEnabled: boolean;
  christmasGreeting?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión como administrador para guardar el Modo Navidad.');
  }
  const cleanGreeting =
    (input.christmasGreeting ?? currentSeasonal.christmasGreeting).trim().slice(0, 120) ||
    DEFAULT_CHRISTMAS_GREETING;

  await setDoc(SEASONAL_DOC_REF(), {
    christmasEnabled: Boolean(input.christmasEnabled),
    christmasGreeting: cleanGreeting,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });

  emitSeasonal({
    christmasEnabled: Boolean(input.christmasEnabled),
    christmasGreeting: cleanGreeting,
    loadedFromServer: true,
  });
}

export function readHeroTheme(): HeroBackdropTheme {
  if (!currentSeasonal.christmasEnabled) return 'remote';
  if (typeof window === 'undefined') return 'navidad';
  try {
    const saved = localStorage.getItem(HERO_THEME_STORAGE_KEY);
    if (saved === 'navidad' || saved === 'remote') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'navidad';
}

export function writeHeroTheme(theme: HeroBackdropTheme): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HERO_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<HeroBackdropTheme>(HERO_THEME_EVENT, { detail: theme }));
}

export function useHeroTheme(): [HeroBackdropTheme, (theme: HeroBackdropTheme) => void] {
  const seasonal = useSeasonalSettings();
  const [localPref, setLocalPref] = useState<HeroBackdropTheme>(() => readHeroTheme());

  useEffect(() => {
    const onThemeChange = (e: Event) => {
      const custom = e as CustomEvent<HeroBackdropTheme>;
      if (custom.detail === 'navidad' || custom.detail === 'remote') {
        setLocalPref(custom.detail);
      } else {
        setLocalPref(readHeroTheme());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === HERO_THEME_STORAGE_KEY) {
        setLocalPref(readHeroTheme());
      }
    };

    window.addEventListener(HERO_THEME_EVENT, onThemeChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(HERO_THEME_EVENT, onThemeChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateTheme = useCallback((next: HeroBackdropTheme) => {
    setLocalPref(next);
    writeHeroTheme(next);
  }, []);

  // Global admin OFF switch immediately overrides local backdrop to classic remote theme
  const effectiveTheme: HeroBackdropTheme = seasonal.christmasEnabled ? localPref : 'remote';
  return [effectiveTheme, updateTheme];
}
