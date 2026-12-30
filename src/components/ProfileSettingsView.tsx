import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  BellRing,
  Check,
  Copy,
  Gift,
  MapPin,
  RefreshCw,
  Shield,
  Sparkles,
  UserCog,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_CONFIG, getInviteShareText, getInviteUrl } from '../config/appConfig';
import { updateProfileApi } from '../lib/apiClient';
import {
  enableWebPushNotifications,
  getNotificationPermission,
  playSoftAlertTone,
  showNativeNotification,
} from '../lib/messaging';
import { triggerHaptic } from '../lib/telegram';
import type { GeoCoords, GeoPermissionStatus, MemberProfile } from '../types';
import { sanitizeUsername, validateAge, validateUsername } from '../utils/geo';
import { Avatar } from './Avatar';

interface ProfileSettingsViewProps {
  me: MemberProfile;
  isAdmin: boolean;
  mode: 'telegram' | 'preview';
  myCoords: GeoCoords | null;
  geoStatus: GeoPermissionStatus;
  geoError: string | null;
  onProfileUpdated: (member: MemberProfile) => void;
  onRequestGeo: () => void;
  onToggleShareLocation: () => Promise<void>;
  onOpenAdmin: () => void;
  onSwitchPreviewRole: (role: 'admin' | 'member') => Promise<void>;
  onShowToast: (title: string, body: string) => void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  me,
  isAdmin,
  mode,
  myCoords,
  geoStatus,
  geoError,
  onProfileUpdated,
  onRequestGeo,
  onToggleShareLocation,
  onOpenAdmin,
  onSwitchPreviewRole,
  onShowToast,
}) => {
  const [displayName, setDisplayName] = useState(me.displayName);
  const [username, setUsername] = useState(me.username);
  const [ageInput, setAgeInput] = useState(String(me.age));
  const [city, setCity] = useState(me.city);
  const [bio, setBio] = useState(me.bio);
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl);
  const [interests, setInterests] = useState<string[]>(me.interests);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [notifPermission, setNotifPermission] = useState(getNotificationPermission());
  const [alertsEnabled, setAlertsEnabled] = useState(me.notificationsEnabled ?? true);
  const [soundEnabled, setSoundEnabled] = useState(me.notificationSound ?? true);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [enablingAlerts, setEnablingAlerts] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    setDisplayName(me.displayName);
    setUsername(me.username);
    setAgeInput(String(me.age));
    setCity(me.city);
    setBio(me.bio);
    setAvatarUrl(me.avatarUrl);
    setInterests(me.interests);
    setAlertsEnabled(me.notificationsEnabled ?? true);
    setSoundEnabled(me.notificationSound ?? true);
  }, [me]);

  const toggleInterest = (tag: string) => {
    setInterests((prev) => {
      if (prev.includes(tag)) return prev.filter((item) => item !== tag);
      if (prev.length >= 8) return prev;
      return [...prev, tag];
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);

    const ageCheck = validateAge(ageInput);
    if (!ageCheck.valid) {
      setSaveError(ageCheck.error || 'Enter a valid age (18+).');
      return;
    }

    const cleanName = displayName.trim();
    if (!cleanName) {
      setSaveError('Enter your display name.');
      return;
    }

    let cleanHandle = me.username;
    if (!isAdmin) {
      const handleCheck = validateUsername(username, isAdmin);
      if (!handleCheck.valid) {
        setSaveError(handleCheck.error || 'Enter a valid username.');
        return;
      }
      cleanHandle = handleCheck.clean;
    }

    const trimmedAvatar = avatarUrl.trim();
    if (
      trimmedAvatar &&
      !trimmedAvatar.startsWith('https://') &&
      !trimmedAvatar.startsWith('/src/assets/')
    ) {
      setSaveError('Profile photo link must start with https://');
      return;
    }

    setSaving(true);
    try {
      const res = await updateProfileApi({
        displayName: cleanName,
        username: isAdmin ? undefined : cleanHandle,
        age: ageCheck.value,
        city: city.trim(),
        bio: bio.trim(),
        avatarUrl: trimmedAvatar,
        interests,
      });
      onProfileUpdated(res.member);
      triggerHaptic('success');
      setSaveMessage('Your profile has been saved.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnableAlerts = async () => {
    setEnablingAlerts(true);
    setAlertFeedback(null);
    try {
      const result = await enableWebPushNotifications();
      setNotifPermission(result.permission);
      const granted = result.permission === 'granted';
      const res = await updateProfileApi({
        notificationsEnabled: granted,
        notificationSound: soundEnabled,
      });
      setAlertsEnabled(granted);
      onProfileUpdated(res.member);
      setAlertFeedback(result.message);
      if (granted) {
        triggerHaptic('success');
      }
    } finally {
      setEnablingAlerts(false);
    }
  };

  const handleToggleAlertsEnabled = async () => {
    if (!alertsEnabled && notifPermission !== 'granted') {
      await handleEnableAlerts();
      return;
    }
    const next = !alertsEnabled;
    setAlertsEnabled(next);
    try {
      const res = await updateProfileApi({ notificationsEnabled: next });
      onProfileUpdated(res.member);
      setAlertFeedback(next ? 'Instant alerts turned on.' : 'Instant alerts paused.');
    } catch {
      setAlertsEnabled(!next);
    }
  };

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playSoftAlertTone();
    try {
      const res = await updateProfileApi({ notificationSound: next });
      onProfileUpdated(res.member);
    } catch {
      setSoundEnabled(!next);
    }
  };

  const handleTestAlert = async () => {
    if (soundEnabled) playSoftAlertTone();
    const sent = await showNativeNotification({
      title: `${APP_CONFIG.name}`,
      body: 'Alerts are working! You will hear about new messages and sparks right away.',
      tag: 'benue-connect-test',
      targetTab: 'sparks',
    });
    if (!sent) {
      onShowToast(
        APP_CONFIG.name,
        'Alerts are ready! Turn on device alerts above to receive them outside this screen.'
      );
    } else {
      setAlertFeedback('Test alert sent.');
    }
  };

  const handleCopyInvite = async () => {
    const text = getInviteShareText(me.username);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      triggerHaptic('light');
      onShowToast('Invite link copied', 'Share it with friends to invite them to Benue Connect.');
      setTimeout(() => setCopiedInvite(false), 2400);
    } catch {
      onShowToast('Share link', getInviteUrl(me.username));
    }
  };

  const handleRoleSwitch = async (role: 'admin' | 'member') => {
    setSwitchingRole(true);
    try {
      await onSwitchPreviewRole(role);
    } finally {
      setSwitchingRole(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 lg:pb-12 space-y-6">
      {/* Header Summary Card */}
      <section className="rounded-3xl glass-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar
            src={me.avatarUrl}
            name={me.displayName}
            size="lg"
            shape="rounded"
            online={me.isOnline}
            showOnlineDot
          />
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-white truncate flex items-center gap-1.5">
              <span className="truncate">
                {me.displayName}, {me.age}
              </span>
              {me.verified && (
                <BadgeCheck className="w-5 h-5 text-sky-400 shrink-0 fill-sky-400/20" />
              )}
            </h1>
            <p className="text-sm font-semibold text-[#C084FC] truncate">@{me.username}</p>
            <p className="text-xs text-purple-200/60 mt-0.5 truncate">
              {me.city || 'Add your town to help nearby matches find you'}
            </p>
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="min-h-[42px] px-4 rounded-xl btn-purple-glass text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Shield className="w-4 h-4 text-[#FF9B85]" />
            Open Admin Monitor
          </button>
        )}
      </section>

      {/* Edit Profile Form */}
      <form onSubmit={handleSaveProfile} className="rounded-3xl glass-card p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-white">Your Profile</h2>
          <p className="text-xs text-purple-200/60 mt-0.5">
            Your age stays separate from your @username so your profile always looks clean.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-purple-100/85">Display Name</span>
            <input
              type="text"
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="w-full min-h-[44px] rounded-xl bg-white/6 border border-white/10 px-3.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-purple-100/85">Age (18+)</span>
            <input
              type="number"
              min={APP_CONFIG.minAge}
              max={APP_CONFIG.maxAge}
              value={ageInput}
              onChange={(e) => setAgeInput(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-white/6 border border-white/10 px-3.5 text-sm font-mono-data text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-purple-100/85">@username</span>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#C084FC]">
                @
              </span>
              <input
                type="text"
                maxLength={24}
                disabled={isAdmin}
                value={username}
                onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                placeholder="yourhandle"
                className="w-full min-h-[44px] rounded-xl bg-white/6 border border-white/10 pl-8 pr-3.5 text-sm text-white disabled:opacity-60 placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
              />
            </div>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold text-purple-100/85">Town / Neighborhood</span>
            <input
              type="text"
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. High Level, Makurdi"
              className="w-full min-h-[44px] rounded-xl bg-white/6 border border-white/10 px-3.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-purple-100/85">About You</span>
          <textarea
            rows={3}
            maxLength={280}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share a quick intro about what you enjoy and who you'd like to meet..."
            className="w-full rounded-xl bg-white/6 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70 resize-none"
          />
          <span className="block text-right text-[11px] font-mono-data text-purple-200/45">
            {bio.length}/280
          </span>
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-purple-100/85">Profile Photo URL (optional)</span>
          <input
            type="url"
            maxLength={500}
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://..."
            className="w-full min-h-[44px] rounded-xl bg-white/6 border border-white/10 px-3.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
          />
        </label>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-purple-100/85 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E86A58]" />
              Interests ({interests.length}/8)
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {APP_CONFIG.interestsCatalog.map((tag) => {
              const active = interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                    active
                      ? 'btn-coral text-white border-transparent'
                      : 'glass-card-subtle text-purple-100/75 hover:border-purple-400/40'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        {saveError && (
          <p className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-200">
            {saveError}
          </p>
        )}
        {saveMessage && (
          <p className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3.5 py-2.5 text-xs text-emerald-200">
            {saveMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto min-h-[46px] px-7 rounded-2xl btn-coral text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {/* Location Sharing Card */}
      <section className="rounded-3xl glass-card p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl logo-glow text-white flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">Live Location</h2>
              <p className="text-xs text-purple-200/65 mt-0.5 leading-relaxed">
                {geoStatus === 'active' && myCoords
                  ? 'Your distance is live and updating while you explore.'
                  : geoError || 'Show up on the Live Map and see how close people are right now.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void onToggleShareLocation()}
            role="switch"
            aria-checked={me.shareLocation}
            aria-label="Toggle live location sharing"
            className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
              me.shareLocation ? 'bg-gradient-to-r from-[#E86A58] to-[#E04862]' : 'bg-white/15'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                me.shareLocation ? 'translate-x-5' : ''
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={onRequestGeo}
          className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-semibold text-purple-100 inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${geoStatus === 'requesting' ? 'animate-spin' : ''}`} />
          {myCoords ? 'Refresh Location' : 'Enable Location'}
        </button>
      </section>

      {/* Instant Alerts Card */}
      <section className="rounded-3xl glass-card p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/25 border border-violet-400/35 text-violet-200 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">Instant Alerts</h2>
              <p className="text-xs text-purple-200/65 mt-0.5 leading-relaxed">
                Get notified right away for new messages, likes, and sparks.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleToggleAlertsEnabled()}
            role="switch"
            aria-checked={alertsEnabled && notifPermission === 'granted'}
            aria-label="Toggle instant alerts"
            className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
              alertsEnabled && notifPermission === 'granted'
                ? 'bg-gradient-to-r from-[#E86A58] to-[#E04862]'
                : 'bg-white/15'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                alertsEnabled && notifPermission === 'granted' ? 'translate-x-5' : ''
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {notifPermission !== 'granted' && (
            <button
              type="button"
              disabled={enablingAlerts}
              onClick={() => void handleEnableAlerts()}
              className="min-h-[40px] px-4 rounded-xl btn-coral text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Bell className="w-3.5 h-3.5" />
              {enablingAlerts ? 'Turning on...' : 'Turn On Alerts'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleToggleSound()}
            className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-semibold text-purple-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-300" /> : <VolumeX className="w-3.5 h-3.5 text-purple-200/50" />}
            Sound {soundEnabled ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => void handleTestAlert()}
            className="min-h-[40px] px-4 rounded-xl btn-purple-glass text-white text-xs font-semibold cursor-pointer"
          >
            Send Test Alert
          </button>
        </div>

        {alertFeedback && (
          <p className="text-xs text-purple-100/80 rounded-xl glass-card-subtle px-3.5 py-2">
            {alertFeedback}
          </p>
        )}
      </section>

      {/* Invite Friends Card */}
      <section className="rounded-3xl glass-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E04862]/20 border border-[#E04862]/35 text-[#FF9B85] flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-white">Invite Friends</h2>
            <p className="text-xs text-purple-200/65 mt-0.5">
              Bring your circle onto {APP_CONFIG.name} and connect faster.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyInvite()}
          className="min-h-[42px] px-5 rounded-xl btn-purple-glass text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          {copiedInvite ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
          {copiedInvite ? 'Copied!' : 'Copy Invite Link'}
        </button>
      </section>

      {/* Desktop Preview Account Switcher (hidden inside real Telegram) */}
      {mode === 'preview' && (
        <section className="rounded-3xl glass-card-subtle p-5 space-y-3 border border-white/10">
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-100/85">
            <UserCog className="w-4 h-4 text-[#C084FC]" />
            Preview View
          </div>
          <p className="text-xs text-purple-200/60">
            Switch between the owner account (@{APP_CONFIG.adminUsername}) and a standard member view while browsing outside Telegram.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={switchingRole || isAdmin}
              onClick={() => void handleRoleSwitch('admin')}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                isAdmin
                  ? 'btn-coral text-white'
                  : 'bg-white/8 text-purple-100 hover:bg-white/14'
              }`}
            >
              @{APP_CONFIG.adminUsername}
            </button>
            <button
              type="button"
              disabled={switchingRole || !isAdmin}
              onClick={() => void handleRoleSwitch('member')}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                !isAdmin
                  ? 'btn-coral text-white'
                  : 'bg-white/8 text-purple-100 hover:bg-white/14'
              }`}
            >
              Regular Member
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
