import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { requireFirebaseAuth, type FirebaseAuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser, syncAdminLogToSql, syncMemberRecordToSql } from './src/db/users.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ADMIN_USERNAME = 'simeonfitness';
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = 'bc_session';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'benue-connect.json');

// Session signing key (never hardcoded; ephemeral fallback if env unset)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const MSG_KEY = crypto
  .createHash('sha256')
  .update(`benue-connect:msg:${SESSION_SECRET}`)
  .digest();

const USERNAME_RE = /^[a-zA-Z0-9_]{3,24}$/;
const SAFE_UPLOAD_FILE_RE = /^img_[a-z0-9]+_[a-f0-9]+\.(jpg|png|webp)$/;

type MessageStatus = 'sent' | 'delivered' | 'read';

interface MemberRecord {
  uid: string;
  telegramId: number;
  authMethod?: 'telegram' | 'phone';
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
}

interface LikeRecord {
  id: string;
  fromUid: string;
  toUid: string;
  createdAt: number;
}

interface SparkRecord {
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

interface MatchRecord {
  id: string;
  fromUid: string;
  toUid: string;
  status: 'pending' | 'accepted' | 'declined';
  note: string;
  createdAt: number;
  updatedAt: number;
}

interface EncryptedMessageRecord {
  id: string;
  convId: string;
  senderUid: string;
  recipientUid: string;
  ciphertext: string;
  iv: string;
  authTag: string;
  imageUrl?: string;
  status: MessageStatus;
  deliveredAt?: number;
  readAt?: number;
  createdAt: number;
  expiresAt: number;
}

interface NotificationRecord {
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

interface AdminLogRecord {
  id: string;
  actorUid: string;
  actorUsername: string;
  eventType: string;
  summary: string;
  createdAt: number;
}

interface StoreShape {
  members: Record<string, MemberRecord>;
  likes: LikeRecord[];
  sparks: SparkRecord[];
  matches: MatchRecord[];
  messages: EncryptedMessageRecord[];
  notifications: NotificationRecord[];
  adminLogs: AdminLogRecord[];
}

function nowMs(): number {
  return Date.now();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

function getConvId(a: string, b: string): string {
  return [a, b].sort().join('__');
}

function encryptText(plaintext: string): { ciphertext: string; iv: string; authTag: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MSG_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
  };
}

function decryptText(rec: EncryptedMessageRecord): string {
  if (!rec.ciphertext) return '';
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      MSG_KEY,
      Buffer.from(rec.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(rec.authTag, 'base64'));
    const out = Buffer.concat([
      decipher.update(Buffer.from(rec.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return out.toString('utf8');
  } catch {
    return '';
  }
}

function createInitialStore(): StoreShape {
  // Zero AI/fake member profiles — only real Telegram-authenticated accounts enter the directory.
  return {
    members: {},
    likes: [],
    sparks: [],
    matches: [],
    messages: [],
    notifications: [],
    adminLogs: [],
  };
}

let store: StoreShape = createInitialStore();

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function loadStore(): void {
  try {
    ensureDirs();
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      const cleanMembers: Record<string, MemberRecord> = {};
      for (const [uid, m] of Object.entries(parsed.members || {})) {
        // Drop legacy preview/AI-seeded accounts on upgrade
        if (uid === 'tg_guest_preview' || uid === 'tg_simeon_admin') continue;
        cleanMembers[uid] = {
          ...m,
          verifiedViaTelegram: Boolean(m.verifiedViaTelegram),
          isOnline: false,
          avatarUrl: m.avatarUrl?.startsWith('/src/assets/images/avatar_') ? '' : m.avatarUrl || '',
        };
      }
      store = {
        members: cleanMembers,
        likes: Array.isArray(parsed.likes) ? parsed.likes : [],
        sparks: Array.isArray(parsed.sparks) ? parsed.sparks : [],
        matches: Array.isArray(parsed.matches) ? parsed.matches : [],
        messages: Array.isArray(parsed.messages)
          ? parsed.messages.map((msg) => ({
              ...msg,
              status: msg.status || (msg.readAt ? 'read' : msg.deliveredAt ? 'delivered' : 'sent'),
            }))
          : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        adminLogs: Array.isArray(parsed.adminLogs) ? parsed.adminLogs : [],
      };
    } else {
      persistStore();
    }
  } catch (err) {
    console.warn('Could not load existing store, starting clean:', err);
  }
}

let persistTimer: NodeJS.Timeout | null = null;
let persistInFlight = false;
let persistQueued = false;

function writeStoreSync(): void {
  try {
    ensureDirs();
    const safeTarget = path.resolve(DB_PATH);
    if (!safeTarget.startsWith(DATA_DIR + path.sep)) return;
    const tmp = path.resolve(DATA_DIR, '.benue-connect.tmp');
    fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
    fs.renameSync(tmp, safeTarget);
  } catch (err) {
    console.warn('Persist warning:', err);
  }
}

async function flushStoreAsync(): Promise<void> {
  if (persistInFlight) {
    persistQueued = true;
    return;
  }
  persistInFlight = true;
  try {
    ensureDirs();
    const safeTarget = path.resolve(DB_PATH);
    if (!safeTarget.startsWith(DATA_DIR + path.sep)) return;
    const tmp = path.resolve(DATA_DIR, '.benue-connect.tmp');
    const serialized = JSON.stringify(store);
    await fs.promises.writeFile(tmp, serialized, 'utf8');
    await fs.promises.rename(tmp, safeTarget);
  } catch (err) {
    console.warn('Persist warning:', err);
  } finally {
    persistInFlight = false;
    if (persistQueued) {
      persistQueued = false;
      void flushStoreAsync();
    }
  }
}

function persistStore(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushStoreAsync();
  }, 100);
}

// Flush pending writes cleanly on shutdown
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, () => {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
      writeStoreSync();
    }
    process.exit(0);
  });
}

function removeExpiredUploadFile(imageUrl?: string): void {
  if (!imageUrl || !imageUrl.startsWith('/api/uploads/')) return;
  const filename = imageUrl.slice('/api/uploads/'.length);
  if (!SAFE_UPLOAD_FILE_RE.test(filename)) return;
  // Keep file if still used as a member avatar
  if (Object.values(store.members).some((m) => m.avatarUrl === imageUrl)) return;
  const fullPath = path.resolve(UPLOADS_DIR, filename);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) return;
  try {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    // Ignore cleanup errors
  }
}

function purgeExpired(): boolean {
  const cutoff = nowMs();
  const prevMsg = store.messages.length;
  const prevNotif = store.notifications.length;
  const expiredImages: string[] = [];

  store.messages = store.messages.filter((m) => {
    if (m.expiresAt <= cutoff) {
      if (m.imageUrl) expiredImages.push(m.imageUrl);
      return false;
    }
    return true;
  });
  store.notifications = store.notifications.filter((n) => n.expiresAt > cutoff);

  const changed = store.messages.length !== prevMsg || store.notifications.length !== prevNotif;
  if (changed) {
    persistStore();
    for (const img of expiredImages) removeExpiredUploadFile(img);
  }
  return changed;
}

loadStore();
purgeExpired();
setInterval(() => {
  purgeExpired();
}, 60 * 60 * 1000);

// --- Real-Time SSE Presence & Event Broadcaster ---
interface SseClient {
  uid: string;
  isAdmin: boolean;
  res: Response;
}

const sseClients = new Set<SseClient>();
const userSockets = new Map<string, Set<SseClient>>();
const offlineTimers = new Map<string, NodeJS.Timeout>();

function isUserOnline(uid: string): boolean {
  return (userSockets.get(uid)?.size || 0) > 0;
}

function broadcast(event: string, data: unknown, predicate?: (c: SseClient) => boolean): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    if (predicate && !predicate(client)) continue;
    try {
      client.res.write(payload);
    } catch {
      sseClients.delete(client);
      userSockets.get(client.uid)?.delete(client);
    }
  }
}

function markPendingMessagesDeliveredFor(uid: string): void {
  const t = nowMs();
  const deliveredBySender = new Map<string, string[]>();
  let changed = false;

  for (const msg of store.messages) {
    if (msg.recipientUid === uid && msg.status === 'sent') {
      msg.status = 'delivered';
      msg.deliveredAt = t;
      changed = true;
      const list = deliveredBySender.get(msg.senderUid) || [];
      list.push(msg.id);
      deliveredBySender.set(msg.senderUid, list);
    }
  }

  if (changed) {
    persistStore();
    for (const [senderUid, messageIds] of deliveredBySender.entries()) {
      broadcast(
        'message:receipt',
        { peerUid: uid, messageIds, status: 'delivered', at: t },
        (c) => c.uid === senderUid
      );
    }
  }
}

function addAdminLog(actor: MemberRecord, eventType: string, summary: string): void {
  const log: AdminLogRecord = {
    id: makeId('log'),
    actorUid: actor.uid,
    actorUsername: actor.username,
    eventType,
    summary: summary.slice(0, 240),
    createdAt: nowMs(),
  };
  store.adminLogs.unshift(log);
  if (store.adminLogs.length > 300) store.adminLogs = store.adminLogs.slice(0, 300);
  persistStore();
  void syncAdminLogToSql(log);
  broadcast('admin:log', log, (c) => c.isAdmin);
}

function addNotification(params: Omit<NotificationRecord, 'id' | 'read' | 'createdAt' | 'expiresAt'>): void {
  const notif: NotificationRecord = {
    ...params,
    id: makeId('ntf'),
    read: false,
    createdAt: nowMs(),
    expiresAt: nowMs() + RETENTION_MS,
  };
  store.notifications.unshift(notif);
  if (store.notifications.length > 1000) store.notifications = store.notifications.slice(0, 1000);
  persistStore();
  broadcast('notification:created', notif, (c) => c.uid === params.recipientUid);
}

// --- Session Tokens & Persistent HttpOnly Cookie ---
interface SessionPayload {
  uid: string;
  usernameLower: string;
  isAdmin: boolean;
  verifiedViaTelegram: boolean;
  iat: number;
}

function signSession(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySession(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function extractRequestToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req);
  if (cookies[COOKIE_NAME]) return cookies[COOKIE_NAME];
  return '';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${isHttps ? 'None' : 'Lax'}`,
    `Max-Age=${30 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    attrs.push('Secure');
    attrs.push('Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const attrs = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    `SameSite=${isHttps ? 'None' : 'Lax'}`,
    'Max-Age=0',
  ];
  if (isHttps) {
    attrs.push('Secure');
    attrs.push('Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

// --- Phone Number & Password Authentication Helpers ---
function normalizePhoneNumber(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return null;
  let digits = '';
  if (cleaned.startsWith('+')) {
    digits = cleaned.slice(1);
  } else if (/^0[789][01]\d{8}$/.test(cleaned)) {
    // Nigerian local mobile format (e.g., 08012345678 -> +2348012345678)
    digits = `234${cleaned.slice(1)}`;
  } else if (/^234[789][01]\d{8}$/.test(cleaned)) {
    digits = cleaned;
  } else {
    digits = cleaned;
  }
  if (!/^\d{8,15}$/.test(digits)) return null;
  return `+${digits}`;
}

function maskPhoneNumber(e164: string): string {
  if (e164.length <= 6) return '••••';
  return `${e164.slice(0, 4)} •••• ${e164.slice(-3)}`;
}

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

const authRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(key: string, maxAttempts = 15, windowMs = 10 * 60 * 1000): boolean {
  const t = nowMs();
  if (authRateBuckets.size > 5000) {
    for (const [k, v] of authRateBuckets.entries()) {
      if (v.resetAt <= t) authRateBuckets.delete(k);
    }
  }
  const bucket = authRateBuckets.get(key);
  if (!bucket || bucket.resetAt <= t) {
    authRateBuckets.set(key, { count: 1, resetAt: t + windowMs });
    return true;
  }
  if (bucket.count >= maxAttempts) return false;
  bucket.count += 1;
  return true;
}

function getTrustedCustomOrigins(): Set<string> {
  const hosts = new Set<string>(['benueconnect.online', 'www.benueconnect.online']);
  const configured = (process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' && url.host) {
        hosts.add(url.host.toLowerCase());
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return hosts;
}

const TRUSTED_CUSTOM_HOSTS = getTrustedCustomOrigins();

function isTrustedOriginForCookieAuth(req: Request): boolean {
  // Non-mutating requests or requests explicitly carrying Bearer header are safe
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) return true;
  if ((req.headers.authorization || '').startsWith('Bearer ')) return true;
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser / WebView direct calls
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    const originHost = parsed.host.toLowerCase();
    if (originHost === host) return true;
    // Allow requests from the canonical custom domain over HTTPS when routed via a proxy
    if (parsed.protocol === 'https:' && TRUSTED_CUSTOM_HOSTS.has(originHost)) return true;
    return false;
  } catch {
    return false;
  }
}

// --- Official Telegram Cryptographic Verifications ---
interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

function getNormalizedBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim().replace(/^["']+|["']+$/g, '');
}

function getSafeBotUsername(): string {
  const raw = (process.env.TELEGRAM_BOT_USERNAME || '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^@+/, '')
    .replace(/\/.*$/, '');
  // Strictly accept only Telegram usernames (never leak a bot token containing ':')
  return /^[a-zA-Z0-9_]{5,32}$/.test(raw) ? raw : '';
}

function verifyTelegramInitData(initData: string): TelegramUser | null {
  const botToken = getNormalizedBotToken();
  if (!initData || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const receivedHash = (params.get('hash') || '').trim();
    if (!/^[a-fA-F0-9]{64}$/.test(receivedHash)) return null;
    params.delete('hash');

    const sorted = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto.createHmac('sha256', secretKey).update(sorted).digest('hex');

    const a = Buffer.from(receivedHash.toLowerCase(), 'hex');
    const b = Buffer.from(computedHash.toLowerCase(), 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const authDate = Number(params.get('auth_date') || 0);
    if (authDate && Math.floor(Date.now() / 1000) - authDate > 86400 * 7) return null;

    const userStr = params.get('user');
    if (!userStr) return null;
    return JSON.parse(userStr) as TelegramUser;
  } catch {
    return null;
  }
}

function verifyTelegramLoginWidget(payload: Record<string, unknown>): TelegramUser | null {
  const botToken = getNormalizedBotToken();
  const receivedHash = typeof payload.hash === 'string' ? payload.hash.trim() : '';
  const id = Number(payload.id);
  const firstName = typeof payload.first_name === 'string' ? payload.first_name : '';
  const authDate = Number(payload.auth_date || 0);
  if (!botToken || !/^[a-fA-F0-9]{64}$/.test(receivedHash) || !Number.isFinite(id) || !firstName) return null;
  if (!authDate || Math.floor(Date.now() / 1000) - authDate > 86400) return null;

  try {
    const allowedKeys = ['auth_date', 'first_name', 'id', 'last_name', 'photo_url', 'username'];
    const dataCheckString = allowedKeys
      .filter((k) => payload[k] !== undefined && payload[k] !== null && payload[k] !== '')
      .sort()
      .map((k) => `${k}=${String(payload[k])}`)
      .join('\n');

    const secretKey = crypto.createHash('sha256').update(botToken).digest();
    const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    const a = Buffer.from(receivedHash.toLowerCase(), 'hex');
    const b = Buffer.from(computedHash.toLowerCase(), 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    return {
      id,
      first_name: firstName,
      last_name: typeof payload.last_name === 'string' ? payload.last_name : undefined,
      username: typeof payload.username === 'string' ? payload.username : undefined,
      photo_url: typeof payload.photo_url === 'string' ? payload.photo_url : undefined,
    };
  } catch {
    return null;
  }
}

function sanitizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 24);
}

function publicMemberView(m: MemberRecord) {
  return {
    uid: m.uid,
    username: m.username,
    usernameLower: m.usernameLower,
    displayName: m.displayName,
    age: m.age,
    bio: m.bio,
    vibe: m.vibe || '',
    avatarUrl: m.avatarUrl,
    city: m.city,
    interests: m.interests,
    verified: m.verified,
    verifiedVia: m.verifiedVia,
    isOnline: isUserOnline(m.uid) || m.isOnline,
    shareLocation: m.shareLocation,
    lat: m.shareLocation ? m.lat : undefined,
    lng: m.shareLocation ? m.lng : undefined,
    accuracyMeters: m.shareLocation ? m.accuracyMeters : undefined,
    lastSeenAt: m.lastSeenAt,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

function selfMemberView(m: MemberRecord) {
  return {
    ...publicMemberView(m),
    authMethod: m.authMethod || (m.verifiedViaTelegram ? 'telegram' : 'phone'),
    phoneMasked: m.phoneMasked || undefined,
    notificationsEnabled: m.notificationsEnabled,
    notificationSound: m.notificationSound,
  };
}

function sanitizeAdminMemberView(m: MemberRecord) {
  const { passwordHash: _h, passwordSalt: _s, phoneNormalized: _p, ...safe } = m;
  return {
    ...safe,
    authMethod: m.authMethod || (m.verifiedViaTelegram ? 'telegram' : 'phone'),
    isOnline: isUserOnline(m.uid) || m.isOnline,
  };
}

function upsertTelegramMember(tgUser: TelegramUser, verifiedViaTelegram: boolean): MemberRecord {
  const uid = `tg_${tgUser.id}`;
  const t = nowMs();
  let member = store.members[uid];
  const realPhoto =
    typeof tgUser.photo_url === 'string' && tgUser.photo_url.startsWith('https://')
      ? tgUser.photo_url
      : '';

  if (!member) {
    const candidate = sanitizeUsername(
      tgUser.username || `${tgUser.first_name}_${tgUser.id.toString().slice(-3)}`
    );
    const uniqueLower = candidate.toLowerCase();
    const collision = Object.values(store.members).some((m) => m.usernameLower === uniqueLower);
    const finalHandle =
      uniqueLower === ADMIN_USERNAME && !verifiedViaTelegram
        ? `member_${tgUser.id.toString().slice(-5)}`
        : collision
          ? `${candidate.slice(0, 18)}_${tgUser.id.toString().slice(-4)}`
          : candidate.length >= 3
            ? candidate
            : `user_${tgUser.id.toString().slice(-5)}`;

    const fullName =
      [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim().slice(0, 60) ||
      'Member';

    member = {
      uid,
      telegramId: tgUser.id,
      authMethod: 'telegram',
      username: finalHandle,
      usernameLower: finalHandle.toLowerCase(),
      displayName: fullName,
      age: 18,
      bio: '',
      vibe: '',
      avatarUrl: realPhoto,
      city: '',
      interests: [],
      verified: verifiedViaTelegram,
      verifiedVia: verifiedViaTelegram ? 'Telegram' : 'Telegram',
      verifiedViaTelegram,
      isOnline: true,
      shareLocation: false,
      notificationsEnabled: true,
      notificationSound: true,
      lastSeenAt: t,
      createdAt: t,
      updatedAt: t,
    };
    store.members[uid] = member;
    void syncMemberRecordToSql(member);
    addAdminLog(member, 'signup', `${member.displayName} (@${member.username}) joined via Telegram.`);
    broadcast('member:updated', publicMemberView(member));
    broadcast('admin:member', sanitizeAdminMemberView(member), (c) => c.isAdmin);
  } else {
    member.isOnline = true;
    member.lastSeenAt = t;
    member.updatedAt = t;
    if (verifiedViaTelegram) {
      member.verified = true;
      member.verifiedViaTelegram = true;
      member.authMethod = 'telegram';
      // Keep admin handle synced authentically from Telegram
      if (tgUser.username) {
        const cleanTg = sanitizeUsername(tgUser.username);
        if (cleanTg.toLowerCase() === ADMIN_USERNAME) {
          member.username = cleanTg;
          member.usernameLower = cleanTg.toLowerCase();
        }
      }
    }
    if (realPhoto && !member.avatarUrl) {
      member.avatarUrl = realPhoto;
    }
    persistStore();
    void syncMemberRecordToSql(member);
    broadcast('member:updated', publicMemberView(member));
    broadcast('admin:member', sanitizeAdminMemberView(member), (c) => c.isAdmin);
  }
  return member;
}

function isStrictAdmin(member: MemberRecord): boolean {
  return member.verifiedViaTelegram && member.usernameLower === ADMIN_USERNAME;
}

function messageViewOf(m: EncryptedMessageRecord) {
  return {
    id: m.id,
    senderUid: m.senderUid,
    recipientUid: m.recipientUid,
    text: decryptText(m),
    imageUrl: m.imageUrl,
    status: m.status,
    deliveredAt: m.deliveredAt,
    readAt: m.readAt,
    createdAt: m.createdAt,
    expiresAt: m.expiresAt,
  };
}

function detectImageMagicBytes(buf: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!isTrustedOriginForCookieAuth(req)) {
    res.status(403).json({ error: 'Request blocked for security.' });
    return;
  }
  const token = extractRequestToken(req);
  const session = verifySession(token);
  if (!session || !store.members[session.uid]) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (
    !req.session ||
    !req.session.isAdmin ||
    !req.session.verifiedViaTelegram ||
    req.session.usernameLower !== ADMIN_USERNAME
  ) {
    res.status(403).json({ error: 'Access restricted to t.me/simeonfitness.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Global lightweight security & performance headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const isHttps = req.secure || proto === 'https';
    const isCustomDomain =
      reqHost === 'benueconnect.online' || reqHost === 'www.benueconnect.online';

    if (isCustomDomain && isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    if (
      isCustomDomain &&
      (req.method === 'GET' || req.method === 'HEAD') &&
      !req.path.startsWith('/api/') &&
      (reqHost === 'www.benueconnect.online' || proto === 'http')
    ) {
      res.redirect(301, `https://benueconnect.online${req.originalUrl}`);
      return;
    }
    next();
  });

  // Built-in gzip compression for API JSON responses (skips SSE & binary uploads)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/stream' || req.path.startsWith('/api/uploads/')) {
      next();
      return;
    }
    const accept = String(req.headers['accept-encoding'] || '');
    if (!accept.includes('gzip')) {
      next();
      return;
    }
    const origJson = res.json.bind(res);
    res.json = (body: unknown) => {
      const json = JSON.stringify(body);
      if (json.length < 1024 || res.headersSent) {
        return origJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(json, 'utf8'));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return res.send(compressed);
    };
    next();
  });

  // Fast health & readiness probe (no secrets or PII)
  app.get('/api/health', (_req: Request, res: Response) => {
    const members = Object.values(store.members);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      members: members.length,
      onlineNow: members.filter((m) => isUserOnline(m.uid) || m.isOnline).length,
    });
  });

  // Firebase-authenticated Cloud SQL user sync route
  app.get('/api/sql/me', requireFirebaseAuth, async (req: FirebaseAuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await getOrCreateUser(uid, email);
      res.json({ user });
    } catch (error: unknown) {
      console.error('Failed to sync Firebase user:', error);
      const message = error instanceof Error ? error.message : 'Unable to load account.';
      res.status(500).json({ error: message });
    }
  });

  // Higher limit strictly for validated photo upload route (non-blocking async write)
  app.post('/api/upload', express.json({ limit: '4mb' }), requireAuth, async (req: AuthedRequest, res: Response) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Upload a valid JPG, PNG, or WebP photo.' });
      return;
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 2.5 * 1024 * 1024) {
      res.status(400).json({ error: 'Photo must be under 2.5 MB.' });
      return;
    }

    const detected = detectImageMagicBytes(buffer);
    if (!detected) {
      res.status(400).json({ error: 'Unsupported or corrupted image file.' });
      return;
    }

    ensureDirs();
    const filename = `img_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
    const fullPath = path.resolve(UPLOADS_DIR, filename);
    if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    try {
      await fs.promises.writeFile(fullPath, buffer);
      res.json({ url: `/api/uploads/${filename}` });
    } catch {
      res.status(500).json({ error: 'Could not save photo right now. Please retry.' });
    }
  });

  app.use(express.json({ limit: '512kb' }));

  // Serve uploaded chat/profile photos securely
  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (!SAFE_UPLOAD_FILE_RE.test(filename)) {
      res.status(404).end();
      return;
    }
    const token = extractRequestToken(req);
    const session = verifySession(token);
    if (!session || !store.members[session.uid]) {
      res.status(401).end();
      return;
    }
    const fullPath = path.resolve(UPLOADS_DIR, filename);
    if (!fullPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.sendFile(fullPath);
  });

  // Public non-secret config for official Telegram Login Widget
  app.get('/api/auth/public-config', (_req: Request, res: Response) => {
    const botUsername = getSafeBotUsername();
    res.json({
      botUsername,
      telegramBotReady: Boolean(getNormalizedBotToken()),
    });
  });

  // Restore persistent cookie session (no repeated logins)
  app.get('/api/auth/session', (req: Request, res: Response) => {
    const token = extractRequestToken(req);
    const session = verifySession(token);
    if (!session || !store.members[session.uid]) {
      res.json({ authenticated: false });
      return;
    }
    const member = store.members[session.uid];
    const isAdmin = isStrictAdmin(member);
    res.json({
      authenticated: true,
      token,
      member: selfMemberView(member),
      isAdmin,
      verifiedViaTelegram: member.verifiedViaTelegram,
    });
  });

  // 1a. Telegram Mini App auto-authentication
  app.post('/api/auth/telegram', (req: Request, res: Response) => {
    const initData = typeof req.body?.initData === 'string' ? req.body.initData : '';
    const botTokenConfigured = Boolean(getNormalizedBotToken());

    if (!initData) {
      res.status(401).json({ error: 'Open Benue Connect from your Telegram account to sign in.' });
      return;
    }

    let tgUser: TelegramUser | null = null;
    let verifiedViaTelegram = false;

    if (botTokenConfigured) {
      tgUser = verifyTelegramInitData(initData);
      verifiedViaTelegram = Boolean(tgUser);
      if (!tgUser) {
        res.status(401).json({ error: 'Telegram sign-in could not be verified.' });
        return;
      }
    } else {
      try {
        const parsed = new URLSearchParams(initData).get('user');
        if (parsed) tgUser = JSON.parse(parsed) as TelegramUser;
      } catch {
        tgUser = null;
      }
      if (!tgUser || !tgUser.id) {
        res.status(401).json({ error: 'Invalid Telegram profile data.' });
        return;
      }
    }

    const member = upsertTelegramMember(tgUser, verifiedViaTelegram);
    const isAdmin = isStrictAdmin(member);
    const token = signSession({
      uid: member.uid,
      usernameLower: member.usernameLower,
      isAdmin,
      verifiedViaTelegram: member.verifiedViaTelegram,
      iat: nowMs(),
    });
    setSessionCookie(req, res, token);
    res.json({
      token,
      member: selfMemberView(member),
      isAdmin,
      verifiedViaTelegram: member.verifiedViaTelegram,
    });
  });

  // 1b. Official Telegram Login Widget callback (for web browsers outside Telegram)
  app.post('/api/auth/telegram-widget', (req: Request, res: Response) => {
    const payload = (req.body || {}) as Record<string, unknown>;
    const tgUser = verifyTelegramLoginWidget(payload);
    if (!tgUser) {
      res.status(401).json({ error: 'Telegram login verification failed.' });
      return;
    }
    const member = upsertTelegramMember(tgUser, true);
    const isAdmin = isStrictAdmin(member);
    const token = signSession({
      uid: member.uid,
      usernameLower: member.usernameLower,
      isAdmin,
      verifiedViaTelegram: true,
      iat: nowMs(),
    });
    setSessionCookie(req, res, token);
    res.json({
      token,
      member: selfMemberView(member),
      isAdmin,
      verifiedViaTelegram: true,
    });
  });

  // 1c. Phone number + password registration (for users without Telegram)
  app.post('/api/auth/phone/register', (req: Request, res: Response) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayNameRaw = typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username : '';
    const confirmedAdult = req.body?.confirmedAdult === true;

    const phoneNormalized = normalizePhoneNumber(rawPhone);
    if (!phoneNormalized) {
      res.status(400).json({ error: 'Enter a valid phone number (e.g., 08012345678 or +2348012345678).' });
      return;
    }

    if (!checkAuthRateLimit(`reg:${ip}:${phoneNormalized}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }

    const displayName = displayNameRaw.trim().slice(0, 60);
    if (displayName.length < 2) {
      res.status(400).json({ error: 'Enter your name (at least 2 characters).' });
      return;
    }

    if (password.trim().length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    if (!confirmedAdult) {
      res.status(400).json({ error: 'Confirm you are 18 or older to join.' });
      return;
    }

    const existing = Object.values(store.members).find((m) => m.phoneNormalized === phoneNormalized);
    if (existing) {
      res.status(409).json({ error: 'That phone number is already registered. Please sign in instead.' });
      return;
    }

    let finalHandle = '';
    if (usernameRaw.trim()) {
      const cleaned = sanitizeUsername(usernameRaw);
      if (!USERNAME_RE.test(cleaned)) {
        res.status(400).json({ error: 'Username must be 3 to 24 letters, numbers, or underscores.' });
        return;
      }
      if (cleaned.toLowerCase() === ADMIN_USERNAME) {
        res.status(403).json({ error: 'That username is reserved.' });
        return;
      }
      const handleTaken = Object.values(store.members).some((m) => m.usernameLower === cleaned.toLowerCase());
      if (handleTaken) {
        res.status(409).json({ error: `@${cleaned} is already taken.` });
        return;
      }
      finalHandle = cleaned;
    } else {
      const base = sanitizeUsername(displayName.split(/\s+/)[0] || 'member') || 'member';
      const suffix = phoneNormalized.slice(-4);
      let candidate = `${base.slice(0, 16)}_${suffix}`;
      if (candidate.toLowerCase() === ADMIN_USERNAME || Object.values(store.members).some((m) => m.usernameLower === candidate.toLowerCase())) {
        candidate = `${base.slice(0, 12)}_${crypto.randomBytes(2).toString('hex')}`;
      }
      finalHandle = candidate.length >= 3 ? candidate : `user_${crypto.randomBytes(3).toString('hex')}`;
    }

    const t = nowMs();
    const uid = `ph_${crypto.randomBytes(8).toString('hex')}`;
    const { hash, salt } = hashPassword(password);

    const member: MemberRecord = {
      uid,
      telegramId: 0,
      authMethod: 'phone',
      phoneNormalized,
      phoneMasked: maskPhoneNumber(phoneNormalized),
      passwordHash: hash,
      passwordSalt: salt,
      username: finalHandle,
      usernameLower: finalHandle.toLowerCase(),
      displayName,
      age: 18,
      bio: '',
      vibe: '',
      avatarUrl: '',
      city: '',
      interests: [],
      verified: false,
      verifiedVia: 'Phone',
      verifiedViaTelegram: false,
      isOnline: true,
      shareLocation: false,
      notificationsEnabled: true,
      notificationSound: true,
      lastSeenAt: t,
      createdAt: t,
      updatedAt: t,
    };

    store.members[uid] = member;
    persistStore();
    void syncMemberRecordToSql(member);
    addAdminLog(member, 'signup', `${member.displayName} (@${member.username}) joined with phone number.`);
    broadcast('member:updated', publicMemberView(member));
    broadcast('admin:member', sanitizeAdminMemberView(member), (c) => c.isAdmin);

    const token = signSession({
      uid: member.uid,
      usernameLower: member.usernameLower,
      isAdmin: false,
      verifiedViaTelegram: false,
      iat: t,
    });
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      member: selfMemberView(member),
      isAdmin: false,
      verifiedViaTelegram: false,
    });
  });

  // 1d. Phone number + password login
  app.post('/api/auth/phone/login', (req: Request, res: Response) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const phoneNormalized = normalizePhoneNumber(rawPhone);
    if (!phoneNormalized || !password) {
      res.status(400).json({ error: 'Enter both your phone number and password.' });
      return;
    }

    if (!checkAuthRateLimit(`login:${ip}:${phoneNormalized}`, 15, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
      return;
    }

    const member = Object.values(store.members).find((m) => m.phoneNormalized === phoneNormalized);
    if (
      !member ||
      !member.passwordHash ||
      !member.passwordSalt ||
      !verifyPassword(password, member.passwordSalt, member.passwordHash)
    ) {
      res.status(401).json({ error: 'Incorrect phone number or password.' });
      return;
    }

    const t = nowMs();
    member.isOnline = true;
    member.lastSeenAt = t;
    member.updatedAt = t;
    persistStore();
    broadcast('member:updated', publicMemberView(member));
    broadcast('admin:member', sanitizeAdminMemberView(member), (c) => c.isAdmin);

    const token = signSession({
      uid: member.uid,
      usernameLower: member.usernameLower,
      isAdmin: false,
      verifiedViaTelegram: false,
      iat: t,
    });
    setSessionCookie(req, res, token);
    res.json({
      token,
      member: selfMemberView(member),
      isAdmin: false,
      verifiedViaTelegram: false,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractRequestToken(req);
    const session = verifySession(token);
    if (session && store.members[session.uid]) {
      const m = store.members[session.uid];
      m.isOnline = false;
      m.lastSeenAt = nowMs();
      persistStore();
      broadcast('presence:updated', { uid: m.uid, isOnline: false, lastSeenAt: m.lastSeenAt });
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // 2. Real-time SSE stream with instant online/offline presence & delivery receipts
  app.get('/api/stream', (req: Request, res: Response) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    const token = queryToken || extractRequestToken(req);
    const session = verifySession(token);
    if (!session || !store.members[session.uid]) {
      res.status(401).end();
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const uid = session.uid;
    const client: SseClient = { uid, isAdmin: session.isAdmin, res };
    sseClients.add(client);

    const existingTimer = offlineTimers.get(uid);
    if (existingTimer) {
      clearTimeout(existingTimer);
      offlineTimers.delete(uid);
    }

    let set = userSockets.get(uid);
    if (!set) {
      set = new Set();
      userSockets.set(uid, set);
    }
    const wasOffline = set.size === 0;
    set.add(client);

    if (wasOffline && store.members[uid]) {
      const t = nowMs();
      store.members[uid].isOnline = true;
      store.members[uid].lastSeenAt = t;
      broadcast('presence:updated', { uid, isOnline: true, lastSeenAt: t });
      broadcast('admin:member', sanitizeAdminMemberView(store.members[uid]), (c) => c.isAdmin);
    }
    markPendingMessagesDeliveredFor(uid);

    const ping = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(ping);
        sseClients.delete(client);
      }
    }, 22000);

    req.on('close', () => {
      clearInterval(ping);
      sseClients.delete(client);
      const userSet = userSockets.get(uid);
      if (userSet) {
        userSet.delete(client);
        if (userSet.size === 0) {
          userSockets.delete(uid);
          const timer = setTimeout(() => {
            offlineTimers.delete(uid);
            if (!isUserOnline(uid) && store.members[uid]) {
              const t = nowMs();
              store.members[uid].isOnline = false;
              store.members[uid].lastSeenAt = t;
              persistStore();
              broadcast('presence:updated', { uid, isOnline: false, lastSeenAt: t });
              broadcast('admin:member', sanitizeAdminMemberView(store.members[uid]), (c) => c.isAdmin);
            }
          }, 4000);
          offlineTimers.set(uid, timer);
        }
      }
    });
  });

  // 3. Members directory (online & offline searchable)
  app.get('/api/members', requireAuth, (req: AuthedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().replace(/^@+/, '').toLowerCase() : '';
    let list = Object.values(store.members);
    if (q) {
      list = list.filter(
        (m) =>
          m.usernameLower.includes(q) ||
          m.displayName.toLowerCase().includes(q) ||
          m.city.toLowerCase().includes(q) ||
          (m.vibe || '').toLowerCase().includes(q) ||
          m.interests.some((i) => i.toLowerCase().includes(q))
      );
    }
    const members = list.map(publicMemberView);
    res.json({
      members,
      totalCount: Object.keys(store.members).length,
      onlineCount: members.filter((m) => m.isOnline).length,
    });
  });

  // 4. Update own profile (validated age 18+, unique clean @username, vibe, real uploaded photo)
  app.post('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const member = store.members[req.session!.uid];
    const body = req.body as Partial<MemberRecord>;

    if (typeof body.displayName === 'string') {
      const cleanName = body.displayName.trim().slice(0, 60);
      if (cleanName.length >= 1) member.displayName = cleanName;
    }

    if (typeof body.username === 'string' && !req.session!.isAdmin) {
      const clean = sanitizeUsername(body.username);
      if (!USERNAME_RE.test(clean)) {
        res.status(400).json({ error: 'Username must be 3 to 24 letters, numbers, or underscores.' });
        return;
      }
      if (clean.toLowerCase() === ADMIN_USERNAME) {
        res.status(403).json({ error: 'That username is reserved.' });
        return;
      }
      const taken = Object.values(store.members).some(
        (m) => m.uid !== member.uid && m.usernameLower === clean.toLowerCase()
      );
      if (taken) {
        res.status(409).json({ error: `@${clean} is already taken.` });
        return;
      }
      member.username = clean;
      member.usernameLower = clean.toLowerCase();
    }

    if (body.age !== undefined) {
      const parsedAge = Number(body.age);
      if (!Number.isInteger(parsedAge) || parsedAge < 18 || parsedAge > 120) {
        res.status(400).json({ error: 'Age must be 18 or older.' });
        return;
      }
      member.age = parsedAge;
    }

    if (typeof body.bio === 'string') member.bio = body.bio.trim().slice(0, 280);
    if (typeof body.vibe === 'string') member.vibe = body.vibe.trim().slice(0, 40);
    if (typeof body.city === 'string') member.city = body.city.trim().slice(0, 80);
    if (typeof body.avatarUrl === 'string') {
      const trimmed = body.avatarUrl.trim().slice(0, 500);
      if (
        !trimmed ||
        trimmed.startsWith('https://') ||
        trimmed.startsWith('/api/uploads/')
      ) {
        member.avatarUrl = trimmed;
      }
    }
    if (Array.isArray(body.interests)) {
      member.interests = body.interests
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().slice(0, 30))
        .filter(Boolean)
        .slice(0, 8);
    }
    if (typeof body.shareLocation === 'boolean') member.shareLocation = body.shareLocation;
    if (typeof body.notificationsEnabled === 'boolean') member.notificationsEnabled = body.notificationsEnabled;
    if (typeof body.notificationSound === 'boolean') member.notificationSound = body.notificationSound;

    member.updatedAt = nowMs();
    member.lastSeenAt = nowMs();
    persistStore();
    addAdminLog(member, 'profile_update', `@${member.username} updated their profile (age ${member.age}).`);
    broadcast('member:updated', publicMemberView(member));
    broadcast('admin:member', sanitizeAdminMemberView(member), (c) => c.isAdmin);
    res.json({ member: selfMemberView(member) });
  });

  // 5. Real-time GPS coordinates update
  app.post('/api/location', requireAuth, (req: AuthedRequest, res: Response) => {
    const member = store.members[req.session!.uid];
    const body = req.body as { lat?: number; lng?: number; accuracyMeters?: number; shareLocation?: boolean };
    if (typeof body.shareLocation === 'boolean') {
      member.shareLocation = body.shareLocation;
    }
    if (typeof body.lat === 'number' && typeof body.lng === 'number') {
      if (body.lat < -90 || body.lat > 90 || body.lng < -180 || body.lng > 180) {
        res.status(400).json({ error: 'Invalid location coordinates.' });
        return;
      }
      member.lat = body.lat;
      member.lng = body.lng;
      member.accuracyMeters = Math.max(0, Math.min(100000, Math.round(body.accuracyMeters || 0)));
    }
    member.isOnline = true;
    member.lastSeenAt = nowMs();
    member.updatedAt = nowMs();
    persistStore();
    broadcast('member:updated', publicMemberView(member));
    broadcast('admin:member', sanitizeAdminMemberView(member), (c) => c.isAdmin);
    res.json({ member: selfMemberView(member) });
  });

  // 6. Likes & Sparks
  app.get('/api/interactions', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.session!.uid;
    res.json({
      likedUids: store.likes.filter((l) => l.fromUid === uid).map((l) => l.toUid),
      likedByUids: store.likes.filter((l) => l.toUid === uid).map((l) => l.fromUid),
      sparks: store.sparks.filter((s) => s.toUid === uid || s.fromUid === uid).slice(0, 60),
      matches: store.matches.filter((m) => m.toUid === uid || m.fromUid === uid),
    });
  });

  app.post('/api/likes/toggle', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = store.members[req.session!.uid];
    const toUid = typeof req.body?.toUid === 'string' ? req.body.toUid : '';
    const peer = store.members[toUid];
    if (!peer || toUid === me.uid) {
      res.status(400).json({ error: 'Select a valid member.' });
      return;
    }

    const existingIdx = store.likes.findIndex((l) => l.fromUid === me.uid && l.toUid === toUid);
    let liked = false;
    if (existingIdx >= 0) {
      store.likes.splice(existingIdx, 1);
    } else {
      store.likes.push({ id: makeId('lk'), fromUid: me.uid, toUid, createdAt: nowMs() });
      liked = true;
      addNotification({
        recipientUid: toUid,
        senderUid: me.uid,
        senderUsername: me.username,
        senderDisplayName: me.displayName,
        senderAvatarUrl: me.avatarUrl,
        type: 'like',
        title: `${me.displayName} liked your profile`,
        body: `Say hello to @${me.username} on Benue Connect.`,
        targetTab: 'sparks',
        targetId: me.uid,
      });
      addAdminLog(me, 'like', `@${me.username} liked @${peer.username}.`);
    }
    persistStore();
    res.json({ liked, toUid });
  });

  app.post('/api/sparks', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = store.members[req.session!.uid];
    const toUid = typeof req.body?.toUid === 'string' ? req.body.toUid : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 160) : '';
    const peer = store.members[toUid];
    if (!peer || toUid === me.uid) {
      res.status(400).json({ error: 'Select a valid member.' });
      return;
    }
    const spark: SparkRecord = {
      id: makeId('spk'),
      fromUid: me.uid,
      toUid,
      fromUsername: me.username,
      fromDisplayName: me.displayName,
      fromAvatarUrl: me.avatarUrl,
      fromAge: me.age,
      toUsername: peer.username,
      toDisplayName: peer.displayName,
      note,
      createdAt: nowMs(),
    };
    store.sparks.unshift(spark);
    if (store.sparks.length > 500) store.sparks = store.sparks.slice(0, 500);
    persistStore();

    addNotification({
      recipientUid: toUid,
      senderUid: me.uid,
      senderUsername: me.username,
      senderDisplayName: me.displayName,
      senderAvatarUrl: me.avatarUrl,
      type: 'spark',
      title: `New spark from ${me.displayName}`,
      body: note || `@${me.username} sent you a spark!`,
      targetTab: 'sparks',
      targetId: spark.id,
    });
    addAdminLog(me, 'spark', `@${me.username} sent a spark to @${peer.username}.`);
    broadcast('spark:created', spark, (c) => c.uid === toUid || c.uid === me.uid);
    res.json({ spark });
  });

  // 7. Real-Time Private Chats with Photo Sharing, Typing & Delivery/Read Receipts
  app.get('/api/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    purgeExpired();
    const uid = req.session!.uid;
    const convMap = new Map<
      string,
      {
        peerUid: string;
        lastMessageAt: number;
        lastText: string;
        lastImageUrl?: string;
        lastSenderUid: string;
        lastStatus: MessageStatus;
        unreadCount: number;
        expiresAt: number;
      }
    >();

    for (const msg of store.messages) {
      if (msg.senderUid !== uid && msg.recipientUid !== uid) continue;
      const peerUid = msg.senderUid === uid ? msg.recipientUid : msg.senderUid;
      const prev = convMap.get(peerUid);
      const isUnread = msg.recipientUid === uid && msg.status !== 'read';
      if (!prev) {
        convMap.set(peerUid, {
          peerUid,
          lastMessageAt: msg.createdAt,
          lastText: decryptText(msg),
          lastImageUrl: msg.imageUrl,
          lastSenderUid: msg.senderUid,
          lastStatus: msg.status,
          unreadCount: isUnread ? 1 : 0,
          expiresAt: msg.expiresAt,
        });
      } else {
        if (isUnread) prev.unreadCount += 1;
        if (msg.createdAt > prev.lastMessageAt) {
          prev.lastMessageAt = msg.createdAt;
          prev.lastText = decryptText(msg);
          prev.lastImageUrl = msg.imageUrl;
          prev.lastSenderUid = msg.senderUid;
          prev.lastStatus = msg.status;
          prev.expiresAt = msg.expiresAt;
        }
      }
    }

    const conversations = Array.from(convMap.values()).sort(
      (a, b) => b.lastMessageAt - a.lastMessageAt
    );
    res.json({ conversations });
  });

  app.get('/api/conversations/:peerUid/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    purgeExpired();
    const uid = req.session!.uid;
    const peerUid = req.params.peerUid;
    const convId = getConvId(uid, peerUid);
    const messages = store.messages
      .filter((m) => m.convId === convId)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map(messageViewOf);
    res.json({ messages });
  });

  app.post('/api/conversations/:peerUid/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    purgeExpired();
    const me = store.members[req.session!.uid];
    const peerUid = req.params.peerUid;
    const peer = store.members[peerUid];
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
    const rawImg = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const imageUrl =
      rawImg && rawImg.startsWith('/api/uploads/') && SAFE_UPLOAD_FILE_RE.test(rawImg.slice('/api/uploads/'.length))
        ? rawImg
        : undefined;

    if (!peer || (!text && !imageUrl) || peerUid === me.uid) {
      res.status(400).json({ error: 'Write a message or attach a photo.' });
      return;
    }

    const convId = getConvId(me.uid, peerUid);
    const enc = text ? encryptText(text) : { ciphertext: '', iv: '', authTag: '' };
    const createdAt = nowMs();
    const expiresAt = createdAt + RETENTION_MS;
    const peerOnline = isUserOnline(peerUid);

    const rec: EncryptedMessageRecord = {
      id: makeId('msg'),
      convId,
      senderUid: me.uid,
      recipientUid: peerUid,
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      authTag: enc.authTag,
      imageUrl,
      status: peerOnline ? 'delivered' : 'sent',
      deliveredAt: peerOnline ? createdAt : undefined,
      createdAt,
      expiresAt,
    };
    store.messages.push(rec);
    persistStore();

    const messageView = messageViewOf(rec);

    addNotification({
      recipientUid: peerUid,
      senderUid: me.uid,
      senderUsername: me.username,
      senderDisplayName: me.displayName,
      senderAvatarUrl: me.avatarUrl,
      type: 'message',
      title: `Message from ${me.displayName}`,
      body: imageUrl ? (text ? `Photo: ${text.slice(0, 80)}` : 'Sent you a photo.') : 'Sent you a private message.',
      targetTab: 'chats',
      targetId: me.uid,
    });
    addAdminLog(me, 'message', `@${me.username} sent a ${imageUrl ? 'photo' : 'message'} to @${peer.username}.`);
    broadcast('message:created', messageView, (c) => c.uid === me.uid || c.uid === peerUid);
    res.json({ message: messageView });
  });

  app.post('/api/conversations/:peerUid/typing', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.session!.uid;
    const peerUid = req.params.peerUid;
    const typing = Boolean(req.body?.typing);
    broadcast(
      'typing:updated',
      { fromUid: uid, toUid: peerUid, typing },
      (c) => c.uid === peerUid
    );
    res.json({ ok: true });
  });

  app.post('/api/conversations/:peerUid/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.session!.uid;
    const peerUid = req.params.peerUid;
    const t = nowMs();
    const readIds: string[] = [];
    for (const msg of store.messages) {
      if (msg.senderUid === peerUid && msg.recipientUid === uid && msg.status !== 'read') {
        msg.status = 'read';
        msg.deliveredAt = msg.deliveredAt || t;
        msg.readAt = t;
        readIds.push(msg.id);
      }
    }
    if (readIds.length > 0) {
      persistStore();
      broadcast(
        'message:receipt',
        { peerUid: uid, messageIds: readIds, status: 'read', at: t },
        (c) => c.uid === peerUid
      );
    }
    res.json({ ok: true, readCount: readIds.length });
  });

  // 8. Instant Alerts
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    purgeExpired();
    const uid = req.session!.uid;
    res.json({
      notifications: store.notifications.filter((n) => n.recipientUid === uid).slice(0, 40),
    });
  });

  app.post('/api/notifications/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.session!.uid;
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    for (const n of store.notifications) {
      if (n.recipientUid === uid && (!id || n.id === id)) {
        n.read = true;
      }
    }
    persistStore();
    res.json({ ok: true });
  });

  // 9. Private t.me/simeonfitness Admin Monitor (strictly enforced server-side)
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const members = Object.values(store.members)
      .map((m) => sanitizeAdminMemberView(m))
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({
      members,
      logs: store.adminLogs.slice(0, 120),
      stats: {
        totalMembers: members.length,
        onlineNow: members.filter((m) => m.isOnline).length,
        sharingLocation: members.filter((m) => m.shareLocation && typeof m.lat === 'number').length,
        totalSparks: store.sparks.length,
        activeMessages: store.messages.length,
      },
    });
  });

  // Unknown API routes return clean JSON 404 instead of HTML
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 still injects transport.connect() into /@vite/client even when hmr/ws
    // are disabled in middleware mode, causing an unhandled WebSocket error in the iframe.
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled in middleware mode */'
        );
        res.type('application/javascript').set('Cache-Control', 'no-store').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        etag: true,
        maxAge: '1y',
        immutable: true,
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('manifest.json') ||
            filePath.endsWith('firebase-messaging-sw.js')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Benue Connect server listening on http://localhost:${PORT}`);
  });
}

void startServer();
