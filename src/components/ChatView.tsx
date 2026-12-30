import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Lock, Send } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { fetchMessages, sendMessageApi } from '../lib/apiClient';
import type { ChatMessageItem, ConversationSummary, MemberProfile } from '../types';
import { formatDaysRemaining, formatRelativeTime } from '../utils/geo';
import { Avatar } from './Avatar';

interface ChatViewProps {
  me: MemberProfile;
  members: MemberProfile[];
  conversations: ConversationSummary[];
  activePeer: MemberProfile | null;
  liveMessages: ChatMessageItem[];
  onSelectPeer: (peer: MemberProfile | null) => void;
  onMessageSent: (msg: ChatMessageItem) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  me,
  members,
  conversations,
  activePeer,
  liveMessages,
  onSelectPeer,
  onMessageSent,
}) => {
  const [threadMessages, setThreadMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activePeer) {
      setThreadMessages([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchMessages(activePeer.uid)
      .then((res) => {
        if (!cancelled) {
          setThreadMessages(res.messages);
          setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePeer?.uid]);

  useEffect(() => {
    if (!activePeer || liveMessages.length === 0) return;
    const latest = liveMessages[liveMessages.length - 1];
    const belongsHere =
      (latest.senderUid === me.uid && latest.recipientUid === activePeer.uid) ||
      (latest.senderUid === activePeer.uid && latest.recipientUid === me.uid);
    if (!belongsHere) return;
    setThreadMessages((prev) =>
      prev.some((m) => m.id === latest.id) ? prev : [...prev, latest]
    );
    setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, [liveMessages, activePeer?.uid, me.uid]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeer || !draft.trim() || sending) return;
    setSending(true);
    const text = draft.trim();
    setDraft('');
    try {
      const res = await sendMessageApi(activePeer.uid, text);
      setThreadMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      onMessageSent(res.message);
      setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch {
      setDraft(text);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] lg:h-screen w-full overflow-hidden">
      {/* Conversations List */}
      <aside
        className={`${
          activePeer ? 'hidden md:flex' : 'flex'
        } flex-col w-full md:w-80 lg:w-96 bg-[#171126]/90 border-r border-white/10 shrink-0`}
      >
        <div className="px-5 py-4 border-b border-white/10">
          <h1 className="font-display text-xl font-bold text-white">Match & Chats</h1>
          <p className="mt-0.5 text-xs text-purple-200/60 flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-[#C084FC]" />
            Private chats clear automatically after {APP_CONFIG.messageRetentionDays} days.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {conversations.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-white">No conversations yet</p>
              <p className="mt-1 text-xs text-purple-200/60">
                Say hello to anyone on Explore or the Live Map to begin chatting.
              </p>
            </div>
          ) : (
            conversations.map((conv) => {
              const peer = members.find((m) => m.uid === conv.peerUid);
              if (!peer) return null;
              const selected = activePeer?.uid === peer.uid;
              return (
                <button
                  key={conv.peerUid}
                  type="button"
                  onClick={() => onSelectPeer(peer)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer min-h-[68px] ${
                    selected ? 'bg-[#9D4EDD]/20' : 'hover:bg-white/5'
                  }`}
                >
                  <Avatar
                    src={peer.avatarUrl}
                    name={peer.displayName}
                    size="md"
                    online={peer.isOnline}
                    showOnlineDot
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-white truncate">
                        {peer.displayName}
                      </p>
                      <span className="text-[11px] font-mono-data text-purple-200/45 shrink-0">
                        {formatRelativeTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/65 truncate mt-0.5">{conv.lastText}</p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Chat Pane */}
      <main className={`${activePeer ? 'flex' : 'hidden md:flex'} flex-1 flex-col h-full min-w-0`}>
        {!activePeer ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-2xl logo-glow text-white flex items-center justify-center mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-white">Your private inbox</h2>
            <p className="mt-1 text-sm text-purple-200/60 max-w-xs">
              Select a conversation to pick up right where you left off.
            </p>
          </div>
        ) : (
          <>
            <div className="px-4 sm:px-6 py-3 bg-[#181227]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectPeer(null)}
                  aria-label="Back to chats"
                  className="md:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl text-purple-100 hover:bg-white/10 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar
                  src={activePeer.avatarUrl}
                  name={activePeer.displayName}
                  size="sm"
                  online={activePeer.isOnline}
                  showOnlineDot
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {activePeer.displayName}, {activePeer.age}
                  </p>
                  <p className="text-xs text-purple-200/60 truncate">
                    @{activePeer.username} · {activePeer.isOnline ? 'Online now' : 'Offline'}
                  </p>
                </div>
              </div>
              <Lock className="w-4 h-4 text-[#C084FC] shrink-0" aria-label="Private chat" />
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3">
              <div className="mx-auto max-w-sm rounded-2xl glass-card-subtle px-4 py-2 text-center text-xs text-purple-100/70">
                Messages clear automatically after {APP_CONFIG.messageRetentionDays} days.
              </div>

              {loading ? (
                <p className="text-center text-xs text-purple-200/50 pt-8">Loading messages...</p>
              ) : threadMessages.length === 0 ? (
                <p className="text-center text-sm text-purple-200/60 pt-10">
                  Break the ice and say hello to @{activePeer.username}.
                </p>
              ) : (
                threadMessages.map((msg) => {
                  const mine = msg.senderUid === me.uid;
                  return (
                    <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] sm:max-w-[68%] rounded-2xl px-4 py-2.5 ${
                          mine
                            ? 'btn-coral text-white rounded-br-md'
                            : 'glass-card text-purple-50 rounded-bl-md'
                        }`}
                      >
                        <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {msg.text}
                        </p>
                        <p
                          className={`mt-1 text-[10px] font-mono-data ${
                            mine ? 'text-white/75 text-right' : 'text-purple-200/50'
                          }`}
                        >
                          {formatRelativeTime(msg.createdAt)} · {formatDaysRemaining(msg.expiresAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={scrollRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="p-3 sm:px-6 sm:py-4 bg-[#181227]/95 border-t border-white/10 shrink-0"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={2000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message @${activePeer.username}...`}
                  className="flex-1 min-h-[44px] rounded-xl bg-white/6 border border-white/10 px-4 text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:ring-2 focus:ring-[#9D4EDD]/70"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  aria-label="Send message"
                  className="min-h-[44px] min-w-[44px] px-4 rounded-xl btn-coral disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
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
