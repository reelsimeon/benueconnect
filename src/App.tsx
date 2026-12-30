import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  HeartHandshake,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  or,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { APP_CONFIG } from './config/appConfig';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useGeolocation } from './hooks/useGeolocation';
import { useTheme } from './hooks/useTheme';
import {
  markNotificationRead,
  respondToMatchRequest,
  sendMatchRequest,
  syncLiveLocation,
} from './lib/dataService';
import { db, handleFirestoreError } from './lib/firebase';
import {
  playSoftAlertTone,
  registerMessagingServiceWorker,
  showNativeNotification,
  subscribeForegroundFcm,
} from './lib/messaging';
import {
  OperationType,
  type Conversation,
  type MatchRequest,
  type NavTab,
  type PublicProfile,
  type PushNotificationDoc,
} from './types';
import { AdminMonitorView } from './components/AdminMonitorView';
import { Avatar } from './components/Avatar';
import { ChatView } from './components/ChatView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LiveMapView } from './components/LiveMapView';
import { MatchesView } from './components/MatchesView';
import { MemberProfileModal } from './components/MemberProfileModal';
import { NotificationToast, type ToastAlert } from './components/NotificationToast';
import { OnboardingModal } from './components/OnboardingModal';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { SearchView } from './components/SearchView';
import { WelcomeAuthScreen } from './components/WelcomeAuthScreen';

const BenueConnectShell: React.FC = () => {
  const {
    user,
    authReady,
    profileReady,
    profile,
    userPrivate,
    isAdmin,
    isBootstrapAdmin,
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
  } = useAuth();
  const { dark, toggleTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<NavTab>('map');
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [matches, setMatches] = useState<MatchRequest[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<PushNotificationDoc[]>([]);
  const [selectedMember, setSelectedMember] = useState<PublicProfile | null>(null);
  const [activeChatPeer, setActiveChatPeer] = useState<PublicProfile | null>(null);
  const [toast, setToast] = useState<ToastAlert | null>(null);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initialNotifLoadRef = useRef(true);

  // Listen for Google Maps Platform Demo Key quota events
  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Register FCM service worker and handle notification click deep-links
  useEffect(() => {
    void registerMessagingServiceWorker();

    const params = new URLSearchParams(window.location.search);
    const paramTab = params.get('tab') as NavTab | null;
    if (paramTab && ['map', 'search', 'matches', 'chat', 'profile'].includes(paramTab)) {
      setActiveTab(paramTab);
    }

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'BENUE_CONNECT_NOTIFICATION_CLICK') {
        const nextTab = event.data.tab as NavTab;
        if (['map', 'search', 'matches', 'chat', 'profile'].includes(nextTab)) {
          setActiveTab(nextTab);
        }
      }
    };

    const onCustomNav = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: NavTab }>).detail;
      if (detail?.tab) setActiveTab(detail.tab);
    };

    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    window.addEventListener('benue-connect-nav', onCustomNav);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
      window.removeEventListener('benue-connect-nav', onCustomNav);
    };
  }, []);

  // Subscribe to foreground FCM messages
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    void subscribeForegroundFcm((payload) => {
      const title = payload.notification?.title || payload.data?.title || APP_CONFIG.name;
      const body = payload.notification?.body || payload.data?.body || 'New activity on Benue Connect';
      const targetTab = (payload.data?.tab as 'chat' | 'matches' | 'map') || 'chat';
      setToast({
        id: `fcm_${Date.now()}`,
        title,
        body,
        targetTab,
        targetId: payload.data?.targetId,
      });
      if (userPrivate?.notificationSound ?? true) {
        playSoftAlertTone();
      }
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      cleanup?.();
    };
  }, [userPrivate?.notificationSound]);

  // Real-time browser GPS tracking (zero hardcoded location fallback)
  const {
    coords: myCoords,
    status: geoStatus,
    errorMessage: geoError,
    requestNow: requestGeo,
  } = useGeolocation({
    enabled: Boolean(profile?.shareLocation),
    onUpdate: (next) => {
      if (!profile) return;
      void syncLiveLocation({
        uid: profile.uid,
        username: profile.username,
        lat: next.lat,
        lng: next.lng,
        accuracyMeters: next.accuracyMeters,
        shareLocation: profile.shareLocation,
      });
    },
  });

  // Subscribe to publicProfiles (online & offline directory + Snap Map pins)
  useEffect(() => {
    if (!authReady || !user?.uid || !profile) return;
    const path = 'publicProfiles';
    const q = query(
      collection(db, path),
      where('age', '>=', APP_CONFIG.minAge),
      orderBy('age'),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as PublicProfile));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, user?.uid, Boolean(profile)]);

  // Subscribe to match requests involving current user
  useEffect(() => {
    if (!authReady || !user?.uid || !profile) return;
    const uid = user.uid;
    const path = 'matchRequests';
    const q = query(
      collection(db, path),
      or(where('fromUid', '==', uid), where('toUid', '==', uid)),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMatches(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MatchRequest, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, user?.uid, Boolean(profile)]);

  // Subscribe to encrypted conversations involving current user
  useEffect(() => {
    if (!authReady || !user?.uid || !profile) return;
    const uid = user.uid;
    const path = 'conversations';
    const q = query(
      collection(db, path),
      or(where('participantA', '==', uid), where('participantB', '==', uid)),
      limit(80)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Conversation, 'id'>),
        }));
        list.sort(
          (a, b) =>
            (b.lastMessageAt?.toMillis?.() || 0) - (a.lastMessageAt?.toMillis?.() || 0)
        );
        setConversations(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, user?.uid, Boolean(profile)]);

  // Subscribe to instant push notification queue for current user
  useEffect(() => {
    if (!authReady || !user?.uid || !profile) return;
    const uid = user.uid;
    const path = 'pushNotifications';
    const q = query(
      collection(db, path),
      where('recipientUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PushNotificationDoc, 'id'>),
        }));
        setNotifications(docs);

        if (initialNotifLoadRef.current) {
          for (const d of docs) seenNotifIdsRef.current.add(d.id);
          initialNotifLoadRef.current = false;
          return;
        }

        const newestUnread = docs.find((d) => !d.read && !seenNotifIdsRef.current.has(d.id));
        for (const d of docs) seenNotifIdsRef.current.add(d.id);

        if (newestUnread) {
          setToast({
            id: newestUnread.id,
            title: newestUnread.title,
            body: newestUnread.body,
            avatarUrl: newestUnread.senderAvatarUrl,
            senderName: newestUnread.senderDisplayName,
            targetTab: newestUnread.targetTab,
            targetId: newestUnread.targetId,
          });
          if (userPrivate?.notificationSound ?? true) {
            playSoftAlertTone();
          }
          if (document.hidden && userPrivate?.notificationsEnabled) {
            void showNativeNotification({
              title: newestUnread.title,
              body: newestUnread.body,
              tag: newestUnread.id,
              targetTab: newestUnread.targetTab,
              targetId: newestUnread.targetId,
            });
          }
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, user?.uid, Boolean(profile), userPrivate?.notificationSound, userPrivate?.notificationsEnabled]);

  // Auto-dismiss toast after 6 seconds
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const pendingMatchCount = useMemo(
    () => matches.filter((m) => profile && m.toUid === profile.uid && m.status === 'pending').length,
    [matches, profile]
  );

  const handleToggleShareLocation = async () => {
    if (!profile) return;
    const nextShare = !profile.shareLocation;
    if (nextShare && !myCoords) {
      requestGeo();
    }
    await syncLiveLocation({
      uid: profile.uid,
      username: profile.username,
      lat: myCoords?.lat ?? profile.lat ?? 0,
      lng: myCoords?.lng ?? profile.lng ?? 0,
      accuracyMeters: myCoords?.accuracyMeters ?? profile.accuracyMeters ?? 0,
      shareLocation: nextShare,
    });
  };

  const handleStartChat = (peer: PublicProfile) => {
    setSelectedMember(null);
    setActiveChatPeer(peer);
    setActiveTab('chat');
  };

  const handleSendMatch = async (peer: PublicProfile, note: string) => {
    if (!profile) return;
    await sendMatchRequest({ sender: profile, recipient: peer, note });
    setToast({
      id: `match_sent_${Date.now()}`,
      title: 'Match request sent',
      body: `Instant alert delivered to @${peer.username}.`,
      targetTab: 'matches',
    });
  };

  const handleRespondMatch = async (request: MatchRequest, accept: boolean) => {
    if (!profile) return;
    await respondToMatchRequest({ request, responder: profile, accept });
  };

  const handleOpenToast = (alert: ToastAlert) => {
    setToast(null);
    if (alert.targetTab) setActiveTab(alert.targetTab);
    if (alert.id && !alert.id.startsWith('fcm_') && !alert.id.startsWith('match_sent_')) {
      void markNotificationRead(alert.id);
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

  const quotaBanner = gmpQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (!authReady || (user && !profileReady)) {
    return (
      <>
        {quotaBanner}
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#F6F8F7] dark:bg-[#0B1210] gap-4">
          <img
            src={APP_CONFIG.assets.appIcon}
            alt={APP_CONFIG.name}
            className="w-12 h-12 rounded-2xl shadow-sm object-cover"
          />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Loading {APP_CONFIG.name}...
          </p>
        </div>
      </>
    );
  }

  if (!user) {
    return (
      <>
        {quotaBanner}
        <WelcomeAuthScreen
          onSignIn={signInWithGoogle}
          signingIn={signingIn}
          authError={authError}
        />
      </>
    );
  }

  if (!profile) {
    return (
      <>
        {quotaBanner}
        <OnboardingModal
          uid={user.uid}
          email={user.email || ''}
          defaultDisplayName={user.displayName || ''}
          defaultAvatarUrl={user.photoURL || ''}
          isBootstrapAdmin={isBootstrapAdmin}
          onComplete={() => setActiveTab('map')}
        />
      </>
    );
  }

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'map', label: 'Map', icon: <MapPin className="w-5 h-5" /> },
    { id: 'search', label: 'Search', icon: <Search className="w-5 h-5" /> },
    {
      id: 'matches',
      label: 'Matches',
      icon: <HeartHandshake className="w-5 h-5" />,
      count: pendingMatchCount,
    },
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'profile', label: 'Profile', icon: <UserIcon className="w-5 h-5" /> },
    ...(isAdmin
      ? [{ id: 'admin' as NavTab, label: 'Admin', icon: <ShieldCheck className="w-5 h-5" /> }]
      : []),
  ];

  const existingMatchForSelected = selectedMember
    ? matches.find(
        (m) =>
          (m.fromUid === profile.uid && m.toUid === selectedMember.uid) ||
          (m.fromUid === selectedMember.uid && m.toUid === profile.uid)
      ) || null
    : null;

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#F6F8F7] dark:bg-[#0B1210]">
      {quotaBanner}
      <NotificationToast
        alert={toast}
        onDismiss={() => setToast(null)}
        onOpen={handleOpenToast}
      />

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar Navigation */}
        <aside className="hidden lg:flex flex-col w-60 xl:w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 h-screen sticky top-0">
          <div className="px-5 py-5 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800">
            <img
              src={APP_CONFIG.assets.appIcon}
              alt={APP_CONFIG.name}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
              {APP_CONFIG.name}
            </span>
          </div>

          <nav className="flex-1 p-3 space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-3 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.count ? (
                    <span
                      className={`text-xs font-mono-data px-1.5 py-0.5 rounded-md ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Notification Center Trigger + Mini Profile */}
          <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => setShowNotifPanel((v) => !v)}
              className="w-full min-h-[40px] px-3.5 rounded-xl flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Bell className="w-4 h-4" />
                Alerts
              </span>
              {unreadNotifCount > 0 && (
                <span className="font-mono-data text-emerald-700 dark:text-emerald-400">
                  {unreadNotifCount} new
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="w-full p-2 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
            >
              <Avatar src={profile.avatarUrl} name={profile.displayName} size="sm" ring="emerald" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {profile.displayName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  @{profile.username}
                </p>
              </div>
            </button>
          </div>
        </aside>

        {/* Main Active View */}
        <div className="flex-1 min-w-0 h-full overflow-y-auto">
          {activeTab === 'map' && (
            <LiveMapView
              me={profile}
              members={members}
              myCoords={myCoords}
              geoStatus={geoStatus}
              geoError={geoError}
              onRequestGeo={requestGeo}
              onToggleShareLocation={handleToggleShareLocation}
              onSelectMember={(m) => setSelectedMember(m)}
            />
          )}
          {activeTab === 'search' && (
            <SearchView
              me={profile}
              members={members}
              myCoords={myCoords}
              matches={matches}
              onSelectMember={(m) => setSelectedMember(m)}
              onStartChat={handleStartChat}
              onSendMatch={handleSendMatch}
            />
          )}
          {activeTab === 'matches' && (
            <MatchesView
              me={profile}
              members={members}
              matches={matches}
              onRespond={handleRespondMatch}
              onStartChat={handleStartChat}
            />
          )}
          {activeTab === 'chat' && (
            <ChatView
              me={profile}
              myPrivateKeyJwk={userPrivate?.privateKeyJwk}
              members={members}
              conversations={conversations}
              activePeer={activeChatPeer}
              onSelectPeer={setActiveChatPeer}
            />
          )}
          {activeTab === 'profile' && (
            <ProfileSettingsView
              me={profile}
              userPrivate={userPrivate}
              isAdmin={isAdmin}
              myCoords={myCoords}
              geoStatus={geoStatus}
              dark={dark}
              onToggleTheme={toggleTheme}
              onRequestGeo={requestGeo}
              onSignOut={signOut}
            />
          )}
          {activeTab === 'admin' && isAdmin && <AdminMonitorView isAdmin={isAdmin} />}
        </div>
      </div>

      {/* Mobile Bottom Tab Bar (Single compact 64px bar, well within 15% cap) */}
      <nav
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid ${
          isAdmin ? 'grid-cols-6' : 'grid-cols-5'
        } items-center`}
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                active
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="text-[10px] leading-none whitespace-nowrap">{item.label}</span>
              {item.count ? (
                <span className="absolute top-1.5 right-3 text-[9px] font-mono-data font-bold text-white bg-emerald-700 rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Alerts Drawer */}
      {showNotifPanel && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => setShowNotifPanel(false)}
        >
          <div
            className="w-full max-w-sm h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Recent Alerts
              </h2>
              {unreadNotifCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No notifications yet.
                </p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setShowNotifPanel(false);
                      setActiveTab(n.targetTab);
                      if (!n.read) void markNotificationRead(n.id);
                    }}
                    className={`w-full px-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer ${
                      n.read ? 'opacity-70' : 'bg-emerald-50/50 dark:bg-emerald-950/20'
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {n.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Selected Member Modal / Bottom Sheet */}
      {selectedMember && (
        <MemberProfileModal
          member={selectedMember}
          me={profile}
          myCoords={myCoords}
          existingMatch={existingMatchForSelected}
          onClose={() => setSelectedMember(null)}
          onStartChat={handleStartChat}
          onSendMatch={handleSendMatch}
        />
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BenueConnectShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
