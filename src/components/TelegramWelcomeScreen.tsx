import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Eye,
  EyeOff,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { BrandLogo } from './BrandLogo';

interface TelegramWelcomeScreenProps {
  botUsername: string;
  telegramBotReady: boolean;
  authError: string | null;
  onWidgetAuth: (payload: Record<string, unknown>) => Promise<void>;
  onPhoneRegister: (params: {
    displayName: string;
    phone: string;
    password: string;
    confirmedAdult: boolean;
  }) => Promise<void>;
  onPhoneLogin: (params: { phone: string; password: string }) => Promise<void>;
}

declare global {
  interface Window {
    onBenueTelegramAuth?: (user: Record<string, unknown>) => void;
  }
}

export const TelegramWelcomeScreen: React.FC<TelegramWelcomeScreenProps> = ({
  botUsername,
  telegramBotReady,
  authError,
  onWidgetAuth,
  onPhoneRegister,
  onPhoneLogin,
}) => {
  const widgetContainerRef = useRef<HTMLDivElement | null>(null);
  const [authTab, setAuthTab] = useState<'telegram' | 'phone'>('telegram');
  const [showBrowserWidget, setShowBrowserWidget] = useState(false);
  const [phoneMode, setPhoneMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmedAdult, setConfirmedAdult] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : '';

  const openTelegramUrl = botUsername
    ? `https://t.me/${botUsername}`
    : APP_CONFIG.adminTelegramUrl;

  useEffect(() => {
    if (
      authTab !== 'telegram' ||
      !showBrowserWidget ||
      !botUsername ||
      !telegramBotReady ||
      !widgetContainerRef.current
    ) {
      return;
    }

    window.onBenueTelegramAuth = (user: Record<string, unknown>) => {
      setFormError(null);
      setSigningIn(true);
      void onWidgetAuth(user)
        .catch((err) => {
          setFormError(err instanceof Error ? err.message : 'Unable to sign in right now.');
        })
        .finally(() => setSigningIn(false));
    };

    const container = widgetContainerRef.current;
    container.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', botUsername);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-radius', '14');
    script.setAttribute('data-request-access', 'write');
    script.setAttribute('data-onauth', 'onBenueTelegramAuth(user)');
    container.appendChild(script);

    return () => {
      delete window.onBenueTelegramAuth;
      container.innerHTML = '';
    };
  }, [authTab, showBrowserWidget, botUsername, telegramBotReady, onWidgetAuth]);

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanPhone = phone.trim();
    if (!cleanPhone) {
      setFormError('Enter your phone number.');
      return;
    }
    if (password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }
    if (phoneMode === 'register') {
      if (displayName.trim().length < 2) {
        setFormError('Enter your name to create your account.');
        return;
      }
      if (!confirmedAdult) {
        setFormError('Confirm you are 18 or older to join.');
        return;
      }
    }

    setSigningIn(true);
    try {
      if (phoneMode === 'register') {
        await onPhoneRegister({
          displayName: displayName.trim(),
          phone: cleanPhone,
          password,
          confirmedAdult,
        });
      } else {
        await onPhoneLogin({
          phone: cleanPhone,
          password,
        });
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setSigningIn(false);
    }
  };

  const errorText = formError || authError;

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Drifting Liquid Aurora Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-28 -left-24 w-96 h-96 rounded-full bg-[#E04862]/28 blur-[110px] animate-aurora-a"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-28 -right-24 w-[28rem] h-[28rem] rounded-full bg-[#7C3AED]/34 blur-[120px] animate-aurora-b"
      />

      <div className="relative z-10 w-full max-w-lg rounded-[34px] glass-card p-6 sm:p-9 text-center overflow-hidden">
        {/* Specular Liquid Glass sheen sweep */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-36 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-sheen"
        />

        <div className="flex flex-col items-center">
          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute -inset-5 rounded-full bg-gradient-to-tr from-[#FF7B6B]/30 via-[#E04862]/25 to-[#8B5CF6]/35 blur-2xl animate-pulse"
            />
            <BrandLogo size="xl" showText={false} animated />
          </div>

          <h1 className="mt-6 font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.05]">
            {APP_CONFIG.name}
          </h1>

          <p className="mt-2.5 text-sm sm:text-base text-purple-100/80 max-w-sm leading-relaxed">
            Meet real young adults across Benue. Continue with Telegram or register with your phone number.
          </p>

          {/* Animated heartbeat wave */}
          <svg
            viewBox="0 0 320 34"
            className="mt-4 w-52 h-6"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="welcomeWaveGrad" x1="0" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FF7B6B" />
                <stop offset="50%" stopColor="#E04862" />
                <stop offset="100%" stopColor="#8B5CF6" />
              </linearGradient>
            </defs>
            <path
              d="M0 17 H106 L122 17 L136 5 L148 29 L162 10 L176 24 L188 17 H320"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M0 17 H106 L122 17 L136 5 L148 29 L162 10 L176 24 L188 17 H320"
              stroke="url(#welcomeWaveGrad)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-wave-dash"
            />
          </svg>

          {/* Highlights Row */}
          <div className="mt-5 grid grid-cols-3 gap-2.5 w-full">
            {[
              { icon: MapPin, label: 'Live Map' },
              { icon: MessageCircle, label: 'Photo Chat' },
              { icon: Heart, label: 'Real People' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="rounded-2xl glass-card-subtle py-2.5 px-2 flex flex-col items-center gap-1"
                >
                  <Icon className="w-4 h-4 text-[#FF9B85]" />
                  <span className="text-[11px] font-semibold text-purple-100/90">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Auth Method Switcher */}
          <div className="mt-5 w-full grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/[0.06] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setAuthTab('telegram');
                setFormError(null);
              }}
              className={`min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer ${
                authTab === 'telegram'
                  ? 'bg-gradient-to-r from-[#E86A58] to-[#E04862] text-white shadow-lg shadow-[#E04862]/25'
                  : 'text-purple-100/70 hover:text-white'
              }`}
            >
              Telegram
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('phone');
                setFormError(null);
              }}
              className={`min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                authTab === 'phone'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#9D4EDD] text-white shadow-lg shadow-[#7C3AED]/25'
                  : 'text-purple-100/70 hover:text-white'
              }`}
            >
              <Phone className="w-3.5 h-3.5" />
              Phone & Password
            </button>
          </div>

          {errorText && (
            <p className="mt-4 w-full rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-2.5 text-xs text-rose-100">
              {errorText}
            </p>
          )}

          {authTab === 'telegram' ? (
            <div className="w-full">
              <a
                href={openTelegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 w-full min-h-[50px] px-6 rounded-2xl btn-coral text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
              >
                {botUsername ? 'Open in Telegram' : 'Continue via Telegram'}
                <ExternalLink className="w-4 h-4" />
              </a>

              <p className="mt-2.5 text-[11px] text-purple-200/65 leading-relaxed">
                Opens directly in Telegram and signs you in automatically. No Telegram app? Use{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('phone');
                    setFormError(null);
                  }}
                  className="text-[#FF9B85] font-semibold underline underline-offset-2 cursor-pointer"
                >
                  Phone &amp; Password
                </button>{' '}
                instead.
              </p>

              {botUsername && telegramBotReady && (
                <div className="mt-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowBrowserWidget((prev) => !prev)}
                    className="text-[11px] font-semibold text-purple-200/70 hover:text-white transition-colors cursor-pointer"
                  >
                    {showBrowserWidget
                      ? 'Hide browser login widget'
                      : 'Sign in with Telegram browser widget'}
                  </button>

                  {showBrowserWidget && (
                    <div className="mt-3 flex flex-col items-center gap-2">
                      <div
                        ref={widgetContainerRef}
                        className="min-h-[42px] flex items-center justify-center"
                      />
                      {signingIn && (
                        <p className="text-xs text-purple-100/75">
                          Syncing your Telegram profile...
                        </p>
                      )}
                      {currentHost && (
                        <p className="text-[10px] text-purple-200/50 leading-relaxed max-w-xs">
                          If Telegram asks to verify this domain, link{' '}
                          <span className="font-mono-data text-purple-100/80">{currentHost}</span>{' '}
                          with <span className="font-mono-data">/setdomain</span> in @BotFather.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handlePhoneSubmit} className="mt-4 w-full text-left space-y-3">
              <div className="flex items-center justify-center gap-4 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setPhoneMode('login');
                    setFormError(null);
                  }}
                  className={`text-xs font-bold pb-1 border-b-2 transition-colors cursor-pointer ${
                    phoneMode === 'login'
                      ? 'text-white border-[#FF9B85]'
                      : 'text-purple-200/55 border-transparent hover:text-purple-100'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhoneMode('register');
                    setFormError(null);
                  }}
                  className={`text-xs font-bold pb-1 border-b-2 transition-colors cursor-pointer ${
                    phoneMode === 'register'
                      ? 'text-white border-[#FF9B85]'
                      : 'text-purple-200/55 border-transparent hover:text-purple-100'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {phoneMode === 'register' && (
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-purple-100/80">Your Name</span>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Terrence"
                    className="w-full min-h-[44px] rounded-2xl bg-white/[0.06] border border-white/12 px-4 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:border-[#9D4EDD]/70"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-purple-100/80">Phone Number</span>
                <input
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0801 234 5678 or +234..."
                  className="w-full min-h-[44px] rounded-2xl bg-white/[0.06] border border-white/12 px-4 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:border-[#9D4EDD]/70"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-purple-100/80">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete={phoneMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={phoneMode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                    className="w-full min-h-[44px] rounded-2xl bg-white/[0.06] border border-white/12 pl-4 pr-11 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:border-[#9D4EDD]/70"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-purple-200/60 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              {phoneMode === 'register' && (
                <label className="flex items-center gap-2.5 pt-1 text-xs text-purple-100/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmedAdult}
                    onChange={(e) => setConfirmedAdult(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#E04862]"
                  />
                  I confirm I am 18 years or older.
                </label>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="mt-2 w-full min-h-[48px] px-6 rounded-2xl btn-coral text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
              >
                {signingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                {phoneMode === 'register' ? 'Create Account & Sign In' : 'Sign In'}
              </button>
            </form>
          )}

          <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-purple-200/60">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            Stays signed in automatically on this device after you log in once.
          </p>
        </div>
      </div>
    </div>
  );
};
