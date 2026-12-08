import fs from 'node:fs';
import path from 'node:path';
import type {
  DatabaseState,
  FriendRequestRecord,
  GroupRecord,
  MessageRecord,
  PublicUser,
  ReportRecord,
  UserRecord,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'chatconnect-db.json');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
export const AVATARS_DIR = path.join(UPLOADS_DIR, 'avatars');
export const VOICE_DIR = path.join(UPLOADS_DIR, 'voice');

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(AVATARS_DIR, { recursive: true });
  fs.mkdirSync(VOICE_DIR, { recursive: true });
}

const DEFAULT_DB: DatabaseState = {
  users: [],
  friendRequests: [],
  groups: [],
  messages: [],
  reports: [],
};

class PersistentStore {
  private state: DatabaseState;

  constructor() {
    ensureDirs();
    this.state = this.load();
  }

  private load(): DatabaseState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        return {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
          groups: Array.isArray(parsed.groups) ? parsed.groups : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        };
      }
    } catch (err) {
      console.error('Failed to read database file, starting fresh:', err);
    }
    return structuredClone(DEFAULT_DB);
  }

  private persist(): void {
    ensureDirs();
    const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  toPublicUser(user: UserRecord, online: boolean): PublicUser {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      statusMessage: user.statusMessage,
      online,
      lastSeenAt: user.lastSeenAt,
    };
  }

  findUserById(id: string): UserRecord | undefined {
    return this.state.users.find((u) => u.id === id);
  }

  findUserByUsername(username: string): UserRecord | undefined {
    const lower = username.trim().toLowerCase();
    return this.state.users.find((u) => u.usernameLower === lower);
  }

  searchUsers(query: string, excludeUserId: string): UserRecord[] {
    const q = query.trim().toLowerCase();
    const requester = this.findUserById(excludeUserId);
    const requesterBlocked = new Set(requester ? requester.blockedIds : []);

    return this.state.users
      .filter((u) => {
        if (u.id === excludeUserId) return false;
        if (requesterBlocked.has(u.id)) return false;
        if (u.blockedIds.includes(excludeUserId)) return false;
        if (!q) return true;
        return (
          u.usernameLower.includes(q) ||
          u.displayName.toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }

  createUser(user: UserRecord): UserRecord {
    this.state.users.push(user);
    this.persist();
    return user;
  }

  updateUser(id: string, updater: (u: UserRecord) => void): UserRecord | null {
    const user = this.findUserById(id);
    if (!user) return null;
    updater(user);
    this.persist();
    return user;
  }

  isBlockedEitherWay(userIdA: string, userIdB: string): boolean {
    const a = this.findUserById(userIdA);
    const b = this.findUserById(userIdB);
    if (!a || !b) return false;
    return a.blockedIds.includes(userIdB) || b.blockedIds.includes(userIdA);
  }

  getFriendRequestsForUser(userId: string): FriendRequestRecord[] {
    return this.state.friendRequests.filter(
      (r) => (r.fromUserId === userId || r.toUserId === userId) && r.status === 'pending'
    );
  }

  findPendingFriendRequestBetween(userIdA: string, userIdB: string): FriendRequestRecord | undefined {
    return this.state.friendRequests.find(
      (r) =>
        r.status === 'pending' &&
        ((r.fromUserId === userIdA && r.toUserId === userIdB) ||
          (r.fromUserId === userIdB && r.toUserId === userIdA))
    );
  }

  findFriendRequestById(id: string): FriendRequestRecord | undefined {
    return this.state.friendRequests.find((r) => r.id === id);
  }

  createFriendRequest(req: FriendRequestRecord): FriendRequestRecord {
    this.state.friendRequests.push(req);
    this.persist();
    return req;
  }

  updateFriendRequest(id: string, status: 'accepted' | 'declined'): FriendRequestRecord | null {
    const req = this.findFriendRequestById(id);
    if (!req) return null;
    req.status = status;
    if (status === 'accepted') {
      const from = this.findUserById(req.fromUserId);
      const to = this.findUserById(req.toUserId);
      if (from && !from.friendIds.includes(req.toUserId)) {
        from.friendIds.push(req.toUserId);
      }
      if (to && !to.friendIds.includes(req.fromUserId)) {
        to.friendIds.push(req.fromUserId);
      }
    }
    this.persist();
    return req;
  }

  removeFriendship(userIdA: string, userIdB: string): void {
    const a = this.findUserById(userIdA);
    const b = this.findUserById(userIdB);
    if (a) a.friendIds = a.friendIds.filter((id) => id !== userIdB);
    if (b) b.friendIds = b.friendIds.filter((id) => id !== userIdA);
    this.persist();
  }

  createGroup(group: GroupRecord): GroupRecord {
    this.state.groups.push(group);
    this.persist();
    return group;
  }

  findGroupById(id: string): GroupRecord | undefined {
    return this.state.groups.find((g) => g.id === id);
  }

  getGroupsForUser(userId: string): GroupRecord[] {
    return this.state.groups.filter((g) => g.memberIds.includes(userId));
  }

  updateGroup(id: string, updater: (g: GroupRecord) => void): GroupRecord | null {
    const group = this.findGroupById(id);
    if (!group) return null;
    updater(group);
    this.persist();
    return group;
  }

  addMessage(msg: MessageRecord): MessageRecord {
    this.state.messages.push(msg);
    this.persist();
    return msg;
  }

  getMessagesByConversation(conversationId: string, limit = 80, before?: number): MessageRecord[] {
    let list = this.state.messages.filter((m) => m.conversationId === conversationId);
    if (before && Number.isFinite(before)) {
      list = list.filter((m) => m.createdAt < before);
    }
    list.sort((a, b) => a.createdAt - b.createdAt);
    if (list.length > limit) {
      return list.slice(list.length - limit);
    }
    return list;
  }

  getAllMessagesForUser(userId: string): MessageRecord[] {
    const userGroups = new Set(this.getGroupsForUser(userId).map((g) => g.id));
    return this.state.messages.filter((m) => {
      if (m.conversationType === 'dm') {
        return m.senderId === userId || m.recipientId === userId;
      }
      return m.groupId ? userGroups.has(m.groupId) : false;
    });
  }

  markConversationDelivered(userId: string): string[] {
    const updatedMessageIds: string[] = [];
    const userGroups = new Set(this.getGroupsForUser(userId).map((g) => g.id));
    let changed = false;

    for (const msg of this.state.messages) {
      const isRecipient =
        (msg.conversationType === 'dm' && msg.recipientId === userId) ||
        (msg.conversationType === 'group' && msg.groupId && userGroups.has(msg.groupId) && msg.senderId !== userId);
      if (isRecipient && !msg.deliveredTo.includes(userId)) {
        msg.deliveredTo.push(userId);
        updatedMessageIds.push(msg.id);
        changed = true;
      }
    }
    if (changed) this.persist();
    return updatedMessageIds;
  }

  markConversationRead(conversationId: string, readerId: string): MessageRecord[] {
    const updated: MessageRecord[] = [];
    let changed = false;
    for (const msg of this.state.messages) {
      if (msg.conversationId === conversationId && msg.senderId !== readerId) {
        if (!msg.deliveredTo.includes(readerId)) {
          msg.deliveredTo.push(readerId);
          changed = true;
        }
        if (!msg.readBy.includes(readerId)) {
          msg.readBy.push(readerId);
          updated.push(msg);
          changed = true;
        }
      }
    }
    if (changed) this.persist();
    return updated;
  }

  addReport(report: ReportRecord): ReportRecord {
    this.state.reports.push(report);
    this.persist();
    return report;
  }
}

export const store = new PersistentStore();
