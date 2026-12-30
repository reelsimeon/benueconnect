import React from 'react';
import { BellRing, Lock, MapPin, ShieldCheck, Users } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

interface WelcomeAuthScreenProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
}

export const WelcomeAuthScreen: React.FC<WelcomeAuthScreenProps> = ({
  onSignIn,
  signingIn,
  authError,
}) => {
  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#F6F8F7] dark:bg-[#0B1210]">
      {/* Left Hero Visual (Full-height aerial Benue River vista) */}
      <div className="relative lg:w-[54%] min-h-[300px] lg:min-h-screen overflow-hidden bg-slate-900">
        <img
          src={APP_CONFIG.assets.heroBg}
          alt="Aerial golden hour view of Benue River and Makurdi bridge"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/20" />
        <div className="absolute inset-0 flex flex-col justify-between p-6 lg:p-12">
          <div className="flex items-center gap-3">
            <img
              src={APP_CONFIG.assets.appIcon}
              alt={`${APP_CONFIG.name} icon`}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl shadow-md object-cover"
            />
            <span className="font-display text-xl font-bold tracking-tight text-white">
              {APP_CONFIG.name}
            </span>
          </div>

          <div className="max-w-xl">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
              Meet people nearby on a live map built for real connections.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-200 leading-relaxed max-w-md">
              Accurate live GPS proximity, instant push alerts for match requests and messages, and end-to-end encrypted conversations retained for 30 days.
            </p>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="flex-1 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
        <div className="w-full max-w-md mx-auto">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Sign in to {APP_CONFIG.name}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Adults 18+ only. Your account syncs securely across all your devices with Google authentication.
          </p>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="mt-7 w-full min-h-[48px] flex items-center justify-center gap-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold px-5 py-3 shadow-sm transition-all cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.44-1.57 4.22-5.51 4.22-3.32 0-6.03-2.75-6.03-6.15s2.71-6.15 6.03-6.15c1.89 0 3.16.8 3.88 1.5l2.64-2.55C17.01 3.09 14.81 2.1 12.17 2.1 6.72 2.1 2.3 6.52 2.3 11.97s4.42 9.87 9.87 9.87c5.69 0 9.47-4 9.47-9.64 0-.65-.07-1.14-.29-1.1Z"
              />
            </svg>
            {signingIn ? 'Signing in...' : 'Continue with Google'}
          </button>

          {authError && (
            <p className="mt-3 text-sm text-rose-600 dark:text-rose-400" role="alert">
              {authError}
            </p>
          )}

          <div className="mt-9 pt-7 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live Snap Map & GPS Distance
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Real-time Haversine distance computed from live device coordinates. You control sharing anytime.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  30-Day Encrypted Messaging
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Messages are encrypted client-side before storage and automatically removed after 30 days.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <BellRing className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Instant Push Notifications
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Firebase Cloud Messaging delivers immediate alerts for new messages and match requests.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Users className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Online & Offline Directory
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Search any registered @username across the full member database anytime.
                </p>
              </div>
            </div>
          </div>

          <p className="mt-8 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            Integrates Google Maps Platform. Subject to Google Maps End User Terms.
          </p>
        </div>
      </div>
    </div>
  );
};
