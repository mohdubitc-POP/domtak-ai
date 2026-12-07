import React, { useEffect, useState } from 'react';
import {
  DollarSign,
  Globe,
  Landmark,
  FileCheck2,
  Lock,
  Smartphone,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck
} from 'lucide-react';
import { DomTakSelect } from './DomTakSelect';

interface PayoutSummary {
  kycStatus: string;
  kycLegalName: string;
  twofaEnabled: boolean;
  twofaMethod: string;
  payoutProfile: any;
  revenueSources: {
    audioStreams: { count: number; revenueUsd: number };
    videoViews: { count: number; revenueUsd: number };
    adRevenueShareUsd: number;
    tipsAndLicensesUsd: number;
  };
  topCountries: Array<{ country: string; views: number; revenue_usd: number }>;
  statement: {
    grossEarningsUsd: number;
    platformFeePercent: number;
    platformFeeUsd: number;
    taxResidency: string;
    taxFormType: string;
    taxFormSigned: boolean;
    taxRatePercent: number;
    taxWithheldUsd: number;
    taxExplanationEn: string;
    taxExplanationAr: string;
    payoutRail: string;
    transferFeeUsd: number;
    netPayoutUsd: number;
    minPayoutUsd: number;
    kycTriggerUsd: number;
    payoutHoldDays: number;
    eligibleForWithdrawal: boolean;
  };
}

export const CreatorFinanceSecurityHub: React.FC<{ lang: 'ar' | 'en' }> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<'statement' | 'bank_tax' | 'security'>('statement');
  const [data, setData] = useState<PayoutSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Tax form state
  const [taxResidency, setTaxResidency] = useState<'non_us' | 'us'>('non_us');
  const [taxFormType, setTaxFormType] = useState('W-8BEN');
  const [taxIdLast4, setTaxIdLast4] = useState('');
  const [taxSignedName, setTaxSignedName] = useState('');

  // Bank form state
  const [payoutRail, setPayoutRail] = useState<'swift_iban' | 'wise_local'>('swift_iban');
  const [bankName, setBankName] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [ibanOrAccount, setIbanOrAccount] = useState('');
  const [swiftBic, setSwiftBic] = useState('');
  const [bankCountry, setBankCountry] = useState('Jordan');
  const [ibanCertFile, setIbanCertFile] = useState<File | null>(null);
  const [savingBank, setSavingBank] = useState(false);

  // Security: Change Password + 2FA WhatsApp/Email OTP
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [twofaMethod, setTwofaMethod] = useState<'whatsapp' | 'email'>('whatsapp');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [demoOtp, setDemoOtp] = useState<string | null>(null);

  const authHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('domtak_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/creator/payout-summary', { headers: authHeaders() });
      const json = await res.json();
      if (res.ok) {
        setData(json);
        if (json.payoutProfile) {
          const p = json.payoutProfile;
          if (p.tax_residency) setTaxResidency(p.tax_residency);
          if (p.tax_form_type) setTaxFormType(p.tax_form_type);
          if (p.tax_signed_name) setTaxSignedName(p.tax_signed_name);
          if (p.payout_rail) setPayoutRail(p.payout_rail);
          if (p.bank_name) setBankName(p.bank_name);
          if (p.account_holder_name) setAccountHolderName(p.account_holder_name);
          if (p.iban_or_account) setIbanOrAccount(p.iban_or_account);
          if (p.swift_bic) setSwiftBic(p.swift_bic);
          if (p.bank_country) setBankCountry(p.bank_country);
        } else if (json.kycLegalName) {
          setAccountHolderName(json.kycLegalName);
          setTaxSignedName(json.kycLegalName);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const flash = (m: string, isError = false) => {
    if (isError) {
      setErr(m);
      setMsg(null);
    } else {
      setMsg(m);
      setErr(null);
    }
  };

  const handleSignTax = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/creator/tax-form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ taxResidency, taxFormType, taxIdLast4, signedName: taxSignedName })
    });
    const json = await res.json();
    if (!res.ok) return flash(json.error || 'Failed to sign tax form', true);
    flash(isAr ? `تم توقيع نموذج ${taxFormType} بنجاح — ضريبة أمريكا الآن 0% ✅` : `${taxFormType} signed successfully ✅`);
    loadSummary();
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      const fd = new FormData();
      fd.append('payoutRail', payoutRail);
      fd.append('bankName', bankName);
      fd.append('accountHolderName', accountHolderName);
      fd.append('ibanOrAccount', ibanOrAccount);
      fd.append('swiftBic', swiftBic);
      fd.append('bankCountry', bankCountry);
      if (ibanCertFile) fd.append('ibanCert', ibanCertFile);

      const res = await fetch('/api/creator/bank-account', {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const json = await res.json();
      if (!res.ok) return flash(json.error || 'Failed to save bank account', true);
      flash(
        isAr
          ? 'تم حفظ الحساب البنكي وفحص شهادة الـ IBAN — بانتظار اعتماد الأدمن ✅'
          : 'Bank account & IBAN certificate submitted for verification ✅'
      );
      loadSummary();
    } finally {
      setSavingBank(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmNewPassword) {
      return flash(isAr ? 'كلمتا المرور الجديدتان غير متطابقتين!' : 'New passwords do not match!', true);
    }
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword })
    });
    const json = await res.json();
    if (!res.ok) return flash(json.error || 'Password change failed', true);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    flash(isAr ? 'تم تغيير كلمة المرور بنجاح 🔒' : 'Password updated successfully 🔒');
  };

  const handleSend2fa = async () => {
    const res = await fetch('/api/auth/2fa/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ method: twofaMethod, phoneNumber, lang })
    });
    const json = await res.json();
    if (!res.ok) return flash(json.error || 'Could not send 2FA code', true);
    setOtpSent(true);
    setDemoOtp(json.demoCode || null);
    flash(
      twofaMethod === 'whatsapp'
        ? isAr
          ? `تم إرسال كود الـ 2FA على الواتساب إلى ${phoneNumber}`
          : `WhatsApp 2FA code sent to ${phoneNumber}`
        : isAr
        ? 'تم إرسال كود الـ 2FA إلى بريدك الإلكتروني'
        : 'Email 2FA code sent'
    );
  };

  const handleVerify2fa = async () => {
    const res = await fetch('/api/auth/2fa/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ code: otpCode, enable: true })
    });
    const json = await res.json();
    if (!res.ok) return flash(json.error || 'Invalid 2FA code', true);
    setOtpSent(false);
    setOtpCode('');
    flash(isAr ? 'تم تفعيل التحقق بخطوتين (2FA) لحماية أرباحك وحسابك ✅' : 'Two-Step Verification (2FA) enabled ✅');
    loadSummary();
  };

  if (loading || !data) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-zinc-400 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" />
        {isAr ? 'جاري تحميل كشف الأرباح والضرائب...' : 'Loading Earnings, Tax & Security...'}
      </div>
    );
  }

  const st = data.statement;

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-5">
      {/* Sub-Tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setSubTab('statement')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer ${
            subTab === 'statement' ? 'bg-emerald-500 text-black' : 'bg-zinc-900 border border-zinc-800 text-zinc-300'
          }`}
        >
          <DollarSign className="w-4 h-4" />
          {isAr ? 'الأرباح الشهرية والدول والضرائب' : 'Monthly Earnings, Countries & Tax'}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('bank_tax')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer ${
            subTab === 'bank_tax' ? 'bg-cyan-500 text-black' : 'bg-zinc-900 border border-zinc-800 text-zinc-300'
          }`}
        >
          <Landmark className="w-4 h-4" />
          {isAr ? 'الحساب البنكي (IBAN) ونموذج W-8BEN' : 'Bank (IBAN) & W-8BEN / W-9 Tax'}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('security')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer ${
            subTab === 'security' ? 'bg-violet-500 text-white' : 'bg-zinc-900 border border-zinc-800 text-zinc-300'
          }`}
        >
          <Lock className="w-4 h-4" />
          {isAr ? 'كلمة المرور والتحقق بخطوتين (WhatsApp 2FA)' : 'Password & WhatsApp 2FA'}
        </button>
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {err}
        </div>
      )}

      {/* TAB 1: MONTHLY STATEMENT + REVENUE SOURCES + TOP COUNTRIES */}
      {subTab === 'statement' && (
        <div className="space-y-5">
          {/* Revenue Sources */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
              <div className="text-[11px] text-zinc-400">{isAr ? 'استماعات الصوت' : 'Audio Streams'}</div>
              <div className="text-xl font-black text-white mt-1">${data.revenueSources.audioStreams.revenueUsd.toFixed(2)}</div>
              <div className="text-[10px] text-zinc-500">{data.revenueSources.audioStreams.count.toLocaleString()} {isAr ? 'استماع' : 'plays'}</div>
            </div>
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
              <div className="text-[11px] text-zinc-400">{isAr ? 'مشاهدات الفيديو والمسلسلات' : 'Video & Series Views'}</div>
              <div className="text-xl font-black text-cyan-300 mt-1">${data.revenueSources.videoViews.revenueUsd.toFixed(2)}</div>
              <div className="text-[10px] text-zinc-500">{data.revenueSources.videoViews.count.toLocaleString()} {isAr ? 'مشاهدة' : 'views'}</div>
            </div>
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
              <div className="text-[11px] text-zinc-400">{isAr ? 'حصة عوائد الإعلانات' : 'Ad Revenue Share'}</div>
              <div className="text-xl font-black text-fuchsia-300 mt-1">${data.revenueSources.adRevenueShareUsd.toFixed(2)}</div>
              <div className="text-[10px] text-zinc-500">{isAr ? 'من المعلنين (/ads)' : 'From /ads'}</div>
            </div>
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
              <div className="text-[11px] text-zinc-400">{isAr ? 'الدعم والتراخيص (Tips)' : 'Tips & Licensing'}</div>
              <div className="text-xl font-black text-amber-300 mt-1">${data.revenueSources.tipsAndLicensesUsd.toFixed(2)}</div>
              <div className="text-[10px] text-zinc-500">{isAr ? 'دعم مباشر' : 'Direct fan support'}</div>
            </div>
          </div>

          {/* Monthly Net Payout & Tax Deduction Breakdown */}
          <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-extrabold text-white">
                {isAr ? '📊 كشف الحساب الشهري (الضرائب الأمريكية + رسوم التحويل)' : '📊 Monthly Payout Statement (US Tax & Transfer Fees)'}
              </h3>
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-300 font-semibold">
                {isAr ? `الحد الأدنى للسحب: $${st.minPayoutUsd} • فترة الأمان: ${st.payoutHoldDays} يوم` : `Min Payout: $${st.minPayoutUsd} • Hold: ${st.payoutHoldDays}d`}
              </span>
            </div>

            <div className="divide-y divide-zinc-800 text-xs">
              <div className="py-2.5 flex justify-between">
                <span className="text-zinc-300">{isAr ? 'إجمالي الأرباح قبل الخصم' : 'Gross Monthly Earnings'}</span>
                <span className="font-extrabold text-white">${st.grossEarningsUsd.toFixed(2)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-zinc-400">{isAr ? `عمولة المنصة (${st.platformFeePercent}%)` : `Platform Fee (${st.platformFeePercent}%)`}</span>
                <span className="text-rose-400 font-bold">-${st.platformFeeUsd.toFixed(2)}</span>
              </div>
              <div className="py-2.5 flex justify-between items-center gap-2">
                <div>
                  <div className="text-zinc-300 font-semibold">
                    {isAr ? `الضريبة الأمريكية IRS (${st.taxRatePercent}%)` : `US IRS Tax Withholding (${st.taxRatePercent}%)`}
                  </div>
                  <div className="text-[11px] text-amber-300">{isAr ? st.taxExplanationAr : st.taxExplanationEn}</div>
                </div>
                <span className={`font-bold ${st.taxWithheldUsd === 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  -${st.taxWithheldUsd.toFixed(2)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-zinc-400">
                  {st.payoutRail === 'wise_local'
                    ? isAr
                      ? 'رسوم التحويل (Wise محلي / ACH)'
                      : 'Transfer Fee (Wise Local / ACH)'
                    : isAr
                    ? 'رسوم حوالة دولية (SWIFT / IBAN)'
                    : 'Transfer Fee (International SWIFT / IBAN)'}
                </span>
                <span className="text-rose-400 font-bold">-${st.transferFeeUsd.toFixed(2)}</span>
              </div>
              <div className="py-3 flex justify-between text-base">
                <span className="font-extrabold text-emerald-300">{isAr ? 'صافي المبلغ المحوّل لحسابك البنكي' : 'Net Payout to Your Bank'}</span>
                <span className="font-black text-emerald-400">${st.netPayoutUsd.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Top Countries Table */}
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-x-auto">
            <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-950 text-xs font-extrabold text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-cyan-400" />
              {isAr ? 'أكثر الدول مشاهدةً واستماعاً لأعمالك' : 'Top Countries by Views & Earnings'}
            </div>
            <table className="w-full text-xs text-start">
              <thead className="bg-zinc-950/60 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="p-3">{isAr ? 'الدولة' : 'Country'}</th>
                  <th className="p-3">{isAr ? 'المشاهدات / الاستماعات' : 'Views & Streams'}</th>
                  <th className="p-3">{isAr ? 'العائد ($)' : 'Revenue ($)'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {data.topCountries.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="p-6 text-center text-zinc-500">
                      {isAr ? 'لا توجد مشاهدات مسجّلة بعد.' : 'No country stats yet.'}
                    </td>
                  </tr>
                ) : (
                  data.topCountries.map((c) => (
                    <tr key={c.country}>
                      <td className="p-3 font-bold text-white">{c.country}</td>
                      <td className="p-3 text-cyan-300 font-bold">{Number(c.views).toLocaleString()}</td>
                      <td className="p-3 text-emerald-400 font-bold">${Number(c.revenue_usd || 0).toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: TAX FORM (W-8BEN / W-9) + BANK IBAN CERTIFICATE */}
      {subTab === 'bank_tax' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* W-8BEN / W-9 Electronic Signature */}
          <form onSubmit={handleSignTax} className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-amber-400" />
                {isAr ? 'النموذج الضريبي الأمريكي (W-8BEN / W-9)' : 'US Tax Form (W-8BEN / W-9)'}
              </h3>
              {st.taxFormSigned && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                  ✓ {st.taxFormType} Signed
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              {isAr
                ? 'إذا كنت مبدعاً أو استوديو خارج أمريكا، وقّع نموذج W-8BEN لتصبح الضريبة الأمريكية 0% بدل 30%.'
                : 'Non-US creators/studios sign W-8BEN / W-8BEN-E to pay 0% US withholding tax instead of 30%.'}
            </p>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1">{isAr ? 'الإقامة الضريبية' : 'Tax Residency'}</label>
                <DomTakSelect
                  dir={isAr ? 'rtl' : 'ltr'}
                  value={taxResidency}
                  onChange={(v) => {
                    const r = v as 'non_us' | 'us';
                    setTaxResidency(r);
                    setTaxFormType(r === 'us' ? 'W-9' : 'W-8BEN');
                  }}
                  options={[
                    { value: 'non_us', label: isAr ? 'خارج أمريكا (ضريبة أمريكا 0% مع W-8BEN)' : 'Non-US Person / Entity (0% w/ W-8BEN)' },
                    { value: 'us', label: isAr ? 'داخل أمريكا (نموذج W-9 / 1099-NEC)' : 'US Person / LLC (W-9 / 1099-NEC)' }
                  ]}
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">{isAr ? 'نوع النموذج' : 'Form Type'}</label>
                <DomTakSelect
                  dir={isAr ? 'rtl' : 'ltr'}
                  value={taxFormType}
                  onChange={setTaxFormType}
                  options={
                    taxResidency === 'us'
                      ? [{ value: 'W-9', label: 'Form W-9 (US Taxpayer)' }]
                      : [
                          { value: 'W-8BEN', label: isAr ? 'W-8BEN (فنان / فرد خارج أمريكا)' : 'W-8BEN (Individual)' },
                          { value: 'W-8BEN-E', label: isAr ? 'W-8BEN-E (شركة / استوديو خارج أمريكا)' : 'W-8BEN-E (Company/Studio)' }
                        ]
                  }
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">{isAr ? 'التوقيع الإلكتروني (الاسم القانوني الكامل)' : 'Electronic Signature (Full Legal Name)'}</label>
                <input
                  required
                  value={taxSignedName}
                  onChange={(e) => setTaxSignedName(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">{isAr ? 'آخر 4 أرقام من الرقم الوطني / الضريبي' : 'Last 4 digits of National ID / TIN'}</label>
                <input
                  value={taxIdLast4}
                  onChange={(e) => setTaxIdLast4(e.target.value.slice(0, 4))}
                  placeholder="1234"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold cursor-pointer"
            >
              {isAr ? `توقيع نموذج ${taxFormType} إلكترونياً` : `Sign ${taxFormType} Electronically`}
            </button>
          </form>

          {/* Bank Account & IBAN Certificate */}
          <form onSubmit={handleSaveBank} className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Landmark className="w-4 h-4 text-cyan-400" />
                {isAr ? 'ربط الحساب البنكي (IBAN / Wise)' : 'Bank Account & IBAN Verification'}
              </h3>
              {data.payoutProfile?.bank_status && (
                <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">
                  {data.payoutProfile.bank_status}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-zinc-400 mb-1">{isAr ? 'طريقة التحويل' : 'Payout Rail'}</label>
                <DomTakSelect
                  dir={isAr ? 'rtl' : 'ltr'}
                  value={payoutRail}
                  onChange={(v) => setPayoutRail(v as any)}
                  options={[
                    { value: 'swift_iban', label: isAr ? 'حوالة دولية SWIFT / IBAN (الشرق الأوسط والعالم)' : 'International SWIFT / IBAN (MENA & Global)' },
                    { value: 'wise_local', label: isAr ? 'Wise محلي / أمريكا ACH / أوروبا SEPA' : 'Wise Local / US ACH / EU SEPA' }
                  ]}
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">{isAr ? 'اسم صاحب الحساب (يطابق الـ KYC)' : 'Account Holder (Must Match KYC)'}</label>
                <input required value={accountHolderName} onChange={(e) => setAccountHolderName(e.target.value)} className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">{isAr ? 'اسم البنك' : 'Bank Name'}</label>
                <input required value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Arab Bank / Al Rajhi..." className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-zinc-400 mb-1">IBAN / Account Number</label>
                <input required value={ibanOrAccount} onChange={(e) => setIbanOrAccount(e.target.value)} placeholder="JO94CBJO..." className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white font-mono" />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">SWIFT / BIC</label>
                <input value={swiftBic} onChange={(e) => setSwiftBic(e.target.value)} placeholder="ARABJOAX" className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white font-mono" />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">{isAr ? 'دولة البنك' : 'Bank Country'}</label>
                <input value={bankCountry} onChange={(e) => setBankCountry(e.target.value)} className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white" />
              </div>
              <div className="sm:col-span-2">
                <label className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950 p-3 flex items-center gap-2 cursor-pointer hover:border-cyan-500 text-xs text-zinc-300">
                  <Upload className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span className="truncate">
                    {ibanCertFile ? ibanCertFile.name : isAr ? 'رفع شهادة IBAN من تطبيق البنك (تُفحص تلقائياً بالـ AI)' : 'Upload Official Bank IBAN Certificate (AI-Verified)'}
                  </span>
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => setIbanCertFile(e.target.files?.[0] || null)} />
                </label>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingBank}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {savingBank ? '...' : isAr ? 'حفظ وتوثيق الحساب البنكي' : 'Save & Verify Bank Account'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: CHANGE PASSWORD + WHATSAPP / EMAIL 2FA */}
      {subTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Change Password */}
          <form onSubmit={handleChangePassword} className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-violet-400" />
              {isAr ? 'تغيير كلمة المرور بأي وقت' : 'Change Password Anytime'}
            </h3>
            <input
              type="password"
              required
              placeholder={isAr ? 'كلمة المرور الحالية' : 'Current Password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2.5 text-white"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder={isAr ? 'كلمة المرور الجديدة' : 'New Password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2.5 text-white"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder={isAr ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2.5 text-white"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold cursor-pointer"
            >
              {isAr ? 'تحديث كلمة المرور' : 'Update Password'}
            </button>
          </form>

          {/* Two-Step Verification (WhatsApp OTP / Email OTP — ZERO Google Authenticator!) */}
          <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                {isAr ? 'التحقق بخطوتين (WhatsApp OTP / Email)' : 'Two-Step Verification (WhatsApp / Email OTP)'}
              </h3>
              {data.twofaEnabled && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> {isAr ? 'مفعّل' : 'Active'}
                </span>
              )}
            </div>
            <p className="text-zinc-400">
              {isAr
                ? 'حماية إجبارية لحسابات المبدعين والاستوديوهات قبل سحب الأرباح أو تعديل الـ IBAN — بدون تطبيقات خارجية.'
                : 'Required for Creators & Studios before payouts or bank edits — sent directly via WhatsApp or Email.'}
            </p>
            <DomTakSelect
              dir={isAr ? 'rtl' : 'ltr'}
              value={twofaMethod}
              onChange={(v) => setTwofaMethod(v as any)}
              options={[
                { value: 'whatsapp', label: isAr ? 'واتساب الشركة (WhatsApp OTP — الأسرع)' : 'Company WhatsApp OTP (Fastest)' },
                { value: 'email', label: isAr ? 'البريد الإلكتروني (Email OTP)' : 'Email OTP' }
              ]}
            />
            {twofaMethod === 'whatsapp' && (
              <input
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+96279xxxxxxx"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2.5 text-white font-mono"
              />
            )}
            <button
              type="button"
              onClick={handleSend2fa}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold cursor-pointer"
            >
              {isAr ? 'إرسال كود التحقق (6 أرقام)' : 'Send 6-Digit Verification Code'}
            </button>

            {otpSent && (
              <div className="space-y-2 pt-2 border-t border-zinc-800">
                {demoOtp && (
                  <div className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-3 py-2 text-amber-300 flex justify-between">
                    <span>{isAr ? 'كود Sandbox:' : 'Sandbox Code:'}</span>
                    <button type="button" onClick={() => setOtpCode(demoOtp)} className="font-mono font-black underline cursor-pointer">
                      {demoOtp}
                    </button>
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="flex-1 rounded-xl bg-zinc-950 border border-emerald-500/50 px-3 py-2 text-center font-mono font-bold text-white tracking-widest"
                  />
                  <button
                    type="button"
                    onClick={handleVerify2fa}
                    className="px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black font-extrabold cursor-pointer"
                  >
                    {isAr ? 'تفعيل ✓' : 'Enable ✓'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
