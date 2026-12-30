import React, { useMemo, useState } from 'react';
import { HeartHandshake, MessageSquare, Search, X } from 'lucide-react';
import type { GeoCoords, MatchRequest, PublicProfile } from '../types';
import { formatDistance, formatRelativeTime, haversineDistanceMeters } from '../utils/geo';
import { Avatar } from './Avatar';

interface SearchViewProps {
  me: PublicProfile;
  members: PublicProfile[];
  myCoords: GeoCoords | null;
  matches: MatchRequest[];
  onSelectMember: (member: PublicProfile) => void;
  onStartChat: (member: PublicProfile) => void;
  onSendMatch: (member: PublicProfile, note: string) => Promise<void>;
}

type StatusFilter = 'all' | 'online' | 'offline';

export const SearchView: React.FC<SearchViewProps> = ({
  me,
  members,
  myCoords,
  matches,
  onSelectMember,
  onStartChat,
  onSendMatch,
}) => {
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sendingUid, setSendingUid] = useState<string | null>(null);

  const matchByPeer = useMemo(() => {
    const map: Record<string, MatchRequest> = {};
    for (const m of matches) {
      const peer = m.fromUid === me.uid ? m.toUid : m.fromUid;
      map[peer] = m;
    }
    return map;
  }, [matches, me.uid]);

  const filteredMembers = useMemo(() => {
    const term = queryText.trim().replace(/^@+/, '').toLowerCase();
    return members
      .filter((m) => m.uid !== me.uid)
      .filter((m) => {
        if (statusFilter === 'online' && !m.isOnline) return false;
        if (statusFilter === 'offline' && m.isOnline) return false;
        if (!term) return true;
        return (
          m.usernameLower.includes(term) ||
          m.displayName.toLowerCase().includes(term) ||
          (m.city || '').toLowerCase().includes(term) ||
          (m.interests || []).some((i) => i.toLowerCase().includes(term))
        );
      })
      .map((m) => ({
        member: m,
        distanceMeters:
          myCoords &&
          m.shareLocation &&
          typeof m.lat === 'number' &&
          typeof m.lng === 'number'
            ? haversineDistanceMeters(myCoords.lat, myCoords.lng, m.lat, m.lng)
            : null,
      }))
      .sort((a, b) => {
        if (a.member.isOnline !== b.member.isOnline) return a.member.isOnline ? -1 : 1;
        if (a.distanceMeters !== null && b.distanceMeters !== null) {
          return a.distanceMeters - b.distanceMeters;
        }
        return a.member.username.localeCompare(b.member.username);
      });
  }, [members, me.uid, queryText, statusFilter, myCoords]);

  const handleQuickMatch = async (member: PublicProfile) => {
    setSendingUid(member.uid);
    try {
      await onSendMatch(member, '');
    } finally {
      setSendingUid(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10 pb-24 lg:pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Member Directory
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Search all registered @usernames — both online and offline members are indexed.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl self-start">
          {(['all', 'online', 'offline'] as StatusFilter[]).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setStatusFilter(opt)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === opt
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      {/* Persistent @username Search Bar */}
      <div className="mt-6 relative">
        <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Search by @username, name, town, or interest..."
          aria-label="Search registered members"
          className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-12 pr-10 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600 shadow-xs"
        />
        {queryText && (
          <button
            type="button"
            onClick={() => setQueryText('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 font-mono-data">
        {filteredMembers.length} {filteredMembers.length === 1 ? 'member' : 'members'} found
      </p>

      {/* Member Grid */}
      {filteredMembers.length === 0 ? (
        <div className="mt-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            No matching profiles
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Try searching a different @username or clearing your filters.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredMembers.map(({ member, distanceMeters }) => {
            const match = matchByPeer[member.uid];
            return (
              <div
                key={member.uid}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4 hover:border-emerald-400/70 dark:hover:border-emerald-700 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectMember(member)}
                  className="flex items-start gap-3.5 text-left cursor-pointer"
                >
                  <Avatar
                    src={member.avatarUrl}
                    name={member.displayName}
                    size="md"
                    ring={member.isOnline ? 'emerald' : 'slate'}
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                      {member.displayName}
                      <span className="font-normal text-slate-500 dark:text-slate-400 ml-1.5">
                        {member.age}
                      </span>
                    </h3>
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 truncate">
                      @{member.username}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {member.isOnline ? 'Online' : `Seen ${formatRelativeTime(member.lastSeenAt)}`}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono-data">{formatDistance(distanceMeters)}</span>
                      {member.city ? (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{member.city}</span>
                        </>
                      ) : null}
                    </p>
                    {member.bio && (
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {member.bio}
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onStartChat(member)}
                    className="flex-1 min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Chat
                  </button>
                  {match ? (
                    <span className="flex-1 min-h-[40px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold capitalize">
                      {match.status === 'accepted' ? 'Matched' : match.status}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={sendingUid === member.uid}
                      onClick={() => handleQuickMatch(member)}
                      className="flex-1 min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <HeartHandshake className="w-3.5 h-3.5" />
                      {sendingUid === member.uid ? 'Sending...' : 'Match'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
