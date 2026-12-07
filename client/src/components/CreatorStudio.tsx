import React, { useEffect, useState } from 'react';
import {
  UploadCloud,
  DollarSign,
  TrendingUp,
  FileCheck2,
  ShieldCheck,
  Sparkles,
  Plus,
  Building2,
  UserCheck,
  CheckCircle2,
  Image as ImageIcon,
  AlertTriangle,
  Info,
  Trash2,
  Wallet,
  PieChart,
  BarChart3,
  Globe2,
  Headphones,
  Video,
  Car,
  Users
} from 'lucide-react';
import type { Artist, DashboardData, RoyaltySplit, Track } from '../types';
import { createArtist, fetchCreatorAnalytics, requestPayout, uploadTrack } from '../api';
import type { Lang } from '../i18n';
import { StudioSeriesTaksManager } from './StudioSeriesTaksManager';
import { StudioDirectorBrain } from './StudioDirectorBrain';
import { CreatorFinanceSecurityHub } from './CreatorFinanceSecurityHub';
import { CinaDirector } from './CinaDirector';

interface CreatorStudioProps {
  lang: Lang;
  artists: Artist[];
  dashboard: DashboardData | null;
  onTrackUploaded: (track: Track) => void;
  onArtistCreated: () => void;
  onOpenArtistPage?: (artistId: string) => void;
}

export const CreatorStudio: React.FC<CreatorStudioProps> = ({
  lang,
  artists,
  dashboard,
  onTrackUploaded,
  onArtistCreated,
  onOpenArtistPage
}) => {
  const ar = lang === 'ar';
  const [studioTab, setStudioTab] = useState<'analytics' | 'wallet' | 'upload' | 'series_taks' | 'ai_director' | 'auto_director' | 'roster'>('ai_director');
  const [analytics, setAnalytics] = useState<{
    byMode: { audio: number; video: number; car_mode: number };
    topCountries: { country: string; total: number; videoViews: number; audioPlays: number; sharePercent: number }[];
    trackStats: {
      id: string;
      title: string;
      artistName: string;
      isrc: string;
      plays: number;
      likes: number;
      recentVideo: number;
      recentAudio: number;
    }[];
    recentAudience: {
      id: string;
      listenerName: string;
      country: string;
      mode: 'audio' | 'video' | 'car_mode';
      trackTitle: string;
      artistName: string;
      createdAt: string;
    }[];
  } | null>(null);

  useEffect(() => {
    fetchCreatorAnalytics().then(setAnalytics).catch(() => {});
  }, [artists.length, dashboard?.totals.grandTotal]);
  // Upload Form State
  const [title, setTitle] = useState('');
  const [artistId, setArtistId] = useState(artists[0]?.id || '');
  const [genre, setGenre] = useState('Pop');
  const [category, setCategory] = useState('Music Video');
  const [releaseType, setReleaseType] = useState<'Single' | 'EP' | 'Album'>('Single');
  const [language, setLanguage] = useState('English');
  const [explicit, setExplicit] = useState(false);
  const [isrc, setIsrc] = useState('');
  const [toolUsed, setToolUsed] = useState('Original Synthetic Pipeline');
  const [humanContribution, setHumanContribution] = useState('Lyrics & Mastering by Creator');
  const [licensePriceUsd, setLicensePriceUsd] = useState('29');
  const [rightsConfirmed, setRightsConfirmed] = useState(true);
  const [file, setFile] = useState<File | null>(null);

  // Cover Art Standard State
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [coverMeta, setCoverMeta] = useState<{
    width: number;
    height: number;
    valid: boolean;
    message: string;
  } | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  // Pro Royalty Splits State (must total 100%)
  const [splits, setSplits] = useState<RoyaltySplit[]>([
    { recipientName: 'Primary Creator', roleLabel: 'Artist / Producer', sharePercent: 70 },
    { recipientName: 'Mirage AI Records', roleLabel: 'Record Label', sharePercent: 30 }
  ]);
  const splitsTotal = splits.reduce((sum, s) => sum + (Number(s.sharePercent) || 0), 0);

  // Payout Request State
  const [payoutArtistId, setPayoutArtistId] = useState(artists[0]?.id || '');
  const [payoutAmount, setPayoutAmount] = useState('50');
  const [payoutMethod, setPayoutMethod] = useState('Stripe Connect');
  const [payoutMsg, setPayoutMsg] = useState<string | null>(null);
  const [payoutErr, setPayoutErr] = useState<string | null>(null);
  const [requestingPayout, setRequestingPayout] = useState(false);

  const handleCoverSelect = (selected: File | null) => {
    setCoverFile(null);
    setCoverPreview(null);
    setCoverMeta(null);
    if (!selected) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) {
      setCoverMeta({ width: 0, height: 0, valid: false, message: 'Format must be JPG, PNG, or WebP.' });
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setCoverMeta({ width: 0, height: 0, valid: false, message: 'File exceeds 10 MB maximum size.' });
      return;
    }

    const url = URL.createObjectURL(selected);
    const img = new window.Image();
    img.onload = () => {
      const ratio = img.width / img.height;
      const isSquare = Math.abs(ratio - 1) <= 0.02;
      const meetsMinRes = img.width >= 1000 && img.height >= 1000;

      if (!isSquare) {
        setCoverMeta({
          width: img.width,
          height: img.height,
          valid: false,
          message: `Not 1:1 square (${img.width}×${img.height}px). Cover art must be square (e.g. 3000×3000px).`
        });
        URL.revokeObjectURL(url);
        return;
      }

      if (!meetsMinRes) {
        setCoverMeta({
          width: img.width,
          height: img.height,
          valid: false,
          message: `Resolution too low (${img.width}×${img.height}px). Minimum is 1000×1000px (3000×3000px recommended).`
        });
        URL.revokeObjectURL(url);
        return;
      }

      setCoverFile(selected);
      setCoverPreview(url);
      setCoverMeta({
        width: img.width,
        height: img.height,
        valid: true,
        message: `Passed Standard: ${img.width}×${img.height}px (1:1 Square, ${(selected.size / 1024 / 1024).toFixed(2)} MB)`
      });
    };
    img.src = url;
  };

  // Create Persona / Label State
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'ai_persona' | 'ai_label' | 'human_artist'>('ai_persona');
  const [newGenre, setNewGenre] = useState('Electronic');
  const [newBio, setNewBio] = useState('');
  const [creatingArtist, setCreatingArtist] = useState(false);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadErr(null);
    setUploadMsg(null);
    if (!file) {
      setUploadErr('Please select an MP3/WAV/FLAC audio file or MP4/MOV video file.');
      return;
    }
    if (coverMeta && !coverMeta.valid) {
      setUploadErr('Please fix the Cover Art standard error before publishing.');
      return;
    }
    if (Math.round(splitsTotal) !== 100) {
      setUploadErr(`Royalty Splits must total exactly 100% (currently ${splitsTotal}%).`);
      return;
    }
    if (!rightsConfirmed) {
      setUploadErr('You must confirm commercial rights & non-impersonation.');
      return;
    }

    const fd = new FormData();
    fd.append('media', file);
    if (coverFile) fd.append('cover', coverFile);
    fd.append('title', title);
    fd.append('artistId', artistId || artists[0]?.id || '');
    fd.append('genre', genre);
    fd.append('category', category);
    fd.append('releaseType', releaseType);
    fd.append('language', language);
    fd.append('explicit', String(explicit));
    fd.append('isrc', isrc);
    fd.append('toolUsed', toolUsed);
    fd.append('humanContribution', humanContribution);
    fd.append('licensePriceUsd', licensePriceUsd);
    fd.append('commercialRightsConfirmed', String(rightsConfirmed));
    fd.append('splitsJson', JSON.stringify(splits));

    setUploading(true);
    try {
      const res = await uploadTrack(fd);
      setUploadMsg(res.message);
      setTitle('');
      setIsrc('');
      setFile(null);
      setCoverFile(null);
      setCoverPreview(null);
      setCoverMeta(null);
      onTrackUploaded(res.track);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateArtist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreatingArtist(true);
    try {
      const res = await createArtist({
        name: newName,
        handle: `@${newName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        accountType: newType,
        genre: newGenre,
        bio: newBio
      });
      setArtistId(res.artist.id);
      setNewName('');
      setNewBio('');
      onArtistCreated();
    } finally {
      setCreatingArtist(false);
    }
  };

  const handlePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayoutErr(null);
    setPayoutMsg(null);
    const targetId = payoutArtistId || artists[0]?.id;
    if (!targetId) return;
    setRequestingPayout(true);
    try {
      const res = await requestPayout(targetId, Number(payoutAmount), payoutMethod);
      setPayoutMsg(res.message);
      onArtistCreated();
    } catch (err) {
      setPayoutErr(err instanceof Error ? err.message : 'Payout failed');
    } finally {
      setRequestingPayout(false);
    }
  };

  return (
    <div className="space-y-8 pb-10">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-violet-950/70 via-zinc-900 to-emerald-950/60 border border-zinc-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-300 uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            {ar ? 'استوديو صناع المحتوى والأرباح — دُم تَك.ai' : 'DomTak.ai Pro Creator Studio & Monetization Hub'}
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white mt-1">
            {ar ? 'ارفع الصوت والفيديو الكامل وحقق أرباحك مباشرة' : 'Upload Audio / Full Video & Earn Directly'}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {ar
              ? 'جميع المدفوعات والأرباح تتم على الويب (0% عمولة متاجر). أي فيديو ترفعه يُستخرج منه صوت خفيف تلقائياً لوضع السيارة.'
              : 'All payments & payouts happen on the Web Platform (0% App Store tax). Uploaded videos automatically extract a lightweight Audio-Only stream for Car Mode.'}
          </p>
        </div>
        <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs text-zinc-300">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            {ar ? 'ربط منصة التوثيق والهوية:' : 'Identity Verification Link:'}{' '}
            <strong className="text-amber-300">{ar ? 'جاهز للمرحلة 3' : 'Phase 3 Ready'}</strong>
          </span>
          <span className="text-[11px] text-zinc-500">
            {ar ? 'سحب أرباح عالمي جاهز عبر Stripe Connect' : 'Stripe Connect Payouts Ready for Global Creators'}
          </span>
        </div>
      </div>

      {/* Studio Navigation Tabs (YouTube Studio / Spotify for Artists Standard) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-zinc-800">
        <button
          type="button"
          onClick={() => setStudioTab('ai_director')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'ai_director'
              ? 'border-fuchsia-500 text-white bg-gradient-to-r from-violet-600/25 to-fuchsia-600/25'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-4 h-4 text-fuchsia-400" />
          {ar ? 'استوديو الإنتاج AI (مشاريعي والمخرج)' : 'AI Production Studio'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('auto_director')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'auto_director'
              ? 'border-amber-500 text-white bg-gradient-to-r from-amber-500/20 to-fuchsia-600/20'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          {ar ? 'سينا دايركتور — المخرج سينا' : 'CINA Director'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('analytics')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'analytics'
              ? 'border-violet-500 text-white bg-zinc-900/70'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <BarChart3 className="w-4 h-4 text-violet-400" />
          {ar ? 'الإحصائيات والجمهور والدول' : 'Analytics & Audience'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('wallet')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'wallet'
              ? 'border-emerald-500 text-white bg-zinc-900/70'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <Wallet className="w-4 h-4 text-emerald-400" />
          {ar ? 'الأرباح والضرائب والبنك والأمان' : 'Earnings, Tax, Bank & 2FA'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('upload')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'upload'
              ? 'border-cyan-500 text-white bg-zinc-900/70'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <UploadCloud className="w-4 h-4 text-cyan-400" />
          {ar ? 'رفع إصدار وتوزيع الحصص' : 'Upload & Royalty Splits'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('series_taks')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'series_taks'
              ? 'border-fuchsia-500 text-white bg-zinc-900/70'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <Video className="w-4 h-4 text-fuchsia-400" />
          {ar ? 'المسلسلات وتَكّات' : 'Series & Taks'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('roster')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'roster'
              ? 'border-amber-500 text-white bg-zinc-900/70'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4 text-amber-400" />
          {ar ? 'الفنانون والروستر والتوثيق' : 'Roster & Identifai'}
        </button>
      </div>

      {/* TAB 1: ANALYTICS, WHO LISTENED/WATCHED & TOP COUNTRIES */}
      {studioTab === 'analytics' && analytics && (
        <div className="space-y-6">
          {/* Audio vs Video vs Car Mode KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5">
              <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
                <span>{ar ? 'مشاهدات الفيديو (حضروا)' : 'Video Views (Watched)'}</span>
                <Video className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="text-2xl font-extrabold text-white mt-2">{analytics.byMode.video.toLocaleString()}</div>
              <div className="text-[11px] text-cyan-400 mt-1">{ar ? 'بث HLS تكيفي' : 'Adaptive HLS Video'}</div>
            </div>

            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5">
              <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
                <span>{ar ? 'استماع صوتي (سمعوا)' : 'Audio Streams (Listened)'}</span>
                <Headphones className="w-4 h-4 text-violet-400" />
              </div>
              <div className="text-2xl font-extrabold text-white mt-2">{analytics.byMode.audio.toLocaleString()}</div>
              <div className="text-[11px] text-violet-400 mt-1">{ar ? 'موبايل ولابتوب' : 'Mobile & Web Audio'}</div>
            </div>

            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5">
              <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
                <span>{ar ? 'استماع في السيارة (Car Mode)' : 'Car Mode Streams'}</span>
                <Car className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl font-extrabold text-white mt-2">{analytics.byMode.car_mode.toLocaleString()}</div>
              <div className="text-[11px] text-emerald-400 mt-1">{ar ? 'صوت خفيف تلقائي' : 'Auto Audio-Only'}</div>
            </div>

            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5">
              <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
                <span>{ar ? 'الدول النشطة' : 'Active Countries'}</span>
                <Globe2 className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-2xl font-extrabold text-white mt-2">{analytics.topCountries.length}</div>
              <div className="text-[11px] text-amber-400 mt-1">{ar ? 'توزيع جغرافي عالمي' : 'Global Reach'}</div>
            </div>
          </div>

          {/* Audience by Country + Recent Listeners/Viewers Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Countries Geography Card */}
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Globe2 className="w-5 h-5 text-cyan-400" />
                  {ar ? 'من أي دولة يسمعك ويحضرك الجمهور؟' : 'Top Countries (Listeners & Viewers)'}
                </h3>
              </div>
              <div className="space-y-3.5">
                {analytics.topCountries.map((c) => (
                  <div key={c.country} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">{c.country}</span>
                      <span className="text-zinc-400">
                        {c.sharePercent}% ({c.audioPlays} {ar ? 'صوت' : 'audio'} • {c.videoViews} {ar ? 'فيديو' : 'video'})
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-zinc-950 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400"
                        style={{ width: `${Math.max(8, c.sharePercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Recent Listeners & Viewers Feed */}
            <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-violet-400" />
                {ar ? 'مين سمعك ومين حضرك مؤخراً؟' : 'Recent Listeners & Viewers Activity'}
              </h3>
              <div className="space-y-2.5 max-h-72 overflow-y-auto pe-1">
                {analytics.recentAudience.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800/80 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{ev.listenerName}</div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {ev.trackTitle} • <span className="text-cyan-300">{ev.country}</span>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${
                        ev.mode === 'video'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : ev.mode === 'car_mode'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-violet-500/15 text-violet-300'
                      }`}
                    >
                      {ev.mode === 'video'
                        ? ar
                          ? 'حضر فيديو'
                          : 'Watched Video'
                        : ev.mode === 'car_mode'
                        ? ar
                          ? 'سمع بالسيارة'
                          : 'Car Mode'
                        : ar
                        ? 'سمع صوت'
                        : 'Listened Audio'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Per-Track Performance Table */}
          <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6">
            <h3 className="text-base font-bold text-white mb-4">
              {ar ? 'أداء كل إصدار (صوت + فيديو)' : 'Per-Release Performance'}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="text-zinc-500 border-b border-zinc-800">
                  <tr>
                    <th className="pb-2.5 text-start font-medium">{ar ? 'الإصدار' : 'Release'}</th>
                    <th className="pb-2.5 text-start font-medium">{ar ? 'الفنان' : 'Artist'}</th>
                    <th className="pb-2.5 text-start font-medium">ISRC</th>
                    <th className="pb-2.5 text-start font-medium">{ar ? 'إجمالي التشغيل' : 'Total Plays'}</th>
                    <th className="pb-2.5 text-start font-medium">{ar ? 'الإعجابات' : 'Likes'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {analytics.trackStats.map((tr) => (
                    <tr key={tr.id} className="text-zinc-300">
                      <td className="py-3 font-bold text-white">{tr.title}</td>
                      <td className="py-3">{tr.artistName}</td>
                      <td className="py-3 font-mono text-[11px] text-zinc-400">{tr.isrc}</td>
                      <td className="py-3 font-semibold text-violet-300">{tr.plays.toLocaleString()}</td>
                      <td className="py-3 text-rose-300">{tr.likes.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WALLET, EARNINGS, TAX (W-8BEN/W-9), BANK (IBAN) & 2FA SECURITY */}
      {studioTab === 'wallet' && (
        <div className="space-y-6">
        <CreatorFinanceSecurityHub lang={lang} />
        {dashboard && (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{ar ? 'إجمالي أرباح الصناع' : 'Total Creator Revenue'}</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${dashboard.totals.grandTotal.toLocaleString()}</div>
            <div className="text-xs text-emerald-400 mt-1">{ar ? 'أرباح مباشرة (حصة 85–90%)' : 'Direct Web Payouts (85–90% share)'}</div>
          </div>

          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{ar ? 'عوائد الاستماع العادلة' : 'Fan-Powered Royalties'}</span>
              <TrendingUp className="w-4 h-4 text-violet-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${dashboard.totals.fanPoweredRoyalties.toLocaleString()}</div>
            <div className="text-xs text-zinc-400 mt-1">{ar ? 'نظام توزيع موجه لمعجبيك' : 'User-centric stream pool'}</div>
          </div>

          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{ar ? 'التراخيص التجارية' : 'Commercial Sync Licenses'}</span>
              <FileCheck2 className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${dashboard.totals.syncLicenses.toLocaleString()}</div>
            <div className="text-xs text-zinc-400 mt-1">{ar ? 'يوتيوب، ألعاب، وإعلانات' : 'YouTube, Games & Ad Licensing'}</div>
          </div>

          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{ar ? 'الدعم المباشر من الجمهور' : 'Direct Fan Tips'}</span>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${dashboard.totals.tips.toLocaleString()}</div>
            <div className="text-xs text-zinc-400 mt-1">{ar ? '90% مباشرة لصانع المحتوى' : '90% straight to creator'}</div>
          </div>
        </div>

      {/* Creator Payout Request (Stripe Connect) */}
      <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold text-white">
              {ar ? 'سحب أرباح الفنانين وشركات الإنتاج' : 'Creator & Label Payouts (Stripe Connect)'}
            </h3>
          </div>
          <span className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full font-semibold">
            {ar ? 'الرصيد المتاح للسحب:' : 'Available Pool:'} ${dashboard.totals.availableToWithdraw.toLocaleString()}
          </span>
        </div>
        <form onSubmit={handlePayoutSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">{ar ? 'حساب الفنان / الليبل' : 'Artist / Label Account'}</label>
            <select
              value={payoutArtistId || artists[0]?.id || ''}
              onChange={(e) => setPayoutArtistId(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
            >
              {artists.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} (${(a.earnings.availableToWithdraw ?? 0).toFixed(2)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">{ar ? 'المبلغ ($، الحد الأدنى $10)' : 'Amount ($ USD, min $10)'}</label>
            <input
              type="number"
              min={10}
              step="0.01"
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">{ar ? 'طريقة السحب' : 'Payout Rail'}</label>
            <select
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
            >
              <option>Stripe Connect</option>
              <option>Payoneer Global</option>
              <option>Bank Wire (SWIFT)</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={requestingPayout}
            className="py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs transition cursor-pointer"
          >
            {requestingPayout ? (ar ? 'جاري الإرسال...' : 'Submitting...') : ar ? 'طلب سحب أرباح' : 'Request Payout'}
          </button>
        </form>
        {payoutErr && <div className="text-xs text-rose-400">{payoutErr}</div>}
        {payoutMsg && <div className="text-xs text-emerald-400">{payoutMsg}</div>}
      </div>

      {/* Recent Web Transactions Ledger */}
      {dashboard.recentTransactions.length > 0 && (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6">
          <h3 className="text-base font-bold text-white mb-4">
            {ar ? 'سجل المعاملات والأرباح الأخيرة' : 'Recent Platform Monetization Ledger'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="text-zinc-500 border-b border-zinc-800">
                <tr>
                  <th className="pb-2.5 text-start font-medium">{ar ? 'النوع' : 'Type'}</th>
                  <th className="pb-2.5 text-start font-medium">{ar ? 'الإصدار' : 'Track'}</th>
                  <th className="pb-2.5 text-start font-medium">{ar ? 'الداعم / المشتري' : 'Supporter / Buyer'}</th>
                  <th className="pb-2.5 text-start font-medium">{ar ? 'المبلغ' : 'Gross'}</th>
                  <th className="pb-2.5 text-start font-medium text-emerald-400">{ar ? 'حصة الصانع' : 'Creator Share'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {dashboard.recentTransactions.map((tx) => (
                  <tr key={tx.id} className="text-zinc-300">
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          tx.type === 'sync_license'
                            ? 'bg-cyan-500/15 text-cyan-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {tx.type === 'sync_license' ? (ar ? 'ترخيص تجاري' : 'Sync License') : ar ? 'دعم مباشر' : 'Fan Tip'}
                      </span>
                    </td>
                    <td className="py-3 font-medium text-white">{tx.trackTitle}</td>
                    <td className="py-3 text-zinc-400">{tx.buyerName}</td>
                    <td className="py-3">${tx.amountUsd.toFixed(2)}</td>
                    <td className="py-3 font-semibold text-emerald-400">${tx.creatorShareUsd.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
        )}
        </div>
      )}

      {/* TAB 3 & TAB 4: UPLOAD & SPLITS / ROSTER */}
      {(studioTab === 'upload' || studioTab === 'roster') && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload Media Form */}
        {studioTab === 'upload' && (
        <form
          onSubmit={handleUpload}
          className="lg:col-span-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <UploadCloud className="w-5 h-5 text-violet-400" />
              <h2 className="text-lg font-bold text-white">
                {ar ? 'رفع إصدار جديد (صوت / فيديو كامل + معيار الكفر)' : 'Upload Release (Audio / Full Video + Cover Standard)'}
              </h2>
            </div>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
              {ar ? 'معايير التوزيع العالمية' : 'DDEX / Global Store Ready'}
            </span>
          </div>

          {/* Delivery Standards Reference Box */}
          <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-4 text-xs text-zinc-300 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <div className="font-semibold text-violet-300 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" /> {ar ? 'معيار صورة الكفر' : 'Cover Art Standard'}
              </div>
              <p className="text-zinc-400 leading-relaxed">
                {ar
                  ? 'مربعة 1:1 تماماً • الحد الأدنى 1000×1000 بكسل (الموصى به 3000×3000) • JPG/PNG/WebP حتى 10MB.'
                  : 'Exact 1:1 Square • Min 1000×1000px (3000×3000px ideal) • JPG/PNG/WebP ≤ 10MB.'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5" /> {ar ? 'مواصفات الصوت والفيديو' : 'Audio & Video Specs'}
              </div>
              <p className="text-zinc-400 leading-relaxed">
                {ar
                  ? 'الصوت: WAV / FLAC / MP3. الفيديو: MP4 / MOV بنسبة 16:9 (1080p) مع استخراج تلقائي لصوت السيارة.'
                  : 'Audio: WAV / FLAC / MP3 (44.1kHz Stereo). Video: MP4 / MOV 16:9 (1080p) — auto-extracts Car Mode audio.'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> {ar ? 'البيانات والامتثال' : 'Metadata & Compliance'}
              </div>
              <p className="text-zinc-400 leading-relaxed">
                {ar
                  ? 'وسم المحتوى الصريح، إفصاح الذكاء الاصطناعي، وتوليد تلقائي لكود ISRC.'
                  : 'Mandatory Explicit tag, AI Disclosure (EU AI Act), & ISRC tracking (auto-generated if blank).'}
              </p>
            </div>
          </div>

          {/* Cover Art Uploader + Live 1:1 Validator */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl bg-zinc-950 border border-zinc-800">
            <div className="w-24 h-24 rounded-xl bg-zinc-900 border border-zinc-700 shrink-0 overflow-hidden flex items-center justify-center">
              {coverPreview ? (
                <img src={coverPreview} alt="Cover preview" className="w-full h-full object-cover" />
              ) : (
                <div className="text-center p-2">
                  <ImageIcon className="w-6 h-6 text-zinc-600 mx-auto" />
                  <span className="text-[10px] text-zinc-500 block mt-1">1:1 Cover</span>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-2 w-full">
              <label className="block text-xs font-semibold text-zinc-200">
                Release Cover Art (1:1 Square • Min 1000×1000px)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleCoverSelect(e.target.files?.[0] || null)}
                className="w-full text-xs text-zinc-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:text-zinc-100 file:font-semibold hover:file:bg-zinc-700 cursor-pointer"
              />
              {coverMeta && (
                <div
                  className={`text-xs flex items-center gap-1.5 ${
                    coverMeta.valid ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {coverMeta.valid ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{coverMeta.message}</span>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Track / Video Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Riyadh Neon Nights"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Artist / AI Persona *</label>
              <select
                value={artistId || artists[0]?.id || ''}
                onChange={(e) => setArtistId(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              >
                {artists
                  .filter((a) => a.accountType !== 'ai_label')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.handle})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {ar ? 'تصنيف المحتوى (Category) *' : 'Content Category *'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              >
                <optgroup label={ar ? 'الموسيقى والحفلات' : 'Music & Live'}>
                  <option value="Music Video">{ar ? 'فيديو كليب (Music Video)' : 'Music Video'}</option>
                  <option value="Official Audio">{ar ? 'أغنية رسمية (Official Audio)' : 'Official Audio'}</option>
                  <option value="Virtual Live">{ar ? 'حفلة افتراضية (Virtual Live)' : 'Virtual Live Concert'}</option>
                  <option value="Beats & Soundtrack">{ar ? 'بيتس وموسيقى تصويرية' : 'Beats & Soundtrack'}</option>
                </optgroup>
                <optgroup label={ar ? 'عروض AI (محتوى غير غنائي)' : 'AI Originals (Non-Music)'}>
                  <option value="AI Comedy Sketches">{ar ? 'سكيتشات كوميدية (Comedy Sketches)' : 'AI Comedy Sketches'}</option>
                  <option value="AI Documentary">{ar ? 'وثائقيات AI (AI Documentary)' : 'AI Documentary'}</option>
                  <option value="AI Short Film">{ar ? 'فيلم AI قصير (AI Short Film)' : 'AI Short Film'}</option>
                  <option value="Podcast & Talk">{ar ? 'بودكاست وحوارات (Podcast & Talk)' : 'Podcast & Talk'}</option>
                  <option value="AI Kids & Animation">{ar ? 'أطفال وقصص (AI Kids)' : 'AI Kids & Animation'}</option>
                </optgroup>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{ar ? 'النوع الموسيقي (Genre)' : 'Genre'}</label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              >
                <option>Pop</option>
                <option>Arabic Electronic</option>
                <option>Lo-Fi / Chill</option>
                <option>Pop / Vocal AI</option>
                <option>Hip-Hop / Trap</option>
                <option>Cinematic</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Release Type</label>
              <select
                value={releaseType}
                onChange={(e) => setReleaseType(e.target.value as 'Single' | 'EP' | 'Album')}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              >
                <option value="Single">Single</option>
                <option value="EP">EP</option>
                <option value="Album">Album</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Primary Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              >
                <option>English</option>
                <option>Arabic</option>
                <option>Instrumental</option>
                <option>French</option>
                <option>Spanish</option>
                <option>Multi-Language</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">ISRC Code (optional — auto-assigned)</label>
              <input
                type="text"
                value={isrc}
                onChange={(e) => setIsrc(e.target.value)}
                placeholder="Auto: SW-AI-26-XXXXX"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Commercial Sync License Price ($ USD)</label>
              <input
                type="number"
                min={5}
                value={licensePriceUsd}
                onChange={(e) => setLicensePriceUsd(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2.5 w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={explicit}
                  onChange={(e) => setExplicit(e.target.checked)}
                  className="accent-rose-500"
                />
                <span>
                  Contains Explicit Lyrics (<strong className="text-rose-400">E</strong>)
                </span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">AI Disclosure (EU AI Act Art. 50)</label>
              <input
                type="text"
                value={toolUsed}
                onChange={(e) => setToolUsed(e.target.value)}
                placeholder="e.g. Suno Pro / Custom Vocal Model"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Human Authorship Proof (USCO)</label>
              <input
                type="text"
                value={humanContribution}
                onChange={(e) => setHumanContribution(e.target.value)}
                placeholder="e.g. Original Lyrics + Mixing"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          {/* File Dropzone */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Audio (MP3/WAV) or Full Video (MP4/MOV) — Video auto-extracts Car Mode Audio!
            </label>
            <input
              type="file"
              accept="audio/*,video/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-xl bg-zinc-950 border border-dashed border-zinc-700 p-4 text-sm text-zinc-300 file:mr-4 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-violet-600 file:text-white file:text-xs file:font-semibold hover:file:bg-violet-500 cursor-pointer"
            />
          </div>

          {/* Pro Royalty Splits Builder */}
          <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <PieChart className="w-4 h-4 text-cyan-400" />
                Pro Royalty Splits
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] ${
                    Math.round(splitsTotal) === 100
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  Total: {splitsTotal}%
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSplits([...splits, { recipientName: '', roleLabel: 'Collaborator', sharePercent: 0 }])
                }
                className="text-xs text-violet-400 hover:text-violet-300 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Collaborator
              </button>
            </div>
            <div className="space-y-2">
              {splits.map((s, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={s.recipientName}
                    onChange={(e) => {
                      const next = [...splits];
                      next[idx] = { ...s, recipientName: e.target.value };
                      setSplits(next);
                    }}
                    placeholder="Recipient / Label Name"
                    className="col-span-5 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={s.roleLabel}
                    onChange={(e) => {
                      const next = [...splits];
                      next[idx] = { ...s, roleLabel: e.target.value };
                      setSplits(next);
                    }}
                    placeholder="Role (e.g. Lyricist)"
                    className="col-span-4 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={s.sharePercent}
                    onChange={(e) => {
                      const next = [...splits];
                      next[idx] = { ...s, sharePercent: Number(e.target.value) };
                      setSplits(next);
                    }}
                    className="col-span-2 rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-1.5 text-xs text-white text-center"
                  />
                  <button
                    type="button"
                    disabled={splits.length <= 1}
                    onClick={() => setSplits(splits.filter((_, i) => i !== idx))}
                    className="col-span-1 text-zinc-500 hover:text-rose-400 disabled:opacity-30 flex justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5 accent-violet-500"
            />
            <span>
              I confirm this track is original, holds commercial usage rights, and does not impersonate any real person&apos;s voice or likeness without written consent.
            </span>
          </label>

          {uploadErr && <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">{uploadErr}</div>}
          {uploadMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {uploadMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={uploading}
            className="w-full md:w-auto px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-sm transition cursor-pointer"
          >
            {uploading
              ? ar
                ? 'جاري المعالجة واستخراج صوت السيارة...'
                : 'Processing & Extracting Car-Mode Audio...'
              : ar
              ? 'نشر الإصدار على المنصة'
              : 'Publish to Platform'}
          </button>
        </form>
        )}

        {/* Roster Artists Grid + Add New Persona / Label */}
        {studioTab === 'roster' && (
        <div className="lg:col-span-3 grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Existing Artists / Label Roster Cards */}
          <div className="lg:col-span-2 rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-400" />
                {ar ? 'صفحات الفنانين تحت الليبل والمنصة' : 'Artist Pages & Label Roster'}
              </h2>
              <span className="text-xs text-zinc-400">
                {artists.length} {ar ? 'صفحة نشطة' : 'active pages'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {artists.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-12 h-12 rounded-xl bg-gradient-to-br ${a.avatarGradient} shrink-0 flex items-center justify-center`}
                    >
                      {a.accountType === 'ai_label' ? (
                        <Building2 className="w-5 h-5 text-white" />
                      ) : (
                        <Sparkles className="w-5 h-5 text-white" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-white truncate">{a.name}</div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {a.handle} • {a.accountType === 'ai_label' ? (ar ? 'شركة إنتاج' : 'Record Label') : a.genre}
                      </div>
                      <div className="text-[11px] text-emerald-400 mt-1">
                        {a.followers.toLocaleString()} {ar ? 'متابع' : 'followers'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {a.accountType !== 'ai_label' && (
                      <button
                        type="button"
                        onClick={() => {
                          setArtistId(a.id);
                          setStudioTab('upload');
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition cursor-pointer"
                      >
                        {ar ? 'رفع محتوى للفنان' : 'Upload for Artist'}
                      </button>
                    )}
                    {onOpenArtistPage && (
                      <button
                        type="button"
                        onClick={() => onOpenArtistPage(a.id)}
                        className="flex-1 py-2 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold transition cursor-pointer"
                      >
                        {ar ? 'فتح صفحة الفنان' : 'Open Public Page'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCreateArtist}
            className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4 flex flex-col justify-between"
          >
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Plus className="w-5 h-5 text-emerald-400" />
              <h2 className="text-lg font-bold text-white">
                {ar ? 'إضافة فنان أو شركة إنتاج' : 'New Persona or Label'}
              </h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Account Type</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewType('ai_persona')}
                  className={`p-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    newType === 'ai_persona'
                      ? 'bg-violet-600/20 border-violet-500 text-violet-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" /> AI Persona
                </button>
                <button
                  type="button"
                  onClick={() => setNewType('ai_label')}
                  className={`p-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    newType === 'ai_label'
                      ? 'bg-violet-600/20 border-violet-500 text-violet-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" /> Label / Co.
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Display Name *</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Zayd Synth AI"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Primary Genre</label>
              <input
                type="text"
                value={newGenre}
                onChange={(e) => setNewGenre(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Short Bio</label>
              <textarea
                rows={3}
                value={newBio}
                onChange={(e) => setNewBio(e.target.value)}
                placeholder="Describe this AI artist or label..."
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500 resize-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={creatingArtist}
            className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-sm transition cursor-pointer"
          >
            {creatingArtist ? (ar ? 'جاري الإنشاء...' : 'Creating...') : ar ? 'إنشاء البروفايل' : 'Create Profile'}
          </button>
        </form>
        </div>
        )}
      </div>
      )}

      {/* TAB 5: SERIES (SEASONS & EPISODES) + TAKS PUBLISHER */}
      {studioTab === 'series_taks' && <StudioSeriesTaksManager lang={lang} artists={artists} />}

      {/* TAB 6: VERTEX AI DIRECTOR BRAIN (LYRIA MUSIC + GEMINI MULTIMODAL + VOICE-TO-TEXT) */}
      {studioTab === 'ai_director' && <StudioDirectorBrain lang={lang} artists={artists} />}

      {studioTab === 'auto_director' && <CinaDirector lang={lang} apiBase="/api/cina-director" />}
    </div>
  );
};
