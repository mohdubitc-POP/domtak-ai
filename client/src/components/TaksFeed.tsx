import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Heart,
  Share2,
  Volume2,
  VolumeX,
  Play,
  Pause,
  ExternalLink,
  Flame,
  MessageCircle,
  Reply,
  X,
  Send
} from 'lucide-react';
import type { TakShort, TaksResponse, TrackComment } from '../types';
import type { Lang } from '../i18n';
import { fetchTaks, recordTakBehavior } from '../api';
import { DomTakShareModal } from './DomTakShareModal';

interface TaksFeedProps {
  lang: Lang;
  onOpenLinkedTrack: (trackId: string) => void;
  onOpenLinkedSeries: (seriesId: string) => void;
  onToast: (msg: string) => void;
}

const TAK_CATEGORY_LABELS: Record<string, { ar: string; en: string }> = {
  'AI Comedy Sketches': { ar: 'سكيتشات كوميدية', en: 'Comedy Sketches' },
  'AI Documentary': { ar: 'وثائقيات AI', en: 'AI Documentary' },
  'Music Video': { ar: 'موسيقى وفيديو', en: 'Music Video' },
  'AI Series': { ar: 'مسلسلات AI', en: 'AI Series' },
  'AI Short Film': { ar: 'أفلام قصيرة', en: 'AI Short Film' }
};

/**
 * DomTak Taks (تَكّات) — Pure Invisible-Intelligence Vertical Feed (TikTok / Shorts Standard)
 * Users never have to pick filters or press "re-rank" — dwell time, replays, likes, and quick skips
 * silently shape the 70/20/10 Smart Spacing engine in the background.
 */
export const TaksFeed: React.FC<TaksFeedProps> = ({
  lang,
  onOpenLinkedTrack,
  onOpenLinkedSeries,
  onToast
}) => {
  const isAr = lang === 'ar';
  const [feed, setFeed] = useState<TaksResponse | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [activeAd, setActiveAd] = useState<{ campaignId: string; advertiser: string; headline: string; clickUrl: string; ctaLabelAr: string; ctaLabelEn: string; matchedInterest?: string } | null>(null);
  const sessionStartRef = useRef<number>(Date.now());
  const taksSinceAdRef = useRef<number>(0);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('domtak_liked_taks') || '{}');
    } catch {
      return {};
    }
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [takComments, setTakComments] = useState<TrackComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const loadTakComments = async (takId: string) => {
    try {
      const r = await fetch(`/api/taks/${encodeURIComponent(takId)}/comments`);
      const d = await r.json();
      setTakComments(d.comments || []);
    } catch {
      setTakComments([]);
    }
  };

  useEffect(() => {
    const activeTakId = feed?.taks?.[activeIndex]?.id;
    if (activeTakId) loadTakComments(activeTakId);
  }, [feed, activeIndex]);

  const handlePostTakComment = async (e: React.FormEvent, parentId: string | null = null) => {
    e.preventDefault();
    if (!current) return;
    const text = (parentId ? replyText : commentText).trim();
    if (!text) return;
    const token = localStorage.getItem('domtak_token');
    const r = await fetch(`/api/taks/${encodeURIComponent(current.id)}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ body: text, parentId })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      onToast(d.error || (isAr ? 'تعذر نشر التعليق' : 'Could not post comment'));
      return;
    }
    if (parentId) {
      setReplyTargetId(null);
      setReplyText('');
    } else {
      setCommentText('');
    }
    await loadTakComments(current.id);
  };
  const [loading, setLoading] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const enterTimeRef = useRef<number>(Date.now());
  const dwellSentRef = useRef<boolean>(false);
  const swipesCountRef = useRef<number>(0);
  const wheelLockRef = useRef<number>(0);
  const touchStartYRef = useRef<number | null>(null);

  const loadFeed = async (resetIndex = false) => {
    try {
      const data = await fetchTaks();
      setFeed(data);
      if (resetIndex) setActiveIndex(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeed(true);
  }, []);

  const taks: TakShort[] = feed?.taks || [];
  const current = taks[activeIndex] || null;

  useEffect(() => {
    enterTimeRef.current = Date.now();
    dwellSentRef.current = false;
    setPaused(false);
    const v = videoRef.current;
    if (v) {
      v.currentTime = 0;
      v.play().catch(() => {});
    }
  }, [current?.id]);

  // Smooth keyboard Up/Down navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        goTo(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        goTo(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, taks.length]);

  const emitBehaviorSilently = async (
    tak: TakShort,
    eventType: 'quick_skip' | 'dwell_50' | 'complete_100' | 'replay_loop' | 'like' | 'share',
    watchMs = 0
  ) => {
    try {
      const res = await recordTakBehavior({
        takId: tak.id,
        eventType,
        watchMs,
        durationMs: (tak.durationSec || 24) * 1000
      });
      const mapped =
        eventType === 'quick_skip'
          ? 'fast_skip'
          : eventType === 'complete_100'
          ? 'watch_complete'
          : eventType === 'replay_loop'
          ? 'rewatch'
          : eventType;
      const guestKey = localStorage.getItem('domtak_guest_key') || 'guest-default';
      const token = localStorage.getItem('domtak_token');
      fetch('/api/behavior/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          userKey: guestKey,
          contentType: 'short_video',
          contentId: tak.id,
          eventType: mapped,
          watchMs,
          durationMs: (tak.durationSec || 24) * 1000,
          category: tak.category,
          mood: tak.mood,
          creatorId: tak.creatorId
        })
      }).catch(() => {});
      setFeed((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          taks: prev.taks.map((item) =>
            item.id === tak.id
              ? {
                  ...item,
                  views: res.takStats.views,
                  likes: res.takStats.likes,
                  replays: res.takStats.replays
                }
              : item
          )
        };
      });
    } catch {
      // silent background learning
    }
  };

  const goTo = (nextIdx: number) => {
    if (!taks.length) return;
    if (current) {
      const elapsed = Date.now() - enterTimeRef.current;
      if (elapsed < 2000) {
        emitBehaviorSilently(current, 'quick_skip', elapsed);
      } else if (!dwellSentRef.current && elapsed >= 6000) {
        dwellSentRef.current = true;
        emitBehaviorSilently(current, 'dwell_50', elapsed);
      }
    }
    swipesCountRef.current += 1;
    const wrapped = (nextIdx + taks.length) % taks.length;
    setActiveIndex(wrapped);
    setActiveAd(null);
    taksSinceAdRef.current += 1;

    const guestKey = localStorage.getItem('domtak_guest_key') || 'guest-default';
    const token = localStorage.getItem('domtak_token');
    fetch('/api/ads/targeted-decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        userKey: guestKey,
        sessionAgeSec: Math.round((Date.now() - sessionStartRef.current) / 1000),
        itemsSinceLastAd: taksSinceAdRef.current,
        placement: 'taks_vertical',
        currentCategory: taks[wrapped]?.category || ''
      })
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.showAd && d.ad) {
          taksSinceAdRef.current = 0;
          setActiveAd({ ...d.ad, matchedInterest: d.matchedInterest });
        }
      })
      .catch(() => {});

    // Every full cycle, silently refresh feed order from the 70/20/10 Behavior Engine
    if (swipesCountRef.current > 0 && swipesCountRef.current % taks.length === 0) {
      loadFeed(false);
    }
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || !current || !v.duration) return;
    if (!dwellSentRef.current && v.currentTime / v.duration >= 0.45) {
      dwellSentRef.current = true;
      emitBehaviorSilently(current, 'dwell_50', Math.round(v.currentTime * 1000));
    }
  };

  const handleEnded = () => {
    if (!current) return;
    emitBehaviorSilently(current, 'replay_loop', (current.durationSec || 24) * 1000);
    const v = videoRef.current;
    if (v) {
      v.currentTime = 0;
      v.play().catch(() => {});
    }
  };

  const handleVideoTap = () => {
    const v = videoRef.current;
    if (!v) return;
    // TikTok / Reels / Shorts web standard: first tap while muted enables sound instead of pausing
    if (muted) {
      setMuted(false);
      v.muted = false;
      if (v.paused) {
        v.play().catch(() => {});
        setPaused(false);
      }
      return;
    }
    if (v.paused) {
      v.play().catch(() => {});
      setPaused(false);
    } else {
      v.pause();
      setPaused(true);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 25) return;
    const now = Date.now();
    if (now - wheelLockRef.current < 450) return;
    wheelLockRef.current = now;
    if (e.deltaY > 0) goTo(activeIndex + 1);
    else goTo(activeIndex - 1);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const diff = touchStartYRef.current - endY;
    touchStartYRef.current = null;
    if (Math.abs(diff) < 45) return;
    if (diff > 0) goTo(activeIndex + 1);
    else goTo(activeIndex - 1);
  };

  const handleLike = () => {
    if (!current) return;
    const nextLiked = !likedIds[current.id];
    const nextMap = { ...likedIds, [current.id]: nextLiked };
    setLikedIds(nextMap);
    try {
      localStorage.setItem('domtak_liked_taks', JSON.stringify(nextMap));
    } catch { /* ignore */ }
    setFeed((prev) =>
      prev
        ? {
            ...prev,
            taks: prev.taks.map((tk) =>
              tk.id === current.id ? { ...tk, likes: Math.max(0, tk.likes + (nextLiked ? 1 : -1)) } : tk
            )
          }
        : prev
    );
    recordTakBehavior({
      takId: current.id,
      eventType: nextLiked ? 'like' : 'unlike',
      watchMs: 0,
      durationMs: (current.durationSec || 24) * 1000
    }).catch(() => {});
  };

  const handleShare = () => {
    if (!current) return;
    emitBehaviorSilently(current, 'share');
    setShareOpen(true);
  };

  const formatCat = (cat: string) => TAK_CATEGORY_LABELS[cat]?.[isAr ? 'ar' : 'en'] || cat;

  if (loading && !current) {
    return (
      <div className="h-[560px] rounded-3xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-center text-zinc-400 text-sm">
        {isAr ? 'جاري تجهيز تَكّاتك...' : 'Loading Taks...'}
      </div>
    );
  }

  if (!current) {
    return (
      <div className="h-[360px] rounded-3xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-center text-zinc-400 text-sm">
        {isAr ? 'لا توجد تَكّات حالياً.' : 'No Taks available yet.'}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center space-y-4">
      <div className="flex items-center gap-2 text-lg font-extrabold">
        <Flame className="w-5 h-5 text-fuchsia-400" />
        <span>{isAr ? 'تَكّات لك' : 'Taks For You'}</span>
      </div>

      {/* Pure Centered 9:16 Vertical Experience — Scroll Wheel & Touch Swipe Up/Down */}
      <div
        className="flex items-center justify-center gap-4 w-full select-none"
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="relative w-full max-w-[400px] aspect-[9/16] rounded-3xl overflow-hidden bg-black border border-zinc-800 shadow-2xl shadow-violet-950/30">
          <video
            ref={videoRef}
            key={current.id}
            src={current.videoUrl}
            poster={current.posterUrl || undefined}
            playsInline
            autoPlay
            muted={muted}
            onClick={handleVideoTap}
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleEnded}
            className="w-full h-full object-cover cursor-pointer"
          />

          {/* Minimal Top Overlay */}
          <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 pointer-events-none">
            <span className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-xs font-bold text-white border border-white/10">
              {formatCat(current.category)}
            </span>
            <button
              onClick={() => setMuted((m) => !m)}
              className="pointer-events-auto px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md text-white hover:bg-black/90 border border-white/15 flex items-center gap-1.5 text-xs font-bold cursor-pointer"
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? (
                <>
                  <VolumeX className="w-4 h-4" />
                  <span>{isAr ? 'اضغط للصوت' : 'Tap for sound'}</span>
                </>
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </div>

          {paused && (
            <button
              onClick={handleVideoTap}
              className="absolute inset-0 flex items-center justify-center bg-black/25 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-full bg-white/90 text-black flex items-center justify-center shadow-xl">
                <Play className="w-7 h-7 fill-current" />
              </div>
            </button>
          )}

          {/* Bottom Info + Watch Full CTA */}
          <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/95 via-black/75 to-transparent space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-violet-300">@{current.creatorName}</span>
              <span className="text-xs text-zinc-300 font-semibold">
                {activeIndex + 1} / {taks.length}
              </span>
            </div>
            <h3 className="text-lg font-extrabold text-white leading-snug">
              {isAr ? current.titleAr : current.title}
            </h3>
            <p className="text-sm text-zinc-200 line-clamp-2">
              {isAr ? current.captionAr : current.caption}
            </p>

            {(current.linkedTrackId || current.linkedSeriesId) && (
              <button
                onClick={() => {
                  // Immediately stop & silence Tak video so it never keeps playing in the background!
                  if (videoRef.current) {
                    videoRef.current.pause();
                    videoRef.current.muted = true;
                  }
                  setPaused(true);
                  if (current.linkedSeriesId) onOpenLinkedSeries(current.linkedSeriesId);
                  else if (current.linkedTrackId) onOpenLinkedTrack(current.linkedTrackId);
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:opacity-95 text-white text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                {current.linkedSeriesId
                  ? isAr
                    ? 'شاهد المسلسل الكامل'
                    : 'Watch Full Series'
                  : isAr
                  ? 'شاهد العمل الكامل'
                  : 'Watch Full Release'}
              </button>
            )}
          </div>

          {activeAd && (
            <div className="absolute top-14 start-3 end-3 z-30 rounded-2xl bg-zinc-950/92 backdrop-blur-xl border border-amber-500/40 p-3.5 shadow-2xl space-y-2">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-extrabold">
                  {isAr ? `إعلان موجّه • ${activeAd.advertiser}` : `Sponsored • ${activeAd.advertiser}`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const guestKey = localStorage.getItem('domtak_guest_key') || 'guest-default';
                      fetch('/api/ads/interaction', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ userKey: guestKey, campaignId: activeAd.campaignId, placement: 'taks_vertical', eventType: 'hide' })
                      }).catch(() => {});
                      setActiveAd(null);
                    }}
                    className="text-zinc-400 hover:text-rose-300 underline cursor-pointer"
                  >
                    {isAr ? 'إخفاء هذا الإعلان' : 'Hide Ad'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAd(null)}
                    className="px-2 py-0.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-bold cursor-pointer"
                  >
                    {isAr ? 'تخطي ✕' : 'Skip ✕'}
                  </button>
                </div>
              </div>
              <p className="text-xs font-bold text-white leading-snug">{activeAd.headline}</p>
              <a
                href={activeAd.clickUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  const guestKey = localStorage.getItem('domtak_guest_key') || 'guest-default';
                  fetch('/api/ads/interaction', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ userKey: guestKey, campaignId: activeAd.campaignId, placement: 'taks_vertical', eventType: 'click' })
                  }).catch(() => {});
                }}
                className="inline-flex items-center justify-center w-full py-2 rounded-xl bg-gradient-to-r from-amber-500 to-fuchsia-600 text-white text-xs font-extrabold"
              >
                {isAr ? activeAd.ctaLabelAr : activeAd.ctaLabelEn}
              </a>
            </div>
          )}
        </div>

        {/* Clean Floating Vertical Action Stack */}
        <div className="flex flex-col items-center gap-3">
          <button
            onClick={() => goTo(activeIndex - 1)}
            className="p-3 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 transition cursor-pointer"
            title={isAr ? 'السابق' : 'Previous'}
          >
            <ChevronUp className="w-5 h-5" />
          </button>

          <button
            onClick={handleLike}
            className={`flex flex-col items-center gap-1 p-3 rounded-2xl border transition cursor-pointer ${
              likedIds[current.id]
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-400'
                : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Heart className={`w-6 h-6 ${likedIds[current.id] ? 'fill-current' : ''}`} />
            <span className="text-xs font-bold">{current.likes.toLocaleString()}</span>
          </button>

          <button
            onClick={() => setCommentsOpen(true)}
            className="flex flex-col items-center gap-1 p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition cursor-pointer"
            title={isAr ? 'التعليقات والردود' : 'Comments & Replies'}
          >
            <MessageCircle className="w-6 h-6" />
            <span className="text-xs font-bold">{takComments.length}</span>
            <span className="text-[10px] text-zinc-400">{isAr ? 'تعليقات' : 'Comments'}</span>
          </button>

          <button
            onClick={handleShare}
            className="flex flex-col items-center gap-1 p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition cursor-pointer"
          >
            <Share2 className="w-6 h-6" />
            <span className="text-xs font-bold">{isAr ? 'مشاركة' : 'Share'}</span>
          </button>

          <button
            onClick={handleVideoTap}
            className="p-3 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 transition cursor-pointer"
          >
            {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
          </button>

          <button
            onClick={() => goTo(activeIndex + 1)}
            className="p-3 rounded-full bg-violet-600 hover:bg-violet-500 text-white shadow-lg transition cursor-pointer"
            title={isAr ? 'التالي' : 'Next'}
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      </div>

      {shareOpen && current && (
        <DomTakShareModal
          lang={lang}
          contentType="tak"
          contentId={current.id}
          title={isAr ? current.titleAr || current.title : current.title}
          artistName={current.creatorName}
          onClose={() => setShareOpen(false)}
        />
      )}

      {/* Global Standard Taks Threaded Comments & Replies Drawer */}
      {commentsOpen && current && (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md max-h-[80vh] rounded-t-3xl sm:rounded-3xl bg-zinc-900 border border-zinc-700 flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                <MessageCircle className="w-4 h-4 text-cyan-400" />
                {isAr ? `التعليقات (${takComments.length})` : `Comments (${takComments.length})`}
              </div>
              <button
                type="button"
                onClick={() => setCommentsOpen(false)}
                className="p-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {takComments.filter((c) => !c.parentId).length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-400">
                  {isAr ? 'كن أول من يعلّق على هذه التَكّة!' : 'Be the first to comment on this Tak!'}
                </div>
              ) : (
                takComments
                  .filter((c) => !c.parentId)
                  .map((c) => {
                    const replies = takComments.filter((r) => r.parentId === c.id);
                    return (
                      <div key={c.id} className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-white">{c.authorName}</span>
                            {c.isCreatorReply && (
                              <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold">
                                {isAr ? 'المبدع' : 'Creator'}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setReplyTargetId(replyTargetId === c.id ? null : c.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                          >
                            <Reply className="w-3 h-3" /> {isAr ? 'رد' : 'Reply'}
                          </button>
                        </div>
                        <p className="text-xs text-zinc-200 leading-relaxed">{c.body}</p>

                        {replies.length > 0 && (
                          <div className="ms-3 ps-3 border-s border-zinc-800 space-y-1.5">
                            {replies.map((rep) => (
                              <div key={rep.id} className="rounded-xl bg-zinc-900/80 p-2 text-xs">
                                <span className="font-bold text-white me-1.5">{rep.authorName}</span>
                                <span className="text-zinc-300">{rep.body}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {replyTargetId === c.id && (
                          <form onSubmit={(e) => handlePostTakComment(e, c.id)} className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder={isAr ? 'اكتب ردك...' : 'Write a reply...'}
                              className="flex-1 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
                            />
                            <button
                              type="submit"
                              className="px-3 py-1.5 rounded-xl bg-cyan-600 text-white text-xs font-bold cursor-pointer"
                            >
                              {isAr ? 'رد' : 'Send'}
                            </button>
                          </form>
                        )}
                      </div>
                    );
                  })
              )}
            </div>

            <form onSubmit={(e) => handlePostTakComment(e, null)} className="p-3 border-t border-zinc-800 bg-zinc-950 flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={isAr ? 'أضف تعليقاً...' : 'Add a comment...'}
                className="flex-1 px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-500"
              />
              <button
                type="submit"
                className="p-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
