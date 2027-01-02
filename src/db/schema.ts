import {
  bigint,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const members = pgTable('members', {
  uid: text('uid').primaryKey(),
  telegramId: bigint('telegram_id', { mode: 'number' }).notNull().default(0),
  authMethod: text('auth_method').notNull().default('telegram'),
  phoneNormalized: text('phone_normalized'),
  phoneMasked: text('phone_masked'),
  passwordHash: text('password_hash'),
  passwordSalt: text('password_salt'),
  username: text('username').notNull(),
  usernameLower: text('username_lower').notNull().unique(),
  displayName: text('display_name').notNull(),
  age: integer('age').notNull().default(18),
  bio: text('bio').notNull().default(''),
  vibe: text('vibe').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  city: text('city').notNull().default(''),
  interests: jsonb('interests').$type<string[]>().notNull().default([]),
  verified: boolean('verified').notNull().default(false),
  verifiedVia: text('verified_via').notNull().default(''),
  verifiedViaTelegram: boolean('verified_via_telegram').notNull().default(false),
  isOnline: boolean('is_online').notNull().default(false),
  shareLocation: boolean('share_location').notNull().default(false),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  accuracyMeters: integer('accuracy_meters'),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  notificationSound: boolean('notification_sound').notNull().default(true),
  lastSeenAt: bigint('last_seen_at', { mode: 'number' }).notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const likes = pgTable('likes', {
  id: text('id').primaryKey(),
  fromUid: text('from_uid').notNull(),
  toUid: text('to_uid').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const sparks = pgTable('sparks', {
  id: text('id').primaryKey(),
  fromUid: text('from_uid').notNull(),
  toUid: text('to_uid').notNull(),
  fromUsername: text('from_username').notNull(),
  fromDisplayName: text('from_display_name').notNull(),
  fromAvatarUrl: text('from_avatar_url').notNull().default(''),
  fromAge: integer('from_age').notNull().default(18),
  toUsername: text('to_username').notNull(),
  toDisplayName: text('to_display_name').notNull(),
  note: text('note').notNull().default(''),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  fromUid: text('from_uid').notNull(),
  toUid: text('to_uid').notNull(),
  status: text('status').notNull().default('pending'),
  note: text('note').notNull().default(''),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  convId: text('conv_id').notNull(),
  senderUid: text('sender_uid').notNull(),
  recipientUid: text('recipient_uid').notNull(),
  ciphertext: text('ciphertext').notNull().default(''),
  iv: text('iv').notNull().default(''),
  authTag: text('auth_tag').notNull().default(''),
  imageUrl: text('image_url'),
  status: text('status').notNull().default('sent'),
  deliveredAt: bigint('delivered_at', { mode: 'number' }),
  readAt: bigint('read_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  recipientUid: text('recipient_uid').notNull(),
  senderUid: text('sender_uid').notNull(),
  senderUsername: text('sender_username').notNull(),
  senderDisplayName: text('sender_display_name').notNull(),
  senderAvatarUrl: text('sender_avatar_url').notNull().default(''),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  targetTab: text('target_tab').notNull(),
  targetId: text('target_id'),
  read: boolean('read').notNull().default(false),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
});

export const adminLogs = pgTable('admin_logs', {
  id: text('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorUsername: text('actor_username').notNull(),
  eventType: text('event_type').notNull(),
  summary: text('summary').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});
