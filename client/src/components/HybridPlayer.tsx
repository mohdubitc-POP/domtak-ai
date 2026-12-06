import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Video,
  Headphones,
  Car,
  X,
  Heart,
  DollarSign,
  FileCheck2,
  Maximize2,
  Minimize2,
  Settings2,
  ArrowRight,
  ArrowLeft
} from 'lucide-react';
import type { Track } from '../types';
import type { Lang } from '../i18n';

interface HybridPlayerProps {
  lang: Lang;
  isPaidSubscriber?: boolean;
  track: Track | null;
  allTracks?: Track[];
  isPlaying: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onLike: (track: Track) => void;
  onOpenTip: (track: Track) => void;
  onOpenLicense: (track: Track) => void;
  onSelectArtist?: (artistId: string) => void;
  onSelectTrack?: (track: Track) => void;
  onSelectHashtag?: (tag: string) => void;
  onTriggerMidRollAd?: (track: Track) => void;
  collapseSignal?: number;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const HybridPlayer: React.FC<HybridPlayerProps> = ({
  lang,
  isPaidSubscriber = false,
  track,
  allTracks = [],
  isPlaying,
  onTogglePlay,
  onNext,
  onPrev,
  onLike,
  onOpenTip,
  onOpenLicense,
  onSelectArtist,
  onSelectTrack,
  onSelectHashtag,
  onTriggerMidRollAd,
  collapseSignal = 0
}) => {
  const ar = lang === 'ar';
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const midRollFiredRef = useRef<string | null>(null);

  const [mode, setMode] = useState<'audio' | 'video'>('audio');
  const [carMode, setCarMode] = useState(false);
  const [expandedVideo, setExpandedVideo] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);

  // HLS Adaptive Bitrate Quality State
  const [hlsLevels, setHlsLevels] = useState<{ index: number; height: number; bitrate: number }[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1); // -1 = Auto ABR
  const [activeHeight, setActiveHeight] = useState<number | null>(null);

  // Attach hls.js to <video> whenever track.hlsUrl changes
  useEffect(() => {
    const videoEl = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsLevels([]);
    setSelectedLevel(-1);
    setActiveHeight(null);

    if (!videoEl || !track?.hasVideo) return;

    if (track.hlsUrl && Hls.isSupported()) {
      const hls = new Hls({ autoStartLoad: true, startLevel: -1 });
      hlsRef.current = hls;
      hls.loadSource(track.hlsUrl);
      hls.attachMedia(videoEl);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        setHlsLevels(
          data.levels.map((lvl, idx) => ({
            index: idx,
            height: lvl.height,
            bitrate: lvl.bitrate
          }))
        );
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) setActiveHeight(lvl.height);
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    } else if (track.hlsUrl && videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      // Native Safari HLS
      videoEl.src = track.hlsUrl;
    } else if (track.videoUrl) {
      videoEl.src = track.videoUrl;
    }
  }, [track?.id, track?.hlsUrl, track?.videoUrl, track?.hasVideo]);

  const handleQualityChange = (levelIndex: number) => {
    setSelectedLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const activeMedia = () => (mode === 'video' && track?.hasVideo ? videoRef.current : audioRef.current);

  // Collapse video overlay whenever user clicks a Main Header nav item or presses Escape
  useEffect(() => {
    if (collapseSignal > 0) setExpandedVideo(false);
  }, [collapseSignal]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpandedVideo(false);
        setCarMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // If track has no video, force audio mode
  useEffect(() => {
    if (track && !track.hasVideo && mode === 'video') {
      setMode('audio');
      setExpandedVideo(false);
    }
  }, [track, mode]);

  // Register MediaSession API for CarPlay / Android Auto / Lock Screen controls
  useEffect(() => {
    if (!track || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artistName,
      album: `${track.genre} • DomTak.ai`
    });
    navigator.mediaSession.setActionHandler('play', onTogglePlay);
    navigator.mediaSession.setActionHandler('pause', onTogglePlay);
    navigator.mediaSession.setActionHandler('nexttrack', onNext);
    navigator.mediaSession.setActionHandler('previoustrack', onPrev);
  }, [track, onTogglePlay, onNext, onPrev]);

  // Sync play/pause on active element
  useEffect(() => {
    const el = activeMedia();
    if (!el || !track) return;

    // Pause inactive element
    const other = mode === 'video' ? audioRef.current : videoRef.current;
    if (other && !other.paused) other.pause();

    el.volume = muted ? 0 : volume;
    if (isPlaying) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [isPlaying, track, mode, volume, muted]);

  // Switch seamlessly between Audio-Only (Car Mode) and Full Video while preserving timestamp
  const switchMode = (nextMode: 'audio' | 'video') => {
    if (!track) return;
    if (nextMode === 'video' && !track.hasVideo) return;

    const currentEl = activeMedia();
    const savedTime = currentEl ? currentEl.currentTime : currentTime;
    if (currentEl) currentEl.pause();

    setMode(nextMode);
    if (nextMode === 'video') {
      setCarMode(false);
      setExpandedVideo(true);
    } else {
      setExpandedVideo(false);
    }

    setTimeout(() => {
      const nextEl = nextMode === 'video' ? videoRef.current : audioRef.current;
      if (nextEl) {
        nextEl.currentTime = savedTime;
        nextEl.volume = muted ? 0 : volume;
        if (isPlaying) nextEl.play().catch(() => {});
      }
    }, 60);
  };

  const enterCarMode = () => {
    if (mode === 'video') {
      switchMode('audio');
    }
    setCarMode(true);
    setExpandedVideo(false);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    const el = activeMedia();
    if (el) el.currentTime = val;
    setCurrentTime(val);
  };

  if (!track) return null;

  return (
    <>
      {/* Hidden Audio Element (Streams lightweight MP3 - ideal for Car Mode & Background) */}
      <audio
        ref={audioRef}
        src={track.audioUrl}
        onTimeUpdate={(e) => {
          if (mode === 'audio') setCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (mode === 'audio') setDuration(e.currentTarget.duration || track.durationSec);
        }}
        onEnded={onNext}
      />

      {/* Full Video Watch Page (YouTube 2-Column Standard: Main Player + Hashtags + Related Videos Sidebar) */}
      {track.hasVideo && (() => {
        const relatedTracks = [...allTracks]
          .filter((t) => t.id !== track.id)
          .sort((a, b) => (a.genre === track.genre ? -1 : b.genre === track.genre ? 1 : b.plays - a.plays));

        const hashtags = [
          `#${track.genre.replace(/\s+/g, '_')}`,
          ar ? '#موسيقى_AI' : '#AI_Music',
          ar ? '#دُم_تَك' : '#DomTakAI',
          track.hasVideo ? (ar ? '#فيديو_كليب' : '#FullHD_Video') : (ar ? '#صوت_السيارة' : '#CarMode')
        ];

        return (
          <div
            dir={ar ? 'rtl' : 'ltr'}
            className={`fixed inset-x-0 bottom-20 z-30 transition-all duration-300 ${
              mode === 'video' && expandedVideo
                ? 'top-16 bg-zinc-950/98 backdrop-blur-xl overflow-y-auto p-4 md:p-6 lg:p-8'
                : 'pointer-events-none opacity-0 h-0 overflow-hidden'
            }`}
          >
            <div className="w-full max-w-7xl mx-auto space-y-5">
              {/* Top Watch Controls Row */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => setExpandedVideo(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-white transition cursor-pointer"
                >
                  {ar ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
                  {ar ? 'العودة للرئيسية' : 'Back to Home'}
                </button>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                    {track.hlsUrl
                      ? ar
                        ? `بث تكيفي HLS • ${selectedLevel === -1 ? `تلقائي${activeHeight ? ` (${activeHeight}p)` : ''}` : `${hlsLevels[selectedLevel]?.height || 720}p`}`
                        : `HLS ABR • ${selectedLevel === -1 ? `Auto${activeHeight ? ` (${activeHeight}p)` : ''}` : `${hlsLevels[selectedLevel]?.height || 720}p`}`
                      : ar
                      ? 'بث فيديو كامل'
                      : 'Full Video Stream'}
                  </span>
                  {hlsLevels.length > 0 && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs">
                      <Settings2 className="w-3.5 h-3.5 text-cyan-400" />
                      <select
                        value={selectedLevel}
                        onChange={(e) => handleQualityChange(Number(e.target.value))}
                        className="bg-transparent text-zinc-100 text-xs focus:outline-none cursor-pointer"
                        title={ar ? 'جودة البث' : 'Stream Quality'}
                      >
                        <option value={-1} className="bg-zinc-900">
                          {ar ? 'تلقائي (Auto ABR)' : 'Auto (ABR)'}
                        </option>
                        {hlsLevels.map((lvl) => (
                          <option key={lvl.index} value={lvl.index} className="bg-zinc-900">
                            {lvl.height}p ({Math.round(lvl.bitrate / 1000)} kbps)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button
                    onClick={() => switchMode('audio')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer"
                  >
                    <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                    {ar ? 'التبديل للصوت فقط' : 'Switch to Audio-Only'}
                  </button>
                  <button
                    onClick={() => setExpandedVideo(false)}
                    className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                    title={ar ? 'تصغير الفيديو' : 'Minimize Video'}
                  >
                    <Minimize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* YouTube Standard 2-Column Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Main Video + Hashtags + Metadata Column */}
                <div className="lg:col-span-8 space-y-4">
                  <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-zinc-800 shadow-2xl">
                    <video
                      ref={videoRef}
                      className="w-full h-full object-contain"
                      playsInline
                      onClick={onTogglePlay}
                      onTimeUpdate={(e) => {
                        if (mode === 'video') {
                          const tNow = e.currentTarget.currentTime;
                          setCurrentTime(tNow);
                          const dur = e.currentTarget.duration || track.durationSec || 24;
                          const midPoint = Math.min(8, Math.max(4, Math.floor(dur / 3)));
                          if (
                            !isPaidSubscriber &&
                            onTriggerMidRollAd &&
                            tNow >= midPoint &&
                            midRollFiredRef.current !== track.id
                          ) {
                            midRollFiredRef.current = track.id;
                            e.currentTarget.pause();
                            onTriggerMidRollAd(track);
                          }
                        }
                      }}
                      onLoadedMetadata={(e) => {
                        if (mode === 'video') setDuration(e.currentTarget.duration || track.durationSec);
                      }}
                      onEnded={onNext}
                    />
                  </div>

                  {/* Clickable Hashtags Row */}
                  <div className="flex flex-wrap items-center gap-2">
                    {hashtags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          setExpandedVideo(false);
                          onSelectHashtag?.(track.genre);
                        }}
                        className="px-2.5 py-1 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/25 text-violet-300 text-xs font-semibold transition cursor-pointer"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>

                  {/* Title & Action Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800">
                    <div>
                      <h1 className="text-xl md:text-2xl font-extrabold text-white">{track.title}</h1>
                      <div className="flex items-center gap-2 mt-1 text-xs text-zinc-400">
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedVideo(false);
                            onSelectArtist?.(track.artistId);
                          }}
                          className="font-bold text-zinc-200 hover:text-white hover:underline cursor-pointer"
                        >
                          {track.artistName}
                        </button>
                        <span>•</span>
                        <span>
                          {track.plays.toLocaleString()} {ar ? 'مشاهدة' : 'views'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => onLike(track)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 cursor-pointer"
                      >
                        <Heart className="w-3.5 h-3.5 text-rose-400" /> {track.likes.toLocaleString()}
                      </button>
                      <button
                        onClick={() => onOpenTip(track)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-semibold cursor-pointer"
                      >
                        <DollarSign className="w-3.5 h-3.5" /> {ar ? 'دعم الفنان' : 'Support'}
                      </button>
                      <button
                        onClick={() => onOpenLicense(track)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold cursor-pointer"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />{' '}
                        {ar ? `ترخيص ($${track.licensePriceUsd})` : `License ($${track.licensePriceUsd})`}
                      </button>
                    </div>
                  </div>

                  {/* Description & AI Disclosure Card */}
                  <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 text-xs text-zinc-300 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-zinc-400">
                      <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-200 font-semibold">
                        {ar ? 'إفصاح الذكاء الاصطناعي:' : 'AI Disclosure:'} {track.aiDisclosure.toolUsed}
                      </span>
                      {track.isrc && (
                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                          ISRC: {track.isrc}
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-400">
                      {ar ? 'المساهمة البشرية:' : 'Human Authorship:'} {track.aiDisclosure.humanContribution}
                    </p>
                  </div>
                </div>

                {/* Right/End Sidebar: Up Next & Similar Style Videos */}
                <div className="lg:col-span-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white">
                      {ar ? 'فيديوهات مقترحة بنفس الستايل' : 'Up Next • Similar Style'}
                    </h2>
                    <span className="text-[11px] text-violet-300 font-semibold">#{track.genre}</span>
                  </div>

                  <div className="space-y-2.5">
                    {relatedTracks.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => onSelectTrack?.(rel)}
                        className="w-full text-start flex items-start gap-3 p-2 rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800/70 hover:border-violet-500/40 transition cursor-pointer group"
                      >
                        <div
                          className={`relative w-32 aspect-video rounded-xl bg-gradient-to-br ${rel.coverGradient} overflow-hidden shrink-0`}
                        >
                          {rel.coverUrl && (
                            <img
                              src={rel.coverUrl}
                              alt={rel.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                          )}
                          <span className="absolute bottom-1 end-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-white">
                            {formatTime(rel.durationSec)}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 py-0.5">
                          <div className="font-bold text-xs text-white line-clamp-2 leading-snug">{rel.title}</div>
                          <div className="text-[11px] text-zinc-400 mt-1 truncate">{rel.artistName}</div>
                          <div className="flex items-center gap-1.5 mt-1 text-[10px] text-zinc-500">
                            <span>{rel.plays.toLocaleString()} {ar ? 'مشاهدة' : 'views'}</span>
                            <span>•</span>
                            <span className="text-violet-400">#{rel.genre}</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Dedicated Car Mode Overlay (Driver-Safe Audio-Only UI) */}
      {carMode && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between p-6 md:p-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              <Car className="w-5 h-5" />
              <span className="font-semibold text-sm">
                {ar ? 'وضع السيارة • صوت فقط (توفير 95% من البيانات)' : 'CAR MODE • Audio-Only (95% Data Saved)'}
              </span>
            </div>
            <button
              onClick={() => setCarMode(false)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
              <span className="font-medium">{ar ? 'خروج من وضع السيارة' : 'Exit Car Mode'}</span>
            </button>
          </div>

          <div className="flex flex-col items-center text-center gap-6 my-auto">
            <div
              className={`w-40 h-40 md:w-52 md:h-52 rounded-3xl bg-gradient-to-br ${track.coverGradient} shadow-2xl flex items-center justify-center border border-white/10 overflow-hidden`}
            >
              {track.coverUrl ? (
                <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
              ) : (
                <Headphones className="w-20 h-20 text-white/90" />
              )}
            </div>
            <div>
              <h2 className="text-3xl md:text-5xl font-extrabold text-white tracking-tight">{track.title}</h2>
              <p className="text-xl md:text-2xl text-zinc-400 mt-2">{track.artistName}</p>
            </div>
          </div>

          <div className="w-full max-w-2xl mx-auto flex flex-col gap-6">
            <div className="flex items-center gap-4 text-sm text-zinc-400">
              <span className="w-12 text-right">{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || track.durationSec}
                step={0.1}
                value={currentTime}
                onChange={handleSeek}
                className="flex-1 accent-emerald-400 h-2 cursor-pointer"
              />
              <span className="w-12">{formatTime(duration || track.durationSec)}</span>
            </div>

            <div className="flex items-center justify-center gap-8">
              <button
                onClick={onPrev}
                className="p-6 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white border border-zinc-700 cursor-pointer"
              >
                <SkipBack className="w-9 h-9" />
              </button>
              <button
                onClick={onTogglePlay}
                className="p-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black shadow-xl shadow-emerald-500/25 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-12 h-12 fill-current" /> : <Play className="w-12 h-12 fill-current ml-1" />}
              </button>
              <button
                onClick={onNext}
                className="p-6 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white border border-zinc-700 cursor-pointer"
              >
                <SkipForward className="w-9 h-9" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Bottom Hybrid Player Bar */}
      <div
        dir={ar ? 'rtl' : 'ltr'}
        className="fixed bottom-0 inset-x-0 z-40 h-20 bg-zinc-950/95 backdrop-blur-xl border-t border-white/10 px-4 flex items-center justify-between gap-4"
      >
        {/* Track Info */}
        <div className="flex items-center gap-3 min-w-0 w-1/4">
          <div
            className={`w-12 h-12 rounded-lg bg-gradient-to-br ${track.coverGradient} shrink-0 flex items-center justify-center shadow-lg overflow-hidden`}
          >
            {track.coverUrl ? (
              <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
            ) : mode === 'video' ? (
              <Video className="w-5 h-5 text-white" />
            ) : (
              <Headphones className="w-5 h-5 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm text-white truncate">{track.title}</div>
            <button
              type="button"
              onClick={() => onSelectArtist?.(track.artistId)}
              className="text-xs text-zinc-400 hover:text-violet-300 hover:underline truncate block text-start cursor-pointer"
            >
              {track.artistName}
            </button>
          </div>
          <button
            onClick={() => onLike(track)}
            className="hidden sm:flex p-1.5 text-zinc-400 hover:text-rose-400 transition cursor-pointer"
            title="Like Track"
          >
            <Heart className="w-4 h-4" />
          </button>
        </div>

        {/* Center Playback Controls & Seekbar */}
        <div className="flex flex-col items-center gap-1.5 flex-1 max-w-xl">
          <div className="flex items-center gap-4">
            <button onClick={onPrev} className="text-zinc-400 hover:text-white transition cursor-pointer">
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              onClick={onTogglePlay}
              className="w-9 h-9 rounded-full bg-white hover:bg-zinc-200 text-black flex items-center justify-center transition cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <button onClick={onNext} className="text-zinc-400 hover:text-white transition cursor-pointer">
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
          <div className="w-full flex items-center gap-2 text-[11px] text-zinc-400">
            <span className="w-8 text-right">{formatTime(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || track.durationSec}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              className="flex-1 accent-violet-500 h-1 cursor-pointer"
            />
            <span className="w-8">{formatTime(duration || track.durationSec)}</span>
          </div>
        </div>

        {/* Right Controls: Audio/Video Toggle + Car Mode + Volume */}
        <div className="flex items-center justify-end gap-2 w-1/4">
          {track.hasVideo && (
            <div className="hidden md:flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-xs">
              <button
                onClick={() => switchMode('audio')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition cursor-pointer ${
                  mode === 'audio' ? 'bg-violet-600 text-white font-medium' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" /> {ar ? 'صوت' : 'Audio'}
              </button>
              <button
                onClick={() => switchMode('video')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition cursor-pointer ${
                  mode === 'video' ? 'bg-violet-600 text-white font-medium' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Video className="w-3.5 h-3.5" /> {ar ? 'فيديو' : 'Video'}
              </button>
            </div>
          )}

          {mode === 'video' && track.hasVideo && !expandedVideo && (
            <button
              onClick={() => setExpandedVideo(true)}
              className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-violet-400 border border-zinc-800 cursor-pointer"
              title={ar ? 'تكبير الفيديو' : 'Expand Video'}
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={enterCarMode}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition cursor-pointer"
            title={ar ? 'وضع السيارة (صوت فقط)' : 'Car Mode (Audio-Only)'}
          >
            <Car className="w-4 h-4" />
            <span className="hidden lg:inline">{ar ? 'وضع السيارة' : 'Car Mode'}</span>
          </button>

          <div className="hidden xl:flex items-center gap-1.5 ml-1">
            <button onClick={() => setMuted(!muted)} className="text-zinc-400 hover:text-white cursor-pointer">
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setMuted(false);
                setVolume(parseFloat(e.target.value));
              }}
              className="w-16 accent-zinc-300 h-1 cursor-pointer"
            />
          </div>
        </div>
      </div>
    </>
  );
};
