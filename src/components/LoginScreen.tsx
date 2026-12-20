import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Keyboard,
  Delete,
  ArrowRight,
  AlertCircle,
  ExternalLink,
  UserPlus,
  LogIn,
  ShieldCheck,
  Download,
} from 'lucide-react';
import {
  loginWithUsernamePassword,
  registerSubscriberWithNamePassword,
  loginWithGoogle,
  nameToUsername,
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIREBASE_PROJECT_ID,
} from '../lib/firebase';
import { submitSelfRegistrationRequest } from '../lib/tvService';
import { ARTWORK_ASSETS } from '../lib/defaultChannels';
import { useSeasonalSettings } from '../lib/seasonalTheme';
import { useTvDistributionSettings } from '../lib/tvDistribution';
import { MajaguasLogo } from './MajaguasLogo';
import { SubtleSnowfall } from './ChristmasDecor';
import { PWAInstallButton } from './PWAInstallButton';
import { DownloaderInstallModal } from './DownloaderInstallModal';

interface LoginScreenProps {
  authNotice?: string | null;
}

type AuthMode = 'login' | 'register';
type ActiveField = 'username' | 'firstName' | 'lastName' | 'password' | 'confirmPassword';

const TV_KEY_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '.'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ' ', '-', '@'],
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ authNotice }) => {
  const { christmasEnabled, christmasGreeting } = useSeasonalSettings();
  const tvDist = useTvDistributionSettings();
  const [downloaderModalOpen, setDownloaderModalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('instalar-tv') === '1' || params.get('downloader') === '1';
  });
  const [mode, setMode] = useState<AuthMode>('login');
  const [adminPortalMode, setAdminPortalMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return window.location.hash === '#admin' || params.get('admin') === '1';
  });
  const [username, setUsername] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [activeField, setActiveField] = useState<ActiveField>('username');
  const [showTvKeyboard, setShowTvKeyboard] = useState(false);
  const [uppercase, setUppercase] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsEmailProviderSetup, setNeedsEmailProviderSetup] = useState(false);
  const [needsDomainSetup, setNeedsDomainSetup] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const screenRef = useRef<HTMLDivElement | null>(null);
  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const loginPasswordInputRef = useRef<HTMLInputElement | null>(null);
  const firstNameInputRef = useRef<HTMLInputElement | null>(null);
  const lastNameInputRef = useRef<HTMLInputElement | null>(null);
  const regPasswordInputRef = useRef<HTMLInputElement | null>(null);
  const confirmPasswordInputRef = useRef<HTMLInputElement | null>(null);
  const loginFormRef = useRef<HTMLFormElement | null>(null);
  const registerFormRef = useRef<HTMLFormElement | null>(null);

  const previewUsername = nameToUsername(firstName, lastName);

  const focusPrimaryInput = useCallback((targetMode: AuthMode) => {
    const el = targetMode === 'login' ? usernameInputRef.current : firstNameInputRef.current;
    if (el) {
      el.focus({ preventScroll: true });
    }
  }, []);

  const triggerAdminGoogleSignIn = useCallback(async () => {
    setErrorMsg(null);
    setNeedsEmailProviderSetup(false);
    setNeedsDomainSetup(false);
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User closed the popup intentionally
      } else if (code === 'auth/unauthorized-domain') {
        setNeedsDomainSetup(true);
        setErrorMsg(
          `El dominio "${window.location.hostname}" aún no está autorizado en Firebase Authentication. Agrégalo en Dominios autorizados de Firebase Console.`
        );
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg(
          'Tu navegador bloqueó la ventana de Google. Toca de nuevo el botón "Entrar con Google" o permite ventanas emergentes para este sitio.'
        );
      } else if (code === 'auth/operation-not-allowed') {
        setNeedsEmailProviderSetup(true);
        setErrorMsg(
          'El proveedor Google Sign-In no está habilitado en Firebase Authentication.'
        );
      } else {
        setErrorMsg(
          `No se pudo completar el acceso con Google${code ? ` (${code})` : ''}. Verifica que las ventanas emergentes estén permitidas e intenta nuevamente.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  }, []);

  // Auto-focus window and first input immediately on load (Android TV WebView ready)
  useEffect(() => {
    try {
      window.focus();
    } catch {
      // Ignore
    }
    if (adminPortalMode) return;
    const raf = window.requestAnimationFrame(() => focusPrimaryInput('login'));
    const timer = window.setTimeout(() => {
      if (
        document.activeElement === document.body ||
        document.activeElement === null
      ) {
        focusPrimaryInput('login');
      }
    }, 120);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [focusPrimaryInput, adminPortalMode]);

  // Keyboard shortcut Ctrl+Shift+A opens Admin Portal view (never auto-pops without user click)
  useEffect(() => {
    const onAdminShortcut = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        setAdminPortalMode(true);
      }
    };
    window.addEventListener('keydown', onAdminShortcut);
    return () => window.removeEventListener('keydown', onAdminShortcut);
  }, []);

  // Enter-key smart progression between inputs on Smart TV (arrows handled by global D-pad engine)
  useEffect(() => {
    const onEnterProgress = (e: KeyboardEvent) => {
      const container = screenRef.current;
      if (!container) return;

      const key = e.key;
      const code = e.keyCode || e.which || 0;
      if (key !== 'Enter' && key !== 'NumpadEnter' && code !== 13 && code !== 66) {
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      if (!activeEl || !container.contains(activeEl) || activeEl.tagName !== 'INPUT') return;

      const inputEl = activeEl as HTMLInputElement;
      if (inputEl === usernameInputRef.current) {
        const trimmed = inputEl.value.trim().toLowerCase();
        if (trimmed === BOOTSTRAPPED_ADMIN_EMAIL || loginPasswordInputRef.current?.value) {
          e.preventDefault();
          loginFormRef.current?.requestSubmit();
        } else {
          e.preventDefault();
          loginPasswordInputRef.current?.focus({ preventScroll: true });
        }
      } else if (inputEl === firstNameInputRef.current) {
        e.preventDefault();
        lastNameInputRef.current?.focus({ preventScroll: true });
      } else if (inputEl === lastNameInputRef.current) {
        e.preventDefault();
        regPasswordInputRef.current?.focus({ preventScroll: true });
      } else if (inputEl === regPasswordInputRef.current) {
        if (!confirmPasswordInputRef.current?.value) {
          e.preventDefault();
          confirmPasswordInputRef.current?.focus({ preventScroll: true });
        }
      } else if (
        inputEl === loginPasswordInputRef.current ||
        inputEl === confirmPasswordInputRef.current
      ) {
        e.preventDefault();
        if (mode === 'login') loginFormRef.current?.requestSubmit();
        else registerFormRef.current?.requestSubmit();
      }
    };

    window.addEventListener('keydown', onEnterProgress);
    return () => window.removeEventListener('keydown', onEnterProgress);
  }, [mode]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setNeedsEmailProviderSetup(false);
    setActiveField(nextMode === 'login' ? 'username' : 'firstName');
    window.requestAnimationFrame(() => focusPrimaryInput(nextMode));
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsEmailProviderSetup(false);

    const trimmedUser = username.trim();

    // Discreet owner admin access when typing the admin Gmail address
    if (trimmedUser.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
      await triggerAdminGoogleSignIn();
      return;
    }

    if (!trimmedUser || !password) {
      setErrorMsg('Ingresa tu nombre y apellido (o usuario) y tu contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      await loginWithUsernamePassword(trimmedUser, password);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/operation-not-allowed') {
        setNeedsEmailProviderSetup(true);
        setErrorMsg(
          'El proveedor Correo/Contraseña aún no está activado en Firebase Console. Actívalo para permitir el ingreso de clientes.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg(
          'Nombre/usuario o contraseña incorrectos. Si aún no tienes cuenta, regístrate en la pestaña Registrarse.'
        );
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.');
      } else {
        setErrorMsg('No se pudo iniciar sesión en este momento. Inténtalo nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsEmailProviderSetup(false);

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();

    if (cleanFirst.length < 2 || cleanLast.length < 2) {
      setErrorMsg('Ingresa tu nombre y tu apellido completos para registrarte.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden. Verifícalas e inténtalo de nuevo.');
      return;
    }

    setSubmitting(true);
    try {
      const { user, username: derivedUser, fullName, authEmail } =
        await registerSubscriberWithNamePassword(cleanFirst, cleanLast, password);

      await submitSelfRegistrationRequest({
        uid: user.uid,
        username: derivedUser,
        authEmail,
        fullName,
      });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/operation-not-allowed') {
        setNeedsEmailProviderSetup(true);
        setErrorMsg(
          'Falta activar el proveedor Correo/Contraseña en Firebase Console para permitir el registro de nuevos clientes.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg(
          'Ya existe un registro con ese nombre y apellido. Si ya te registraste, inicia sesión o agrega tu segundo nombre/apellido.'
        );
      } else if (code === 'auth/weak-password') {
        setErrorMsg('La contraseña es muy corta. Usa al menos 6 caracteres.');
      } else if (err instanceof Error && err.message && !err.message.startsWith('{')) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('No se pudo completar tu solicitud de registro. Inténtalo nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVirtualKey = (key: string) => {
    const char = key === ' ' ? ' ' : uppercase ? key.toUpperCase() : key;
    if (activeField === 'username') setUsername((p) => (p + char).slice(0, 60));
    else if (activeField === 'firstName') setFirstName((p) => (p + char).slice(0, 35));
    else if (activeField === 'lastName') setLastName((p) => (p + char).slice(0, 35));
    else if (activeField === 'password') setPassword((p) => (p + char).slice(0, 64));
    else setConfirmPassword((p) => (p + char).slice(0, 64));
  };

  const handleVirtualBackspace = () => {
    if (activeField === 'username') setUsername((p) => p.slice(0, -1));
    else if (activeField === 'firstName') setFirstName((p) => p.slice(0, -1));
    else if (activeField === 'lastName') setLastName((p) => p.slice(0, -1));
    else if (activeField === 'password') setPassword((p) => p.slice(0, -1));
    else setConfirmPassword((p) => p.slice(0, -1));
  };

  const handleVirtualClear = () => {
    if (activeField === 'username') setUsername('');
    else if (activeField === 'firstName') setFirstName('');
    else if (activeField === 'lastName') setLastName('');
    else if (activeField === 'password') setPassword('');
    else setConfirmPassword('');
  };

  const cycleField = () => {
    const order: ActiveField[] =
      mode === 'login'
        ? ['username', 'password']
        : ['firstName', 'lastName', 'password', 'confirmPassword'];
    const idx = order.indexOf(activeField);
    setActiveField(order[(idx + 1) % order.length]);
  };

  const activeFieldLabel: Record<ActiveField, string> = {
    username: 'Nombre / Usuario',
    firstName: 'Nombre',
    lastName: 'Apellido',
    password: 'Contraseña',
    confirmPassword: 'Confirmar contraseña',
  };

  const consoleAuthUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`;
  const consoleDomainsUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;

  const renderVirtualKeyboard = () => (
    <div className="rounded-xl bg-[#07110E]/92 backdrop-blur-md border border-amber-200/20 p-3 space-y-2 shadow-xl">
      <div className="flex items-center justify-between text-xs text-slate-300 px-1">
        <span>
          Escribiendo en:{' '}
          <strong className="text-[#85E62E]">{activeFieldLabel[activeField]}</strong>
        </span>
        <button
          type="button"
          data-tv-focusable="true"
          onClick={cycleField}
          className="tv-focus px-2 py-0.5 rounded text-xs text-amber-300 hover:text-amber-200 underline cursor-pointer"
        >
          Cambiar campo
        </button>
      </div>
      <div className="space-y-1.5">
        {TV_KEY_ROWS.map((row, rowIndex) => (
          <div key={rowIndex} className="grid grid-cols-10 gap-1">
            {row.map((k) => {
              const label = k === ' ' ? '␣' : uppercase ? k.toUpperCase() : k;
              return (
                <button
                  key={k === ' ' ? 'space' : k}
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => handleVirtualKey(k)}
                  className="tv-focus h-8 lg:h-9 rounded-md bg-[#14261F] hover:bg-[#6BBF1A] hover:text-[#071104] text-sm font-mono text-white cursor-pointer"
                >
                  {label}
                </button>
              );
            })}
          </div>
        ))}
        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => setUppercase((u) => !u)}
            className={`tv-focus h-8 lg:h-9 rounded-md text-xs font-medium cursor-pointer ${
              uppercase
                ? 'bg-[#6BBF1A] text-[#071104]'
                : 'bg-[#14261F] text-slate-200 hover:bg-white/15'
            }`}
          >
            {uppercase ? 'MAYÚS ON' : 'Mayús'}
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={handleVirtualBackspace}
            className="tv-focus h-8 lg:h-9 rounded-md bg-[#14261F] hover:bg-white/15 text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Delete className="w-3.5 h-3.5" />
            Borrar
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={handleVirtualClear}
            className="tv-focus h-8 lg:h-9 rounded-md bg-[#14261F] hover:bg-white/15 text-xs font-medium text-slate-200 cursor-pointer"
          >
            Limpiar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={screenRef}
      className="relative min-h-screen md:h-[100dvh] md:max-h-[100dvh] md:overflow-hidden w-full bg-[#07110E] text-[#F4F7F5] flex flex-col justify-between overflow-x-hidden"
    >
      {/* Full-bleed Venezuelan Llanos golden-hour backdrop with balanced contrast scrim */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        <img
          src={ARTWORK_ASSETS.llanosBackdrop}
          alt="Atardecer en el Llano venezolano con palmas de moriche y samán"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#06110D]/88 via-[#0A1812]/58 to-[#12160E]/42" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07110E] via-[#07110E]/25 to-[#06110D]/55" />
      </div>

      {/* Subtle snowfall strictly on Login & Inicio when global Modo Navidad is active */}
      <SubtleSnowfall positioning="absolute" />

      {/* Subtle golden savanna top accent line */}
      <div className="relative z-10 h-0.5 w-full shrink-0 bg-gradient-to-r from-[#6BBF1A] via-[#F59E0B] to-[#6BBF1A] opacity-80" />

      {/* Main 16:9 Smart TV 2-column stage: zero vertical scroll on horizontal displays (md+) */}
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-[1400px] mx-auto px-6 md:px-12 lg:px-16 py-4 flex items-center justify-center">
        <div className="w-full grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8 lg:gap-12 items-center">
          {/* Left Column: Welcome Banner (or docked Smart TV Keyboard on horizontal TV screens) */}
          <div className="md:col-span-6 flex flex-col justify-center space-y-4 lg:space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center pt-2">
                <MajaguasLogo
                  imgClassName="h-11 md:h-13 lg:h-16 w-auto object-contain drop-shadow-[0_6px_24px_rgba(0,0,0,0.75)]"
                  fallbackClassName="font-display text-2xl lg:text-3xl font-bold text-white tracking-tight drop-shadow"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => setDownloaderModalOpen(true)}
                  className="tv-focus h-9 px-3 rounded-lg bg-[#0D1E17]/90 hover:bg-[#143025] border border-[#6BBF1A]/45 text-xs font-semibold text-[#85E62E] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {tvDist.downloaderCode
                      ? `Downloader · ${tvDist.downloaderCode}`
                      : 'Instalar en Smart TV'}
                  </span>
                </button>
                <PWAInstallButton compact />
              </div>
            </div>

            {showTvKeyboard ? (
              <div className="hidden md:block space-y-3">
                <p className="text-xs lg:text-sm font-semibold text-amber-300 tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
                  Teclado en pantalla · Usa las flechas del control remoto y Enter
                </p>
                {renderVirtualKeyboard()}
              </div>
            ) : (
              <>
                <div className="space-y-2.5 lg:space-y-3.5 max-w-xl">
                  <p className="text-xs lg:text-sm font-semibold text-amber-300 tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
                    {christmasEnabled
                      ? christmasGreeting
                      : 'Televisión Digital del Llano · Fibra Óptica Majaguas.net16'}
                  </p>
                  <h1 className="font-display text-2xl sm:text-3xl lg:text-[2.75rem] xl:text-5xl font-bold text-white leading-[1.08] tracking-tight drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)]">
                    Tu televisión en vivo, directo en tu Smart TV.
                  </h1>
                  <p className="text-xs sm:text-sm lg:text-base text-slate-100/90 leading-relaxed drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]">
                    Regístrate con tu nombre, apellido y contraseña para solicitar acceso. Una vez aprobado por
                    Majaguas.net16 C.A, disfruta canales en español, noticias, deportes, novelas, comiquitas,
                    música latina y cine 24/7.
                  </p>
                </div>

                <div className="space-y-3 lg:space-y-4 pt-3 lg:pt-4 border-t border-amber-200/20 max-w-xl">
                  <div className="grid grid-cols-3 gap-4 lg:gap-6">
                    <div>
                      <p className="font-mono tabular-nums text-lg lg:text-2xl font-semibold text-amber-300 drop-shadow">
                        HD / 4K
                      </p>
                      <p className="text-[11px] lg:text-xs text-slate-200/85 mt-0.5">
                        Señal adaptativa HLS
                      </p>
                    </div>
                    <div>
                      <p className="font-mono tabular-nums text-lg lg:text-2xl font-semibold text-[#85E62E] drop-shadow">
                        EPG
                      </p>
                      <p className="text-[11px] lg:text-xs text-slate-200/85 mt-0.5">
                        Guía interactiva en vivo
                      </p>
                    </div>
                    <div>
                      <p className="font-mono tabular-nums text-lg lg:text-2xl font-semibold text-white drop-shadow">
                        Smart TV
                      </p>
                      <p className="text-[11px] lg:text-xs text-slate-200/85 mt-0.5">
                        Control remoto y teclado
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] lg:text-xs text-slate-200/80">
                    <span>Navegación control remoto:</span>
                    <span className="font-mono text-amber-200">↑ ↓ ← →</span>
                    <span aria-hidden="true">·</span>
                    <span>Confirmar:</span>
                    <span className="font-mono text-amber-200">Enter</span>
                    <span aria-hidden="true">·</span>
                    <span>Zapping directo:</span>
                    <span className="font-mono text-amber-200">0–9</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right Column: Smart TV Client Login & Registration Card */}
          <div className="md:col-span-6 flex items-center justify-center md:justify-end">
            <div className="w-full max-w-[520px] bg-[#0B1713]/86 backdrop-blur-xl border border-amber-200/20 rounded-2xl p-5 md:p-6 lg:p-7 space-y-3.5 lg:space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
              {adminPortalMode ? (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#85E62E]">
                        <ShieldCheck className="w-4 h-4" />
                        Portal Administrador ISP
                      </div>
                      <h2 className="font-display text-xl lg:text-2xl font-semibold text-white leading-tight">
                        Control Total Majaguas.net16 TV
                      </h2>
                      <p className="text-xs lg:text-sm text-slate-300">
                        Inicia sesión con tu cuenta de Google autorizada (
                        <span className="font-mono text-amber-200">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) para abrir el
                        Panel ISP directamente.
                      </p>
                    </div>
                  </div>

                  {(errorMsg || authNotice) && (
                    <div
                      role="alert"
                      className="rounded-xl bg-red-950/65 border border-red-400/35 px-3.5 py-2.5 text-xs lg:text-sm text-red-100 space-y-1.5"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <p className="leading-snug">{errorMsg || authNotice}</p>
                      </div>
                      {needsDomainSetup && (
                        <a
                          href={consoleDomainsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="tv-focus inline-flex items-center gap-1.5 text-xs font-medium text-[#85E62E] hover:underline pl-6 rounded"
                        >
                          Autorizar dominio en Firebase Console
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {needsEmailProviderSetup && (
                        <a
                          href={consoleAuthUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="tv-focus inline-flex items-center gap-1.5 text-xs font-medium text-[#85E62E] hover:underline pl-6 rounded"
                        >
                          Revisar proveedores en Firebase Console
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    autoFocus
                    data-tv-autofocus="true"
                    data-tv-focusable="true"
                    disabled={submitting}
                    onClick={() => void triggerAdminGoogleSignIn()}
                    className="tv-focus w-full h-12 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] disabled:opacity-60 text-[#061104] font-semibold text-sm lg:text-base inline-flex items-center justify-center gap-2.5 shadow-lg shadow-[#6BBF1A]/25 cursor-pointer"
                  >
                    <ShieldCheck className="w-5 h-5" />
                    {submitting ? 'Conectando con Google...' : 'Entrar con Google (Administrador)'}
                  </button>

                  <div className="pt-2 border-t border-amber-200/12 flex items-center justify-between text-xs text-slate-300">
                    <span>¿Entras como cliente Smart TV?</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAdminPortalMode(false);
                        setErrorMsg(null);
                      }}
                      className="tv-focus text-amber-300 hover:text-amber-200 font-medium underline cursor-pointer"
                    >
                      Volver al acceso de clientes
                    </button>
                  </div>
                </div>
              ) : (
              <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl lg:text-2xl font-semibold text-white leading-tight">
                    {mode === 'login' ? 'Acceso de Clientes' : 'Registro de Cliente'}
                  </h2>
                  <p className="text-xs lg:text-sm text-slate-300 mt-0.5">
                    {mode === 'login'
                      ? 'Ingresa con tu nombre y apellido o usuario'
                      : 'Crea tu cuenta y espera aprobación del administrador'}
                  </p>
                </div>
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => setShowTvKeyboard((v) => !v)}
                  className={`tv-focus inline-flex items-center gap-1.5 px-3 py-1.5 lg:py-2 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                    showTvKeyboard
                      ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-[#85E62E]'
                      : 'bg-white/6 border-amber-200/15 text-slate-200 hover:bg-white/12'
                  }`}
                  title="Mostrar teclado en pantalla para control remoto Smart TV"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  Teclado TV
                </button>
              </div>

              {/* Segmented Mode Switcher: Iniciar Sesión / Registrarse */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07110E]/85 border border-amber-200/15">
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => switchMode('login')}
                  className={`tv-focus h-9 lg:h-10 rounded-lg text-xs lg:text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#6BBF1A] text-[#061104] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => switchMode('register')}
                  className={`tv-focus h-9 lg:h-10 rounded-lg text-xs lg:text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#6BBF1A] text-[#061104] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                  Registrarse
                </button>
              </div>

              {(errorMsg || authNotice) && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-950/65 border border-red-400/35 px-3.5 py-2.5 text-xs lg:text-sm text-red-100 space-y-1.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <p className="leading-snug">{errorMsg || authNotice}</p>
                  </div>
                  {needsDomainSetup && (
                    <a
                      href={consoleDomainsUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-tv-focusable="true"
                      className="tv-focus inline-flex items-center gap-1.5 text-xs font-medium text-[#85E62E] hover:underline pl-6 rounded"
                    >
                      Autorizar dominio en Firebase Console
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {needsEmailProviderSetup && (
                    <a
                      href={consoleAuthUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-tv-focusable="true"
                      className="tv-focus inline-flex items-center gap-1.5 text-xs font-medium text-[#85E62E] hover:underline pl-6 rounded"
                    >
                      Habilitar Correo/Contraseña en Firebase Console
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              {mode === 'login' ? (
                <form ref={loginFormRef} onSubmit={handleLoginSubmit} className="space-y-3 lg:space-y-3.5">
                  <div className="space-y-1">
                    <label htmlFor="tv-username" className="block text-xs lg:text-sm font-medium text-slate-100">
                      Nombre y Apellido o Usuario
                    </label>
                    <input
                      ref={usernameInputRef}
                      id="tv-username"
                      type="text"
                      autoFocus
                      data-tv-autofocus="true"
                      data-tv-focusable="true"
                      autoComplete="username"
                      value={username}
                      onFocus={() => setActiveField('username')}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ej. Carlos Méndez o carlos.mendez"
                      className={`tv-focus w-full h-10 lg:h-11 px-3.5 rounded-xl bg-[#07110E]/85 border text-sm lg:text-base text-white placeholder:text-slate-400 ${
                        activeField === 'username' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="tv-password" className="block text-xs lg:text-sm font-medium text-slate-100">
                      Contraseña
                    </label>
                    <div className="relative">
                      <input
                        ref={loginPasswordInputRef}
                        id="tv-password"
                        type={showPassword ? 'text' : 'password'}
                        data-tv-focusable="true"
                        autoComplete="current-password"
                        value={password}
                        onFocus={() => setActiveField('password')}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className={`tv-focus w-full h-10 lg:h-11 pl-3.5 pr-11 rounded-xl bg-[#07110E]/85 border text-sm lg:text-base text-white placeholder:text-slate-400 ${
                          activeField === 'password' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="tv-focus absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    data-tv-focusable="true"
                    disabled={submitting}
                    className="tv-focus w-full h-10 lg:h-11 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] disabled:opacity-60 text-[#061104] font-semibold text-sm lg:text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-[#6BBF1A]/20 cursor-pointer"
                  >
                    {submitting ? 'Verificando acceso...' : 'Iniciar Sesión en Smart TV'}
                    {!submitting && <ArrowRight className="w-4 h-4" />}
                  </button>
                </form>
              ) : (
                <form ref={registerFormRef} onSubmit={handleRegisterSubmit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="tv-firstname" className="block text-xs lg:text-sm font-medium text-slate-100">
                        Nombre
                      </label>
                      <input
                        ref={firstNameInputRef}
                        id="tv-firstname"
                        type="text"
                        autoFocus
                        data-tv-autofocus="true"
                        data-tv-focusable="true"
                        autoComplete="given-name"
                        value={firstName}
                        onFocus={() => setActiveField('firstName')}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="ej. Carlos"
                        className={`tv-focus w-full h-10 lg:h-11 px-3.5 rounded-xl bg-[#07110E]/85 border text-sm lg:text-base text-white placeholder:text-slate-400 ${
                          activeField === 'firstName' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="tv-lastname" className="block text-xs lg:text-sm font-medium text-slate-100">
                        Apellido
                      </label>
                      <input
                        ref={lastNameInputRef}
                        id="tv-lastname"
                        type="text"
                        data-tv-focusable="true"
                        autoComplete="family-name"
                        value={lastName}
                        onFocus={() => setActiveField('lastName')}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="ej. Méndez"
                        className={`tv-focus w-full h-10 lg:h-11 px-3.5 rounded-xl bg-[#07110E]/85 border text-sm lg:text-base text-white placeholder:text-slate-400 ${
                          activeField === 'lastName' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                    </div>
                  </div>

                  {previewUsername.length >= 3 && (
                    <p className="text-[11px] lg:text-xs text-slate-300/90">
                      Usuario asignado:{' '}
                      <span className="font-mono text-amber-300 font-medium">{previewUsername}</span>
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="tv-reg-password"
                        className="block text-xs lg:text-sm font-medium text-slate-100"
                      >
                        Contraseña
                      </label>
                      <div className="relative">
                        <input
                          ref={regPasswordInputRef}
                          id="tv-reg-password"
                          type={showPassword ? 'text' : 'password'}
                          data-tv-focusable="true"
                          autoComplete="new-password"
                          value={password}
                          onFocus={() => setActiveField('password')}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Mín. 6 caracteres"
                          className={`tv-focus w-full h-10 lg:h-11 pl-3.5 pr-10 rounded-xl bg-[#07110E]/85 border text-sm lg:text-base text-white placeholder:text-slate-400 ${
                            activeField === 'password' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                          }`}
                        />
                        <button
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                          className="tv-focus absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="tv-confirm-password"
                        className="block text-xs lg:text-sm font-medium text-slate-100"
                      >
                        Confirmar contraseña
                      </label>
                      <input
                        ref={confirmPasswordInputRef}
                        id="tv-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        data-tv-focusable="true"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onFocus={() => setActiveField('confirmPassword')}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repite contraseña"
                        className={`tv-focus w-full h-10 lg:h-11 px-3.5 rounded-xl bg-[#07110E]/85 border text-sm lg:text-base text-white placeholder:text-slate-400 ${
                          activeField === 'confirmPassword' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                    </div>
                  </div>

                  <p className="text-[11px] lg:text-xs text-slate-300/85 leading-snug">
                    El administrador de Majaguas.net16 C.A verificará tus datos y aprobará tu acceso.
                  </p>

                  <button
                    type="submit"
                    data-tv-focusable="true"
                    disabled={submitting}
                    className="tv-focus w-full h-10 lg:h-11 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] disabled:opacity-60 text-[#061104] font-semibold text-sm lg:text-base inline-flex items-center justify-center gap-2 shadow-lg shadow-[#6BBF1A]/20 cursor-pointer"
                  >
                    {submitting ? 'Enviando solicitud...' : 'Registrarse y Solicitar Acceso'}
                    {!submitting && <ArrowRight className="w-4 h-4" />}
                  </button>
                </form>
              )}

              {/* Mobile vertical-screen fallback for On-Screen Keyboard */}
              {showTvKeyboard && <div className="md:hidden">{renderVirtualKeyboard()}</div>}

              <div className="pt-2 border-t border-amber-200/12 flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>¿Eres administrador ISP?</span>
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    setAdminPortalMode(true);
                    setErrorMsg(null);
                  }}
                  className="tv-focus inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-medium cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Acceso Administrador
                </button>
              </div>
              </>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Clean compact footer (clicking company name opens owner portal) */}
      <footer className="relative z-10 shrink-0 w-full max-w-[1400px] mx-auto px-5 md:px-10 lg:px-14 py-2.5 lg:py-3 border-t border-amber-200/12 flex flex-col sm:flex-row items-center justify-between gap-1.5 text-[11px] lg:text-xs text-slate-300/80">
        <span>
          © {new Date().getFullYear()}{' '}
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => setAdminPortalMode(true)}
            className="tv-focus rounded px-0.5 hover:text-amber-200 cursor-pointer"
          >
            Majaguas.net16 C.A
          </button>{' '}
          — Internet Fibra Óptica y Televisión del Llano
        </span>
        <span>Compatible con Android TV · WebOS · Tizen · Navegador Smart TV</span>
      </footer>
      <DownloaderInstallModal
        open={downloaderModalOpen}
        onClose={() => setDownloaderModalOpen(false)}
      />
    </div>
  );
};
