import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize2 } from 'lucide-react';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface DomTakAudioPlayerProps {
  src: string;
  compact?: boolean;
  className?: string;
}

/**
 * Custom Branded DomTak Audio Player — replaces Chrome/OS native <audio controls>
 * (ZERO native download button, clean dark zinc + violet scrubber).
 */
export const DomTakAudioPlayer: React.FC<DomTakAudioPlayerProps> = ({ src, compact = false, className = '' }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
  }, [src]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  };

  const onSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = val;
      setCurrent(val);
    }
  };

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div
      dir="ltr"
      onContextMenu={(e) => e.preventDefault()}
      className={`flex items-center gap-2.5 rounded-xl bg-zinc-950 border border-zinc-800 ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
      } ${className}`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={() => setCurrent(audioRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onEnded={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />
      <button
        type="button"
        onClick={togglePlay}
        className={`${
          compact ? 'w-7 h-7' : 'w-8 h-8'
        } rounded-full bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shrink-0 cursor-pointer transition`}
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 translate-x-[1px]" />}
      </button>

      <div className="flex-1 flex flex-col gap-1 min-w-0">
        <div className="relative h-1.5 rounded-full bg-zinc-800 overflow-hidden">
          <div className="absolute inset-y-0 left-0 bg-violet-500 rounded-full pointer-events-none" style={{ width: `${pct}%` }} />
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={current}
            onChange={onSeek}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 leading-none">
          <span>{fmtTime(current)}</span>
          <span>{fmtTime(duration)}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={toggleMute}
        className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer shrink-0"
      >
        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
};

interface DomTakVideoPlayerProps {
  src: string;
  poster?: string;
  className?: string;
}

/**
 * Custom Branded DomTak Video Player — replaces Chrome/OS native <video controls>
 * (ZERO native download button, clean Play/Pause, seek bar, mute, fullscreen).
 */
export const DomTakVideoPlayer: React.FC<DomTakVideoPlayerProps> = ({ src, poster, className = '' }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  };

  const goFullscreen = () => {
    const el = videoRef.current as any;
    if (!el) return;
    if (el.requestFullscreen) el.requestFullscreen();
    else if (el.webkitEnterFullscreen) el.webkitEnterFullscreen();
  };

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div
      dir="ltr"
      onContextMenu={(e) => e.preventDefault()}
      className={`rounded-xl overflow-hidden bg-black border border-zinc-800 ${className}`}
    >
      <div className="relative cursor-pointer" onClick={togglePlay}>
        <video
          ref={videoRef}
          src={src}
          poster={poster}
          playsInline
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          className="w-full max-h-72 object-contain bg-black"
          onTimeUpdate={() => setCurrent(videoRef.current?.currentTime || 0)}
          onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
          onEnded={() => setPlaying(false)}
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
        />
        {!playing && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <div className="w-12 h-12 rounded-full bg-violet-600/90 text-white flex items-center justify-center shadow-lg">
              <Play className="w-5 h-5 translate-x-[1px]" />
            </div>
          </div>
        )}
      </div>
      <div className="px-3 py-2 bg-zinc-950 border-t border-zinc-900 flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          className="w-7 h-7 rounded-full bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 translate-x-[1px]" />}
        </button>
        <div className="flex-1 relative h-1.5 rounded-full bg-zinc-800 overflow-hidden">
          <div className="absolute inset-y-0 left-0 bg-violet-500 rounded-full pointer-events-none" style={{ width: `${pct}%` }} />
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={current}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (videoRef.current) {
                videoRef.current.currentTime = v;
                setCurrent(v);
              }
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
        <span className="text-[10px] font-mono text-zinc-400 shrink-0">
          {fmtTime(current)} / {fmtTime(duration)}
        </span>
        <button type="button" onClick={toggleMute} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
        <button type="button" onClick={goFullscreen} className="p-1 text-zinc-400 hover:text-white cursor-pointer">
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
