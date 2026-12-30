export type NavTab = 'explore' | 'discover' | 'chats' | 'sparks' | 'profile' | 'admin';

export type MessageStatus = 'sent' | 'delivered' | 'read';

export interface MemberProfile {
  uid: string;
  authMethod?: 'telegram' | 'phone';
  phoneMasked?: string;
  username: string;
  usernameLower: string;
  displayName: string;
  age: number;
  bio: string;
  vibe?: string;
  avatarUrl: string;
  city: string;
  interests: string[];
  verified: boolean;
  verifiedVia: string;
  isOnline: boolean;
  shareLocation: boolean;
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  notificationsEnabled?: boolean;
  notificationSound?: boolean;
  lastSeenAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface SparkItem {
  id: string;
  fromUid: string;
  toUid: string;
  fromUsername: string;
  fromDisplayName: string;
  fromAvatarUrl: string;
  fromAge: number;
  toUsername: string;
  toDisplayName: string;
  note: string;
  createdAt: number;
}

export interface ConversationSummary {
  peerUid: string;
  lastMessageAt: number;
  lastText: string;
  lastImageUrl?: string;
  lastSenderUid: string;
  lastStatus: MessageStatus;
  unreadCount: number;
  expiresAt: number;
}

export interface ChatMessageItem {
  id: string;
  senderUid: string;
  recipientUid: string;
  text: string;
  imageUrl?: string;
  status: MessageStatus;
  deliveredAt?: number;
  readAt?: number;
  createdAt: number;
  expiresAt: number;
}

export interface PresenceEvent {
  uid: string;
  isOnline: boolean;
  lastSeenAt: number;
}

export interface TypingEvent {
  fromUid: string;
  toUid: string;
  typing: boolean;
}

export interface MessageReceiptEvent {
  peerUid: string;
  messageIds: string[];
  status: 'delivered' | 'read';
  at: number;
}

export interface AlertItem {
  id: string;
  recipientUid: string;
  senderUid: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string;
  type: 'message' | 'like' | 'spark' | 'match';
  title: string;
  body: string;
  targetTab: 'explore' | 'discover' | 'chats' | 'sparks';
  targetId?: string;
  read: boolean;
  createdAt: number;
  expiresAt: number;
}

export interface AdminLogItem {
  id: string;
  actorUid: string;
  actorUsername: string;
  eventType: string;
  summary: string;
  createdAt: number;
}

export interface AdminOverviewResponse {
  members: MemberProfile[];
  logs: AdminLogItem[];
  stats: {
    totalMembers: number;
    onlineNow: number;
    sharingLocation: number;
    totalSparks: number;
    activeMessages: number;
  };
}

export type GeoPermissionStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

export interface GeoCoords {
  lat: number;
  lng: number;
  accuracyMeters: number;
  timestamp: number;
}
