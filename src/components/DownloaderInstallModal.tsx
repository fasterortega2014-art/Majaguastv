import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { AlertTriangle, Check, Copy, Download, MessageCircle, Tv, X } from 'lucide-react';
import {
  buildWhatsAppInstallMessage,
  getShortApkDisplayHost,
  getShortApkFullUrl,
  normalizeApkDownloadUrl,
  useTvDistributionSettings,
} from '../lib/tvDistribution';

interface DownloaderInstallModalProps {
  open: boolean;
  onClose: () => void;
}

export const DownloaderInstallModal: React.FC<DownloaderInstallModalProps> = ({
  open,
  onClose,
}) => {
  const settings = useTvDistributionSettings();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'code' | 'url' | 'whatsapp' | null>(null);
  const [serverApkReady, setServerApkReady] = useState<boolean | null>(null);

  const shortDisplay = getShortApkDisplayHost();
  const shortFullUrl = getShortApkFullUrl();
  const validExternalApkUrl = normalizeApkDownloadUrl(settings.apkDownloadUrl);
  const hasRealApk = Boolean(validExternalApkUrl) || serverApkReady === true;
  const directDownloadHref = validExternalApkUrl || '/apk';

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setServerApkReady(null);

    fetch('/api/apk-download?format=json', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = (await res.json()) as { configured?: boolean };
        return Boolean(data.configured);
      })
      .then((configured) => {
        if (!cancelled) setServerApkReady(configured);
      })
      .catch(() => {
        if (!cancelled) setServerApkReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, settings.apkDownloadUrl]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    QRCode.toDataURL(shortFullUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#06110D',
        light: '#F4F7F5',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [open, shortFullUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const copyText = async (text: string, key: 'code' | 'url' | 'whatsapp') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Clipboard may be restricted in some TV browsers
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="downloader-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-black/82 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[min(94vw,46rem)] max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0A1713] border border-amber-200/20 shadow-[0_28px_80px_rgba(0,0,0,0.85)] my-auto"
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-amber-300 truncate">
              Android TV · Google TV · Fire TV Stick · TV Box · v{settings.apkVersion}
            </p>
            <h2
              id="downloader-modal-title"
              className="font-display text-lg sm:text-2xl font-bold text-white leading-tight"
            >
              Instalar MAJAGUAS.NET16 TV con Downloader
            </h2>
          </div>
          <button
            type="button"
            data-tv-autofocus="true"
            onClick={onClose}
            aria-label="Cerrar guía de instalación"
            className="tv-focus w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/8 hover:bg-white/16 text-slate-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main 2-Column Stage: Code & QR on Left, 4-Step Guide on Right */}
        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-white/10">
          {/* Left Zone: Downloader Code + Short Link + QR */}
          <div className="md:col-span-5 p-4 sm:p-5 flex flex-col justify-between gap-4 bg-[#07110E]/65 min-w-0">
            <div className="space-y-3.5">
              {settings.downloaderCode ? (
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-300">Código oficial Downloader (AFTVnews)</p>
                  <div className="flex items-center justify-between gap-2 py-2.5 px-3 rounded-xl bg-[#0E2019] border border-[#6BBF1A]/45 min-w-0">
                    <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#85E62E] tracking-[0.1em] truncate">
                      {settings.downloaderCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(settings.downloaderCode, 'code')}
                      className="tv-focus h-9 px-3 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedKey === 'code' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-xs text-amber-300 font-medium">
                    Enlace corto directo para Downloader
                  </p>
                  <p className="text-xs text-slate-300/90 leading-relaxed">
                    Escribe esta dirección en la barra de Downloader (o pide al administrador el código
                    numérico desde el Panel ISP):
                  </p>
                </div>
              )}

              {/* Short direct URL (always works in Downloader URL bar) */}
              <div className="space-y-1.5">
                <p className="text-xs text-slate-400">
                  {settings.downloaderCode ? 'O escribe el enlace corto en Downloader' : 'Dirección corta'}
                </p>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 min-w-0">
                  <span className="font-mono text-xs font-semibold text-white truncate min-w-0">
                    {shortDisplay}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(shortDisplay, 'url')}
                    className="tv-focus text-xs font-medium text-[#85E62E] hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'url' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Scannable QR Code */}
            <div className="flex items-center gap-3 pt-3 border-t border-white/10">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Código QR para descargar el APK de MAJAGUAS.NET16 TV"
                  className="w-20 h-20 sm:w-22 sm:h-22 rounded-xl bg-[#F4F7F5] p-1 shrink-0"
                />
              ) : (
                <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-xl bg-white/8 flex items-center justify-center shrink-0">
                  <Tv className="w-6 h-6 text-slate-400" />
                </div>
              )}
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-white">Descarga rápida con teléfono</p>
                <p className="text-[11px] sm:text-xs text-slate-300/85 leading-snug">
                  Escanea este QR para bajar el archivo APK en Android o enviarlo a tu Smart TV.
                </p>
              </div>
            </div>
          </div>

          {/* Right Zone: 4-Step Smart TV Guide & Actions */}
          <div className="md:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-amber-200">
                Pasos en tu Smart TV o TV Box
              </h3>
              <ol className="space-y-2.5 sm:space-y-3 text-xs sm:text-sm text-slate-200">
                <li className="flex items-start gap-3">
                  <span className="font-mono tabular-nums text-xs font-bold text-[#051004] bg-[#85E62E] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <p className="leading-snug">
                    Abre Google Play o Amazon Appstore en tu televisor e instala la app gratuita{' '}
                    <strong className="text-white">Downloader</strong> (ícono naranja de AFTVnews).
                  </p>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono tabular-nums text-xs font-bold text-[#051004] bg-[#85E62E] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <p className="leading-snug">
                    Abre <strong className="text-white">Downloader</strong>, ubícate en la barra de
                    búsqueda y escribe{' '}
                    <span className="font-mono font-semibold text-[#85E62E]">
                      {settings.downloaderCode || shortDisplay}
                    </span>
                    .
                  </p>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono tabular-nums text-xs font-bold text-[#051004] bg-[#85E62E] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <p className="leading-snug">
                    Presiona <strong className="text-white">Go</strong>. El archivo{' '}
                    <span className="font-mono text-amber-200">majaguas-net16-tv.apk</span> se
                    descargará automáticamente.
                  </p>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono tabular-nums text-xs font-bold text-[#051004] bg-[#85E62E] w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                    4
                  </span>
                  <p className="leading-snug">
                    Pulsa <strong className="text-white">Instalar</strong> y luego{' '}
                    <strong className="text-white">Abrir</strong>.{' '}
                    {settings.installNote ||
                      'Si Android TV pide permiso, activa "Instalar apps desconocidas" para Downloader.'}
                  </p>
                </li>
              </ol>
            </div>

            <div className="pt-3 border-t border-white/10 space-y-3">
              {!hasRealApk && serverApkReady === false && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-300/35 text-xs text-amber-100 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <p>
                    El archivo APK todavía no está enlazado como descarga pública. El administrador
                    debe pegar el enlace del archivo .apk (Google Drive) en el Panel ISP o hacer
                    público el repositorio de GitHub.
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                {hasRealApk && (
                  <a
                    href={directDownloadHref}
                    target="_blank"
                    rel="noreferrer"
                    className="tv-focus h-10 px-4 rounded-xl bg-[#6BBF1A] hover:bg-[#80D926] text-[#051004] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    Descargar APK v{settings.apkVersion}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void copyText(buildWhatsAppInstallMessage(settings), 'whatsapp')}
                  className="tv-focus h-10 px-4 rounded-xl bg-white/10 hover:bg-white/18 border border-white/12 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'whatsapp' ? (
                    <>
                      <Check className="w-4 h-4 text-[#85E62E] shrink-0" />
                      Guía copiada para WhatsApp
                    </>
                  ) : (
                    <>
                      <MessageCircle className="w-4 h-4 text-[#85E62E] shrink-0" />
                      Copiar guía para WhatsApp
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
