import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  dmConversationId,
  generateRecoveryPassphrase,
  hashSecret,
  isValidId,
  isValidUsername,
  normalizePassphrase,
  safeResolveInDir,
  signSessionToken,
  verifySecret,
  verifySessionToken,
} from './server/security.ts';
import { AVATARS_DIR, store, VOICE_DIR } from './server/store.ts';
import type { MessageRecord, PublicUser, UserRecord } from './server/types.ts';
import { wsHub } from './server/wsHub.ts';
import { createZipBuffer, type ZipEntryInput } from './server/zipBuilder.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // Electron file:// / curl / native Android HTTP
  if (origin === 'null') return true; // Electron file:// origin
  const allowedExact = new Set(
    [
      process.env.APP_URL,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost',
      'https://localhost',
      'capacitor://localhost',
    ].filter(Boolean) as string[]
  );
  if (allowedExact.has(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.run\.app$/i.test(origin)) return true;
  return false;
}

interface AuthedRequest extends express.Request {
  currentUser?: UserRecord;
}

function requireAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (typeof req.query.token === 'string') {
    token = req.query.token.trim();
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const user = store.findUserById(payload.uid);
  if (!user) {
    res.status(401).json({ error: 'Account not found' });
    return;
  }

  req.currentUser = user;
  next();
}

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.png';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed for avatars'));
    }
  },
});

const voiceUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, VOICE_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ['.webm', '.ogg', '.mp4', '.m4a', '.wav', '.mp3'].includes(ext) ? ext : '.webm';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('audio/') || file.mimetype === 'video/webm') {
      cb(null, true);
    } else {
      cb(new Error('Only audio files are allowed for voice messages'));
    }
  },
});

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      credentials: false,
      allowedHeaders: ['Content-Type', 'Authorization'],
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ChatConnect', timestamp: Date.now() });
  });

  // Download complete cross-platform project + Windows/Android build scripts as .zip
  app.get('/api/download/kit', (req, res) => {
    const rootDir = process.cwd();
    const backendUrlParam =
      typeof req.query.backendUrl === 'string' ? req.query.backendUrl.trim().replace(/\/+$/, '') : '';
    let validatedBackendUrl = '';
    if (backendUrlParam) {
      try {
        const parsed = new URL(backendUrlParam);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          validatedBackendUrl = parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname);
        }
      } catch {
        // Ignore invalid URL override
      }
    }

    const excludedDirs = new Set([
      'node_modules',
      'dist',
      'data',
      'uploads',
      'release',
      '.git',
      '.aistudio',
    ]);
    const excludedRelPaths = new Set([
      '.env',
      'public/assets/aistudio',
      'android/keystore.properties',
    ]);

    const entries: ZipEntryInput[] = [];
    const walk = (dir: string, relBase: string) => {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        const rel = relBase ? `${relBase}/${item.name}` : item.name;
        if (excludedDirs.has(item.name) || excludedRelPaths.has(rel)) continue;
        if (item.name.endsWith('.jks') || item.name.endsWith('.keystore') || item.name.startsWith('.env.')) {
          continue;
        }
        const fullPath = path.join(dir, item.name);
        if (item.isDirectory()) {
          walk(fullPath, rel);
        } else if (item.isFile()) {
          if (rel === 'app.config.json' && validatedBackendUrl) {
            try {
              const cfg = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as Record<string, unknown>;
              cfg.defaultBackendUrl = validatedBackendUrl;
              entries.push({
                name: rel,
                data: Buffer.from(JSON.stringify(cfg, null, 2) + '\n', 'utf8'),
              });
              continue;
            } catch {
              // Fallback to raw file
            }
          }
          entries.push({ name: rel, data: fs.readFileSync(fullPath) });
        }
      }
    };

    walk(rootDir, '');
    const zipBuffer = createZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ChatConnect-BuildKit.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  });

  // Registration (Username, Display Name, Password -> App generates Secret Recovery Passphrase)
  app.post('/api/auth/register', (req, res) => {
    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const displayNameRaw = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const passwordRaw = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidUsername(usernameRaw)) {
      res.status(400).json({
        error: 'Username must be 3-24 characters using letters, numbers, or underscores.',
      });
      return;
    }
    if (displayNameRaw.length < 1 || displayNameRaw.length > 48) {
      res.status(400).json({ error: 'Display name must be between 1 and 48 characters.' });
      return;
    }
    if (passwordRaw.length < 8 || passwordRaw.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (store.findUserByUsername(usernameRaw)) {
      res.status(409).json({ error: 'This username is already taken.' });
      return;
    }

    const recoveryPassphrase = generateRecoveryPassphrase();
    const now = Date.now();
    const user: UserRecord = {
      id: `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      username: usernameRaw,
      usernameLower: usernameRaw.toLowerCase(),
      displayName: displayNameRaw,
      passwordHash: hashSecret(passwordRaw),
      passphraseHash: hashSecret(normalizePassphrase(recoveryPassphrase)),
      avatarUrl: null,
      bio: '',
      statusMessage: 'Available',
      friendIds: [],
      blockedIds: [],
      createdAt: now,
      lastSeenAt: now,
    };

    store.createUser(user);
    const token = signSessionToken(user.id, user.username);

    res.status(201).json({
      token,
      user: store.toPublicUser(user, true),
      blockedIds: user.blockedIds,
      recoveryPassphrase,
    });
  });

  // Login (Username + Password)
  app.post('/api/auth/login', (req, res) => {
    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const passwordRaw = typeof req.body?.password === 'string' ? req.body.password : '';

    const user = store.findUserByUsername(usernameRaw);
    if (!user || !verifySecret(passwordRaw, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    store.updateUser(user.id, (u) => {
      u.lastSeenAt = Date.now();
    });

    const token = signSessionToken(user.id, user.username);
    res.json({
      token,
      user: store.toPublicUser(user, true),
      blockedIds: user.blockedIds,
    });
  });

  // Account Recovery (Username + Secret Recovery Passphrase + New Password)
  app.post('/api/auth/recover', (req, res) => {
    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const passphraseRaw =
      typeof req.body?.recoveryPassphrase === 'string' ? req.body.recoveryPassphrase : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const user = store.findUserByUsername(usernameRaw);
    if (!user || !verifySecret(normalizePassphrase(passphraseRaw), user.passphraseHash)) {
      res.status(401).json({ error: 'Username or recovery passphrase is incorrect.' });
      return;
    }

    const newPassphrase = generateRecoveryPassphrase();
    store.updateUser(user.id, (u) => {
      u.passwordHash = hashSecret(newPassword);
      u.passphraseHash = hashSecret(normalizePassphrase(newPassphrase));
      u.lastSeenAt = Date.now();
    });

    const token = signSessionToken(user.id, user.username);
    res.json({
      token,
      user: store.toPublicUser(user, true),
      blockedIds: user.blockedIds,
      newRecoveryPassphrase: newPassphrase,
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    res.json({
      user: store.toPublicUser(me, wsHub.isOnline(me.id)),
      blockedIds: me.blockedIds,
    });
  });

  app.patch('/api/users/me', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : me.displayName;
    const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 160) : me.bio;
    const statusMessage =
      typeof req.body?.statusMessage === 'string'
        ? req.body.statusMessage.trim().slice(0, 60)
        : me.statusMessage;

    if (displayName.length < 1 || displayName.length > 48) {
      res.status(400).json({ error: 'Display name must be between 1 and 48 characters.' });
      return;
    }

    const updated = store.updateUser(me.id, (u) => {
      u.displayName = displayName;
      u.bio = bio;
      u.statusMessage = statusMessage || 'Available';
    });

    res.json({ user: store.toPublicUser(updated!, wsHub.isOnline(me.id)) });
  });

  app.post('/api/users/me/avatar', requireAuth, avatarUpload.single('avatar'), (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    if (!req.file) {
      res.status(400).json({ error: 'No image file uploaded.' });
      return;
    }
    const avatarUrl = `/api/uploads/avatars/${req.file.filename}`;
    const updated = store.updateUser(me.id, (u) => {
      u.avatarUrl = avatarUrl;
    });
    res.json({ user: store.toPublicUser(updated!, wsHub.isOnline(me.id)) });
  });

  app.get('/api/users/search', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const results = store.searchUsers(q, me.id).map((u) => ({
      ...store.toPublicUser(u, wsHub.isOnline(u.id)),
      isFriend: me.friendIds.includes(u.id),
      hasPendingRequest: Boolean(store.findPendingFriendRequestBetween(me.id, u.id)),
    }));
    res.json({ users: results });
  });

  app.get('/api/friends', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const friends: PublicUser[] = me.friendIds
      .map((id) => store.findUserById(id))
      .filter((u): u is UserRecord => Boolean(u && !store.isBlockedEitherWay(me.id, u.id)))
      .map((u) => store.toPublicUser(u, wsHub.isOnline(u.id)));

    const requests = store.getFriendRequestsForUser(me.id).map((r) => {
      const otherId = r.fromUserId === me.id ? r.toUserId : r.fromUserId;
      const otherUser = store.findUserById(otherId);
      return {
        ...r,
        direction: r.fromUserId === me.id ? 'outgoing' : 'incoming',
        user: otherUser ? store.toPublicUser(otherUser, wsHub.isOnline(otherUser.id)) : null,
      };
    });

    const blockedUsers = me.blockedIds
      .map((id) => store.findUserById(id))
      .filter((u): u is UserRecord => Boolean(u))
      .map((u) => store.toPublicUser(u, false));

    res.json({ friends, requests, blockedUsers });
  });

  app.post('/api/friends/request', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';

    const target = userId
      ? store.findUserById(userId)
      : username
        ? store.findUserByUsername(username)
        : undefined;

    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.id === me.id) {
      res.status(400).json({ error: 'You cannot add yourself as a friend.' });
      return;
    }
    if (store.isBlockedEitherWay(me.id, target.id)) {
      res.status(403).json({ error: 'Cannot send a friend request to this user.' });
      return;
    }
    if (me.friendIds.includes(target.id)) {
      res.status(409).json({ error: 'You are already friends with this user.' });
      return;
    }
    if (store.findPendingFriendRequestBetween(me.id, target.id)) {
      res.status(409).json({ error: 'A friend request is already pending.' });
      return;
    }

    const requestRecord = store.createFriendRequest({
      id: `fr_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      fromUserId: me.id,
      toUserId: target.id,
      status: 'pending',
      createdAt: Date.now(),
    });

    wsHub.sendToUser(target.id, {
      type: 'friend:request',
      request: {
        ...requestRecord,
        direction: 'incoming',
        user: store.toPublicUser(me, true),
      },
    });

    res.status(201).json({ request: requestRecord });
  });

  app.post('/api/friends/respond', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
    const action = req.body?.action === 'accept' ? 'accepted' : 'declined';

    const existingReq = store.findFriendRequestById(requestId);
    if (!existingReq || existingReq.toUserId !== me.id || existingReq.status !== 'pending') {
      res.status(404).json({ error: 'Pending friend request not found.' });
      return;
    }

    const updated = store.updateFriendRequest(requestId, action);
    wsHub.sendToUser(existingReq.fromUserId, {
      type: 'friend:updated',
      requestId,
      status: action,
      user: store.toPublicUser(me, true),
    });

    res.json({ request: updated });
  });

  app.delete('/api/friends/:friendId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const friendId = String(req.params.friendId || '');
    if (!isValidId(friendId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    store.removeFriendship(me.id, friendId);
    wsHub.sendToUser(friendId, { type: 'friend:removed', userId: me.id });
    res.json({ ok: true });
  });

  app.post('/api/users/:userId/block', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const targetId = String(req.params.userId || '');
    if (!isValidId(targetId) || targetId === me.id) {
      res.status(400).json({ error: 'Invalid target user.' });
      return;
    }
    const target = store.findUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    store.updateUser(me.id, (u) => {
      if (!u.blockedIds.includes(targetId)) {
        u.blockedIds.push(targetId);
      }
    });
    store.removeFriendship(me.id, targetId);

    res.json({ ok: true, blockedIds: me.blockedIds });
  });

  app.delete('/api/users/:userId/block', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const targetId = String(req.params.userId || '');
    store.updateUser(me.id, (u) => {
      u.blockedIds = u.blockedIds.filter((id) => id !== targetId);
    });
    res.json({ ok: true, blockedIds: me.blockedIds });
  });

  app.post('/api/users/:userId/report', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const targetId = String(req.params.userId || '');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 80) : '';
    const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 500) : '';

    if (!isValidId(targetId) || !reason) {
      res.status(400).json({ error: 'Valid target user and reason are required.' });
      return;
    }

    const report = store.addReport({
      id: `rep_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      reporterId: me.id,
      reportedUserId: targetId,
      reason,
      details,
      createdAt: Date.now(),
    });

    res.status(201).json({ report });
  });

  // Groups
  app.get('/api/groups', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const groups = store.getGroupsForUser(me.id).map((g) => ({
      ...g,
      members: g.memberIds
        .map((id) => store.findUserById(id))
        .filter((u): u is UserRecord => Boolean(u))
        .map((u) => store.toPublicUser(u, wsHub.isOnline(u.id))),
      activeCallParticipants: wsHub.getActiveGroupCallParticipants(g.id),
    }));
    res.json({ groups });
  });

  app.post('/api/groups', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 160) : '';
    const rawMembers = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];

    if (name.length < 2 || name.length > 50) {
      res.status(400).json({ error: 'Group name must be between 2 and 50 characters.' });
      return;
    }

    const memberSet = new Set<string>([me.id]);
    for (const mId of rawMembers) {
      if (typeof mId === 'string' && isValidId(mId)) {
        const user = store.findUserById(mId);
        if (user && !store.isBlockedEitherWay(me.id, user.id)) {
          memberSet.add(user.id);
        }
      }
    }

    const group = store.createGroup({
      id: `grp_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      name,
      description,
      avatarUrl: null,
      ownerId: me.id,
      memberIds: Array.from(memberSet),
      createdAt: Date.now(),
    });

    const hydratedGroup = {
      ...group,
      members: group.memberIds
        .map((id) => store.findUserById(id))
        .filter((u): u is UserRecord => Boolean(u))
        .map((u) => store.toPublicUser(u, wsHub.isOnline(u.id))),
      activeCallParticipants: [],
    };

    wsHub.sendToUsers(group.memberIds, { type: 'group:created', group: hydratedGroup });
    res.status(201).json({ group: hydratedGroup });
  });

  app.post('/api/groups/:groupId/members', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const groupId = String(req.params.groupId || '');
    const userId = typeof req.body?.userId === 'string' ? req.body.userId : '';

    const group = store.findGroupById(groupId);
    if (!group || !group.memberIds.includes(me.id)) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    const target = store.findUserById(userId);
    if (!target || store.isBlockedEitherWay(me.id, target.id)) {
      res.status(400).json({ error: 'Cannot add this user to the group.' });
      return;
    }

    store.updateGroup(groupId, (g) => {
      if (!g.memberIds.includes(target.id)) g.memberIds.push(target.id);
    });

    const hydrated = {
      ...group,
      members: group.memberIds
        .map((id) => store.findUserById(id))
        .filter((u): u is UserRecord => Boolean(u))
        .map((u) => store.toPublicUser(u, wsHub.isOnline(u.id))),
      activeCallParticipants: wsHub.getActiveGroupCallParticipants(group.id),
    };

    wsHub.sendToUsers(group.memberIds, { type: 'group:updated', group: hydrated });
    res.json({ group: hydrated });
  });

  // Conversations & Message History
  app.get('/api/chats', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const allMessages = store.getAllMessagesForUser(me.id);

    // Collect all DM peer IDs from friends + message history
    const peerIds = new Set<string>(me.friendIds);
    for (const msg of allMessages) {
      if (msg.conversationType === 'dm') {
        const peerId = msg.senderId === me.id ? msg.recipientId : msg.senderId;
        if (peerId) peerIds.add(peerId);
      }
    }

    const dmChats = Array.from(peerIds)
      .map((peerId) => store.findUserById(peerId))
      .filter((u): u is UserRecord => Boolean(u && !store.isBlockedEitherWay(me.id, u.id)))
      .map((peer) => {
        const cid = dmConversationId(me.id, peer.id);
        const convMsgs = allMessages
          .filter((m) => m.conversationId === cid)
          .sort((a, b) => a.createdAt - b.createdAt);
        const lastMessage = convMsgs[convMsgs.length - 1] || null;
        const unreadCount = convMsgs.filter(
          (m) => m.senderId !== me.id && !m.readBy.includes(me.id)
        ).length;

        return {
          conversationId: cid,
          type: 'dm' as const,
          peer: store.toPublicUser(peer, wsHub.isOnline(peer.id)),
          lastMessage,
          unreadCount,
          updatedAt: lastMessage ? lastMessage.createdAt : peer.createdAt,
        };
      });

    const groupChats = store.getGroupsForUser(me.id).map((group) => {
      const convMsgs = allMessages
        .filter((m) => m.conversationId === group.id)
        .sort((a, b) => a.createdAt - b.createdAt);
      const lastMessage = convMsgs[convMsgs.length - 1] || null;
      const unreadCount = convMsgs.filter(
        (m) => m.senderId !== me.id && !m.readBy.includes(me.id)
      ).length;

      return {
        conversationId: group.id,
        type: 'group' as const,
        group: {
          ...group,
          members: group.memberIds
            .map((id) => store.findUserById(id))
            .filter((u): u is UserRecord => Boolean(u))
            .map((u) => store.toPublicUser(u, wsHub.isOnline(u.id))),
          activeCallParticipants: wsHub.getActiveGroupCallParticipants(group.id),
        },
        lastMessage,
        unreadCount,
        updatedAt: lastMessage ? lastMessage.createdAt : group.createdAt,
      };
    });

    const chats = [...dmChats, ...groupChats].sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ chats });
  });

  app.get('/api/messages/:conversationId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const conversationId = String(req.params.conversationId || '');
    const limit = Math.min(Number(req.query.limit || 100), 200);
    const before = req.query.before ? Number(req.query.before) : undefined;

    if (conversationId.startsWith('dm_')) {
      const parts = conversationId.slice(3).split('__');
      if (parts.length !== 2 || !parts.includes(me.id)) {
        res.status(403).json({ error: 'Access denied to this conversation.' });
        return;
      }
      const otherId = parts[0] === me.id ? parts[1] : parts[0];
      if (store.isBlockedEitherWay(me.id, otherId)) {
        res.status(403).json({ error: 'Conversation is blocked.' });
        return;
      }
    } else if (conversationId.startsWith('grp_')) {
      const group = store.findGroupById(conversationId);
      if (!group || !group.memberIds.includes(me.id)) {
        res.status(403).json({ error: 'Access denied to this group.' });
        return;
      }
    } else {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }

    const messages = store.getMessagesByConversation(conversationId, limit, before);
    res.json({ messages });
  });

  app.post('/api/messages', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const conversationType = req.body?.conversationType === 'group' ? 'group' : 'dm';
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const kind = req.body?.kind === 'call_log' ? 'call_log' : 'text';

    if (!text || text.length > 4000) {
      res.status(400).json({ error: 'Message text must be between 1 and 4000 characters.' });
      return;
    }

    let conversationId = '';
    let recipientId: string | null = null;
    let groupId: string | null = null;
    const deliveredTo = [me.id];

    if (conversationType === 'dm') {
      const targetId = typeof req.body?.recipientId === 'string' ? req.body.recipientId : '';
      const target = store.findUserById(targetId);
      if (!target || target.id === me.id) {
        res.status(404).json({ error: 'Recipient not found.' });
        return;
      }
      if (store.isBlockedEitherWay(me.id, target.id)) {
        res.status(403).json({ error: 'Cannot message a blocked user.' });
        return;
      }
      conversationId = dmConversationId(me.id, target.id);
      recipientId = target.id;
      if (wsHub.isOnline(target.id)) deliveredTo.push(target.id);
    } else {
      const gid = typeof req.body?.groupId === 'string' ? req.body.groupId : '';
      const group = store.findGroupById(gid);
      if (!group || !group.memberIds.includes(me.id)) {
        res.status(403).json({ error: 'Not a member of this group.' });
        return;
      }
      conversationId = group.id;
      groupId = group.id;
      for (const mId of group.memberIds) {
        if (mId !== me.id && wsHub.isOnline(mId)) deliveredTo.push(mId);
      }
    }

    const msg: MessageRecord = {
      id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      conversationId,
      conversationType,
      senderId: me.id,
      recipientId,
      groupId,
      kind,
      text,
      mediaUrl: null,
      mediaDuration: null,
      mediaMime: null,
      mediaSize: null,
      deliveredTo,
      readBy: [me.id],
      createdAt: Date.now(),
    };

    store.addMessage(msg);
    wsHub.broadcastMessage(msg);
    res.status(201).json({ message: msg });
  });

  // Voice message upload & broadcast
  app.post('/api/messages/voice', requireAuth, voiceUpload.single('audio'), (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    if (!req.file) {
      res.status(400).json({ error: 'Audio recording file is required.' });
      return;
    }

    const conversationType = req.body?.conversationType === 'group' ? 'group' : 'dm';
    const duration = Math.max(1, Math.min(600, Math.round(Number(req.body?.duration || 1))));

    let conversationId = '';
    let recipientId: string | null = null;
    let groupId: string | null = null;
    const deliveredTo = [me.id];

    if (conversationType === 'dm') {
      const targetId = typeof req.body?.recipientId === 'string' ? req.body.recipientId : '';
      const target = store.findUserById(targetId);
      if (!target || store.isBlockedEitherWay(me.id, target.id)) {
        fs.unlinkSync(req.file.path);
        res.status(403).json({ error: 'Cannot send voice message to this user.' });
        return;
      }
      conversationId = dmConversationId(me.id, target.id);
      recipientId = target.id;
      if (wsHub.isOnline(target.id)) deliveredTo.push(target.id);
    } else {
      const gid = typeof req.body?.groupId === 'string' ? req.body.groupId : '';
      const group = store.findGroupById(gid);
      if (!group || !group.memberIds.includes(me.id)) {
        fs.unlinkSync(req.file.path);
        res.status(403).json({ error: 'Not a member of this group.' });
        return;
      }
      conversationId = group.id;
      groupId = group.id;
      for (const mId of group.memberIds) {
        if (mId !== me.id && wsHub.isOnline(mId)) deliveredTo.push(mId);
      }
    }

    const msg: MessageRecord = {
      id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      conversationId,
      conversationType,
      senderId: me.id,
      recipientId,
      groupId,
      kind: 'voice',
      text: 'Voice message',
      mediaUrl: `/api/uploads/voice/${req.file.filename}`,
      mediaDuration: duration,
      mediaMime: req.file.mimetype,
      mediaSize: req.file.size,
      deliveredTo,
      readBy: [me.id],
      createdAt: Date.now(),
    };

    store.addMessage(msg);
    wsHub.broadcastMessage(msg);
    res.status(201).json({ message: msg });
  });

  app.post('/api/messages/read', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId : '';
    if (!conversationId) {
      res.status(400).json({ error: 'conversationId required' });
      return;
    }

    const updated = store.markConversationRead(conversationId, me.id);
    for (const msg of updated) {
      wsHub.sendToUser(msg.senderId, {
        type: 'message:receipt',
        conversationId: msg.conversationId,
        messageId: msg.id,
        deliveredTo: msg.deliveredTo,
        readBy: msg.readBy,
      });
    }

    res.json({ updatedCount: updated.length });
  });

  // Authenticated & path-confined media serving + download
  app.get('/api/uploads/:folder/:filename', requireAuth, (req, res) => {
    const folder = String(req.params.folder || '');
    const filename = String(req.params.filename || '');

    const baseDir = folder === 'avatars' ? AVATARS_DIR : folder === 'voice' ? VOICE_DIR : null;
    if (!baseDir) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    const targetPath = safeResolveInDir(baseDir, filename);
    if (!targetPath || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    if (req.query.download === '1') {
      res.download(targetPath, filename);
      return;
    }
    res.sendFile(targetPath);
  });

  // Vite middleware in dev, static dist in prod
  if (!IS_PROD) {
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

  const httpServer = http.createServer(app);
  wsHub.attach(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ChatConnect server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
