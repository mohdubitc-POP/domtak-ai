import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  Coins,
  Globe,
  RefreshCw,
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
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import { DomTakSelect } from './DomTakSelect';
import { getCountryOptions } from '../countries';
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
  mode?: 'credits_only' | 'kyc_only';
  entityType?: 'creator' | 'studio';
  accountLabelAr?: string;
  accountLabelEn?: string;
  onClose: () => void;
  onWalletUpdated?: (wallet: WalletSummary) => void;
}

export const CreditsKycPanel: React.FC<CreditsKycPanelProps> = ({
  lang,
  authToken,
  initialTab = 'credits',
  mode = 'credits_only',
  entityType = 'creator',
  accountLabelAr,
  accountLabelEn,
  onClose,
  onWalletUpdated
}) => {
  const isAr = lang === 'ar';
  const isStudioKyb = entityType === 'studio';
  const [tab] = useState<'credits' | 'kyc'>(mode === 'kyc_only' ? 'kyc' : mode === 'credits_only' ? 'credits' : initialTab);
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

  // Creator Verification + 2FA fields (NO ID upload for Creator — Bank/Payouts handled separately!)
  const [fullLegalName, setFullLegalName] = useState('');
  const [country, setCountry] = useState('Jordan');
  const [creatorEmail, setCreatorEmail] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailOtpDevHint, setEmailOtpDevHint] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);

  // 2FA Security (User chooses: Authenticator App TOTP OR WhatsApp OTP — NO SMS)
  const [twoFaMethod, setTwoFaMethod] = useState<'authenticator' | 'whatsapp'>('whatsapp');
  const [twoFaPhone, setTwoFaPhone] = useState('');
  const [twoFaSecret, setTwoFaSecret] = useState('');
  const [twoFaOtpAuthUrl, setTwoFaOtpAuthUrl] = useState('');
  const [twoFaDevHint, setTwoFaDevHint] = useState<string | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaReady, setTwoFaReady] = useState(false);
  const [twoFaVerified, setTwoFaVerified] = useState(false);
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  const [idFrontFile, setIdFrontFile] = useState<File | null>(null);

  // Studio / Record Label KYB fields
  const [companyLegalName, setCompanyLegalName] = useState('');
  const [companyDomain, setCompanyDomain] = useState('');
  const [corporateEmail, setCorporateEmail] = useState('');
  const [commercialRegNumber, setCommercialRegNumber] = useState('');
  const [taxId, setTaxId] = useState('');
  const [isrcPrefix, setIsrcPrefix] = useState('');
  const [representativeRole, setRepresentativeRole] = useState('Owner / Managing Director');

  // Live Camera Selfie Capture with REAL Google MediaPipe ML FaceDetector (ZERO fake heuristics!)
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraErr, setCameraErr] = useState<string | null>(null);
  const [faceDetectedOk, setFaceDetectedOk] = useState(false);
  const [faceHint, setFaceHint] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectTimerRef = useRef<number | null>(null);
  const detectorRef = useRef<FaceDetector | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const [voiceConsent, setVoiceConsent] = useState(true);

  const stopCamera = () => {
    if (detectTimerRef.current !== null) {
      window.clearInterval(detectTimerRef.current);
      detectTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setFaceDetectedOk(false);
    setFaceHint('');
    setCameraOpen(false);
  };

  const ensureFaceDetector = async (): Promise<FaceDetector> => {
    if (detectorRef.current) return detectorRef.current;
    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
    const detector = await FaceDetector.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: '/models/blaze_face_short_range.tflite'
      },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.72
    });
    detectorRef.current = detector;
    return detector;
  };

  const runLiveFaceCheck = () => {
    const video = videoRef.current;
    const detector = detectorRef.current;
    if (!video || !detector || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    if (video.currentTime === lastVideoTimeRef.current) return;
    lastVideoTimeRef.current = video.currentTime;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    let detections: any[] = [];
    try {
      const result = detector.detectForVideo(video, performance.now());
      detections = result?.detections || [];
    } catch {
      return;
    }

    if (detections.length === 0) {
      setFaceDetectedOk(false);
      setFaceHint(isAr ? 'لم يتم رصد وجه في الإطار — وجّه وجهك مباشرة نحو الكاميرا' : 'No face detected — look directly at the camera');
      return;
    }
    if (detections.length > 1) {
      setFaceDetectedOk(false);
      setFaceHint(isAr ? 'يوجد أكثر من وجه — يرجى التصوير بمفردك فقط' : 'Multiple faces detected — only one person allowed');
      return;
    }

    const det = detections[0];
    const box = det.boundingBox;
    const score = det.categories?.[0]?.score ?? 0;
    if (!box || score < 0.72) {
      setFaceDetectedOk(false);
      setFaceHint(isAr ? 'الوجه غير واضح — حسّن الإضاءة ووجّه وجهك للأمام' : 'Face not clear — improve lighting and face forward');
      return;
    }

    // Account for object-cover crop inside our 240x288 (5:6) camera container!
    const containerAspect = 240 / 288;
    const videoAspect = vw / vh;
    let visX = 0;
    let visY = 0;
    let visW = vw;
    let visH = vh;
    if (videoAspect > containerAspect) {
      visW = vh * containerAspect;
      visX = (vw - visW) / 2;
    } else {
      visH = vw / containerAspect;
      visY = (vh - visH) / 2;
    }

    const cx = (box.originX + box.width / 2 - visX) / visW;
    const cy = (box.originY + box.height / 2 - visY) / visH;
    const widthRatio = box.width / visW;

    if (widthRatio < 0.28) {
      setFaceDetectedOk(false);
      setFaceHint(isAr ? 'قرّب وجهك أكثر ليمتلئ الإطار البيضاوي' : 'Move closer so your face fills the oval');
      return;
    }
    if (widthRatio > 0.82) {
      setFaceDetectedOk(false);
      setFaceHint(isAr ? 'ابعد قليلاً عن الكاميرا ليبقى وجهك داخل الإطار' : 'Move slightly back so your full face stays inside');
      return;
    }
    if (Math.abs(cx - 0.5) > 0.16 || Math.abs(cy - 0.48) > 0.18) {
      setFaceDetectedOk(false);
      setFaceHint(isAr ? 'حرّك وجهك ليكون في منتصف الإطار البيضاوي تماماً' : 'Center your face strictly inside the oval');
      return;
    }

    setFaceDetectedOk(true);
    setFaceHint(isAr ? '✓ تم رصد وجهك بوضوح داخل الإطار — جاهز للالتقاط' : '✓ Face verified inside oval — ready to capture');
  };

  const startLiveCamera = async () => {
    setCameraErr(null);
    setFaceDetectedOk(false);
    setFaceHint(isAr ? 'جاري تشغيل محرك رصد الوجه الذكي...' : 'Loading AI face detection engine...');
    try {
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
          audio: false
        }),
        ensureFaceDetector()
      ]);
      streamRef.current = stream;
      lastVideoTimeRef.current = -1;
      setCameraOpen(true);
      setFaceHint(isAr ? 'ضع وجهك داخل الإطار البيضاوي...' : 'Place your face inside the oval...');
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        detectTimerRef.current = window.setInterval(runLiveFaceCheck, 250);
      }, 80);
    } catch {
      setCameraErr(
        isAr
          ? 'تعذّر فتح الكاميرا أو محرك رصد الوجه — يرجى السماح بالوصول إلى الكاميرا.'
          : 'Could not start camera or face detector — please allow camera permission.'
      );
    }
  };

  const captureLiveSelfie = () => {
    if (!faceDetectedOk) return;
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 640;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const f = new File([blob], `domtak-live-selfie-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setSelfieFile(f);
        setSelfiePreviewUrl(URL.createObjectURL(blob));
        stopCamera();
      },
      'image/jpeg',
      0.9
    );
  };

  useEffect(() => {
    return () => {
      if (detectTimerRef.current !== null) window.clearInterval(detectTimerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (detectorRef.current) {
        try {
          detectorRef.current.close();
        } catch {}
        detectorRef.current = null;
      }
    };
  }, []);

  // Live Studio Domain Match Validator
  const cleanDomain = companyDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0];
  const freeDomains = new Set(['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com', 'aol.com']);
  const isFreeWebmail = Boolean(cleanDomain && freeDomains.has(cleanDomain));
  const domainMatchesEmail = Boolean(
    cleanDomain && !isFreeWebmail && corporateEmail.trim().toLowerCase().endsWith(`@${cleanDomain}`)
  );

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

  const handleSendEmailOtp = async () => {
    setErr(null);
    if (!creatorEmail.trim() || !creatorEmail.includes('@')) {
      setErr(isAr ? 'أدخل بريداً إلكترونياً صحيحاً أولاً.' : 'Enter a valid email address first.');
      return;
    }
    setTwoFaBusy(true);
    try {
      const res = await fetch('/api/verify/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ email: creatorEmail.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send code');
      setEmailOtpSent(true);
      setEmailOtpDevHint(data.devCode || null);
    } catch (e: any) {
      setErr(e?.message || 'Failed to send email code');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleConfirmEmailOtp = async () => {
    setErr(null);
    setTwoFaBusy(true);
    try {
      const res = await fetch('/api/verify/email/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ code: emailOtpCode.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid email code');
      setEmailVerified(true);
    } catch (e: any) {
      setErr(e?.message || 'Invalid email code');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleSetup2fa = async () => {
    setErr(null);
    setTwoFaBusy(true);
    try {
      const res = await fetch('/api/verify/2fa/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          method: twoFaMethod,
          email: creatorEmail.trim(),
          phone: twoFaPhone.trim(),
          lang
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '2FA setup failed');
      setTwoFaReady(true);
      setTwoFaSecret(data.secret || '');
      setTwoFaOtpAuthUrl(data.otpauthUrl || '');
      setTwoFaDevHint(data.devCode || null);
    } catch (e: any) {
      setErr(e?.message || '2FA setup failed');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleConfirm2fa = async () => {
    setErr(null);
    setTwoFaBusy(true);
    try {
      const res = await fetch('/api/verify/2fa/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ code: twoFaCode.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid 2FA code');
      setTwoFaVerified(true);
    } catch (e: any) {
      setErr(e?.message || 'Invalid 2FA code');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullLegalName.trim()) {
      setErr(
        isStudioKyb
          ? isAr
            ? 'اسم المفوّض بالتوقيع مطلوب.'
            : 'Authorized representative legal name is required.'
          : isAr
          ? 'الاسم الكامل مطلوب.'
          : 'Full name is required.'
      );
      return;
    }
    if (!isStudioKyb) {
      if (!emailVerified) {
        setErr(isAr ? 'يرجى تأكيد بريدك الإلكتروني عبر كود التحقق أولاً.' : 'Please verify your email address via OTP first.');
        return;
      }
      if (!twoFaVerified) {
        setErr(
          isAr
            ? 'يرجى تفعيل التحقق الثنائي (2FA) عبر واتساب (WhatsApp OTP) أو تطبيق Authenticator أولاً.'
            : 'Please enable 2FA via WhatsApp OTP or Authenticator App first.'
        );
        return;
      }
    }
    if (isStudioKyb) {
      if (!companyLegalName.trim() || !cleanDomain || !corporateEmail.trim() || !commercialRegNumber.trim()) {
        setErr(
          isAr
            ? 'توثيق الاستوديو يتطلب: الاسم القانوني للشركة، الدومين الرسمي، الإيميل الرسمي على نفس الدومين، ورقم السجل التجاري.'
            : 'Studio verification requires Company Legal Name, Official Domain, Corporate Email, and Commercial Registry Number.'
        );
        return;
      }
      if (isFreeWebmail || !domainMatchesEmail) {
        setErr(
          isAr
            ? 'يجب أن يكون الإيميل الرسمي تابعاً لدومين الاستوديو نفسه (وليس Gmail أو Hotmail).'
            : 'Corporate email must match the official Studio domain (free webmail domains are not accepted).'
        );
        return;
      }
    }
    if (!selfieFile) {
      setErr(
        isAr
          ? 'يرجى أخذ صورة سيلفي مباشرة عبر الكاميرا لإتمام التحقق (لا يُقبل رفع صورة جاهزة).'
          : 'Please take a live camera selfie to complete verification (uploading a static photo is not accepted).'
      );
      return;
    }
    setSubmittingKyc(true);
    setErr(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('entityType', isStudioKyb ? 'studio' : 'creator');
      fd.append('fullLegalName', fullLegalName.trim());
      fd.append('country', country.trim());
      fd.append('idDocumentType', isStudioKyb ? 'commercial_registry' : '2fa_liveness');
      if (!isStudioKyb) {
        fd.append('verifiedEmail', creatorEmail.trim().toLowerCase());
        fd.append('twoFaMethod', twoFaMethod);
        fd.append('twoFaPhone', twoFaMethod === 'whatsapp' ? twoFaPhone.trim() : '');
      }
      if (isStudioKyb) {
        fd.append('companyLegalName', companyLegalName.trim());
        fd.append('companyDomain', cleanDomain);
        fd.append('corporateEmail', corporateEmail.trim().toLowerCase());
        fd.append('commercialRegNumber', commercialRegNumber.trim());
        fd.append('taxId', taxId.trim());
        fd.append('isrcPrefix', isrcPrefix.trim().toUpperCase());
        fd.append('representativeRole', representativeRole.trim());
      }
      fd.append('voiceConsentSigned', String(voiceConsent));
      if (idFrontFile) fd.append('idFront', idFrontFile);
      if (selfieFile) fd.append('selfie', selfieFile);

      const res = await fetch('/api/kyc/submit', {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification submission failed');
      setWallet(data.wallet);
      onWalletUpdated?.(data.wallet);
      setMsg(
        isStudioKyb
          ? isAr
            ? 'تم إرسال طلب توثيق الاستوديو (Label KYB) بنجاح وهو الآن قيد المراجعة!'
            : 'Studio Label verification (KYB) submitted and pending review!'
          : isAr
          ? 'تم إرسال طلب توثيق الحساب (KYC) بنجاح وهو الآن قيد المراجعة!'
          : 'Creator verification (KYC) submitted and pending review!'
      );
    } catch (e: any) {
      setErr(e?.message || 'Verification submission failed');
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
            <div className="w-10 h-10 rounded-2xl bg-violet-600 flex items-center justify-center">
              {tab === 'credits' ? <Coins className="w-5 h-5 text-white" /> : <ShieldCheck className="w-5 h-5 text-white" />}
            </div>
            <div>
              <h2 className="text-lg font-extrabold">
                {tab === 'credits'
                  ? isAr
                    ? 'محفظة كريدت الإنتاج والباقات — دُم تَك'
                    : 'DomTak Production Credits Wallet'
                  : isAr
                  ? accountLabelAr || 'توثيق الحساب في دُم تَك (KYC)'
                  : accountLabelEn || 'DomTak Account Verification (KYC)'}
              </h2>
              <p className="text-xs text-zinc-400">
                {tab === 'credits'
                  ? isAr
                    ? '100 كريديت = $1.00 • اشحن كريدت الإنتاج بكل شفافية'
                    : '100 Credits = $1.00 USD • Transparent production credits'
                  : isAr
                  ? 'توثيق مباشر عبر منصة دُم تَك لتفعيل الشارة الموثّقة وسحب الأرباح (مستقل تماماً عن الكريدت وIDENTAY).'
                  : 'Direct verification on DomTak for Verified Badge & Payouts (independent of Credits & IDENTAY).'}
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
                <form onSubmit={handleKycSubmit} className="space-y-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 p-4">
                  {isStudioKyb ? (
                    <>
                      {/* STUDIO / RECORD LABEL KYB (GLOBAL STANDARD) */}
                      <div className="flex items-center gap-2 text-xs font-extrabold text-violet-400">
                        <Building2 className="w-4 h-4" />
                        <span>
                          {isAr
                            ? 'توثيق شركة الإنتاج / الاستوديو (Record Label KYB — المعيار العالمي)'
                            : 'Production Studio / Record Label Verification (Global KYB Standard)'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            {isAr ? 'الاسم القانوني للاستوديو / الشركة *' : 'Legal Company / Label Name *'}
                          </label>
                          <input
                            value={companyLegalName}
                            onChange={(e) => setCompanyLegalName(e.target.value)}
                            placeholder={isAr ? 'مثال: كواليس للإنتاج الفني ذ.م.م' : 'e.g. Kawalees Entertainment LLC'}
                            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">{isAr ? 'دولة التسجيل *' : 'Country of Registration *'}</label>
                          <DomTakSelect
                            dir={isAr ? 'rtl' : 'ltr'}
                            value={country}
                            onChange={setCountry}
                            searchable
                            options={getCountryOptions(lang, false)}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1 flex items-center gap-1">
                            <Globe className="w-3.5 h-3.5 text-violet-400" />
                            {isAr ? 'الدومين الرسمي للشركة *' : 'Official Label Domain *'}
                          </label>
                          <input
                            value={companyDomain}
                            onChange={(e) => setCompanyDomain(e.target.value)}
                            placeholder="kawalees.com"
                            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white font-mono"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            {isAr ? 'الإيميل الرسمي على نفس الدومين *' : 'Official Corporate Email (Same Domain) *'}
                          </label>
                          <input
                            type="email"
                            value={corporateEmail}
                            onChange={(e) => setCorporateEmail(e.target.value)}
                            placeholder={cleanDomain ? `legal@${cleanDomain}` : 'legal@kawalees.com'}
                            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white font-mono"
                            required
                          />
                          {cleanDomain && corporateEmail.trim() && (
                            <div className={`text-[11px] mt-1 font-bold ${domainMatchesEmail ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isFreeWebmail
                                ? isAr
                                  ? 'لا يُقبل دومين مجاني (Gmail/Hotmail) لتوثيق الاستوديو.'
                                  : 'Free webmail domains are not accepted for Studio Labels.'
                                : domainMatchesEmail
                                ? isAr
                                  ? `✓ الإيميل مطابق للدومين الرسمي (@${cleanDomain})`
                                  : `✓ Email matches official domain (@${cleanDomain})`
                                : isAr
                                ? `يجب أن ينتهي الإيميل بـ @${cleanDomain}`
                                : `Email must end with @${cleanDomain}`}
                            </div>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            {isAr ? 'رقم السجل التجاري / التأسيس *' : 'Commercial Reg / LLC Filing # *'}
                          </label>
                          <input
                            value={commercialRegNumber}
                            onChange={(e) => setCommercialRegNumber(e.target.value)}
                            placeholder="e.g. 2026-002095030"
                            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white font-mono"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            {isAr ? 'الرقم الضريبي / EIN (اختياري)' : 'Tax ID / EIN (Optional)'}
                          </label>
                          <input
                            value={taxId}
                            onChange={(e) => setTaxId(e.target.value)}
                            placeholder="98-1979232"
                            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            {isAr ? 'اسم المفوّض بالتوقيع *' : 'Authorized Representative Full Name *'}
                          </label>
                          <input
                            value={fullLegalName}
                            onChange={(e) => setFullLegalName(e.target.value)}
                            placeholder={isAr ? 'الاسم القانوني للمالك أو المدير العام' : 'Owner / Managing Director Name'}
                            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            {isAr ? 'الصفة الوظيفية / بادئة ISRC (اختياري)' : 'Title & Label ISRC Prefix (Optional)'}
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              value={representativeRole}
                              onChange={(e) => setRepresentativeRole(e.target.value)}
                              placeholder={isAr ? 'مالك / مدير عام' : 'Owner / CEO'}
                              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-2.5 py-2 text-xs text-white"
                            />
                            <input
                              value={isrcPrefix}
                              onChange={(e) => setIsrcPrefix(e.target.value.slice(0, 5).toUpperCase())}
                              placeholder="ISRC (QTB2A)"
                              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-2.5 py-2 text-xs text-white font-mono"
                            />
                          </div>
                        </div>
                      </div>

                      <label className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950 p-3 flex items-center gap-2 cursor-pointer hover:border-violet-500 text-xs text-zinc-300">
                        <Upload className="w-4 h-4 text-violet-400 shrink-0" />
                        <span className="truncate">
                          {idFrontFile
                            ? idFrontFile.name
                            : isAr
                            ? 'رفع شهادة السجل التجاري / التأسيس الرسمية (PDF أو صورة)'
                            : 'Upload Official Commercial Registry / Certificate of Incorporation'}
                        </span>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) => setIdFrontFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      {/* INDIVIDUAL CREATOR VERIFICATION + 2FA (NO ID UPLOAD — BANK HANDLED SEPARATELY) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            {isAr ? 'الاسم الكامل *' : 'Full Name *'}
                          </label>
                          <input
                            value={fullLegalName}
                            onChange={(e) => setFullLegalName(e.target.value)}
                            placeholder={isAr ? 'اسمك الكامل' : 'Your full name'}
                            className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs text-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">{isAr ? 'الدولة *' : 'Country *'}</label>
                          <DomTakSelect
                            dir={isAr ? 'rtl' : 'ltr'}
                            value={country}
                            onChange={setCountry}
                            searchable
                            options={getCountryOptions(lang, false)}
                          />
                        </div>
                      </div>

                      {/* Step A: Email Verification OTP */}
                      <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {isAr ? '1) تأكيد البريد الإلكتروني (Email Code)' : '1) Email Verification Code'}
                          </span>
                          {emailVerified && (
                            <span className="text-[11px] font-bold text-emerald-400">
                              {isAr ? '✓ تم التأكيد' : '✓ Verified'}
                            </span>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="email"
                            value={creatorEmail}
                            disabled={emailVerified}
                            onChange={(e) => setCreatorEmail(e.target.value)}
                            placeholder="name@example.com"
                            className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white font-mono"
                          />
                          {!emailVerified && (
                            <button
                              type="button"
                              disabled={twoFaBusy}
                              onClick={handleSendEmailOtp}
                              className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer shrink-0"
                            >
                              {emailOtpSent ? (isAr ? 'إعادة إرسال' : 'Resend') : isAr ? 'إرسال الكود' : 'Send Code'}
                            </button>
                          )}
                        </div>
                        {emailOtpSent && !emailVerified && (
                          <div className="flex items-center gap-2">
                            <input
                              value={emailOtpCode}
                              onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              placeholder={isAr ? 'أدخل الكود (6 أرقام)' : 'Enter 6-digit code'}
                              className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white font-mono tracking-widest"
                            />
                            <button
                              type="button"
                              disabled={twoFaBusy || emailOtpCode.length < 6}
                              onClick={handleConfirmEmailOtp}
                              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                            >
                              {isAr ? 'تأكيد' : 'Verify'}
                            </button>
                          </div>
                        )}
                        {emailOtpDevHint && !emailVerified && (
                          <div className="text-[11px] text-zinc-400 font-mono">
                            {isAr ? `كود التجربة المحلي: ${emailOtpDevHint}` : `Local test code: ${emailOtpDevHint}`}
                          </div>
                        )}
                      </div>

                      {/* Step B: 2FA Security (Authenticator App OR Phone SMS) */}
                      <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {isAr ? '2) التحقق الثنائي للأمان (2FA — اختر طريقتك)' : '2) 2FA Security (Choose Your Method)'}
                          </span>
                          {twoFaVerified && (
                            <span className="text-[11px] font-bold text-emerald-400">
                              {isAr ? '✓ 2FA مفعّل' : '✓ 2FA Enabled'}
                            </span>
                          )}
                        </div>

                        {!twoFaVerified && (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setTwoFaMethod('authenticator');
                                  setTwoFaReady(false);
                                  setTwoFaCode('');
                                }}
                                className={`p-2.5 rounded-xl border text-start text-xs font-bold cursor-pointer transition ${
                                  twoFaMethod === 'authenticator'
                                    ? 'bg-violet-600/15 border-violet-500 text-white'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                                }`}
                              >
                                {isAr ? 'تطبيق Authenticator (Google Authenticator / Authy)' : 'Authenticator App (Google / Authy)'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTwoFaMethod('whatsapp');
                                  setTwoFaReady(false);
                                  setTwoFaCode('');
                                }}
                                className={`p-2.5 rounded-xl border text-start text-xs font-bold cursor-pointer transition ${
                                  twoFaMethod === 'whatsapp'
                                    ? 'bg-violet-600/15 border-violet-500 text-white'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                                }`}
                              >
                                {isAr ? 'توثيق واتساب (WhatsApp OTP)' : 'WhatsApp Verification (OTP)'}
                              </button>
                            </div>

                            {twoFaMethod === 'authenticator' ? (
                              <div className="space-y-2.5">
                                {!twoFaReady ? (
                                  <button
                                    type="button"
                                    disabled={twoFaBusy}
                                    onClick={handleSetup2fa}
                                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                                  >
                                    {isAr ? 'إنشاء مفتاح Google Authenticator' : 'Generate Authenticator Key'}
                                  </button>
                                ) : (
                                  <div className="space-y-2.5">
                                    <div className="flex flex-col sm:flex-row items-center gap-3 p-3 rounded-xl bg-zinc-900 border border-zinc-800">
                                      {twoFaOtpAuthUrl && (
                                        <img
                                          src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(twoFaOtpAuthUrl)}`}
                                          alt="2FA QR"
                                          className="w-24 h-24 rounded-lg bg-white p-1 shrink-0"
                                        />
                                      )}
                                      <div className="text-[11px] text-zinc-300 space-y-1 min-w-0">
                                        <div>
                                          {isAr
                                            ? 'امسح الكود بتطبيق Google Authenticator أو Authy، أو أدخل المفتاح يدوياً:'
                                            : 'Scan with Google Authenticator / Authy, or enter this setup key:'}
                                        </div>
                                        <div className="font-mono text-xs font-bold text-violet-400 break-all select-all">
                                          {twoFaSecret}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <input
                                        value={twoFaCode}
                                        onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        placeholder={isAr ? 'أدخل رمز التطبيق (6 أرقام)' : 'Enter 6-digit app code'}
                                        className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white font-mono tracking-widest"
                                      />
                                      <button
                                        type="button"
                                        disabled={twoFaBusy || twoFaCode.length < 6}
                                        onClick={handleConfirm2fa}
                                        className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                                      >
                                        {isAr ? 'تفعيل 2FA' : 'Enable 2FA'}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="flex gap-2">
                                  <input
                                    type="tel"
                                    value={twoFaPhone}
                                    onChange={(e) => setTwoFaPhone(e.target.value)}
                                    placeholder="+962 7X XXX XXXX"
                                    className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white font-mono"
                                  />
                                  <button
                                    type="button"
                                    disabled={twoFaBusy}
                                    onClick={handleSetup2fa}
                                    className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer shrink-0"
                                  >
                                    {twoFaReady ? (isAr ? 'إعادة إرسال' : 'Resend') : isAr ? 'إرسال كود واتساب' : 'Send WhatsApp OTP'}
                                  </button>
                                </div>
                                {twoFaReady && (
                                  <div className="flex items-center gap-2">
                                    <input
                                      value={twoFaCode}
                                      onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                      placeholder={isAr ? 'أدخل كود واتساب (6 أرقام)' : 'Enter 6-digit WhatsApp code'}
                                      className="flex-1 rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white font-mono tracking-widest"
                                    />
                                    <button
                                      type="button"
                                      disabled={twoFaBusy || twoFaCode.length < 6}
                                      onClick={handleConfirm2fa}
                                      className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                                    >
                                      {isAr ? 'تأكيد 2FA' : 'Verify 2FA'}
                                    </button>
                                  </div>
                                )}
                                {twoFaDevHint && (
                                  <div className="text-[11px] text-zinc-400 font-mono">
                                    {isAr ? `كود واتساب التجريبي: ${twoFaDevHint}` : `Local WhatsApp test code: ${twoFaDevHint}`}
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </>
                  )}

                  {/* LIVE CAMERA SELFIE CAPTURE (STRICTLY CAMERA — NO FILE UPLOAD!) */}
                  <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-xs font-bold text-white">
                        <Camera className="w-4 h-4 text-violet-400" />
                        <span>
                          {isStudioKyb
                            ? isAr
                              ? 'سيلفي مباشر بالكاميرا للمفوّض بالتوقيع (مطلوب)'
                              : 'Live Camera Selfie of Authorized Representative (Required)'
                            : isAr
                            ? 'أخذ سيلفي مباشر بالكاميرا للتحقق من الهوية (مطلوب)'
                            : 'Take Live Camera Selfie for Identity Match (Required)'}
                        </span>
                      </div>
                      {!cameraOpen && !selfiePreviewUrl && (
                        <button
                          type="button"
                          onClick={startLiveCamera}
                          className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          {isAr ? 'فتح الكاميرا وأخذ سيلفي' : 'Open Camera & Take Selfie'}
                        </button>
                      )}
                    </div>

                    {cameraErr && (
                      <div className="text-xs text-rose-400">{cameraErr}</div>
                    )}

                    {cameraOpen && (
                      <div className="space-y-3 flex flex-col items-center">
                        <div className="relative w-60 h-72 rounded-2xl overflow-hidden border border-zinc-800 bg-black flex items-center justify-center">
                          <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-full h-full object-cover scale-x-[-1]"
                          />
                          {/* Real-time Smart Oval Face Guide */}
                          <div
                            className={`pointer-events-none absolute w-40 h-52 rounded-[50%] border-2 transition-colors duration-300 ${
                              faceDetectedOk
                                ? 'border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]'
                                : 'border-amber-400 border-dashed shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]'
                            }`}
                          />
                        </div>
                        {faceHint && (
                          <div className={`text-xs font-bold text-center ${faceDetectedOk ? 'text-emerald-400' : 'text-amber-400'}`}>
                            {faceHint}
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!faceDetectedOk}
                            onClick={captureLiveSelfie}
                            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Camera className="w-4 h-4" />
                            {isAr ? 'التقاط السيلفي الآن' : 'Capture Live Selfie'}
                          </button>
                          <button
                            type="button"
                            onClick={stopCamera}
                            className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer"
                          >
                            {isAr ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    )}

                    {selfiePreviewUrl && !cameraOpen && (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={selfiePreviewUrl}
                            alt="Live Selfie"
                            className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500"
                          />
                          <div className="text-xs">
                            <div className="font-bold text-emerald-400">
                              {isAr ? '✓ تم التقاط السيلفي المباشر بنجاح' : '✓ Live Selfie Captured'}
                            </div>
                            <div className="text-[11px] text-zinc-400">
                              {isAr ? 'لقطة كاميرا مباشرة جاهزة للمطابقة' : 'Live camera capture ready for matching'}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelfieFile(null);
                            setSelfiePreviewUrl(null);
                            startLiveCamera();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {isAr ? 'إعادة الالتقاط' : 'Retake'}
                        </button>
                      </div>
                    )}
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={voiceConsent}
                      onChange={(e) => setVoiceConsent(e.target.checked)}
                      className="mt-0.5 accent-violet-500"
                      required
                    />
                    <span>
                      {isStudioKyb
                        ? isAr
                          ? 'أقرّ بأنني المفوّض القانوني عن شركة الإنتاج / الاستوديو المذكورة أعلاه، وأن كافة بيانات السجل التجاري والدومين الرسمي صحيحة.'
                          : 'I confirm I am an authorized representative of this Studio / Label and all commercial registry and domain details are accurate.'
                        : isAr
                        ? 'أقرّ بصحة بيانات هويتي القانونية وأفوّض منصة DomTak.ai بمراجعتها وتوثيق حسابي.'
                        : 'I confirm my identity details are accurate and authorize DomTak.ai to verify my account.'}
                    </span>
                  </label>

                  <div className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-[11px] text-zinc-400 leading-relaxed flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                    <span>
                      {isAr
                        ? 'سياسة عدم الاحتفاظ بالصور (Zero-Retention): يتم حذف صورة الوثيقة والسيلفي تلقائياً وفوراً بمجرد انتهاء التحقق، ولا تحتفظ منصة دُم تَك بأي نسخ من صور الهويات أو القياسات الحيوية على سيرفراتها.'
                        : 'Zero-Retention Privacy Policy: ID documents and live selfies are permanently purged immediately upon verification decision. DomTak never retains raw ID or biometric photos.'}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingKyc}
                    className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {submittingKyc ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                    {isStudioKyb
                      ? isAr
                        ? 'إرسال طلب توثيق الاستوديو (Label KYB)'
                        : 'Submit Studio Label Verification (KYB)'
                      : isAr
                      ? 'إرسال طلب توثيق الحساب (KYC)'
                      : 'Submit Creator Verification (KYC)'}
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
