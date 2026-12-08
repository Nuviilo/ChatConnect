import { apiUrl } from '../config/appConfig';
import type {
  ChatSummary,
  FriendRequestItem,
  GroupInfo,
  MessageItem,
  PublicUser,
  SearchUserResult,
} from '../types/chat';

// Keep auth token strictly in JS memory (never in localStorage or sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function getAuthenticatedMediaUrl(path: string | null, download = false): string | null {
  if (!path) return null;
  const base = path.startsWith('http') ? path : apiUrl(path);
  const sep = base.includes('?') ? '&' : '?';
  const params = new URLSearchParams();
  if (inMemoryToken) params.set('token', inMemoryToken);
  if (download) params.set('download', '1');
  const query = params.toString();
  return query ? `${base}${sep}${query}` : base;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(apiUrl(path), {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  register(username: string, displayName: string, password: string) {
    return request<{
      token: string;
      user: PublicUser;
      blockedIds: string[];
      recoveryPassphrase: string;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, password }),
    });
  },

  login(username: string, password: string) {
    return request<{
      token: string;
      user: PublicUser;
      blockedIds: string[];
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },

  recoverAccount(username: string, recoveryPassphrase: string, newPassword: string) {
    return request<{
      token: string;
      user: PublicUser;
      blockedIds: string[];
      newRecoveryPassphrase: string;
    }>('/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify({ username, recoveryPassphrase, newPassword }),
    });
  },

  updateProfile(displayName: string, bio: string, statusMessage: string) {
    return request<{ user: PublicUser }>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify({ displayName, bio, statusMessage }),
    });
  },

  uploadAvatar(file: File) {
    const form = new FormData();
    form.append('avatar', file);
    return request<{ user: PublicUser }>('/api/users/me/avatar', {
      method: 'POST',
      body: form,
    });
  },

  searchUsers(q: string) {
    return request<{ users: SearchUserResult[] }>(`/api/users/search?q=${encodeURIComponent(q)}`);
  },

  getFriends() {
    return request<{
      friends: PublicUser[];
      requests: FriendRequestItem[];
      blockedUsers: PublicUser[];
    }>('/api/friends');
  },

  sendFriendRequest(payload: { username?: string; userId?: string }) {
    return request<{ request: FriendRequestItem }>('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  respondFriendRequest(requestId: string, action: 'accept' | 'decline') {
    return request('/api/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ requestId, action }),
    });
  },

  removeFriend(friendId: string) {
    return request(`/api/friends/${encodeURIComponent(friendId)}`, {
      method: 'DELETE',
    });
  },

  blockUser(userId: string) {
    return request<{ ok: boolean; blockedIds: string[] }>(`/api/users/${encodeURIComponent(userId)}/block`, {
      method: 'POST',
    });
  },

  unblockUser(userId: string) {
    return request<{ ok: boolean; blockedIds: string[] }>(`/api/users/${encodeURIComponent(userId)}/block`, {
      method: 'DELETE',
    });
  },

  reportUser(userId: string, reason: string, details: string) {
    return request(`/api/users/${encodeURIComponent(userId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason, details }),
    });
  },

  getChats() {
    return request<{ chats: ChatSummary[] }>('/api/chats');
  },

  getMessages(conversationId: string) {
    return request<{ messages: MessageItem[] }>(`/api/messages/${encodeURIComponent(conversationId)}`);
  },

  sendTextMessage(payload: {
    conversationType: 'dm' | 'group';
    recipientId?: string;
    groupId?: string;
    text: string;
    kind?: 'text' | 'call_log';
  }) {
    return request<{ message: MessageItem }>('/api/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  sendVoiceMessage(payload: {
    conversationType: 'dm' | 'group';
    recipientId?: string;
    groupId?: string;
    audioBlob: Blob;
    duration: number;
  }) {
    const form = new FormData();
    const ext = payload.audioBlob.type.includes('ogg')
      ? 'ogg'
      : payload.audioBlob.type.includes('mp4')
        ? 'm4a'
        : 'webm';
    form.append('audio', payload.audioBlob, `voice-${Date.now()}.${ext}`);
    form.append('conversationType', payload.conversationType);
    form.append('duration', String(payload.duration));
    if (payload.recipientId) form.append('recipientId', payload.recipientId);
    if (payload.groupId) form.append('groupId', payload.groupId);

    return request<{ message: MessageItem }>('/api/messages/voice', {
      method: 'POST',
      body: form,
    });
  },

  markConversationRead(conversationId: string) {
    return request<{ updatedCount: number }>('/api/messages/read', {
      method: 'POST',
      body: JSON.stringify({ conversationId }),
    });
  },

  createGroup(name: string, description: string, memberIds: string[]) {
    return request<{ group: GroupInfo }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ name, description, memberIds }),
    });
  },

  addGroupMember(groupId: string, userId: string) {
    return request<{ group: GroupInfo }>(`/api/groups/${encodeURIComponent(groupId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },
};
