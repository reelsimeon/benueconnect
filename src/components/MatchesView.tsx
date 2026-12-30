import React, { useState } from 'react';
import { Check, MessageSquare, X } from 'lucide-react';
import type { MatchRequest, PublicProfile } from '../types';
import { formatRelativeTime } from '../utils/geo';
import { Avatar } from './Avatar';

interface MatchesViewProps {
  me: PublicProfile;
  members: PublicProfile[];
  matches: MatchRequest[];
  onRespond: (request: MatchRequest, accept: boolean) => Promise<void>;
  onStartChat: (member: PublicProfile) => void;
}

export const MatchesView: React.FC<MatchesViewProps> = ({
  me,
  members,
  matches,
  onRespond,
  onStartChat,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  const incoming = matches.filter((m) => m.toUid === me.uid && m.status === 'pending');
  const sent = matches.filter((m) => m.fromUid === me.uid && m.status === 'pending');
  const accepted = matches.filter((m) => m.status === 'accepted');

  const handleAction = async (req: MatchRequest, accept: boolean) => {
    setBusyId(req.id);
    try {
      await onRespond(req, accept);
    } finally {
      setBusyId(null);
    }
  };

  const openChatWithUid = (uid: string, fallback: { username: string; displayName: string; avatarUrl?: string; age: number }) => {
    const found = members.find((m) => m.uid === uid);
    if (found) {
      onStartChat(found);
    } else {
      onStartChat({
        uid,
        username: fallback.username,
        usernameLower: fallback.username.toLowerCase(),
        displayName: fallback.displayName,
        avatarUrl: fallback.avatarUrl,
        age: fallback.age,
        isOnline: false,
        shareLocation: false,
      });
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10 pb-24 lg:pb-10 space-y-8">
      <div className="pb-6 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
          Matches & Requests
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Respond to incoming requests in real time — instant push alerts notify members immediately.
        </p>
      </div>

      {/* Incoming Pending Requests */}
      <section>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
          Incoming Requests ({incoming.length})
        </h2>
        {incoming.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-center">
            No pending match requests right now.
          </p>
        ) : (
          <div className="space-y-3">
            {incoming.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Avatar src={req.fromAvatarUrl} name={req.fromDisplayName} size="md" ring="emerald" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {req.fromDisplayName}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {req.fromAge}
                      </span>
                    </p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      @{req.fromUsername} · {formatRelativeTime(req.createdAt)}
                    </p>
                    {req.note && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        “{req.note}”
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleAction(req, false)}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <X className="w-3.5 h-3.5" />
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleAction(req, true)}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Accepted Matches */}
      <section>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
          Connected Matches ({accepted.length})
        </h2>
        {accepted.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-center">
            Accepted connections will appear here for quick encrypted chat.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {accepted.map((req) => {
              const peerIsFrom = req.fromUid !== me.uid;
              const peerUid = peerIsFrom ? req.fromUid : req.toUid;
              const peerName = peerIsFrom ? req.fromDisplayName : req.toDisplayName;
              const peerHandle = peerIsFrom ? req.fromUsername : req.toUsername;
              const peerAvatar = peerIsFrom ? req.fromAvatarUrl : req.toAvatarUrl;
              const peerAge = peerIsFrom ? req.fromAge : req.toAge;
              return (
                <div
                  key={req.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={peerAvatar} name={peerName} size="md" ring="emerald" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {peerName}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {peerAge}
                        </span>
                      </p>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 truncate">
                        @{peerHandle}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openChatWithUid(peerUid, {
                        username: peerHandle,
                        displayName: peerName,
                        avatarUrl: peerAvatar,
                        age: peerAge,
                      })
                    }
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Chat
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Outgoing Pending Requests */}
      {sent.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Sent Pending ({sent.length})
          </h2>
          <div className="space-y-2">
            {sent.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={req.toAvatarUrl} name={req.toDisplayName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {req.toDisplayName} {req.toAge}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      @{req.toUsername} · Sent {formatRelativeTime(req.createdAt)}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                  Pending
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
