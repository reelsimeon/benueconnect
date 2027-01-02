import { eq } from 'drizzle-orm';
import { db, isSqlConfigured } from './index.ts';
import { adminLogs, members, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByFirebaseUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function syncMemberRecordToSql(member: {
  uid: string;
  telegramId: number;
  authMethod?: string;
  phoneNormalized?: string;
  phoneMasked?: string;
  passwordHash?: string;
  passwordSalt?: string;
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
  verifiedViaTelegram: boolean;
  isOnline: boolean;
  shareLocation: boolean;
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  notificationsEnabled: boolean;
  notificationSound: boolean;
  lastSeenAt: number;
  createdAt: number;
  updatedAt: number;
}): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(members)
      .values({
        uid: member.uid,
        telegramId: member.telegramId,
        authMethod: member.authMethod || (member.verifiedViaTelegram ? 'telegram' : 'phone'),
        phoneNormalized: member.phoneNormalized ?? null,
        phoneMasked: member.phoneMasked ?? null,
        passwordHash: member.passwordHash ?? null,
        passwordSalt: member.passwordSalt ?? null,
        username: member.username,
        usernameLower: member.usernameLower,
        displayName: member.displayName,
        age: member.age,
        bio: member.bio,
        vibe: member.vibe ?? '',
        avatarUrl: member.avatarUrl,
        city: member.city,
        interests: member.interests,
        verified: member.verified,
        verifiedVia: member.verifiedVia,
        verifiedViaTelegram: member.verifiedViaTelegram,
        isOnline: member.isOnline,
        shareLocation: member.shareLocation,
        lat: member.lat ?? null,
        lng: member.lng ?? null,
        accuracyMeters: member.accuracyMeters ?? null,
        notificationsEnabled: member.notificationsEnabled,
        notificationSound: member.notificationSound,
        lastSeenAt: member.lastSeenAt,
        createdAt: member.createdAt,
        updatedAt: member.updatedAt,
      })
      .onConflictDoUpdate({
        target: members.uid,
        set: {
          username: member.username,
          usernameLower: member.usernameLower,
          displayName: member.displayName,
          age: member.age,
          bio: member.bio,
          vibe: member.vibe ?? '',
          avatarUrl: member.avatarUrl,
          city: member.city,
          interests: member.interests,
          verified: member.verified,
          verifiedVia: member.verifiedVia,
          verifiedViaTelegram: member.verifiedViaTelegram,
          isOnline: member.isOnline,
          shareLocation: member.shareLocation,
          lat: member.lat ?? null,
          lng: member.lng ?? null,
          accuracyMeters: member.accuracyMeters ?? null,
          notificationsEnabled: member.notificationsEnabled,
          notificationSound: member.notificationSound,
          lastSeenAt: member.lastSeenAt,
          updatedAt: member.updatedAt,
        },
      });
  } catch (error) {
    console.error('Database member sync failed:', error);
  }
}

export async function syncAdminLogToSql(log: {
  id: string;
  actorUid: string;
  actorUsername: string;
  eventType: string;
  summary: string;
  createdAt: number;
}): Promise<void> {
  if (!isSqlConfigured()) return;
  try {
    await db
      .insert(adminLogs)
      .values(log)
      .onConflictDoNothing({ target: adminLogs.id });
  } catch (error) {
    console.error('Database admin log sync failed:', error);
  }
}
