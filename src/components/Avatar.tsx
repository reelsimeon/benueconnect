import React, { useState } from 'react';
import { getInitials, isValidImageUrl } from '../utils/geo';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: 'none' | 'emerald' | 'slate';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
} as const;

const RING_MAP = {
  none: '',
  emerald: 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900',
  slate: 'ring-2 ring-slate-300 dark:ring-slate-700 ring-offset-2 ring-offset-white dark:ring-offset-slate-900',
} as const;

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  ring = 'none',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const canRender = isValidImageUrl(src) && !failed;

  return (
    <div
      className={`relative shrink-0 rounded-full overflow-hidden flex items-center justify-center font-semibold bg-emerald-800/10 dark:bg-emerald-400/15 text-emerald-800 dark:text-emerald-200 select-none ${SIZE_MAP[size]} ${RING_MAP[ring]} ${className}`}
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
  );
};
