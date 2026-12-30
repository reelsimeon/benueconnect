import type { Timestamp } from 'firebase/firestore';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export type NavTab = 'map' | 'search' | 'matches' | 'chat' | 'profile' | 'admin';

export interface PublicProfile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  age: number;
  bio?: string;
  avatarUrl?: string;
  city?: string;
  interests?: string[];
  isOnline: boolean;
  shareLocation: boolean;
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  publicKeyJwk?: string;
  locationUpdatedAt?: Timestamp | null;
  lastSeenAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserPrivate {
  uid: string;
  email: string;
  fcmToken?: string;
  notificationsEnabled: boolean;
  notificationSound: boolean;
  privateKeyJwk?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AdminMemberDoc {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  age: number;
  city?: string;
  isOnline: boolean;
  shareLocation: boolean;
  lat?: number;
  lng?: number;
  notificationsEnabled: boolean;
  lastSeenAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AdminEventType =
  | 'signup'
  | 'login'
  | 'profile_update'
  | 'location_shared'
  | 'match_request'
  | 'match_accepted'
  | 'message_sent'
  | 'notification_enabled';

export interface AdminLogDoc {
  id: string;
  actorUid: string;
  actorUsername: string;
  eventType: AdminEventType;
  summary: string;
  createdAt?: Timestamp | null;
}

export type MatchStatus = 'pending' | 'accepted' | 'declined';

export interface MatchRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromUsername: string;
  toUsername: string;
  fromDisplayName: string;
  toDisplayName: string;
  fromAvatarUrl?: string;
  toAvatarUrl?: string;
  fromAge: number;
  toAge: number;
  note?: string;
  status: MatchStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Conversation {
  id: string;
  participantA: string;
  participantB: string;
  participantAUsername: string;
  participantBUsername: string;
  lastMessageHint: string;
  lastMessageSenderUid?: string;
  lastMessageAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ChatMessageDoc {
  id: string;
  senderUid: string;
  recipientUid: string;
  ciphertext: string;
  iv: string;
  algorithm: 'ECDH-P256-AES-256-GCM';
  senderPublicKeyJwk?: string;
  createdAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
}

export interface DecryptedMessage extends ChatMessageDoc {
  plaintext: string;
  decryptionError?: boolean;
}

export type PushNotificationType = 'message' | 'match_request' | 'match_accepted';

export interface PushNotificationDoc {
  id: string;
  recipientUid: string;
  senderUid: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl?: string;
  type: PushNotificationType;
  title: string;
  body: string;
  targetTab: 'chat' | 'matches' | 'map';
  targetId?: string;
  read: boolean;
  createdAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
}

export type GeoPermissionStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

export interface GeoCoords {
  lat: number;
  lng: number;
  accuracyMeters: number;
  timestamp: number;
}
