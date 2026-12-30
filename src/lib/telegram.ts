export interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe: {
    user?: TelegramWebAppUser;
    start_param?: string;
  };
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred: (type: 'success' | 'warning' | 'error') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp || null;
}

export function initTelegramMiniApp(): {
  isInsideTelegram: boolean;
  initData: string;
  user: TelegramWebAppUser | null;
} {
  const tg = getTelegramWebApp();
  if (!tg) {
    return { isInsideTelegram: false, initData: '', user: null };
  }

  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#120E1D');
    tg.setBackgroundColor?.('#120E1D');
  } catch {
    // Non-blocking when previewed outside Telegram
  }

  const user = tg.initDataUnsafe?.user || null;
  const initData = tg.initData || '';
  return {
    isInsideTelegram: Boolean(initData && user?.id),
    initData,
    user,
  };
}

export function triggerHaptic(
  style: 'light' | 'medium' | 'success' | 'warning' | 'error' = 'light'
): void {
  try {
    const haptic = getTelegramWebApp()?.HapticFeedback;
    if (!haptic) return;
    if (style === 'success' || style === 'warning' || style === 'error') {
      haptic.notificationOccurred(style);
    } else {
      haptic.impactOccurred(style);
    }
  } catch {
    // Ignore outside Telegram
  }
}
