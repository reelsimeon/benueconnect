import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Lock, Send, Trash2 } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { APP_CONFIG } from '../config/appConfig';
import { decryptMessageText } from '../lib/crypto';
import { purgeExpiredMessages, sendEncryptedMessage } from '../lib/dataService';
import { db, handleFirestoreError } from '../lib/firebase';
import {
  OperationType,
  type ChatMessageDoc,
  type Conversation,
  type DecryptedMessage,
  type PublicProfile,
} from '../types';
import { formatDaysRemaining, formatRelativeTime, toMillis } from '../utils/geo';
import { Avatar } from './Avatar';

interface ChatViewProps {
  me: PublicProfile;
  myPrivateKeyJwk?: string;
  members: PublicProfile[];
  conversations: Conversation[];
  activePeer: PublicProfile | null;
  onSelectPeer: (peer: PublicProfile | null) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  me,
  myPrivateKeyJwk,
  members,
  conversations,
  activePeer,
  onSelectPeer,
}) => {
  const [messages, setMessages] = useState<DecryptedMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purgedCount, setPurgedCount] = useState(0);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const activeConvId = useMemo(() => {
    if (!activePeer) return null;
    return [me.uid, activePeer.uid].sort().join('__');
  }, [me.uid, activePeer]);

  useEffect(() => {
    if (!activeConvId || !activePeer) {
      setMessages([]);
      return;
    }

    const path = `conversations/${activeConvId}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(150));

    let active = true;
    const unsub = onSnapshot(
      q,
      async (snapshot) => {
        const docs = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessageDoc, 'id'>),
        }));

        const now = Date.now();
        const expired = docs.filter((m) => {
          const exp = toMillis(m.expiresAt);
          return exp !== null && exp <= now;
        });

        if (expired.length > 0) {
          const removed = await purgeExpiredMessages(activeConvId, expired);
          if (active && removed > 0) setPurgedCount(removed);
        }

        const fresh = docs.filter((m) => {
          const exp = toMillis(m.expiresAt);
          return exp === null || exp > now;
        });

        const decrypted = await Promise.all(
          fresh.map(async (m) => {
            const res = await decryptMessageText({
              ciphertext: m.ciphertext,
              iv: m.iv,
              convId: activeConvId,
              myPrivateKeyJwk,
              peerPublicKeyJwk: activePeer.publicKeyJwk,
              senderPublicKeyJwk: m.senderPublicKeyJwk,
              isSender: m.senderUid === me.uid,
            });
            return {
              ...m,
              plaintext: res.text,
              decryptionError: res.failed,
            };
          })
        );

        if (active) {
          setMessages(decrypted);
          setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        }
      },
      (err) => {
        // Conversation doc may not exist yet before first message is sent
        if (err.message.includes('Missing or insufficient permissions')) {
          setMessages([]);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [activeConvId, activePeer?.uid, activePeer?.publicKeyJwk, myPrivateKeyJwk, me.uid]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeer || !draft.trim() || sending) return;
    setSending(true);
    setError(null);
    const text = draft;
    setDraft('');
    try {
      await sendEncryptedMessage({
        sender: me,
        recipient: activePeer,
        plaintext: text,
        myPrivateKeyJwk,
      });
    } catch (err) {
      setDraft(text);
      setError(err instanceof Error ? err.message : 'Unable to send encrypted message.');
    } finally {
      setSending(false);
    }
  };

  const resolvePeerFromConv = (conv: Conversation): PublicProfile => {
    const peerUid = conv.participantA === me.uid ? conv.participantB : conv.participantA;
    const peerUsername =
      conv.participantA === me.uid ? conv.participantBUsername : conv.participantAUsername;
    return (
      members.find((m) => m.uid === peerUid) || {
        uid: peerUid,
        username: peerUsername,
        usernameLower: peerUsername.toLowerCase(),
        displayName: peerUsername,
        age: APP_CONFIG.minAge,
        isOnline: false,
        shareLocation: false,
      }
    );
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] lg:h-screen w-full overflow-hidden bg-[#F6F8F7] dark:bg-[#0B1210]">
      {/* Thread List Column */}
      <aside
        className={`${
          activePeer ? 'hidden md:flex' : 'flex'
        } flex-col w-full md:w-80 lg:w-96 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0`}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Messages
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
            Encrypted · Auto-delete after {APP_CONFIG.messageRetentionDays} days
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {conversations.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No conversations yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tap a member pin on the Live Map or search any @username to start an encrypted chat.
              </p>
            </div>
          ) : (
            conversations.map((conv) => {
              const peer = resolvePeerFromConv(conv);
              const isSelected = activePeer?.uid === peer.uid;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelectPeer(peer)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer min-h-[68px] ${
                    isSelected
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Avatar
                    src={peer.avatarUrl}
                    name={peer.displayName}
                    size="md"
                    ring={peer.isOnline ? 'emerald' : 'slate'}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {peer.displayName}
                      </p>
                      <span className="text-[11px] font-mono-data text-slate-400 shrink-0">
                        {formatRelativeTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      @{peer.username} · {formatDaysRemaining(conv.expiresAt)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Encrypted Chat Pane */}
      <main
        className={`${
          activePeer ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col h-full min-w-0`}
      >
        {!activePeer ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Select a conversation
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-xs">
              Every message is encrypted with AES-256-GCM before storage and retained for {APP_CONFIG.messageRetentionDays} days.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="px-4 sm:px-6 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectPeer(null)}
                  aria-label="Back to conversations"
                  className="md:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar
                  src={activePeer.avatarUrl}
                  name={activePeer.displayName}
                  size="sm"
                  ring={activePeer.isOnline ? 'emerald' : 'slate'}
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {activePeer.displayName}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      {activePeer.age}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    @{activePeer.username} · {activePeer.isOnline ? 'Online' : 'Offline'} · 30-day retention
                  </p>
                </div>
              </div>
              <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-label="End-to-end encrypted" />
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3">
              <div className="mx-auto max-w-md rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-900/60 px-3.5 py-2 text-center text-xs text-emerald-900 dark:text-emerald-200">
                Messages are encrypted end-to-end and automatically deleted after{' '}
                {APP_CONFIG.messageRetentionDays} days.
                {purgedCount > 0 && (
                  <span className="ml-1 inline-flex items-center gap-1 font-medium">
                    <Trash2 className="w-3 h-3" /> {purgedCount} expired cleared.
                  </span>
                )}
              </div>

              {messages.length === 0 ? (
                <p className="text-center text-sm text-slate-500 dark:text-slate-400 pt-10">
                  Start an encrypted conversation with @{activePeer.username}.
                </p>
              ) : (
                messages.map((msg) => {
                  const mine = msg.senderUid === me.uid;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] sm:max-w-[68%] rounded-2xl px-4 py-2.5 shadow-xs ${
                          mine
                            ? 'bg-emerald-700 text-white rounded-br-md'
                            : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-bl-md'
                        }`}
                      >
                        <p className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${msg.decryptionError ? 'italic opacity-80' : ''}`}>
                          {msg.plaintext}
                        </p>
                        <p
                          className={`mt-1 text-[10px] font-mono-data ${
                            mine ? 'text-emerald-100 text-right' : 'text-slate-400'
                          }`}
                        >
                          {formatRelativeTime(msg.createdAt)} · {formatDaysRemaining(msg.expiresAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className="p-3 sm:px-6 sm:py-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0"
            >
              {error && (
                <p className="mb-2 text-xs text-rose-600 dark:text-rose-400" role="alert">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={2000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message @${activePeer.username}...`}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  aria-label="Send encrypted message"
                  className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline text-sm">Send</span>
                </button>
              </div>
            </form>
          </>
        )}
      </main>
    </div>
  );
};
