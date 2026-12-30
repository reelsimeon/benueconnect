import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ADMIN_USERNAME = 'simeonfitness';
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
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

interface MemberRecord {
  uid: string;
  telegramId?: number;
  username: string;
  usernameLower: string;
  displayName: string;
  age: number;
  bio: string;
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
    return 'Message unavailable.';
  }
}

function createInitialStore(): StoreShape {
  const t = nowMs();
  const simeon: MemberRecord = {
    uid: 'tg_simeon_admin',
    username: 'simeonfitness',
    usernameLower: 'simeonfitness',
    displayName: 'Simeon',
    age: 26,
    bio: 'Fitness coach in Makurdi. Building Benue Connect for genuine local connections.',
    avatarUrl: '/src/assets/images/avatar_simeon_1798588454731.jpg',
    city: 'High Level, Makurdi',
    interests: ['Fitness', 'Music', 'Travel', 'Coffee'],
    verified: true,
    verifiedVia: 'Telegram Mini App',
    isOnline: true,
    shareLocation: true,
    lat: 7.7337,
    lng: 8.5214,
    accuracyMeters: 18,
    notificationsEnabled: true,
    notificationSound: true,
    lastSeenAt: t,
    createdAt: t - 86400000 * 5,
    updatedAt: t,
  };

  return {
    members: { [simeon.uid]: simeon },
    likes: [],
    sparks: [],
    matches: [],
    messages: [],
    notifications: [],
    adminLogs: [
      {
        id: makeId('log'),
        actorUid: simeon.uid,
        actorUsername: simeon.username,
        eventType: 'signup',
        summary: 'Simeon (@simeonfitness) initialized Benue Connect.',
        createdAt: t - 86400000 * 5,
      },
    ],
  };
}

let store: StoreShape = createInitialStore();

function loadStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreShape;
      if (parsed && parsed.members) {
        store = {
          members: parsed.members || {},
          likes: Array.isArray(parsed.likes) ? parsed.likes : [],
          sparks: Array.isArray(parsed.sparks) ? parsed.sparks : [],
          matches: Array.isArray(parsed.matches) ? parsed.matches : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          adminLogs: Array.isArray(parsed.adminLogs) ? parsed.adminLogs : [],
        };
      }
    } else {
      persistStore();
    }
  } catch (err) {
    console.warn('Could not load existing store, starting fresh:', err);
  }
}

function persistStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const safeTarget = path.resolve(DB_PATH);
    if (!safeTarget.startsWith(DATA_DIR + path.sep)) return;
    const tmp = path.resolve(DATA_DIR, '.benue-connect.tmp');
    fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
    fs.renameSync(tmp, safeTarget);
  } catch (err) {
    console.warn('Persist warning:', err);
  }
}

function purgeExpired(): boolean {
  const cutoff = nowMs();
  const prevMsg = store.messages.length;
  const prevNotif = store.notifications.length;
  store.messages = store.messages.filter((m) => m.expiresAt > cutoff);
  store.notifications = store.notifications.filter((n) => n.expiresAt > cutoff);
  const changed = store.messages.length !== prevMsg || store.notifications.length !== prevNotif;
  if (changed) persistStore();
  return changed;
}

loadStore();
purgeExpired();
setInterval(() => {
  purgeExpired();
}, 60 * 60 * 1000);

// --- SSE Real-Time Broadcaster ---
interface SseClient {
  uid: string;
  isAdmin: boolean;
  res: Response;
}
const sseClients = new Set<SseClient>();

function broadcast(event: string, data: unknown, predicate?: (c: SseClient) => boolean): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    if (predicate && !predicate(client)) continue;
    try {
      client.res.write(payload);
    } catch {
      sseClients.delete(client);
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

// --- Session Tokens ---
interface SessionPayload {
  uid: string;
  usernameLower: string;
  isAdmin: boolean;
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

// --- Telegram initData Cryptographic Verification ---
interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

function verifyTelegramInitData(initData: string): TelegramUser | null {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!initData || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const receivedHash = params.get('hash');
    if (!receivedHash) return null;
    params.delete('hash');

    const sorted = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto.createHmac('sha256', secretKey).update(sorted).digest('hex');

    const a = Buffer.from(receivedHash, 'hex');
    const b = Buffer.from(computedHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const userStr = params.get('user');
    if (!userStr) return null;
    return JSON.parse(userStr) as TelegramUser;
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
    avatarUrl: m.avatarUrl,
    city: m.city,
    interests: m.interests,
    verified: m.verified,
    verifiedVia: m.verifiedVia,
    isOnline: m.isOnline,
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
    notificationsEnabled: m.notificationsEnabled,
    notificationSound: m.notificationSound,
  };
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const session = verifySession(token);
  if (!session || !store.members[session.uid]) {
    res.status(401).json({ error: 'Session expired. Please reopen the app.' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.session || !req.session.isAdmin || req.session.usernameLower !== ADMIN_USERNAME) {
    res.status(403).json({ error: 'Access restricted.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // 1. Telegram Mini App auto-authentication (with silent desktop preview fallback)
  app.post('/api/auth/telegram', (req: Request, res: Response) => {
    const body = req.body as { initData?: string; previewUser?: TelegramUser; previewRole?: string };
    const initData = typeof body?.initData === 'string' ? body.initData : '';
    const botTokenConfigured = Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim());

    let tgUser: TelegramUser | null = null;
    let verifiedMode = false;

    if (initData) {
      if (botTokenConfigured) {
        tgUser = verifyTelegramInitData(initData);
        verifiedMode = Boolean(tgUser);
      } else {
        // Parse unverified initData only when TELEGRAM_BOT_TOKEN is not yet configured in preview
        try {
          const parsed = new URLSearchParams(initData).get('user');
          if (parsed) tgUser = JSON.parse(parsed) as TelegramUser;
        } catch {
          tgUser = null;
        }
      }
    }

    // Silent preview fallback ONLY when opened outside Telegram
    if (!tgUser) {
      const uid =
        body?.previewRole === 'member' ? 'tg_guest_preview' : 'tg_simeon_admin';
      let member = store.members[uid];
      if (!member) {
        const t = nowMs();
        member = {
          uid,
          username: body?.previewRole === 'member' ? 'terna_benue' : 'simeonfitness',
          usernameLower: body?.previewRole === 'member' ? 'terna_benue' : 'simeonfitness',
          displayName: body?.previewRole === 'member' ? 'Terna' : 'Simeon',
          age: body?.previewRole === 'member' ? 24 : 26,
          bio:
            body?.previewRole === 'member'
              ? 'Love music, good food, and meeting genuine people around town.'
              : 'Fitness coach in Makurdi. Building Benue Connect for genuine local connections.',
          avatarUrl:
            body?.previewRole === 'member'
              ? ''
              : '/src/assets/images/avatar_simeon_1798588454731.jpg',
          city: body?.previewRole === 'member' ? 'Wadata, Makurdi' : 'High Level, Makurdi',
          interests: ['Music', 'Foodie', 'Coffee'],
          verified: true,
          verifiedVia: 'Preview Mode',
          isOnline: true,
          shareLocation: false,
          notificationsEnabled: true,
          notificationSound: true,
          lastSeenAt: t,
          createdAt: t,
          updatedAt: t,
        };
        store.members[uid] = member;
        addAdminLog(member, 'signup', `${member.displayName} (@${member.username}) joined.`);
      } else {
        member.isOnline = true;
        member.lastSeenAt = nowMs();
        member.updatedAt = nowMs();
      }
      persistStore();
      const isAdmin = member.usernameLower === ADMIN_USERNAME;
      const token = signSession({ uid: member.uid, usernameLower: member.usernameLower, isAdmin, iat: nowMs() });
      res.json({ token, member: selfMemberView(member), isAdmin, mode: 'preview', verifiedViaTelegram: false });
      return;
    }

    const uid = `tg_${tgUser.id}`;
    let member = store.members[uid];
    const t = nowMs();
    if (!member) {
      const candidate = sanitizeUsername(tgUser.username || `${tgUser.first_name}_${tgUser.id.toString().slice(-3)}`);
      const uniqueLower = candidate.toLowerCase();
      const collision = Object.values(store.members).some((m) => m.usernameLower === uniqueLower);
      const finalHandle =
        uniqueLower === ADMIN_USERNAME && !verifiedMode
          ? `member_${tgUser.id.toString().slice(-5)}`
          : collision
            ? `${candidate.slice(0, 18)}_${tgUser.id.toString().slice(-4)}`
            : candidate.length >= 3
              ? candidate
              : `user_${tgUser.id.toString().slice(-5)}`;

      const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim().slice(0, 60) || 'Member';
      member = {
        uid,
        telegramId: tgUser.id,
        username: finalHandle,
        usernameLower: finalHandle.toLowerCase(),
        displayName: fullName,
        age: 18,
        bio: '',
        avatarUrl: typeof tgUser.photo_url === 'string' && tgUser.photo_url.startsWith('https://') ? tgUser.photo_url : '',
        city: '',
        interests: [],
        verified: true,
        verifiedVia: 'Telegram Mini App',
        isOnline: true,
        shareLocation: false,
        notificationsEnabled: true,
        notificationSound: true,
        lastSeenAt: t,
        createdAt: t,
        updatedAt: t,
      };
      store.members[uid] = member;
      addAdminLog(member, 'signup', `${member.displayName} (@${member.username}) joined via Telegram.`);
      broadcast('member:updated', publicMemberView(member));
      broadcast('admin:member', member, (c) => c.isAdmin);
    } else {
      member.isOnline = true;
      member.lastSeenAt = t;
      member.updatedAt = t;
      if (typeof tgUser.photo_url === 'string' && tgUser.photo_url.startsWith('https://') && !member.avatarUrl) {
        member.avatarUrl = tgUser.photo_url;
      }
      persistStore();
      broadcast('member:updated', publicMemberView(member));
      broadcast('admin:member', member, (c) => c.isAdmin);
    }

    const isAdmin = member.usernameLower === ADMIN_USERNAME;
    const token = signSession({ uid: member.uid, usernameLower: member.usernameLower, isAdmin, iat: t });
    res.json({
      token,
      member: selfMemberView(member),
      isAdmin,
      mode: 'telegram',
      verifiedViaTelegram: verifiedMode,
    });
  });

  // 2. Real-time SSE stream
  app.get('/api/stream', (req: Request, res: Response) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const session = verifySession(token);
    if (!session || !store.members[session.uid]) {
      res.status(401).end();
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client: SseClient = { uid: session.uid, isAdmin: session.isAdmin, res };
    sseClients.add(client);

    const ping = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(ping);
        sseClients.delete(client);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(ping);
      sseClients.delete(client);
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
          m.interests.some((i) => i.toLowerCase().includes(q))
      );
    }
    res.json({
      members: list.map(publicMemberView),
      totalCount: Object.keys(store.members).length,
      onlineCount: Object.values(store.members).filter((m) => m.isOnline).length,
    });
  });

  // 4. Update own profile (validated age 18+, unique clean @username)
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
    if (typeof body.city === 'string') member.city = body.city.trim().slice(0, 80);
    if (typeof body.avatarUrl === 'string') {
      const trimmed = body.avatarUrl.trim().slice(0, 500);
      if (!trimmed || trimmed.startsWith('https://') || trimmed.startsWith('/src/assets/')) {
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
    broadcast('admin:member', member, (c) => c.isAdmin);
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
    broadcast('admin:member', member, (c) => c.isAdmin);
    res.json({ member: publicMemberView(member) });
  });

  // 6. Likes, Sparks & Matches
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

  // 7. Private Chats (30-day automatic retention + encrypted storage)
  app.get('/api/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    purgeExpired();
    const uid = req.session!.uid;
    const convMap = new Map<string, { peerUid: string; lastMessageAt: number; lastText: string; expiresAt: number }>();

    for (const msg of store.messages) {
      if (msg.senderUid !== uid && msg.recipientUid !== uid) continue;
      const peerUid = msg.senderUid === uid ? msg.recipientUid : msg.senderUid;
      const prev = convMap.get(peerUid);
      if (!prev || msg.createdAt > prev.lastMessageAt) {
        convMap.set(peerUid, {
          peerUid,
          lastMessageAt: msg.createdAt,
          lastText: decryptText(msg),
          expiresAt: msg.expiresAt,
        });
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
      .map((m) => ({
        id: m.id,
        senderUid: m.senderUid,
        recipientUid: m.recipientUid,
        text: decryptText(m),
        createdAt: m.createdAt,
        expiresAt: m.expiresAt,
      }));
    res.json({ messages });
  });

  app.post('/api/conversations/:peerUid/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    purgeExpired();
    const me = store.members[req.session!.uid];
    const peerUid = req.params.peerUid;
    const peer = store.members[peerUid];
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
    if (!peer || !text || peerUid === me.uid) {
      res.status(400).json({ error: 'Write a message first.' });
      return;
    }

    const convId = getConvId(me.uid, peerUid);
    const enc = encryptText(text);
    const createdAt = nowMs();
    const expiresAt = createdAt + RETENTION_MS;
    const rec: EncryptedMessageRecord = {
      id: makeId('msg'),
      convId,
      senderUid: me.uid,
      recipientUid: peerUid,
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      authTag: enc.authTag,
      createdAt,
      expiresAt,
    };
    store.messages.push(rec);
    persistStore();

    const messageView = {
      id: rec.id,
      senderUid: me.uid,
      recipientUid: peerUid,
      text,
      createdAt,
      expiresAt,
    };

    addNotification({
      recipientUid: peerUid,
      senderUid: me.uid,
      senderUsername: me.username,
      senderDisplayName: me.displayName,
      senderAvatarUrl: me.avatarUrl,
      type: 'message',
      title: `Message from ${me.displayName}`,
      body: 'Sent you a private message.',
      targetTab: 'chats',
      targetId: me.uid,
    });
    addAdminLog(me, 'message', `@${me.username} messaged @${peer.username}.`);
    broadcast('message:created', messageView, (c) => c.uid === me.uid || c.uid === peerUid);
    res.json({ message: messageView });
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

  // 9. Private @simeonfitness Admin Monitor (strictly enforced server-side)
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const members = Object.values(store.members).sort((a, b) => b.createdAt - a.createdAt);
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

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Benue Connect server listening on http://localhost:${PORT}`);
  });
}

void startServer();
