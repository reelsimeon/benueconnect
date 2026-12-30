import React from 'react';
import { Heart, MessageSquare, Zap } from 'lucide-react';
import type { MemberProfile, SparkItem } from '../types';
import { formatRelativeTime } from '../utils/geo';
import { Avatar } from './Avatar';

interface SparksViewProps {
  me: MemberProfile;
  members: MemberProfile[];
  sparks: SparkItem[];
  likedByUids: string[];
  likedUids: string[];
  onStartChat: (member: MemberProfile) => void;
  onToggleLike: (member: MemberProfile) => Promise<void>;
}

export const SparksView: React.FC<SparksViewProps> = ({
  me,
  members,
  sparks,
  likedByUids,
  likedUids,
  onStartChat,
  onToggleLike,
}) => {
  const admirers = members.filter((m) => likedByUids.includes(m.uid));
  const incomingSparks = sparks.filter((s) => s.toUid === me.uid);
  const sentSparks = sparks.filter((s) => s.fromUid === me.uid);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 lg:pb-12 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Sparks & Activity
        </h1>
        <p className="mt-1 text-sm text-purple-100/65">
          See who liked your profile and respond to new sparks right away.
        </p>
      </div>

      {/* People who liked you */}
      <section>
        <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
          <Heart className="w-4 h-4 text-[#E04862] fill-[#E04862]" />
          Liked You ({admirers.length})
        </h2>
        {admirers.length === 0 ? (
          <div className="rounded-3xl glass-card p-7 text-center text-sm text-purple-100/60">
            When someone likes your profile, they will show up right here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {admirers.map((person) => {
              const mutual = likedUids.includes(person.uid);
              return (
                <div
                  key={person.uid}
                  className="rounded-2xl glass-card p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={person.avatarUrl}
                      name={person.displayName}
                      size="md"
                      online={person.isOnline}
                      showOnlineDot
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {person.displayName}, {person.age}
                      </p>
                      <p className="text-xs text-[#C084FC] truncate">
                        @{person.username} {mutual ? '· Mutual match' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!mutual && (
                      <button
                        type="button"
                        onClick={() => void onToggleLike(person)}
                        className="min-h-[38px] px-3 rounded-xl btn-coral text-white text-xs font-semibold cursor-pointer"
                      >
                        Like back
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onStartChat(person)}
                      className="min-h-[38px] px-3 rounded-xl btn-purple-glass text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Chat
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Incoming Sparks Feed */}
      <section>
        <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-400" />
          Sparks Received ({incomingSparks.length})
        </h2>
        {incomingSparks.length === 0 ? (
          <div className="rounded-3xl glass-card p-7 text-center text-sm text-purple-100/60">
            No sparks yet — send a Spark on Explore to stand out!
          </div>
        ) : (
          <div className="space-y-3">
            {incomingSparks.map((s) => {
              const peer = members.find((m) => m.uid === s.fromUid);
              return (
                <div
                  key={s.id}
                  className="rounded-2xl glass-card p-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={s.fromAvatarUrl} name={s.fromDisplayName} size="md" online />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {s.fromDisplayName}, {s.fromAge} sent you a Spark
                      </p>
                      <p className="text-xs text-purple-200/65 truncate">
                        @{s.fromUsername} · {formatRelativeTime(s.createdAt)}
                        {s.note ? ` · “${s.note}”` : ''}
                      </p>
                    </div>
                  </div>
                  {peer && (
                    <button
                      type="button"
                      onClick={() => onStartChat(peer)}
                      className="min-h-[38px] px-3.5 rounded-xl btn-purple-glass text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Say Hi
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {sentSparks.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-white/80 mb-3">
            Sparks You Sent ({sentSparks.length})
          </h2>
          <div className="space-y-2">
            {sentSparks.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl glass-card-subtle px-4 py-3 flex items-center justify-between gap-3 text-xs"
              >
                <span className="text-purple-100/85">
                  You sent a Spark to <strong className="text-white">{s.toDisplayName}</strong> (@{s.toUsername})
                </span>
                <span className="font-mono-data text-purple-200/50 shrink-0">
                  {formatRelativeTime(s.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
