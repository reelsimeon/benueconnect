import React from 'react';
import { BadgeCheck } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showVerified?: boolean;
  showText?: boolean;
  animated?: boolean;
  className?: string;
}

const WRAP_SIZE = {
  sm: 'w-9 h-9 p-[2px]',
  md: 'w-11 h-11 p-[2.5px]',
  lg: 'w-16 h-16 p-[3px]',
  xl: 'w-28 h-28 sm:w-32 sm:h-32 p-[4px]',
} as const;

const IMG_SIZE = {
  sm: 'w-[84%] h-[84%]',
  md: 'w-[84%] h-[84%]',
  lg: 'w-[86%] h-[86%]',
  xl: 'w-[86%] h-[86%]',
} as const;

const TEXT_SIZE = {
  sm: 'text-lg sm:text-xl',
  md: 'text-xl sm:text-2xl',
  lg: 'text-3xl sm:text-4xl',
  xl: 'text-4xl sm:text-5xl',
} as const;

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showVerified = true,
  showText = true,
  animated = true,
  className = '',
}) => {
  return (
    <div className={`flex items-center gap-3 min-w-0 shrink-0 ${className}`}>
      <div
        className={`relative rounded-full shrink-0 ${WRAP_SIZE[size]} ${
          animated ? 'animate-logo-float' : ''
        }`}
      >
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-full logo-ring-conic opacity-95 ${
            animated ? 'animate-conic-spin' : ''
          }`}
        />
        <div className="relative z-10 w-full h-full logo-medallion flex items-center justify-center overflow-hidden">
          <img
            src={APP_CONFIG.assets.logo}
            alt={APP_CONFIG.name}
            className={`${IMG_SIZE[size]} object-contain ${
              animated ? 'animate-heartbeat' : ''
            }`}
          />
        </div>
      </div>

      {showText && (
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`font-display font-extrabold tracking-tight text-white whitespace-nowrap drop-shadow-[0_2px_10px_rgba(192,132,252,0.35)] ${TEXT_SIZE[size]}`}
          >
            {APP_CONFIG.name}
          </span>
          {showVerified && (
            <BadgeCheck
              className={`${
                size === 'xl' || size === 'lg' ? 'w-6 h-6' : 'w-4 h-4'
              } text-[#C084FC] shrink-0 fill-[#9D4EDD]/30`}
              aria-label="Verified"
            />
          )}
        </div>
      )}
    </div>
  );
};

interface AnimatedLaunchOverlayProps {
  visible: boolean;
  onSkip: () => void;
}

export const AnimatedLaunchOverlay: React.FC<AnimatedLaunchOverlayProps> = ({
  visible,
  onSkip,
}) => {
  if (!visible) return null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSkip}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onSkip();
      }}
      aria-label="Enter Benue Connect"
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-[#0E0A19]/96 backdrop-blur-2xl cursor-pointer overflow-hidden px-6"
    >
      {/* Drifting Liquid Aurora Orbs */}
      <div
        aria-hidden="true"
        className="absolute -top-24 -left-20 w-80 h-80 rounded-full bg-[#E04862]/30 blur-[90px] animate-aurora-a"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-24 -right-20 w-96 h-96 rounded-full bg-[#7C3AED]/35 blur-[100px] animate-aurora-b"
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-full bg-gradient-to-tr from-[#FF7B6B]/25 via-[#E04862]/20 to-[#7C3AED]/30 blur-2xl animate-pulse"
          />
          <BrandLogo size="xl" showText={false} animated />
        </div>

        <h1 className="mt-7 font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
          {APP_CONFIG.name}
        </h1>
        <p className="mt-2 text-sm sm:text-base font-medium text-purple-100/75 max-w-xs">
          Real connections across Benue, live right now.
        </p>

        {/* Animated Heartbeat Wave Echoing Uploaded Logo */}
        <svg
          viewBox="0 0 320 40"
          className="mt-7 w-56 sm:w-64 h-8"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="launchWaveGrad" x1="0" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF7B6B" />
              <stop offset="50%" stopColor="#E04862" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
          <path
            d="M0 20 H100 L118 20 L132 6 L146 34 L160 12 L174 28 L188 20 H320"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M0 20 H100 L118 20 L132 6 L146 34 L160 12 L174 28 L188 20 H320"
            stroke="url(#launchWaveGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-wave-dash"
          />
        </svg>

        <span className="mt-6 text-[11px] font-semibold uppercase tracking-[0.22em] text-purple-200/50">
          Tap to enter
        </span>
      </div>
    </div>
  );
};
