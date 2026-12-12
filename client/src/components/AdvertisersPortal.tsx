import React, { useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  KeyRound,
  Terminal,
  Play,
  Copy,
  Check,
  ArrowLeft,
  BarChart3,
  Globe2,
  CreditCard,
  ShieldCheck,
  Mail,
  Pause,
  Users,
  MousePointerClick,
  Eye,
  DollarSign,
  Headphones,
  Video,
  Smartphone,
  LogOut,
  Plus,
  Sun,
  Moon,
  AlertTriangle,
  Music,
  Clapperboard,
  Smile,
  Cpu,
  Utensils,
  Dumbbell,
  Sparkles,
  Plane,
  Gamepad2,
  Briefcase,
  BookOpen,
  Heart
} from 'lucide-react';
import { TRANSLATIONS, type Lang } from '../i18n';
import { generateAdApiKey, testServeAdApi } from '../api';
import { DomTakLogo } from './DomTakLogo';
import { DomTakSelect } from './DomTakSelect';
import { getCountryOptions } from '../countries';

const ADV_TOKEN_KEY = 'domtak_advertiser_token';

const AD_INTERESTS = [
  { id: 'Music', ar: 'موسيقى وحفلات', en: 'Music & Concerts', Icon: Music },
  { id: 'Drama', ar: 'مسلسلات ودراما', en: 'Series & Drama', Icon: Clapperboard },
  { id: 'Comedy', ar: 'كوميديا وسكتشات', en: 'Comedy', Icon: Smile },
  { id: 'Tech', ar: 'تقنية وAI', en: 'Tech & AI', Icon: Cpu },
  { id: 'Cooking', ar: 'الطبخ والطعام', en: 'Cooking & Food', Icon: Utensils },
  { id: 'Sports', ar: 'رياضة ولياقة', en: 'Sports', Icon: Dumbbell },
  { id: 'Fashion', ar: 'أزياء وجمال', en: 'Fashion & Beauty', Icon: Sparkles },
  { id: 'Travel', ar: 'سفر ولايف ستايل', en: 'Travel', Icon: Plane },
  { id: 'Gaming', ar: 'ألعاب', en: 'Gaming', Icon: Gamepad2 },
  { id: 'Business', ar: 'أعمال ومال', en: 'Business', Icon: Briefcase },
  { id: 'Documentary', ar: 'وثائقيات وثقافة', en: 'Documentary', Icon: BookOpen },
  { id: 'Family', ar: 'عائلة وأطفال', en: 'Kids & Family', Icon: Heart }
];
const AD_AGE_BANDS = ['18-24', '25-34', '35-44', '45+'];

interface AdvertisersPortalProps {
  lang: Lang;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onToggleLang: () => void;
  onBackToConsumer: () => void;
}

interface AdvertiserProfile {
  id: string;
  email: string;
  companyName: string;
  country: string;
  verified: boolean;
  card: { brand: string; last4: string; holder: string; exp: string } | null;
  totalSpentUsd: number;
}

interface ChargeItem {
  id: string;
  campaign_id: string | null;
  amount_usd: number;
  card_last4: string;
  description: string;
  created_at: string;
}

interface AdCampaign {
  id: string;
  advertiserName: string;
  campaignTitle: string;
  adFormat: string;
  targetGenre: string;
  targetCountry: string;
  targetInterests?: string;
  targetAgeBands?: string;
  targetGender?: string;
  placement?: string;
  budgetUsd: number;
  cpmUsd: number;
  impressions: number;
  reach?: number;
  spendUsd?: number;
  clicks: number;
  clickUrl: string;
  creativeHeadline: string;
  status: string;
  createdAt?: string;
}

interface AdApiKey {
  id: string;
  partnerName: string;
  apiKey: string;
  requestsCount: number;
}

export const AdvertisersPortal: React.FC<AdvertisersPortalProps> = ({
  lang,
  theme = 'dark',
  onToggleTheme,
  onToggleLang,
  onBackToConsumer
}) => {
  const t = TRANSLATIONS[lang];
  const ar = lang === 'ar';

  // Advertiser Auth State (Email + 6-Digit PIN)
  const [advToken, setAdvToken] = useState<string | null>(() => localStorage.getItem(ADV_TOKEN_KEY));
  const [advertiser, setAdvertiser] = useState<AdvertiserProfile | null>(null);
  const [charges, setCharges] = useState<ChargeItem[]>([]);
  const [authStep, setAuthStep] = useState<'email' | 'pin'>('email');
  const [authEmail, setAuthEmail] = useState('');
  const [authCompany, setAuthCompany] = useState('');
  const [authCountry, setAuthCountry] = useState('Saudi Arabia');
  const [pinCode, setPinCode] = useState('');
  const [demoPin, setDemoPin] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  // Ads Manager Tabs
  const [tab, setTab] = useState<'dashboard' | 'create' | 'billing' | 'developers'>('dashboard');
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [apiKeys, setApiKeys] = useState<AdApiKey[]>([]);

  // Billing Card Form
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExp, setCardExp] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardMsg, setCardMsg] = useState<string | null>(null);
  const [cardErr, setCardErr] = useState<string | null>(null);
  const [cardBusy, setCardBusy] = useState(false);

  // Campaign Builder Form
  const [campaignTitle, setCampaignTitle] = useState('');
  const [adFormat, setAdFormat] = useState<'audio_car' | 'video_preroll' | 'display_banner'>('video_preroll');
  const [placement, setPlacement] = useState('video_preroll');
  const [targetGenre, setTargetGenre] = useState('All');
  const [targetCountry, setTargetCountry] = useState('Saudi Arabia');
  const [targetInterests, setTargetInterests] = useState<string[]>(['Music', 'Drama']);
  const [targetAges, setTargetAges] = useState<string[]>(['18-24', '25-34']);
  const [targetGender, setTargetGender] = useState('All');
  const [maxDailyPerUser, setMaxDailyPerUser] = useState('2');
  const [budgetUsd, setBudgetUsd] = useState('250');
  const [cpmUsd, setCpmUsd] = useState('6.0');
  const [creativeHeadline, setCreativeHeadline] = useState('');
  const [clickUrl, setClickUrl] = useState('https://domtak.ai');
  const [creativeFile, setCreativeFile] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [launchErr, setLaunchErr] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

  // Developers / Programmatic API
  const [partnerName, setPartnerName] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testFormat, setTestFormat] = useState('audio_car');
  const [testResponse, setTestResponse] = useState<string | null>(null);

  const advHeaders = (tok = advToken): Record<string, string> =>
    tok ? { 'x-advertiser-token': tok } : {};

  const loadAccountAndCampaigns = async (tok = advToken) => {
    if (!tok) return;
    try {
      const [accRes, campRes] = await Promise.all([
        fetch('/api/ads/account', { headers: advHeaders(tok) }),
        fetch('/api/ads/campaigns', { headers: advHeaders(tok) })
      ]);
      if (accRes.status === 401) {
        localStorage.removeItem(ADV_TOKEN_KEY);
        setAdvToken(null);
        setAdvertiser(null);
        return;
      }
      const accData = await accRes.json();
      const campData = await campRes.json();
      setAdvertiser(accData.advertiser || null);
      setCharges(accData.charges || []);
      setCampaigns(campData.campaigns || []);
      setApiKeys(campData.apiKeys || []);
    } catch {
      /* ignore transient */
    }
  };

  useEffect(() => {
    if (advToken) loadAccountAndCampaigns(advToken);
  }, [advToken]);

  const handleSendPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/ads/auth/send-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, companyName: authCompany, country: authCountry })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send PIN');
      setDemoPin(data.demoCode || null);
      setAuthStep('pin');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/ads/auth/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail, code: pinCode })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid PIN');
      localStorage.setItem(ADV_TOKEN_KEY, data.token);
      setAdvToken(data.token);
      setAdvertiser(data.advertiser);
      setCharges(data.charges || []);
      if (!data.advertiser?.card) setTab('billing');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOutAdv = () => {
    localStorage.removeItem(ADV_TOKEN_KEY);
    setAdvToken(null);
    setAdvertiser(null);
    setAuthStep('email');
    setPinCode('');
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setCardErr(null);
    setCardMsg(null);
    setCardBusy(true);
    try {
      const res = await fetch('/api/ads/billing/card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...advHeaders() },
        body: JSON.stringify({ cardNumber, cardHolder, cardExp, cardCvc })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save card');
      setAdvertiser(data.advertiser);
      setCardNumber('');
      setCardCvc('');
      setCardMsg(ar ? 'تم حفظ بطاقة الدفع بنجاح — يمكنك الآن إطلاق حملاتك الإعلانية!' : 'Payment card saved — ready to launch campaigns!');
    } catch (err) {
      setCardErr(err instanceof Error ? err.message : 'Card error');
    } finally {
      setCardBusy(false);
    }
  };

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setLaunchErr(null);
    if (!advertiser?.card) {
      setLaunchErr(ar ? 'يرجى إضافة بطاقة دفع أولاً في تبويب الفوترة ليتم خصم ميزانية الحملة.' : 'Please add a payment card in Billing first.');
      setTab('billing');
      return;
    }
    setLaunching(true);
    try {
      const fd = new FormData();
      fd.append('advertiserName', advertiser.companyName || advertiser.email);
      fd.append('campaignTitle', campaignTitle);
      fd.append('adFormat', adFormat);
      fd.append('targetGenre', targetGenre);
      fd.append('targetCountry', targetCountry);
      fd.append('targetInterests', targetInterests.length ? targetInterests.join(',') : 'All');
      fd.append('targetAgeBands', targetAges.length ? targetAges.join(',') : 'All');
      fd.append('targetGender', targetGender);
      fd.append('placement', placement);
      fd.append('maxDailyPerUser', maxDailyPerUser);
      fd.append('budgetUsd', budgetUsd);
      fd.append('cpmUsd', cpmUsd);
      fd.append('creativeHeadline', creativeHeadline);
      fd.append('clickUrl', clickUrl);
      if (creativeFile) fd.append('creativeMedia', creativeFile);

      const res = await fetch('/api/ads/campaigns', {
        method: 'POST',
        headers: advHeaders(),
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to launch campaign');
      setStatusMsg(data.message);
      setCampaignTitle('');
      setCreativeHeadline('');
      setCreativeFile(null);
      await loadAccountAndCampaigns();
      setTab('dashboard');
    } catch (err) {
      setLaunchErr(err instanceof Error ? err.message : 'Launch failed');
    } finally {
      setLaunching(false);
    }
  };

  const toggleCampaignStatus = async (camp: AdCampaign) => {
    const next = camp.status === 'active' ? 'paused' : 'active';
    await fetch(`/api/ads/campaigns/${encodeURIComponent(camp.id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...advHeaders() },
      body: JSON.stringify({ status: next })
    });
    await loadAccountAndCampaigns();
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerName.trim()) return;
    await generateAdApiKey(partnerName.trim());
    setPartnerName('');
    loadAccountAndCampaigns();
  };

  const handleTestServe = async () => {
    const firstKey = apiKeys[0]?.apiKey || 'dt_live_demo_partner_key_2026';
    const data = await testServeAdApi({ apiKey: firstKey, format: testFormat, genre: 'All', country: 'Global' });
    setTestResponse(JSON.stringify(data, null, 2));
    loadAccountAndCampaigns();
  };

  // Aggregated Reach & Chart Metrics
  const metrics = useMemo(() => {
    const totalImpressions = campaigns.reduce((s, c) => s + (c.impressions || 0), 0);
    const totalReach = campaigns.reduce((s, c) => s + (c.reach || Math.round((c.impressions || 0) * 0.78)), 0);
    const totalClicks = campaigns.reduce((s, c) => s + (c.clicks || 0), 0);
    const ctr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : '0.00';
    const activeCount = campaigns.filter((c) => c.status === 'active').length;
    const maxImp = Math.max(1, ...campaigns.map((c) => c.impressions || 1));
    return { totalImpressions, totalReach, totalClicks, ctr, activeCount, maxImp };
  }, [campaigns]);

  const estImpressions = Math.round(((Number(budgetUsd) || 0) / Math.max(1, Number(cpmUsd) || 6)) * 1000);
  const estReach = Math.round(estImpressions * 0.78);

  // =========================================================================
  // GATE 1: GLOBAL STANDARD ADVERTISER SIGN-IN (EMAIL + 6-DIGIT PIN)
  // =========================================================================
  if (!advToken || !advertiser) {
    return (
      <div dir={t.dir} className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
        <header className="bg-zinc-950/90 border-b border-zinc-800 px-4 md:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <DomTakLogo size="sm" lang={lang} />
            <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold">
              {ar ? 'إعلانات دُم تَك — Ads Manager' : 'DomTak Ads Manager'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onToggleTheme && (
              <button
                onClick={onToggleTheme}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center justify-center cursor-pointer"
                title={theme === 'dark' ? (ar ? 'الوضع النهاري' : 'Light Mode') : (ar ? 'الوضع الليلي' : 'Dark Mode')}
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-violet-500" />}
              </button>
            )}
          <button onClick={onToggleLang} className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer">
              <Globe2 className="w-3.5 h-3.5 text-cyan-400" /> {ar ? 'English' : 'العربية'}
            </button>
            <button onClick={onBackToConsumer} className="px-3.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer">
              <ArrowLeft className="w-3.5 h-3.5" /> {t.proPortalBack}
            </button>
          </div>
        </header>

        <div className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Pitch: DomTak Native Ad Formats */}
          <div className="lg:col-span-7 space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-300 text-xs font-bold">
              <Megaphone className="w-3.5 h-3.5" /> {ar ? 'منصة إعلانات دُم تَك الرسمية' : 'DomTak Official Ads Platform'}
            </span>
            <h1 className="text-3xl md:text-5xl font-black text-white leading-tight">
              {ar ? 'اوصل لجمهورك العربي والعالمي عبر الصوت، الفيديو، والتَكّات 9:16' : 'Reach Arabic & Global Audiences Across Audio, Video & 9:16 Taks'}
            </h1>
            <p className="text-sm md:text-base text-zinc-400 leading-relaxed">
              {ar
                ? 'استهداف دقيق حسب الدولة، العمر، الجنس، والاهتمامات — مع لوحة وصول (Reach) فورية وفوترة مباشرة بالبطاقة.'
                : 'Precision targeting by country, age, gender, and interests — with live reach analytics and direct card billing.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-1.5">
                <Headphones className="w-5 h-5 text-cyan-400" />
                <div className="font-bold text-sm text-white">{ar ? 'إعلانات صوتية' : 'Audio Ads'}</div>
                <p className="text-xs text-zinc-400">{ar ? 'بين الأغاني والبودكاست ووضع السيارة' : 'Between songs, podcasts & Car Mode'}</p>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-1.5">
                <Video className="w-5 h-5 text-violet-400" />
                <div className="font-bold text-sm text-white">{ar ? 'فيديو 16:9' : 'Video 16:9 Ads'}</div>
                <p className="text-xs text-zinc-400">{ar ? 'قبل وأثناء المسلسلات والفيديو كليب' : 'Before & during series and music videos'}</p>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-1.5">
                <Smartphone className="w-5 h-5 text-pink-400" />
                <div className="font-bold text-sm text-white">{ar ? 'تَكّات 9:16' : 'Taks 9:16 Ads'}</div>
                <p className="text-xs text-zinc-400">{ar ? 'إعلانات عمودية تفاعلية كاملة الشاشة مع زر إجراء' : 'Vertical full-screen interactive CTA ads'}</p>
              </div>
            </div>
          </div>

          {/* Right Auth Box: Email + 6-Digit PIN */}
          <div className="lg:col-span-5 rounded-3xl bg-zinc-900 border border-zinc-800 p-6 md:p-8 shadow-2xl space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-white">
                  {authStep === 'email'
                    ? (ar ? 'دخول / تسجيل حساب مُعلن' : 'Advertiser Sign In / Sign Up')
                    : (ar ? 'أدخل رمز التحقق (6 أرقام)' : 'Enter 6-Digit PIN Code')}
                </h2>
                <p className="text-xs text-zinc-400">
                  {ar ? 'تحقق فوري عبر الإيميل — بدون كلمات مرور معقدة' : 'Instant Email + 6-Digit PIN verification'}
                </p>
              </div>
            </div>

            {authErr && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 font-semibold">
                {authErr}
              </div>
            )}

            {authStep === 'email' ? (
              <form onSubmit={handleSendPin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1.5">{ar ? 'إيميل الشركة / المعلن *' : 'Business Email *'}</label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="ads@brand.com"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1.5">{ar ? 'اسم الشركة أو العلامة التجارية' : 'Brand / Company Name'}</label>
                  <input
                    type="text"
                    value={authCompany}
                    onChange={(e) => setAuthCompany(e.target.value)}
                    placeholder={ar ? 'مثال: شركة كواليس للإعلان' : 'e.g. Acme Media'}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1.5">{ar ? 'الدولة' : 'Country'}</label>
                  <DomTakSelect
                    value={authCountry}
                    onChange={setAuthCountry}
                    searchable
                    dir={t.dir}
                    searchPlaceholder={ar ? 'ابحث عن الدولة (عربي / EN)...' : 'Search country (EN / AR)...'}
                    options={getCountryOptions(lang, true)}
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-black font-extrabold text-sm cursor-pointer flex items-center justify-center gap-2"
                >
                  <Mail className="w-4 h-4" />
                  {authBusy ? (ar ? 'جاري إرسال الرمز...' : 'Sending PIN...') : (ar ? 'إرسال رمز التحقق (PIN) للإيميل' : 'Send 6-Digit PIN to Email')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyPin} className="space-y-4">
                <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-200">
                  {ar ? `تم إرسال رمز من 6 أرقام إلى ${authEmail}` : `6-digit PIN sent to ${authEmail}`}
                  {demoPin && (
                    <div className="mt-1.5 font-mono text-sm font-black text-amber-300">
                      {ar ? `رمز التجربة اللوكال: ${demoPin}` : `Local Sandbox PIN: ${demoPin}`}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1.5">{ar ? 'أدخل الرمز (6 أرقام)' : '6-Digit PIN'}</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-3 text-center text-xl tracking-[0.4em] font-mono text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm cursor-pointer"
                >
                  {authBusy ? '...' : (ar ? 'تأكيد والدخول للوحة المعلنين' : 'Verify & Open Ads Manager')}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthStep('email')}
                  className="w-full py-2 text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  {ar ? 'تغيير الإيميل' : 'Change Email'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED GLOBAL ADS MANAGER DASHBOARD
  // =========================================================================
  return (
    <div dir={t.dir} className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-xl border-b border-zinc-800 px-4 md:px-8 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <DomTakLogo size="sm" lang={lang} />
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
            <Megaphone className="w-3.5 h-3.5" /> {advertiser.companyName}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {advertiser.card ? (
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
              <CreditCard className="w-3.5 h-3.5" /> {advertiser.card.brand} •••• {advertiser.card.last4}
            </span>
          ) : (
            <button
              onClick={() => setTab('billing')}
              className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold cursor-pointer"
            >
              {ar ? '+ أضف بطاقة دفع' : '+ Add Payment Card'}
            </button>
          )}
          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center justify-center cursor-pointer"
              title={theme === 'dark' ? (ar ? 'الوضع النهاري' : 'Light Mode') : (ar ? 'الوضع الليلي' : 'Dark Mode')}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-violet-500" />}
            </button>
          )}
          <button onClick={onToggleLang} className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer">
            <Globe2 className="w-3.5 h-3.5 text-cyan-400" /> {ar ? 'English' : 'العربية'}
          </button>
          <button onClick={onBackToConsumer} className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer">
            <ArrowLeft className="w-3.5 h-3.5" /> {t.proPortalBack}
          </button>
          <button onClick={handleSignOutAdv} className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 cursor-pointer" title={ar ? 'تسجيل الخروج' : 'Sign Out'}>
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        {/* Top Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {([
              ['dashboard', ar ? 'الحملات والوصول (Reach)' : 'Campaigns & Reach', BarChart3],
              ['create', ar ? '+ حملة إعلانية جديدة' : '+ New Campaign', Plus],
              ['billing', ar ? 'البطاقة والفوترة' : 'Billing & Card', CreditCard],
              ['developers', ar ? 'مفاتيح API للمطورين' : 'Developers API', Terminal]
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                  tab === key
                    ? 'bg-amber-500 text-black border-amber-400 shadow-lg'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>
          {statusMsg && (
            <span className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
              {statusMsg}
            </span>
          )}
        </div>

        {/* TAB 1: DASHBOARD — REACH DIAGRAMS + ACTIVE CAMPAIGNS */}
        {tab === 'dashboard' && (
          <div className="space-y-6">
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{ar ? 'إجمالي الوصول (Reach)' : 'Total Reach'}</span>
                  <Users className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">{metrics.totalReach.toLocaleString()}</div>
                <div className="text-[11px] text-emerald-400 mt-1">{metrics.activeCount} {ar ? 'حملة نشطة الآن' : 'active campaigns'}</div>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{ar ? 'مرات الظهور (Impressions)' : 'Impressions'}</span>
                  <Eye className="w-4 h-4 text-violet-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">{metrics.totalImpressions.toLocaleString()}</div>
                <div className="text-[11px] text-zinc-400 mt-1">{ar ? 'صوت + فيديو + تَكّات' : 'Audio + Video + Taks'}</div>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{ar ? 'النقرات ومعدل النقر (CTR)' : 'Clicks & CTR'}</span>
                  <MousePointerClick className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">{metrics.totalClicks.toLocaleString()} <span className="text-sm text-amber-400">({metrics.ctr}%)</span></div>
                <div className="text-[11px] text-zinc-400 mt-1">{ar ? 'زيارات مباشرة للمعلن' : 'Verified CTA clicks'}</div>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{ar ? 'إجمالي الخصم من البطاقة' : 'Total Card Spend'}</span>
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-black text-white mt-2">${advertiser.totalSpentUsd.toFixed(2)}</div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  {advertiser.card ? `${advertiser.card.brand} •••• ${advertiser.card.last4}` : (ar ? 'لا توجد بطاقة' : 'No card linked')}
                </div>
              </div>
            </div>

            {/* Visual Reach & Impressions Bar Diagram */}
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-cyan-400" />
                  {ar ? 'مخطط الأداء والوصول لكل حملة (Live Reach & Impressions)' : 'Campaign Performance & Reach Diagram'}
                </h2>
                <span className="text-xs text-zinc-400">{ar ? 'مربوط مباشرة بالداتابيز' : 'Live SQLite Metrics'}</span>
              </div>
              <div className="space-y-3">
                {campaigns.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-4">{ar ? 'لا توجد حملات بعد — اضغط "+ حملة إعلانية جديدة" للبدء.' : 'No campaigns yet.'}</p>
                ) : (
                  campaigns.slice(0, 6).map((c) => {
                    const pct = Math.max(8, Math.round(((c.impressions || 0) / metrics.maxImp) * 100));
                    const reachVal = c.reach ?? Math.round((c.impressions || 0) * 0.78);
                    return (
                      <div key={c.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-white truncate">{c.campaignTitle} <span className="text-zinc-400 font-normal">({c.adFormat})</span></span>
                          <span className="text-cyan-300 font-mono">
                            {ar ? 'وصول' : 'Reach'}: {reachVal.toLocaleString()} • {c.impressions.toLocaleString()} imp • {c.clicks} clicks
                          </span>
                        </div>
                        <div className="w-full h-3 rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-violet-600 via-cyan-500 to-emerald-400 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Active Campaigns List with Targeting & Pause/Resume */}
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
              <h2 className="text-base font-bold text-white">{ar ? 'الحملات الإعلانية النشطة' : 'Active & Paused Campaigns'}</h2>
              <div className="space-y-3">
                {campaigns.map((c) => (
                  <div key={c.id} className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-white">{c.campaignTitle}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${c.status === 'active' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>
                          {c.status}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-violet-500/15 text-violet-300">{c.adFormat}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-cyan-500/15 text-cyan-300">{c.targetCountry}</span>
                      </div>
                      <div className="text-xs text-zinc-400">{c.creativeHeadline}</div>
                      <div className="text-[11px] text-zinc-500">
                        {ar ? 'الاهتمامات:' : 'Interests:'} {c.targetInterests || 'All'} • {ar ? 'الأعمار:' : 'Ages:'} {c.targetAgeBands || 'All'} • {ar ? 'الميزانية:' : 'Budget:'} ${c.budgetUsd}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleCampaignStatus(c)}
                        className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        {c.status === 'active' ? <Pause className="w-3.5 h-3.5 text-amber-400" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
                        {c.status === 'active' ? (ar ? 'إيقاف مؤقت' : 'Pause') : (ar ? 'تفعيل' : 'Resume')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CREATE CAMPAIGN (GLOBAL STANDARD FORMATS + TARGETING + CARD DEDUCTION) */}
        {tab === 'create' && (
          <form onSubmit={handleLaunchCampaign} className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-lg font-extrabold text-white">{ar ? 'إنشاء حملة إعلانية جديدة (المعيار العالمي)' : 'Create New Ad Campaign'}</h2>
              <div className="text-xs text-cyan-300 font-bold">
                {ar ? `الوصول المتوقع: ~${estReach.toLocaleString()} مستخدم (${estImpressions.toLocaleString()} ظهور)` : `Est. Reach: ~${estReach.toLocaleString()} users`}
              </div>
            </div>

            {launchErr && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 font-semibold">{launchErr}</div>
            )}

            {/* 1. Ad Format Picker */}
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-2">{ar ? '1. اختر نوع ومكان الإعلان *' : '1. Select Ad Format & Placement *'}</label>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {([
                  ['audio_car', 'audio_car', ar ? 'إعلان صوتي' : 'Audio Ad', ar ? 'بين الأغاني والبودكاست ووضع السيارة' : 'Between songs, podcasts & Car Mode', Headphones],
                  ['video_preroll', 'video_preroll', ar ? 'إعلان فيديو 16:9' : 'Video 16:9 Pre-Roll', ar ? 'قبل وأثناء المسلسلات والفيديو كليب' : 'Pre/Mid-roll on Series & Videos', Video],
                  ['video_preroll', 'taks_vertical', ar ? 'إعلان تَكّات 9:16' : 'Taks 9:16 Vertical Ad', ar ? 'فيديو عمودي كامل الشاشة مع زر إجراء' : 'Full-screen vertical interactive CTA ad', Smartphone]
                ] as const).map(([fmt, plc, titleTxt, subTxt, Icon]) => {
                  const active = adFormat === fmt && placement === plc;
                  return (
                    <button
                      key={plc}
                      type="button"
                      onClick={() => { setAdFormat(fmt); setPlacement(plc); }}
                      className={`p-4 rounded-2xl border text-start transition cursor-pointer ${
                        active ? 'bg-amber-500/15 border-amber-400 text-white' : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <Icon className={`w-5 h-5 mb-2 ${active ? 'text-amber-400' : 'text-zinc-400'}`} />
                      <div className="font-bold text-sm">{titleTxt}</div>
                      <div className="text-[11px] text-zinc-400 mt-1">{subTxt}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Campaign Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">{ar ? 'اسم الحملة *' : 'Campaign Name *'}</label>
                <input required value={campaignTitle} onChange={(e) => setCampaignTitle(e.target.value)} placeholder={ar ? 'مثال: إطلاق مجموعة الصيف 2026' : 'e.g. Summer Launch 2026'} className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">{ar ? 'العنوان الإعلاني الظاهر للجمهور *' : 'Ad Headline *'}</label>
                <input required value={creativeHeadline} onChange={(e) => setCreativeHeadline(e.target.value)} placeholder={ar ? 'اكتشف الجيل الجديد — خصم 20%' : 'Discover the next generation'} className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">{ar ? 'رابط الوجهة (Click URL)' : 'Destination URL'}</label>
                <input type="url" value={clickUrl} onChange={(e) => setClickUrl(e.target.value)} className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">{ar ? 'رفع ملف الإعلان (MP4 فيديو أو MP3 صوت)' : 'Upload Ad Creative (MP4 / MP3)'}</label>
                <input type="file" accept="audio/*,video/*" onChange={(e) => setCreativeFile(e.target.files?.[0] || null)} className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-300" />
              </div>
            </div>

            {/* 3. Precision Targeting */}
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-4">
              <div className="text-xs font-bold text-cyan-300">{ar ? '2. التوجيه والاستهداف الدقيق (Targeting)' : '2. Audience Targeting'}</div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'الدولة / المنطقة' : 'Country'}</label>
                  <DomTakSelect
                    value={targetCountry}
                    onChange={setTargetCountry}
                    searchable
                    dir={t.dir}
                    searchPlaceholder={ar ? 'ابحث عن الدولة (عربي / EN)...' : 'Search country (EN / AR)...'}
                    options={getCountryOptions(lang, true)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'الجنس' : 'Gender'}</label>
                  <DomTakSelect
                    value={targetGender}
                    onChange={setTargetGender}
                    options={[
                      { value: 'All', label: ar ? 'الكل' : 'All' },
                      { value: 'Male', label: ar ? 'ذكور' : 'Male' },
                      { value: 'Female', label: ar ? 'إناث' : 'Female' }
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'الميزانية ($ USD)' : 'Budget ($ USD)'}</label>
                  <input type="number" min={20} value={budgetUsd} onChange={(e) => setBudgetUsd(e.target.value)} className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'سعر الألف ظهور (CPM $)' : 'CPM ($)'}</label>
                  <input type="number" step="0.5" min={2} value={cpmUsd} onChange={(e) => setCpmUsd(e.target.value)} className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-sm text-white" />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">{ar ? 'الفئات العمرية المستهدفة' : 'Target Age Bands'}</label>
                <div className="flex flex-wrap gap-2">
                  {AD_AGE_BANDS.map((band) => {
                    const on = targetAges.includes(band);
                    return (
                      <button
                        key={band}
                        type="button"
                        onClick={() => setTargetAges(on ? targetAges.filter((x) => x !== band) : [...targetAges, band])}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${on ? 'bg-violet-600/25 border-violet-400 text-violet-200' : 'bg-zinc-900 border-zinc-800 text-zinc-400'}`}
                      >
                        {band}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">{ar ? 'اهتمامات الجمهور والفئات' : 'Audience Interests & Categories'}</label>
                <div className="flex flex-wrap gap-2">
                  {AD_INTERESTS.map((it) => {
                    const on = targetInterests.includes(it.id);
                    const ItemIcon = it.Icon;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setTargetInterests(on ? targetInterests.filter((x) => x !== it.id) : [...targetInterests, it.id])}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer inline-flex items-center gap-1.5 transition ${on ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200' : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'}`}
                      >
                        <ItemIcon className={`w-3.5 h-3.5 ${on ? 'text-cyan-300' : 'text-zinc-500'}`} />
                        {ar ? it.ar : it.en}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="text-xs text-zinc-400 inline-flex items-center gap-1.5">
                {advertiser.card
                  ? (ar ? `سيتم خصم $${budgetUsd} من بطاقة ${advertiser.card.brand} •••• ${advertiser.card.last4} فور الإطلاق.` : `$${budgetUsd} will be charged to ${advertiser.card.brand} •••• ${advertiser.card.last4}.`)
                  : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{ar ? 'يجب إضافة بطاقة دفع أولاً في تبويب الفوترة.' : 'Add a payment card in Billing first.'}</span>
                    </>
                  )}
              </div>
              <button
                type="submit"
                disabled={launching}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-black font-extrabold text-sm cursor-pointer"
              >
                {launching ? '...' : (ar ? `خصم $${budgetUsd} وإطلاق الحملة الآن` : `Charge $${budgetUsd} & Launch Campaign`)}
              </button>
            </div>
          </form>
        )}

        {/* TAB 3: BILLING & PAYMENT CARD */}
        {tab === 'billing' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSaveCard} className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-400" />
                {ar ? 'إضافة / تحديث بطاقة الدفع للإعلانات' : 'Payment Card on File'}
              </h2>
              {advertiser.card && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between">
                  <span>{ar ? 'البطاقة المربوطة حالياً:' : 'Active Card:'} <strong>{advertiser.card.brand} •••• {advertiser.card.last4}</strong></span>
                  <span>{advertiser.card.exp}</span>
                </div>
              )}
              {cardMsg && <div className="p-3 rounded-xl bg-emerald-500/15 text-xs text-emerald-300 font-bold">{cardMsg}</div>}
              {cardErr && <div className="p-3 rounded-xl bg-rose-500/15 text-xs text-rose-300 font-bold">{cardErr}</div>}

              <div>
                <label className="block text-xs text-zinc-400 mb-1">{ar ? 'الاسم على البطاقة' : 'Cardholder Name'}</label>
                <input required value={cardHolder} onChange={(e) => setCardHolder(e.target.value)} placeholder={advertiser.companyName || 'Cardholder Name'} className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">{ar ? 'رقم البطاقة' : 'Card Number'}</label>
                <input required value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} placeholder="4242 4242 4242 4242" className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm font-mono text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">{ar ? 'تاريخ الانتهاء (MM/YY)' : 'Expiry (MM/YY)'}</label>
                  <input required value={cardExp} onChange={(e) => setCardExp(e.target.value)} placeholder="12/29" className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm font-mono text-white" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">CVC</label>
                  <input required maxLength={4} value={cardCvc} onChange={(e) => setCardCvc(e.target.value)} placeholder="123" className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm font-mono text-white" />
                </div>
              </div>
              <button type="submit" disabled={cardBusy} className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer">
                {cardBusy ? '...' : (ar ? 'حفظ البطاقة وتفعيل الخصم التلقائي' : 'Save Card & Enable Billing')}
              </button>
            </form>

            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
              <h2 className="text-base font-bold text-white">{ar ? 'سجل الخصومات والفواتير' : 'Billing & Charges History'}</h2>
              {charges.length === 0 ? (
                <p className="text-xs text-zinc-400">{ar ? 'لا توجد خصومات بعد — عند إطلاق أي حملة سيظهر إيصال الخصم هنا.' : 'No charges yet.'}</p>
              ) : (
                <div className="space-y-2.5">
                  {charges.map((ch) => (
                    <div key={ch.id} className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-white">{ch.description}</div>
                        <div className="text-[11px] text-zinc-400">•••• {ch.card_last4} • {new Date(ch.created_at).toLocaleString()}</div>
                      </div>
                      <span className="font-mono font-bold text-emerald-400">-${Number(ch.amount_usd).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: DEVELOPERS / PROGRAMMATIC API (SEPARATE TAB) */}
        {tab === 'developers' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-400" /> {ar ? 'مفاتيح الربط البرمجي (Programmatic API)' : 'Programmatic Ad API Keys'}
              </h2>
              <form onSubmit={handleCreateKey} className="flex gap-2">
                <input value={partnerName} onChange={(e) => setPartnerName(e.target.value)} placeholder={ar ? 'اسم الوكالة أو التطبيق' : 'Agency / DSP Name'} className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white" />
                <button type="submit" className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer">{ar ? 'توليد مفتاح' : 'Generate Key'}</button>
              </form>
              <div className="space-y-2">
                {apiKeys.map((k) => (
                  <div key={k.id} className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-white">{k.partnerName}</div>
                      <div className="font-mono text-[11px] text-cyan-300 truncate">{k.apiKey}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard.writeText(k.apiKey); setCopiedKey(k.id); setTimeout(() => setCopiedKey(null), 1500); }}
                      className="p-2 rounded-lg bg-zinc-800 text-zinc-200 cursor-pointer"
                    >
                      {copiedKey === k.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" /> {ar ? 'اختبار استدعاء الإعلان (/api/v1/ads/serve)' : 'Live Ad-Serve Tester'}
              </h2>
              <div className="flex items-center gap-2">
                <DomTakSelect
                  value={testFormat}
                  onChange={setTestFormat}
                  options={[
                    { value: 'audio_car', label: 'Audio Ad' },
                    { value: 'video_preroll', label: 'Video 16:9 / Taks 9:16' }
                  ]}
                />
                <button type="button" onClick={handleTestServe} className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5" /> Test
                </button>
              </div>
              {testResponse && (
                <pre className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] text-emerald-300 overflow-x-auto max-h-64">{testResponse}</pre>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
