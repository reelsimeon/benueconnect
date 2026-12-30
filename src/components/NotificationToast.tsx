import React from 'react';
import { Bell, X } from 'lucide-react';
import { Avatar } from './Avatar';

export interface ToastAlert {
  id: string;
  title: string;
  body: string;
  avatarUrl?: string;
  senderName?: string;
  targetTab?: 'explore' | 'discover' | 'chats' | 'sparks';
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
      <div className="flex items-start gap-3 rounded-2xl glass-card p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)] border-[#E04862]/35">
        <button
          type="button"
          onClick={() => onOpen(alert)}
          className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
        >
          {alert.senderName ? (
            <Avatar src={alert.avatarUrl} name={alert.senderName} size="sm" online />
          ) : (
            <div className="w-9 h-9 rounded-full logo-glow text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{alert.title}</p>
            <p className="text-xs text-purple-100/75 line-clamp-2 mt-0.5">{alert.body}</p>
          </div>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss alert"
          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-purple-200/60 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
