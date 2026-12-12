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
  ArrowLeft,
  RotateCcw,
  RotateCw,
  MessageSquare,
  Pin,
  Reply,
  ExternalLink,
  Tv,
  Share2,
  ListVideo,
  CheckCircle2
} from 'lucide-react';
import type { AiSeries, SeriesEpisode, Track, TrackComment } from '../types';
import type { Lang } from '../i18n';
import { DomTakShareModal } from './DomTakShareModal';

interface HybridPlayerProps {
  lang: Lang;
  track: Track | null;
  playMode: 'audio' | 'video';
  videoPageOpen: boolean;
  onCloseVideoPage: () => void;
  allTracks?: Track[];
  activeSeries?: AiSeries | null;
  activeEpisodeId?: string | null;
  onSelectSeriesEpisode?: (series: AiSeries, ep: SeriesEpisode) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onLike: (track: Track) => void;
  onOpenTip: (track: Track) => void;
  onOpenLicense: (track: Track) => void;
  onSelectArtist?: (artistId: string) => void;
  onSelectVideo?: (track: Track) => void;
  onSelectHashtag?: (tag: string) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const HybridPlayer: React.FC<HybridPlayerProps> = ({
  lang,
  track,
  playMode,
  videoPageOpen,
  onCloseVideoPage,
  allTracks = [],
  activeSeries = null,
  activeEpisodeId = null,
  onSelectSeriesEpisode,
  isPlaying,
  onTogglePlay,
  onNext,
  onPrev,
  onLike,
  onOpenTip,
  onOpenLicense,
  onSelectArtist,
  onSelectVideo,
  onSelectHashtag
}) => {
  const ar = lang === 'ar';
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [carMode, setCarMode] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);

  // International Standard: Continuous Auto-Play + 5s Up-Next Countdown
  const [autoPlayEnabled, setAutoPlayEnabled] = useState(true);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);

  // International TV / Long-Session Standard: "Are you still watching?" after 60 min unattended playback
  const [stillWatchingOpen, setStillWatchingOpen] = useState(false);
  const unattendedSecRef = useRef<number>(0);
  const IDLE_LIMIT_SEC = 60 * 60; // 60 minutes

  // International Skippable Pre-Roll Ad (5s countdown -> Skip Ad)
  const [activeAd, setActiveAd] = useState<{
    id: string;
    advertiserName: string;
    headline: string;
    clickUrl: string;
    mediaUrl: string;
    ctaLabel: string;
  } | null>(null);
  const [adSecondsLeft, setAdSecondsLeft] = useState<number>(5);
  const lastAdTrackIdRef = useRef<string | null>(null);
  const watchSecSinceLastAdRef = useRef<number>(0);
  const lastAdShownAtRef = useRef<number>(0);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);

  // Sync selected season tab whenever active series or episode changes
  useEffect(() => {
    if (!activeSeries) return;
    const currentEp = activeSeries.episodes.find((ep) => ep.id === activeEpisodeId);
    if (currentEp) {
      setSelectedSeason(currentEp.seasonNumber || 1);
    } else if (activeSeries.episodes.length > 0) {
      setSelectedSeason(activeSeries.episodes[0].seasonNumber || 1);
    }
  }, [activeSeries?.id, activeEpisodeId]);

  // Watch Page Threaded Comments & Replies
  const [watchComments, setWatchComments] = useState<TrackComment[]>([]);
  const [watchCommentsEnabled, setWatchCommentsEnabled] = useState(true);
  const [newCommentText, setNewCommentText] = useState('');
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [showLyrics, setShowLyrics] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Reset unattended timer on any user interaction
  useEffect(() => {
    const resetIdle = () => {
      unattendedSecRef.current = 0;
    };
    window.addEventListener('pointerdown', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
    };
  }, []);

  // Increment unattended playback timer every second while playing; pause at 60 min
  useEffect(() => {
    if (!isPlaying || stillWatchingOpen || !track) return;
    const iv = window.setInterval(() => {
      unattendedSecRef.current += 1;
      if (unattendedSecRef.current >= IDLE_LIMIT_SEC) {
        const el = activeMedia();
        if (el && !el.paused) el.pause();
        setStillWatchingOpen(true);
      }
    }, 1000);
    return () => window.clearInterval(iv);
  }, [isPlaying, stillWatchingOpen, track?.id]);

  // Increment real video watch-time seconds ONLY during actual playback (never on browsing/clicks)
  useEffect(() => {
    if (!isPlaying || !videoPageOpen || !track?.hasVideo || activeAd || stillWatchingOpen) return;
    const iv = window.setInterval(() => {
      const v = videoRef.current;
      if (v && !v.paused && !v.ended && v.readyState >= 2) {
        watchSecSinceLastAdRef.current += 1;
      }
    }, 1000);
    return () => window.clearInterval(iv);
  }, [isPlaying, videoPageOpen, track?.id, track?.hasVideo, activeAd, stillWatchingOpen]);

  // Global Standard Watch-Time Ad Policy:
  // - NEVER triggers when arriving from Taks or browsing/switching between videos
  // - ONLY eligible after >= 10 minutes (600s) of real cumulative video playback AND >= 10 min since last ad
  useEffect(() => {
    setUpNextCountdown(null);
    if (!track || !videoPageOpen || !track.hasVideo || lastAdTrackIdRef.current === track.id) return;
    lastAdTrackIdRef.current = track.id;

    const nowMs = Date.now();
    const MIN_REAL_WATCH_SEC = 10 * 60; // 10 minutes of actual playback
    const AD_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes wall-clock cooldown
    if (
      watchSecSinceLastAdRef.current < MIN_REAL_WATCH_SEC ||
      nowMs - lastAdShownAtRef.current < AD_COOLDOWN_MS
    ) {
      setActiveAd(null);
      return;
    }

    fetch(`/api/ads/targeted?placement=video_preroll&genre=${encodeURIComponent(track.genre || 'Pop')}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const ad = data?.ad;
        if (ad && ad.id) {
          lastAdShownAtRef.current = Date.now();
          watchSecSinceLastAdRef.current = 0;
          if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
          setActiveAd({
            id: ad.id,
            advertiserName: ad.advertiserName || 'DomTak Sponsor',
            headline: ad.creativeHeadline || ad.campaignTitle || 'Sponsored on DomTak.ai',
            clickUrl: ad.clickUrl || 'https://domtak.ai',
            mediaUrl: ad.creativeMediaUrl || '',
            ctaLabel: ar ? ad.ctaLabelAr || 'اعرف المزيد' : ad.ctaLabelEn || 'Learn More'
          });
          setAdSecondsLeft(5);
        }
      })
      .catch(() => {});
  }, [track?.id, videoPageOpen]);

  // Pre-Roll Ad 5-second skip countdown
  useEffect(() => {
    if (!activeAd || adSecondsLeft <= 0) return;
    const t = window.setTimeout(() => setAdSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [activeAd, adSecondsLeft]);

  const dismissPreRollAd = () => {
    setActiveAd(null);
    if (videoRef.current && isPlaying) {
      videoRef.current.play().catch(() => {});
    }
  };

  // Up-Next 5-second Auto-Play countdown when a video ends
  useEffect(() => {
    if (upNextCountdown === null) return;
    if (upNextCountdown <= 0) {
      setUpNextCountdown(null);
      onNext();
      return;
    }
    const t = window.setTimeout(() => setUpNextCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => window.clearTimeout(t);
  }, [upNextCountdown, onNext]);

  // Load threaded comments for current track
  const loadWatchComments = async (trackId: string) => {
    try {
      const r = await fetch(`/api/tracks/${trackId}/comments`);
      const data = await r.json();
      setWatchCommentsEnabled(data.commentsEnabled !== false);
      setWatchComments(data.comments || []);
    } catch {
      setWatchComments([]);
    }
  };

  useEffect(() => {
    if (track?.id) loadWatchComments(track.id);
  }, [track?.id]);

  const handlePostWatchComment = async (e: React.FormEvent, parentId: string | null = null) => {
    e.preventDefault();
    if (!track) return;
    const text = (parentId ? replyText : newCommentText).trim();
    if (!text) return;
    const token = localStorage.getItem('domtak_token');
    const res = await fetch(`/api/tracks/${track.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ body: text, timestampSec: Math.floor(currentTime), parentId })
    });
    if (res.ok) {
      if (parentId) {
        setReplyToId(null);
        setReplyText('');
      } else {
        setNewCommentText('');
      }
      await loadWatchComments(track.id);
    }
  };

  // Automatic audio-only in Car Mode; otherwise strictly follows playMode ('audio' vs 'video')
  const effectiveMode: 'audio' | 'video' = carMode || !track?.hasVideo ? 'audio' : playMode;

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

  const activeMedia = () => (effectiveMode === 'video' && track?.hasVideo ? videoRef.current : audioRef.current);

  const handleCloseAndStopVideo = () => {
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    if (isPlaying) onTogglePlay();
    onCloseVideoPage();
  };

  const skipVideoBy = (deltaSec: number) => {
    const v = videoRef.current;
    if (!v) return;
    const maxDur = v.duration || track?.durationSec || 45;
    v.currentTime = Math.max(0, Math.min(maxDur, v.currentTime + deltaSec));
    setCurrentTime(v.currentTime);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseAndStopVideo();
        setCarMode(false);
      }
    };
    // Automatic Audio-Only Handoff when screen locks / app backgrounds (Car / Pocket standard!)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && effectiveMode === 'video' && isPlaying && videoRef.current && audioRef.current) {
        const tNow = videoRef.current.currentTime;
        videoRef.current.pause();
        audioRef.current.currentTime = tNow;
        audioRef.current.play().catch(() => {});
      } else if (document.visibilityState === 'visible' && effectiveMode === 'video' && isPlaying && audioRef.current && !audioRef.current.paused && videoRef.current) {
        const tNow = audioRef.current.currentTime;
        audioRef.current.pause();
        videoRef.current.currentTime = tNow;
        videoRef.current.play().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [onCloseVideoPage, effectiveMode, isPlaying]);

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

    const other = effectiveMode === 'video' ? audioRef.current : videoRef.current;
    if (other && !other.paused) other.pause();

    el.volume = muted ? 0 : volume;
    if (isPlaying) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [isPlaying, track, effectiveMode, volume, muted]);

  const enterCarMode = () => {
    const vid = videoRef.current;
    const saved = vid && effectiveMode === 'video' ? vid.currentTime : currentTime;
    if (vid && !vid.paused) vid.pause();
    onCloseVideoPage();
    setCarMode(true);
    setTimeout(() => {
      if (audioRef.current) {
        audioRef.current.currentTime = saved;
        if (isPlaying) audioRef.current.play().catch(() => {});
      }
    }, 50);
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
      {/* Audio Element (Spotify Audio & Car Mode) */}
      <audio
        ref={audioRef}
        src={track.audioUrl}
        onTimeUpdate={(e) => {
          if (effectiveMode === 'audio') setCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (effectiveMode === 'audio') setDuration(e.currentTarget.duration || track.durationSec);
        }}
        onEnded={() => {
          if (autoPlayEnabled && !stillWatchingOpen) onNext();
        }}
      />

      {/* Dedicated 2-Column Video Watch Page */}
      {track.hasVideo && (() => {
        const relatedTracks = [...allTracks]
          .filter((t) => t.id !== track.id && t.hasVideo)
          .sort((a, b) => (a.genre === track.genre ? -1 : b.genre === track.genre ? 1 : b.plays - a.plays));

        const sortedSeriesEpisodes = activeSeries
          ? [...activeSeries.episodes].sort(
              (a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber
            )
          : [];
        const seriesSeasons = activeSeries
          ? Array.from(new Set(sortedSeriesEpisodes.map((e) => e.seasonNumber || 1))).sort((a, b) => a - b)
          : [];
        const seasonEpisodes = sortedSeriesEpisodes.filter((e) => (e.seasonNumber || 1) === selectedSeason);
        const currentEpIdx = sortedSeriesEpisodes.findIndex((e) => e.id === activeEpisodeId);
        const nextSeriesEpisode =
          currentEpIdx !== -1 && currentEpIdx + 1 < sortedSeriesEpisodes.length
            ? sortedSeriesEpisodes[currentEpIdx + 1]
            : null;
        const upNextTitle = nextSeriesEpisode
          ? ar
            ? `الحلقة ${nextSeriesEpisode.episodeNumber}: ${nextSeriesEpisode.titleAr}`
            : `Episode ${nextSeriesEpisode.episodeNumber}: ${nextSeriesEpisode.title}`
          : relatedTracks[0]?.title || '';
        const upNextSubtitle = nextSeriesEpisode && activeSeries
          ? ar
            ? `${activeSeries.titleAr} • الموسم ${nextSeriesEpisode.seasonNumber}`
            : `${activeSeries.title} • Season ${nextSeriesEpisode.seasonNumber}`
          : relatedTracks[0]?.artistName || '';

        const customTags = (track.hashtags || '')
          .split(/\s+/)
          .map((t) => t.trim())
          .filter((t) => t.startsWith('#'));
        const hashtags = customTags.length
          ? customTags
          : [
              `#${track.genre.replace(/\s+/g, '_')}`,
              ar ? '#موسيقى_AI' : '#AI_Music',
              ar ? '#دُم_تَك' : '#DomTakAI',
              ar ? '#فيديو_كليب' : '#FullHD_Video'
            ];

        return (
          <div
            dir={ar ? 'rtl' : 'ltr'}
            className={`fixed inset-x-0 bottom-0 z-30 transition-all duration-300 ${
              effectiveMode === 'video' && videoPageOpen
                ? 'top-[112px] lg:top-16 bg-zinc-950/98 backdrop-blur-xl overflow-y-auto p-4 md:p-6 lg:p-8'
                : 'pointer-events-none opacity-0 h-0 overflow-hidden'
            }`}
          >
            <div className="w-full max-w-7xl mx-auto space-y-5">
              {/* Top Watch Controls Row: Close/Stop + Prev / -10s / +10s / Next + Quality */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleCloseAndStopVideo}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-xs font-bold text-rose-200 transition cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    {ar ? 'إغلاق الفيديو' : 'Close Video'}
                  </button>

                  <button
                    type="button"
                    onClick={onPrev}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-white transition cursor-pointer"
                    title={ar ? 'الفيديو السابق' : 'Previous Video'}
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{ar ? 'السابق' : 'Prev'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => skipVideoBy(-10)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 transition cursor-pointer"
                    title={ar ? 'ترجيع 10 ثواني' : 'Back 10s'}
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> 10s
                  </button>

                  <button
                    type="button"
                    onClick={() => skipVideoBy(10)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 transition cursor-pointer"
                    title={ar ? 'تقديم 10 ثواني' : 'Forward 10s'}
                  >
                    <RotateCw className="w-3.5 h-3.5" /> 10s
                  </button>

                  <button
                    type="button"
                    onClick={onNext}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-white transition cursor-pointer"
                    title={ar ? 'الفيديو التالي' : 'Next Video'}
                  >
                    <span className="hidden sm:inline">{ar ? 'التالي' : 'Next'}</span>
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                    {track.hlsUrl
                      ? ar
                        ? `بث تكيفي HLS • ${selectedLevel === -1 ? `تلقائي${activeHeight ? ` (${activeHeight}p)` : ''}` : `${hlsLevels[selectedLevel]?.height || 720}p`}`
                        : `HLS ABR • ${selectedLevel === -1 ? `Auto${activeHeight ? ` (${activeHeight}p)` : ''}` : `${hlsLevels[selectedLevel]?.height || 720}p`}`
                      : ar
                      ? 'فيديو HD'
                      : 'Full HD Video'}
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
                </div>
              </div>

              {/* YouTube Standard 2-Column Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Main Video + Hashtags + Metadata Column */}
                <div className="lg:col-span-8 space-y-4">
                  <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-zinc-800 shadow-2xl">
                    <video
                      ref={videoRef}
                      controls
                      className="w-full h-full object-contain"
                      playsInline
                      onTimeUpdate={(e) => {
                        if (effectiveMode === 'video') setCurrentTime(e.currentTarget.currentTime);
                      }}
                      onLoadedMetadata={(e) => {
                        if (effectiveMode === 'video') setDuration(e.currentTarget.duration || track.durationSec);
                      }}
                      onEnded={() => {
                        if (autoPlayEnabled && !stillWatchingOpen) {
                          setUpNextCountdown(5);
                        }
                      }}
                    />

                    {/* International Skippable Pre-Roll Ad Overlay (5s -> Skip Ad) */}
                    {activeAd && (
                      <div className="absolute inset-0 z-20 bg-zinc-950/95 flex flex-col justify-between p-4 md:p-6">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold">
                            {ar ? 'إعلان مموّل • DomTak Ads' : 'Sponsored Ad • DomTak Ads'}
                          </span>
                          <span className="text-xs font-semibold text-zinc-300">{activeAd.advertiserName}</span>
                        </div>

                        <div className="my-auto text-center space-y-3 max-w-lg mx-auto">
                          <h3 className="text-lg md:text-2xl font-extrabold text-white">{activeAd.headline}</h3>
                          <a
                            href={activeAd.clickUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition"
                          >
                            {activeAd.ctaLabel} <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>

                        <div className="flex items-center justify-end">
                          {adSecondsLeft > 0 ? (
                            <span className="px-4 py-2 rounded-xl bg-black/80 border border-zinc-700 text-xs font-bold text-zinc-200">
                              {ar ? `يمكنك التخطي خلال ${adSecondsLeft} ث` : `Skip Ad in ${adSecondsLeft}s`}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={dismissPreRollAd}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-extrabold shadow-lg transition cursor-pointer"
                            >
                              {ar ? 'تخطي الإعلان' : 'Skip Ad'} <SkipForward className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Auto-Play Up-Next 5-Second Countdown Overlay */}
                    {upNextCountdown !== null && (nextSeriesEpisode || relatedTracks[0]) && (
                      <div className="absolute inset-0 z-20 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-3">
                        <div className="text-xs font-bold text-violet-300 uppercase tracking-wider">
                          {nextSeriesEpisode
                            ? ar
                              ? `الحلقة التالية خلال ${upNextCountdown} ثواني`
                              : `Next Episode in ${upNextCountdown}s`
                            : ar
                            ? `التالي تلقائياً خلال ${upNextCountdown} ثواني`
                            : `Up Next in ${upNextCountdown}s`}
                        </div>
                        <div className="text-lg font-extrabold text-white max-w-md">{upNextTitle}</div>
                        <div className="text-xs text-zinc-400">{upNextSubtitle}</div>
                        <div className="flex items-center gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setUpNextCountdown(null);
                              onNext();
                            }}
                            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                          >
                            {ar ? 'تشغيل الآن' : 'Play Now'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setUpNextCountdown(null)}
                            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer"
                          >
                            {ar ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Clickable Hashtags Row */}
                  <div className="flex flex-wrap items-center gap-2">
                    {hashtags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          onCloseVideoPage();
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
                            onCloseVideoPage();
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
                      <button
                        type="button"
                        onClick={() => setShareModalOpen(true)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" /> {ar ? 'مشاركة وإهداء' : 'Share'}
                      </button>
                    </div>
                  </div>

                  {/* Description, Lyrics & AI Disclosure Card */}
                  <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 text-xs text-zinc-300 space-y-2">
                    {track.description && <p className="text-zinc-200 leading-relaxed">{track.description}</p>}
                    <div className="flex flex-wrap items-center gap-2 text-zinc-400">
                      <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-200 font-semibold">
                        {ar ? 'إفصاح الذكاء الاصطناعي:' : 'AI Disclosure:'} {track.aiDisclosure.toolUsed}
                      </span>
                      {track.isrc && (
                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                          ISRC: {track.isrc}
                        </span>
                      )}
                      {track.identifaiAssetId && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono">
                          IDENTAY: {track.identifaiAssetId}
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-400">
                      {ar ? 'المساهمة البشرية:' : 'Human Authorship:'} {track.aiDisclosure.humanContribution}
                    </p>
                    {track.lyrics && (
                      <div className="pt-2 border-t border-zinc-800">
                        <button
                          type="button"
                          onClick={() => setShowLyrics((s) => !s)}
                          className="text-violet-300 hover:text-violet-200 font-bold cursor-pointer"
                        >
                          {showLyrics ? (ar ? 'إخفاء الكلمات' : 'Hide Lyrics') : ar ? 'عرض كلمات الأغنية' : 'Show Lyrics'}
                        </button>
                        {showLyrics && (
                          <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-zinc-300 bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
                            {track.lyrics}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Threaded Comments & Replies Section (Video & Audio) */}
                  <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-cyan-400" />
                        {ar ? `التعليقات (${watchComments.length})` : `Comments (${watchComments.length})`}
                      </h3>
                    </div>

                    {!watchCommentsEnabled ? (
                      <p className="text-xs text-zinc-500">
                        {ar ? 'التعليقات مغلقة من قِبل المبدع لهذا الإصدار.' : 'Comments are turned off by the creator for this release.'}
                      </p>
                    ) : (
                      <>
                        <form onSubmit={(e) => handlePostWatchComment(e, null)} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newCommentText}
                            onChange={(e) => setNewCommentText(e.target.value)}
                            placeholder={ar ? 'أضف تعليقاً...' : 'Add a comment...'}
                            className="flex-1 px-3.5 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-500"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                          >
                            {ar ? 'نشر' : 'Post'}
                          </button>
                        </form>

                        <div className="space-y-3">
                          {watchComments
                            .filter((c) => !c.parentId)
                            .map((c) => {
                              const replies = watchComments.filter((r) => r.parentId === c.id);
                              return (
                                <div key={c.id} className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 p-3 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold text-white">{c.authorName}</span>
                                      {c.isCreatorReply && (
                                        <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold">
                                          {ar ? 'المبدع' : 'Creator'}
                                        </span>
                                      )}
                                      {c.isPinned && (
                                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                                          <Pin className="w-2.5 h-2.5" /> {ar ? 'مثبّت' : 'Pinned'}
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setReplyToId(replyToId === c.id ? null : c.id)}
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                                    >
                                      <Reply className="w-3 h-3" /> {ar ? 'رد' : 'Reply'}
                                    </button>
                                  </div>
                                  <p className="text-xs text-zinc-300">{c.body}</p>

                                  {replies.length > 0 && (
                                    <div className="ms-4 ps-3 border-s border-zinc-800 space-y-1.5">
                                      {replies.map((rep) => (
                                        <div key={rep.id} className="text-xs bg-zinc-900/70 rounded-lg p-2">
                                          <span className="font-bold text-white me-2">{rep.authorName}</span>
                                          {rep.isCreatorReply && (
                                            <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 text-[10px] font-bold me-2">
                                              {ar ? 'المبدع' : 'Creator'}
                                            </span>
                                          )}
                                          <span className="text-zinc-300">{rep.body}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {replyToId === c.id && (
                                    <form onSubmit={(e) => handlePostWatchComment(e, c.id)} className="flex items-center gap-2 pt-1">
                                      <input
                                        type="text"
                                        value={replyText}
                                        onChange={(e) => setReplyText(e.target.value)}
                                        placeholder={ar ? 'اكتب ردك...' : 'Write a reply...'}
                                        className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                                      />
                                      <button
                                        type="submit"
                                        className="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-bold cursor-pointer"
                                      >
                                        {ar ? 'إرسال' : 'Reply'}
                                      </button>
                                    </form>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Right/End Sidebar: Series & Seasons Episodes (when watching a series) + Similar Works */}
                <div className="lg:col-span-4 space-y-4">
                  {activeSeries && sortedSeriesEpisodes.length > 0 && (
                    <div className="rounded-2xl bg-zinc-900/85 border border-violet-500/30 p-3.5 space-y-3 shadow-lg">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-violet-300 text-[11px] font-bold">
                            <ListVideo className="w-3.5 h-3.5 shrink-0" />
                            <span>{ar ? 'حلقات المسلسل' : 'Series Episodes'}</span>
                          </div>
                          <h2 className="text-sm font-extrabold text-white truncate mt-0.5">
                            {ar ? activeSeries.titleAr : activeSeries.title}
                          </h2>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            {ar
                              ? `الحلقة ${Math.max(1, currentEpIdx + 1)} من ${sortedSeriesEpisodes.length}`
                              : `Episode ${Math.max(1, currentEpIdx + 1)} of ${sortedSeriesEpisodes.length}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAutoPlayEnabled((v) => !v)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer shrink-0 ${
                            autoPlayEnabled
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                          }`}
                        >
                          {ar ? `تلقائي: ${autoPlayEnabled ? 'مفعّل' : 'مغلق'}` : `Auto-Play: ${autoPlayEnabled ? 'ON' : 'OFF'}`}
                        </button>
                      </div>

                      {/* Season Selector Pills */}
                      {seriesSeasons.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                          {seriesSeasons.map((seasonNum) => {
                            const active = selectedSeason === seasonNum;
                            const count = sortedSeriesEpisodes.filter((e) => (e.seasonNumber || 1) === seasonNum).length;
                            return (
                              <button
                                key={seasonNum}
                                type="button"
                                onClick={() => setSelectedSeason(seasonNum)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border ${
                                  active
                                    ? 'bg-violet-600 text-white border-violet-500'
                                    : 'bg-zinc-950/70 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                                }`}
                              >
                                {ar ? `الموسم ${seasonNum}` : `Season ${seasonNum}`} ({count})
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Stacked Episodes List for Selected Season */}
                      <div className="space-y-2 max-h-[420px] overflow-y-auto pe-1">
                        {seasonEpisodes.map((ep) => {
                          const isCurrent = ep.id === activeEpisodeId;
                          return (
                            <button
                              key={ep.id}
                              type="button"
                              onClick={() => onSelectSeriesEpisode?.(activeSeries, ep)}
                              className={`w-full text-start flex items-start gap-3 p-2 rounded-xl border transition cursor-pointer group ${
                                isCurrent
                                  ? 'bg-violet-500/20 border-violet-500 shadow-sm'
                                  : 'bg-zinc-950/60 hover:bg-zinc-900 border-zinc-800/80 hover:border-violet-500/40'
                              }`}
                            >
                              <div
                                className={`relative w-28 aspect-video rounded-lg bg-gradient-to-br ${activeSeries.coverGradient} overflow-hidden shrink-0`}
                              >
                                {(ep.thumbnailUrl || activeSeries.posterUrl) && (
                                  <img
                                    src={ep.thumbnailUrl || activeSeries.posterUrl || ''}
                                    alt={ar ? ep.titleAr : ep.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                                  />
                                )}
                                <span className="absolute top-1 start-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-extrabold text-violet-200">
                                  {ar ? `ح ${ep.episodeNumber}` : `E${ep.episodeNumber}`}
                                </span>
                                <span className="absolute bottom-1 end-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-white">
                                  {formatTime(ep.durationSec)}
                                </span>
                              </div>
                              <div className="min-w-0 flex-1 py-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-xs text-white line-clamp-2 leading-snug">
                                    {ar ? ep.titleAr : ep.title}
                                  </span>
                                </div>
                                {(ep.descriptionAr || ep.description) && (
                                  <p className="text-[11px] text-zinc-400 line-clamp-1 mt-0.5">
                                    {ar ? ep.descriptionAr : ep.description}
                                  </p>
                                )}
                                <div className="flex items-center gap-1.5 mt-1 text-[10px]">
                                  {isCurrent ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/30 text-violet-200 font-bold">
                                      <Play className="w-2.5 h-2.5 fill-current" />
                                      {ar ? 'قيد التشغيل الآن' : 'Now Playing'}
                                    </span>
                                  ) : ep.completed ? (
                                    <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                      <CheckCircle2 className="w-3 h-3" />
                                      {ar ? 'تمت المشاهدة' : 'Watched'}
                                    </span>
                                  ) : (
                                    <span className="text-zinc-500">
                                      {ep.plays.toLocaleString()} {ar ? 'مشاهدة' : 'views'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white">
                      {activeSeries
                        ? ar
                          ? 'أعمال مشابهة'
                          : 'Similar Works'
                        : ar
                        ? 'التالي • أعمال شبيهة'
                        : 'Up Next • Similar Style'}
                    </h2>
                    {!activeSeries && (
                      <button
                        type="button"
                        onClick={() => setAutoPlayEnabled((v) => !v)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                          autoPlayEnabled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {ar ? `تشغيل تلقائي: ${autoPlayEnabled ? 'مفعّل' : 'مغلق'}` : `Auto-Play: ${autoPlayEnabled ? 'ON' : 'OFF'}`}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {relatedTracks.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => onSelectVideo?.(rel)}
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

      {/* International TV / Long-Session 60-Min Idle Guard ("Still Watching?") */}
      {stillWatchingOpen && (
        <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-zinc-900 border border-zinc-700 p-7 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-violet-500/20 text-violet-300 flex items-center justify-center">
              <Tv className="w-7 h-7" />
            </div>
            <h3 className="text-xl font-extrabold text-white">
              {ar ? 'هل ما زلت تشاهد / تستمع؟' : 'Are you still watching?'}
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {ar
                ? 'تم إيقاف التشغيل مؤقتاً بعد 60 دقيقة من التشغيل المتواصل بدون تفاعل حفاظاً على بياناتك وتجربتك.'
                : 'Playback paused after 60 minutes of continuous unattended viewing to protect your bandwidth and session.'}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  unattendedSecRef.current = 0;
                  setStillWatchingOpen(false);
                  const el = activeMedia();
                  if (el) el.play().catch(() => {});
                }}
                className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold cursor-pointer"
              >
                {ar ? 'نعم، كمّل التشغيل' : 'Yes, Keep Playing'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStillWatchingOpen(false);
                  if (isPlaying) onTogglePlay();
                }}
                className="px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold cursor-pointer"
              >
                {ar ? 'إيقاف' : 'Stop'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Car Mode Overlay (Driver-Safe Audio-Only UI) */}
      {shareModalOpen && (
        <DomTakShareModal
          lang={lang}
          contentType="track"
          contentId={track.id}
          title={track.title}
          artistName={track.artistName}
          onClose={() => setShareModalOpen(false)}
        />
      )}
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

      {/* Persistent Bottom Audio Bar — ONLY shown in Audio Mode (Hidden on YouTube Video Watch Page!) */}
      {!(effectiveMode === 'video' && videoPageOpen) && (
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
            ) : effectiveMode === 'video' ? (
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

        {/* Right Controls: Car Mode (Auto Audio) + Volume (No confusing Audio/Video toggle!) */}
        <div className="flex items-center justify-end gap-2 w-1/4">
          {effectiveMode === 'video' && !videoPageOpen && (
            <button
              onClick={() => onSelectVideo?.(track)}
              className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-violet-400 border border-zinc-800 cursor-pointer"
              title={ar ? 'فتح صفحة الفيديو' : 'Open Video Page'}
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={enterCarMode}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition cursor-pointer"
            title={ar ? 'وضع السيارة (صوت تلقائي)' : 'Car Mode (Auto Audio)'}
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
      )}
    </>
  );
};
