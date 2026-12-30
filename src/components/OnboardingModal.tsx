import React, { useState } from 'react';
import { BellRing, Check, MapPin, ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { completeOnboardingProfile } from '../lib/dataService';
import { enableWebPushNotifications } from '../lib/messaging';
import { sanitizeUsername, validateAge, validateUsername } from '../utils/geo';
import { Avatar } from './Avatar';

interface OnboardingModalProps {
  uid: string;
  email: string;
  defaultDisplayName: string;
  defaultAvatarUrl: string;
  isBootstrapAdmin: boolean;
  onComplete: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  uid,
  email,
  defaultDisplayName,
  defaultAvatarUrl,
  isBootstrapAdmin,
  onComplete,
}) => {
  const initialUsername = isBootstrapAdmin
    ? APP_CONFIG.adminUsername
    : sanitizeUsername(email.split('@')[0] || '');

  const [displayName, setDisplayName] = useState(defaultDisplayName.slice(0, 60));
  const [username, setUsername] = useState(initialUsername);
  const [age, setAge] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [shareLocation, setShareLocation] = useState(true);
  const [enablePush, setEnablePush] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState(
    isBootstrapAdmin ? APP_CONFIG.assets.adminAvatar : defaultAvatarUrl
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const toggleInterest = (tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length < 8 ? [...prev, tag] : prev
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusNote(null);

    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setError('Enter your display name (at least 2 characters).');
      return;
    }

    const userCheck = validateUsername(username, isBootstrapAdmin);
    if (!userCheck.valid) {
      setError(userCheck.error || 'Enter a valid username.');
      return;
    }

    const ageCheck = validateAge(age);
    if (!ageCheck.valid) {
      setError(ageCheck.error || 'Enter a valid age (18+).');
      return;
    }

    setSubmitting(true);
    try {
      let coords: { lat: number; lng: number; accuracyMeters: number } | null = null;
      if (shareLocation && typeof navigator !== 'undefined' && navigator.geolocation) {
        setStatusNote('Requesting live GPS location...');
        coords = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) =>
              resolve({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracyMeters: Math.round(pos.coords.accuracy || 0),
              }),
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 7000 }
          );
        });
      }

      let fcmToken: string | null = null;
      let notifActive = false;
      if (enablePush) {
        setStatusNote('Setting up push notifications...');
        const pushResult = await enableWebPushNotifications();
        notifActive = pushResult.permission === 'granted';
        fcmToken = pushResult.token;
      }

      setStatusNote(`Creating your ${APP_CONFIG.name} profile...`);
      await completeOnboardingProfile({
        uid,
        email,
        username: userCheck.clean,
        displayName: cleanName,
        age: ageCheck.value,
        bio,
        city,
        interests,
        avatarUrl,
        shareLocation,
        notificationsEnabled: notifActive,
        fcmToken,
        coords,
        isBootstrapAdmin,
      });

      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your profile.');
    } finally {
      setSubmitting(false);
      setStatusNote(null);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F6F8F7] dark:bg-[#0B1210] py-8 px-4 sm:px-6 flex items-center justify-center">
      <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden animate-sheet-up">
        <div className="px-6 pt-7 pb-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-4">
          <Avatar src={avatarUrl} name={displayName || APP_CONFIG.name} size="lg" ring="emerald" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Set up your profile
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
              {email} · {APP_CONFIG.name}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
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
                placeholder="e.g. Terna Iorfa"
                className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Age (18+ required)
              </span>
              <input
                type="number"
                required
                min={APP_CONFIG.minAge}
                max={APP_CONFIG.maxAge}
                inputMode="numeric"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="e.g. 25"
                className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white font-mono-data focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Username (no age appended)
              </span>
              <div className="mt-1.5 relative flex items-center">
                <span className="absolute left-3.5 text-sm font-semibold text-slate-400">@</span>
                <input
                  type="text"
                  required
                  maxLength={24}
                  disabled={isBootstrapAdmin}
                  value={username}
                  onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                  placeholder="yourhandle"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              {isBootstrapAdmin && (
                <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                  Reserved administrator handle verified for this account.
                </p>
              )}
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Area / Town (optional)
              </span>
              <input
                type="text"
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. High Level, Makurdi"
                className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Bio (optional)
            </span>
            <textarea
              rows={2}
              maxLength={280}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Say hello to nearby members..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Avatar URL (optional)
            </span>
            <input
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </label>

          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Interests (pick up to 8)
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

          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-white block">
                    Share live GPS location
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Appear on the Live Map and calculate real Haversine distance. Revocable anytime.
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={shareLocation}
                onChange={(e) => setShareLocation(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-emerald-700 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <BellRing className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-white block">
                    Enable instant push alerts
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Receive Firebase Cloud Messaging notifications for messages and match requests.
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={enablePush}
                onChange={(e) => setEnablePush(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-emerald-700 shrink-0"
              />
            </label>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300" role="alert">
              {error}
            </div>
          )}

          {statusNote && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{statusNote}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {submitting ? 'Creating Profile...' : `Join ${APP_CONFIG.name}`}
          </button>

          <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            By joining, you confirm you are 18+ years old.
          </p>
        </form>
      </div>
    </div>
  );
};
