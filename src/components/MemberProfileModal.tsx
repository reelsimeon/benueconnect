import React, { useState } from 'react';
import { BadgeCheck, Heart, MapPin, MessageSquare, X, Zap } from 'lucide-react';
import type { GeoCoords, MemberProfile } from '../types';
import { formatDistance, formatRelativeTime, haversineDistanceMeters } from '../utils/geo';
import { Avatar } from './Avatar';

interface MemberProfileModalProps {
  member: MemberProfile;
  me: MemberProfile;
  myCoords: GeoCoords | null;
  liked: boolean;
  onClose: () => void;
  onToggleLike: (member: MemberProfile) => Promise<void>;
  onStartChat: (member: MemberProfile) => void;
  onSendSpark: (member: MemberProfile, note: string) => Promise<void>;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  member,
  me,
  myCoords,
  liked,
  onClose,
  onToggleLike,
  onStartChat,
  onSendSpark,
}) => {
  const [note, setNote] = useState('');
  const [sparkSent, setSparkSent] = useState(false);

  const isSelf = member.uid === me.uid;
  const latA = myCoords?.lat ?? (me.shareLocation ? me.lat : undefined);
  const lngA = myCoords?.lng ?? (me.shareLocation ? me.lng : undefined);
  const distMeters =
    typeof latA === 'number' &&
    typeof lngA === 'number' &&
    member.shareLocation &&
    typeof member.lat === 'number' &&
    typeof member.lng === 'number' &&
    !isSelf
      ? haversineDistanceMeters(latA, lngA, member.lat, member.lng)
      : null;

  const handleSpark = async () => {
    await onSendSpark(member, note);
    setSparkSent(true);
    setNote('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl glass-card border-[#9D4EDD]/30 shadow-2xl overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-white/20 rounded-full mx-auto mt-3" />

        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-white/10">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar
              src={member.avatarUrl}
              name={member.displayName}
              size="lg"
              shape="rounded"
              online={member.isOnline}
              showOnlineDot
            />
            <div className="min-w-0">
              <h3 className="font-display text-xl font-bold text-white truncate flex items-center gap-1.5">
                {member.displayName}, {member.age}
                {member.verified && (
                  <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0 fill-sky-400/20" />
                )}
              </h3>
              <p className="text-sm font-medium text-[#C084FC] truncate">@{member.username}</p>
              <p className="text-xs text-purple-200/65 mt-0.5">
                {member.isOnline ? 'Online now' : `Seen ${formatRelativeTime(member.lastSeenAt)}`}
                {distMeters !== null ? ` · ${formatDistance(distMeters)}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-purple-200/70 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {member.city && (
            <p className="flex items-center gap-2 text-sm text-purple-100/80">
              <MapPin className="w-4 h-4 text-[#E86A58] shrink-0" />
              {member.city}
            </p>
          )}

          {member.bio ? (
            <p className="text-sm text-purple-50/85 leading-relaxed">{member.bio}</p>
          ) : (
            <p className="text-sm text-purple-200/45 italic">No bio yet.</p>
          )}

          {member.interests.length > 0 && (
            <p className="text-xs text-purple-200/70">{member.interests.join(' · ')}</p>
          )}

          {!isSelf && (
            <div className="pt-3 border-t border-white/10 space-y-3">
              <input
                type="text"
                maxLength={160}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a note with your Spark (optional)..."
                className="w-full rounded-xl bg-white/6 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
              />

              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => void onToggleLike(member)}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    liked
                      ? 'btn-coral text-white'
                      : 'bg-white/8 hover:bg-white/14 border border-white/10 text-purple-100'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${liked ? 'fill-white' : ''}`} />
                  {liked ? 'Liked' : 'Like'}
                </button>
                <button
                  type="button"
                  onClick={() => onStartChat(member)}
                  className="min-h-[44px] rounded-xl btn-purple-glass text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => void handleSpark()}
                  className="min-h-[44px] rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-4 h-4 text-amber-400" />
                  {sparkSent ? 'Sent!' : 'Spark'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
