import React from 'react';
import { BadgeCheck } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showVerified?: boolean;
  showText?: boolean;
}

const CIRCLE_SIZE = {
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-12 h-12',
} as const;

const ICON_SIZE = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
} as const;

export const InterlockingHeartsMark: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="bcHeartGrad" x1="4" y1="6" x2="28" y2="26" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF9B85" />
        <stop offset="55%" stopColor="#E04862" />
        <stop offset="100%" stopColor="#C084FC" />
      </linearGradient>
    </defs>
    {/* Left interlocking heart */}
    <path
      d="M12.5 23.5C12.5 23.5 5 18.7 5 12.9C5 9.9 7.3 7.8 10 7.8C11.7 7.8 13.1 8.6 14 9.9C14.9 8.6 16.3 7.8 18 7.8C20.7 7.8 23 9.9 23 12.9"
      stroke="url(#bcHeartGrad)"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Right interlocking heart overlapping cleanly */}
    <path
      d="M19.5 24.4C19.5 24.4 12.2 19.7 12.2 14.3C12.2 11.7 14.2 9.8 16.6 9.8C18.1 9.8 19.3 10.6 20.1 11.7C20.9 10.6 22.1 9.8 23.6 9.8C26 9.8 28 11.7 28 14.3C28 19.7 19.5 24.4 19.5 24.4Z"
      stroke="url(#bcHeartGrad)"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showVerified = true,
  showText = true,
}) => {
  return (
    <div className="flex items-center gap-2.5 min-w-0 shrink-0">
      <div
        className={`${CIRCLE_SIZE[size]} rounded-full logo-glow flex items-center justify-center shrink-0`}
      >
        <InterlockingHeartsMark className={ICON_SIZE[size]} />
      </div>
      {showText && (
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            {APP_CONFIG.name}
          </span>
          {showVerified && (
            <BadgeCheck
              className="w-4 h-4 text-[#A855F7] shrink-0 fill-[#A855F7]/20"
              aria-label="Verified platform"
            />
          )}
        </div>
      )}
    </div>
  );
};
