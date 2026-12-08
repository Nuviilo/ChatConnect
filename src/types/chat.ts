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

export interface SearchUserResult extends PublicUser {
  isFriend: boolean;
  hasPendingRequest: boolean;
}

export interface FriendRequestItem {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'declined';
  direction: 'incoming' | 'outgoing';
  createdAt: number;
  user: PublicUser | null;
}

export interface GroupInfo {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  ownerId: string;
  memberIds: string[];
  members: PublicUser[];
  activeCallParticipants: string[];
  createdAt: number;
}

export type MessageKind = 'text' | 'voice' | 'image' | 'call_log';

export interface MessageItem {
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

export interface ChatSummary {
  conversationId: string;
  type: 'dm' | 'group';
  peer?: PublicUser;
  group?: GroupInfo;
  lastMessage: MessageItem | null;
  unreadCount: number;
  updatedAt: number;
}

export interface IncomingCallState {
  callId: string;
  fromUserId: string;
  fromUser: PublicUser | null;
  callType: 'audio' | 'video';
  offer: RTCSessionDescriptionInit;
}

export interface ActiveCallState {
  callId: string;
  peer: PublicUser;
  callType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected';
  startedAt: number | null;
}
