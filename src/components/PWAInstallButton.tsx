import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        data-tv-focusable="true"
        onClick={() => void install()}
        className={`tv-focus inline-flex items-center gap-2 rounded-lg bg-[#6BBF1A]/18 hover:bg-[#6BBF1A]/28 border border-[#85E62E]/40 font-medium text-[#B7F86E] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'h-9 px-3 text-xs' : 'h-10 px-4 text-sm'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => setShowIOSGuide(true)}
          className={`tv-focus inline-flex items-center gap-2 rounded-lg bg-white/8 hover:bg-amber-400/15 border border-amber-200/20 font-medium text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'h-9 px-3 text-xs' : 'h-10 px-4 text-sm'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Instalar App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#0D1B16] border border-amber-200/20 p-6 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  Instalar Majaguas TV
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="tv-focus p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                1. Toca el botón <strong className="text-white">Compartir</strong> en la barra de Safari.
                <br />
                2. Selecciona <strong className="text-white">Añadir a pantalla de inicio</strong> para abrir Majaguas TV como aplicación en pantalla completa.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="tv-focus mt-5 w-full h-10 rounded-xl bg-[#6BBF1A] hover:bg-[#7ED428] text-[#07110E] text-sm font-semibold transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
