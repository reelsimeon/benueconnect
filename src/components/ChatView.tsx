import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Image as ImageIcon,
  Lock,
  Send,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  fetchMessages,
  markConversationReadApi,
  sendMessageApi,
  sendTypingApi,
  uploadPhotoApi,
} from '../lib/apiClient';
import type { ChatMessageItem, ConversationSummary, MemberProfile } from '../types';
import { formatDaysRemaining, formatRelativeTime } from '../utils/geo';
import { compressImageFile } from '../utils/imageUpload';
import { Avatar } from './Avatar';

interface ChatViewProps {
  me: MemberProfile;
  members: MemberProfile[];
  conversations: ConversationSummary[];
  activePeer: MemberProfile | null;
  liveMessages: ChatMessageItem[];
  typingByUid: Record<string, boolean>;
  onSelectPeer: (peer: MemberProfile | null) => void;
  onMessageSent: (msg: ChatMessageItem) => void;
  onConversationRead: (peerUid: string) => void;
}

const StatusTick: React.FC<{ status: ChatMessageItem['status'] }> = ({ status }) => {
  if (status === 'read') {
    return (
      <span className="inline-flex items-center gap-0.5 text-cyan-200" title="Seen">
        <CheckCheck className="w-3.5 h-3.5" />
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-0.5 text-white/80" title="Delivered">
        <CheckCheck className="w-3.5 h-3.5" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-white/65" title="Sent">
      <Check className="w-3.5 h-3.5" />
    </span>
  );
};

export const ChatView: React.FC<ChatViewProps> = ({
  me,
  members,
  conversations,
  activePeer,
  liveMessages,
  typingByUid,
  onSelectPeer,
  onMessageSent,
  onConversationRead,
}) => {
  const [threadMessages, setThreadMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [pendingPhotoDataUrl, setPendingPhotoDataUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  // Keep peer status fresh from live members list
  const livePeer = activePeer
    ? members.find((m) => m.uid === activePeer.uid) || activePeer
    : null;
  const peerIsTyping = livePeer ? Boolean(typingByUid[livePeer.uid]) : false;

  // Load thread and mark incoming messages as read
  useEffect(() => {
    if (!activePeer) {
      setThreadMessages([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setUploadError(null);
    fetchMessages(activePeer.uid)
      .then((res) => {
        if (!cancelled) {
          setThreadMessages(res.messages);
          setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
          const hasUnread = res.messages.some(
            (m) => m.recipientUid === me.uid && m.status !== 'read'
          );
          if (hasUnread) {
            void markConversationReadApi(activePeer.uid).then(() => {
              onConversationRead(activePeer.uid);
            });
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePeer?.uid, me.uid]);

  // Merge live incoming messages AND live delivered/read status updates
  useEffect(() => {
    if (!activePeer || liveMessages.length === 0) return;
    setThreadMessages((prev) => {
      let updated = [...prev];
      let changed = false;
      let appended = false;
      for (const incoming of liveMessages) {
        const belongsHere =
          (incoming.senderUid === me.uid && incoming.recipientUid === activePeer.uid) ||
          (incoming.senderUid === activePeer.uid && incoming.recipientUid === me.uid);
        if (!belongsHere) continue;
        const idx = updated.findIndex((m) => m.id === incoming.id);
        if (idx >= 0) {
          if (
            updated[idx].status !== incoming.status ||
            updated[idx].readAt !== incoming.readAt ||
            updated[idx].deliveredAt !== incoming.deliveredAt
          ) {
            updated[idx] = { ...updated[idx], ...incoming };
            changed = true;
          }
        } else {
          updated.push(incoming);
          changed = true;
          appended = true;
          if (incoming.senderUid === activePeer.uid) {
            void markConversationReadApi(activePeer.uid).then(() => {
              onConversationRead(activePeer.uid);
            });
          }
        }
      }
      if (changed) {
        if (appended) {
          setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
        }
        return updated;
      }
      return prev;
    });
  }, [liveMessages, activePeer?.uid, me.uid]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
    };
  }, [activePeer?.uid]);

  const stopTypingSoon = (peerUid: string) => {
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      void sendTypingApi(peerUid, false).catch(() => {});
    }, 2400);
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activePeer) return;
    const now = Date.now();
    if (val.trim().length > 0) {
      if (now - lastTypingEmitRef.current > 1500) {
        lastTypingEmitRef.current = now;
        void sendTypingApi(activePeer.uid, true).catch(() => {});
      }
      stopTypingSoon(activePeer.uid);
    } else {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      void sendTypingApi(activePeer.uid, false).catch(() => {});
    }
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressImageFile(file, { maxDim: 1280, quality: 0.82 });
      setPendingPhotoDataUrl(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not attach photo.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeer || (!draft.trim() && !pendingPhotoDataUrl) || sending) return;
    setSending(true);
    setUploadError(null);

    const text = draft.trim();
    const photoDraft = pendingPhotoDataUrl;
    setDraft('');
    setPendingPhotoDataUrl(null);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    void sendTypingApi(activePeer.uid, false).catch(() => {});

    try {
      let uploadedUrl: string | undefined;
      if (photoDraft) {
        const up = await uploadPhotoApi(photoDraft);
        uploadedUrl = up.url;
      }
      const res = await sendMessageApi(activePeer.uid, {
        text: text || undefined,
        imageUrl: uploadedUrl,
      });
      setThreadMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      onMessageSent(res.message);
      setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } catch (err) {
      setDraft(text);
      setPendingPhotoDataUrl(photoDraft);
      setUploadError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] lg:h-screen w-full overflow-hidden animate-tab-in">
      {/* Conversations List */}
      <aside
        className={`${
          livePeer ? 'hidden md:flex' : 'flex'
        } flex-col w-full md:w-80 lg:w-96 glass-nav border-r shrink-0`}
      >
        <div className="px-5 py-4 border-b border-white/10">
          <h1 className="font-display text-2xl font-extrabold text-white">Chats</h1>
          <p className="mt-0.5 text-xs text-purple-200/65 flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-[#C084FC]" />
            Messages & photos clear after {APP_CONFIG.messageRetentionDays} days.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {conversations.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-bold text-white">No chats yet</p>
              <p className="mt-1 text-xs text-purple-200/60">
                Say hello to someone on Explore or the Live Map to start chatting in real time.
              </p>
            </div>
          ) : (
            conversations.map((conv) => {
              const peer = members.find((m) => m.uid === conv.peerUid);
              if (!peer) return null;
              const selected = livePeer?.uid === peer.uid;
              const typing = Boolean(typingByUid[peer.uid]);
              const isLastMine = conv.lastSenderUid === me.uid;
              return (
                <button
                  key={conv.peerUid}
                  type="button"
                  onClick={() => onSelectPeer(peer)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer min-h-[70px] ${
                    selected ? 'bg-[#9D4EDD]/24' : 'hover:bg-white/6'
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
                      <p className="text-sm font-bold text-white truncate">
                        {peer.displayName}
                      </p>
                      <span className="text-[11px] font-mono-data text-purple-200/45 shrink-0">
                        {formatRelativeTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-xs truncate flex items-center gap-1 ${
                          typing ? 'text-[#FF9B85] font-semibold' : 'text-purple-200/68'
                        }`}
                      >
                        {typing ? (
                          'typing...'
                        ) : (
                          <>
                            {isLastMine && <StatusTick status={conv.lastStatus} />}
                            {conv.lastImageUrl && !conv.lastText ? 'Photo' : conv.lastText || 'Photo'}
                          </>
                        )}
                      </p>
                      {conv.unreadCount > 0 && !selected && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full btn-coral text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Chat Pane */}
      <main className={`${livePeer ? 'flex' : 'hidden md:flex'} flex-1 flex-col h-full min-w-0`}>
        {!livePeer ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl glass-card text-[#FF9B85] flex items-center justify-center mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="font-display text-xl font-extrabold text-white">Real-time inbox</h2>
            <p className="mt-1 text-sm text-purple-200/65 max-w-xs">
              Pick a chat to share messages and photos with instant online, typing, and seen status.
            </p>
          </div>
        ) : (
          <>
            <div className="px-4 sm:px-6 py-3 glass-nav border-b flex items-center justify-between gap-3 shrink-0">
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
                  src={livePeer.avatarUrl}
                  name={livePeer.displayName}
                  size="sm"
                  online={livePeer.isOnline}
                  showOnlineDot
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {livePeer.displayName}, {livePeer.age}
                  </p>
                  <p
                    className={`text-xs truncate ${
                      peerIsTyping
                        ? 'text-[#FF9B85] font-semibold'
                        : livePeer.isOnline
                          ? 'text-emerald-300 font-medium'
                          : 'text-purple-200/60'
                    }`}
                  >
                    {peerIsTyping
                      ? 'typing...'
                      : livePeer.isOnline
                        ? `Online · @${livePeer.username}`
                        : `Offline · Last seen ${formatRelativeTime(livePeer.lastSeenAt)}`}
                  </p>
                </div>
              </div>
              <Lock className="w-4 h-4 text-[#C084FC] shrink-0" aria-label="Private chat" />
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3">
              <div className="mx-auto max-w-sm rounded-2xl glass-pill px-4 py-2 text-center text-xs text-purple-100/75">
                Messages & photos clear automatically after {APP_CONFIG.messageRetentionDays} days.
              </div>

              {loading ? (
                <p className="text-center text-xs text-purple-200/55 pt-8">Loading messages...</p>
              ) : threadMessages.length === 0 ? (
                <p className="text-center text-sm text-purple-200/65 pt-10">
                  Break the ice — send a message or photo to @{livePeer.username}.
                </p>
              ) : (
                threadMessages.map((msg) => {
                  const mine = msg.senderUid === me.uid;
                  return (
                    <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] sm:max-w-[66%] rounded-2xl p-2 ${
                          mine
                            ? 'btn-coral text-white rounded-br-md'
                            : 'glass-card text-purple-50 rounded-bl-md'
                        }`}
                      >
                        {msg.imageUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(msg.imageUrl!)}
                            className="block w-full overflow-hidden rounded-xl mb-1.5 cursor-pointer"
                          >
                            <img
                              src={msg.imageUrl}
                              alt="Shared photo"
                              className="max-h-72 w-full object-cover hover:scale-[1.02] transition-transform"
                            />
                          </button>
                        )}
                        {msg.text && (
                          <p className="px-2 py-1 text-sm leading-relaxed whitespace-pre-wrap break-words">
                            {msg.text}
                          </p>
                        )}
                        <p
                          className={`px-2 pt-0.5 pb-0.5 text-[10px] font-mono-data flex items-center gap-1 ${
                            mine ? 'justify-end text-white/80' : 'text-purple-200/55'
                          }`}
                        >
                          <span>
                            {formatRelativeTime(msg.createdAt)} · {formatDaysRemaining(msg.expiresAt)}
                          </span>
                          {mine && <StatusTick status={msg.status} />}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}

              {peerIsTyping && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-md glass-card px-4 py-3 inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#C084FC] animate-typing-dot-1" />
                    <span className="w-2 h-2 rounded-full bg-[#E04862] animate-typing-dot-2" />
                    <span className="w-2 h-2 rounded-full bg-[#FF9B85] animate-typing-dot-3" />
                  </div>
                </div>
              )}

              <div ref={scrollRef} />
            </div>

            {/* Composer with Photo Attachment Preview */}
            <form
              onSubmit={handleSend}
              className="p-3 sm:px-6 sm:py-4 glass-nav border-t border-white/10 bg-[#120E1D]/95 pb-20 lg:pb-4 shrink-0 space-y-2.5"
            >
              {uploadError && (
                <p className="text-xs text-rose-200 bg-rose-500/15 border border-rose-400/35 rounded-xl px-3 py-2">
                  {uploadError}
                </p>
              )}

              {pendingPhotoDataUrl && (
                <div className="flex items-center gap-3 glass-card-subtle rounded-2xl p-2 bg-[#1E192D]">
                  <img
                    src={pendingPhotoDataUrl}
                    alt="Selected preview"
                    className="w-14 h-14 rounded-xl object-cover shrink-0"
                  />
                  <span className="text-xs text-purple-100/80 flex-1 truncate">
                    Ready to send photo
                  </span>
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => setPendingPhotoDataUrl(null)}
                    className="p-1.5 rounded-lg text-purple-200/70 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 rounded-2xl bg-[#1E192D] border border-white/15 p-1.5 shadow-xl">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePickPhoto}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Share a photo"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 text-[#FF9B85] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  title="Attach photo"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDraftChange(draft + ' ❤️')}
                  aria-label="Insert emoji"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 text-[#C084FC] flex items-center justify-center cursor-pointer shrink-0 transition-colors text-base"
                  title="Insert heart emoji"
                >
                  ❤️
                </button>
                <input
                  type="text"
                  maxLength={2000}
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  placeholder="Write a message…"
                  className="flex-1 min-h-[42px] rounded-xl bg-transparent px-3 text-sm text-white placeholder:text-purple-200/40 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={(!draft.trim() && !pendingPhotoDataUrl) || sending}
                  aria-label="Send message"
                  className="min-h-[40px] px-5 rounded-xl btn-coral disabled:opacity-40 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-lg shadow-[#E04862]/30 transition-all"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline text-xs">Send</span>
                </button>
              </div>
            </form>
          </>
        )}
      </main>

      {/* Fullscreen Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            aria-label="Close photo"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-11 h-11 rounded-full glass-pill text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size shared photo"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
