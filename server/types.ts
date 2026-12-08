export interface UserRecord {
  id: string;
  username: string;
  usernameLower: string;
  displayName: string;
  passwordHash: string;
  passphraseHash: string;
  avatarUrl: string | null;
  bio: string;
  statusMessage: string;
  friendIds: string[];
  blockedIds: string[];
  createdAt: number;
  lastSeenAt: number;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  statusMessage: string;
  online: boolean;
  lastSeenAt: number;
}

export interface FriendRequestRecord {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface GroupRecord {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  ownerId: string;
  memberIds: string[];
  createdAt: number;
}

export type MessageKind = 'text' | 'voice' | 'image' | 'call_log';

export interface MessageRecord {
  id: string;
  conversationId: string;
  conversationType: 'dm' | 'group';
  senderId: string;
  recipientId: string | null;
  groupId: string | null;
  kind: MessageKind;
  text: string;
  mediaUrl: string | null;
  mediaDuration: number | null;
  mediaMime: string | null;
  mediaSize: number | null;
  deliveredTo: string[];
  readBy: string[];
  createdAt: number;
}

export interface ReportRecord {
  id: string;
  reporterId: string;
  reportedUserId: string;
  reason: string;
  details: string;
  createdAt: number;
}

export interface DatabaseState {
  users: UserRecord[];
  friendRequests: FriendRequestRecord[];
  groups: GroupRecord[];
  messages: MessageRecord[];
  reports: ReportRecord[];
}
