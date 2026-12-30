import React from 'react';
import { Bell, X } from 'lucide-react';
import { Avatar } from './Avatar';

export interface ToastAlert {
  id: string;
  title: string;
  body: string;
  avatarUrl?: string;
  senderName?: string;
  targetTab?: 'chat' | 'matches' | 'map';
  targetId?: string;
}

interface NotificationToastProps {
  alert: ToastAlert | null;
  onDismiss: () => void;
  onOpen: (alert: ToastAlert) => void;
}

export const NotificationToast: React.FC<NotificationToastProps> = ({
  alert,
  onDismiss,
  onOpen,
}) => {
  if (!alert) return null;

  return (
    <div className="fixed top-4 right-4 z-[60] max-w-sm w-[calc(100%-2rem)] animate-toast-in">
      <div className="flex items-start gap-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-emerald-200 dark:border-emerald-900 p-3.5 shadow-lg">
        <button
          type="button"
          onClick={() => onOpen(alert)}
          className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
        >
          {alert.senderName ? (
            <Avatar src={alert.avatarUrl} name={alert.senderName} size="sm" ring="emerald" />
          ) : (
            <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {alert.title}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
              {alert.body}
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
