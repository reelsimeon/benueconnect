import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Heart, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { BrandLogo } from './BrandLogo';

interface TelegramWelcomeScreenProps {
  botUsername: string;
  telegramBotReady: boolean;
  authError: string | null;
  onWidgetAuth: (payload: Record<string, unknown>) => Promise<void>;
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
}) => {
  const widgetContainerRef = useRef<HTMLDivElement | null>(null);
  const [widgetError, setWidgetError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const openTelegramUrl = botUsername
    ? `https://t.me/${botUsername}`
    : APP_CONFIG.adminTelegramUrl;

  useEffect(() => {
    if (!botUsername || !telegramBotReady || !widgetContainerRef.current) return;

    window.onBenueTelegramAuth = (user: Record<string, unknown>) => {
      setWidgetError(null);
      setSigningIn(true);
      void onWidgetAuth(user)
        .catch((err) => {
          setWidgetError(err instanceof Error ? err.message : 'Unable to sign in right now.');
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
  }, [botUsername, telegramBotReady, onWidgetAuth]);

  const errorText = widgetError || authError;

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

      <div className="relative z-10 w-full max-w-lg rounded-[34px] glass-card p-7 sm:p-10 text-center overflow-hidden">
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

          <h1 className="mt-7 font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.05]">
            {APP_CONFIG.name}
          </h1>

          <p className="mt-3 text-sm sm:text-base text-purple-100/80 max-w-sm leading-relaxed">
            Meet real young adults across Benue. Live map, instant photo chat, and real-time vibes synced with your Telegram account.
          </p>

          {/* Animated heartbeat wave */}
          <svg
            viewBox="0 0 320 34"
            className="mt-5 w-56 h-7"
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
          <div className="mt-6 grid grid-cols-3 gap-2.5 w-full">
            {[
              { icon: MapPin, label: 'Live Map' },
              { icon: MessageCircle, label: 'Photo Chat' },
              { icon: Heart, label: 'Real People' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="rounded-2xl glass-card-subtle py-3 px-2 flex flex-col items-center gap-1.5"
                >
                  <Icon className="w-4 h-4 text-[#FF9B85]" />
                  <span className="text-[11px] font-semibold text-purple-100/90">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>

          {errorText && (
            <p className="mt-5 w-full rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-2.5 text-xs text-rose-100">
              {errorText}
            </p>
          )}

          {/* Official Telegram Login Widget (renders when bot username & token are configured) */}
          {botUsername && telegramBotReady && (
            <div className="mt-6 flex flex-col items-center gap-2">
              <div ref={widgetContainerRef} className="min-h-[42px] flex items-center justify-center" />
              {signingIn && (
                <p className="text-xs text-purple-100/75">Syncing your Telegram profile...</p>
              )}
            </div>
          )}

          <a
            href={openTelegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 w-full min-h-[50px] px-6 rounded-2xl btn-coral text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
          >
            {botUsername ? 'Open in Telegram' : 'Continue via Telegram'}
            <ExternalLink className="w-4 h-4" />
          </a>

          <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-purple-200/60">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            Stays signed in automatically once connected to your Telegram account.
          </p>
        </div>
      </div>
    </div>
  );
};
