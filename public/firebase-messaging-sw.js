/* eslint-disable no-undef */
// Firebase Cloud Messaging background service worker for Benue Connect
importScripts('https://www.gstatic.com/firebasejs/11.6.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.6.1/firebase-messaging-compat.js');

const APP_NAME = 'Benue Connect';
const DEFAULT_ICON = '/src/assets/images/app_icon_benue_1798588454274.jpg';

let messagingInitialized = false;

function initMessagingFromQuery() {
  if (messagingInitialized) return;
  try {
    const params = new URL(self.location.href).searchParams;
    const apiKey = params.get('apiKey');
    const projectId = params.get('projectId');
    const messagingSenderId = params.get('messagingSenderId');
    const appId = params.get('appId');
    if (!apiKey || !projectId || !messagingSenderId || !appId) return;

    firebase.initializeApp({
      apiKey,
      projectId,
      messagingSenderId,
      appId,
    });

    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const title =
        (payload.notification && payload.notification.title) ||
        (payload.data && payload.data.title) ||
        APP_NAME;
      const body =
        (payload.notification && payload.notification.body) ||
        (payload.data && payload.data.body) ||
        'You have a new alert on ' + APP_NAME;
      const tag = (payload.data && payload.data.tag) || 'benue-connect-alert';
      const targetTab = (payload.data && payload.data.tab) || 'chat';
      const targetId = (payload.data && payload.data.targetId) || '';

      self.registration.showNotification(title, {
        body,
        icon: DEFAULT_ICON,
        badge: DEFAULT_ICON,
        tag,
        renotify: true,
        data: {
          url: `/?tab=${encodeURIComponent(targetTab)}${
            targetId ? `&targetId=${encodeURIComponent(targetId)}` : ''
          }`,
          tab: targetTab,
          targetId,
        },
      });
    });

    messagingInitialized = true;
  } catch (err) {
    console.error('[Benue Connect SW] FCM initialization skipped:', err);
  }
}

initMessagingFromQuery();

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (messagingInitialized) return;
  if (!event.data) return;
  try {
    const payload = event.data.json();
    const title = (payload.notification && payload.notification.title) || payload.title || APP_NAME;
    const body =
      (payload.notification && payload.notification.body) ||
      payload.body ||
      'New update on ' + APP_NAME;
    const targetTab = (payload.data && payload.data.tab) || 'matches';
    const targetId = (payload.data && payload.data.targetId) || '';
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: DEFAULT_ICON,
        badge: DEFAULT_ICON,
        tag: (payload.data && payload.data.tag) || 'benue-connect-push',
        data: {
          url: `/?tab=${encodeURIComponent(targetTab)}${
            targetId ? `&targetId=${encodeURIComponent(targetId)}` : ''
          }`,
          tab: targetTab,
          targetId,
        },
      })
    );
  } catch {
    const text = event.data.text();
    event.waitUntil(
      self.registration.showNotification(APP_NAME, {
        body: text,
        icon: DEFAULT_ICON,
        data: { url: '/' },
      })
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'BENUE_CONNECT_NOTIFICATION_CLICK',
            tab: data.tab || 'chat',
            targetId: data.targetId || '',
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
