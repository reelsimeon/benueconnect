import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  ChevronRight,
  Gift,
  Heart,
  MapPin,
  MessageSquare,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import type { GeoCoords, MemberProfile } from '../types';
import { formatDistance, formatRelativeTime, haversineDistanceMeters } from '../utils/geo';
import { Avatar } from './Avatar';

interface ExploreViewProps {
  me: MemberProfile;
  members: MemberProfile[];
  myCoords: GeoCoords | null;
  likedUids: string[];
  onOpenLiveMap: () => void;
  onInviteFriends: () => void;
  onSelectMember: (member: MemberProfile) => void;
  onToggleLike: (member: MemberProfile) => Promise<void>;
  onStartChat: (member: MemberProfile) => void;
  onSendSpark: (member: MemberProfile) => Promise<void>;
}

type SortMode = 'distance' | 'online' | 'recent';

export const ExploreView: React.FC<ExploreViewProps> = ({
  me,
  members,
  myCoords,
  likedUids,
  onOpenLiveMap,
  onInviteFriends,
  onSelectMember,
  onToggleLike,
  onStartChat,
  onSendSpark,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [selectedInterest, setSelectedInterest] = useState<string>('');
  const [showInterestsBar, setShowInterestsBar] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('distance');
  const [busySparkUid, setBusySparkUid] = useState<string | null>(null);

  const onlineTotal = useMemo(() => members.filter((m) => m.isOnline).length, [members]);

  const enriched = useMemo(() => {
    const q = searchQuery.trim().replace(/^@+/, '').toLowerCase();
    return members
      .filter((m) => m.uid !== me.uid)
      .map((m) => ({
        member: m,
        distanceMeters:
          myCoords &&
          m.shareLocation &&
          typeof m.lat === 'number' &&
          typeof m.lng === 'number'
            ? haversineDistanceMeters(myCoords.lat, myCoords.lng, m.lat, m.lng)
            : typeof me.lat === 'number' &&
                typeof me.lng === 'number' &&
                me.shareLocation &&
                m.shareLocation &&
                typeof m.lat === 'number' &&
                typeof m.lng === 'number'
              ? haversineDistanceMeters(me.lat, me.lng, m.lat, m.lng)
              : null,
      }))
      .filter(({ member, distanceMeters }) => {
        if (onlineOnly && !member.isOnline) return false;
        if (verifiedOnly && !member.verified) return false;
        if (nearbyOnly && (distanceMeters === null || distanceMeters > 25000)) return false;
        if (selectedInterest && !member.interests.includes(selectedInterest)) return false;
        if (!q) return true;
        return (
          member.usernameLower.includes(q) ||
          member.displayName.toLowerCase().includes(q) ||
          member.city.toLowerCase().includes(q) ||
          member.interests.some((i) => i.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'online' && a.member.isOnline !== b.member.isOnline) {
          return a.member.isOnline ? -1 : 1;
        }
        if (sortBy === 'recent') {
          return (b.member.lastSeenAt || 0) - (a.member.lastSeenAt || 0);
        }
        if (a.distanceMeters !== null && b.distanceMeters !== null) {
          return a.distanceMeters - b.distanceMeters;
        }
        if (a.distanceMeters !== null) return -1;
        if (b.distanceMeters !== null) return 1;
        return (b.member.lastSeenAt || 0) - (a.member.lastSeenAt || 0);
      });
  }, [members, me, myCoords, onlineOnly, nearbyOnly, verifiedOnly, selectedInterest, searchQuery, sortBy]);

  const handleSpark = async (member: MemberProfile) => {
    setBusySparkUid(member.uid);
    try {
      await onSendSpark(member);
    } finally {
      setBusySparkUid(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28 lg:pb-12 space-y-5">
      {/* Hero Banner Card matching midnight-plum glass reference */}
      <section className="relative rounded-3xl overflow-hidden border border-[#9D4EDD]/25 shadow-[0_18px_48px_-16px_rgba(124,58,237,0.35)]">
        <img
          src={APP_CONFIG.assets.heroBg}
          alt="Evening view over Benue"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#161024]/92 via-[#241638]/82 to-[#4A1C3C]/72" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#120E1D]/95 via-transparent to-transparent" />

        <div className="relative z-10 p-5 sm:p-8 lg:p-10">
          <div className="flex flex-wrap items-center gap-2 text-xs text-purple-100/90">
            <span className="font-semibold text-white">@{me.username}</span>
            <span aria-hidden="true">·</span>
            <span>{onlineTotal} online</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-data">{members.length} members</span>
          </div>

          <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.08] max-w-xl [text-wrap:balance]">
            Discover verified adults near you right now.
          </h1>
          <p className="mt-3 text-sm sm:text-base text-purple-100/80 leading-relaxed max-w-lg">
            Search by username, find active connections on the Live Map, and start private chats that feel effortless.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenLiveMap}
              className="min-h-[46px] flex-1 sm:flex-initial px-6 rounded-2xl btn-coral text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-4 h-4" />
              Open Live Map
            </button>
            <button
              type="button"
              onClick={onInviteFriends}
              className="min-h-[46px] flex-1 sm:flex-initial px-6 rounded-2xl btn-purple-glass text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <Gift className="w-4 h-4" />
              Invite Friends
            </button>
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-purple-200/50 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search members by @username, town, or interests..."
          aria-label="Search members"
          className="w-full min-h-[48px] rounded-2xl glass-card pl-11 pr-10 text-sm text-white placeholder:text-purple-200/45 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-purple-200/60 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Interactive Filter Controls */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setOnlineOnly((v) => !v)}
            className={`min-h-[38px] px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              onlineOnly
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'glass-card-subtle text-purple-100/85 hover:border-purple-400/40'
            }`}
          >
            Online Now
          </button>
          <button
            type="button"
            onClick={() => setNearbyOnly((v) => !v)}
            className={`min-h-[38px] px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              nearbyOnly
                ? 'bg-[#E04862]/25 border-[#E04862]/70 text-rose-100'
                : 'glass-card-subtle text-purple-100/85 hover:border-purple-400/40'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 text-[#E86A58]" />
            Nearby
          </button>
          <button
            type="button"
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`min-h-[38px] px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              verifiedOnly
                ? 'bg-violet-500/30 border-violet-400/70 text-violet-100'
                : 'glass-card-subtle text-purple-100/85 hover:border-purple-400/40'
            }`}
          >
            <BadgeCheck className="w-3.5 h-3.5 text-sky-400" />
            Verified Only
          </button>
          <button
            type="button"
            onClick={() => setShowInterestsBar((v) => !v)}
            className={`min-h-[38px] px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showInterestsBar || selectedInterest
                ? 'bg-[#9D4EDD]/30 border-[#C084FC]/70 text-purple-100'
                : 'glass-card-subtle text-purple-100/85 hover:border-purple-400/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#E86A58]" />
            {selectedInterest || 'Interests'}
          </button>
        </div>

        {showInterestsBar && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setSelectedInterest('')}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border ${
                !selectedInterest
                  ? 'bg-white text-[#120E1D] border-white'
                  : 'glass-card-subtle text-purple-100/75 border-white/10'
              }`}
            >
              All
            </button>
            {APP_CONFIG.interestsCatalog.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedInterest(selectedInterest === tag ? '' : tag)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border ${
                  selectedInterest === tag
                    ? 'btn-coral text-white border-transparent'
                    : 'glass-card-subtle text-purple-100/75 border-white/10 hover:border-purple-400/40'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Section Header + Sort Selector */}
      <div className="flex items-center justify-between gap-4 pt-1">
        <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
          Members Nearby ({enriched.length})
        </h2>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortMode)}
          aria-label="Sort members"
          className="rounded-xl glass-card px-3 py-2 text-xs font-medium text-purple-100 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/60 cursor-pointer"
        >
          <option value="distance" className="bg-[#1B1429]">Sort: Nearest</option>
          <option value="online" className="bg-[#1B1429]">Sort: Online Now</option>
          <option value="recent" className="bg-[#1B1429]">Sort: Recently Active</option>
        </select>
      </div>

      {/* Member Cards Grid */}
      {enriched.length === 0 ? (
        <div className="rounded-3xl glass-card p-10 text-center">
          <p className="font-display text-lg font-bold text-white">No members match right now</p>
          <p className="mt-1.5 text-sm text-purple-100/65 max-w-sm mx-auto">
            {members.length <= 1
              ? 'Share your invite link with friends to see them pop up here and on the Live Map.'
              : 'Try clearing a filter or searching by another @username.'}
          </p>
          <button
            type="button"
            onClick={members.length <= 1 ? onInviteFriends : () => {
              setOnlineOnly(false);
              setNearbyOnly(false);
              setVerifiedOnly(false);
              setSelectedInterest('');
              setSearchQuery('');
            }}
            className="mt-5 min-h-[42px] px-5 rounded-xl btn-coral text-white text-xs font-semibold cursor-pointer"
          >
            {members.length <= 1 ? 'Invite Friends' : 'Show Everyone'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {enriched.map(({ member, distanceMeters }) => {
            const liked = likedUids.includes(member.uid);
            return (
              <article
                key={member.uid}
                className="rounded-3xl glass-card p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-[#9D4EDD]/45 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectMember(member)}
                  className="flex items-start gap-3.5 text-left cursor-pointer group"
                >
                  <Avatar
                    src={member.avatarUrl}
                    name={member.displayName}
                    size="lg"
                    shape="rounded"
                    online={member.isOnline}
                    showOnlineDot
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-bold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">
                          {member.displayName}, {member.age}
                        </span>
                        {member.verified && (
                          <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0 fill-sky-400/20" />
                        )}
                      </h3>
                      <ChevronRight className="w-4 h-4 text-purple-200/40 group-hover:text-white shrink-0" />
                    </div>
                    <p className="text-xs font-semibold text-[#C084FC] truncate">
                      @{member.username}
                    </p>
                    <p className="mt-1 text-xs text-purple-100/65 truncate">
                      {member.city ? `${member.city} · ` : ''}
                      {member.isOnline ? 'Online now' : `Seen ${formatRelativeTime(member.lastSeenAt)}`}
                      {distanceMeters !== null ? (
                        <>
                          {' · '}
                          <span className="font-mono-data text-purple-100/85">
                            {formatDistance(distanceMeters)}
                          </span>
                        </>
                      ) : null}
                    </p>
                    {member.verified && (
                      <p className="mt-1.5 text-[11px] font-medium text-emerald-300/90">
                        Verified member
                      </p>
                    )}
                  </div>
                </button>

                {member.bio && (
                  <p className="text-sm text-purple-50/80 leading-relaxed line-clamp-2">
                    {member.bio}
                  </p>
                )}

                {/* Quick Action Buttons matching reference layout */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void onToggleLike(member)}
                    className={`min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                      liked
                        ? 'btn-coral text-white'
                        : 'bg-white/6 hover:bg-white/12 border border-white/10 text-purple-100'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-white' : ''}`} />
                    {liked ? 'Liked' : 'Like'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartChat(member)}
                    className="min-h-[42px] rounded-xl btn-purple-glass text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Chat
                  </button>
                  <button
                    type="button"
                    disabled={busySparkUid === member.uid}
                    onClick={() => void handleSpark(member)}
                    className="min-h-[42px] rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    {busySparkUid === member.uid ? 'Sent!' : 'Spark'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
