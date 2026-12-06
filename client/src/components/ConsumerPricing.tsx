import React from 'react';
import { Check, Crown, Headphones, Sparkles, Car, Video } from 'lucide-react';
import type { AuthUser } from '../types';
import { TRANSLATIONS, type Lang } from '../i18n';

interface ConsumerPricingProps {
  lang: Lang;
  currentUser: AuthUser | null;
  onSelectPlan: (tier: 'domtak_audio' | 'domtak_full') => void;
  onRequireSignIn: () => void;
}

export const ConsumerPricing: React.FC<ConsumerPricingProps> = ({
  lang,
  currentUser,
  onSelectPlan,
  onRequireSignIn
}) => {
  const t = TRANSLATIONS[lang];
  const activeTier = currentUser?.subscriptionTier || 'free';

  const handleChoose = (tier: 'domtak_audio' | 'domtak_full') => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    onSelectPlan(tier);
  };

  return (
    <div className="space-y-8 pb-10">
      <div className="text-center max-w-2xl mx-auto">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-semibold">
          <Crown className="w-3.5 h-3.5" /> {lang === 'ar' ? 'أسعار مصممة للجميع' : 'Listener-First Affordable Pricing'}
        </span>
        <h1 className="text-3xl md:text-4xl font-extrabold text-white mt-3">{t.pricingTitle}</h1>
        <p className="text-sm text-zinc-400 mt-2 leading-relaxed">{t.pricingSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
        {/* Tier 1: Free */}
        <div className="rounded-3xl bg-zinc-900/70 border border-zinc-800 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-zinc-300 font-bold text-base">
              <Headphones className="w-5 h-5 text-zinc-400" /> {t.planFree}
            </div>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-white">$0</span>
              <span className="text-xs text-zinc-400">{t.perMonth}</span>
            </div>
            <p className="text-xs text-zinc-400 mt-2">
              {lang === 'ar' ? 'استماع مجاني كامل مع إعلانات خفيفة.' : 'Full catalog access supported by light audio ads.'}
            </p>

            <ul className="mt-6 space-y-3 text-xs text-zinc-300">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-zinc-400 shrink-0" />
                {lang === 'ar' ? 'تشغيل على الموبايل، اللابتوب، والسيارة' : 'Mobile, Laptop & Car Mode playback'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-zinc-400 shrink-0" />
                {lang === 'ar' ? 'إنشاء قوائم تشغيل ومتابعة الفنانين' : 'Custom Playlists & Artist Follows'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-zinc-400 shrink-0" />
                {lang === 'ar' ? 'جودة صوت قياسية مع إعلانات' : 'Standard audio quality with ads'}
              </li>
            </ul>
          </div>

          <button
            disabled
            className="mt-8 w-full py-2.5 rounded-xl bg-zinc-800 text-zinc-400 font-semibold text-xs"
          >
            {activeTier === 'free' ? t.currentPlan : lang === 'ar' ? 'متاح دائماً' : 'Always Free'}
          </button>
        </div>

        {/* Tier 2: DomTak+ Audio & Car Mode ($2.99/mo) */}
        <div className="rounded-3xl bg-zinc-900/90 border border-emerald-500/40 p-6 flex flex-col justify-between shadow-xl shadow-emerald-500/5">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-base">
                <Car className="w-5 h-5" /> {t.planAudio}
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                {lang === 'ar' ? 'للقيادة والصوت' : 'Audio & Car'}
              </span>
            </div>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-white">$2.99</span>
              <span className="text-xs text-zinc-400">{t.perMonth}</span>
            </div>
            <p className="text-xs text-zinc-400 mt-2">
              {lang === 'ar'
                ? 'أرخص باقة للاستماع بدون إعلانات أثناء القيادة والعمل.'
                : 'Ultra-affordable ad-free audio & Car Mode listening.'}
            </p>

            <ul className="mt-6 space-y-3 text-xs text-zinc-200">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                {lang === 'ar' ? 'بدون إعلانات صوتية نهائياً' : '100% Ad-free Audio & Car Mode'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                {lang === 'ar' ? 'توفير 95% من بيانات الإنترنت بالسيارة' : '95% Data-Saver Car Mode streaming'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                {lang === 'ar' ? 'تحميل أوفلاين لقوائم التشغيل' : 'Offline downloads for your playlists'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                {lang === 'ar' ? 'اشتراكك يذهب مباشرة للفنانين اللي بتسمعلهم' : 'Fan-Powered Royalties to your artists'}
              </li>
            </ul>
          </div>

          <button
            onClick={() => handleChoose('domtak_audio')}
            disabled={activeTier === 'domtak_audio'}
            className={`mt-8 w-full py-3 rounded-xl font-bold text-xs transition cursor-pointer ${
              activeTier === 'domtak_audio'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-emerald-500 hover:bg-emerald-400 text-black'
            }`}
          >
            {activeTier === 'domtak_audio' ? t.currentPlan : `${t.choosePlan} — $2.99`}
          </button>
        </div>

        {/* Tier 3: DomTak+ Full HD Video & Hi-Fi ($4.99/mo) */}
        <div className="rounded-3xl bg-gradient-to-b from-violet-950/60 via-zinc-900 to-zinc-900 border-2 border-violet-500 p-6 flex flex-col justify-between shadow-2xl shadow-violet-600/15 relative">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-violet-300 font-bold text-base">
                <Video className="w-5 h-5" /> {t.planFull}
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-violet-500 text-white text-[10px] font-bold">
                {t.mostPopular}
              </span>
            </div>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-white">$4.99</span>
              <span className="text-xs text-zinc-400">{t.perMonth}</span>
            </div>
            <p className="text-xs text-zinc-300 mt-2">
              {lang === 'ar'
                ? 'كل شيء بدون إعلانات: فيديو كامل Full HD + صوت Hi-Fi + سيارة.'
                : 'Everything ad-free: Full HD Music Videos, Lossless Hi-Fi & Car Mode.'}
            </p>

            <ul className="mt-6 space-y-3 text-xs text-zinc-100">
              <li className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
                {lang === 'ar' ? 'فيديو كليبات كاملة Full HD بدون إعلانات' : 'Ad-free Full HD Music Videos'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-violet-400 shrink-0" />
                {lang === 'ar' ? 'جودة صوت فائقة Lossless Hi-Fi' : 'Lossless Hi-Fi Audio + Car Mode'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-violet-400 shrink-0" />
                {lang === 'ar' ? 'وصول مبكر لألبومات شخصيات الـ AI الحصرية' : 'Early access to exclusive AI persona drops'}
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-violet-400 shrink-0" />
                {lang === 'ar' ? 'حصة أعلى لدعم الفنانين (Fan-Powered)' : 'Boosted Fan-Powered Artist Payouts'}
              </li>
            </ul>
          </div>

          <button
            onClick={() => handleChoose('domtak_full')}
            disabled={activeTier === 'domtak_full'}
            className={`mt-8 w-full py-3 rounded-xl font-bold text-xs transition cursor-pointer ${
              activeTier === 'domtak_full'
                ? 'bg-violet-500/20 text-violet-200 border border-violet-500/40'
                : 'bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white'
            }`}
          >
            {activeTier === 'domtak_full' ? t.currentPlan : `${t.choosePlan} — $4.99`}
          </button>
        </div>
      </div>
    </div>
  );
};
