import React, { useId, useState } from 'react';
import { BRAND_LOGO_PATH } from '../lib/defaultChannels';
import { useSeasonalSettings } from '../lib/seasonalTheme';

interface MajaguasLogoProps {
  /** Height & styling classes applied directly to the logo <img> */
  imgClassName?: string;
  /** Optional text size classes if image fails to load */
  fallbackClassName?: string;
  /** Force showing or hiding the Christmas hat; defaults to global Modo Navidad setting */
  christmasHat?: boolean;
  alt?: string;
}

/**
 * Official Majaguas.net16 C.A transparent brand logo with an optional,
 * finely shaded vector Santa hat perched naturally on the green globe
 * whenever global Christmas mode ("Modo Navidad") is active.
 */
export const MajaguasLogo: React.FC<MajaguasLogoProps> = ({
  imgClassName = 'h-10 md:h-11 w-auto object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]',
  fallbackClassName = 'font-display text-lg font-bold tracking-tight text-white',
  christmasHat,
  alt = 'Majaguas.net16 C.A',
}) => {
  const { christmasEnabled } = useSeasonalSettings();
  const [logoError, setLogoError] = useState(false);
  const uid = useId().replace(/:/g, '');

  const showHat = christmasHat ?? christmasEnabled;

  if (logoError) {
    return (
      <span className={fallbackClassName}>
        Majaguas<span className="text-[#85E62E]">.net16</span>
      </span>
    );
  }

  return (
    <span className="relative inline-flex items-center shrink-0 select-none">
      <img
        src={BRAND_LOGO_PATH}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setLogoError(true)}
        className={imgClassName}
      />
      {showHat && (
        <svg
          viewBox="0 0 88 66"
          aria-hidden="true"
          className="absolute pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.72)]"
          style={{
            left: '58.5%',
            top: '-22%',
            width: '25.5%',
            height: 'auto',
            transform: 'rotate(11deg)',
          }}
        >
          <defs>
            <linearGradient id={`hatRed_${uid}`} x1="12%" y1="6%" x2="88%" y2="92%">
              <stop offset="0%" stopColor="#F43F5E" />
              <stop offset="48%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
            <linearGradient id={`hatFur_${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
            <radialGradient id={`hatPom_${uid}`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="70%" stopColor="#F1F5F9" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </radialGradient>
          </defs>

          {/* Curved red velvet Santa cap */}
          <path
            d="M11 45 C14 19, 34 4, 56 10 C67 13, 74 23, 77 35 C68 31, 61 29, 55 32 C55 37, 56 42, 57 45 Z"
            fill={`url(#hatRed_${uid})`}
          />

          {/* Soft velvet highlight arc */}
          <path
            d="M18 39 C22 21, 37 11, 53 14"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Fluffy curved white fur trim sitting over the globe */}
          <path
            d="M6 46 C6 40.5, 11.5 38, 17 39.5 C22 37.5, 29 37.5, 34 39 C40 37.5, 47 38, 52 40 C58 39, 63 42, 62.5 47 C62 51.5, 56 54, 49 52.5 C43 54, 36 53.5, 30 52 C24 53.5, 16 53, 11 51 C7.5 50.5, 6 48.5, 6 46 Z"
            fill={`url(#hatFur_${uid})`}
          />

          {/* Hanging white pom-pom */}
          <circle cx="77.5" cy="37.5" r="7.5" fill={`url(#hatPom_${uid})`} />
        </svg>
      )}
    </span>
  );
};
