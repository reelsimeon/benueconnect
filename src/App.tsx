import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Compass,
  Flame,
  MessageCircle,
  Shield,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { APP_CONFIG, getInviteShareText } from './config/appConfig';
import { Avatar } from './components/Avatar';
import { AnimatedLaunchOverlay, BrandLogo } from './components/BrandLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { NotificationToast, type ToastAlert } from './components/NotificationToast';
import { TelegramWelcomeScreen } from './components/TelegramWelcomeScreen';

const AdminMonitorView = lazy(() =>
  import('./components/AdminMonitorView').then((m) => ({ default: m.AdminMonitorView }))
);
const ChatView = lazy(() =>
  import('./components/ChatView').then((m) => ({ default: m.ChatView }))
);
const LiveMapView = lazy(() =>
  import('./components/LiveMapView').then((m) => ({ default: m.LiveMapView }))
);
const MemberProfileModal = lazy(() =>
  import('./components/MemberProfileModal').then((m) => ({ default: m.MemberProfileModal }))
);
const ProfileSettingsView = lazy(() =>
  import('./components/ProfileSettingsView').then((m) => ({ default: m.ProfileSettingsView }))
);
const SparksView = lazy(() =>
  import('./components/SparksView').then((m) => ({ default: m.SparksView }))
);
import { AuthProvider, useAuth } from './context/AuthContext';
import { useGeolocation } from './hooks/useGeolocation';
import {
  fetchAlerts,
  fetchConversations,
  fetchInteractions,
  fetchMembers,
  markAlertsReadApi,
  openRealtimeStream,
  sendSparkApi,
  toggleLikeApi,
  updateLocationApi,
} from './lib/apiClient';
import {
  playSoftAlertTone,
  showNativeNotification,
  subscribeForegroundFcm,
} from './lib/messaging';
import { triggerHaptic } from './lib/telegram';
import type {
  AdminLogItem,
  AlertItem,
  ChatMessageItem,
  ConversationSummary,
  MemberProfile,
  NavTab,
  SparkItem,
} from './types';
import { formatRelativeTime } from './utils/geo';

function AppShell() {
  const {
    ready,
    me,
    isAdmin,
    botUsername,
    telegramBotReady,
    authError,
    setMe,
    signInWithWidget,
    signUpWithPhone,
    signInWithPhone,
    signOut,
  } = useAuth();

  const [showLaunchSplash, setShowLaunchSplash] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('explore');
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [likedUids, setLikedUids] = useState<string[]>([]);
  const [likedByUids, setLikedByUids] = useState<string[]>([]);
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeChatPeer, setActiveChatPeer] = useState<MemberProfile | null>(null);
  const [liveMessages, setLiveMessages] = useState<ChatMessageItem[]>([]);
  const [typingByUid, setTypingByUid] = useState<Record<string, boolean>>({});
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);
  const [selectedMember, setSelectedMember] = useState<MemberProfile | null>(null);
  const [toast, setToast] = useState<ToastAlert | null>(null);
  const [mapQuotaExceeded, setMapQuotaExceeded] = useState(false);

  const [liveAdminMember, setLiveAdminMember] = useState<MemberProfile | null>(null);
  const [liveAdminLog, setLiveAdminLog] = useState<AdminLogItem | null>(null);
  const typingClearTimersRef = useRef<Map<string, number>>(new Map());
  const membersRef = useRef<MemberProfile[]>(members);
  membersRef.current = members;

  const unreadAlertCount = useMemo(() => alerts.filter((a) => !a.read).length, [alerts]);
  const unreadChatCount = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [conversations]
  );

  // Brief stylish animated logo launch screen (~900ms, tap to skip anytime)
  useEffect(() => {
    const id = window.setTimeout(() => setShowLaunchSplash(false), 900);
    return () => {
      window.clearTimeout(id);
      for (const timer of typingClearTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      typingClearTimersRef.current.clear();
    };
  }, []);

  const pushToast = useCallback((alert: ToastAlert) => {
    setToast(alert);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const handler = () => setMapQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  useEffect(() => {
    const handleNav = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: string; targetId?: string }>).detail;
      if (!detail?.tab) return;
      const mappedTab = detail.tab === 'chat' ? 'chats' : detail.tab;
      if (
        mappedTab === 'explore' ||
        mappedTab === 'discover' ||
        mappedTab === 'chats' ||
        mappedTab === 'sparks' ||
        mappedTab === 'profile'
      ) {
        setActiveTab(mappedTab);
      }
      if (mappedTab === 'chats' && detail.targetId) {
        const peer = membersRef.current.find((m) => m.uid === detail.targetId);
        if (peer) setActiveChatPeer(peer);
      }
    };
    window.addEventListener('benue-connect-nav', handleNav);
    return () => window.removeEventListener('benue-connect-nav', handleNav);
  }, []);

  useEffect(() => {
    if (!isAdmin && activeTab === 'admin') {
      setActiveTab('explore');
    }
  }, [isAdmin, activeTab]);

  const geo = useGeolocation({
    enabled: Boolean(me?.shareLocation),
    onUpdate: (coords) => {
      if (!me) return;
      void updateLocationApi({
        lat: coords.lat,
        lng: coords.lng,
        accuracyMeters: coords.accuracyMeters,
        shareLocation: true,
      })
        .then((res) => {
          setMe((prev) => (prev ? { ...prev, ...res.member } : res.member));
        })
        .catch(() => {});
    },
  });

  useEffect(() => {
    if (!ready || !me) return;
    let cancelled = false;

    const loadAll = async () => {
      try {
        const [membersRes, interactionsRes, convsRes, alertsRes] = await Promise.all([
          fetchMembers(),
          fetchInteractions(),
          fetchConversations(),
          fetchAlerts(),
        ]);
        if (cancelled) return;
        setMembers(membersRes.members);
        setLikedUids(interactionsRes.likedUids);
        setLikedByUids(interactionsRes.likedByUids);
        setSparks(interactionsRes.sparks);
        setConversations(convsRes.conversations);
        setAlerts(alertsRes.notifications);
      } catch {
        // Silent retry on next interaction
      }
    };

    void loadAll();

    const closeStream = openRealtimeStream({
      onMemberUpdated: (updated) => {
        setMembers((prev) => {
          const exists = prev.some((m) => m.uid === updated.uid);
          if (exists) {
            return prev.map((m) => (m.uid === updated.uid ? { ...m, ...updated } : m));
          }
          return [updated, ...prev];
        });
        if (updated.uid === me.uid) {
          setMe((prev) => (prev ? { ...prev, ...updated } : updated));
        }
      },
      onPresenceUpdated: (presence) => {
        setMembers((prev) =>
          prev.map((m) =>
            m.uid === presence.uid
              ? { ...m, isOnline: presence.isOnline, lastSeenAt: presence.lastSeenAt }
              : m
          )
        );
        if (presence.uid === me.uid) {
          setMe((prev) =>
            prev
              ? { ...prev, isOnline: presence.isOnline, lastSeenAt: presence.lastSeenAt }
              : prev
          );
        }
      },
      onTypingUpdated: (event) => {
        setTypingByUid((prev) => ({ ...prev, [event.fromUid]: event.typing }));
        const prevTimer = typingClearTimersRef.current.get(event.fromUid);
        if (prevTimer) window.clearTimeout(prevTimer);
        if (event.typing) {
          const timer = window.setTimeout(() => {
            setTypingByUid((p) => ({ ...p, [event.fromUid]: false }));
            typingClearTimersRef.current.delete(event.fromUid);
          }, 5000);
          typingClearTimersRef.current.set(event.fromUid, timer);
        }
      },
      onMessageReceipt: (receipt) => {
        setLiveMessages((prev) =>
          prev.map((msg) => {
            if (!receipt.messageIds.includes(msg.id)) return msg;
            return {
              ...msg,
              status: receipt.status,
              deliveredAt: receipt.status === 'delivered' ? receipt.at : msg.deliveredAt,
              readAt: receipt.status === 'read' ? receipt.at : msg.readAt,
            };
          })
        );
        setConversations((prev) =>
          prev.map((c) => {
            if (c.peerUid !== receipt.peerUid || c.lastSenderUid !== me.uid) return c;
            return { ...c, lastStatus: receipt.status };
          })
        );
      },
      onSparkCreated: (spark) => {
        setSparks((prev) => (prev.some((s) => s.id === spark.id) ? prev : [spark, ...prev]));
      },
      onMessageCreated: (msg) => {
        setLiveMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-60), msg]
        );
        const peerUid = msg.senderUid === me.uid ? msg.recipientUid : msg.senderUid;
        setConversations((prev) => {
          const existing = prev.find((c) => c.peerUid === peerUid);
          const filtered = prev.filter((c) => c.peerUid !== peerUid);
          const incomingUnread = msg.recipientUid === me.uid;
          return [
            {
              peerUid,
              lastMessageAt: msg.createdAt,
              lastText: msg.text,
              lastImageUrl: msg.imageUrl,
              lastSenderUid: msg.senderUid,
              lastStatus: msg.status,
              unreadCount: incomingUnread ? (existing?.unreadCount || 0) + 1 : 0,
              expiresAt: msg.expiresAt,
            },
            ...filtered,
          ];
        });
      },
      onNotificationCreated: (notif) => {
        setAlerts((prev) => (prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]));
        if (me.notificationSound !== false) {
          playSoftAlertTone();
        }
        pushToast({
          id: notif.id,
          title: notif.title,
          body: notif.body,
          avatarUrl: notif.senderAvatarUrl,
          senderName: notif.senderDisplayName,
          targetTab: notif.targetTab,
          targetId: notif.targetId,
        });
        if (document.hidden && me.notificationsEnabled !== false) {
          void showNativeNotification({
            title: notif.title,
            body: notif.body,
            tag: `bc-${notif.type}-${notif.senderUid}`,
            targetTab: notif.targetTab,
            targetId: notif.targetId,
          });
        }
      },
      onAdminMember: (member) => {
        if (isAdmin) setLiveAdminMember(member);
      },
      onAdminLog: (log) => {
        if (isAdmin) setLiveAdminLog(log);
      },
    });

    let unsubFcm: (() => void) | null = null;
    void subscribeForegroundFcm((payload) => {
      const title = payload.notification?.title || APP_CONFIG.name;
      const body = payload.notification?.body || 'You have a new update.';
      if (me.notificationSound !== false) playSoftAlertTone();
      pushToast({
        id: `push_${Date.now()}`,
        title,
        body,
        targetTab: 'chats',
      });
    }).then((unsub) => {
      unsubFcm = unsub;
    });

    return () => {
      cancelled = true;
      closeStream();
      unsubFcm?.();
      for (const timer of typingClearTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      typingClearTimersRef.current.clear();
    };
  }, [ready, me?.uid, isAdmin, pushToast, setMe]);

  const handleToggleLike = async (target: MemberProfile) => {
    try {
      const res = await toggleLikeApi(target.uid);
      setLikedUids((prev) =>
        res.liked ? Array.from(new Set([...prev, target.uid])) : prev.filter((id) => id !== target.uid)
      );
      triggerHaptic('light');
      if (res.liked) {
        pushToast({
          id: `like_${Date.now()}`,
          title: `You liked ${target.displayName}`,
          body: `@${target.username} has been notified.`,
          avatarUrl: target.avatarUrl,
          senderName: target.displayName,
          targetTab: 'sparks',
        });
      }
    } catch (err) {
      pushToast({
        id: `err_${Date.now()}`,
        title: 'Could not update like',
        body: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleSendSpark = async (target: MemberProfile, note = '') => {
    try {
      const res = await sendSparkApi(target.uid, note);
      setSparks((prev) => [res.spark, ...prev]);
      triggerHaptic('success');
      pushToast({
        id: `spark_${Date.now()}`,
        title: `Spark sent to ${target.displayName}`,
        body: note ? `“${note}”` : `@${target.username} will see your spark right away.`,
        avatarUrl: target.avatarUrl,
        senderName: target.displayName,
        targetTab: 'sparks',
      });
    } catch (err) {
      pushToast({
        id: `err_${Date.now()}`,
        title: 'Could not send Spark',
        body: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleStartChat = (peer: MemberProfile) => {
    setSelectedMember(null);
    setActiveChatPeer(peer);
    setActiveTab('chats');
  };

  const handleMessageSent = (msg: ChatMessageItem) => {
    const peerUid = msg.recipientUid;
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.peerUid !== peerUid);
      return [
        {
          peerUid,
          lastMessageAt: msg.createdAt,
          lastText: msg.text,
          lastImageUrl: msg.imageUrl,
          lastSenderUid: msg.senderUid,
          lastStatus: msg.status,
          unreadCount: 0,
          expiresAt: msg.expiresAt,
        },
        ...filtered,
      ];
    });
  };

  const handleConversationRead = useCallback((peerUid: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.peerUid === peerUid ? { ...c, unreadCount: 0 } : c))
    );
  }, []);

  const handleToggleShareLocation = async () => {
    if (!me) return;
    const next = !me.shareLocation;
    try {
      const res = await updateLocationApi({
        shareLocation: next,
        ...(next && geo.coords
          ? {
              lat: geo.coords.lat,
              lng: geo.coords.lng,
              accuracyMeters: geo.coords.accuracyMeters,
            }
          : {}),
      });
      setMe((prev) => (prev ? { ...prev, ...res.member } : res.member));
      if (next && !geo.coords) {
        geo.requestNow();
      }
      triggerHaptic('light');
      pushToast({
        id: `loc_${Date.now()}`,
        title: next ? 'Location sharing on' : 'Location hidden',
        body: next
          ? 'Nearby members can now see you on the Live Map.'
          : 'Your pin is now hidden from the Live Map.',
        targetTab: 'discover',
      });
    } catch {
      pushToast({
        id: `err_${Date.now()}`,
        title: 'Location update failed',
        body: 'Please try again in a moment.',
      });
    }
  };

  const handleInviteFriends = async () => {
    if (!me) return;
    const shareText = getInviteShareText(me.username);
    try {
      if (navigator.share) {
        await navigator.share({ title: APP_CONFIG.name, text: shareText });
      } else {
        await navigator.clipboard.writeText(shareText);
        pushToast({
          id: `inv_${Date.now()}`,
          title: 'Invite link copied',
          body: 'Share it with friends to bring them onto Benue Connect.',
        });
      }
      triggerHaptic('light');
    } catch {
      // User dismissed share sheet
    }
  };

  const handleOpenAlerts = async () => {
    setShowAlertsDrawer(true);
    if (unreadAlertCount > 0) {
      setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
      await markAlertsReadApi().catch(() => {});
    }
  };

  const handleOpenAlertTarget = (item: {
    targetTab?: 'explore' | 'discover' | 'chats' | 'sparks';
    targetId?: string;
  }) => {
    setShowAlertsDrawer(false);
    setToast(null);
    if (item.targetTab) setActiveTab(item.targetTab);
    if (item.targetTab === 'chats' && item.targetId) {
      const peer = members.find((m) => m.uid === item.targetId);
      if (peer) setActiveChatPeer(peer);
    }
  };

  if (!ready || showLaunchSplash) {
    return (
      <AnimatedLaunchOverlay
        visible
        onSkip={() => {
          if (ready) setShowLaunchSplash(false);
        }}
      />
    );
  }

  if (!me) {
    return (
      <TelegramWelcomeScreen
        botUsername={botUsername}
        telegramBotReady={telegramBotReady}
        authError={authError}
        onWidgetAuth={signInWithWidget}
        onPhoneRegister={signUpWithPhone}
        onPhoneLogin={signInWithPhone}
      />
    );
  }

  const mobileTabs: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'discover', label: 'Discover', icon: Flame },
    { id: 'chats', label: 'Chats', icon: MessageCircle },
    { id: 'sparks', label: 'Sparks', icon: Sparkles },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const desktopTabs = isAdmin
    ? [...mobileTabs, { id: 'admin' as NavTab, label: 'Admin', icon: Shield }]
    : mobileTabs;

  return (
    <div className="relative min-h-screen flex flex-col lg:flex-row text-white">
      {/* Ambient Liquid Glass Aurora Layer */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div className="absolute -top-32 -left-24 w-[28rem] h-[28rem] rounded-full bg-[#E04862]/20 blur-[120px] animate-aurora-a" />
        <div className="absolute top-1/3 -right-28 w-[30rem] h-[30rem] rounded-full bg-[#7C3AED]/22 blur-[130px] animate-aurora-b" />
        <div className="absolute -bottom-32 left-1/3 w-[26rem] h-[26rem] rounded-full bg-[#FF7B6B]/14 blur-[120px] animate-aurora-a" />
      </div>

      {/* Desktop Left Liquid Glass Sidebar */}
      <aside className="hidden lg:flex flex-col justify-between w-64 shrink-0 sticky top-0 h-screen glass-nav border-r p-5">
        <div className="space-y-8">
          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className="cursor-pointer text-left"
          >
            <BrandLogo size="sm" animated />
          </button>

          <nav className="space-y-1.5" aria-label="Primary navigation">
            {desktopTabs.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-bold transition-all cursor-pointer ${
                    active
                      ? 'btn-coral text-white'
                      : 'text-purple-100/75 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'chats' && unreadChatCount > 0 && (
                    <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-[#E04862] text-[10px] font-bold text-white flex items-center justify-center">
                      {unreadChatCount}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => void handleOpenAlerts()}
              className="w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-bold text-purple-100/75 hover:bg-white/8 hover:text-white cursor-pointer"
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span>Alerts</span>
              {unreadAlertCount > 0 && (
                <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-[#9D4EDD] text-[10px] font-bold text-white flex items-center justify-center">
                  {unreadAlertCount}
                </span>
              )}
            </button>
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className="rounded-2xl glass-card-subtle p-3 flex items-center gap-3 hover:border-white/25 transition-colors cursor-pointer text-left"
        >
          <Avatar src={me.avatarUrl} name={me.displayName} size="sm" online showOnlineDot />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white truncate">{me.displayName}</p>
            <p className="text-xs text-[#C084FC] truncate">@{me.username}</p>
          </div>
        </button>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {activeTab !== 'discover' && (
          <header className="lg:hidden sticky top-0 z-30 h-16 px-4 flex items-center justify-between glass-nav border-b">
            <button
              type="button"
              onClick={() => setActiveTab('explore')}
              className="cursor-pointer"
            >
              <BrandLogo size="sm" animated />
            </button>

            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  aria-label="Admin Monitor"
                  className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center cursor-pointer ${
                    activeTab === 'admin' ? 'btn-coral text-white' : 'glass-pill text-[#C084FC]'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleOpenAlerts()}
                aria-label="Open alerts"
                className="relative min-h-[38px] min-w-[38px] rounded-xl glass-pill flex items-center justify-center text-purple-100 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadAlertCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E04862] text-[10px] font-bold text-white flex items-center justify-center">
                    {unreadAlertCount}
                  </span>
                )}
              </button>
            </div>
          </header>
        )}

        {mapQuotaExceeded && (
          <div className="sticky top-16 lg:top-0 z-40 px-4 py-2.5 bg-amber-500/20 border-b border-amber-400/40 backdrop-blur-md flex items-center justify-between gap-3 text-xs text-amber-100">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              Live Map preview limit reached. You can still browse everyone nearby in Explore.
            </span>
            <button
              type="button"
              onClick={() => setMapQuotaExceeded(false)}
              className="p-1 text-amber-200 hover:text-white cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 min-w-0">
          {activeTab === 'explore' && (
            <ExploreView
              me={me}
              members={members}
              myCoords={geo.coords}
              likedUids={likedUids}
              onOpenLiveMap={() => setActiveTab('discover')}
              onOpenChats={() => setActiveTab('chats')}
              onInviteFriends={() => void handleInviteFriends()}
              onSelectMember={setSelectedMember}
              onToggleLike={handleToggleLike}
              onStartChat={handleStartChat}
              onSendSpark={(member) => handleSendSpark(member)}
            />
          )}

          <Suspense
            fallback={
              <div className="min-h-[280px] rounded-[28px] glass-card-subtle flex items-center justify-center">
                <div className="w-7 h-7 rounded-full border-2 border-[#FF9B85]/30 border-t-[#FF9B85] animate-spin" />
              </div>
            }
          >
            {activeTab === 'discover' && (
              <LiveMapView
                me={me}
                members={members}
                myCoords={geo.coords}
                geoStatus={geo.status}
                geoError={geo.errorMessage}
                onRequestGeo={geo.requestNow}
                onToggleShareLocation={() => void handleToggleShareLocation()}
                onSelectMember={setSelectedMember}
              />
            )}

            {activeTab === 'chats' && (
              <ChatView
                me={me}
                members={members}
                conversations={conversations}
                activePeer={activeChatPeer}
                liveMessages={liveMessages}
                typingByUid={typingByUid}
                onSelectPeer={setActiveChatPeer}
                onMessageSent={handleMessageSent}
                onConversationRead={handleConversationRead}
              />
            )}

            {activeTab === 'sparks' && (
              <SparksView
                me={me}
                members={members}
                sparks={sparks}
                likedByUids={likedByUids}
                likedUids={likedUids}
                onStartChat={handleStartChat}
                onToggleLike={handleToggleLike}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileSettingsView
                me={me}
                isAdmin={isAdmin}
                myCoords={geo.coords}
                geoStatus={geo.status}
                geoError={geo.errorMessage}
                onProfileUpdated={(updated) => {
                  setMe(updated);
                  setMembers((prev) =>
                    prev.map((m) => (m.uid === updated.uid ? { ...m, ...updated } : m))
                  );
                }}
                onRequestGeo={geo.requestNow}
                onToggleShareLocation={handleToggleShareLocation}
                onOpenAdmin={() => setActiveTab('admin')}
                onSignOut={signOut}
                onShowToast={(title, body) =>
                  pushToast({ id: `info_${Date.now()}`, title, body })
                }
              />
            )}

            {activeTab === 'admin' && isAdmin && (
              <AdminMonitorView liveMember={liveAdminMember} liveLog={liveAdminLog} />
            )}
          </Suspense>
        </main>
      </div>

      {/* Exact 5-Tab Liquid Glass Bottom Navigation Bar */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe glass-nav border-t grid grid-cols-5"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
                active ? 'text-[#FF9B85]' : 'text-purple-200/55 hover:text-purple-100'
              }`}
            >
              <div className={`relative px-3 py-1 rounded-full ${active ? 'bg-[#E04862]/25' : ''}`}>
                <Icon className="w-5 h-5" />
                {item.id === 'chats' && unreadChatCount > 0 && (
                  <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#E04862] text-[9px] font-bold text-white flex items-center justify-center">
                    {unreadChatCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-bold tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {selectedMember && (
        <Suspense fallback={null}>
          <MemberProfileModal
            member={selectedMember}
            me={me}
            myCoords={geo.coords}
            liked={likedUids.includes(selectedMember.uid)}
            onClose={() => setSelectedMember(null)}
            onToggleLike={handleToggleLike}
            onStartChat={handleStartChat}
            onSendSpark={handleSendSpark}
          />
        </Suspense>
      )}

      {showAlertsDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setShowAlertsDrawer(false)}
        >
          <div
            className="w-full max-w-sm h-full glass-nav border-l shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-white">Alerts</h2>
              <button
                type="button"
                onClick={() => setShowAlertsDrawer(false)}
                aria-label="Close alerts"
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-purple-200/70 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/5">
              {alerts.length === 0 ? (
                <div className="p-8 text-center">
                  <Bell className="w-8 h-8 mx-auto text-purple-200/35 mb-2" />
                  <p className="text-sm font-bold text-white">All caught up</p>
                  <p className="mt-1 text-xs text-purple-200/55">
                    New likes, sparks, photos, and messages will pop up right here.
                  </p>
                </div>
              ) : (
                alerts.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleOpenAlertTarget(n)}
                    className="w-full px-5 py-3.5 flex items-start gap-3 hover:bg-white/6 text-left cursor-pointer"
                  >
                    <Avatar src={n.senderAvatarUrl} name={n.senderDisplayName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white truncate">{n.title}</p>
                      <p className="text-xs text-purple-100/70 line-clamp-2 mt-0.5">{n.body}</p>
                      <p className="text-[11px] font-mono-data text-purple-200/45 mt-1">
                        {formatRelativeTime(n.createdAt)}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <NotificationToast
        alert={toast}
        onDismiss={() => setToast(null)}
        onOpen={(a) => handleOpenAlertTarget(a)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
