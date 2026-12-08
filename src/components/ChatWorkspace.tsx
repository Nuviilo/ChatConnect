import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Download,
  Info,
  MessageSquarePlus,
  Mic,
  Moon,
  Phone,
  Search,
  Send,
  Settings,
  Square,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import appLogo from '../assets/images/chatconnect_logo_1796723248181.jpg';
import { appConfig, isPackagedDesktopOrMobile, wsUrl } from '../config/appConfig';
import type { ThemeMode } from '../hooks/useTheme';
import { useWebRTC } from '../hooks/useWebRTC';
import { api, setAuthToken } from '../services/api';
import type {
  ChatSummary,
  FriendRequestItem,
  GroupInfo,
  MessageItem,
  PublicUser,
  SearchUserResult,
} from '../types/chat';
import { Avatar } from './Avatar';
import { CallOverlay } from './CallOverlay';
import { DownloadModal } from './DownloadModal';
import { NewGroupModal, PeerActionsModal, SettingsModal } from './Modals';
import { PWAInstallButton } from './PWAInstallButton';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';

interface ChatWorkspaceProps {
  token: string;
  initialUser: PublicUser;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLoggedOut: () => void;
}

type SidebarTab = 'chats' | 'friends' | 'search';

function formatMessageTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatLastSeen(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Last seen just now';
  if (diff < 3_600_000) return `Last seen ${Math.floor(diff / 60_000)}m ago`;
  return `Last seen ${new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  token,
  initialUser,
  theme,
  onToggleTheme,
  onLoggedOut,
}) => {
  const [me, setMe] = useState<PublicUser>(initialUser);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('chats');
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [friends, setFriends] = useState<PublicUser[]>([]);
  const [requests, setRequests] = useState<FriendRequestItem[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<PublicUser[]>([]);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageItem[]>>({});
  const [typingByConv, setTypingByConv] = useState<Record<string, string[]>>({});
  const [composerText, setComposerText] = useState('');

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchUserResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Modals & Toasts
  const [showSettings, setShowSettings] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showPeerInfo, setShowPeerInfo] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  });

  // Voice recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);

  // Refs for latest state inside WS handlers
  const wsRef = useRef<WebSocket | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  const showToast = useCallback((msg: string) => {
    setToastError(msg);
    setTimeout(() => {
      setToastError((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [chatsRes, friendsRes] = await Promise.all([api.getChats(), api.getFriends()]);
      setChats(chatsRes.chats);
      setFriends(friendsRes.friends);
      setRequests(friendsRes.requests);
      setBlockedUsers(friendsRes.blockedUsers);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load chats');
    }
  }, [showToast]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const webrtc = useWebRTC({
    currentUserId: me.id,
    sendWs,
    onError: showToast,
    onCallLogged: async (peerId, summary) => {
      try {
        await api.sendTextMessage({
          conversationType: 'dm',
          recipientId: peerId,
          text: summary,
          kind: 'call_log',
        });
      } catch {
        // Non-fatal
      }
    },
  });

  const handleToggleNotifications = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Notifications are not supported in this browser.');
      return;
    }
    if (Notification.permission === 'granted') {
      setNotificationsEnabled((prev) => !prev);
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationsEnabled(perm === 'granted');
  };

  const notifyUser = useCallback(
    (title: string, body: string) => {
      if (!notificationsEnabled || typeof Notification === 'undefined') return;
      if (document.visibilityState === 'visible' && document.hasFocus()) return;
      try {
        new Notification(title, {
          body,
          icon: appLogo,
        });
      } catch {
        // Ignore in restricted webviews
      }
    },
    [notificationsEnabled]
  );

  // WebSocket lifecycle
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closedByUnmount) return;
      const sock = new WebSocket(wsUrl(token));
      wsRef.current = sock;

      sock.onmessage = (evt) => {
        try {
          const event = JSON.parse(evt.data as string) as { type: string; [key: string]: unknown };

          if (
            event.type.startsWith('call:') ||
            event.type.startsWith('group_call:')
          ) {
            webrtc.handleSignalingEvent(event);
            if (event.type === 'call:offer') {
              const caller = event.fromUser as PublicUser | null;
              notifyUser(
                `${caller?.displayName || 'Incoming'} is calling`,
                event.callType === 'video' ? 'Incoming video call' : 'Incoming voice call'
              );
            }
            if (event.type === 'group_call:joined' || event.type === 'group_call:left') {
              const gid = String(event.groupId || '');
              const participants = (event.participants as string[]) || [];
              setChats((prev) =>
                prev.map((c) =>
                  c.type === 'group' && c.group && c.group.id === gid
                    ? { ...c, group: { ...c.group, activeCallParticipants: participants } }
                    : c
                )
              );
            }
            return;
          }

          switch (event.type) {
            case 'presence:update': {
              const uid = String(event.userId);
              const online = Boolean(event.online);
              const lastSeenAt = Number(event.lastSeenAt || Date.now());
              setChats((prev) =>
                prev.map((c) => {
                  if (c.type === 'dm' && c.peer && c.peer.id === uid) {
                    return { ...c, peer: { ...c.peer, online, lastSeenAt } };
                  }
                  if (c.type === 'group' && c.group) {
                    return {
                      ...c,
                      group: {
                        ...c.group,
                        members: c.group.members.map((m) =>
                          m.id === uid ? { ...m, online, lastSeenAt } : m
                        ),
                      },
                    };
                  }
                  return c;
                })
              );
              setFriends((prev) =>
                prev.map((f) => (f.id === uid ? { ...f, online, lastSeenAt } : f))
              );
              break;
            }

            case 'typing:update': {
              const cid = String(event.conversationId);
              const uid = String(event.userId);
              const isTyping = Boolean(event.isTyping);
              setTypingByConv((prev) => {
                const current = new Set(prev[cid] || []);
                if (isTyping) current.add(uid);
                else current.delete(uid);
                return { ...prev, [cid]: Array.from(current) };
              });
              break;
            }

            case 'message:new': {
              const msg = event.message as MessageItem;
              setMessagesByConv((prev) => {
                const existing = prev[msg.conversationId] || [];
                if (existing.some((m) => m.id === msg.id)) return prev;
                return { ...prev, [msg.conversationId]: [...existing, msg] };
              });

              const isViewing = activeConvRef.current === msg.conversationId;
              if (isViewing && msg.senderId !== me.id) {
                api.markConversationRead(msg.conversationId).catch(() => {});
              }

              setChats((prev) => {
                const exists = prev.some((c) => c.conversationId === msg.conversationId);
                if (!exists) {
                  loadWorkspaceData();
                  return prev;
                }
                return prev
                  .map((c) => {
                    if (c.conversationId !== msg.conversationId) return c;
                    return {
                      ...c,
                      lastMessage: msg,
                      updatedAt: msg.createdAt,
                      unreadCount:
                        msg.senderId === me.id || isViewing ? 0 : c.unreadCount + 1,
                    };
                  })
                  .sort((a, b) => b.updatedAt - a.updatedAt);
              });

              if (msg.senderId !== me.id) {
                notifyUser(
                  appConfig.appName,
                  msg.kind === 'voice' ? 'Sent a voice message' : msg.text
                );
              }
              break;
            }

            case 'message:receipt': {
              const cid = String(event.conversationId);
              const mid = String(event.messageId);
              const deliveredTo = (event.deliveredTo as string[]) || [];
              const readBy = (event.readBy as string[]) || [];
              setMessagesByConv((prev) => {
                const list = prev[cid];
                if (!list) return prev;
                return {
                  ...prev,
                  [cid]: list.map((m) =>
                    m.id === mid ? { ...m, deliveredTo, readBy } : m
                  ),
                };
              });
              break;
            }

            case 'friend:request':
            case 'friend:updated':
            case 'friend:removed':
            case 'group:created':
            case 'group:updated': {
              loadWorkspaceData();
              break;
            }
          }
        } catch {
          // Ignore invalid WS frames
        }
      };

      sock.onclose = () => {
        if (!closedByUnmount) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [loadWorkspaceData, me.id, notifyUser, token, webrtc]);

  const activeChat = useMemo(
    () => chats.find((c) => c.conversationId === activeConversationId) || null,
    [activeConversationId, chats]
  );

  // Open conversation & load history + mark read
  const openConversation = useCallback(async (conversationId: string) => {
    setActiveConversationId(conversationId);
    setChats((prev) =>
      prev.map((c) =>
        c.conversationId === conversationId ? { ...c, unreadCount: 0 } : c
      )
    );
    try {
      const res = await api.getMessages(conversationId);
      setMessagesByConv((prev) => ({ ...prev, [conversationId]: res.messages }));
      await api.markConversationRead(conversationId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load messages');
    }
  }, [showToast]);

  const openDirectChatWithUser = useCallback(
    async (user: PublicUser) => {
      const sorted = [me.id, user.id].sort();
      const cid = `dm_${sorted[0]}__${sorted[1]}`;
      setChats((prev) => {
        if (prev.some((c) => c.conversationId === cid)) return prev;
        return [
          {
            conversationId: cid,
            type: 'dm',
            peer: user,
            lastMessage: null,
            unreadCount: 0,
            updatedAt: Date.now(),
          },
          ...prev,
        ];
      });
      setSidebarTab('chats');
      await openConversation(cid);
    },
    [me.id, openConversation]
  );

  // Auto-scroll to latest message
  const activeMessages = activeConversationId ? messagesByConv[activeConversationId] || [] : [];
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activeConversationId]);

  // Search users by username
  useEffect(() => {
    if (sidebarTab !== 'search') return;
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.searchUsers(searchQuery);
        if (!cancelled) setSearchResults(res.users);
      } catch {
        // Ignore
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, sidebarTab]);

  // Typing indicator emission
  const handleComposerChange = (val: string) => {
    setComposerText(val);
    if (!activeChat) return;

    const now = Date.now();
    if (now - lastTypingEmitRef.current > 1500) {
      lastTypingEmitRef.current = now;
      sendWs({
        type: 'typing:start',
        conversationId: activeChat.conversationId,
        conversationType: activeChat.type,
        targetUserId: activeChat.peer?.id,
        groupId: activeChat.group?.id,
      });
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      sendWs({
        type: 'typing:stop',
        conversationId: activeChat.conversationId,
        conversationType: activeChat.type,
        targetUserId: activeChat.peer?.id,
        groupId: activeChat.group?.id,
      });
    }, 2500);
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat) return;
    const text = composerText.trim();
    if (!text) return;

    setComposerText('');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    sendWs({
      type: 'typing:stop',
      conversationId: activeChat.conversationId,
      conversationType: activeChat.type,
      targetUserId: activeChat.peer?.id,
      groupId: activeChat.group?.id,
    });

    try {
      await api.sendTextMessage({
        conversationType: activeChat.type,
        recipientId: activeChat.peer?.id,
        groupId: activeChat.group?.id,
        text,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send message');
    }
  };

  // Voice recording
  const startRecording = async () => {
    if (!activeChat || isRecording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordingSec(0);
      setIsRecording(true);
      recorder.start();

      recordTimerRef.current = setInterval(() => {
        setRecordingSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 500);
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Microphone unavailable: ${err.message}`
          : 'Could not access microphone'
      );
    }
  };

  const stopRecording = (shouldSend: boolean) => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }

    const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
    const targetChat = activeChat;

    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      setIsRecording(false);
      setRecordingSec(0);

      if (!shouldSend || !targetChat || recordChunksRef.current.length === 0) return;
      const blob = new Blob(recordChunksRef.current, {
        type: recorder.mimeType || 'audio/webm',
      });
      try {
        await api.sendVoiceMessage({
          conversationType: targetChat.type,
          recipientId: targetChat.peer?.id,
          groupId: targetChat.group?.id,
          audioBlob: blob,
          duration,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to send voice note');
      }
    };

    recorder.stop();
  };

  const handleSendFriendRequest = async (userId: string) => {
    try {
      await api.sendFriendRequest({ userId });
      setSearchResults((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, hasPendingRequest: true } : u))
      );
      loadWorkspaceData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send request');
    }
  };

  const handleRespondRequest = async (requestId: string, action: 'accept' | 'decline') => {
    try {
      await api.respondFriendRequest(requestId, action);
      loadWorkspaceData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to respond');
    }
  };

  const handleBlockUser = async (userId: string) => {
    try {
      await api.blockUser(userId);
      if (activeChat?.peer?.id === userId) setActiveConversationId(null);
      loadWorkspaceData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to block user');
    }
  };

  const handleUnblockUser = async (userId: string) => {
    try {
      await api.unblockUser(userId);
      loadWorkspaceData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to unblock user');
    }
  };

  const handleRemoveFriend = async (userId: string) => {
    try {
      await api.removeFriend(userId);
      loadWorkspaceData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove friend');
    }
  };

  const handleAddGroupMember = async (userId: string) => {
    if (!activeChat?.group) return;
    try {
      await api.addGroupMember(activeChat.group.id, userId);
      setShowAddMember(false);
      loadWorkspaceData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add member');
    }
  };

  const incomingRequestsCount = requests.filter((r) => r.direction === 'incoming').length;
  const activeGroupForCall: GroupInfo | null = useMemo(() => {
    if (!webrtc.activeGroupCallId) return null;
    return (
      chats.find((c) => c.type === 'group' && c.group?.id === webrtc.activeGroupCallId)?.group ||
      null
    );
  }, [chats, webrtc.activeGroupCallId]);

  const activeTypers = activeConversationId ? typingByConv[activeConversationId] || [] : [];

  const renderDeliveryStatus = (msg: MessageItem) => {
    if (msg.senderId !== me.id) return null;
    if (msg.conversationType === 'dm' && msg.recipientId) {
      const isRead = msg.readBy.includes(msg.recipientId);
      const isDelivered = msg.deliveredTo.includes(msg.recipientId);
      if (isRead) {
        return <CheckCheck className="w-3.5 h-3.5 text-sky-200 dark:text-sky-300" aria-label="Read" />;
      }
      if (isDelivered) {
        return <CheckCheck className="w-3.5 h-3.5 text-teal-100/70" aria-label="Delivered" />;
      }
      return <Check className="w-3.5 h-3.5 text-teal-100/70" aria-label="Sent" />;
    }
    // Group read receipt
    const othersRead = msg.readBy.filter((id) => id !== me.id).length;
    if (othersRead > 0) {
      return <CheckCheck className="w-3.5 h-3.5 text-sky-200 dark:text-sky-300" aria-label="Read" />;
    }
    return <Check className="w-3.5 h-3.5 text-teal-100/70" aria-label="Sent" />;
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-slate-100 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 flex">
      {/* Error / Toast Notification */}
      {toastError && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium shadow-lg border border-slate-700 flex items-center gap-3">
          <span>{toastError}</span>
          <button type="button" onClick={() => setToastError(null)} aria-label="Dismiss">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Left Sidebar (hidden on mobile when a conversation is open) */}
      <aside
        className={`${
          activeConversationId ? 'hidden md:flex' : 'flex'
        } w-full md:w-[340px] lg:w-[380px] shrink-0 flex-col bg-white dark:bg-[#111923] border-r border-slate-200 dark:border-slate-800`}
      >
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 pt-safe">
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition-opacity"
          >
            <Avatar name={me.displayName} avatarUrl={me.avatarUrl} size="sm" online showOnline />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold truncate">{appConfig.appName}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono-tabular">
                @{me.username}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <PWAInstallButton compact />
            {!isPackagedDesktopOrMobile() && (
              <button
                type="button"
                onClick={() => setShowDownloadModal(true)}
                title="Download Windows & Android Build Kit"
                aria-label="Download Windows and Android kit"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-teal-600 dark:text-teal-400"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowNewGroup(true)}
              title="New Group"
              aria-label="Create new group"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              title="Toggle Dark/Light Theme"
              aria-label="Toggle theme"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              title="Settings"
              aria-label="Profile and settings"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-3 pt-3 pb-2">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1117]">
            <button
              type="button"
              onClick={() => setSidebarTab('chats')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                sidebarTab === 'chats'
                  ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Chats
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('friends')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                sidebarTab === 'friends'
                  ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Friends {incomingRequestsCount > 0 ? `(${incomingRequestsCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('search')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                sidebarTab === 'search'
                  ? 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Find Users
            </button>
          </div>
        </div>

        {/* Search Box when in Find Users */}
        {sidebarTab === 'search' && (
          <div className="px-3 pb-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by @username or name..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>
        )}

        {/* Sidebar Scroll Content */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
          {sidebarTab === 'chats' && (
            <>
              {chats.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No conversations yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Use Find Users to search by username and add friends, or create a group chat.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSidebarTab('search')}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white transition-colors"
                  >
                    Find Users
                  </button>
                </div>
              ) : (
                chats.map((chat) => {
                  const isActive = chat.conversationId === activeConversationId;
                  const title =
                    chat.type === 'dm' ? chat.peer?.displayName || 'User' : chat.group?.name || 'Group';
                  const avatarUrl =
                    chat.type === 'dm' ? chat.peer?.avatarUrl : chat.group?.avatarUrl;
                  const isTyping = (typingByConv[chat.conversationId] || []).length > 0;

                  return (
                    <button
                      key={chat.conversationId}
                      type="button"
                      onClick={() => openConversation(chat.conversationId)}
                      className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors ${
                        isActive
                          ? 'bg-teal-50/80 dark:bg-teal-950/35'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <Avatar
                        name={title}
                        avatarUrl={avatarUrl}
                        size="md"
                        online={chat.type === 'dm' ? Boolean(chat.peer?.online) : false}
                        showOnline={chat.type === 'dm'}
                        isGroup={chat.type === 'group'}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm truncate text-slate-900 dark:text-slate-100">
                            {title}
                          </span>
                          {chat.lastMessage && (
                            <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                              {formatMessageTime(chat.lastMessage.createdAt)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {isTyping ? (
                              <span className="text-teal-600 dark:text-teal-400 font-medium">
                                Typing...
                              </span>
                            ) : chat.lastMessage ? (
                              chat.lastMessage.kind === 'voice' ? (
                                'Voice message'
                              ) : (
                                chat.lastMessage.text
                              )
                            ) : chat.type === 'group' ? (
                              `${chat.group?.members.length || 1} members`
                            ) : (
                              'Start a conversation'
                            )}
                          </p>
                          {chat.unreadCount > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-teal-600 text-white text-[11px] font-mono-tabular font-semibold inline-flex items-center justify-center shrink-0">
                              {chat.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </>
          )}

          {sidebarTab === 'friends' && (
            <div className="p-3 space-y-4">
              {requests.length > 0 && (
                <div className="space-y-2">
                  <p className="px-1 text-xs font-semibold text-slate-500">Friend Requests</p>
                  {requests.map((req) => (
                    <div
                      key={req.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={req.user?.displayName || 'User'}
                          avatarUrl={req.user?.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {req.user?.displayName || 'Unknown'}
                          </p>
                          <p className="text-xs text-slate-500 font-mono-tabular truncate">
                            @{req.user?.username} · {req.direction}
                          </p>
                        </div>
                      </div>
                      {req.direction === 'incoming' ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRespondRequest(req.id, 'accept')}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-teal-600 text-white hover:bg-teal-700"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondRequest(req.id, 'decline')}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700"
                          >
                            Decline
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Pending</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1">
                <p className="px-1 text-xs font-semibold text-slate-500">
                  Friends ({friends.length})
                </p>
                {friends.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 text-center">
                    No friends added yet. Search by username in Find Users.
                  </p>
                ) : (
                  friends.map((friend) => (
                    <button
                      key={friend.id}
                      type="button"
                      onClick={() => openDirectChatWithUser(friend)}
                      className="w-full p-2.5 rounded-xl flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left"
                    >
                      <Avatar
                        name={friend.displayName}
                        avatarUrl={friend.avatarUrl}
                        size="sm"
                        online={friend.online}
                        showOnline
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{friend.displayName}</p>
                        <p className="text-xs text-slate-500 truncate">
                          @{friend.username} · {friend.online ? 'Online' : 'Offline'}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {sidebarTab === 'search' && (
            <div className="p-3 space-y-2">
              {searching ? (
                <p className="text-xs text-slate-500 p-4 text-center">Searching directory...</p>
              ) : searchResults.length === 0 ? (
                <p className="text-xs text-slate-500 p-4 text-center">
                  No users matched your search. Register another account in a second window to test real-time messaging.
                </p>
              ) : (
                searchResults.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={u.displayName}
                        avatarUrl={u.avatarUrl}
                        size="sm"
                        online={u.online}
                        showOnline
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{u.displayName}</p>
                        <p className="text-xs text-slate-500 font-mono-tabular truncate">
                          @{u.username}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openDirectChatWithUser(u)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                      >
                        Message
                      </button>
                      {u.isFriend ? (
                        <span className="p-1.5 text-teal-600 dark:text-teal-400" title="Friends">
                          <UserCheck className="w-4 h-4" />
                        </span>
                      ) : u.hasPendingRequest ? (
                        <span className="text-xs text-slate-400 px-1.5">Pending</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSendFriendRequest(u.id)}
                          aria-label="Add friend"
                          title="Add Friend"
                          className="p-2 rounded-lg bg-teal-600 text-white hover:bg-teal-700"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Conversation Pane */}
      <main
        className={`${
          activeConversationId ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col bg-slate-50 dark:bg-[#0B1117] min-w-0`}
      >
        {!activeChat ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <img
              src={appLogo}
              alt={appConfig.appName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-800 mb-5"
            />
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Welcome to {appConfig.appName}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mt-2 leading-relaxed">
              Select a conversation on the left, search by username to add friends, or start a
              group chat with voice calling.
            </p>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <header className="px-4 py-3 bg-white dark:bg-[#111923] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 pt-safe">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveConversationId(null)}
                  aria-label="Back to chats"
                  className="md:hidden w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                {activeChat.type === 'dm' && activeChat.peer ? (
                  <>
                    <Avatar
                      name={activeChat.peer.displayName}
                      avatarUrl={activeChat.peer.avatarUrl}
                      size="md"
                      online={activeChat.peer.online}
                      showOnline
                    />
                    <div className="min-w-0">
                      <h2 className="font-display text-sm sm:text-base font-bold truncate">
                        {activeChat.peer.displayName}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {activeTypers.length > 0 ? (
                          <span className="text-teal-600 dark:text-teal-400 font-medium">
                            Typing...
                          </span>
                        ) : activeChat.peer.online ? (
                          'Online'
                        ) : (
                          formatLastSeen(activeChat.peer.lastSeenAt)
                        )}
                      </p>
                    </div>
                  </>
                ) : activeChat.group ? (
                  <>
                    <Avatar name={activeChat.group.name} size="md" isGroup />
                    <div className="min-w-0">
                      <h2 className="font-display text-sm sm:text-base font-bold truncate">
                        {activeChat.group.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {activeTypers.length > 0
                          ? 'Someone is typing...'
                          : `${activeChat.group.members.length} members`}
                      </p>
                    </div>
                  </>
                ) : null}
              </div>

              {/* Call & Info Controls */}
              <div className="flex items-center gap-1.5 shrink-0">
                {activeChat.type === 'dm' && activeChat.peer && (
                  <>
                    <button
                      type="button"
                      onClick={() => webrtc.startCall(activeChat.peer!, 'audio')}
                      title="Voice Call"
                      aria-label="Start voice call"
                      className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => webrtc.startCall(activeChat.peer!, 'video')}
                      title="Video Call"
                      aria-label="Start video call"
                      className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPeerInfo(true)}
                      title="Contact Info, Block & Report"
                      aria-label="Contact info"
                      className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </>
                )}

                {activeChat.type === 'group' && activeChat.group && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (webrtc.activeGroupCallId === activeChat.group!.id) {
                          webrtc.leaveGroupCall();
                        } else {
                          webrtc.joinGroupCall(activeChat.group!.id);
                        }
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        webrtc.activeGroupCallId === activeChat.group.id
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-teal-600 text-white hover:bg-teal-700'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>
                        {webrtc.activeGroupCallId === activeChat.group.id
                          ? 'Leave Voice'
                          : activeChat.group.activeCallParticipants.length > 0
                            ? `Join Voice (${activeChat.group.activeCallParticipants.length})`
                            : 'Group Voice'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddMember((v) => !v)}
                      title="Add Member"
                      aria-label="Add group member"
                      className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      <Users className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </header>

            {/* Quick Add Member Panel for Group */}
            {showAddMember && activeChat.type === 'group' && activeChat.group && (
              <div className="px-4 py-3 bg-white dark:bg-[#111923] border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Add Friends to {activeChat.group.name}
                  </p>
                  <button type="button" onClick={() => setShowAddMember(false)}>
                    <X className="w-4 h-4 text-slate-400" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {friends
                    .filter((f) => !activeChat.group!.memberIds.includes(f.id))
                    .map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => handleAddGroupMember(f.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-teal-600 hover:text-white transition-colors"
                      >
                        + {f.displayName} (@{f.username})
                      </button>
                    ))}
                  {friends.filter((f) => !activeChat.group!.memberIds.includes(f.id)).length === 0 && (
                    <span className="text-xs text-slate-500">All friends are already members.</span>
                  )}
                </div>
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3">
              {activeMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No messages yet. Say hello or record a voice message below.
                  </p>
                </div>
              ) : (
                activeMessages.map((msg) => {
                  const isOwn = msg.senderId === me.id;
                  const sender =
                    activeChat.type === 'group'
                      ? activeChat.group?.members.find((m) => m.id === msg.senderId)
                      : undefined;

                  if (msg.kind === 'call_log') {
                    return (
                      <div key={msg.id} className="flex justify-center">
                        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 py-1">
                          {msg.text} · {formatMessageTime(msg.createdAt)}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] sm:max-w-[68%] rounded-2xl px-4 py-2.5 shadow-xs ${
                          isOwn
                            ? 'bg-teal-600 text-white rounded-br-sm'
                            : 'bg-white dark:bg-[#17212D] text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-800 rounded-bl-sm'
                        }`}
                      >
                        {!isOwn && sender && (
                          <p className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 mb-1">
                            {sender.displayName}
                          </p>
                        )}

                        {msg.kind === 'voice' ? (
                          <VoiceMessagePlayer
                            mediaUrl={msg.mediaUrl}
                            durationSec={msg.mediaDuration}
                            isOwn={isOwn}
                          />
                        ) : (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                            {msg.text}
                          </p>
                        )}

                        <div
                          className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono-tabular ${
                            isOwn ? 'text-teal-100/80' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          <span>{formatMessageTime(msg.createdAt)}</span>
                          {renderDeliveryStatus(msg)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Bottom Composer */}
            <footer className="px-4 py-3 bg-white dark:bg-[#111923] border-t border-slate-200 dark:border-slate-800 pb-safe">
              {isRecording ? (
                <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900">
                  <div className="flex items-center gap-3">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                    <span className="text-sm font-medium text-rose-700 dark:text-rose-300">
                      Recording voice message...
                    </span>
                    <span className="text-sm font-mono-tabular text-rose-600 dark:text-rose-400">
                      {Math.floor(recordingSec / 60)}:{String(recordingSec % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stopRecording(false)}
                      aria-label="Discard recording"
                      className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-600 flex items-center justify-center border border-slate-200 dark:border-slate-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stopRecording(true)}
                      aria-label="Send voice message"
                      className="px-4 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Send</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSendText} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={startRecording}
                    title="Record voice message"
                    aria-label="Record voice message"
                    className="w-11 h-11 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
                  >
                    <Mic className="w-5 h-5" />
                  </button>

                  <input
                    type="text"
                    value={composerText}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    placeholder="Write a message..."
                    className="flex-1 min-w-0 h-11 px-4 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />

                  <button
                    type="submit"
                    disabled={!composerText.trim()}
                    aria-label="Send message"
                    className="w-11 h-11 shrink-0 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </footer>
          </>
        )}
      </main>

      {/* Modals & WebRTC Call Overlays */}
      {showSettings && (
        <SettingsModal
          user={me}
          blockedUsers={blockedUsers}
          theme={theme}
          notificationsEnabled={notificationsEnabled}
          onToggleNotifications={handleToggleNotifications}
          onToggleTheme={onToggleTheme}
          onUserUpdated={(updated) => setMe(updated)}
          onUnblock={handleUnblockUser}
          onLogout={() => {
            wsRef.current?.close();
            setAuthToken(null);
            onLoggedOut();
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showNewGroup && (
        <NewGroupModal
          friends={friends}
          onCreated={loadWorkspaceData}
          onClose={() => setShowNewGroup(false)}
        />
      )}

      {showPeerInfo && activeChat?.type === 'dm' && activeChat.peer && (
        <PeerActionsModal
          peer={activeChat.peer}
          isFriend={friends.some((f) => f.id === activeChat.peer!.id)}
          onRemoveFriend={handleRemoveFriend}
          onBlock={handleBlockUser}
          onReportSubmitted={() => showToast('Report submitted.')}
          onClose={() => setShowPeerInfo(false)}
        />
      )}

      <CallOverlay
        incomingCall={webrtc.incomingCall}
        activeCall={webrtc.activeCall}
        localStream={webrtc.localStream}
        remoteStream={webrtc.remoteStream}
        isMuted={webrtc.isMuted}
        isCameraOff={webrtc.isCameraOff}
        onAccept={webrtc.acceptIncomingCall}
        onReject={webrtc.rejectIncomingCall}
        onHangUp={webrtc.hangUpCall}
        onToggleMute={webrtc.toggleMute}
        onToggleCamera={webrtc.toggleCamera}
        activeGroup={activeGroupForCall}
        groupCallStreams={webrtc.groupCallStreams}
        groupMuted={webrtc.groupMuted}
        onLeaveGroupCall={webrtc.leaveGroupCall}
        onToggleGroupMute={webrtc.toggleGroupMute}
      />
      {showDownloadModal && <DownloadModal onClose={() => setShowDownloadModal(false)} />}
    </div>
  );
};
