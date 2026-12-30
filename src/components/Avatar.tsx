import React, { useState } from 'react';
import { getInitials, isValidImageUrl } from '../utils/geo';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'rounded';
  online?: boolean;
  showOnlineDot?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-20 h-20 text-xl',
} as const;

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  shape = 'circle',
  online = false,
  showOnlineDot = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const canRender = isValidImageUrl(src) && !failed;
  const radiusClass = shape === 'rounded' ? 'rounded-2xl' : 'rounded-full';
  const ringClass = online
    ? 'ring-2 ring-emerald-400/90 shadow-[0_0_12px_rgba(52,211,153,0.3)]'
    : 'ring-1 ring-white/15';

  return (
    <div className={`relative shrink-0 ${className}`}>
      <div
        className={`relative overflow-hidden flex items-center justify-center font-semibold bg-gradient-to-br from-[#2C2142] to-[#1A1329] text-purple-100 select-none ${SIZE_MAP[size]} ${radiusClass} ${ringClass}`}
      >
        {canRender ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>
      {showOnlineDot && online && (
        <span
          aria-label="Online"
          className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#1E192D]"
        />
      )}
    </div>
  );
};
