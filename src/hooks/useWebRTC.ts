import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveCallState, IncomingCallState, PublicUser } from '../types/chat';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface UseWebRTCParams {
  currentUserId: string | null;
  sendWs: (payload: Record<string, unknown>) => void;
  onError: (msg: string) => void;
  onCallLogged?: (peerId: string, summary: string) => void;
}

export function useWebRTC({ currentUserId, sendWs, onError, onCallLogged }: UseWebRTCParams) {
  const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);

  // Group voice call state
  const [activeGroupCallId, setActiveGroupCallId] = useState<string | null>(null);
  const [groupCallStreams, setGroupCallStreams] = useState<Record<string, MediaStream>>({});
  const [groupMuted, setGroupMuted] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<ActiveCallState | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  // Group mesh refs
  const groupPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const groupLocalStreamRef = useRef<MediaStream | null>(null);
  const activeGroupCallIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    activeGroupCallIdRef.current = activeGroupCallId;
  }, [activeGroupCallId]);

  const cleanupOneToOne = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setActiveCall(null);
    setIsMuted(false);
    setIsCameraOff(false);
  }, []);

  const createPeerConnection = useCallback(
    (targetUserId: string, callId: string) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      const inboundStream = new MediaStream();
      setRemoteStream(inboundStream);

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => {
          inboundStream.addTrack(track);
        });
        if (event.streams.length === 0 && event.track) {
          inboundStream.addTrack(event.track);
        }
        setRemoteStream(new MediaStream(inboundStream.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'call:ice',
            callId,
            targetUserId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setActiveCall((prev) =>
            prev ? { ...prev, status: 'connected', startedAt: prev.startedAt || Date.now() } : null
          );
        } else if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed' ||
          pc.connectionState === 'disconnected'
        ) {
          cleanupOneToOne();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [cleanupOneToOne, sendWs]
  );

  const startCall = useCallback(
    async (peer: PublicUser, callType: 'audio' | 'video') => {
      if (activeCallRef.current || activeGroupCallIdRef.current) {
        onError('You are already in an active call.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callType === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);

        const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const pc = createPeerConnection(peer.id, callId);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        setActiveCall({
          callId,
          peer,
          callType,
          direction: 'outgoing',
          status: 'ringing',
          startedAt: null,
        });

        sendWs({
          type: 'call:offer',
          callId,
          targetUserId: peer.id,
          callType,
          offer,
        });
      } catch (err) {
        cleanupOneToOne();
        onError(
          err instanceof Error
            ? `Could not access ${callType === 'video' ? 'camera/microphone' : 'microphone'}: ${err.message}`
            : 'Unable to start call'
        );
      }
    },
    [cleanupOneToOne, createPeerConnection, onError, sendWs]
  );

  const acceptIncomingCall = useCallback(async () => {
    const incoming = incomingCall;
    if (!incoming || !incoming.fromUser) return;
    setIncomingCall(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: incoming.callType === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = createPeerConnection(incoming.fromUserId, incoming.callId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(incoming.offer));
      for (const candidate of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      setActiveCall({
        callId: incoming.callId,
        peer: incoming.fromUser,
        callType: incoming.callType,
        direction: 'incoming',
        status: 'connecting',
        startedAt: null,
      });

      sendWs({
        type: 'call:answer',
        callId: incoming.callId,
        targetUserId: incoming.fromUserId,
        answer,
      });
    } catch (err) {
      cleanupOneToOne();
      sendWs({
        type: 'call:reject',
        callId: incoming.callId,
        targetUserId: incoming.fromUserId,
      });
      onError(err instanceof Error ? err.message : 'Failed to answer call');
    }
  }, [cleanupOneToOne, createPeerConnection, incomingCall, onError, sendWs]);

  const rejectIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    sendWs({
      type: 'call:reject',
      callId: incomingCall.callId,
      targetUserId: incomingCall.fromUserId,
    });
    setIncomingCall(null);
  }, [incomingCall, sendWs]);

  const hangUpCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current) {
      sendWs({
        type: 'call:end',
        callId: current.callId,
        targetUserId: current.peer.id,
      });
      if (current.startedAt && onCallLogged) {
        const secs = Math.max(1, Math.round((Date.now() - current.startedAt) / 1000));
        onCallLogged(
          current.peer.id,
          `${current.callType === 'video' ? 'Video' : 'Voice'} call ended · ${Math.floor(secs / 60)}m ${secs % 60}s`
        );
      }
    }
    cleanupOneToOne();
  }, [cleanupOneToOne, onCallLogged, sendWs]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextOff = !isCameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setIsCameraOff(nextOff);
  }, [isCameraOff]);

  // Group Voice Call Mesh
  const leaveGroupCall = useCallback(() => {
    const gid = activeGroupCallIdRef.current;
    if (gid) {
      sendWs({ type: 'group_call:leave', groupId: gid });
    }
    for (const pc of groupPeersRef.current.values()) {
      pc.close();
    }
    groupPeersRef.current.clear();
    if (groupLocalStreamRef.current) {
      groupLocalStreamRef.current.getTracks().forEach((t) => t.stop());
      groupLocalStreamRef.current = null;
    }
    setActiveGroupCallId(null);
    setGroupCallStreams({});
    setGroupMuted(false);
  }, [sendWs]);

  const createGroupPeer = useCallback(
    (groupId: string, peerUserId: string) => {
      const existing = groupPeersRef.current.get(peerUserId);
      if (existing) existing.close();

      const pc = new RTCPeerConnection(ICE_SERVERS);
      if (groupLocalStreamRef.current) {
        groupLocalStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, groupLocalStreamRef.current!);
        });
      }

      const remoteAudio = new MediaStream();
      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((t) => remoteAudio.addTrack(t));
        if (event.streams.length === 0 && event.track) {
          remoteAudio.addTrack(event.track);
        }
        setGroupCallStreams((prev) => ({
          ...prev,
          [peerUserId]: new MediaStream(remoteAudio.getTracks()),
        }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'group_call:signal',
            groupId,
            targetUserId: peerUserId,
            signal: { ice: event.candidate.toJSON() },
          });
        }
      };

      groupPeersRef.current.set(peerUserId, pc);
      return pc;
    },
    [sendWs]
  );

  const joinGroupCall = useCallback(
    async (groupId: string) => {
      if (activeCallRef.current) {
        onError('Finish your current 1-on-1 call before joining a group call.');
        return;
      }
      if (activeGroupCallIdRef.current === groupId) return;
      if (activeGroupCallIdRef.current) leaveGroupCall();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        groupLocalStreamRef.current = stream;
        setActiveGroupCallId(groupId);
        sendWs({ type: 'group_call:join', groupId });
      } catch (err) {
        onError(
          err instanceof Error
            ? `Microphone access needed for group voice call: ${err.message}`
            : 'Microphone access denied'
        );
      }
    },
    [leaveGroupCall, onError, sendWs]
  );

  const toggleGroupMute = useCallback(() => {
    if (!groupLocalStreamRef.current) return;
    const next = !groupMuted;
    groupLocalStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setGroupMuted(next);
  }, [groupMuted]);

  const handleSignalingEvent = useCallback(
    async (event: { type: string; [key: string]: unknown }) => {
      switch (event.type) {
        case 'call:offer': {
          if (activeCallRef.current || activeGroupCallIdRef.current) {
            sendWs({
              type: 'call:reject',
              callId: event.callId,
              targetUserId: event.fromUserId,
            });
            return;
          }
          setIncomingCall({
            callId: String(event.callId),
            fromUserId: String(event.fromUserId),
            fromUser: (event.fromUser as PublicUser) || null,
            callType: event.callType === 'video' ? 'video' : 'audio',
            offer: event.offer as RTCSessionDescriptionInit,
          });
          break;
        }

        case 'call:answer': {
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(event.answer as RTCSessionDescriptionInit));
          for (const c of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          pendingIceRef.current = [];
          setActiveCall((prev) =>
            prev ? { ...prev, status: 'connected', startedAt: prev.startedAt || Date.now() } : null
          );
          break;
        }

        case 'call:ice': {
          const candidate = event.candidate as RTCIceCandidateInit;
          if (!candidate) return;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(candidate);
          }
          break;
        }

        case 'call:reject':
        case 'call:unavailable': {
          cleanupOneToOne();
          onError(typeof event.reason === 'string' ? event.reason : 'Call declined or unavailable');
          break;
        }

        case 'call:end': {
          setIncomingCall(null);
          cleanupOneToOne();
          break;
        }

        case 'group_call:peers': {
          const groupId = String(event.groupId);
          const peers = (event.peers as string[]) || [];
          for (const peerId of peers) {
            if (peerId === currentUserId) continue;
            const pc = createGroupPeer(groupId, peerId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'group_call:signal',
              groupId,
              targetUserId: peerId,
              signal: { offer },
            });
          }
          break;
        }

        case 'group_call:left': {
          const leftUserId = String(event.userId);
          const pc = groupPeersRef.current.get(leftUserId);
          if (pc) {
            pc.close();
            groupPeersRef.current.delete(leftUserId);
          }
          setGroupCallStreams((prev) => {
            const copy = { ...prev };
            delete copy[leftUserId];
            return copy;
          });
          break;
        }

        case 'group_call:signal': {
          const groupId = String(event.groupId);
          if (activeGroupCallIdRef.current !== groupId) return;
          const fromUserId = String(event.fromUserId);
          const signal = event.signal as {
            offer?: RTCSessionDescriptionInit;
            answer?: RTCSessionDescriptionInit;
            ice?: RTCIceCandidateInit;
          };

          let pc = groupPeersRef.current.get(fromUserId);
          if (signal.offer) {
            if (!pc) pc = createGroupPeer(groupId, fromUserId);
            await pc.setRemoteDescription(new RTCSessionDescription(signal.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'group_call:signal',
              groupId,
              targetUserId: fromUserId,
              signal: { answer },
            });
          } else if (signal.answer && pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.answer));
          } else if (signal.ice && pc) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.ice)).catch(() => {});
          }
          break;
        }
      }
    },
    [cleanupOneToOne, createGroupPeer, currentUserId, onError, sendWs]
  );

  useEffect(() => {
    return () => {
      cleanupOneToOne();
      leaveGroupCall();
    };
  }, [cleanupOneToOne, leaveGroupCall]);

  return {
    incomingCall,
    activeCall,
    localStream,
    remoteStream,
    isMuted,
    isCameraOff,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    hangUpCall,
    toggleMute,
    toggleCamera,
    activeGroupCallId,
    groupCallStreams,
    groupMuted,
    joinGroupCall,
    leaveGroupCall,
    toggleGroupMute,
    handleSignalingEvent,
  };
}
