import { useCallback, useEffect, useState } from 'react';

export type HeroBackdropTheme = 'navidad' | 'remote';

const HERO_THEME_STORAGE_KEY = 'majaguas_tv_hero_theme_v1';
const HERO_THEME_EVENT = 'majaguas-hero-theme-changed';

export function readHeroTheme(): HeroBackdropTheme {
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
  const [theme, setTheme] = useState<HeroBackdropTheme>(() => readHeroTheme());

  useEffect(() => {
    const onThemeChange = (e: Event) => {
      const custom = e as CustomEvent<HeroBackdropTheme>;
      if (custom.detail === 'navidad' || custom.detail === 'remote') {
        setTheme(custom.detail);
      } else {
        setTheme(readHeroTheme());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === HERO_THEME_STORAGE_KEY) {
        setTheme(readHeroTheme());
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
    setTheme(next);
    writeHeroTheme(next);
  }, []);

  return [theme, updateTheme];
}
