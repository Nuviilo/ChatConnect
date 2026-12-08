import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import { getAuthenticatedMediaUrl } from '../services/api';

interface VoiceMessagePlayerProps {
  mediaUrl: string | null;
  durationSec: number | null;
  isOwn: boolean;
}

function formatSeconds(secs: number): string {
  const safe = Math.max(0, Math.round(secs));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const VoiceMessagePlayer: React.FC<VoiceMessagePlayerProps> = ({
  mediaUrl,
  durationSec,
  isOwn,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(durationSec || 1);

  const playUrl = getAuthenticatedMediaUrl(mediaUrl, false);
  const downloadUrl = getAuthenticatedMediaUrl(mediaUrl, true);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalDuration(audio.duration);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !playUrl) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = val;
    }
    setCurrentTime(val);
  };

  const progressPct = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;

  return (
    <div className="flex items-center gap-2.5 min-w-[220px] sm:min-w-[260px] py-1">
      {playUrl && <audio ref={audioRef} src={playUrl} preload="metadata" />}

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center transition-colors ${
          isOwn
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-teal-600 hover:bg-teal-700 text-white'
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="relative flex items-center">
          <div
            className={`w-full h-1.5 rounded-full overflow-hidden ${
              isOwn ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-700'
            }`}
          >
            <div
              className={`h-full transition-all duration-100 ${
                isOwn ? 'bg-white' : 'bg-teal-600 dark:bg-teal-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={totalDuration || 1}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            aria-label="Seek voice message"
            className="absolute inset-0 w-full opacity-0 cursor-pointer"
          />
        </div>
        <div
          className={`mt-1 flex items-center justify-between text-[11px] font-mono-tabular ${
            isOwn ? 'text-teal-50/90' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span>{formatSeconds(playing ? currentTime : totalDuration)}</span>
          <span>Voice note</span>
        </div>
      </div>

      {downloadUrl && (
        <a
          href={downloadUrl}
          download={`voice-message.webm`}
          aria-label="Download voice message"
          title="Download voice message"
          className={`w-9 h-9 shrink-0 rounded-full inline-flex items-center justify-center transition-colors ${
            isOwn
              ? 'hover:bg-white/20 text-white/90'
              : 'hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Download className="w-4 h-4" />
        </a>
      )}
    </div>
  );
};
