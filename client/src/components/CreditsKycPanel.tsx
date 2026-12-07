import React, { useEffect, useState } from 'react';
import {
  Coins,
  ShieldCheck,
  Sparkles,
  Upload,
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
  PlusCircle,
  Loader2,
  Receipt,
  Tag
} from 'lucide-react';
import { DomTakSelect } from './DomTakSelect';
import { StripePaymentModal } from './StripePaymentModal';

interface CreditPack {
  id: string;
  nameEn: string;
  nameAr: string;
  credits: number;
  priceUsd: number;
  popular?: boolean;
  badgeAr?: string;
  badgeEn?: string;
}

interface LedgerItem {
  id: string;
  action_type: string;
  credits_delta: number;
  balance_after: number;
  note: string;
  created_at: string;
}

interface WalletSummary {
  userId: string;
  balanceCredits: number;
  usdValue: number;
  lifetimePurchasedCredits: number;
  lifetimeSpentCredits: number;
  tier: string;
  kycStatus: 'unverified' | 'pending_review' | 'approved' | 'rejected';
  kyc?: {
    id: string;
    full_legal_name: string;
    country: string;
    id_document_type: string;
    status: string;
    reviewer_note?: string;
    submitted_at: string;
  } | null;
  packs: CreditPack[];
  pricing: Record<string, { credits: number; labelAr: string; labelEn: string }>;
  recentLedger: LedgerItem[];
}

interface CreditsKycPanelProps {
  lang: 'ar' | 'en';
  authToken?: string | null;
  initialTab?: 'credits' | 'kyc';
  onClose: () => void;
  onWalletUpdated?: (wallet: WalletSummary) => void;
}

export const CreditsKycPanel: React.FC<CreditsKycPanelProps> = ({
  lang,
  authToken,
  initialTab = 'credits',
  onClose,
  onWalletUpdated
}) => {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'credits' | 'kyc'>(initialTab);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [approvingKyc, setApprovingKyc] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState('');
  const [promoInfo, setPromoInfo] = useState<{ code: string; discountPercent: number; bonusCredits: number } | null>(null);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [checkoutPack, setCheckoutPack] = useState<CreditPack | null>(null);

  // KYC form fields
  const [fullLegalName, setFullLegalName] = useState('');
  const [country, setCountry] = useState('Jordan');
  const [idDocumentType, setIdDocumentType] = useState<'national_id' | 'passport' | 'drivers_license'>('national_id');
  const [idLast4, setIdLast4] = useState('');
  const [idFrontFile, setIdFrontFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(true);

  const authHeaders = (): Record<string, string> => {
    const h: Record<string, string> = {};
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  };

  const fetchWallet = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/credits/wallet', { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.wallet) {
        setWallet(data.wallet);
        onWalletUpdated?.(data.wallet);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWallet();
    fetch('/api/stripe/config')
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && d.configured) setStripeConfigured(true);
      })
      .catch(() => {});
  }, []);

  const handleApplyPromo = async () => {
    if (!promoCode.trim()) return;
    setErr(null);
    const res = await fetch(`/api/credits/promo/${encodeURIComponent(promoCode.trim())}`);
    const data = await res.json();
    if (res.ok && data.promo) {
      setPromoInfo(data.promo);
      setMsg(
        isAr
          ? `تم تفعيل كود الخصم ${data.promo.code} (${data.promo.discountPercent}% خصم + ${data.promo.bonusCredits} كريديت هدية)!`
          : `Promo ${data.promo.code} applied (${data.promo.discountPercent}% off + ${data.promo.bonusCredits} bonus credits)!`
      );
    } else {
      setPromoInfo(null);
      setErr(isAr ? 'كود الخصم غير صالح أو منتهي.' : 'Invalid or expired promo code.');
    }
  };

  const handleTopup = async (packId: string) => {
    // If real Stripe keys are configured in /admin, open Embedded Stripe Elements inside DomTak's theme!
    if (stripeConfigured && wallet) {
      const target = wallet.packs.find((p) => p.id === packId);
      if (target) {
        setCheckoutPack(target);
        return;
      }
    }

    setBusyPackId(packId);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch('/api/credits/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ packId, promoCode: promoInfo?.code || '' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Top-up failed');
      setWallet(data.wallet);
      onWalletUpdated?.(data.wallet);
      setMsg(
        isAr
          ? `تم شحن +${(data.totalCreditsAdded || data.pack.credits).toLocaleString()} كريديت بنجاح! رصيدك الآن ${data.balanceAfter.toLocaleString()} كريديت.`
          : `Added +${(data.totalCreditsAdded || data.pack.credits).toLocaleString()} credits! New balance: ${data.balanceAfter.toLocaleString()}.`
      );
    } catch (e: any) {
      setErr(e?.message || 'Top-up failed');
    } finally {
      setBusyPackId(null);
    }
  };

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullLegalName.trim()) {
      setErr(isAr ? 'الاسم القانوني الكامل مطلوب.' : 'Full legal name is required.');
      return;
    }
    setSubmittingKyc(true);
    setErr(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('fullLegalName', fullLegalName.trim());
      fd.append('country', country.trim());
      fd.append('idDocumentType', idDocumentType);
      fd.append('idDocumentLast4', idLast4.trim());
      fd.append('voiceConsentSigned', String(voiceConsent));
      if (idFrontFile) fd.append('idFront', idFrontFile);
      if (selfieFile) fd.append('selfie', selfieFile);

      const res = await fetch('/api/kyc/submit', {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'KYC submission failed');
      setWallet(data.wallet);
      onWalletUpdated?.(data.wallet);
      setMsg(isAr ? 'تم إرسال طلب توثيق الهوية (KYC) بنجاح وهو الآن قيد المراجعة!' : 'KYC submitted and pending review!');
    } catch (e: any) {
      setErr(e?.message || 'KYC submission failed');
    } finally {
      setSubmittingKyc(false);
    }
  };

  const handleQuickApproveKyc = async (kycId: string) => {
    setApprovingKyc(true);
    setErr(null);
    try {
      const res = await fetch(`/api/kyc/${kycId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ status: 'approved', reviewerNote: 'Verified via DomTak Admin Review' })
      });
      if (!res.ok) throw new Error('Approval failed');
      await fetchWallet();
      setMsg(isAr ? 'تم توثيق الحساب (KYC Approved) بنجاح!' : 'Creator KYC Approved!');
    } catch (e: any) {
      setErr(e?.message || 'Approval failed');
    } finally {
      setApprovingKyc(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl text-white">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-zinc-950/95 backdrop-blur border-b border-zinc-800 px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500 to-fuchsia-600 flex items-center justify-center">
              {tab === 'credits' ? <Coins className="w-5 h-5 text-white" /> : <ShieldCheck className="w-5 h-5 text-white" />}
            </div>
            <div>
              <h2 className="text-lg font-extrabold">
                {isAr ? 'محفظة الكريديت وتوثيق الكرييتور (KYC)' : 'Creator Credits Wallet & KYC Verification'}
              </h2>
              <p className="text-xs text-zinc-400">
                {isAr ? '100 كريديت = $1.00 • شفافية كاملة لتكلفة كل مشهد وصوت' : '100 Credits = $1.00 USD • Transparent per-scene billing'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('credits')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
              tab === 'credits' ? 'bg-amber-500 text-black' : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Coins className="w-4 h-4" />
            {isAr ? 'محفظة الكريديت والباقات' : 'Credits & Top-Up'}
          </button>
          <button
            type="button"
            onClick={() => setTab('kyc')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
              tab === 'kyc' ? 'bg-emerald-500 text-black' : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {isAr ? 'توثيق الهوية وحقوق الصوت (KYC)' : 'Identity & Voice KYC'}
            {wallet?.kycStatus === 'approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="p-6 space-y-5">
          {msg && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold px-4 py-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {msg}
            </div>
          )}
          {err && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold px-4 py-3 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {err}
            </div>
          )}

          {loading || !wallet ? (
            <div className="py-12 flex items-center justify-center text-zinc-400 gap-2 text-sm">
              <Loader2 className="w-5 h-5 animate-spin" />
              {isAr ? 'جاري تحميل المحفظة...' : 'Loading wallet...'}
            </div>
          ) : tab === 'credits' ? (
            <>
              {/* Balance Hero */}
              <div className="rounded-2xl bg-gradient-to-r from-zinc-900 via-violet-950/40 to-zinc-900 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-zinc-400 font-semibold">{isAr ? 'رصيدك الحالي' : 'Current Balance'}</div>
                  <div className="text-3xl font-black text-amber-400 flex items-baseline gap-2 mt-1">
                    {wallet.balanceCredits.toLocaleString()}
                    <span className="text-sm font-bold text-zinc-300">{isAr ? 'كريديت' : 'Credits'}</span>
                    <span className="text-xs font-semibold text-zinc-400">(${wallet.usdValue.toFixed(2)})</span>
                  </div>
                </div>
                <div className="flex gap-4 text-xs">
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 px-3 py-2">
                    <div className="text-zinc-400">{isAr ? 'تم شحنه' : 'Purchased'}</div>
                    <div className="font-bold text-emerald-400 mt-0.5">{wallet.lifetimePurchasedCredits.toLocaleString()}</div>
                  </div>
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 px-3 py-2">
                    <div className="text-zinc-400">{isAr ? 'تم استهلاكه' : 'Spent'}</div>
                    <div className="font-bold text-fuchsia-400 mt-0.5">{wallet.lifetimeSpentCredits.toLocaleString()}</div>
                  </div>
                </div>
              </div>

              {/* Promo Code Bar (100% Dynamic from Admin Discounts Table) */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-amber-400 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder={isAr ? 'عندك كود خصم؟ (مثال: DOMTAK20)' : 'Have a promo code? (e.g. DOMTAK20)'}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 ps-9 pe-3 py-2 text-xs text-white font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-extrabold cursor-pointer"
                >
                  {isAr ? 'تطبيق الخصم' : 'Apply'}
                </button>
              </div>

              {/* Dynamic Credit Packs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {wallet.packs.map((pack) => (
                  <div
                    key={pack.id}
                    className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
                      pack.popular
                        ? 'bg-gradient-to-b from-violet-950/60 to-zinc-900 border-violet-500/60'
                        : 'bg-zinc-900/70 border-zinc-800'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-extrabold">{isAr ? pack.nameAr : pack.nameEn}</span>
                        {pack.popular && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-600 text-[10px] font-bold text-white">PRO</span>
                        )}
                      </div>
                      <div className="text-2xl font-black text-amber-400">
                        {pack.credits.toLocaleString()} <span className="text-xs text-zinc-400">{isAr ? 'كريديت' : 'cr'}</span>
                      </div>
                      <div className="text-[11px] text-emerald-400 font-semibold">{isAr ? pack.badgeAr : pack.badgeEn}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTopup(pack.id)}
                      disabled={busyPackId === pack.id}
                      className="w-full py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {busyPackId === pack.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
                      {isAr ? `شحن الآن — $${pack.priceUsd}` : `Top Up — $${pack.priceUsd}`}
                    </button>
                  </div>
                ))}
              </div>

              {/* Cost Table */}
              <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-4 space-y-2">
                <div className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  {isAr ? 'تسعيرة الخدمات داخل الاستوديو' : 'Studio Action Pricing'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {Object.entries(wallet.pricing).map(([key, item]) => (
                    <div key={key} className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2 border border-zinc-800/80">
                      <span className="text-zinc-300">{isAr ? item.labelAr : item.labelEn}</span>
                      <span className="font-extrabold text-amber-400 shrink-0">{item.credits} {isAr ? 'كريديت' : 'cr'}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Ledger */}
              {wallet.recentLedger.length > 0 && (
                <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-4 space-y-2">
                  <div className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-cyan-400" />
                    {isAr ? 'آخر الحركات' : 'Recent Transactions'}
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {wallet.recentLedger.map((item) => (
                      <div key={item.id} className="flex items-center justify-between text-xs bg-zinc-950 rounded-lg px-3 py-2 border border-zinc-800/60">
                        <div className="truncate flex-1 pe-2">
                          <span className="text-zinc-200 font-semibold">{item.note || item.action_type}</span>
                          <span className="text-[10px] text-zinc-500 ms-2">{new Date(item.created_at).toLocaleString()}</span>
                        </div>
                        <span className={`font-extrabold shrink-0 ${item.credits_delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {item.credits_delta >= 0 ? `+${item.credits_delta}` : item.credits_delta}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* KYC TAB */
            <div className="space-y-4">
              {/* Current KYC Status Banner */}
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {wallet.kycStatus === 'approved' ? (
                    <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                  ) : wallet.kycStatus === 'pending_review' ? (
                    <Clock className="w-7 h-7 text-amber-400" />
                  ) : (
                    <ShieldCheck className="w-7 h-7 text-zinc-400" />
                  )}
                  <div>
                    <div className="text-sm font-extrabold">
                      {wallet.kycStatus === 'approved'
                        ? isAr
                          ? 'حسابك موثّق بالكامل (KYC Verified ✓)'
                          : 'Creator Identity Verified (KYC Approved ✓)'
                        : wallet.kycStatus === 'pending_review'
                        ? isAr
                          ? 'طلب التوثيق قيد المراجعة'
                          : 'KYC Verification Pending Review'
                        : isAr
                        ? 'الحساب غير موثّق بعد'
                        : 'Identity Not Yet Verified'}
                    </div>
                    <p className="text-xs text-zinc-400">
                      {isAr
                        ? 'توثيق الهوية وحقوق الصوت يفتح لك استنساخ صوتك القانوني وسحب أرباحك وحماية شخصيتك.'
                        : 'KYC unlocks authorized voice cloning, creator payouts, and likeness rights protection.'}
                    </p>
                  </div>
                </div>

                {wallet.kycStatus === 'pending_review' && wallet.kyc?.id && (
                  <button
                    type="button"
                    onClick={() => handleQuickApproveKyc(wallet.kyc!.id)}
                    disabled={approvingKyc}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
                  >
                    {approvingKyc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    {isAr ? 'اعتماد فوري (Admin Test)' : 'Approve KYC (Admin)'}
                  </button>
                )}
              </div>

              {wallet.kycStatus !== 'approved' && (
                <form onSubmit={handleKycSubmit} className="space-y-3 rounded-2xl bg-zinc-900/60 border border-zinc-800 p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        {isAr ? 'الاسم القانوني الكامل (كما في الهوية)' : 'Full Legal Name'}
                      </label>
                      <input
                        value={fullLegalName}
                        onChange={(e) => setFullLegalName(e.target.value)}
                        placeholder={isAr ? 'مثال: محمد إسماعيل ...' : 'e.g. John Doe'}
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">{isAr ? 'الدولة' : 'Country'}</label>
                      <input
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">{isAr ? 'نوع الوثيقة' : 'Document Type'}</label>
                      <DomTakSelect
                        dir={isAr ? 'rtl' : 'ltr'}
                        value={idDocumentType}
                        onChange={(v) => setIdDocumentType(v as any)}
                        options={[
                          { value: 'national_id', label: isAr ? 'بطاقة هوية وطنية' : 'National ID' },
                          { value: 'passport', label: isAr ? 'جواز سفر' : 'Passport' },
                          { value: 'drivers_license', label: isAr ? 'رخصة قيادة' : "Driver's License" }
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">{isAr ? 'آخر 4 أرقام من الوثيقة' : 'Last 4 Digits of ID'}</label>
                      <input
                        value={idLast4}
                        onChange={(e) => setIdLast4(e.target.value.slice(0, 4))}
                        placeholder="1234"
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950 p-3 flex items-center gap-2 cursor-pointer hover:border-violet-500 text-xs text-zinc-300">
                      <Upload className="w-4 h-4 text-violet-400 shrink-0" />
                      <span className="truncate">{idFrontFile ? idFrontFile.name : isAr ? 'رفع صورة الهوية (الأمام)' : 'Upload ID Front'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => setIdFrontFile(e.target.files?.[0] || null)} />
                    </label>
                    <label className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950 p-3 flex items-center gap-2 cursor-pointer hover:border-emerald-500 text-xs text-zinc-300">
                      <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{selfieFile ? selfieFile.name : isAr ? 'رفع صورة سيلفي للمطابقة' : 'Upload Live Selfie'}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => setSelfieFile(e.target.files?.[0] || null)} />
                    </label>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={voiceConsent}
                      onChange={(e) => setVoiceConsent(e.target.checked)}
                      className="mt-0.5 accent-emerald-500"
                      required
                    />
                    <span>
                      {isAr
                        ? 'أقرّ بأنني أملك الحقوق القانونية الكاملة لصوتي وصورتي، وأفوّض DomTak.ai بحماية هويتي ومنع أي استنساخ غير مصرح به.'
                        : 'I confirm I hold full legal rights to my voice/likeness and authorize DomTak.ai to verify my identity and prevent unauthorized cloning.'}
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submittingKyc}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {submittingKyc ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                    {isAr ? 'إرسال طلب التوثيق (KYC)' : 'Submit KYC Verification'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {checkoutPack && (
        <StripePaymentModal
          lang={lang}
          authToken={authToken}
          pack={checkoutPack}
          promoCode={promoInfo?.code || ''}
          onClose={() => setCheckoutPack(null)}
          onSuccess={async ({ totalCreditsAdded }) => {
            setMsg(
              isAr
                ? `تم الدفع عبر Stripe وشحن +${totalCreditsAdded.toLocaleString()} كريديت بنجاح!`
                : `Stripe payment confirmed! Added +${totalCreditsAdded.toLocaleString()} credits.`
            );
            await fetchWallet();
          }}
        />
      )}
    </div>
  );
};
