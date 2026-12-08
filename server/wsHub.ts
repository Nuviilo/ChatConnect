import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { dmConversationId, verifySessionToken } from './security.ts';
import { store } from './store.ts';
import type { MessageRecord } from './types.ts';

interface AuthedSocket extends WebSocket {
  userId?: string;
  isAlive?: boolean;
}

class WebSocketHub {
  private wss: WebSocketServer | null = null;
  private clients = new Map<string, Set<AuthedSocket>>();
  private groupCallRooms = new Map<string, Set<string>>();

  attach(httpServer: HttpServer): void {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });

    this.wss.on('connection', (ws: AuthedSocket, req) => {
      const reqUrl = new URL(req.url || '/ws', 'http://localhost');
      const token = reqUrl.searchParams.get('token') || '';
      const payload = verifySessionToken(token);

      if (!payload) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const user = store.findUserById(payload.uid);
      if (!user) {
        ws.close(4001, 'User not found');
        return;
      }

      ws.userId = user.id;
      ws.isAlive = true;

      let set = this.clients.get(user.id);
      const wasOffline = !set || set.size === 0;
      if (!set) {
        set = new Set();
        this.clients.set(user.id, set);
      }
      set.add(ws);

      store.updateUser(user.id, (u) => {
        u.lastSeenAt = Date.now();
      });

      // Mark undelivered messages as delivered when user comes online
      const newlyDeliveredIds = store.markConversationDelivered(user.id);
      if (newlyDeliveredIds.length > 0) {
        this.notifyDeliveryForMessages(user.id, newlyDeliveredIds);
      }

      if (wasOffline) {
        this.broadcastPresence(user.id, true);
      }

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (raw) => {
        try {
          const event = JSON.parse(raw.toString()) as { type: string; [key: string]: unknown };
          this.handleClientEvent(user.id, event);
        } catch {
          // Ignore malformed JSON frames
        }
      });

      ws.on('close', () => {
        const userSockets = this.clients.get(user.id);
        if (userSockets) {
          userSockets.delete(ws);
          if (userSockets.size === 0) {
            this.clients.delete(user.id);
            store.updateUser(user.id, (u) => {
              u.lastSeenAt = Date.now();
            });
            this.removeUserFromAllGroupCalls(user.id);
            this.broadcastPresence(user.id, false);
          }
        }
      });
    });

    const heartbeat = setInterval(() => {
      if (!this.wss) return;
      for (const client of this.wss.clients) {
        const authed = client as AuthedSocket;
        if (authed.isAlive === false) {
          authed.terminate();
          continue;
        }
        authed.isAlive = false;
        authed.ping();
      }
    }, 30000);

    this.wss.on('close', () => {
      clearInterval(heartbeat);
    });
  }

  isOnline(userId: string): boolean {
    const sockets = this.clients.get(userId);
    return Boolean(sockets && sockets.size > 0);
  }

  sendToUser(userId: string, payload: unknown): void {
    const sockets = this.clients.get(userId);
    if (!sockets || sockets.size === 0) return;
    const data = JSON.stringify(payload);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(data);
      }
    }
  }

  sendToUsers(userIds: string[], payload: unknown, excludeUserId?: string): void {
    for (const uid of userIds) {
      if (excludeUserId && uid === excludeUserId) continue;
      this.sendToUser(uid, payload);
    }
  }

  getActiveGroupCallParticipants(groupId: string): string[] {
    const set = this.groupCallRooms.get(groupId);
    return set ? Array.from(set) : [];
  }

  private notifyDeliveryForMessages(recipientId: string, msgIds: string[]): void {
    const idSet = new Set(msgIds);
    const msgs = store.getAllMessagesForUser(recipientId).filter((m) => idSet.has(m.id));
    for (const msg of msgs) {
      this.sendToUser(msg.senderId, {
        type: 'message:receipt',
        conversationId: msg.conversationId,
        messageId: msg.id,
        deliveredTo: msg.deliveredTo,
        readBy: msg.readBy,
      });
    }
  }

  broadcastMessage(msg: MessageRecord): void {
    if (msg.conversationType === 'dm' && msg.recipientId) {
      this.sendToUser(msg.senderId, { type: 'message:new', message: msg });
      this.sendToUser(msg.recipientId, { type: 'message:new', message: msg });
    } else if (msg.conversationType === 'group' && msg.groupId) {
      const group = store.findGroupById(msg.groupId);
      if (group) {
        this.sendToUsers(group.memberIds, { type: 'message:new', message: msg });
      }
    }
  }

  private broadcastPresence(userId: string, online: boolean): void {
    const user = store.findUserById(userId);
    if (!user) return;

    const audience = new Set<string>(user.friendIds);
    for (const group of store.getGroupsForUser(userId)) {
      for (const m of group.memberIds) audience.add(m);
    }
    // Also notify anyone who shares a DM history
    for (const msg of store.getAllMessagesForUser(userId)) {
      if (msg.conversationType === 'dm') {
        if (msg.senderId !== userId) audience.add(msg.senderId);
        if (msg.recipientId && msg.recipientId !== userId) audience.add(msg.recipientId);
      }
    }

    const payload = {
      type: 'presence:update',
      userId,
      online,
      lastSeenAt: user.lastSeenAt,
    };

    for (const targetId of audience) {
      if (targetId === userId) continue;
      if (store.isBlockedEitherWay(userId, targetId)) continue;
      this.sendToUser(targetId, payload);
    }
  }

  private removeUserFromAllGroupCalls(userId: string): void {
    for (const [groupId, participants] of this.groupCallRooms.entries()) {
      if (participants.has(userId)) {
        participants.delete(userId);
        const group = store.findGroupById(groupId);
        if (group) {
          this.sendToUsers(
            group.memberIds,
            {
              type: 'group_call:left',
              groupId,
              userId,
              participants: Array.from(participants),
            },
            userId
          );
        }
        if (participants.size === 0) {
          this.groupCallRooms.delete(groupId);
        }
      }
    }
  }

  private handleClientEvent(userId: string, event: { type: string; [key: string]: unknown }): void {
    switch (event.type) {
      case 'typing:start':
      case 'typing:stop': {
        const conversationId = String(event.conversationId || '');
        const conversationType = event.conversationType === 'group' ? 'group' : 'dm';
        const isTyping = event.type === 'typing:start';

        if (conversationType === 'dm') {
          const targetUserId = String(event.targetUserId || '');
          if (!targetUserId || store.isBlockedEitherWay(userId, targetUserId)) return;
          this.sendToUser(targetUserId, {
            type: 'typing:update',
            conversationId: dmConversationId(userId, targetUserId),
            userId,
            isTyping,
          });
        } else {
          const groupId = String(event.groupId || '');
          const group = store.findGroupById(groupId);
          if (!group || !group.memberIds.includes(userId)) return;
          this.sendToUsers(
            group.memberIds,
            {
              type: 'typing:update',
              conversationId,
              userId,
              isTyping,
            },
            userId
          );
        }
        break;
      }

      // 1-on-1 WebRTC signaling
      case 'call:offer': {
        const targetUserId = String(event.targetUserId || '');
        if (!targetUserId || store.isBlockedEitherWay(userId, targetUserId)) {
          this.sendToUser(userId, { type: 'call:unavailable', targetUserId, reason: 'User cannot be reached' });
          return;
        }
        if (!this.isOnline(targetUserId)) {
          this.sendToUser(userId, { type: 'call:unavailable', targetUserId, reason: 'User is offline' });
          return;
        }
        const caller = store.findUserById(userId);
        this.sendToUser(targetUserId, {
          type: 'call:offer',
          callId: event.callId,
          fromUserId: userId,
          fromUser: caller ? store.toPublicUser(caller, true) : null,
          callType: event.callType === 'video' ? 'video' : 'audio',
          offer: event.offer,
        });
        break;
      }

      case 'call:answer':
      case 'call:ice':
      case 'call:reject':
      case 'call:end': {
        const targetUserId = String(event.targetUserId || '');
        if (!targetUserId) return;
        this.sendToUser(targetUserId, {
          ...event,
          fromUserId: userId,
        });
        break;
      }

      // Group Voice Call WebRTC Mesh Signaling
      case 'group_call:join': {
        const groupId = String(event.groupId || '');
        const group = store.findGroupById(groupId);
        if (!group || !group.memberIds.includes(userId)) return;

        let room = this.groupCallRooms.get(groupId);
        if (!room) {
          room = new Set();
          this.groupCallRooms.set(groupId, room);
        }
        const existingPeers = Array.from(room).filter((id) => id !== userId);
        room.add(userId);

        // Send existing peers to the joining user so they can initiate offers
        this.sendToUser(userId, {
          type: 'group_call:peers',
          groupId,
          peers: existingPeers,
          participants: Array.from(room),
        });

        // Notify all group members about active call state
        this.sendToUsers(
          group.memberIds,
          {
            type: 'group_call:joined',
            groupId,
            userId,
            participants: Array.from(room),
          },
          userId
        );
        break;
      }

      case 'group_call:leave': {
        const groupId = String(event.groupId || '');
        const room = this.groupCallRooms.get(groupId);
        if (!room) return;
        room.delete(userId);
        const group = store.findGroupById(groupId);
        if (group) {
          this.sendToUsers(group.memberIds, {
            type: 'group_call:left',
            groupId,
            userId,
            participants: Array.from(room),
          });
        }
        if (room.size === 0) {
          this.groupCallRooms.delete(groupId);
        }
        break;
      }

      case 'group_call:signal': {
        const groupId = String(event.groupId || '');
        const targetUserId = String(event.targetUserId || '');
        const group = store.findGroupById(groupId);
        if (!group || !group.memberIds.includes(userId) || !group.memberIds.includes(targetUserId)) return;
        this.sendToUser(targetUserId, {
          type: 'group_call:signal',
          groupId,
          fromUserId: userId,
          signal: event.signal,
        });
        break;
      }
    }
  }
}

export const wsHub = new WebSocketHub();
