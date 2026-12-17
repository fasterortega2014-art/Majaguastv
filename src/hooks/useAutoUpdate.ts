import { useEffect } from 'react';
import { registerSW } from 'virtual:pwa-register';

const CHECK_INTERVAL_MS = 60_000;
const RELOAD_GUARD_KEY = 'majaguas_tv_reloaded_build_id';

interface VersionManifest {
  buildId?: string;
}

async function clearRuntimeCachesAndReload(nextBuildId: string): Promise<void> {
  try {
    const alreadyReloadedFor = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (alreadyReloadedFor === nextBuildId) {
      return;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, nextBuildId);
  } catch {
    // sessionStorage might be unavailable in restricted WebViews
  }

  try {
    if ('caches' in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
    }
  } catch {
    // Ignore Cache API errors on older TV WebViews
  }

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            await reg.update();
          } catch {
            // Ignore update failure
          }
        })
      );
    }
  } catch {
    // Ignore Service Worker errors
  }

  window.location.reload();
}

/**
 * Silent zero-touch auto-updater for Smart TVs, Android TV WebView APKs, PWAs, and browsers.
 * Automatically checks /version.json and Service Worker updates every 60 seconds and on
 * wake/focus/reconnect, then clears stale caches and reloads seamlessly without user action.
 * User login sessions (Firebase Auth / IndexedDB / localStorage) are preserved untouched.
 */
export function useAutoUpdate(): void {
  useEffect(() => {
    if (import.meta.env.DEV) {
      return;
    }

    const currentBuildId =
      typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';

    let swRegistration: ServiceWorkerRegistration | undefined;
    let isChecking = false;
    let hasReloadedFromSw = false;

    const triggerSwReload = () => {
      if (hasReloadedFromSw) return;
      hasReloadedFromSw = true;
      window.location.reload();
    };

    // 1. Register PWA Service Worker with immediate background auto-update
    try {
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          swRegistration = registration;
        },
        onNeedRefresh() {
          triggerSwReload();
        },
      });
    } catch {
      // Ignore if SW is unsupported inside certain Android TV WebViews
    }

    const onControllerChange = () => {
      triggerSwReload();
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    }

    // 2. Poll /version.json directly with cache-busting so updates apply even without SW
    const checkForNewVersion = async () => {
      if (isChecking || !currentBuildId || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        return;
      }
      isChecking = true;

      try {
        swRegistration?.update().catch(() => {});

        const res = await fetch(`/version.json?t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });

        if (!res.ok) return;

        const data = (await res.json()) as VersionManifest;
        if (data.buildId && data.buildId !== currentBuildId) {
          await clearRuntimeCachesAndReload(data.buildId);
        }
      } catch {
        // Silent retry on next cycle if TV is momentarily offline
      } finally {
        isChecking = false;
      }
    };

    // Check shortly after boot, then periodically and on wake/focus/reconnect
    const initialTimer = window.setTimeout(checkForNewVersion, 3_000);
    const intervalId = window.setInterval(checkForNewVersion, CHECK_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForNewVersion();
      }
    };

    const onFocusOrOnline = () => {
      void checkForNewVersion();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, []);
}
