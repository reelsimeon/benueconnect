import React, { useState } from 'react';
import { Check, HeartHandshake, MapPin, MessageSquare, X } from 'lucide-react';
import type { GeoCoords, MatchRequest, PublicProfile } from '../types';
import { formatDistance, formatRelativeTime, haversineDistanceMeters } from '../utils/geo';
import { Avatar } from './Avatar';

interface MemberProfileModalProps {
  member: PublicProfile;
  me: PublicProfile;
  myCoords: GeoCoords | null;
  existingMatch?: MatchRequest | null;
  onClose: () => void;
  onStartChat: (member: PublicProfile) => void;
  onSendMatch: (member: PublicProfile, note: string) => Promise<void>;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  member,
  me,
  myCoords,
  existingMatch,
  onClose,
  onStartChat,
  onSendMatch,
}) => {
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sentDone, setSentDone] = useState(false);

  const isSelf = member.uid === me.uid;
  const distMeters =
    myCoords &&
    member.shareLocation &&
    typeof member.lat === 'number' &&
    typeof member.lng === 'number'
      ? haversineDistanceMeters(myCoords.lat, myCoords.lng, member.lat, member.lng)
      : null;

  const handleMatch = async () => {
    setSending(true);
    try {
      await onSendMatch(member, note);
      setSentDone(true);
    } finally {
      setSending(false);
    }
  };

  const matchStatus = sentDone ? 'pending' : existingMatch?.status || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar
              src={member.avatarUrl}
              name={member.displayName}
              size="lg"
              ring={member.isOnline ? 'emerald' : 'slate'}
            />
            <div className="min-w-0">
              <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white truncate">
                {member.displayName}
                <span className="font-sans font-normal text-slate-500 dark:text-slate-400 ml-1.5">
                  {member.age}
                </span>
              </h3>
              <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 truncate">
                @{member.username}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                <span>{member.isOnline ? 'Online' : `Seen ${formatRelativeTime(member.lastSeenAt)}`}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-data">
                  {isSelf ? 'Your profile' : formatDistance(distMeters)}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {member.city && (
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{member.city}</span>
            </div>
          )}

          {member.bio ? (
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {member.bio}
            </p>
          ) : (
            <p className="text-sm text-slate-400 italic">No bio added yet.</p>
          )}

          {member.interests && member.interests.length > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {member.interests.join(' · ')}
            </div>
          )}

          {!isSelf && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              {!matchStatus && (
                <input
                  type="text"
                  maxLength={160}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional intro note for match request..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onStartChat(member)}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4" />
                  Quick Chat
                </button>

                {matchStatus === 'accepted' ? (
                  <div className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-sm font-semibold">
                    <Check className="w-4 h-4" />
                    Matched
                  </div>
                ) : matchStatus === 'pending' ? (
                  <div className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-sm font-semibold">
                    Request Sent
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={handleMatch}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <HeartHandshake className="w-4 h-4" />
                    {sending ? 'Sending...' : 'Match Request'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
