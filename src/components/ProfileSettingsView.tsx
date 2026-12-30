import React, { useState } from 'react';
import {
  BellRing,
  Check,
  Copy,
  LogOut,
  MapPin,
  Moon,
  Send,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_CONFIG, getInviteShareText, getInviteUrl } from '../config/appConfig';
import { savePushPreferences, updateMemberProfile } from '../lib/dataService';
import {
  enableWebPushNotifications,
  getNotificationPermission,
  showNativeNotification,
} from '../lib/messaging';
import type { GeoCoords, GeoPermissionStatus, PublicProfile, UserPrivate } from '../types';
import {
  formatCoordinates,
  sanitizeUsername,
  validateAge,
  validateUsername,
} from '../utils/geo';
import { Avatar } from './Avatar';

interface ProfileSettingsViewProps {
  me: PublicProfile;
  userPrivate: UserPrivate | null;
  isAdmin: boolean;
  myCoords: GeoCoords | null;
  geoStatus: GeoPermissionStatus;
  dark: boolean;
  onToggleTheme: () => void;
  onRequestGeo: () => void;
  onSignOut: () => Promise<void>;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  me,
  userPrivate,
  isAdmin,
  myCoords,
  geoStatus,
  dark,
  onToggleTheme,
  onRequestGeo,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(me.displayName);
  const [username, setUsername] = useState(me.username);
  const [age, setAge] = useState(String(me.age));
  const [city, setCity] = useState(me.city || '');
  const [bio, setBio] = useState(me.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl || '');
  const [interests, setInterests] = useState<string[]>(me.interests || []);
  const [shareLocation, setShareLocation] = useState(me.shareLocation);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const permission = getNotificationPermission();
  const hasVapid = Boolean((import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim());

  const toggleInterest = (tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length < 8 ? [...prev, tag] : prev
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);

    const userCheck = validateUsername(username, isAdmin);
    if (!userCheck.valid) {
      setSaveError(userCheck.error || 'Invalid username.');
      return;
    }

    const ageCheck = validateAge(age);
    if (!ageCheck.valid) {
      setSaveError(ageCheck.error || 'Age must be 18 or older.');
      return;
    }

    setSaving(true);
    try {
      await updateMemberProfile({
        uid: me.uid,
        previousUsername: me.username,
        newUsername: userCheck.clean,
        displayName,
        age: ageCheck.value,
        bio,
        city,
        interests,
        avatarUrl,
        shareLocation,
        notificationsEnabled: Boolean(userPrivate?.notificationsEnabled),
      });
      setSaveMessage('Profile saved and synced.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const result = await enableWebPushNotifications();
      await savePushPreferences({
        uid: me.uid,
        username: me.username,
        notificationsEnabled: result.permission === 'granted',
        notificationSound: userPrivate?.notificationSound ?? true,
        fcmToken: result.token,
      });
      setPushFeedback(result.message);
    } finally {
      setPushBusy(false);
    }
  };

  const handleToggleSound = async () => {
    await savePushPreferences({
      uid: me.uid,
      username: me.username,
      notificationsEnabled: Boolean(userPrivate?.notificationsEnabled),
      notificationSound: !(userPrivate?.notificationSound ?? true),
    });
  };

  const handleTestNotification = async () => {
    const ok = await showNativeNotification({
      title: `${APP_CONFIG.name} · Test Alert`,
      body: 'Web push notifications are working for incoming messages and match requests.',
      tag: 'benue-connect-test',
      targetTab: 'matches',
    });
    setPushFeedback(
      ok
        ? 'Test notification sent. Check your system notification tray.'
        : 'Enable notification permission above first to receive browser alerts.'
    );
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(getInviteShareText(me.username));
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10 pb-24 lg:pb-12 space-y-6">
      {/* Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-4">
          <Avatar src={avatarUrl} name={displayName || me.displayName} size="xl" ring="emerald" />
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {me.displayName}{' '}
              <span className="font-sans font-normal text-slate-500 dark:text-slate-400">
                {me.age}
              </span>
            </h1>
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
              @{me.username}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {userPrivate?.email || 'Verified member'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start">
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {dark ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5 cursor-pointer hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>

      {/* FCM Web Push Notifications Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Web Push Notifications (FCM)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                Receive instant alerts for incoming encrypted messages and match requests.
              </p>
              <p className="mt-1.5 text-xs font-mono-data text-slate-500 dark:text-slate-400">
                Permission: {permission} · FCM token:{' '}
                {userPrivate?.fcmToken ? 'Registered' : hasVapid ? 'Pending opt-in' : 'Needs VAPID key'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={pushBusy}
            onClick={handleEnablePush}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <BellRing className="w-4 h-4" />
            {pushBusy ? 'Enabling...' : permission === 'granted' ? 'Refresh FCM Token' : 'Enable Push Alerts'}
          </button>

          <button
            type="button"
            onClick={handleTestNotification}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send Test Alert
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer"
          >
            {(userPrivate?.notificationSound ?? true) ? (
              <Volume2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            {(userPrivate?.notificationSound ?? true) ? 'Sound on' : 'Muted'}
          </button>
        </div>

        {pushFeedback && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">{pushFeedback}</p>
        )}
      </section>

      {/* Live GPS Coordinates Panel */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Live GPS Tracking
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-data mt-0.5">
              {myCoords
                ? `${formatCoordinates(myCoords.lat, myCoords.lng)} (±${myCoords.accuracyMeters}m)`
                : formatCoordinates(me.lat, me.lng)}{' '}
              · Status: {geoStatus}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRequestGeo}
          className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer self-start sm:self-auto"
        >
          Refresh GPS Fix
        </button>
      </section>

      {/* Profile Editor Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Profile Details
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Display Name
            </span>
            <input
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Age (18+)
            </span>
            <input
              type="number"
              required
              min={APP_CONFIG.minAge}
              max={APP_CONFIG.maxAge}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white font-mono-data focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Username
            </span>
            <div className="mt-1.5 relative flex items-center">
              <span className="absolute left-3.5 text-sm text-slate-400">@</span>
              <input
                type="text"
                required
                disabled={isAdmin}
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Area / Town
            </span>
            <input
              type="text"
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Gboko, Makurdi, Otukpo"
              className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Bio
          </span>
          <textarea
            rows={3}
            maxLength={280}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Avatar Image URL
          </span>
          <input
            type="url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </label>

        <div>
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Interests
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            {APP_CONFIG.interestsCatalog.map((tag) => {
              const selected = interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-500'
                  }`}
                >
                  {selected && <Check className="inline w-3 h-3 mr-1 -mt-0.5" />}
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 cursor-pointer">
          <div>
            <span className="text-sm font-semibold text-slate-900 dark:text-white block">
              Show my pin on the Live Map
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Disable to stay searchable offline without broadcasting GPS coordinates.
            </span>
          </div>
          <input
            type="checkbox"
            checked={shareLocation}
            onChange={(e) => setShareLocation(e.target.checked)}
            className="w-5 h-5 accent-emerald-700 shrink-0"
          />
        </label>

        {saveError && (
          <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">
            {saveError}
          </p>
        )}
        {saveMessage && (
          <p className="text-sm text-emerald-700 dark:text-emerald-400">{saveMessage}</p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {/* Invite Friends Link */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Invite to {APP_CONFIG.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-data mt-0.5">
            {getInviteUrl(me.username)}
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopyInvite}
          className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          {copiedInvite ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copiedInvite ? 'Copied Link' : 'Copy Invite Link'}
        </button>
      </section>
    </div>
  );
};
