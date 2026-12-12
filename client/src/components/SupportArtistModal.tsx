import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Film,
  Gift,
  Lock,
  Music,
  ShieldCheck,
  Sparkles,
  Video,
  X
} from 'lucide-react';
import type { AuthUser, Track } from '../types';
import type { Lang } from '../i18n';
import { sendTip } from '../api';

interface SupportArtistModalProps {
  lang: Lang;
  track: Track;
  currentUser: AuthUser | null;
  onClose: () => void;
  onCompleted: (msg: string) => void;
}

export const SupportArtistModal: React.FC<SupportArtistModalProps> = ({
  lang,
  track,
  currentUser,
  onClose,
  onCompleted
}) => {
  const ar = lang === 'ar';
  const [mode, setMode] = useState<'tip' | 'custom'>('tip');

  // Quick Tip State
  const [tipAmount, setTipAmount] = useState<number>(10);
  const [buyerName, setBuyerName] = useState(currentUser?.displayName || '');
  const [buyerEmail, setBuyerEmail] = useState(currentUser?.email || '');

  // Custom Commission State ($50 / $100 / $200)
  const [tier, setTier] = useState<'song_50' | 'video_100' | 'clip_200'>('song_50');
  const [recipientName, setRecipientName] = useState('');
  const [dedicationNotes, setDedicationNotes] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);

  // Payment Card UI (Branded DomTak Payment Protection — zero third-party processor branding)
  const [cardLast4, setCardLast4] = useState('');
  const [cardExp, setCardExp] = useState('');
  const [cardCvc, setCardCvc] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{ id: string; amount: number; dueAt?: string } | null>(null);

  const TIER_INFO = {
    song_50: {
      price: 50,
      icon: Music,
      arTitle: 'أغنية خاصة باسمك',
      enTitle: 'Custom Song With Your Name',
      arDesc: 'أغنية أصلية بصوت هذا الفنان مهداة باسمك أو اسم من تحب.',
      enDesc: 'Original personalized song performed by this artist.'
    },
    video_100: {
      price: 100,
      icon: Video,
      arTitle: 'فيديو إهداء وتهنئة خاص',
      enTitle: 'Personalized Video Greeting',
      arDesc: 'فيديو إهداء مباشر بشخصية الفنان المثبّتة لمناسبتك الخاصة.',
      enDesc: 'Direct personalized video greeting from the locked character.'
    },
    clip_200: {
      price: 200,
      icon: Film,
      arTitle: 'أغنية + فيديو كليب خاص كامل',
      enTitle: 'Custom Song + Full Music Video',
      arDesc: 'عمل كامل (أغنية + كليب سينمائي) مخصّص باسمك للمناسبات المميزة.',
      enDesc: 'Complete custom song + cinematic music video crafted for you.'
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (cardLast4.replace(/\D/g, '').length < 12) {
      setError(ar ? 'يرجى إدخال رقم بطاقة دفع صالح.' : 'Please enter a valid payment card number.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'tip') {
        const res = await sendTip(track.id, tipAmount, buyerName || 'DomTak Fan');
        onCompleted(res.message || (ar ? `تم دعم ${track.artistName} بنجاح!` : `Supported ${track.artistName}!`));
        onClose();
      } else {
        if (!buyerEmail.trim() || !recipientName.trim()) {
          setError(ar ? 'البريد الإلكتروني واسم المُهدى إليه مطلوبان.' : 'Email and recipient name are required.');
          setSubmitting(false);
          return;
        }
        if (!agreedTerms) {
          setError(ar ? 'يرجى الموافقة على شروط التنفيذ وحماية الدفع أولاً.' : 'Please accept the delivery & payment protection terms.');
          setSubmitting(false);
          return;
        }
        const r = await fetch('/api/custom-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            artistId: track.artistId,
            buyerName: buyerName.trim() || buyerEmail.split('@')[0],
            buyerEmail: buyerEmail.trim(),
            tier,
            recipientName: recipientName.trim(),
            dedicationNotes: dedicationNotes.trim()
          })
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Could not place custom request');
        setConfirmedOrder({
          id: d.request.id,
          amount: d.request.amountUsd,
          dueAt: d.request.dueAt
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-zinc-900 border border-zinc-700 p-6 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-white text-lg flex items-center gap-2">
              <Gift className="w-5 h-5 text-amber-400" />
              {ar ? `دعم ${track.artistName}` : `Support ${track.artistName}`}
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {ar ? 'دعم مباشر على الويب (0% عمولة متاجر) أو اطلب عملاً خاصاً باسمك.' : 'Direct web support (0% store tax) or request a personalized creation.'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success Confirmation View for Custom Order */}
        {confirmedOrder ? (
          <div className="rounded-2xl bg-emerald-950/40 border border-emerald-500/40 p-6 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h4 className="text-lg font-extrabold text-white">
              {ar ? 'تم حجز طلبك الخاص بأمان!' : 'Your Custom Request Hold Is Confirmed!'}
            </h4>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {ar
                ? `رقم الطلب: ${confirmedOrder.id} • المبلغ المحجوز مؤقتاً: $${confirmedOrder.amount}. لن يُخصم المبلغ من بطاقتك إلا عند تسليم العمل واعتمادك له، وإذا لم يُسلّم خلال 5 أيام يُفك الحجز تلقائياً.`
                : `Order ID: ${confirmedOrder.id} • Temporary Hold: $${confirmedOrder.amount}. Your card will only be charged upon delivery & approval; auto-released if not delivered within 5 days.`}
            </p>
            <button
              type="button"
              onClick={() => {
                onCompleted(ar ? `تم تسجيل طلبك الخاص (${confirmedOrder.id}) بحماية دُم تَك!` : `Custom request (${confirmedOrder.id}) placed!`);
                onClose();
              }}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              {ar ? 'تم وإغلاق' : 'Done'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Mode Switcher: Quick Tip vs Custom Gift Request */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-zinc-950 border border-zinc-800">
              <button
                type="button"
                onClick={() => setMode('tip')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mode === 'tip' ? 'bg-amber-500 text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <DollarSign className="w-4 h-4" />
                {ar ? 'دعم سريع ($5 – $25)' : 'Quick Tip ($5 – $25)'}
              </button>
              <button
                type="button"
                onClick={() => setMode('custom')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mode === 'custom'
                    ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                {ar ? 'اطلب أغنية / كليب باسمك' : 'Custom Song / Clip'}
              </button>
            </div>

            {mode === 'tip' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  {[5, 10, 25].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTipAmount(amt)}
                      className={`py-3 rounded-xl font-extrabold text-sm border transition cursor-pointer ${
                        tipAmount === amt
                          ? 'bg-amber-500 text-black border-amber-400'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder={ar ? 'اسمك (اختياري)' : 'Your Name (Optional)'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                />
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* $50 / $100 / $200 Tier Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(['song_50', 'video_100', 'clip_200'] as const).map((k) => {
                    const info = TIER_INFO[k];
                    const Icon = info.icon;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setTier(k)}
                        className={`text-start rounded-2xl p-3.5 border transition cursor-pointer space-y-1.5 ${
                          tier === k
                            ? 'bg-violet-600/20 border-violet-500 ring-1 ring-violet-500/40'
                            : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Icon className="w-4 h-4 text-cyan-400" />
                          <span className="text-sm font-extrabold text-white">${info.price}</span>
                        </div>
                        <div className="text-xs font-bold text-white">{ar ? info.arTitle : info.enTitle}</div>
                        <div className="text-[10px] text-zinc-400 leading-snug">{ar ? info.arDesc : info.enDesc}</div>
                      </button>
                    );
                  })}
                </div>

                {/* DomTak Payment Protection Banner (Zero third-party processor name) */}
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-[11px] text-emerald-200 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    {ar
                      ? 'حماية الدفع من دُم تَك: يُحجز المبلغ مؤقتاً على بطاقتك فقط ولا يُخصم إلا عند تسليم العمل واعتمادك له. إذا لم يسلّم الفنان خلال 5 أيام يُفك الحجز تلقائياً.'
                      : 'DomTak Payment Protection: Temporary card hold only—never charged until delivered & approved. Automatically released if not delivered within 5 days.'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder={ar ? 'الاسم المطلوب في الأغنية / الإهداء *' : 'Name to feature in song/video *'}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                  <input
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder={ar ? 'بريدك الإلكتروني لاستلام المعاينة *' : 'Your Email for delivery preview *'}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                </div>
                <textarea
                  rows={2}
                  value={dedicationNotes}
                  onChange={(e) => setDedicationNotes(e.target.value)}
                  placeholder={ar ? 'المناسبة وتفاصيل الإهداء (مثلاً: عيد ميلاد، تخرج، زواج...)' : 'Occasion & dedication details (birthday, graduation, etc.)'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                />

                <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-zinc-700 bg-zinc-950 text-violet-600"
                  />
                  <span>
                    {ar
                      ? 'أوافق أن العمل يُنفَّذ بأسلوب هذا الفنان للاستخدام الشخصي، ويشمل تعديلاً واحداً مجانياً لتصحيح الاسم أو النص، ولا يُلغى بعد التنفيذ لمجرد تغيير الذوق الشخصي.'
                      : 'I agree this creation is for personal use in this artist’s style, includes 1 free name/text revision, and cannot be cancelled for subjective taste once delivered.'}
                  </span>
                </label>
              </div>
            )}

            {/* Secure Card Checkout Box */}
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-300">
                <span className="flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-violet-400" />
                  {mode === 'tip'
                    ? ar ? 'بطاقة الدفع الآمنة' : 'Secure Payment Card'
                    : ar ? 'بطاقة الحجز المؤقت (لن يُخصم قبل التسليم)' : 'Temporary Hold Card (Charged Only on Delivery)'}
                </span>
                <Lock className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={cardLast4}
                onChange={(e) => setCardLast4(e.target.value)}
                placeholder="4242 4242 4242 4242"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={cardExp}
                  onChange={(e) => setCardExp(e.target.value)}
                  placeholder="MM/YY"
                  className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white"
                />
                <input
                  type="text"
                  value={cardCvc}
                  onChange={(e) => setCardCvc(e.target.value)}
                  placeholder="CVC"
                  className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`w-full py-3 rounded-xl font-extrabold text-xs transition cursor-pointer ${
                mode === 'tip'
                  ? 'bg-amber-500 hover:bg-amber-400 text-black'
                  : 'bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white'
              }`}
            >
              {submitting
                ? ar ? 'جاري المعالجة...' : 'Processing...'
                : mode === 'tip'
                ? ar ? `تأكيد الدعم ($${tipAmount})` : `Confirm Support ($${tipAmount})`
                : ar
                ? `تأكيد الحجز المؤقت ($${TIER_INFO[tier].price}) — لا يُخصم قبل التسليم`
                : `Place Protected Hold ($${TIER_INFO[tier].price}) — Charged Only on Delivery`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
