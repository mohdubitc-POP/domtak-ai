import React, { useEffect, useState } from 'react';
import {
  Megaphone,
  KeyRound,
  Terminal,
  Play,
  Copy,
  Check,
  ArrowLeft,
  BarChart3,
  Globe2
} from 'lucide-react';
import { TRANSLATIONS, type Lang } from '../i18n';
import { createAdCampaign, fetchAdPortalData, generateAdApiKey, testServeAdApi } from '../api';
import { DomTakLogo } from './DomTakLogo';
import { DomTakSelect } from './DomTakSelect';

const AD_INTERESTS = [
  { id: 'Cooking', ar: 'الطبخ والطعام', en: 'Cooking & Food' },
  { id: 'Music', ar: 'موسيقى وحفلات', en: 'Music & Concerts' },
  { id: 'Drama', ar: 'مسلسلات ودراما', en: 'Series & Drama' },
  { id: 'Comedy', ar: 'كوميديا وسكتشات', en: 'Comedy' },
  { id: 'Tech', ar: 'تقنية وAI', en: 'Tech & AI' },
  { id: 'Sports', ar: 'رياضة ولياقة', en: 'Sports' },
  { id: 'Fashion', ar: 'أزياء وجمال', en: 'Fashion & Beauty' },
  { id: 'Travel', ar: 'سفر ولايف ستايل', en: 'Travel' },
  { id: 'Gaming', ar: 'ألعاب', en: 'Gaming' },
  { id: 'Business', ar: 'أعمال ومال', en: 'Business' },
  { id: 'Documentary', ar: 'وثائقيات وثقافة', en: 'Documentary' },
  { id: 'Family', ar: 'عائلة وأطفال', en: 'Kids & Family' }
];
const AD_AGE_BANDS = ['18-24', '25-34', '35-44', '45+'];

interface AdvertisersPortalProps {
  lang: Lang;
  onToggleLang: () => void;
  onBackToConsumer: () => void;
}

interface AdCampaign {
  id: string;
  advertiserName: string;
  campaignTitle: string;
  adFormat: string;
  targetGenre: string;
  targetCountry: string;
  budgetUsd: number;
  cpmUsd: number;
  impressions: number;
  clicks: number;
  clickUrl: string;
  creativeHeadline: string;
  status: string;
}

interface AdApiKey {
  id: string;
  partnerName: string;
  apiKey: string;
  requestsCount: number;
}

export const AdvertisersPortal: React.FC<AdvertisersPortalProps> = ({
  lang,
  onToggleLang,
  onBackToConsumer
}) => {
  const t = TRANSLATIONS[lang];
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [apiKeys, setApiKeys] = useState<AdApiKey[]>([]);

  // Campaign Form
  const [advertiserName, setAdvertiserName] = useState('');
  const [campaignTitle, setCampaignTitle] = useState('');
  const [adFormat, setAdFormat] = useState('audio_car');
  const [targetGenre, setTargetGenre] = useState('All');
  const [targetCountry, setTargetCountry] = useState('Global');
  const [targetInterests, setTargetInterests] = useState<string[]>([]);
  const [targetAges, setTargetAges] = useState<string[]>([]);
  const [targetGender, setTargetGender] = useState('All');
  const [placement, setPlacement] = useState('taks_vertical');
  const [maxDailyPerUser, setMaxDailyPerUser] = useState('2');
  const [budgetUsd, setBudgetUsd] = useState('250');
  const [cpmUsd, setCpmUsd] = useState('6.0');
  const [creativeHeadline, setCreativeHeadline] = useState('');
  const [clickUrl, setClickUrl] = useState('https://domtak.ai');
  const [creativeFile, setCreativeFile] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // API Key & Live Tester
  const [partnerName, setPartnerName] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testFormat, setTestFormat] = useState('audio_car');
  const [testResponse, setTestResponse] = useState<string | null>(null);

  const loadData = async () => {
    const data = await fetchAdPortalData();
    setCampaigns(data.campaigns || []);
    setApiKeys(data.apiKeys || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const fd = new FormData();
    fd.append('advertiserName', advertiserName);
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

    const res = await createAdCampaign(fd);
    setStatusMsg(res.message);
    setAdvertiserName('');
    setCampaignTitle('');
    setCreativeHeadline('');
    setCreativeFile(null);
    loadData();
  };

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerName.trim()) return;
    await generateAdApiKey(partnerName);
    setPartnerName('');
    loadData();
  };

  const handleTestApi = async () => {
    const activeKey = apiKeys[0]?.apiKey;
    const data = await testServeAdApi({
      format: testFormat,
      genre: 'All',
      country: 'Global',
      apiKey: activeKey
    });
    setTestResponse(JSON.stringify(data, null, 2));
    loadData();
  };

  const copyText = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedKey(val);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div dir={t.dir} className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-xl border-b border-zinc-800 px-4 md:px-8 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <DomTakLogo size="sm" lang={lang} />
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs font-semibold">
            <Megaphone className="w-3.5 h-3.5" /> {t.portalAds}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onToggleLang}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Globe2 className="w-3.5 h-3.5 text-cyan-400" />
            {lang === 'ar' ? 'English' : 'العربية'}
          </button>
          <button
            onClick={onBackToConsumer}
            className="px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> {t.proPortalBack}
          </button>
        </div>
      </header>

      <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-8">
        {/* Hero */}
        <div className="rounded-3xl bg-gradient-to-r from-cyan-950/70 via-zinc-900 to-violet-950/60 border border-zinc-800 p-6 md:p-8">
          <h1 className="text-2xl md:text-3xl font-extrabold text-white">{t.adsTitle}</h1>
          <p className="text-sm text-zinc-300 mt-2 max-w-2xl leading-relaxed">{t.adsSubtitle}</p>
        </div>

        {/* Grid: Launch Campaign + Programmatic API Keys & Live Tester */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Launch New Ad Campaign */}
          <form
            onSubmit={handleLaunchCampaign}
            className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4"
          >
            <div className="flex items-center gap-2 font-bold text-white text-base">
              <Megaphone className="w-5 h-5 text-cyan-400" /> {t.launchCampaign}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'اسم الشركة المعلنة *' : 'Advertiser / Brand *'}
                </label>
                <input
                  type="text"
                  required
                  value={advertiserName}
                  onChange={(e) => setAdvertiserName(e.target.value)}
                  placeholder="e.g. CloudAudio AI"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'اسم الحملة *' : 'Campaign Title *'}
                </label>
                <input
                  type="text"
                  required
                  value={campaignTitle}
                  onChange={(e) => setCampaignTitle(e.target.value)}
                  placeholder="e.g. Ramadan Car-Mode Audio"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'نوع الإعلان' : 'Ad Format'}
                </label>
                <DomTakSelect
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  value={adFormat}
                  onChange={setAdFormat}
                  options={[
                    { value: 'video_preroll', label: lang === 'ar' ? 'فيديو (تَكّات 9:16 أو Pre-Roll)' : 'Video (Taks 9:16 or Pre-Roll)' },
                    { value: 'audio_car', label: lang === 'ar' ? 'إعلان صوتي (وضع السيارة والموبايل)' : 'Audio Spot (Car Mode & Mobile)' },
                    { value: 'display_banner', label: lang === 'ar' ? 'بطاقة إعلانية (Discovery Card)' : 'Discovery Companion Card' }
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'مكان الظهور (Placement)' : 'Ad Placement'}
                </label>
                <DomTakSelect
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  value={placement}
                  onChange={setPlacement}
                  options={[
                    { value: 'taks_vertical', label: lang === 'ar' ? 'تَكّات عمودي 9:16 (كل 6 تكات)' : 'Taks 9:16 Feed (every 6 Taks)' },
                    { value: 'video_preroll', label: lang === 'ar' ? 'قبل المسلسلات والفيديوهات (قابل للتخطي)' : 'Series/Video Pre-Roll (skippable)' },
                    { value: 'audio_car', label: lang === 'ar' ? 'وضع السيارة والصوت (كل 4 أغاني)' : 'Audio / Car Mode (every 4 songs)' },
                    { value: 'discovery_card', label: lang === 'ar' ? 'بطاقة في صفحة الاكتشاف' : 'Discovery Feed Card' }
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'الاستهداف الجغرافي' : 'Target Country'}
                </label>
                <DomTakSelect
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  value={targetCountry}
                  onChange={setTargetCountry}
                  options={[
                    { value: 'Global', label: lang === 'ar' ? 'عالمي (Global)' : 'Global' },
                    { value: 'Jordan', label: 'Jordan — الأردن' },
                    { value: 'Saudi Arabia', label: 'Saudi Arabia — السعودية' },
                    { value: 'United Arab Emirates', label: 'UAE — الإمارات' },
                    { value: 'Egypt', label: 'Egypt — مصر' },
                    { value: 'Qatar', label: 'Qatar — قطر' },
                    { value: 'United States', label: 'United States' },
                    { value: 'Europe', label: 'Europe' }
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'الجنس / الحد اليومي للتكرار' : 'Gender & Anti-Fatigue Cap'}
                </label>
                <div className="flex gap-2">
                  <DomTakSelect
                    dir={lang === 'ar' ? 'rtl' : 'ltr'}
                    className="flex-1"
                    value={targetGender}
                    onChange={setTargetGender}
                    options={[
                      { value: 'All', label: lang === 'ar' ? 'الجميع' : 'All' },
                      { value: 'male', label: lang === 'ar' ? 'ذكور' : 'Male' },
                      { value: 'female', label: lang === 'ar' ? 'إناث' : 'Female' }
                    ]}
                  />
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={maxDailyPerUser}
                    onChange={(e) => setMaxDailyPerUser(e.target.value)}
                    title={lang === 'ar' ? 'أقصى ظهور يومي لنفس المستخدم' : 'Max daily impressions per user'}
                    className="w-16 rounded-xl bg-zinc-950 border border-zinc-800 px-2.5 py-2 text-xs text-amber-300 font-bold text-center"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 space-y-2 pt-1">
                <label className="block text-xs text-zinc-300 font-bold">
                  {lang === 'ar' ? '🎯 استهداف الفئات العمرية (فارغ = كل الأعمار):' : '🎯 Target Age Bands (empty = All ages):'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {AD_AGE_BANDS.map((band) => {
                    const active = targetAges.includes(band);
                    return (
                      <button
                        key={band}
                        type="button"
                        onClick={() =>
                          setTargetAges((prev) => (active ? prev.filter((x) => x !== band) : [...prev, band]))
                        }
                        className={`px-3 py-1 rounded-xl text-xs font-bold border cursor-pointer transition ${
                          active
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {band}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2 space-y-2">
                <label className="block text-xs text-zinc-300 font-bold">
                  {lang === 'ar' ? '🧠 استهداف الاهتمامات السلوكية (طبخ، كوميديا، مسلسلات، تقنية...):' : '🧠 Behavioral Interest Targeting (Cooking, Comedy, Series, Tech...):'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {AD_INTERESTS.map((int) => {
                    const active = targetInterests.includes(int.id);
                    return (
                      <button
                        key={int.id}
                        type="button"
                        onClick={() =>
                          setTargetInterests((prev) => (active ? prev.filter((x) => x !== int.id) : [...prev, int.id]))
                        }
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer transition ${
                          active
                            ? 'bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-200'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {lang === 'ar' ? int.ar : int.en}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'الميزانية ($ USD)' : 'Budget ($ USD)'}
                </label>
                <input
                  type="number"
                  min={20}
                  value={budgetUsd}
                  onChange={(e) => setBudgetUsd(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {lang === 'ar' ? 'سعر الألف ظهور (CPM $)' : 'Bid CPM ($ USD)'}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  value={cpmUsd}
                  onChange={(e) => setCpmUsd(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'ar' ? 'النص الإعلاني / رسالة الصوت *' : 'Ad Creative Headline / Script *'}
              </label>
              <input
                type="text"
                required
                value={creativeHeadline}
                onChange={(e) => setCreativeHeadline(e.target.value)}
                placeholder="e.g. Discover next-gen AI soundscapes on your drive."
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'ar' ? 'رابط الوجهة (Click URL)' : 'Destination URL'}
              </label>
              <input
                type="url"
                value={clickUrl}
                onChange={(e) => setClickUrl(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'ar'
                  ? 'ملف الإعلان (صوت MP3/WAV للسيارة أو فيديو MP4 — اختياري، يوجد ملف افتراضي)'
                  : 'Ad Creative File (MP3/WAV Audio Spot or MP4 Video Pre-Roll — optional)'}
              </label>
              <input
                type="file"
                accept="audio/*,video/*"
                onChange={(e) => setCreativeFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl bg-zinc-950 border border-dashed border-zinc-700 p-2.5 text-xs text-zinc-300 file:me-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-cyan-500 file:text-black file:font-bold cursor-pointer"
              />
            </div>

            {statusMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs">
                {statusMsg}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs cursor-pointer"
            >
              {t.launchCampaign}
            </button>
          </form>

          {/* Programmatic Ad API Keys & Live JSON Tester */}
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
            <div className="flex items-center gap-2 font-bold text-white text-base">
              <Terminal className="w-5 h-5 text-violet-400" />
              {lang === 'ar' ? 'الربط البرمجي للمعلنين (Ad-Serving API v1)' : 'Programmatic Ad-Serving API v1'}
            </div>

            {/* Generate Key */}
            <form onSubmit={handleGenerateKey} className="flex gap-2">
              <input
                type="text"
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم شبكة الإعلانات أو الوكالة...' : 'DSP / Agency Partner Name...'}
                className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" /> {t.generateKey}
              </button>
            </form>

            {/* Active Keys */}
            <div className="space-y-2 max-h-32 overflow-y-auto">
              {apiKeys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{k.partnerName}</div>
                    <code className="text-[11px] text-cyan-300">{k.apiKey}</code>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-zinc-500">{k.requestsCount} reqs</span>
                    <button
                      onClick={() => copyText(k.apiKey)}
                      className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                      title="Copy API Key"
                    >
                      {copiedKey === k.apiKey ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Live Endpoint Reference + Test Button */}
            <div className="rounded-xl bg-black/70 border border-zinc-800 p-4 space-y-3" dir="ltr">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <code className="text-xs text-emerald-400 font-mono">
                  GET /api/v1/ads/serve?format={testFormat}&amp;country=Global
                </code>
                <div className="flex items-center gap-2">
                  <select
                    value={testFormat}
                    onChange={(e) => setTestFormat(e.target.value)}
                    className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px] text-white"
                  >
                    <option value="audio_car">audio_car</option>
                    <option value="video_preroll">video_preroll</option>
                    <option value="display_banner">display_banner</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleTestApi}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" /> {t.testLiveApi}
                  </button>
                </div>
              </div>
              <pre className="text-[11px] text-zinc-300 font-mono overflow-x-auto max-h-44 whitespace-pre-wrap">
                {testResponse ||
                  `// Click "${t.testLiveApi}" to fetch a live targeted ad decision & log an impression.\n// Header: X-DomTak-Ad-Key: ${apiKeys[0]?.apiKey || 'dt_ad_live_...'}`}
              </pre>
            </div>
          </div>
        </div>

        {/* Active Campaigns Table */}
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6">
          <div className="flex items-center gap-2 font-bold text-white text-base mb-4">
            <BarChart3 className="w-5 h-5 text-emerald-400" />
            {lang === 'ar' ? 'الحملات الإعلانية النشطة' : 'Live Ad Network Campaigns'}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-zinc-500 border-b border-zinc-800">
                <tr>
                  <th className="pb-2.5 text-start font-medium">{lang === 'ar' ? 'المعلن' : 'Advertiser'}</th>
                  <th className="pb-2.5 text-start font-medium">{lang === 'ar' ? 'الحملة' : 'Campaign'}</th>
                  <th className="pb-2.5 text-start font-medium">{lang === 'ar' ? 'النوع' : 'Format'}</th>
                  <th className="pb-2.5 text-start font-medium">{lang === 'ar' ? 'الاستهداف' : 'Target'}</th>
                  <th className="pb-2.5 text-start font-medium">{lang === 'ar' ? 'السعر / الميزانية' : 'CPM / Budget'}</th>
                  <th className="pb-2.5 text-start font-medium">{lang === 'ar' ? 'مرات الظهور' : 'Impressions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {campaigns.map((c) => (
                  <tr key={c.id} className="text-zinc-300">
                    <td className="py-3 font-semibold text-white">{c.advertiserName}</td>
                    <td className="py-3">{c.campaignTitle}</td>
                    <td className="py-3">
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 text-[10px] font-semibold">
                        {c.adFormat}
                      </span>
                    </td>
                    <td className="py-3 text-zinc-400">{c.targetCountry} • {c.targetGenre}</td>
                    <td className="py-3">${c.cpmUsd} / ${c.budgetUsd}</td>
                    <td className="py-3 font-bold text-emerald-400">{c.impressions.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
