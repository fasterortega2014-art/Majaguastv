import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface WhatsAppQrCodeProps {
  whatsappNumber: string;
  sponsorName?: string;
  title?: string;
  size?: number;
}

/**
 * Normalizes Venezuelan local mobile numbers (e.g. 0414-1234567 -> 584141234567)
 * or international numbers (+58 414..., 58414...) into a valid https://wa.me/ URL.
 */
export function buildWhatsAppUrl(
  rawPhone: string,
  sponsorName?: string,
  title?: string
): string | null {
  let digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 7) return null;

  // Auto-convert Venezuelan 11-digit local numbers starting with 0 (0414, 0424, 0412, 0416, 0426)
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = `58${digits.slice(1)}`;
  } else if (digits.length === 10 && /^4(12|14|16|24|26)/.test(digits)) {
    digits = `58${digits}`;
  }

  const subject = [sponsorName, title].filter(Boolean).join(' - ').slice(0, 80);
  const text = subject
    ? `Hola, vi su anuncio "${subject}" en MAJAGUAS.NET16 TV y deseo información.`
    : 'Hola, vi su publicidad en MAJAGUAS.NET16 TV y deseo información.';

  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * Generates a high-contrast, locally rendered scannable WhatsApp QR code (zero external requests).
 */
export const WhatsAppQrCode: React.FC<WhatsAppQrCodeProps> = ({
  whatsappNumber,
  sponsorName,
  title,
  size = 58,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const waUrl = buildWhatsAppUrl(whatsappNumber, sponsorName, title);

  useEffect(() => {
    let active = true;
    if (!waUrl) {
      setDataUrl('');
      return;
    }

    QRCode.toDataURL(waUrl, {
      width: Math.max(120, size * 2),
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#05140C',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [waUrl, size]);

  if (!waUrl || !dataUrl) return null;

  return (
    <div className="shrink-0 flex flex-col items-center">
      <div className="rounded-md bg-white p-1 shadow-md">
        <img
          src={dataUrl}
          alt="Código QR de WhatsApp"
          width={size}
          height={size}
          style={{ width: size, height: size }}
          className="block rounded-[2px]"
        />
      </div>
      <span className="text-[8px] font-semibold text-emerald-300 tracking-wide mt-0.5 leading-none">
        WhatsApp
      </span>
    </div>
  );
};
