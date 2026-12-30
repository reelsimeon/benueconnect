import { getMessaging, getToken, isSupported, onMessage, type MessagePayload } from 'firebase/messaging';
import { APP_CONFIG } from '../config/appConfig';
import { FIREBASE_CONFIG, firebaseApp } from './firebase';

export type PushPermissionState = NotificationPermission | 'unsupported';

export function getNotificationPermission(): PushPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function isFcmSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) {
    return false;
  }
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

export async function registerMessagingServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const query = new URLSearchParams({
      apiKey: FIREBASE_CONFIG.apiKey,
      projectId: FIREBASE_CONFIG.projectId,
      messagingSenderId: FIREBASE_CONFIG.messagingSenderId,
      appId: FIREBASE_CONFIG.appId,
    }).toString();

    const registration = await navigator.serviceWorker.register(
      `/firebase-messaging-sw.js?${query}`,
      { scope: '/' }
    );
    await navigator.serviceWorker.ready;
    return registration;
  } catch (err) {
    console.warn('[Benue Connect] Service worker registration skipped:', err);
    return null;
  }
}

export interface PushEnableResult {
  permission: PushPermissionState;
  token: string | null;
  vapidConfigured: boolean;
  swRegistered: boolean;
  message: string;
}

export async function enableWebPushNotifications(): Promise<PushEnableResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      permission: 'unsupported',
      token: null,
      vapidConfigured: Boolean(import.meta.env.VITE_FIREBASE_VAPID_KEY),
      swRegistered: false,
      message: 'This browser does not support web push notifications.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      permission,
      token: null,
      vapidConfigured: Boolean(import.meta.env.VITE_FIREBASE_VAPID_KEY),
      swRegistered: false,
      message:
        permission === 'denied'
          ? 'Notifications are blocked in browser settings. Enable them to receive instant alerts.'
          : 'Notification permission was dismissed.',
    };
  }

  const registration = await registerMessagingServiceWorker();
  const vapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim();

  if (!vapidKey) {
    return {
      permission,
      token: null,
      vapidConfigured: false,
      swRegistered: Boolean(registration),
      message:
        'Browser alerts enabled. Add VITE_FIREBASE_VAPID_KEY to generate a full background FCM token.',
    };
  }

  const supported = await isFcmSupported();
  if (!supported || !registration) {
    return {
      permission,
      token: null,
      vapidConfigured: true,
      swRegistered: Boolean(registration),
      message: 'Browser alerts active. Background FCM is not supported on this device.',
    };
  }

  try {
    const messaging = getMessaging(firebaseApp);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    return {
      permission,
      token: token || null,
      vapidConfigured: true,
      swRegistered: true,
      message: token
        ? 'Firebase Cloud Messaging push alerts are active on this device.'
        : 'Permission granted, waiting for FCM device token.',
    };
  } catch (err) {
    console.warn('[Benue Connect] FCM getToken failed:', err);
    return {
      permission,
      token: null,
      vapidConfigured: true,
      swRegistered: Boolean(registration),
      message:
        'Browser notifications are active. Check your Firebase VAPID key to finish FCM token registration.',
    };
  }
}

export async function subscribeForegroundFcm(
  handler: (payload: MessagePayload) => void
): Promise<(() => void) | null> {
  const supported = await isFcmSupported();
  if (!supported) return null;
  try {
    const messaging = getMessaging(firebaseApp);
    return onMessage(messaging, handler);
  } catch {
    return null;
  }
}

export async function showNativeNotification(params: {
  title: string;
  body: string;
  tag?: string;
  targetTab?: string;
  targetId?: string;
}): Promise<boolean> {
  if (getNotificationPermission() !== 'granted') return false;
  const options: NotificationOptions = {
    body: params.body,
    icon: APP_CONFIG.assets.appIcon,
    badge: APP_CONFIG.assets.appIcon,
    tag: params.tag || 'benue-connect-alert',
    data: {
      url: `/?tab=${encodeURIComponent(params.targetTab || 'chat')}${
        params.targetId ? `&targetId=${encodeURIComponent(params.targetId)}` : ''
      }`,
      tab: params.targetTab || 'chat',
      targetId: params.targetId || '',
    },
  };

  try {
    const reg = await navigator.serviceWorker?.getRegistration('/');
    if (reg) {
      await reg.showNotification(params.title, options);
      return true;
    }
  } catch {
    // Fallback to Window Notification API below
  }

  try {
    const notification = new Notification(params.title, options);
    notification.onclick = () => {
      window.focus();
      window.dispatchEvent(
        new CustomEvent('benue-connect-nav', {
          detail: { tab: params.targetTab || 'chat', targetId: params.targetId || '' },
        })
      );
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function playSoftAlertTone(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Ignore autoplay blocks silently
  }
}
