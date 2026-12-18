import React, { useEffect, useState } from 'react';
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';

const SPLASH_SESSION_KEY = 'majaguas_tv_splash_seen_v1';
const SPLASH_HOLD_MS = 1350;
const SPLASH_FADE_MS = 320;

interface SplashScreenProps {
  onComplete: () => void;
}

/**
 * Brief, non-blocking animated Majaguas.net16 C.A launch intro (1.6s total).
 * Plays once per session, respects prefers-reduced-motion, and dismisses
 * immediately on click or Smart TV remote key press.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [fadingOut, setFadingOut] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const holdTime = prefersReduced ? 260 : SPLASH_HOLD_MS;
    const fadeTime = prefersReduced ? 120 : SPLASH_FADE_MS;

    const dismiss = () => {
      try {
        sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
      } catch {
        // Ignore private browsing storage restrictions
      }
      setFadingOut(true);
      window.setTimeout(onComplete, fadeTime);
    };

    const timer = window.setTimeout(dismiss, holdTime);

    const onEarlySkip = () => {
      window.clearTimeout(timer);
      dismiss();
    };

    window.addEventListener('keydown', onEarlySkip, { once: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onEarlySkip);
    };
  }, [onComplete]);

  return (
    <div
      role="presentation"
      onClick={() => {
        try {
          sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
        } catch {
          // Ignore storage restrictions
        }
        setFadingOut(true);
        window.setTimeout(onComplete, 180);
      }}
      className={`fixed inset-0 z-[200] bg-[#050E0A] flex flex-col items-center justify-center p-6 overflow-hidden transition-opacity duration-300 cursor-pointer select-none ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Atmospheric Venezuelan Llanos Sunset Vignette */}
      <img
        src={ARTWORK_ASSETS.llanosBackdrop}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-35 scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#050E0A] via-[#07140E]/82 to-[#050E0A]/90" />

      {/* Subtle centered emerald ambient glow behind brand mark */}
      <div
        aria-hidden="true"
        className="absolute w-[420px] h-[220px] rounded-full bg-[#6BBF1A]/14 blur-3xl pointer-events-none"
      />

      {/* Brand Mark + Clean Unboxed Tagline */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-md w-full splash-logo-anim">
        {!logoError ? (
          <img
            src={BRAND_LOGO_PATH}
            alt="Majaguas.net16 C.A"
            referrerPolicy="no-referrer"
            onError={() => setLogoError(true)}
            className="h-24 sm:h-28 w-auto object-contain drop-shadow-[0_12px_36px_rgba(0,0,0,0.85)]"
          />
        ) : (
          <span className="font-display text-4xl font-bold tracking-tight text-white">
            Majaguas<span className="text-[#85E62E]">.net16</span>
          </span>
        )}

        <p className="mt-5 font-display text-base sm:text-lg font-semibold tracking-wide text-white">
          Televisión por Fibra Óptica
        </p>
        <p className="mt-1 text-xs sm:text-sm text-amber-200/85">
          Las Majaguas · Portuguesa · Venezuela
        </p>

        {/* Sleek Emerald-to-Gold Progress Line */}
        <div className="mt-7 w-48 sm:w-56 h-1 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-full rounded-full bg-gradient-to-r from-[#6BBF1A] via-[#85E62E] to-amber-300 splash-progress-anim" />
        </div>
      </div>
    </div>
  );
};

export function shouldShowLaunchSplash(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem(SPLASH_SESSION_KEY) !== '1';
  } catch {
    return true;
  }
}
