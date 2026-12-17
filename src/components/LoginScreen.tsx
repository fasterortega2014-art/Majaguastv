import React, { useEffect, useState } from 'react';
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
import { ARTWORK_ASSETS, BRAND_LOGO_PATH } from '../lib/defaultChannels';
import { PWAInstallButton } from './PWAInstallButton';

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
  const [mode, setMode] = useState<AuthMode>('login');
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
  const [logoError, setLogoError] = useState(false);

  const previewUsername = nameToUsername(firstName, lastName);

  const triggerAdminGoogleSignIn = async () => {
    setErrorMsg(null);
    setNeedsEmailProviderSetup(false);
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code !== 'auth/popup-closed-by-user') {
        setErrorMsg('No se pudo completar el acceso de administrador. Permite las ventanas emergentes e intenta de nuevo.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Discreet admin shortcut: Ctrl+Shift+A or opening /#admin or /?admin=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (window.location.hash === '#admin' || params.get('admin') === '1') {
      void triggerAdminGoogleSignIn();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        void triggerAdminGoogleSignIn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setNeedsEmailProviderSetup(false);
    setActiveField(nextMode === 'login' ? 'username' : 'firstName');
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
        setErrorMsg('Nombre/usuario o contraseña incorrectos. Si aún no tienes cuenta, regístrate en la pestaña Registrarse.');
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

  return (
    <div className="relative min-h-screen w-full bg-[#07110E] text-[#F4F7F5] flex flex-col justify-between overflow-hidden">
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

      {/* Subtle golden savanna top accent line */}
      <div className="relative z-10 h-0.5 w-full bg-gradient-to-r from-[#6BBF1A] via-[#F59E0B] to-[#6BBF1A] opacity-80" />

      {/* Main 1440px-native 2-column Smart TV entry stage */}
      <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-6 md:px-12 py-10 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          {/* Left Column: Brand identity & Llanos ISP TV experience overview */}
          <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-10">
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex items-center">
                  {!logoError ? (
                    <img
                      src={BRAND_LOGO_PATH}
                      alt="Majaguas.net16 C.A"
                      referrerPolicy="no-referrer"
                      onError={() => setLogoError(true)}
                      className="h-16 md:h-20 w-auto object-contain drop-shadow-[0_6px_24px_rgba(0,0,0,0.75)]"
                    />
                  ) : (
                    <span className="font-display text-3xl font-bold text-white tracking-tight drop-shadow">
                      Majaguas<span className="text-[#85E62E]">.net16 C.A</span>
                    </span>
                  )}
                </div>
                <PWAInstallButton compact />
              </div>

              <div className="space-y-4 max-w-xl">
                <p className="text-sm font-semibold text-amber-300 tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
                  Televisión Digital del Llano · Fibra Óptica Majaguas.net16
                </p>
                <h1 className="font-display text-4xl md:text-5xl font-bold text-white leading-[1.08] tracking-tight drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)]">
                  Tu televisión en vivo, directo en tu Smart TV.
                </h1>
                <p className="text-base text-slate-100/90 leading-relaxed drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]">
                  Regístrate con tu nombre, apellido y contraseña para solicitar acceso. Una vez aprobado por
                  Majaguas.net16 C.A, disfruta canales en español, noticias, deportes, novelas, comiquitas,
                  música latina y cine 24/7.
                </p>
              </div>
            </div>

            <div className="space-y-6 pt-6 border-t border-amber-200/20 max-w-xl">
              <div className="grid grid-cols-3 gap-6">
                <div>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-amber-300 drop-shadow">
                    HD / 4K
                  </p>
                  <p className="text-xs text-slate-200/85 mt-1">Señal adaptativa HLS</p>
                </div>
                <div>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-[#85E62E] drop-shadow">
                    EPG
                  </p>
                  <p className="text-xs text-slate-200/85 mt-1">Guía interactiva en vivo</p>
                </div>
                <div>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-white drop-shadow">
                    Smart TV
                  </p>
                  <p className="text-xs text-slate-200/85 mt-1">Control remoto y teclado</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-200/80">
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
          </div>

          {/* Right Column: Smart TV Client Login & Registration Card */}
          <div className="lg:col-span-6 flex items-center justify-center lg:justify-end">
            <div className="w-full max-w-[520px] bg-[#0B1713]/84 backdrop-blur-xl border border-amber-200/20 rounded-2xl p-7 md:p-9 space-y-6 shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-white">
                    {mode === 'login' ? 'Acceso de Clientes' : 'Registro de Cliente'}
                  </h2>
                  <p className="text-sm text-slate-300 mt-1">
                    {mode === 'login'
                      ? 'Ingresa con tu nombre y apellido o usuario'
                      : 'Crea tu cuenta y espera aprobación del administrador'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTvKeyboard((v) => !v)}
                  className={`tv-focus inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showTvKeyboard
                      ? 'bg-[#6BBF1A]/20 border-[#85E62E] text-[#85E62E]'
                      : 'bg-white/6 border-amber-200/15 text-slate-200 hover:bg-white/12'
                  }`}
                  title="Mostrar teclado en pantalla para control remoto Smart TV"
                >
                  <Keyboard className="w-4 h-4" />
                  Teclado TV
                </button>
              </div>

              {/* Segmented Mode Switcher: Iniciar Sesión / Registrarse */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07110E]/85 border border-amber-200/15">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`tv-focus h-10 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#6BBF1A] text-[#061104] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <LogIn className="w-4 h-4" />
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`tv-focus h-10 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#6BBF1A] text-[#061104] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  Registrarse
                </button>
              </div>

              {(errorMsg || authNotice) && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-950/60 border border-red-400/35 p-4 text-sm text-red-100 space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">{errorMsg || authNotice}</p>
                  </div>
                  {needsEmailProviderSetup && (
                    <a
                      href={consoleAuthUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#85E62E] hover:underline pl-6"
                    >
                      Habilitar Correo/Contraseña en Firebase Console
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="tv-username" className="block text-sm font-medium text-slate-100">
                      Nombre y Apellido o Usuario
                    </label>
                    <input
                      id="tv-username"
                      type="text"
                      autoComplete="username"
                      value={username}
                      onFocus={() => setActiveField('username')}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ej. Carlos Méndez o carlos.mendez"
                      className={`tv-focus w-full h-12 px-4 rounded-xl bg-[#07110E]/85 border text-base text-white placeholder:text-slate-400 transition-colors ${
                        activeField === 'username' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                      }`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="tv-password" className="block text-sm font-medium text-slate-100">
                      Contraseña
                    </label>
                    <div className="relative">
                      <input
                        id="tv-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onFocus={() => setActiveField('password')}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className={`tv-focus w-full h-12 pl-4 pr-12 rounded-xl bg-[#07110E]/85 border text-base text-white placeholder:text-slate-400 transition-colors ${
                          activeField === 'password' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="tv-focus absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="tv-focus w-full h-12 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] disabled:opacity-60 text-[#061104] font-semibold text-base inline-flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#6BBF1A]/20 cursor-pointer"
                  >
                    {submitting ? 'Verificando acceso...' : 'Iniciar Sesión en Smart TV'}
                    {!submitting && <ArrowRight className="w-4 h-4" />}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label htmlFor="tv-firstname" className="block text-sm font-medium text-slate-100">
                        Nombre
                      </label>
                      <input
                        id="tv-firstname"
                        type="text"
                        autoComplete="given-name"
                        value={firstName}
                        onFocus={() => setActiveField('firstName')}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="ej. Carlos"
                        className={`tv-focus w-full h-12 px-4 rounded-xl bg-[#07110E]/85 border text-base text-white placeholder:text-slate-400 transition-colors ${
                          activeField === 'firstName' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="tv-lastname" className="block text-sm font-medium text-slate-100">
                        Apellido
                      </label>
                      <input
                        id="tv-lastname"
                        type="text"
                        autoComplete="family-name"
                        value={lastName}
                        onFocus={() => setActiveField('lastName')}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="ej. Méndez"
                        className={`tv-focus w-full h-12 px-4 rounded-xl bg-[#07110E]/85 border text-base text-white placeholder:text-slate-400 transition-colors ${
                          activeField === 'lastName' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                    </div>
                  </div>

                  {previewUsername.length >= 3 && (
                    <p className="text-xs text-slate-300/90">
                      Usuario asignado:{' '}
                      <span className="font-mono text-amber-300 font-medium">{previewUsername}</span>
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="tv-reg-password" className="block text-sm font-medium text-slate-100">
                      Contraseña
                    </label>
                    <div className="relative">
                      <input
                        id="tv-reg-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onFocus={() => setActiveField('password')}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className={`tv-focus w-full h-12 pl-4 pr-12 rounded-xl bg-[#07110E]/85 border text-base text-white placeholder:text-slate-400 transition-colors ${
                          activeField === 'password' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="tv-focus absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="tv-confirm-password" className="block text-sm font-medium text-slate-100">
                      Confirmar contraseña
                    </label>
                    <input
                      id="tv-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onFocus={() => setActiveField('confirmPassword')}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repite tu contraseña"
                      className={`tv-focus w-full h-12 px-4 rounded-xl bg-[#07110E]/85 border text-base text-white placeholder:text-slate-400 transition-colors ${
                        activeField === 'confirmPassword' ? 'border-[#85E62E]/80' : 'border-amber-200/15'
                      }`}
                    />
                  </div>

                  <p className="text-xs text-slate-300/85 leading-relaxed">
                    Al enviar tu registro, el administrador de Majaguas.net16 C.A verificará tus datos y
                    aprobará tu acceso a la televisión.
                  </p>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="tv-focus w-full h-12 rounded-xl bg-gradient-to-r from-[#6BBF1A] to-[#84DF2C] hover:from-[#79D120] hover:to-[#95F238] disabled:opacity-60 text-[#061104] font-semibold text-base inline-flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#6BBF1A]/20 cursor-pointer"
                  >
                    {submitting ? 'Enviando solicitud...' : 'Registrarse y Solicitar Acceso'}
                    {!submitting && <ArrowRight className="w-4 h-4" />}
                  </button>
                </form>
              )}

              {/* On-Screen Smart TV Virtual Keyboard (D-Pad Friendly) */}
              {showTvKeyboard && (
                <div className="rounded-xl bg-[#07110E]/90 border border-amber-200/15 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300 px-1">
                    <span>
                      Escribiendo en:{' '}
                      <strong className="text-[#85E62E]">{activeFieldLabel[activeField]}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={cycleField}
                      className="tv-focus text-xs text-amber-300 hover:text-amber-200 underline cursor-pointer"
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
                              onClick={() => handleVirtualKey(k)}
                              className="tv-focus h-9 rounded-md bg-[#14261F] hover:bg-[#6BBF1A] hover:text-[#071104] text-sm font-mono text-white transition-colors cursor-pointer"
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setUppercase((u) => !u)}
                        className={`tv-focus h-9 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          uppercase
                            ? 'bg-[#6BBF1A] text-[#071104]'
                            : 'bg-[#14261F] text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        {uppercase ? 'MAYÚS ON' : 'Mayús'}
                      </button>
                      <button
                        type="button"
                        onClick={handleVirtualBackspace}
                        className="tv-focus h-9 rounded-md bg-[#14261F] hover:bg-white/15 text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Delete className="w-3.5 h-3.5" />
                        Borrar
                      </button>
                      <button
                        type="button"
                        onClick={handleVirtualClear}
                        className="tv-focus h-9 rounded-md bg-[#14261F] hover:bg-white/15 text-xs font-medium text-slate-200 cursor-pointer"
                      >
                        Limpiar
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Clean quiet footer (clicking company name opens discreet owner portal) */}
      <footer className="relative z-10 w-full max-w-[1360px] mx-auto px-6 md:px-12 py-5 border-t border-amber-200/12 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-300/80">
        <span>
          © {new Date().getFullYear()}{' '}
          <button
            type="button"
            onClick={() => void triggerAdminGoogleSignIn()}
            className="hover:text-amber-200 transition-colors cursor-pointer"
          >
            Majaguas.net16 C.A
          </button>{' '}
          — Internet Fibra Óptica y Televisión del Llano
        </span>
        <span>Compatible con Android TV · WebOS · Tizen · Navegador Smart TV</span>
      </footer>
    </div>
  );
};
