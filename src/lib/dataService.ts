import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { APP_CONFIG } from '../config/appConfig';
import {
  OperationType,
  type AdminEventType,
  type ChatMessageDoc,
  type MatchRequest,
  type PublicProfile,
  type PushNotificationType,
} from '../types';
import { createDocumentId, encryptMessageText, generateIdentityKeyPair } from './crypto';
import { db, handleFirestoreError } from './firebase';
import { getConversationId, getMatchRequestId, toMillis } from '../utils/geo';

const RETENTION_MS = APP_CONFIG.messageRetentionDays * 24 * 60 * 60 * 1000;

function futureRetentionTimestamp(): Timestamp {
  return Timestamp.fromMillis(Date.now() + RETENTION_MS);
}

export async function isUsernameAvailable(handle: string, currentUid?: string): Promise<boolean> {
  const lower = handle.toLowerCase();
  const path = `usernames/${lower}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', lower));
    if (!snap.exists()) return true;
    return Boolean(currentUid && snap.data()?.uid === currentUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function logAdminActivity(params: {
  actorUid: string;
  actorUsername: string;
  eventType: AdminEventType;
  summary: string;
}): Promise<void> {
  const logId = createDocumentId('log');
  const path = `adminLogs/${logId}`;
  try {
    await setDoc(doc(db, 'adminLogs', logId), {
      actorUid: params.actorUid,
      actorUsername: params.actorUsername.slice(0, 24),
      eventType: params.eventType,
      summary: params.summary.slice(0, 240),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-blocking audit logging; report via console without disrupting UX
    console.warn('Activity log write skipped:', path, error);
  }
}

export async function ensureAdminMarker(uid: string, email: string): Promise<void> {
  if (email !== APP_CONFIG.adminEmail) return;
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (!snap.exists()) {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        username: APP_CONFIG.adminUsername,
        email: APP_CONFIG.adminEmail,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Admin marker sync notice:', path, error);
  }
}

export async function completeOnboardingProfile(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  age: number;
  bio: string;
  city: string;
  interests: string[];
  avatarUrl: string;
  shareLocation: boolean;
  notificationsEnabled: boolean;
  fcmToken?: string | null;
  coords?: { lat: number; lng: number; accuracyMeters: number } | null;
  isBootstrapAdmin: boolean;
}): Promise<void> {
  const {
    uid,
    email,
    username,
    displayName,
    age,
    bio,
    city,
    interests,
    avatarUrl,
    shareLocation,
    notificationsEnabled,
    fcmToken,
    coords,
    isBootstrapAdmin,
  } = params;

  const usernameLower = username.toLowerCase();
  const cleanName = displayName.trim().slice(0, 60);
  const cleanBio = bio.trim().slice(0, 280);
  const cleanCity = city.trim().slice(0, 80);
  const cleanInterests = interests.slice(0, 8).map((s) => s.trim().slice(0, 30)).filter(Boolean);

  try {
    if (isBootstrapAdmin) {
      await ensureAdminMarker(uid, email);
    }

    const available = await isUsernameAvailable(usernameLower, uid);
    if (!available) {
      throw new Error(`@${username} is already taken. Please choose another username.`);
    }

    const keys = await generateIdentityKeyPair();
    const batch = writeBatch(db);

    const claimRef = doc(db, 'usernames', usernameLower);
    batch.set(claimRef, {
      uid,
      username,
      createdAt: serverTimestamp(),
    });

    const publicData: Record<string, unknown> = {
      uid,
      username,
      usernameLower,
      displayName: cleanName,
      age,
      bio: cleanBio,
      avatarUrl: avatarUrl.slice(0, 500),
      city: cleanCity,
      interests: cleanInterests,
      isOnline: true,
      shareLocation,
      publicKeyJwk: keys.publicKeyJwk,
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (shareLocation && coords) {
      publicData.lat = coords.lat;
      publicData.lng = coords.lng;
      publicData.accuracyMeters = Math.max(0, Math.min(100000, coords.accuracyMeters));
      publicData.locationUpdatedAt = serverTimestamp();
    }
    batch.set(doc(db, 'publicProfiles', uid), publicData);

    const privateData: Record<string, unknown> = {
      uid,
      email,
      notificationsEnabled,
      notificationSound: true,
      privateKeyJwk: keys.privateKeyJwk,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (fcmToken) {
      privateData.fcmToken = fcmToken.slice(0, 4096);
    }
    batch.set(doc(db, 'userPrivate', uid), privateData);

    const adminMemberData: Record<string, unknown> = {
      uid,
      username,
      displayName: cleanName,
      email,
      age,
      city: cleanCity,
      isOnline: true,
      shareLocation,
      notificationsEnabled,
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (shareLocation && coords) {
      adminMemberData.lat = coords.lat;
      adminMemberData.lng = coords.lng;
    }
    batch.set(doc(db, 'adminMembers', uid), adminMemberData);

    await batch.commit();

    void logAdminActivity({
      actorUid: uid,
      actorUsername: username,
      eventType: 'signup',
      summary: `${cleanName} (@${username}, ${age}) registered on ${APP_CONFIG.name}.`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('is already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${uid}`);
  }
}

export async function updateMemberProfile(params: {
  uid: string;
  previousUsername: string;
  newUsername: string;
  displayName: string;
  age: number;
  bio: string;
  city: string;
  interests: string[];
  avatarUrl: string;
  shareLocation: boolean;
  notificationsEnabled: boolean;
}): Promise<void> {
  const {
    uid,
    previousUsername,
    newUsername,
    displayName,
    age,
    bio,
    city,
    interests,
    avatarUrl,
    shareLocation,
    notificationsEnabled,
  } = params;

  const prevLower = previousUsername.toLowerCase();
  const nextLower = newUsername.toLowerCase();

  try {
    const batch = writeBatch(db);
    if (prevLower !== nextLower) {
      const available = await isUsernameAvailable(nextLower, uid);
      if (!available) {
        throw new Error(`@${newUsername} is already taken. Try a different handle.`);
      }
      batch.set(doc(db, 'usernames', nextLower), {
        uid,
        username: newUsername,
        createdAt: serverTimestamp(),
      });
      batch.delete(doc(db, 'usernames', prevLower));
    }

    const cleanName = displayName.trim().slice(0, 60);
    const cleanCity = city.trim().slice(0, 80);

    batch.update(doc(db, 'publicProfiles', uid), {
      username: newUsername,
      usernameLower: nextLower,
      displayName: cleanName,
      age,
      bio: bio.trim().slice(0, 280),
      city: cleanCity,
      interests: interests.slice(0, 8).map((s) => s.trim().slice(0, 30)).filter(Boolean),
      avatarUrl: avatarUrl.slice(0, 500),
      shareLocation,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'adminMembers', uid), {
      username: newUsername,
      displayName: cleanName,
      age,
      city: cleanCity,
      shareLocation,
      notificationsEnabled,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    void logAdminActivity({
      actorUid: uid,
      actorUsername: newUsername,
      eventType: 'profile_update',
      summary: `Updated profile (@${newUsername}, age ${age}).`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('is already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${uid}`);
  }
}

export async function syncLiveLocation(params: {
  uid: string;
  username: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  shareLocation: boolean;
}): Promise<void> {
  const { uid, lat, lng, accuracyMeters, shareLocation } = params;
  try {
    const batch = writeBatch(db);
    const pubPayload: Record<string, unknown> = {
      shareLocation,
      isOnline: true,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const adminPayload: Record<string, unknown> = {
      shareLocation,
      isOnline: true,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (shareLocation) {
      pubPayload.lat = lat;
      pubPayload.lng = lng;
      pubPayload.accuracyMeters = Math.max(0, Math.min(100000, accuracyMeters));
      pubPayload.locationUpdatedAt = serverTimestamp();
      adminPayload.lat = lat;
      adminPayload.lng = lng;
    }

    batch.update(doc(db, 'publicProfiles', uid), pubPayload);
    batch.update(doc(db, 'adminMembers', uid), adminPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${uid}`);
  }
}

export async function updatePresenceOnline(uid: string, isOnline: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'adminMembers', uid), {
      isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking presence update (may fail silently on unload)
  }
}

export async function savePushPreferences(params: {
  uid: string;
  username: string;
  notificationsEnabled: boolean;
  notificationSound: boolean;
  fcmToken?: string | null;
}): Promise<void> {
  const { uid, username, notificationsEnabled, notificationSound, fcmToken } = params;
  try {
    const payload: Record<string, unknown> = {
      notificationsEnabled,
      notificationSound,
      updatedAt: serverTimestamp(),
    };
    if (fcmToken) {
      payload.fcmToken = fcmToken.slice(0, 4096);
    }
    await updateDoc(doc(db, 'userPrivate', uid), payload);
    await updateDoc(doc(db, 'adminMembers', uid), {
      notificationsEnabled,
      updatedAt: serverTimestamp(),
    });

    if (notificationsEnabled) {
      void logAdminActivity({
        actorUid: uid,
        actorUsername: username,
        eventType: 'notification_enabled',
        summary: `@${username} enabled push notifications${fcmToken ? ' (FCM token registered)' : ''}.`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${uid}`);
  }
}

export async function ensureEcdhKeys(params: {
  uid: string;
  existingPublic?: string;
  existingPrivate?: string;
}): Promise<{ publicKeyJwk: string; privateKeyJwk: string }> {
  if (params.existingPublic && params.existingPrivate) {
    return { publicKeyJwk: params.existingPublic, privateKeyJwk: params.existingPrivate };
  }
  const pair = await generateIdentityKeyPair();
  try {
    await updateDoc(doc(db, 'publicProfiles', params.uid), {
      publicKeyJwk: pair.publicKeyJwk,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'userPrivate', params.uid), {
      privateKeyJwk: pair.privateKeyJwk,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${params.uid}`);
  }
  return pair;
}

export async function dispatchPushAlert(params: {
  recipientUid: string;
  sender: PublicProfile;
  type: PushNotificationType;
  title: string;
  body: string;
  targetTab: 'chat' | 'matches' | 'map';
  targetId?: string;
}): Promise<void> {
  const notifId = createDocumentId('ntf');
  const path = `pushNotifications/${notifId}`;
  try {
    await setDoc(doc(db, 'pushNotifications', notifId), {
      recipientUid: params.recipientUid,
      senderUid: params.sender.uid,
      senderUsername: params.sender.username,
      senderDisplayName: params.sender.displayName,
      senderAvatarUrl: (params.sender.avatarUrl || '').slice(0, 500),
      type: params.type,
      title: params.title.slice(0, 100),
      body: params.body.slice(0, 200),
      targetTab: params.targetTab,
      ...(params.targetId ? { targetId: params.targetId.slice(0, 200) } : {}),
      read: false,
      createdAt: serverTimestamp(),
      expiresAt: futureRetentionTimestamp(),
    });
  } catch (error) {
    console.warn('Notification dispatch skipped:', path, error);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'pushNotifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `pushNotifications/${notifId}`);
  }
}

export async function sendMatchRequest(params: {
  sender: PublicProfile;
  recipient: PublicProfile;
  note?: string;
}): Promise<string> {
  const { sender, recipient, note } = params;
  const reqId = getMatchRequestId(sender.uid, recipient.uid);
  const path = `matchRequests/${reqId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'matchRequests', reqId));
    if (existingSnap.exists()) {
      return reqId;
    }

    await setDoc(doc(db, 'matchRequests', reqId), {
      fromUid: sender.uid,
      toUid: recipient.uid,
      fromUsername: sender.username,
      toUsername: recipient.username,
      fromDisplayName: sender.displayName,
      toDisplayName: recipient.displayName,
      fromAvatarUrl: (sender.avatarUrl || '').slice(0, 500),
      toAvatarUrl: (recipient.avatarUrl || '').slice(0, 500),
      fromAge: sender.age,
      toAge: recipient.age,
      note: (note || '').trim().slice(0, 160),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await dispatchPushAlert({
      recipientUid: recipient.uid,
      sender,
      type: 'match_request',
      title: `New match request · ${APP_CONFIG.name}`,
      body: `${sender.displayName} (@${sender.username}) wants to connect with you.`,
      targetTab: 'matches',
      targetId: reqId,
    });

    void logAdminActivity({
      actorUid: sender.uid,
      actorUsername: sender.username,
      eventType: 'match_request',
      summary: `Sent match request to @${recipient.username}.`,
    });

    return reqId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function respondToMatchRequest(params: {
  request: MatchRequest;
  responder: PublicProfile;
  accept: boolean;
}): Promise<void> {
  const { request, responder, accept } = params;
  const path = `matchRequests/${request.id}`;
  try {
    await updateDoc(doc(db, 'matchRequests', request.id), {
      status: accept ? 'accepted' : 'declined',
      updatedAt: serverTimestamp(),
    });

    if (accept) {
      await dispatchPushAlert({
        recipientUid: request.fromUid,
        sender: responder,
        type: 'match_accepted',
        title: `Match accepted · ${APP_CONFIG.name}`,
        body: `${responder.displayName} (@${responder.username}) accepted your match request. Start chatting!`,
        targetTab: 'chat',
        targetId: request.fromUid,
      });

      void logAdminActivity({
        actorUid: responder.uid,
        actorUsername: responder.username,
        eventType: 'match_accepted',
        summary: `Accepted match request from @${request.fromUsername}.`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ensureConversation(
  me: PublicProfile,
  peer: PublicProfile
): Promise<string> {
  const convId = getConversationId(me.uid, peer.uid);
  const path = `conversations/${convId}`;
  try {
    const snap = await getDoc(doc(db, 'conversations', convId));
    if (!snap.exists()) {
      const sorted = [me, peer].sort((a, b) => a.uid.localeCompare(b.uid));
      await setDoc(doc(db, 'conversations', convId), {
        participantA: sorted[0].uid,
        participantB: sorted[1].uid,
        participantAUsername: sorted[0].username,
        participantBUsername: sorted[1].username,
        lastMessageHint: 'Encrypted thread started',
        lastMessageSenderUid: me.uid,
        lastMessageAt: serverTimestamp(),
        expiresAt: futureRetentionTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return convId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendEncryptedMessage(params: {
  sender: PublicProfile;
  recipient: PublicProfile;
  plaintext: string;
  myPrivateKeyJwk?: string;
}): Promise<string> {
  const { sender, recipient, plaintext, myPrivateKeyJwk } = params;
  const trimmed = plaintext.trim();
  if (!trimmed) throw new Error('Message cannot be empty.');

  const convId = await ensureConversation(sender, recipient);
  const msgId = createDocumentId('msg');
  const msgPath = `conversations/${convId}/messages/${msgId}`;

  try {
    const encrypted = await encryptMessageText({
      plaintext: trimmed.slice(0, 2000),
      convId,
      myPrivateKeyJwk,
      myPublicKeyJwk: sender.publicKeyJwk,
      peerPublicKeyJwk: recipient.publicKeyJwk,
    });

    const msgPayload: Record<string, unknown> = {
      senderUid: sender.uid,
      recipientUid: recipient.uid,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      algorithm: encrypted.algorithm,
      createdAt: serverTimestamp(),
      expiresAt: futureRetentionTimestamp(),
    };
    if (encrypted.senderPublicKeyJwk) {
      msgPayload.senderPublicKeyJwk = encrypted.senderPublicKeyJwk;
    }

    await setDoc(doc(db, 'conversations', convId, 'messages', msgId), msgPayload);

    await updateDoc(doc(db, 'conversations', convId), {
      lastMessageHint: 'Encrypted message',
      lastMessageSenderUid: sender.uid,
      lastMessageAt: serverTimestamp(),
      expiresAt: futureRetentionTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await dispatchPushAlert({
      recipientUid: recipient.uid,
      sender,
      type: 'message',
      title: `Message from @${sender.username}`,
      body: 'Sent you an encrypted message. Tap to open.',
      targetTab: 'chat',
      targetId: convId,
    });

    void logAdminActivity({
      actorUid: sender.uid,
      actorUsername: sender.username,
      eventType: 'message_sent',
      summary: `Sent encrypted message to @${recipient.username} (30-day TTL).`,
    });

    return msgId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }
}

export async function purgeExpiredMessages(
  convId: string,
  messages: ChatMessageDoc[]
): Promise<number> {
  const now = Date.now();
  const expired = messages.filter((m) => {
    const exp = toMillis(m.expiresAt);
    return exp !== null && exp <= now;
  });
  let deleted = 0;
  for (const msg of expired) {
    try {
      await deleteDoc(doc(db, 'conversations', convId, 'messages', msg.id));
      deleted += 1;
    } catch {
      // Skip silently if already removed
    }
  }
  return deleted;
}

export async function searchRegisteredMembers(searchQuery: string): Promise<PublicProfile[]> {
  const path = 'publicProfiles';
  try {
    const q = query(
      collection(db, path),
      where('age', '>=', APP_CONFIG.minAge),
      orderBy('age'),
      limit(150)
    );
    const snap = await getDocs(q);
    const all = snap.docs.map((d) => d.data() as PublicProfile);
    const term = searchQuery.trim().replace(/^@/, '').toLowerCase();
    if (!term) return all;
    return all.filter(
      (m) =>
        m.usernameLower.includes(term) ||
        m.displayName.toLowerCase().includes(term) ||
        (m.city || '').toLowerCase().includes(term)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
