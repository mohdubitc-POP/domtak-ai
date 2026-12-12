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
  Users,
  Fingerprint,
  MessageSquare,
  ExternalLink,
  Edit3
} from 'lucide-react';
import type { Artist, AuthUser, DashboardData, RoyaltySplit, Track } from '../types';
import { createArtist, fetchCreatorAnalytics, requestPayout, updateArtistBranding, uploadTrack } from '../api';
import type { Lang } from '../i18n';
import { StudioSeriesTaksManager } from './StudioSeriesTaksManager';
import { StudioDirectorBrain } from './StudioDirectorBrain';
import { CreatorFinanceSecurityHub } from './CreatorFinanceSecurityHub';
import { CinaDirector } from './CinaDirector';
import { CharacterLoraStudio } from './CharacterLoraStudio';
import { StudioContentCommentsHub } from './StudioContentCommentsHub';
import { StudioTeamBrandingHub } from './StudioTeamBrandingHub';
import { SmartCoverVisualizerStudio } from './SmartCoverVisualizerStudio';
import { DomTakSelect } from './DomTakSelect';

interface CreatorStudioProps {
  lang: Lang;
  currentUser?: AuthUser | null;
  artists: Artist[];
  dashboard: DashboardData | null;
  onTrackUploaded: (track: Track) => void;
  onArtistCreated: () => void;
  onOpenArtistPage?: (artistId: string) => void;
}

export const CreatorStudio: React.FC<CreatorStudioProps> = ({
  lang,
  currentUser,
  artists,
  dashboard,
  onTrackUploaded,
  onArtistCreated,
  onOpenArtistPage
}) => {
  const ar = lang === 'ar';
  const [studioTab, setStudioTab] = useState<'analytics' | 'wallet' | 'upload' | 'series_taks' | 'ai_director' | 'auto_director' | 'roster' | 'character_lora' | 'content_comments' | 'team_branding'>(
    currentUser?.role === 'label' ? 'roster' : 'ai_director'
  );
  const myStudio = currentUser?.artistId ? artists.find((a) => a.id === currentUser.artistId) || null : null;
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

  // Global Active Artist Switcher (syncs Analytics, Earnings/Wallet, Upload, Content, Channel Edit)
  const [activeStudioArtistId, setActiveStudioArtistId] = useState<string>('');
  const activeStudioArtist = artists.find((a) => a.id === activeStudioArtistId) || null;
  const isIndividualArtistView = Boolean(activeStudioArtist && activeStudioArtist.accountType !== 'ai_label');

  useEffect(() => {
    fetchCreatorAnalytics(activeStudioArtistId || undefined)
      .then(setAnalytics)
      .catch(() => {});
  }, [activeStudioArtistId, artists.length, dashboard?.totals.grandTotal]);

  // Upload Form State
  const [title, setTitle] = useState('');
  const [artistId, setArtistId] = useState(artists[0]?.id || '');
  const [artistAlbums, setArtistAlbums] = useState<
    { id: string; title: string; releaseType: string; upcCode: string; catalogNumber: string; tracks: { id: string; title: string; isrc: string; trackNumber: number }[] }[]
  >([]);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('');
  const [showNewAlbumForm, setShowNewAlbumForm] = useState(false);
  const [newAlbumTitle, setNewAlbumTitle] = useState('');
  const [newAlbumType, setNewAlbumType] = useState<'Album' | 'EP'>('Album');
  const [newAlbumUpc, setNewAlbumUpc] = useState('');
  const [creatingAlbum, setCreatingAlbum] = useState(false);

  const effectiveUploadArtistId = artistId || artists.find((a) => a.accountType !== 'ai_label')?.id || artists[0]?.id || '';
  const selectedUploadArtist = artists.find((a) => a.id === effectiveUploadArtistId) || null;

  const loadArtistAlbums = (targetArtistId: string) => {
    if (!targetArtistId) return;
    fetch(`/api/albums?artistId=${encodeURIComponent(targetArtistId)}`)
      .then((r) => (r.ok ? r.json() : { albums: [] }))
      .then((d) => setArtistAlbums(d.albums || []))
      .catch(() => setArtistAlbums([]));
  };

  useEffect(() => {
    loadArtistAlbums(effectiveUploadArtistId);
    setSelectedAlbumId('');
  }, [effectiveUploadArtistId]);

  const handleCreateAlbum = async () => {
    if (!newAlbumTitle.trim() || !effectiveUploadArtistId) return;
    setCreatingAlbum(true);
    try {
      const token = localStorage.getItem('domtak_token');
      const res = await fetch('/api/albums', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          artistId: effectiveUploadArtistId,
          title: newAlbumTitle.trim(),
          releaseType: newAlbumType,
          upcCode: newAlbumUpc.trim(),
          genre
        })
      });
      const data = await res.json();
      if (res.ok && data.album) {
        setArtistAlbums((prev) => [data.album, ...prev]);
        setSelectedAlbumId(data.album.id);
        setReleaseType(newAlbumType);
        setNewAlbumTitle('');
        setNewAlbumUpc('');
        setShowNewAlbumForm(false);
      }
    } finally {
      setCreatingAlbum(false);
    }
  };

  const handleSwitchStudioArtist = (nextId: string) => {
    setActiveStudioArtistId(nextId);
    const chosen = artists.find((a) => a.id === nextId) || null;
    if (nextId) {
      setArtistId(nextId);
      setPayoutArtistId(nextId);
    }
    // Standalone artists do NOT have Studio Roster — keep Taks (9:16) ALWAYS available!
    if (chosen && chosen.accountType !== 'ai_label' && studioTab === 'roster') {
      setStudioTab('analytics');
    }
  };
  const [genre, setGenre] = useState('Pop');
  const [category, setCategory] = useState('Music Video');
  const [releaseType, setReleaseType] = useState<'Single' | 'EP' | 'Album'>('Single');
  const [language, setLanguage] = useState('English');
  const [explicit, setExplicit] = useState(false);
  const [isrcMode, setIsrcMode] = useState<'none' | 'auto_domtak' | 'custom'>('none');
  const [isrc, setIsrc] = useState('');
  const [creditLyricist, setCreditLyricist] = useState('');
  const [creditComposer, setCreditComposer] = useState('');
  const [creditProducer, setCreditProducer] = useState('');
  const [creditAiDirector, setCreditAiDirector] = useState('');
  const [toolUsed, setToolUsed] = useState('Original Synthetic Pipeline');
  const [humanContribution, setHumanContribution] = useState('Lyrics & Mastering by Creator');
  const [licensePriceUsd, setLicensePriceUsd] = useState('29');
  const [rightsConfirmed, setRightsConfirmed] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setMediaPreviewUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(file);
    setMediaPreviewUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [file]);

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

  // Create Persona / Talent State
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'ai_persona' | 'ai_label' | 'human_artist'>('ai_persona');
  const [newCategory, setNewCategory] = useState<'singer' | 'dj' | 'comedian' | 'influencer'>('singer');
  const [newGenre, setNewGenre] = useState('Arabic Pop');
  const [newBio, setNewBio] = useState('');
  const [newYoutube, setNewYoutube] = useState('');
  const [newTiktok, setNewTiktok] = useState('');
  const [newInstagram, setNewInstagram] = useState('');
  const [newAvatarFile, setNewAvatarFile] = useState<File | null>(null);
  const [newBannerFile, setNewBannerFile] = useState<File | null>(null);
  const [creatingArtist, setCreatingArtist] = useState(false);
  const [brandingBusyId, setBrandingBusyId] = useState<string | null>(null);

  const handleQuickBrandingUpload = async (targetArtistId: string, kind: 'avatar' | 'banner', f: File | null) => {
    if (!f) return;
    setBrandingBusyId(targetArtistId);
    try {
      const fd = new FormData();
      fd.append(kind, f);
      await updateArtistBranding(targetArtistId, fd);
      onArtistCreated();
    } finally {
      setBrandingBusyId(null);
    }
  };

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
    if (selectedAlbumId) fd.append('albumId', selectedAlbumId);
    fd.append('language', language);
    fd.append('explicit', String(explicit));
    fd.append('isrcMode', isrcMode);
    if (isrcMode === 'custom') fd.append('isrc', isrc);
    const creditsPayload = [
      { role: 'lyricist', personName: creditLyricist.trim() },
      { role: 'composer', personName: creditComposer.trim() },
      { role: 'producer', personName: creditProducer.trim() },
      { role: 'ai_prompt_director', personName: creditAiDirector.trim() }
    ].filter((c) => c.personName);
    if (creditsPayload.length > 0) {
      fd.append('creditsJson', JSON.stringify(creditsPayload));
    }
    fd.append('toolUsed', toolUsed);
    fd.append('humanContribution', humanContribution);
    fd.append('licensePriceUsd', licensePriceUsd);
    fd.append('commercialRightsConfirmed', String(rightsConfirmed));
    fd.append('visibility', 'private');
    fd.append('splitsJson', JSON.stringify(splits));

    setUploading(true);
    try {
      const res = await uploadTrack(fd);
      setUploadMsg(
        ar
          ? 'تم رفع الإصدار بنجاح بحالة "خاص — قيد فحص IDENTAY والميثاق الأخلاقي". يمكنك معاينته ونشره للجمهور بعد اكتمال التحقق.'
          : 'Release uploaded as Private (Pending IDENTAY & Safety Verification). You can publish it publicly once checks pass.'
      );
      setTitle('');
      setIsrc('');
      setIsrcMode('none');
      setCreditLyricist('');
      setCreditComposer('');
      setCreditProducer('');
      setCreditAiDirector('');
      setFile(null);
      setCoverFile(null);
      setCoverPreview(null);
      setCoverMeta(null);
      loadArtistAlbums(effectiveUploadArtistId);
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
        handle: `@${newName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'creator'}`,
        accountType: newType,
        creatorCategory: newType === 'ai_label' ? 'studio' : newCategory,
        genre: newGenre,
        bio: newBio,
        socialLinks: {
          youtube: newYoutube.trim() || undefined,
          tiktok: newTiktok.trim() || undefined,
          instagram: newInstagram.trim() || undefined
        }
      });
      if (newAvatarFile || newBannerFile) {
        const bfd = new FormData();
        if (newAvatarFile) bfd.append('avatar', newAvatarFile);
        if (newBannerFile) bfd.append('banner', newBannerFile);
        await updateArtistBranding(res.artist.id, bfd);
      }
      setArtistId(res.artist.id);
      setNewName('');
      setNewBio('');
      setNewYoutube('');
      setNewTiktok('');
      setNewInstagram('');
      setNewAvatarFile(null);
      setNewBannerFile(null);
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
            {ar ? 'سحب أرباح عالمي محمي مباشرة عبر دُم تَك' : 'Protected Global Creator Payouts via DomTak'}
          </span>
        </div>
      </div>

      {/* GLOBAL STANDARD: Active Artist / Channel Switcher Bar (Syncs All Studio Tabs) */}
      <div
        dir={ar ? 'rtl' : 'ltr'}
        className="rounded-2xl bg-zinc-900/90 border border-violet-500/30 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-lg"
      >
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-cyan-600 overflow-hidden shrink-0 flex items-center justify-center border border-white/15">
            {activeStudioArtist?.avatarUrl ? (
              <img src={activeStudioArtist.avatarUrl} alt={activeStudioArtist.name} className="w-full h-full object-cover" />
            ) : (
              <Users className="w-5 h-5 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-violet-300">
              {ar ? 'الفنان / القناة النشطة في الاستوديو:' : 'Active Artist / Channel Workspace:'}
            </div>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <div className="min-w-[230px]">
                <DomTakSelect
                  dir={ar ? 'rtl' : 'ltr'}
                  value={activeStudioArtistId}
                  onChange={handleSwitchStudioArtist}
                  searchable
                  options={[
                    {
                      value: '',
                      label: ar
                        ? `كل فناني الاستوديو (${artists.filter((a) => a.accountType !== 'ai_label').length})`
                        : `All Studio Artists (${artists.filter((a) => a.accountType !== 'ai_label').length})`,
                      sublabel: ar ? 'إحصائيات وأرباح الاستوديو كاملة' : 'Combined studio stats & revenue'
                    },
                    ...artists.map((a) => ({
                      value: a.id,
                      label: a.name,
                      sublabel: `${a.handle}${a.accountType === 'ai_label' ? (ar ? ' • الاستوديو' : ' • Studio') : ''}`,
                      keywords: `${a.name} ${a.handle} ${a.genre}`
                    }))
                  ]}
                />
              </div>
              {activeStudioArtist && !activeStudioArtist.bannerUrl && (
                <button
                  type="button"
                  onClick={() => setStudioTab('team_branding')}
                  className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold hover:bg-amber-500/25 cursor-pointer"
                >
                  {ar ? 'بدون غلاف — اضغط لإضافة غلاف' : 'Missing Cover — Add Now'}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              if (activeStudioArtist) setArtistId(activeStudioArtist.id);
              setStudioTab('upload');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {activeStudioArtist
              ? ar
                ? `عمل جديد لـ ${activeStudioArtist.name}`
                : `New Release for ${activeStudioArtist.name}`
              : ar
              ? 'رفع عمل جديد'
              : 'New Release'}
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('team_branding')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-bold transition cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-cyan-400" />
            {ar ? 'تعديل الصفحة والغلاف' : 'Edit Profile & Cover'}
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('content_comments')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-bold transition cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
            {ar ? 'أعماله وتعليقاته' : 'Content & Comments'}
          </button>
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
          {isIndividualArtistView
            ? ar
              ? 'التَكات (9:16)'
              : 'Taks (9:16)'
            : ar
            ? 'المسلسلات وتَكّات'
            : 'Series & Taks'}
        </button>
        {!isIndividualArtistView && (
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
            {ar ? 'الفنانون والروستر والتوثيق' : 'Roster & IDENTAY'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setStudioTab('character_lora')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'character_lora'
              ? 'border-cyan-400 text-white bg-gradient-to-r from-violet-600/20 to-cyan-600/20'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <Fingerprint className="w-4 h-4 text-cyan-400" />
          {ar ? 'تثبيت الشخصية (سينا ستوديو)' : 'Character Identity (CINA Studio)'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('content_comments')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'content_comments'
              ? 'border-emerald-400 text-white bg-gradient-to-r from-emerald-600/20 to-cyan-600/20'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <MessageSquare className="w-4 h-4 text-emerald-400" />
          {ar ? 'محتواي والتعليقات وAPI' : 'Content, Comments & API'}
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('team_branding')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
            studioTab === 'team_branding'
              ? 'border-violet-400 text-white bg-zinc-900/70'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-violet-400" />
          {ar ? 'تخصيص القناة والفريق والنسبة' : 'Channel, Team & Tier'}
        </button>
      </div>

      {/* CHANNEL CUSTOMIZATION + STUDIO TEAM + 40%-60% TIER TRACKER & CSV */}
      {studioTab === 'team_branding' && (
        <StudioTeamBrandingHub
          lang={lang}
          artists={artists}
          activeArtistId={activeStudioArtistId}
          totalMonthlyPlays={
            analytics ? analytics.byMode.video + analytics.byMode.audio + analytics.byMode.car_mode : 0
          }
          onUpdated={onArtistCreated}
        />
      )}

      {/* CONTENT MANAGER + THREADED COMMENTS + EXTERNAL CREATOR API */}
      {studioTab === 'content_comments' && (
        <StudioContentCommentsHub
          lang={lang}
          artists={artists}
          activeArtistId={activeStudioArtistId}
          onRefreshAll={onArtistCreated}
        />
      )}

      {/* CHARACTER PASSPORT & LORA TRAINING STUDIO (3 ENTRY PATHS) */}
      {studioTab === 'character_lora' && (
        <CharacterLoraStudio lang={lang} artists={artists} onArtistUpdated={onArtistCreated} />
      )}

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
      {studioTab === 'wallet' && (() => {
        const scopedEarnings = activeStudioArtist
          ? {
              grandTotal:
                (activeStudioArtist.earnings.fanPoweredRoyalties || 0) +
                (activeStudioArtist.earnings.syncLicenses || 0) +
                (activeStudioArtist.earnings.tips || 0),
              fanPoweredRoyalties: activeStudioArtist.earnings.fanPoweredRoyalties || 0,
              syncLicenses: activeStudioArtist.earnings.syncLicenses || 0,
              tips: activeStudioArtist.earnings.tips || 0,
              availableToWithdraw: activeStudioArtist.earnings.availableToWithdraw ?? 0
            }
          : dashboard?.totals || {
              grandTotal: 0,
              fanPoweredRoyalties: 0,
              syncLicenses: 0,
              tips: 0,
              availableToWithdraw: 0
            };
        const scopedTransactions = dashboard
          ? activeStudioArtist
            ? dashboard.recentTransactions.filter((tx) => tx.artistId === activeStudioArtist.id)
            : dashboard.recentTransactions
          : [];

        return (
        <div className="space-y-6">
        {activeStudioArtist && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs font-bold text-emerald-200 flex items-center justify-between gap-2">
            <span>
              {ar
                ? `عرض الأرباح والضرائب والسحوبات الخاصة بالفنان: ${activeStudioArtist.name}`
                : `Showing Earnings, Tax & Payouts exclusively for: ${activeStudioArtist.name}`}
            </span>
            <button
              type="button"
              onClick={() => handleSwitchStudioArtist('')}
              className="underline text-emerald-300 hover:text-white cursor-pointer"
            >
              {ar ? 'عرض الاستوديو كامل' : 'View Full Studio'}
            </button>
          </div>
        )}
        <CreatorFinanceSecurityHub lang={lang} />
        {dashboard && (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{activeStudioArtist ? (ar ? `إجمالي أرباح ${activeStudioArtist.name}` : `${activeStudioArtist.name} Revenue`) : (ar ? 'إجمالي أرباح الاستوديو' : 'Total Studio Revenue')}</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${scopedEarnings.grandTotal.toLocaleString()}</div>
            <div className="text-xs text-emerald-400 mt-1">{ar ? 'أرباح مباشرة عبر الويب' : 'Direct Web Payouts'}</div>
          </div>

          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{ar ? 'عوائد الاستماع العادلة' : 'Fan-Powered Royalties'}</span>
              <TrendingUp className="w-4 h-4 text-violet-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${scopedEarnings.fanPoweredRoyalties.toLocaleString()}</div>
            <div className="text-xs text-zinc-400 mt-1">{ar ? 'نظام توزيع موجه لمعجبيك' : 'User-centric stream pool'}</div>
          </div>

          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{ar ? 'التراخيص التجارية' : 'Commercial Sync Licenses'}</span>
              <FileCheck2 className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${scopedEarnings.syncLicenses.toLocaleString()}</div>
            <div className="text-xs text-zinc-400 mt-1">{ar ? 'فيديو، ألعاب، وإعلانات' : 'Video, Games & Ad Licensing'}</div>
          </div>

          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-5">
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>{ar ? 'الدعم المباشر من الجمهور' : 'Direct Fan Tips'}</span>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">${scopedEarnings.tips.toLocaleString()}</div>
            <div className="text-xs text-zinc-400 mt-1">{ar ? '90% مباشرة لصانع المحتوى' : '90% straight to creator'}</div>
          </div>
        </div>

      {/* Creator Payout Request */}
      <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold text-white">
              {ar ? 'سحب أرباح الفنانين وشركات الإنتاج' : 'Creator & Studio Payouts'}
            </h3>
          </div>
          <span className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full font-semibold">
            {ar ? 'الرصيد المتاح للسحب:' : 'Available Pool:'} ${scopedEarnings.availableToWithdraw.toLocaleString()}
          </span>
        </div>
        <form onSubmit={handlePayoutSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">{ar ? 'حساب الفنان / الاستوديو' : 'Artist / Studio Account'}</label>
            <DomTakSelect
              dir={ar ? 'rtl' : 'ltr'}
              value={payoutArtistId || artists[0]?.id || ''}
              onChange={setPayoutArtistId}
              searchable
              options={artists.map((a) => ({
                value: a.id,
                label: `${a.name} ($${(a.earnings.availableToWithdraw ?? 0).toFixed(2)})`,
                sublabel: a.handle
              }))}
            />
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
            <DomTakSelect
              dir={ar ? 'rtl' : 'ltr'}
              value={payoutMethod}
              onChange={setPayoutMethod}
              options={[
                { value: 'Direct Bank Payout', label: ar ? 'تحويل بنكي مباشر (IBAN / ACH)' : 'Direct Bank Payout (IBAN / ACH)' },
                { value: 'Payoneer Global', label: 'Payoneer Global' },
                { value: 'Bank Wire (SWIFT)', label: ar ? 'حوالة بنكية دولية (SWIFT)' : 'Bank Wire (SWIFT)' }
              ]}
            />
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
      {scopedTransactions.length > 0 && (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6">
          <h3 className="text-base font-bold text-white mb-4">
            {activeStudioArtist
              ? ar
                ? `سجل معاملات وأرباح: ${activeStudioArtist.name}`
                : `Monetization Ledger — ${activeStudioArtist.name}`
              : ar
              ? 'سجل المعاملات والأرباح الأخيرة'
              : 'Recent Platform Monetization Ledger'}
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
                {scopedTransactions.map((tx) => (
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
        );
      })()}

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

          {/* Clear Active Artist Target Selector right at the top of Upload */}
          <div className="rounded-xl bg-violet-500/10 border border-violet-500/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-violet-300 shrink-0" />
              <span className="text-xs font-bold text-white">
                {ar ? 'هذا العمل سيُنشر باسم الفنان:' : 'Publishing this release under Artist:'}
              </span>
            </div>
            <div className="sm:w-72">
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={artistId || artists.find((a) => a.accountType !== 'ai_label')?.id || artists[0]?.id || ''}
                onChange={(val) => {
                  setArtistId(val);
                  setActiveStudioArtistId(val);
                }}
                searchable
                options={artists
                  .filter((a) => a.accountType !== 'ai_label')
                  .map((a) => ({
                    value: a.id,
                    label: a.name,
                    sublabel: a.handle,
                    keywords: `${a.name} ${a.handle}`
                  }))}
              />
            </div>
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
              <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> {ar ? 'توثيق الأصول على IDENTAY.com' : 'IDENTAY.com Asset Certification'}
              </div>
              <p className="text-zinc-400 leading-relaxed">
                {ar
                  ? 'كل أغنية، صوت، أو فيديو ترفعه على دُم تَك يجب توثيق ملكيته على IDENTAY.com (مع ربط حساب المبدع أو الاستوديو).'
                  : 'Every song, voice/audio stem, or video uploaded to DomTak must be certified on IDENTAY.com under your linked Creator or Studio account.'}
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
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {ar ? 'الفنان *' : 'Artist / AI Persona *'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={artistId || artists.find((a) => a.accountType !== 'ai_label')?.id || artists[0]?.id || ''}
                onChange={(val) => {
                  setArtistId(val);
                  setActiveStudioArtistId(val);
                }}
                searchable
                options={artists
                  .filter((a) => a.accountType !== 'ai_label')
                  .map((a) => ({
                    value: a.id,
                    label: a.name,
                    sublabel: a.handle,
                    keywords: `${a.name} ${a.handle}`
                  }))}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {ar ? 'تصنيف المحتوى (Category) *' : 'Content Category *'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={category}
                onChange={setCategory}
                options={(() => {
                  const cat = selectedUploadArtist?.creatorCategory || 'singer';
                  const isStudioAccount = selectedUploadArtist?.accountType === 'ai_label';
                  const musicOpts = [
                    { value: 'Official Audio', label: ar ? 'أغنية رسمية (Official Audio)' : 'Official Audio' },
                    { value: 'Music Video', label: ar ? 'فيديو كليب (Music Video)' : 'Music Video' },
                    { value: 'Virtual Live', label: ar ? 'حفلة افتراضية (Virtual Live)' : 'Virtual Live Concert' },
                    { value: 'Beats & Soundtrack', label: ar ? 'بيتس وموسيقى تصويرية' : 'Beats & Soundtrack' }
                  ];
                  if (!isStudioAccount && (cat === 'singer' || cat === 'dj')) {
                    return cat === 'dj'
                      ? [
                          { value: 'DJ Set & Remix', label: ar ? 'ريمكس / ميكس DJ (DJ Set & Remix)' : 'DJ Set & Remix' },
                          ...musicOpts
                        ]
                      : musicOpts;
                  }
                  if (!isStudioAccount && cat === 'comedian') {
                    return [
                      { value: 'AI Comedy Sketches', label: ar ? 'سكيتشات كوميدية (Comedy Sketches)' : 'AI Comedy Sketches' },
                      { value: 'Podcast & Talk', label: ar ? 'بودكاست وحوارات (Podcast & Talk)' : 'Podcast & Talk' },
                      { value: 'Music Video', label: ar ? 'فيديو كليب (Music Video)' : 'Music Video' }
                    ];
                  }
                  return [
                    ...musicOpts,
                    { value: 'AI Comedy Sketches', label: ar ? 'سكيتشات كوميدية (Comedy Sketches)' : 'AI Comedy Sketches' },
                    { value: 'AI Documentary', label: ar ? 'وثائقيات AI (AI Documentary)' : 'AI Documentary' },
                    { value: 'AI Short Film', label: ar ? 'فيلم AI قصير (AI Short Film)' : 'AI Short Film' },
                    { value: 'Podcast & Talk', label: ar ? 'بودكاست وحوارات (Podcast & Talk)' : 'Podcast & Talk' },
                    { value: 'AI Kids & Animation', label: ar ? 'أطفال وقصص (AI Kids)' : 'AI Kids & Animation' }
                  ];
                })()}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{ar ? 'النوع الموسيقي (Genre)' : 'Genre'}</label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={genre}
                onChange={setGenre}
                options={[
                  { value: 'Pop', label: ar ? 'بوب (Pop)' : 'Pop' },
                  { value: 'Arabic Electronic', label: ar ? 'إلكتروني عربي (Arabic Electronic)' : 'Arabic Electronic' },
                  { value: 'Lo-Fi / Chill', label: ar ? 'لوفاي وهادئ (Lo-Fi / Chill)' : 'Lo-Fi / Chill' },
                  { value: 'Pop / Vocal AI', label: ar ? 'غنائي حديث (Pop / Vocal AI)' : 'Pop / Vocal AI' },
                  { value: 'Hip-Hop / Trap', label: ar ? 'هيب هوب وتراب (Hip-Hop / Trap)' : 'Hip-Hop / Trap' },
                  { value: 'Cinematic', label: ar ? 'سينمائي وموسيقى تصويرية (Cinematic)' : 'Cinematic' }
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{ar ? 'نوع الإصدار' : 'Release Type'}</label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={releaseType}
                onChange={(val) => setReleaseType(val as 'Single' | 'EP' | 'Album')}
                options={[
                  { value: 'Single', label: ar ? 'أغنية منفردة (Single)' : 'Single' },
                  { value: 'EP', label: ar ? 'ميني ألبوم (EP)' : 'EP' },
                  { value: 'Album', label: ar ? 'ألبوم كامل (Album)' : 'Album' }
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{ar ? 'اللغة الأساسية' : 'Primary Language'}</label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={language}
                onChange={setLanguage}
                options={[
                  { value: 'Arabic', label: ar ? 'العربية (Arabic)' : 'Arabic' },
                  { value: 'English', label: ar ? 'الإنجليزية (English)' : 'English' },
                  { value: 'Instrumental', label: ar ? 'موسيقى فقط (Instrumental)' : 'Instrumental' },
                  { value: 'French', label: ar ? 'الفرنسية (French)' : 'French' },
                  { value: 'Spanish', label: ar ? 'الإسبانية (Spanish)' : 'Spanish' },
                  { value: 'Multi-Language', label: ar ? 'متعدد اللغات (Multi-Language)' : 'Multi-Language' }
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {ar ? 'كود ISRC (اختياري — التوثيق الأساسي يتم عبر IDENTAY.com)' : 'ISRC Code (Optional — IDENTAY.com is primary proof)'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={isrcMode}
                onChange={(v) => setIsrcMode(v as 'none' | 'auto_domtak' | 'custom')}
                options={[
                  {
                    value: 'none',
                    label: ar ? 'بدون كود ISRC (توثيق IDENTAY فقط)' : 'No ISRC (IDENTAY Certification Only)'
                  },
                  {
                    value: 'auto_domtak',
                    label: ar ? 'إصدار كود ISRC رسمي من دُم تَك (QT-B2A)' : 'Issue Official DomTak ISRC (QT-B2A)'
                  },
                  {
                    value: 'custom',
                    label: ar ? 'إدخال كود ISRC خاص بي (ISO 3901)' : 'Enter My Own ISRC (ISO 3901)'
                  }
                ]}
              />
              {isrcMode === 'custom' && (
                <input
                  type="text"
                  value={isrc}
                  onChange={(e) => setIsrc(e.target.value)}
                  placeholder="QT-B2A-26-00001"
                  className="mt-2 w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-violet-500"
                />
              )}
            </div>

            {/* Global Standard Music Credits (Lyricist, Composer, Producer/Arranger, AI Creative Director) */}
            <div className="md:col-span-2 rounded-xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3">
              <div className="text-xs font-extrabold text-white">
                {ar ? 'طاقم العمل والاعتمادات الفنية (Credits — اختياري)' : 'Song Credits & Contributors (Optional)'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'كاتب الكلمات (Lyricist)' : 'Lyricist / Writer'}</label>
                  <input
                    type="text"
                    value={creditLyricist}
                    onChange={(e) => setCreditLyricist(e.target.value)}
                    placeholder={ar ? 'اسم كاتب الكلمات...' : 'Writer name...'}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'الملحّن (Composer)' : 'Composer'}</label>
                  <input
                    type="text"
                    value={creditComposer}
                    onChange={(e) => setCreditComposer(e.target.value)}
                    placeholder={ar ? 'اسم الملحّن...' : 'Composer name...'}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'الموزّع / المنتج (Producer)' : 'Producer / Arranger'}</label>
                  <input
                    type="text"
                    value={creditProducer}
                    onChange={(e) => setCreditProducer(e.target.value)}
                    placeholder={ar ? 'اسم الموزّع أو المنتج...' : 'Producer name...'}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'الإخراج الإبداعي AI' : 'AI Creative Director'}</label>
                  <input
                    type="text"
                    value={creditAiDirector}
                    onChange={(e) => setCreditAiDirector(e.target.value)}
                    placeholder={ar ? 'اسم المشرف الفني...' : 'Creative director...'}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            {/* Global DDEX / IFPI Standard: Album / EP Container (UPC at Album Level + Unique ISRC per Track) */}
            <div className="md:col-span-2 rounded-xl bg-zinc-950/90 border border-cyan-500/30 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-white">
                    {ar
                      ? `الألبوم / الميني ألبوم (اختياري — للفنان ${selectedUploadArtist?.name || ''})`
                      : `Album / EP Release (Optional — for ${selectedUploadArtist?.name || ''})`}
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {ar
                      ? 'المعيار العالمي (IFPI/DDEX): الألبوم يحمل كود UPC خاص به، وكل أغنية أو فيديو تحته يحصل تلقائياً على كود ISRC فريد من بادئة QTB2A.'
                      : 'Global IFPI/DDEX Standard: The Album carries its own UPC code, and every track/video inside automatically receives its own unique QTB2A ISRC.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewAlbumForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-200 text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showNewAlbumForm
                    ? ar
                      ? 'إغلاق'
                      : 'Cancel'
                    : ar
                    ? 'إنشاء ألبوم جديد'
                    : 'Create New Album'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <DomTakSelect
                  dir={ar ? 'rtl' : 'ltr'}
                  value={selectedAlbumId}
                  onChange={(val) => {
                    setSelectedAlbumId(val);
                    if (val) {
                      const found = artistAlbums.find((a) => a.id === val);
                      if (found && (found.releaseType === 'Album' || found.releaseType === 'EP')) {
                        setReleaseType(found.releaseType);
                      }
                    }
                  }}
                  options={[
                    {
                      value: '',
                      label: ar ? 'إصدار منفرد (بدون ألبوم — Single)' : 'Standalone Single (No Album)'
                    },
                    ...artistAlbums.map((alb) => ({
                      value: alb.id,
                      label: `${alb.title} (${alb.releaseType})`,
                      sublabel: `UPC: ${alb.upcCode} • ${alb.tracks.length} ${ar ? 'أغاني' : 'tracks'}`
                    }))
                  ]}
                />

                {selectedAlbumId && (() => {
                  const activeAlb = artistAlbums.find((a) => a.id === selectedAlbumId);
                  if (!activeAlb) return null;
                  return (
                    <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2 text-[11px] flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">{activeAlb.title}</div>
                        <div className="text-zinc-400 font-mono text-[10px]">
                          UPC: {activeAlb.upcCode} • {activeAlb.catalogNumber}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 font-bold">
                        {ar ? `الأغنية #${activeAlb.tracks.length + 1}` : `Track #${activeAlb.tracks.length + 1}`}
                      </span>
                    </div>
                  );
                })()}
              </div>

              {showNewAlbumForm && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2 border-t border-zinc-800 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'اسم الألبوم الجديد *' : 'New Album Title *'}</label>
                    <input
                      type="text"
                      value={newAlbumTitle}
                      onChange={(e) => setNewAlbumTitle(e.target.value)}
                      placeholder={ar ? 'مثال: ألبوم ليالي النيون 2026' : 'e.g. Neon Nights 2026'}
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'النوع' : 'Type'}</label>
                    <DomTakSelect
                      dir={ar ? 'rtl' : 'ltr'}
                      value={newAlbumType}
                      onChange={(v) => setNewAlbumType(v as 'Album' | 'EP')}
                      options={[
                        { value: 'Album', label: ar ? 'ألبوم كامل (Album)' : 'Album' },
                        { value: 'EP', label: ar ? 'ميني ألبوم (EP)' : 'EP' }
                      ]}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={creatingAlbum || !newAlbumTitle.trim()}
                    onClick={handleCreateAlbum}
                    className="py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                  >
                    {creatingAlbum ? (ar ? 'جاري الإنشاء...' : 'Creating...') : ar ? 'حفظ الألبوم' : 'Save Album'}
                  </button>
                </div>
              )}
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

          {/* File Dropzone + Instant Local Preview */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-zinc-400">
              {ar
                ? 'ملف الأغنية (MP3 / WAV / FLAC) أو الفيديو الكامل (MP4 / MOV) — يُستخرج صوت السيارة تلقائياً:'
                : 'Audio (MP3/WAV) or Full Video (MP4/MOV) — Video auto-extracts Car Mode Audio!'}
            </label>
            <input
              type="file"
              accept="audio/*,video/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-xl bg-zinc-950 border border-dashed border-zinc-700 p-4 text-sm text-zinc-300 file:mr-4 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-violet-600 file:text-white file:text-xs file:font-semibold hover:file:bg-violet-500 cursor-pointer"
            />
            {file && mediaPreviewUrl && (
              <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 space-y-2">
                <div className="text-[11px] font-bold text-zinc-300 flex items-center justify-between gap-2">
                  <span>{ar ? `معاينة الملف المرفوع: ${file.name}` : `Uploaded Media Preview: ${file.name}`}</span>
                  <span className="text-zinc-500">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                </div>
                {file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name) ? (
                  <video src={mediaPreviewUrl} controls className="w-full max-w-lg rounded-lg bg-black aspect-video" />
                ) : (
                  <audio src={mediaPreviewUrl} controls className="w-full" />
                )}
              </div>
            )}
          </div>

          {/* Optional Smart Cover & Animated Beat-Equalizer Studio (Placed BELOW media upload & preview!) */}
          <SmartCoverVisualizerStudio
            lang={lang}
            audioFile={file}
            coverFile={coverFile}
            coverPreview={coverPreview}
            onGeneratedCover={(url, coverAsFile) => {
              setCoverFile(coverAsFile);
              setCoverPreview(url);
              setCoverMeta({
                width: 1280,
                height: 704,
                valid: true,
                message: ar
                  ? 'تم توليد الكفر بنجاح عبر استوديو دُم تَك الذكي وإرفاقه جاهزاً للنشر.'
                  : 'AI Cover generated via DomTak Smart Studio and attached ready for publishing.'
              });
            }}
            onRenderedVisualizerVideo={(_vidUrl, vidAsFile) => {
              setFile(vidAsFile);
              setCategory('Music Video');
            }}
          />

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

        {/* Roster Artists Grid + Studio Branding + Add New Talent */}
        {studioTab === 'roster' && (
        <div className="lg:col-span-3 space-y-6">
          {/* My Studio / Company Branding Card (Logo + 16:9 Banner + Series/Seasons Shortcut) */}
          {myStudio && (
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 overflow-hidden">
              <div className="relative h-36 md:h-44 bg-gradient-to-r from-violet-950 via-zinc-900 to-cyan-950 overflow-hidden">
                {myStudio.bannerUrl && (
                  <img src={myStudio.bannerUrl} alt={myStudio.name} className="w-full h-full object-cover" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-zinc-950/30 to-transparent" />
                <label className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-black/70 hover:bg-black/90 border border-white/15 text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                  {brandingBusyId === myStudio.id ? '...' : (ar ? 'رفع غلاف الاستوديو (16:9)' : 'Upload Studio Banner')}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleQuickBrandingUpload(myStudio.id, 'banner', e.target.files?.[0] || null)} />
                </label>
              </div>
              <div className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 -mt-10 relative z-10">
                <div className="flex items-center gap-4">
                  <label className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 border-4 border-zinc-950 overflow-hidden flex items-center justify-center shadow-xl cursor-pointer group shrink-0">
                    {myStudio.avatarUrl ? (
                      <img src={myStudio.avatarUrl} alt={myStudio.name} className="w-full h-full object-cover" />
                    ) : (
                      <Building2 className="w-8 h-8 text-white" />
                    )}
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] font-bold text-white transition">
                      {ar ? 'لوجو' : 'Logo'}
                    </div>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleQuickBrandingUpload(myStudio.id, 'avatar', e.target.files?.[0] || null)} />
                  </label>
                  <div className="pt-4 sm:pt-6">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-extrabold text-white">{myStudio.name}</h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300">
                        {ar ? 'استوديو / شركة إنتاج' : 'Production Studio'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">{myStudio.handle} • {myStudio.bio}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-6">
                  <button
                    type="button"
                    onClick={() => setStudioTab('series_taks')}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:opacity-95 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" />
                    {ar ? '+ مسلسلات ومواسم الاستوديو' : '+ Studio Series & Seasons'}
                  </button>
                  {onOpenArtistPage && (
                    <button
                      type="button"
                      onClick={() => onOpenArtistPage(myStudio.id)}
                      className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold cursor-pointer"
                    >
                      {ar ? 'عرض صفحة الشركة' : 'View Studio Page'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Existing Artists / Talents Roster Cards */}
          <div className="lg:col-span-2 rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-400" />
                {ar ? 'فنّانو الاستوديو (صفحات مستقلة)' : 'Studio Talents & Standalone Creators'}
              </h2>
              <span className="text-xs text-zinc-400">
                {artists.filter((a) => a.accountType !== 'ai_label').length} {ar ? 'فنان نشط' : 'active talents'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {artists.filter((a) => a.accountType !== 'ai_label').map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative h-20 bg-gradient-to-r from-zinc-900 to-violet-950/60 overflow-hidden">
                    {a.bannerUrl && <img src={a.bannerUrl} alt={a.name} className="w-full h-full object-cover" />}
                    <label className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-black/70 hover:bg-black/90 text-[10px] font-semibold text-zinc-200 cursor-pointer">
                      {ar ? 'غلاف' : 'Cover'}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleQuickBrandingUpload(a.id, 'banner', e.target.files?.[0] || null)} />
                    </label>
                  </div>
                  <div className="p-4 flex flex-col justify-between gap-3 flex-1">
                    <div className="flex items-start gap-3 -mt-8 relative z-10">
                      <label className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${a.avatarGradient} border-2 border-zinc-950 shrink-0 flex items-center justify-center overflow-hidden cursor-pointer shadow-lg`}>
                        {a.avatarUrl ? (
                          <img src={a.avatarUrl} alt={a.name} className="w-full h-full object-cover" />
                        ) : (
                          <Sparkles className="w-5 h-5 text-white" />
                        )}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleQuickBrandingUpload(a.id, 'avatar', e.target.files?.[0] || null)} />
                      </label>
                      <div className="min-w-0 pt-4">
                        <div className="font-bold text-sm text-white truncate">{a.name}</div>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300">
                            {a.creatorCategory === 'comedian'
                              ? (ar ? 'ستاند أب كوميدي' : 'Stand-up Comedian')
                              : a.creatorCategory === 'influencer'
                              ? (ar ? 'مؤثر' : 'Influencer')
                              : (ar ? 'مغني' : 'Singer')}
                          </span>
                          <span className="text-[11px] text-zinc-400 truncate">{a.handle}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          handleSwitchStudioArtist(a.id);
                          setStudioTab('content_comments');
                        }}
                        className="flex-1 py-2 px-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        {ar ? 'إدارة الأعمال' : 'Manage'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleSwitchStudioArtist(a.id);
                          setStudioTab('upload');
                        }}
                        className="flex-1 py-2 px-2.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        {ar ? '+ عمل جديد' : '+ Release'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleSwitchStudioArtist(a.id);
                          setStudioTab('team_branding');
                        }}
                        className="py-2 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                        title={ar ? 'تعديل صفحة وغلاف الفنان' : 'Edit Artist Profile & Cover'}
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                        {ar ? 'تعديل' : 'Edit'}
                      </button>
                      {onOpenArtistPage && (
                        <button
                          type="button"
                          onClick={() => onOpenArtistPage(a.id)}
                          className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-white transition cursor-pointer"
                          title={ar ? 'معاينة الصفحة العامة للجمهور' : 'Preview Public Artist Page'}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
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
                {ar ? 'إضافة فنان مستقل جديد' : 'Add Standalone Creator'}
              </h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {ar ? 'تصنيف الفنان *' : 'Creator Type *'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  ['singer', ar ? 'مغني' : 'Singer'],
                  ['dj', ar ? 'DJ / منتج' : 'DJ / Producer'],
                  ['comedian', ar ? 'ستاند أب' : 'Comedian'],
                  ['influencer', ar ? 'مؤثر' : 'Influencer']
                ] as const).map(([catKey, catLabel]) => (
                  <button
                    key={catKey}
                    type="button"
                    onClick={() => { setNewType('ai_persona'); setNewCategory(catKey); }}
                    className={`p-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                      newCategory === catKey
                        ? 'bg-violet-600/25 border-violet-500 text-violet-200'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {catLabel}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{ar ? 'اسم الفنان *' : 'Creator Name *'}</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={ar ? 'مثال: زيد — فنان دُم تَك' : 'e.g. Zaid AI'}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="rounded-xl bg-zinc-950 border border-zinc-800 hover:border-violet-500/60 p-2.5 text-center text-[11px] text-zinc-300 cursor-pointer">
                <ImageIcon className="w-4 h-4 mx-auto mb-1 text-violet-400" />
                {newAvatarFile ? newAvatarFile.name.slice(0, 14) : (ar ? 'صورة / لوجو' : 'Avatar / Logo')}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setNewAvatarFile(e.target.files?.[0] || null)} />
              </label>
              <label className="rounded-xl bg-zinc-950 border border-zinc-800 hover:border-cyan-500/60 p-2.5 text-center text-[11px] text-zinc-300 cursor-pointer">
                <ImageIcon className="w-4 h-4 mx-auto mb-1 text-cyan-400" />
                {newBannerFile ? newBannerFile.name.slice(0, 14) : (ar ? 'غلاف القناة' : 'Channel Cover')}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setNewBannerFile(e.target.files?.[0] || null)} />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{ar ? 'التصنيف الفني / النوع' : 'Primary Genre'}</label>
              <input
                type="text"
                value={newGenre}
                onChange={(e) => setNewGenre(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <input type="url" value={newYoutube} onChange={(e) => setNewYoutube(e.target.value)} placeholder="YouTube URL" className="rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-[11px] text-white" />
              <input type="url" value={newTiktok} onChange={(e) => setNewTiktok(e.target.value)} placeholder="TikTok URL" className="rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-[11px] text-white" />
              <input type="url" value={newInstagram} onChange={(e) => setNewInstagram(e.target.value)} placeholder="Reels / IG" className="rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-[11px] text-white" />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{ar ? 'نبذة مختصرة' : 'Short Bio'}</label>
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
        </div>
        )}
      </div>
      )}

      {/* TAB 5: SERIES (SEASONS & EPISODES) + TAKS PUBLISHER */}
      {studioTab === 'series_taks' && (
        <StudioSeriesTaksManager
          lang={lang}
          artists={artists}
          activeArtistId={activeStudioArtistId}
          hideSeries={isIndividualArtistView}
        />
      )}

      {/* TAB 6: VERTEX AI DIRECTOR BRAIN (LYRIA MUSIC + GEMINI MULTIMODAL + VOICE-TO-TEXT) */}
      {studioTab === 'ai_director' && <StudioDirectorBrain lang={lang} artists={artists} />}

      {studioTab === 'auto_director' && <CinaDirector lang={lang} apiBase="/api/cina-director" />}
    </div>
  );
};
