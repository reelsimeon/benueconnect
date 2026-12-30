import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  BellRing,
  Camera,
  Check,
  Copy,
  Gift,
  LogOut,
  MapPin,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_CONFIG, getInviteShareText, getInviteUrl } from '../config/appConfig';
import { updateProfileApi, uploadPhotoApi } from '../lib/apiClient';
import {
  enableWebPushNotifications,
  getNotificationPermission,
  playSoftAlertTone,
  showNativeNotification,
} from '../lib/messaging';
import { triggerHaptic } from '../lib/telegram';
import type { GeoCoords, GeoPermissionStatus, MemberProfile } from '../types';
import { sanitizeUsername, validateAge, validateUsername } from '../utils/geo';
import { compressImageFile } from '../utils/imageUpload';
import { Avatar } from './Avatar';

interface ProfileSettingsViewProps {
  me: MemberProfile;
  isAdmin: boolean;
  myCoords: GeoCoords | null;
  geoStatus: GeoPermissionStatus;
  geoError: string | null;
  onProfileUpdated: (member: MemberProfile) => void;
  onRequestGeo: () => void;
  onToggleShareLocation: () => Promise<void>;
  onOpenAdmin: () => void;
  onSignOut: () => Promise<void>;
  onShowToast: (title: string, body: string) => void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  me,
  isAdmin,
  myCoords,
  geoStatus,
  geoError,
  onProfileUpdated,
  onRequestGeo,
  onToggleShareLocation,
  onOpenAdmin,
  onSignOut,
  onShowToast,
}) => {
  const [displayName, setDisplayName] = useState(me.displayName);
  const [username, setUsername] = useState(me.username);
  const [ageInput, setAgeInput] = useState(String(me.age));
  const [city, setCity] = useState(me.city);
  const [vibe, setVibe] = useState(me.vibe || '');
  const [bio, setBio] = useState(me.bio);
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl);
  const [interests, setInterests] = useState<string[]>(me.interests);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [notifPermission, setNotifPermission] = useState(getNotificationPermission());
  const [alertsEnabled, setAlertsEnabled] = useState(me.notificationsEnabled ?? true);
  const [soundEnabled, setSoundEnabled] = useState(me.notificationSound ?? true);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [enablingAlerts, setEnablingAlerts] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(me.displayName);
    setUsername(me.username);
    setAgeInput(String(me.age));
    setCity(me.city);
    setVibe(me.vibe || '');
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

  const handleUploadRealPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const compressed = await compressImageFile(file, { maxDim: 720, quality: 0.85 });
      const up = await uploadPhotoApi(compressed);
      const res = await updateProfileApi({ avatarUrl: up.url });
      setAvatarUrl(up.url);
      onProfileUpdated(res.member);
      triggerHaptic('success');
      setSaveMessage('Profile photo updated.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setUploadingPhoto(true);
    setSaveError(null);
    try {
      const res = await updateProfileApi({ avatarUrl: '' });
      setAvatarUrl('');
      onProfileUpdated(res.member);
      setSaveMessage('Profile photo removed.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not remove photo.');
    } finally {
      setUploadingPhoto(false);
    }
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

    setSaving(true);
    try {
      const res = await updateProfileApi({
        displayName: cleanName,
        username: isAdmin ? undefined : cleanHandle,
        age: ageCheck.value,
        city: city.trim(),
        vibe: vibe.trim(),
        bio: bio.trim(),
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
      if (granted) triggerHaptic('success');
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
      title: APP_CONFIG.name,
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

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 lg:pb-12 space-y-6 animate-tab-in">
      {/* Header Summary Card with Real Photo Upload */}
      <section className="rounded-[30px] glass-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            <Avatar
              src={avatarUrl}
              name={me.displayName}
              size="xl"
              shape="rounded"
              online={me.isOnline}
              showOnlineDot
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleUploadRealPhoto}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload your profile photo"
              className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full btn-coral text-white flex items-center justify-center shadow-lg cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white truncate flex items-center gap-1.5">
              <span className="truncate">
                {me.displayName}, {me.age}
              </span>
              {me.verified && (
                <BadgeCheck className="w-5 h-5 text-sky-400 shrink-0 fill-sky-400/20" />
              )}
            </h1>
            <p className="text-sm font-bold text-[#C084FC] truncate">@{me.username}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-bold text-white glass-pill hover:bg-white/15 rounded-full px-3 py-1 cursor-pointer disabled:opacity-50"
              >
                {uploadingPhoto ? 'Uploading...' : avatarUrl ? 'Change Photo' : 'Add Your Photo'}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => void handleRemovePhoto()}
                  className="text-xs font-semibold text-rose-200/85 hover:text-rose-100 inline-flex items-center gap-1 px-2 py-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="min-h-[44px] px-4 rounded-2xl btn-purple-glass text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Shield className="w-4 h-4 text-[#FF9B85]" />
            Admin Monitor
          </button>
        )}
      </section>

      {/* Edit Profile Form */}
      <form onSubmit={handleSaveProfile} className="rounded-[30px] glass-card p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-extrabold text-white">Your Profile</h2>
          <p className="text-xs text-purple-200/65 mt-0.5">
            {me.authMethod === 'phone'
              ? `Signed in with ${me.phoneMasked || 'your phone number'}. Your age stays separate from your @username.`
              : 'Synced directly with your Telegram account. Your age stays separate from your @username.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-xs font-bold text-purple-100/85">Display Name</span>
            <input
              type="text"
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="w-full min-h-[44px] rounded-xl bg-white/8 border border-white/12 px-3.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#C084FC]/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-bold text-purple-100/85">Age (18+)</span>
            <input
              type="number"
              min={APP_CONFIG.minAge}
              max={APP_CONFIG.maxAge}
              value={ageInput}
              onChange={(e) => setAgeInput(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-white/8 border border-white/12 px-3.5 text-sm font-mono-data text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#C084FC]/70"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-bold text-purple-100/85">@username</span>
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
                className="w-full min-h-[44px] rounded-xl bg-white/8 border border-white/12 pl-8 pr-3.5 text-sm text-white disabled:opacity-60 placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#C084FC]/70"
              />
            </div>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-bold text-purple-100/85">Town / Neighborhood</span>
            <input
              type="text"
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. High Level, Makurdi"
              className="w-full min-h-[44px] rounded-xl bg-white/8 border border-white/12 px-3.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#C084FC]/70"
            />
          </label>
        </div>

        {/* Quick Town Chips */}
        <div className="flex flex-wrap gap-1.5">
          {APP_CONFIG.townsCatalog.map((town) => (
            <button
              key={town}
              type="button"
              onClick={() => setCity(town)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition-all ${
                city.toLowerCase() === town.toLowerCase()
                  ? 'btn-purple-glass text-white'
                  : 'glass-pill text-purple-100/75 hover:bg-white/14'
              }`}
            >
              {town}
            </button>
          ))}
        </div>

        {/* Current Vibe */}
        <div className="space-y-2">
          <span className="text-xs font-bold text-purple-100/85 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#FF9B85]" />
            Your Vibe Today
          </span>
          <div className="flex flex-wrap gap-2">
            {APP_CONFIG.vibesCatalog.map((item) => {
              const active = vibe === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setVibe(active ? '' : item)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border transition-all ${
                    active
                      ? 'btn-coral text-white border-transparent'
                      : 'glass-pill text-purple-100/80 hover:bg-white/14'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-bold text-purple-100/85">About You</span>
          <textarea
            rows={3}
            maxLength={280}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share a quick intro about what you enjoy and who you'd like to meet..."
            className="w-full rounded-xl bg-white/8 border border-white/12 px-3.5 py-2.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#C084FC]/70 resize-none"
          />
          <span className="block text-right text-[11px] font-mono-data text-purple-200/45">
            {bio.length}/280
          </span>
        </label>

        <div className="space-y-2">
          <span className="text-xs font-bold text-purple-100/85">
            Interests ({interests.length}/8)
          </span>
          <div className="flex flex-wrap gap-2">
            {APP_CONFIG.interestsCatalog.map((tag) => {
              const active = interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                    active
                      ? 'btn-coral text-white border-transparent'
                      : 'glass-pill text-purple-100/80 hover:bg-white/14'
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
          className="w-full sm:w-auto min-h-[46px] px-7 rounded-2xl btn-coral text-white text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {/* Live Location Card */}
      <section className="rounded-[28px] glass-card p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E04862]/25 border border-[#FF7B6B]/40 text-[#FF9B85] flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">Live Location</h2>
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
              me.shareLocation ? 'bg-gradient-to-r from-[#FF7B6B] to-[#E04862]' : 'bg-white/15'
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
          className="min-h-[40px] px-4 rounded-xl glass-pill hover:bg-white/15 text-xs font-bold text-purple-100 inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${geoStatus === 'requesting' ? 'animate-spin' : ''}`} />
          {myCoords ? 'Refresh Location' : 'Enable Location'}
        </button>
      </section>

      {/* Instant Alerts Card */}
      <section className="rounded-[28px] glass-card p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/25 border border-violet-300/40 text-violet-200 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">Instant Alerts</h2>
              <p className="text-xs text-purple-200/65 mt-0.5 leading-relaxed">
                Get notified right away for new messages, photos, likes, and sparks.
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
                ? 'bg-gradient-to-r from-[#FF7B6B] to-[#E04862]'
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
              className="min-h-[40px] px-4 rounded-xl btn-coral text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Bell className="w-3.5 h-3.5" />
              {enablingAlerts ? 'Turning on...' : 'Turn On Alerts'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleToggleSound()}
            className="min-h-[40px] px-4 rounded-xl glass-pill hover:bg-white/15 text-xs font-bold text-purple-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-purple-200/50" />
            )}
            Sound {soundEnabled ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => void handleTestAlert()}
            className="min-h-[40px] px-4 rounded-xl btn-purple-glass text-white text-xs font-bold cursor-pointer"
          >
            Send Test Alert
          </button>
        </div>

        {alertFeedback && (
          <p className="text-xs text-purple-100/80 rounded-xl glass-pill px-3.5 py-2">
            {alertFeedback}
          </p>
        )}
      </section>

      {/* Invite Friends Card */}
      <section className="rounded-[28px] glass-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E04862]/20 border border-[#E04862]/35 text-[#FF9B85] flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">Invite Friends</h2>
            <p className="text-xs text-purple-200/65 mt-0.5">
              Bring your circle onto {APP_CONFIG.name} and connect faster.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyInvite()}
          className="min-h-[42px] px-5 rounded-xl btn-purple-glass text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          {copiedInvite ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
          {copiedInvite ? 'Copied!' : 'Copy Invite Link'}
        </button>
      </section>

      {/* Sign Out */}
      <div className="flex justify-center pt-1">
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="min-h-[42px] px-5 rounded-2xl glass-pill hover:bg-rose-500/20 text-xs font-bold text-rose-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </div>
  );
};
