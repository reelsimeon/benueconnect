import type {
  AdminOverviewResponse,
  AlertItem,
  ChatMessageItem,
  ConversationSummary,
  MemberProfile,
  MessageReceiptEvent,
  PresenceEvent,
  SparkItem,
  TypingEvent,
} from '../types';

// Hold session token strictly in memory (persistent session lives in HttpOnly cookie)
let sessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);
  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const res = await fetch(path, {
      ...options,
      signal: controller.signal,
      credentials: 'include',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || 'Something went wrong.');
    }
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Connection timed out. Please try again.');
    }
    if (err instanceof TypeError && typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('You appear to be offline. Check your connection and retry.');
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function fetchPublicAuthConfig(): Promise<{
  botUsername: string;
  telegramBotReady: boolean;
}> {
  return apiRequest('/api/auth/public-config');
}

export async function restoreSessionApi(): Promise<{
  authenticated: boolean;
  token?: string;
  member?: MemberProfile;
  isAdmin?: boolean;
  verifiedViaTelegram?: boolean;
}> {
  const res = await apiRequest<{
    authenticated: boolean;
    token?: string;
    member?: MemberProfile;
    isAdmin?: boolean;
    verifiedViaTelegram?: boolean;
  }>('/api/auth/session');
  if (res.authenticated && res.token) {
    setSessionToken(res.token);
  }
  return res;
}

export async function authenticateTelegram(params: {
  initData: string;
}): Promise<{
  token: string;
  member: MemberProfile;
  isAdmin: boolean;
  verifiedViaTelegram: boolean;
}> {
  const res = await apiRequest<{
    token: string;
    member: MemberProfile;
    isAdmin: boolean;
    verifiedViaTelegram: boolean;
  }>('/api/auth/telegram', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setSessionToken(res.token);
  return res;
}

export async function authenticateTelegramWidget(payload: Record<string, unknown>): Promise<{
  token: string;
  member: MemberProfile;
  isAdmin: boolean;
  verifiedViaTelegram: boolean;
}> {
  const res = await apiRequest<{
    token: string;
    member: MemberProfile;
    isAdmin: boolean;
    verifiedViaTelegram: boolean;
  }>('/api/auth/telegram-widget', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setSessionToken(res.token);
  return res;
}

export async function registerWithPhone(params: {
  displayName: string;
  phone: string;
  password: string;
  confirmedAdult: boolean;
}): Promise<{
  token: string;
  member: MemberProfile;
  isAdmin: boolean;
  verifiedViaTelegram: boolean;
}> {
  const res = await apiRequest<{
    token: string;
    member: MemberProfile;
    isAdmin: boolean;
    verifiedViaTelegram: boolean;
  }>('/api/auth/phone/register', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setSessionToken(res.token);
  return res;
}

export async function loginWithPhone(params: {
  phone: string;
  password: string;
}): Promise<{
  token: string;
  member: MemberProfile;
  isAdmin: boolean;
  verifiedViaTelegram: boolean;
}> {
  const res = await apiRequest<{
    token: string;
    member: MemberProfile;
    isAdmin: boolean;
    verifiedViaTelegram: boolean;
  }>('/api/auth/phone/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setSessionToken(res.token);
  return res;
}

export async function logoutApi(): Promise<void> {
  await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
  setSessionToken(null);
}

export function uploadPhotoApi(dataUrl: string): Promise<{ url: string }> {
  return apiRequest('/api/upload', {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
}

export function fetchMembers(q = ''): Promise<{
  members: MemberProfile[];
  totalCount: number;
  onlineCount: number;
}> {
  const qs = q ? `?q=${encodeURIComponent(q)}` : '';
  return apiRequest(`/api/members${qs}`);
}

export function updateProfileApi(payload: Partial<MemberProfile>): Promise<{ member: MemberProfile }> {
  return apiRequest('/api/profile', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateLocationApi(payload: {
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  shareLocation?: boolean;
}): Promise<{ member: MemberProfile }> {
  return apiRequest('/api/location', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchInteractions(): Promise<{
  likedUids: string[];
  likedByUids: string[];
  sparks: SparkItem[];
}> {
  return apiRequest('/api/interactions');
}

export function toggleLikeApi(toUid: string): Promise<{ liked: boolean; toUid: string }> {
  return apiRequest('/api/likes/toggle', {
    method: 'POST',
    body: JSON.stringify({ toUid }),
  });
}

export function sendSparkApi(toUid: string, note = ''): Promise<{ spark: SparkItem }> {
  return apiRequest('/api/sparks', {
    method: 'POST',
    body: JSON.stringify({ toUid, note }),
  });
}

export function fetchConversations(): Promise<{ conversations: ConversationSummary[] }> {
  return apiRequest('/api/conversations');
}

export function fetchMessages(peerUid: string): Promise<{ messages: ChatMessageItem[] }> {
  return apiRequest(`/api/conversations/${encodeURIComponent(peerUid)}/messages`);
}

export function sendMessageApi(
  peerUid: string,
  payload: { text?: string; imageUrl?: string }
): Promise<{ message: ChatMessageItem }> {
  return apiRequest(`/api/conversations/${encodeURIComponent(peerUid)}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function sendTypingApi(peerUid: string, typing: boolean): Promise<{ ok: boolean }> {
  return apiRequest(`/api/conversations/${encodeURIComponent(peerUid)}/typing`, {
    method: 'POST',
    body: JSON.stringify({ typing }),
  });
}

export function markConversationReadApi(peerUid: string): Promise<{ ok: boolean; readCount: number }> {
  return apiRequest(`/api/conversations/${encodeURIComponent(peerUid)}/read`, {
    method: 'POST',
  });
}

export function fetchAlerts(): Promise<{ notifications: AlertItem[] }> {
  return apiRequest('/api/notifications');
}

export function markAlertsReadApi(id?: string): Promise<{ ok: boolean }> {
  return apiRequest('/api/notifications/read', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}

export function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return apiRequest('/api/admin/overview');
}

export function openRealtimeStream(handlers: {
  onMemberUpdated?: (m: MemberProfile) => void;
  onPresenceUpdated?: (p: PresenceEvent) => void;
  onTypingUpdated?: (t: TypingEvent) => void;
  onMessageReceipt?: (r: MessageReceiptEvent) => void;
  onSparkCreated?: (s: SparkItem) => void;
  onMessageCreated?: (m: ChatMessageItem) => void;
  onNotificationCreated?: (n: AlertItem) => void;
  onAdminMember?: (m: MemberProfile) => void;
  onAdminLog?: (l: AdminOverviewResponse['logs'][number]) => void;
}): () => void {
  if (typeof EventSource === 'undefined') {
    return () => {};
  }
  const url = sessionToken
    ? `/api/stream?token=${encodeURIComponent(sessionToken)}`
    : '/api/stream';
  const source = new EventSource(url, { withCredentials: true });

  const bind = <T,>(event: string, cb?: (payload: T) => void) => {
    if (!cb) return;
    source.addEventListener(event, (e) => {
      try {
        cb(JSON.parse((e as MessageEvent).data) as T);
      } catch {
        // Ignore malformed frame
      }
    });
  };

  bind('member:updated', handlers.onMemberUpdated);
  bind('presence:updated', handlers.onPresenceUpdated);
  bind('typing:updated', handlers.onTypingUpdated);
  bind('message:receipt', handlers.onMessageReceipt);
  bind('spark:created', handlers.onSparkCreated);
  bind('message:created', handlers.onMessageCreated);
  bind('notification:created', handlers.onNotificationCreated);
  bind('admin:member', handlers.onAdminMember);
  bind('admin:log', handlers.onAdminLog);

  return () => {
    source.close();
  };
}
