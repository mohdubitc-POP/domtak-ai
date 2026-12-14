import React, { useEffect, useState } from 'react';
import { Coins, ShieldCheck, X } from 'lucide-react';
import type { Lang } from '../i18n';

export type DomTakPricingMap = Record<string, number>;

const DEFAULT_PRICING: DomTakPricingMap = {
  beat_equalizer_video: 0,
  smart_cover: 15,
  director_plan: 10,
  ai_cover: 15,
  scene_regen: 5,
  flux_keyframe: 10,
  ltx25_video: 35,
  lyria_song: 50,
  cina_short_clip: 300,
  character_lora_train: 500,
  auto_director_batch: 1200,
  cina_series_minute: 400
};

export function emitCreditsUpdated() {
  window.dispatchEvent(new Event('domtak:credits-updated'));
}

/**
 * Shared live hook for Admin-editable service prices + user's live credit balance.
 */
export function useDomTakPricing() {
  const [prices, setPrices] = useState<DomTakPricingMap>(DEFAULT_PRICING);
  const [balance, setBalance] = useState<number | null>(null);

  const refresh = async () => {
    const token = localStorage.getItem('domtak_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const res = await fetch('/api/credits/ledger', { headers });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.balanceCredits === 'number') setBalance(data.balanceCredits);
        if (Array.isArray(data?.servicePricing)) {
          const next: DomTakPricingMap = { ...DEFAULT_PRICING };
          for (const s of data.servicePricing) {
            if (s?.actionType && typeof s.credits === 'number') {
              next[s.actionType] = s.credits;
            }
          }
          setPrices(next);
        }
        return;
      }
    } catch {
      // fall back to public pricing endpoint
    }
    try {
      const pub = await fetch('/api/credits/pricing');
      if (pub.ok) {
        const data = await pub.json();
        if (Array.isArray(data?.services)) {
          const next: DomTakPricingMap = { ...DEFAULT_PRICING };
          for (const s of data.services) {
            if (s?.actionType && typeof s.credits === 'number') {
              next[s.actionType] = s.credits;
            }
          }
          setPrices(next);
        }
      }
    } catch {
      // keep defaults
    }
  };

  useEffect(() => {
    refresh();
    const onUpdated = () => refresh();
    window.addEventListener('domtak:credits-updated', onUpdated);
    return () => window.removeEventListener('domtak:credits-updated', onUpdated);
  }, []);

  return { prices, balance, refreshPricing: refresh };
}

/**
 * Unified, calm, minimalist Credit Price Pill (1 consistent style across Dark & Light Mode).
 */
export const DomTakPricePill: React.FC<{
  credits: number;
  lang: Lang;
  suffixAr?: string;
  suffixEn?: string;
}> = ({ credits, lang, suffixAr, suffixEn }) => {
  const ar = lang === 'ar';
  if (credits <= 0) {
    return (
      <span className="domtak-price-pill domtak-price-pill--free inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-200 whitespace-nowrap">
        {ar ? 'مجاني' : 'Free'}
      </span>
    );
  }
  const suffix = ar ? suffixAr : suffixEn;
  return (
    <span className="domtak-price-pill inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-950/90 border border-zinc-700 text-[11px] font-extrabold text-zinc-100 whitespace-nowrap">
      <Coins className="w-3 h-3 text-violet-400 shrink-0" />
      <span>
        {credits.toLocaleString()} {ar ? 'كريدت' : 'cr'}
        {suffix ? ` ${suffix}` : ''}
      </span>
    </span>
  );
};

interface CreditConfirmModalProps {
  lang: Lang;
  open: boolean;
  serviceTitle: string;
  costCredits: number;
  currentBalance: number | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const CreditConfirmModal: React.FC<CreditConfirmModalProps> = ({
  lang,
  open,
  serviceTitle,
  costCredits,
  currentBalance,
  busy = false,
  onConfirm,
  onCancel
}) => {
  if (!open) return null;
  const ar = lang === 'ar';
  const hasBalanceInfo = currentBalance !== null;
  const insufficient = hasBalanceInfo && currentBalance < costCredits;
  const afterBalance = hasBalanceInfo ? currentBalance - costCredits : null;

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="domtak-confirm-modal w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Minimal Header */}
        <div className="domtak-confirm-header px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-violet-600/15 border border-violet-500/30 flex items-center justify-center">
              <Coins className="w-4 h-4 text-violet-400" />
            </div>
            <h3 className="text-sm font-extrabold text-white">
              {ar ? 'تأكيد خصم الكريدت' : 'Confirm Credit Usage'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Neutral Body */}
        <div className="p-5 space-y-4 text-xs">
          <p className="text-zinc-300 leading-relaxed">
            {ar
              ? `هل أنت موافق على تشغيل خدمة "${serviceTitle}" وخصم الكريدت التالي من رصيدك؟`
              : `Do you want to run "${serviceTitle}" and deduct the credit amount below from your balance?`}
          </p>

          <div className="domtak-confirm-box rounded-xl bg-zinc-950 border border-zinc-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">{ar ? 'التكلفة:' : 'Service Cost:'}</span>
              <DomTakPricePill credits={costCredits} lang={lang} />
            </div>

            {hasBalanceInfo && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">{ar ? 'رصيدك الحالي:' : 'Current Balance:'}</span>
                  <span className="font-bold text-white">
                    {currentBalance.toLocaleString()} {ar ? 'كريدت' : 'cr'}
                  </span>
                </div>
                <div className="pt-2 border-t border-zinc-800 flex items-center justify-between">
                  <span className="text-zinc-400">{ar ? 'الرصيد بعد العملية:' : 'Balance After:'}</span>
                  <span className={`font-extrabold ${insufficient ? 'text-rose-400' : 'text-white'}`}>
                    {insufficient
                      ? ar
                        ? 'الرصيد غير كافٍ'
                        : 'Insufficient Balance'
                      : `${afterBalance!.toLocaleString()} ${ar ? 'كريدت' : 'cr'}`}
                  </span>
                </div>
              </>
            )}
          </div>

          {insufficient ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-rose-400 leading-relaxed">
              {ar
                ? 'رصيدك الحالي لا يكفي لهذه الخدمة. يمكنك شحن باقة كريدت أو التحويل من أرباحك الكاش (+15% بونص) من تبويب "الأرباح والصفحة".'
                : 'Your credit balance is insufficient. Top up a credit pack or convert from your Cash Earnings (+15% bonus) in Finance & Profile.'}
            </div>
          ) : (
            <div className="flex items-start gap-2 text-[11px] text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
              <span>
                {ar
                  ? 'حماية دُم تَك: إذا فشل التوليد لأي سبب تقني، يُسترجع الكريدت تلقائياً إلى رصيدك فوراً.'
                  : 'DomTak Protection: If generation fails for any reason, credits are refunded automatically.'}
              </span>
            </div>
          )}
        </div>

        {/* Clean Yes / No Footer Buttons */}
        <div className="domtak-confirm-footer px-5 py-3.5 border-t border-zinc-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="domtak-confirm-cancel px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-200 cursor-pointer"
          >
            {ar ? 'لا، إلغاء' : 'No, Cancel'}
          </button>
          <button
            type="button"
            disabled={busy || insufficient}
            onClick={onConfirm}
            className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
          >
            {busy
              ? ar
                ? 'جاري التنفيذ...'
                : 'Processing...'
              : ar
              ? `نعم، موافق (${costCredits.toLocaleString()} كريدت)`
              : `Yes, Confirm (${costCredits.toLocaleString()} cr)`}
          </button>
        </div>
      </div>
    </div>
  );
};
