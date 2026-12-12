import React, { useEffect, useRef, useState } from 'react';
import { Clock, MoonStar, Pause, Play, X } from 'lucide-react';
import type { Lang } from '../i18n';
import { GLOBAL_COUNTRIES } from '../countries';
import { DomTakSelect } from './DomTakSelect';

interface PrayerModeGuardProps {
  lang: Lang;
  userCountry?: string | null;
}

type PrayerKey = 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';

const PRAYER_NAMES: Record<PrayerKey, { ar: string; en: string }> = {
  Fajr: { ar: 'صلاة الفجر', en: 'Fajr Prayer' },
  Dhuhr: { ar: 'صلاة الظهر', en: 'Dhuhr Prayer' },
  Asr: { ar: 'صلاة العصر', en: 'Asr Prayer' },
  Maghrib: { ar: 'صلاة المغرب', en: 'Maghrib Prayer' },
  Isha: { ar: 'صلاة العشاء', en: 'Isha Prayer' }
};

export const PrayerModeGuard: React.FC<PrayerModeGuardProps> = ({ lang, userCountry }) => {
  const ar = lang === 'ar';
  const [enabled, setEnabled] = useState<boolean>(() => localStorage.getItem('domtak_prayer_mode') !== 'off');
  const [countryOverride, setCountryOverride] = useState<string>(() => localStorage.getItem('domtak_prayer_country') || '');
  const [menuOpen, setMenuOpen] = useState(false);

  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [timings, setTimings] = useState<Record<PrayerKey, string> | null>(null);

  // Active 5-second prompt state
  const [activePrompt, setActivePrompt] = useState<PrayerKey | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(5);
  const [pausedForPrayer, setPausedForPrayer] = useState<PrayerKey | null>(null);
  const pausedMediaRef = useRef<HTMLMediaElement[]>([]);
  const triggeredTodayRef = useRef<Set<string>>(new Set());

  const effectiveCountry = countryOverride || userCountry || '';

  useEffect(() => {
    localStorage.setItem('domtak_prayer_mode', enabled ? 'on' : 'off');
  }, [enabled]);

  useEffect(() => {
    const qs = effectiveCountry ? `?country=${encodeURIComponent(effectiveCountry)}` : '';
    fetch(`/api/prayer-times${qs}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.timings) {
          setCity(d.city || '');
          setCountry(d.country || '');
          setTimings(d.timings);
        }
      })
      .catch(() => {});
  }, [effectiveCountry]);

  // Trigger the 5-second choice banner
  const triggerPrayerPrompt = (prayer: PrayerKey) => {
    setActivePrompt(prayer);
    setSecondsLeft(5);
  };

  // Check current HH:MM every 20 seconds when Prayer Mode is ON
  useEffect(() => {
    if (!enabled || !timings) return;
    const check = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const day = now.toISOString().slice(0, 10);
      (Object.keys(PRAYER_NAMES) as PrayerKey[]).forEach((k) => {
        const key = `${day}:${k}`;
        if (timings[k] === hhmm && !triggeredTodayRef.current.has(key)) {
          triggeredTodayRef.current.add(key);
          triggerPrayerPrompt(k);
        }
      });
    };
    check();
    const iv = window.setInterval(check, 20000);
    return () => window.clearInterval(iv);
  }, [enabled, timings]);

  // Auto-dismiss X countdown (5 seconds -> hides automatically)
  useEffect(() => {
    if (!activePrompt) return;
    if (secondsLeft <= 0) {
      setActivePrompt(null);
      return;
    }
    const t = window.setTimeout(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [activePrompt, secondsLeft]);

  const pauseAllPlayingMedia = (prayer: PrayerKey) => {
    const mediaEls = Array.from(document.querySelectorAll<HTMLMediaElement>('audio, video'));
    const playing = mediaEls.filter((el) => !el.paused && !el.ended);
    playing.forEach((el) => el.pause());
    pausedMediaRef.current = playing;
    setActivePrompt(null);
    setPausedForPrayer(prayer);
  };

  const resumeAfterPrayer = () => {
    pausedMediaRef.current.forEach((el) => {
      el.play().catch(() => {});
    });
    pausedMediaRef.current = [];
    setPausedForPrayer(null);
  };

  return (
    <>
      {/* Header Prayer Mode Pill */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
            enabled
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
          }`}
          title={ar ? 'وضع الصلاة التلقائي' : 'Prayer Mode'}
        >
          <MoonStar className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{ar ? 'وضع الصلاة' : 'Prayer'}</span>
        </button>

        {menuOpen && (
          <div className="absolute end-0 mt-2 w-80 rounded-2xl bg-zinc-900 border border-zinc-700 shadow-2xl p-4 space-y-3.5 z-50">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <MoonStar className="w-4 h-4 text-emerald-400" />
                {ar ? 'وضع الصلاة التلقائي' : 'Automatic Prayer Mode'}
              </div>
              <button
                type="button"
                onClick={() => setEnabled((v) => !v)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                  enabled ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {enabled ? (ar ? 'مفعّل' : 'ON') : ar ? 'مغلق' : 'OFF'}
              </button>
            </div>

            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {ar
                ? 'عند دخول وقت الصلاة (حسب دولتك أو الـ IP) يظهر لك خيار إيقاف الموسيقى أو المسلسل أو الفيديو مؤقتاً — ويختفي زر X تلقائياً بعد 5 ثواني.'
                : 'At prayer time (auto-detected by country/IP), you get a gentle choice to pause any music, series, or video — auto-dismisses after 5s.'}
            </p>

            {/* Country Selector */}
            <div>
              <label className="block text-[10px] font-bold text-zinc-400 mb-1">
                {ar ? `الموقع الحالي: ${city || country || 'تلقائي عبر IP'}` : `Location: ${city || country || 'Auto via IP'}`}
              </label>
              <DomTakSelect
                value={countryOverride}
                onChange={(val) => {
                  setCountryOverride(val);
                  localStorage.setItem('domtak_prayer_country', val);
                }}
                searchable
                searchPlaceholder={ar ? 'اختر دولتك...' : 'Select country...'}
                options={[
                  { value: '', label: ar ? 'تلقائي حسب الـ IP' : 'Auto-detect via IP' },
                  ...GLOBAL_COUNTRIES.map((c) => ({
                    value: c.en,
                    label: ar ? `${c.ar} (${c.en})` : `${c.en} (${c.ar})`,
                    keywords: `${c.ar} ${c.en}`
                  }))
                ]}
              />
            </div>

            {/* Today's 5 Prayer Times */}
            {timings && (
              <div className="grid grid-cols-5 gap-1.5 pt-1">
                {(Object.keys(PRAYER_NAMES) as PrayerKey[]).map((k) => (
                  <div key={k} className="rounded-lg bg-zinc-950 border border-zinc-800 p-1.5 text-center">
                    <div className="text-[10px] text-zinc-400 truncate">
                      {ar ? PRAYER_NAMES[k].ar.replace('صلاة ', '') : k}
                    </div>
                    <div className="text-[11px] font-bold text-emerald-300 font-mono mt-0.5">{timings[k]}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  triggerPrayerPrompt('Maghrib');
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                {ar ? 'معاينة تنبيه الصلاة (5 ثواني)' : 'Preview Prayer Alert (5s)'}
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
              >
                {ar ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5-SECOND FLOATING PRAYER CHOICE OVERLAY */}
      {activePrompt && (
        <div
          dir={ar ? 'rtl' : 'ltr'}
          className="fixed top-20 inset-x-4 md:inset-x-auto md:end-6 z-[70] w-auto md:w-[400px] rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-emerald-500/45 shadow-2xl shadow-emerald-950/50 p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                <MoonStar className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-emerald-300">
                  {ar
                    ? `حان الآن موعد ${PRAYER_NAMES[activePrompt].ar}`
                    : `Time for ${PRAYER_NAMES[activePrompt].en}`}
                </div>
                <div className="text-[11px] text-zinc-300 mt-0.5">
                  {ar
                    ? `هل تود إيقاف التشغيل مؤقتاً؟ (${city || country || ''})`
                    : `Would you like to pause playback? (${city || country || ''})`}
                </div>
              </div>
            </div>

            {/* X Button visible for 5 seconds then auto-dismisses */}
            <button
              type="button"
              onClick={() => setActivePrompt(null)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-300 shrink-0 cursor-pointer"
              title={ar ? 'تجاهل واستمرار التشغيل' : 'Dismiss'}
            >
              <X className="w-3.5 h-3.5" />
              <span>{secondsLeft}s</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => pauseAllPlayingMedia(activePrompt)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              {ar ? 'نعم، إيقاف مؤقت للصلاة' : 'Yes, Pause for Prayer'}
            </button>
            <button
              type="button"
              onClick={() => setActivePrompt(null)}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
            >
              {ar ? 'استمرار' : 'Continue'}
            </button>
          </div>

          {/* 5-second visual progress bar */}
          <div className="h-1 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-1000 ease-linear"
              style={{ width: `${(secondsLeft / 5) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* CALM RESUME PILL AFTER PAUSING FOR PRAYER */}
      {pausedForPrayer && (
        <div
          dir={ar ? 'rtl' : 'ltr'}
          className="fixed bottom-24 end-6 z-[70] rounded-2xl bg-zinc-950/95 border border-emerald-500/40 shadow-2xl px-4 py-3 flex items-center gap-3"
        >
          <MoonStar className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold text-zinc-200">
            {ar ? `تقبل الله — متوقف لـ${PRAYER_NAMES[pausedForPrayer].ar}` : `Paused for ${PRAYER_NAMES[pausedForPrayer].en}`}
          </span>
          <button
            type="button"
            onClick={resumeAfterPrayer}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            {ar ? 'استئناف' : 'Resume'}
          </button>
          <button
            type="button"
            onClick={() => setPausedForPrayer(null)}
            className="text-zinc-500 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
