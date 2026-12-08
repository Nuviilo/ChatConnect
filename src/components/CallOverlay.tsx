import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import type { ActiveCallState, GroupInfo, IncomingCallState } from '../types/chat';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  incomingCall: IncomingCallState | null;
  activeCall: ActiveCallState | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  onAccept: () => void;
  onReject: () => void;
  onHangUp: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  // Group voice call
  activeGroup: GroupInfo | null;
  groupCallStreams: Record<string, MediaStream>;
  groupMuted: boolean;
  onLeaveGroupCall: () => void;
  onToggleGroupMute: () => void;
}

const RemoteAudioTrack: React.FC<{ stream: MediaStream }> = ({ stream }) => {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
    }
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline />;
};

export const CallOverlay: React.FC<CallOverlayProps> = ({
  incomingCall,
  activeCall,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  onAccept,
  onReject,
  onHangUp,
  onToggleMute,
  onToggleCamera,
  activeGroup,
  groupCallStreams,
  groupMuted,
  onLeaveGroupCall,
  onToggleGroupMute,
}) => {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, activeCall]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, activeCall]);

  useEffect(() => {
    if (!activeCall?.startedAt) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - activeCall.startedAt!) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeCall?.startedAt]);

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <>
      {/* Hidden audio elements for active group voice call */}
      {Object.entries(groupCallStreams).map(([peerId, stream]) => (
        <RemoteAudioTrack key={peerId} stream={stream} />
      ))}

      {/* Active Group Voice Call Floating Bar */}
      {activeGroup && (
        <div className="fixed bottom-4 right-4 z-50 w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-2xl p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-teal-600/20 text-teal-400 flex items-center justify-center shrink-0">
                <Volume2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{activeGroup.name}</p>
                <p className="text-xs text-slate-400 font-mono-tabular">
                  Group voice · {Object.keys(groupCallStreams).length + 1} connected
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleGroupMute}
                aria-label={groupMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                  groupMuted ? 'bg-amber-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
              >
                {groupMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onLeaveGroupCall}
                aria-label="Leave group call"
                className="w-10 h-10 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center transition-colors"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Incoming 1-on-1 Call Modal */}
      {incomingCall && !activeCall && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-center space-y-5">
            <div className="flex justify-center">
              <Avatar
                name={incomingCall.fromUser?.displayName || 'Caller'}
                avatarUrl={incomingCall.fromUser?.avatarUrl}
                size="xl"
              />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {incomingCall.fromUser?.displayName || 'Unknown User'}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Incoming {incomingCall.callType === 'video' ? 'video' : 'voice'} call
              </p>
            </div>
            <div className="flex items-center justify-center gap-6 pt-2">
              <button
                type="button"
                onClick={onReject}
                className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg transition-colors"
                aria-label="Decline call"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={onAccept}
                className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-lg transition-colors"
                aria-label="Accept call"
              >
                {incomingCall.callType === 'video' ? (
                  <Video className="w-6 h-6" />
                ) : (
                  <Phone className="w-6 h-6" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active 1-on-1 Call Overlay */}
      {activeCall && (
        <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col justify-between p-4 sm:p-6">
          <audio ref={remoteAudioRef} autoPlay playsInline />

          <div className="flex items-center justify-between">
            <div>
              <p className="font-display text-lg font-bold">{activeCall.peer.displayName}</p>
              <p className="text-xs text-slate-400 font-mono-tabular">
                {activeCall.status === 'connected'
                  ? formatTimer(elapsedSec)
                  : activeCall.status === 'ringing'
                    ? 'Calling...'
                    : 'Connecting...'}
              </p>
            </div>
          </div>

          <div className="relative flex-1 my-4 rounded-3xl overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center">
            {activeCall.callType === 'video' ? (
              <>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-4 right-4 w-32 sm:w-44 aspect-video rounded-2xl overflow-hidden bg-slate-800 border border-slate-700 shadow-xl">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                </div>
              </>
            ) : (
              <div className="text-center space-y-4">
                <Avatar
                  name={activeCall.peer.displayName}
                  avatarUrl={activeCall.peer.avatarUrl}
                  size="xl"
                />
                <p className="text-sm text-slate-300">
                  {activeCall.status === 'connected' ? 'Encrypted voice call active' : 'Ringing...'}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-4 pb-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                isMuted ? 'bg-amber-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {activeCall.callType === 'video' && (
              <button
                type="button"
                onClick={onToggleCamera}
                aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                  isCameraOff
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
              >
                {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            )}

            <button
              type="button"
              onClick={onHangUp}
              aria-label="End call"
              className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center transition-colors"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
