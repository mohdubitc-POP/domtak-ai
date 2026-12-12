import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Gift,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
  TrendingUp,
  X
} from 'lucide-react';
import type { Lang } from '../i18n';

interface DomTakShareModalProps {
  lang: Lang;
  contentType: 'track' | 'tak' | 'series';
  contentId: string;
  title: string;
  artistName: string;
  onClose: () => void;
}

export const DomTakShareModal: React.FC<DomTakShareModalProps> = ({
  lang,
  contentType,
  contentId,
  title,
  artistName,
  onClose
}) => {
  const ar = lang === 'ar';
  const [dedicationFrom, setDedicationFrom] = useState('');
  const [dedicationMsg, setDedicationMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [totalShares, setTotalShares] = useState<number | null>(null);
  const [storyDownloaded, setStoryDownloaded] = useState(false);

  const createTrackedUrl = async (channel: string): Promise<string> => {
    const origin = window.location.origin;
    try {
      const token = localStorage.getItem('domtak_token');
      const r = await fetch('/api/shares', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          contentType,
          contentId,
          channel,
          dedicationFrom: dedicationFrom.trim(),
          dedicationMsg: dedicationMsg.trim()
        })
      });
      const d = await r.json();
      if (d?.totalShares) setTotalShares(d.totalShares);
      if (d?.shareId) {
        return `${origin}/?share=${encodeURIComponent(d.shareId)}&item=${encodeURIComponent(contentId)}`;
      }
    } catch { /* fallback */ }
    return `${origin}/?item=${encodeURIComponent(contentId)}`;
  };

  const buildShareText = (url: string) => {
    if (dedicationFrom.trim() || dedicationMsg.trim()) {
      return ar
        ? `إهداء خاص من ${dedicationFrom.trim() || 'صديق'}${dedicationMsg.trim() ? `: "${dedicationMsg.trim()}"` : ''}\n${title} — ${artistName} على دُم تَك.ai\n${url}`
        : `Special dedication from ${dedicationFrom.trim() || 'a friend'}${dedicationMsg.trim() ? `: "${dedicationMsg.trim()}"` : ''}\n${title} — ${artistName} on DomTak.ai\n${url}`;
    }
    return ar
      ? `اسمع وشاهد "${title}" لـ ${artistName} على دُم تَك.ai\n${url}`
      : `Listen & watch "${title}" by ${artistName} on DomTak.ai\n${url}`;
  };

  const handleShareChannel = async (channel: 'whatsapp' | 'telegram' | 'x' | 'facebook' | 'copy' | 'native') => {
    const url = await createTrackedUrl(channel);
    const text = buildShareText(url);

    if (channel === 'copy') {
      await navigator.clipboard?.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      return;
    }
    if (channel === 'native' && navigator.share) {
      await navigator.share({ title: `${title} — DomTak.ai`, text, url }).catch(() => {});
      return;
    }
    if (channel === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    } else if (channel === 'telegram') {
      window.open(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    } else if (channel === 'x') {
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    } else if (channel === 'facebook') {
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank', 'noopener');
    }
  };

  // Pure client-side 1080x1920 Branded Story / WhatsApp Status PNG Generator
  const handleDownloadStoryCard = async () => {
    await createTrackedUrl('story_card');
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Luxury dark DomTak gradient background
    const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
    bg.addColorStop(0, '#1e1038');
    bg.addColorStop(0.5, '#09090b');
    bg.addColorStop(1, '#082f49');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1920);

    // Accent top bar
    const bar = ctx.createLinearGradient(0, 0, 1080, 0);
    bar.addColorStop(0, '#7c3aed');
    bar.addColorStop(0.5, '#d946ef');
    bar.addColorStop(1, '#06b6d4');
    ctx.fillStyle = bar;
    ctx.fillRect(0, 0, 1080, 18);

    // Center artwork badge
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = 'rgba(139,92,246,0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(140, 340, 800, 800, 64);
    ctx.fill();
    ctx.stroke();

    // Inner emblem
    const em = ctx.createLinearGradient(340, 540, 740, 940);
    em.addColorStop(0, '#7c3aed');
    em.addColorStop(1, '#06b6d4');
    ctx.fillStyle = em;
    ctx.beginPath();
    ctx.roundRect(410, 610, 260, 260, 56);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 110px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DT', 540, 780);

    // Title & Artist
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 58px sans-serif';
    ctx.fillText(title.slice(0, 32), 540, 1270);

    ctx.fillStyle = '#a78bfa';
    ctx.font = '700 42px sans-serif';
    ctx.fillText(artistName.slice(0, 36), 540, 1345);

    if (dedicationFrom.trim() || dedicationMsg.trim()) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = '600 34px sans-serif';
      const dedLine = dedicationFrom.trim()
        ? `${ar ? 'إهداء من' : 'Dedicated by'} ${dedicationFrom.trim()}`
        : dedicationMsg.trim().slice(0, 42);
      ctx.fillText(dedLine, 540, 1440);
    }

    // Footer CTA
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.roundRect(220, 1600, 640, 110, 55);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 38px sans-serif';
    ctx.fillText(ar ? 'اسمعها وشاهدها كاملة على DomTak.ai' : 'Watch & Listen Full on DomTak.ai', 540, 1668);

    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `domtak-story-${contentId}.png`;
    a.click();
    setStoryDownloaded(true);
    setTimeout(() => setStoryDownloaded(false), 2500);
  };

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-3xl bg-zinc-900 border border-zinc-700 p-6 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-cyan-400" />
              {ar ? 'شارك وارفع الـ Reach' : 'Share & Boost Reach'}
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5 truncate max-w-xs">
              {title} • {artistName}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Out-of-the-Box Dedication Gift Link */}
        <div className="rounded-2xl bg-gradient-to-br from-violet-950/50 via-zinc-950 to-cyan-950/40 border border-violet-500/30 p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-violet-300">
            <Gift className="w-4 h-4" />
            {ar ? 'شاركها كـ إهداء خاص (اختياري)' : 'Share as a Personal Dedication (Optional)'}
          </div>
          <p className="text-[11px] text-zinc-400">
            {ar
              ? 'عند فتح الرابط من واتساب، ستظهر لصديقك بطاقة إهداء باسمك قبل تشغيل العمل مباشرة!'
              : 'When opened from WhatsApp, your friend sees a sleek dedication banner from you right before playback!'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={dedicationFrom}
              onChange={(e) => setDedicationFrom(e.target.value)}
              placeholder={ar ? 'اسمك (مثلاً: أحمد)' : 'Your name (e.g. Ahmad)'}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white"
            />
            <input
              type="text"
              value={dedicationMsg}
              onChange={(e) => setDedicationMsg(e.target.value)}
              placeholder={ar ? 'رسالة إهداء قصيرة...' : 'Short dedication note...'}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white"
            />
          </div>
        </div>

        {/* 2. Instant External Share Channels + Viral Reach Counter */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleShareChannel('whatsapp')}
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </button>
            <button
              type="button"
              onClick={() => handleShareChannel('telegram')}
              className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4" /> Telegram
            </button>
            <button
              type="button"
              onClick={() => handleShareChannel('x')}
              className="py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              X
            </button>
            <button
              type="button"
              onClick={() => handleShareChannel('facebook')}
              className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              Facebook
            </button>
            <button
              type="button"
              onClick={() => handleShareChannel('copy')}
              className="py-2.5 px-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copied ? (ar ? 'تم النسخ' : 'Copied') : ar ? 'نسخ الرابط' : 'Copy Link'}
            </button>
            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <button
                type="button"
                onClick={() => handleShareChannel('native')}
                className="py-2.5 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4" /> {ar ? 'مشاركة الجوال' : 'More'}
              </button>
            )}
          </div>

          {totalShares !== null && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-[11px] text-emerald-300 flex items-center gap-2 font-semibold">
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span>
                {ar
                  ? `تم تسجيل مشاركتك ورفع الـ Reach للعمل! (إجمالي المشاركات النشطة: ${totalShares})`
                  : `Share tracked & Reach boosted! (Total active shares: ${totalShares})`}
              </span>
            </div>
          )}
        </div>

        {/* 3. One-Click 1080x1920 Branded Story / WhatsApp Status Card */}
        <div className="pt-3 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            {ar ? 'جاهز لحالة واتساب أو ستوري إنستغرام (1080×1920)' : 'Ready for WhatsApp Status / IG Story (1080×1920)'}
          </div>
          <button
            type="button"
            onClick={handleDownloadStoryCard}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {storyDownloaded
              ? ar ? 'تم تنزيل الكارت!' : 'Story Card Saved!'
              : ar ? 'حفظ كارت ستوري' : 'Download Story Card'}
          </button>
        </div>
      </div>
    </div>
  );
};
