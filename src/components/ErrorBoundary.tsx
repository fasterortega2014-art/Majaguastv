import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ha ocurrido un error inesperado en la aplicación.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyText = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message);
      if (parsed?.error) {
        friendlyText = `Permisos o conexión con la base de datos: ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }

    return (
      <div className="min-h-screen bg-[#0A0E12] text-[#F1F5F7] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#12181F] border border-white/10 rounded-2xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-amber-400">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h1 className="text-xl font-semibold text-white">Interrupción del servicio</h1>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">{friendlyText}</p>
          <button
            type="button"
            onClick={this.handleReload}
            className="tv-focus inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#6BBF1A] hover:bg-[#80D926] text-[#071104] font-semibold text-sm transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Recargar MAJAGUAS.NET16 TV
          </button>
        </div>
      </div>
    );
  }
}
