import React, { useState } from 'react';
import { Building2, ExternalLink, Fingerprint, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { Artist } from '../types';
import type { Lang } from '../i18n';

interface IdentayVerificationBadgeProps {
  lang: Lang;
  artist: Artist;
  parentStudio?: Artist | null;
  mode?: 'pill' | 'card';
  onOpenStudio?: (studioId: string) => void;
}

/**
 * Custom Signature Vector Crest (DomTak × IDENTAY.com Digital Identity Seal)
 * Distinct from legacy blue checkmarks: combines geometric crest + biometric arc + soundwave.
 */
const IdentayCrestSvg: React.FC<{ size?: number; verified?: boolean }> = ({ size = 44, verified = true }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
    <defs>
      <linearGradient id="idtyShieldGrad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor={verified ? '#10b981' : '#f59e0b'} />
        <stop offset="50%" stopColor="#06b6d4" />
        <stop offset="100%" stopColor="#8b5cf6" />
      </linearGradient>
      <linearGradient id="idtyInnerGrad" x1="14" y1="12" x2="50" y2="52" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#18181f" />
        <stop offset="100%" stopColor="#09090b" />
      </linearGradient>
    </defs>
    {/* Outer Geometric Octa-Shield */}
    <path
      d="M32 4L54 13.5V31.5C54 45.2 44.5 55.6 32 60C19.5 55.6 10 45.2 10 31.5V13.5L32 4Z"
      fill="url(#idtyInnerGrad)"
      stroke="url(#idtyShieldGrad)"
      strokeWidth="2.8"
    />
    {/* Biometric Identity Rings */}
    <path d="M22 30C22 24.477 26.477 20 32 20C37.523 20 42 24.477 42 30" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
    <path d="M25.5 31C25.5 27.41 28.41 24.5 32 24.5C35.59 24.5 38.5 27.41 38.5 31" stroke="#a78bfa" strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
    {/* Soundwave DNA Bars */}
    <rect x="24" y="34" width="2.8" height="7" rx="1.4" fill="#34d399" />
    <rect x="28.5" y="30" width="2.8" height="14" rx="1.4" fill="#38bdf8" />
    <rect x="33" y="32" width="2.8" height="10" rx="1.4" fill="#a78bfa" />
    <rect x="37.5" y="35" width="2.8" height="6" rx="1.4" fill="#34d399" />
    {/* Top Crown Dot */}
    <circle cx="32" cy="13.5" r="2.2" fill="#34d399" />
  </svg>
);

export const IdentayVerificationBadge: React.FC<IdentayVerificationBadgeProps> = ({
  lang,
  artist,
  parentStudio,
  mode = 'pill',
  onOpenStudio
}) => {
  const ar = lang === 'ar';
  const [openModal, setOpenModal] = useState(false);

  const isStudio = artist.accountType === 'ai_label';
  const isVerified =
    artist.verificationStatus === 'verified_original_ai' ||
    artist.verificationStatus === 'verified_digital_twin' ||
    artist.verificationStatus === 'verified_human';
  const hasLora = Boolean(artist.loraPath);

  const PassportCardBody = (
    <div className="space-y-5">
      {/* Top Signature Crest + Identity Summary */}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-950/50 via-zinc-900 to-violet-950/60 border border-emerald-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <IdentayCrestSvg size={58} verified={isVerified} />
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-300 uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              {ar ? 'توثيق الهوية الرقمية — IDENTAY.com' : 'Verified Digital Identity — IDENTAY.com'}
            </div>
            <h3 className="text-lg font-extrabold text-white">
              {artist.name}{' '}
              <span className="text-xs font-normal text-zinc-400">({artist.handle})</span>
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-500/35 text-violet-200 font-bold">
                {isStudio
                  ? ar ? 'استوديو إنتاج (يدير مجموعة فنانين)' : 'Production Studio (Multi-Artist Roster)'
                  : ar ? 'فنان مستقل موثّق' : 'Standalone Verified Artist'}
              </span>
              {hasLora && (
                <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/35 text-cyan-200 font-bold inline-flex items-center gap-1">
                  <Fingerprint className="w-3 h-3" /> {ar ? 'شخصية مثبّتة على سينا ستوديو' : 'CINA Studio Character Locked'}
                </span>
              )}
              {parentStudio && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenModal(false);
                    onOpenStudio?.(parentStudio.id);
                  }}
                  className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 font-bold inline-flex items-center gap-1 hover:bg-amber-500/25 cursor-pointer"
                >
                  <Building2 className="w-3 h-3" />
                  {ar ? `تابع لاستوديو: ${parentStudio.name}` : `Studio: ${parentStudio.name}`}
                </button>
              )}
            </div>
          </div>
        </div>

        <a
          href="https://identay.com"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold shrink-0 transition"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          {ar ? 'التحقق عبر IDENTAY.com' : 'Verify on IDENTAY.com'}
        </a>
      </div>

      {/* Unique Visual 3-Pillar Verification Architecture Diagram (Different from every other platform!) */}
      <div className="space-y-2.5">
        <div className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-cyan-400" />
          {ar
            ? 'كيف يختلف توثيق دُم تَك × IDENTAY.com عن العلامة الزرقاء التقليدية؟'
            : 'How DomTak × IDENTAY.com Verification Goes Far Beyond a Simple Checkmark'}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Pillar 1 */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-2.5">
            <svg width="42" height="42" viewBox="0 0 42 42" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="42" height="42" rx="12" fill="#2e1065" />
              <circle cx="21" cy="16" r="5" stroke="#c4b5fd" strokeWidth="2" />
              <path d="M12 30C12 25.58 16.03 22 21 22C25.97 22 30 25.58 30 30" stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" />
              <circle cx="31" cy="12" r="3" fill="#34d399" />
            </svg>
            <div className="text-xs font-extrabold text-white">
              {ar ? '1. توثيق الهوية والأهلية' : '1. Verified Creator / Studio Identity'}
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {ar
                ? 'تم توثيق المبدع الفردي (أو السجل التجاري للاستوديو) على IDENTAY.com لضمان أن الحساب حقيقي ومملوك قانونياً.'
                : 'Individual Creator KYC or Commercial Studio verification on IDENTAY.com confirms real legal ownership.'}
            </p>
          </div>

          {/* Pillar 2 */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-2.5">
            <svg width="42" height="42" viewBox="0 0 42 42" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="42" height="42" rx="12" fill="#083344" />
              <path d="M13 21C13 16.58 16.58 13 21 13C25.42 13 29 16.58 29 21" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
              <path d="M16.5 22C16.5 19.51 18.51 17.5 21 17.5C23.49 17.5 25.5 19.51 25.5 22" stroke="#22d3ee" strokeWidth="2" strokeLinecap="round" />
              <rect x="19.5" y="22" width="3" height="8" rx="1.5" fill="#34d399" />
            </svg>
            <div className="text-xs font-extrabold text-white">
              {ar ? '2. بصمة الشخصية والصوت (سينا ستوديو)' : '2. Character & Voice Identity Lock'}
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {ar
                ? 'ملامح الشخصية وصوتها مسجّلة ببصمة رقمية تمنع أي شخص آخر من تقليدها أو استنساخها أو استخدامها دون ترخيص.'
                : 'Facial likeness and vocal DNA are cryptographically registered, preventing unauthorized cloning or impersonation.'}
            </p>
          </div>

          {/* Pillar 3 */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-2.5">
            <svg width="42" height="42" viewBox="0 0 42 42" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="42" height="42" rx="12" fill="#064e3b" />
              <path d="M12 24V18M16.5 28V14M21 30V12M25.5 26V16M30 23V19" stroke="#34d399" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            <div className="text-xs font-extrabold text-white">
              {ar ? '3. شهادة ملكية لكل أغنية وفيديو' : '3. Pre-Upload IP Seal Per Release'}
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {ar
                ? 'كل لحن وكلمة وفيديو على هذه الصفحة مفحوص قبل الرفع ومعتمد للترخيص التجاري الآمن للبراندات والمعلنين.'
                : 'Every melody, lyric, and video is fingerprinted pre-upload and cleared for instant commercial brand licensing.'}
            </p>
          </div>
        </div>
      </div>

      {/* Passport Metadata Footer */}
      <div className="rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span>
          {ar ? 'رقم التوثيق:' : 'Verification ID:'}{' '}
          <strong className="font-mono text-zinc-200">{artist.externalIdentityId || `IDTY-${artist.id.toUpperCase()}`}</strong>
        </span>
        <span>
          {ar ? 'حالة التوثيق:' : 'Status:'}{' '}
          <strong className={isVerified ? 'text-emerald-300' : 'text-amber-300'}>
            {isVerified
              ? ar ? 'معتمد من IDENTAY.com' : 'Certified by IDENTAY.com'
              : ar ? 'جاهز للربط مع IDENTAY.com' : 'Ready for IDENTAY.com Link'}
          </strong>
        </span>
      </div>
    </div>
  );

  if (mode === 'card') {
    return PassportCardBody;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenModal(true)}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-r from-emerald-500/15 via-cyan-500/15 to-violet-500/15 hover:from-emerald-500/25 hover:to-violet-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 transition cursor-pointer"
        title={ar ? 'اضغط لعرض توثيق الهوية الرقمية IDENTAY.com' : 'Click to inspect IDENTAY.com Verification'}
      >
        <IdentayCrestSvg size={22} verified={isVerified} />
        <span>{ar ? 'موثّق عبر IDENTAY' : 'Verified by IDENTAY'}</span>
      </button>

      {openModal && (
        <div
          dir={ar ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-zinc-900 border border-zinc-700 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                DomTak.ai × IDENTAY.com
              </span>
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                className="p-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {PassportCardBody}
          </div>
        </div>
      )}
    </>
  );
};
