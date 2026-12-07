import React, { useEffect, useRef, useState } from 'react';
import { CreditCard, ShieldCheck, Lock, X, Loader2, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

declare global {
  interface Window {
    Stripe?: any;
  }
}

interface StripePaymentModalProps {
  lang: 'ar' | 'en';
  authToken?: string | null;
  pack: {
    id: string;
    nameAr: string;
    nameEn: string;
    credits: number;
    priceUsd: number;
  };
  promoCode?: string;
  onClose: () => void;
  onSuccess: (summary: { totalCreditsAdded: number; balanceAfter?: number }) => void;
}

let stripeScriptPromise: Promise<void> | null = null;
function loadStripeJs(): Promise<void> {
  if (typeof window !== 'undefined' && window.Stripe) return Promise.resolve();
  if (!stripeScriptPromise) {
    stripeScriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://js.stripe.com/v3/';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load Stripe.js'));
      document.head.appendChild(s);
    });
  }
  return stripeScriptPromise;
}

/**
 * Embedded Stripe Elements Payment Modal styled natively in DomTak.ai's glassmorphic theme.
 * - Card inputs & 3D Secure (Bank OTP) stay 100% inside DomTak's modal (zero external redirect).
 * - Never touches or stores card numbers on DomTak servers.
 * - Supports optional monthly Auto-Renew consent (via Stripe off_session + Webhook).
 */
export const StripePaymentModal: React.FC<StripePaymentModalProps> = ({
  lang,
  authToken,
  pack,
  promoCode = '',
  onClose,
  onSuccess
}) => {
  const isAr = lang === 'ar';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stripeRef = useRef<any>(null);
  const elementsRef = useRef<any>(null);

  const [autoRenew, setAutoRenew] = useState(false);
  const [loadingIntent, setLoadingIntent] = useState(true);
  const [paying, setPaying] = useState(false);
  const [intentInfo, setIntentInfo] = useState<{
    clientSecret: string;
    paymentIntentId: string;
    publishableKey: string;
    amountUsd: number;
    totalCredits: number;
    mode: string;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const authHeaders = (): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  };

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setLoadingIntent(true);
      setErr(null);
      try {
        await loadStripeJs();
        const res = await fetch('/api/stripe/create-payment-intent', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ packId: pack.id, promoCode, autoRenew })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not initialize payment');
        if (cancelled) return;

        setIntentInfo(data);

        const isLight = document.documentElement.classList.contains('light');
        const stripe = window.Stripe(data.publishableKey, { locale: isAr ? 'ar' : 'en' });
        const elements = stripe.elements({
          clientSecret: data.clientSecret,
          appearance: {
            theme: isLight ? 'stripe' : 'night',
            variables: {
              colorPrimary: '#8b5cf6',
              colorBackground: isLight ? '#ffffff' : '#09090b',
              colorText: isLight ? '#18181b' : '#f4f4f5',
              colorDanger: '#f43f5e',
              fontFamily: isAr ? 'Tajawal, system-ui, sans-serif' : 'Plus Jakarta Sans, system-ui, sans-serif',
              borderRadius: '14px'
            }
          }
        });

        stripeRef.current = stripe;
        elementsRef.current = elements;

        if (mountRef.current) {
          mountRef.current.innerHTML = '';
          const paymentElement = elements.create('payment', { layout: 'tabs' });
          paymentElement.mount(mountRef.current);
        }
      } catch (e: any) {
        if (!cancelled) setErr(e?.message || 'Payment initialization failed');
      } finally {
        if (!cancelled) setLoadingIntent(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [pack.id, promoCode, autoRenew]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripeRef.current || !elementsRef.current || !intentInfo) return;
    setPaying(true);
    setErr(null);
    try {
      // Runs 3D Secure / Bank OTP inside DomTak's embedded pop-up modal (no redirect!)
      const { error, paymentIntent } = await stripeRef.current.confirmPayment({
        elements: elementsRef.current,
        redirect: 'if_required',
        confirmParams: {
          return_url: window.location.href
        }
      });

      if (error) {
        throw new Error(error.message || 'Card payment failed');
      }

      const piId = paymentIntent?.id || intentInfo.paymentIntentId;
      const verifyRes = await fetch('/api/stripe/confirm-payment', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ paymentIntentId: piId })
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) throw new Error(verifyData.error || 'Payment verification failed');

      setDone(true);
      onSuccess({
        totalCreditsAdded: verifyData.totalCreditsAdded || intentInfo.totalCredits,
        balanceAfter: verifyData.balanceAfter
      });
    } catch (e: any) {
      setErr(e?.message || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-3xl bg-zinc-950 border border-violet-500/40 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-violet-950/70 via-fuchsia-950/40 to-zinc-950 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shadow-lg">
              <CreditCard className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">
                {isAr ? 'الدفع الآمن داخل دومتاك' : 'Secure In-App Payment'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {isAr ? pack.nameAr : pack.nameEn} •{' '}
                <span className="text-amber-300 font-bold">
                  {(intentInfo?.totalCredits || pack.credits).toLocaleString()} {isAr ? 'كريديت' : 'Credits'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-6 space-y-4">
          {/* Amount Summary */}
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 px-4 py-3 flex items-center justify-between text-sm">
            <span className="text-zinc-400 font-bold">{isAr ? 'الإجمالي المستحق:' : 'Total Due:'}</span>
            <span className="text-xl font-black text-emerald-400">
              ${(intentInfo?.amountUsd ?? pack.priceUsd).toFixed(2)} USD
            </span>
          </div>

          {/* Optional Auto-Renew Consent Checkbox */}
          <label className="flex items-start gap-2.5 rounded-2xl bg-zinc-900/50 border border-zinc-800/80 p-3 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRenew}
              onChange={(e) => setAutoRenew(e.target.checked)}
              className="mt-0.5 accent-violet-500"
            />
            <span>
              <span className="font-bold text-white flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-violet-400" />
                {isAr ? 'تفعيل التجديد التلقائي الشهري (اختياري)' : 'Enable Monthly Auto-Renew (Optional)'}
              </span>
              <span className="block text-[11px] text-zinc-400 mt-0.5">
                {isAr
                  ? 'نحفظ موافقتك لدى Stripe فقط (لا نخزّن رقم بطاقتك أبداً) ويمكنك الإلغاء بأي وقت.'
                  : 'Stored securely by Stripe only (card numbers never touch DomTak servers). Cancel anytime.'}
              </span>
            </span>
          </label>

          {err && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold px-3.5 py-2.5 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {err}
            </div>
          )}

          {done ? (
            <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/40 p-5 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <div className="text-base font-black text-white">
                {isAr ? 'تم الدفع وشحن الكريديت بنجاح!' : 'Payment Confirmed & Credits Added!'}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-5 py-2 rounded-xl bg-emerald-500 text-black font-extrabold text-xs cursor-pointer"
              >
                {isAr ? 'إغلاق والعودة للاستوديو' : 'Done'}
              </button>
            </div>
          ) : (
            <>
              {loadingIntent && (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                  {isAr ? 'جاري تجهيز بوابة الدفع الآمنة...' : 'Loading secure payment form...'}
                </div>
              )}

              {/* Embedded Stripe Payment Element (Card + Apple Pay / Google Pay + 3DS Pop-up) */}
              <div ref={mountRef} className={loadingIntent ? 'hidden' : 'min-h-[160px]'} />

              <button
                type="submit"
                disabled={loadingIntent || paying || !intentInfo}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-amber-500 hover:opacity-95 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl cursor-pointer disabled:opacity-50"
              >
                {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                {paying
                  ? isAr
                    ? 'جاري تأكيد الدفع مع البنك...'
                    : 'Confirming payment...'
                  : isAr
                    ? `ادفع $${(intentInfo?.amountUsd ?? pack.priceUsd).toFixed(2)} الآن`
                    : `Pay $${(intentInfo?.amountUsd ?? pack.priceUsd).toFixed(2)} Now`}
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[10px] text-zinc-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {isAr
                  ? 'مشفّر بالكامل عبر Stripe PCI-DSS — لا يتم تخزين بيانات البطاقة على سيرفرات دومتاك'
                  : '256-bit Stripe PCI-DSS Encrypted — Card details never touch DomTak servers'}
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
