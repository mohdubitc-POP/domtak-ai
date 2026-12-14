import React, { useEffect, useState } from 'react';
import {
  Compass,
  Video,
  Users,
  UploadCloud,
  Search,
  Play,
  Bell,
  Wallet,
  Pause,
  Heart,
  DollarSign,
  FileCheck2,
  Headphones,
  ShieldCheck,
  Building2,
  Sparkles,
  X,
  CheckCircle2,
  ArrowLeft,
  Disc3,
  LogOut,
  ListMusic,
  MessageSquare,
  Flag,
  Crown,
  Plus,
  UserPlus,
  UserCheck,
  Globe2,
  Megaphone,
  Briefcase,
  MoreHorizontal,
  Sun,
  Moon
} from 'lucide-react';
import type { AiSeries, Artist, AuthUser, DashboardData, Playlist, SeriesEpisode, TakShort, Track, TrackComment } from './types';
import { TRANSLATIONS, type Lang } from './i18n';
import {
  addTrackToPlaylist,
  buySyncLicense,
  createPlaylist,
  fetchArtists,
  fetchComments,
  fetchDashboard,
  fetchMe,
  fetchPlaylists,
  fetchSeries,
  fetchTaks,
  fetchTracks,
  likeTrack,
  postComment,
  recordPlay,
  reportTrackTakedown,
  saveSeriesProgress,
  sendTip,
  toggleFollowArtist,
  upgradeToDomTakPlan
} from './api';
import { HybridPlayer } from './components/HybridPlayer';
import { CreatorStudio } from './components/CreatorStudio';
import { useDomTakPricing } from './components/CreditConfirmModal';
import { AuthOnboardingPage } from './components/AuthOnboardingPage';
import { DomTakLogo } from './components/DomTakLogo';
import { ConsumerPricing } from './components/ConsumerPricing';
import { ConsumerAuthModal } from './components/ConsumerAuthModal';
import { AdvertisersPortal } from './components/AdvertisersPortal';
import { VideoCard } from './components/VideoCard';
import { TaksFeed } from './components/TaksFeed';
import { SeriesHub } from './components/SeriesHub';
import { AdminDashboard } from './components/AdminDashboard';
import { PrayerModeGuard } from './components/PrayerModeGuard';
import { LegalPolicyModal, type LegalTab } from './components/LegalPolicyModal';
import { IdentayVerificationBadge } from './components/IdentayVerificationBadge';
import { SupportArtistModal } from './components/SupportArtistModal';
import { DevelopersMcpModal } from './components/DevelopersMcpModal';

type PortalMode = 'consumer' | 'pro' | 'ads' | 'admin';
type ConsumerTab = 'discover' | 'taks' | 'series' | 'originals' | 'videos' | 'playlists' | 'personas' | 'pricing';

const ORIGINALS_CATEGORIES = [
  { id: 'All', en: 'All AI Shows', ar: 'كل العروض' },
  { id: 'AI Comedy Sketches', en: 'Comedy Sketches', ar: 'سكيتشات كوميدية' },
  { id: 'AI Documentary', en: 'AI Documentary', ar: 'وثائقيات AI' },
  { id: 'AI Short Film', en: 'AI Short Films', ar: 'أفلام قصيرة' },
  { id: 'Podcast & Talk', en: 'Podcasts & Talk', ar: 'بودكاست وحوارات' },
  { id: 'AI Kids & Animation', en: 'AI Kids', ar: 'أطفال وقصص' }
];
const NON_MUSIC_CAT_SET = new Set(['AI Comedy Sketches', 'AI Documentary', 'AI Short Film', 'Podcast & Talk', 'AI Kids & Animation']);

const CATEGORIES = [
  { id: 'All', en: 'All', ar: 'الكل' },
  { id: 'Music Video', en: 'Music Videos', ar: 'فيديو كليب' },
  { id: 'Official Audio', en: 'Official Audio', ar: 'أغنية رسمية' },
  { id: 'Virtual Live', en: 'Virtual Live', ar: 'حفلة افتراضية' },
  { id: 'Beats & Soundtrack', en: 'Beats & Soundtrack', ar: 'بيتس وموسيقى تصويرية' },
  { id: 'Podcast & Talk', en: 'Podcast & Talk', ar: 'بودكاست' }
];

const GENRES = [
  { id: 'All', en: 'All', ar: 'الكل' },
  { id: 'Pop', en: 'Pop', ar: 'بوب حديث' },
  { id: 'Arabic Electronic', en: 'Arabic Electronic', ar: 'إلكتروني عربي' },
  { id: 'Lo-Fi / Chill', en: 'Lo-Fi / Chill', ar: 'لو-فاي / هادئ' },
  { id: 'Pop / Vocal AI', en: 'Pop / Vocal', ar: 'بوب / غناء' }
];

const ARTIST_AVATARS: Record<string, string> = {
  'artist-nova': '/images/nova-cover.jpg',
  'artist-layla': '/images/layla-cover.jpg',
  'artist-kairo': '/images/kairo-cover.jpg',
  'label-mirage': '/images/hero-stage.jpg'
};

export default function App() {
  const [lang, setLang] = useState<Lang>('ar');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('domtak_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [portal, setPortal] = useState<PortalMode>(() => {
    const p = window.location.pathname.toLowerCase();
    if (p.startsWith('/admin')) return 'admin';
    if (p.startsWith('/pro')) return 'pro';
    if (p.startsWith('/ads')) return 'ads';
    return 'consumer';
  });
  const { balance: headerCreditBalance } = useDomTakPricing();
  const [headerNotifs, setHeaderNotifs] = useState<{ id: string; title: string; body: string; createdAt: string; read?: boolean }[]>(() => {
    try {
      const raw = localStorage.getItem('domtak_studio_notifications');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [headerNotifOpen, setHeaderNotifOpen] = useState(false);

  useEffect(() => {
    const onNotif = (ev: Event) => {
      const d = (ev as CustomEvent)?.detail;
      if (!d?.title) return;
      setHeaderNotifs((prev) => {
        if (prev.some((x) => x.id === d.id)) return prev;
        const next = [{ id: d.id || String(Date.now()), title: d.title, body: d.body || '', createdAt: d.createdAt || new Date().toISOString(), read: false }, ...prev].slice(0, 20);
        try { localStorage.setItem('domtak_studio_notifications', JSON.stringify(next)); } catch {}
        return next;
      });
    };
    window.addEventListener('domtak:notification', onNotif);
    return () => window.removeEventListener('domtak:notification', onNotif);
  }, []);
  const unreadHeaderNotifs = headerNotifs.filter((n) => !n.read).length;

  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [showConsumerAuth, setShowConsumerAuth] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [showDevMcpModal, setShowDevMcpModal] = useState(false);
  const [dedicationBanner, setDedicationBanner] = useState<{ from: string; msg: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    if (shareId) {
      fetch(`/api/shares/${encodeURIComponent(shareId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          const sh = d?.share;
          if (sh && (sh.dedicationFrom || sh.dedicationMsg)) {
            setDedicationBanner({ from: sh.dedicationFrom || '', msg: sh.dedicationMsg || '' });
          }
        })
        .catch(() => {});
    }
  }, []);

  const [tab, setTab] = useState<ConsumerTab>('discover');
  const [openMenuTrackId, setOpenMenuTrackId] = useState<string | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [artistCategoryFilter, setArtistCategoryFilter] = useState<string>('All');
  const [artistProfileTab, setArtistProfileTab] = useState<'all' | 'audio' | 'albums' | 'videos' | 'series' | 'taks' | 'cast' | 'about'>('all');
  const [artistPageSearch, setArtistPageSearch] = useState('');
  const [taksList, setTaksList] = useState<TakShort[]>([]);

  // Strict Separation: Audio (Spotify) vs Video (YouTube Watch Page)
  const [playMode, setPlayMode] = useState<'audio' | 'video'>('audio');
  const [videoPageOpen, setVideoPageOpen] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [allTracks, setAllTracks] = useState<Track[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [seriesList, setSeriesList] = useState<AiSeries[]>([]);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(null);
  const [originalsCategory, setOriginalsCategory] = useState<string>('All');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [search, setSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('All');

  // Listener interactive states (Playlists, Comments, 48h Report)
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [commentModalTrack, setCommentModalTrack] = useState<Track | null>(null);
  const [comments, setComments] = useState<TrackComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [reportModalTrack, setReportModalTrack] = useState<Track | null>(null);
  const [reportReason, setReportReason] = useState('Unauthorized Voice/Likeness (Deepfake)');
  const [reportEmail, setReportEmail] = useState('');
  const [reportDetails, setReportDetails] = useState('');

  // Player state
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeSeriesContext, setActiveSeriesContext] = useState<{ series: AiSeries; episodeId: string } | null>(null);

  // Payment Modal State (Web Platform Monetization)
  const [tipModalTrack, setTipModalTrack] = useState<Track | null>(null);
  const [licenseModalTrack, setLicenseModalTrack] = useState<Track | null>(null);
  const [whitelistTiktok, setWhitelistTiktok] = useState('');
  const [whitelistInstagram, setWhitelistInstagram] = useState('');
  const [whitelistFacebook, setWhitelistFacebook] = useState('');
  const [licenseErr, setLicenseErr] = useState<string | null>(null);
  const [issuedCertificate, setIssuedCertificate] = useState<{
    certificateId: string;
    trackTitle: string;
    artistName: string;
    isrc: string;
    buyerName: string;
    amountUsd: number;
    issuedAt: string;
    whitelist: { tiktok: string; instagram: string; facebook: string };
  } | null>(null);
  const [tipAmount, setTipAmount] = useState(5);
  const [buyerName, setBuyerName] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = async () => {
    const [t, all, a, p, s, tk, d] = await Promise.all([
      fetchTracks({ q: search, genre: selectedGenre, videoOnly: tab === 'videos' }),
      fetchTracks(),
      fetchArtists(),
      fetchPlaylists(),
      fetchSeries(),
      fetchTaks().catch(() => ({ taks: [] })),
      fetchDashboard()
    ]);
    setTracks(t);
    setAllTracks(all);
    setArtists(a);
    setPlaylists(p);
    setSeriesList(s);
    setTaksList(tk.taks || []);
    setDashboard(d);
  };

  const handlePlaySeriesEpisode = (series: AiSeries, ep: SeriesEpisode) => {
    const virtualTrack: Track = {
      id: ep.id,
      title: lang === 'ar' ? `${series.titleAr} — ${ep.titleAr}` : `${series.title} — ${ep.title}`,
      artistId: series.creatorId,
      artistName: series.creatorName,
      genre: lang === 'ar' ? series.genreAr : series.genre,
      category: 'AI Series',
      durationSec: ep.durationSec,
      audioUrl: '/api/stream/audio/neon-horizon.mp3',
      videoUrl: ep.videoUrl,
      hlsUrl: ep.hlsUrl || null,
      hasVideo: true,
      coverUrl: ep.thumbnailUrl || series.posterUrl || '/images/hero-stage.jpg',
      coverGradient: series.coverGradient,
      plays: ep.plays,
      likes: 0,
      aiDisclosure: {
        isAiGenerated: true,
        toolUsed: 'DomTak AI Series Engine',
        humanContribution: 'Direction & Script',
        commercialRightsConfirmed: true,
        originalityCheckPassed: true
      },
      licensePriceUsd: 0,
      createdAt: new Date().toISOString()
    };
    setActiveSeriesContext({ series, episodeId: ep.id });
    setCurrentTrack(virtualTrack);
    setPlayMode('video');
    setVideoPageOpen(true);
    setIsPlaying(true);
    saveSeriesProgress({
      episodeId: ep.id,
      seriesId: series.id,
      progressSec: Math.max(4, ep.progressSec || 4),
      durationSec: ep.durationSec,
      completed: false
    }).then(() => fetchSeries().then(setSeriesList));
  };

  const openArtistProfile = (artistId: string) => {
    setSelectedArtistId(artistId);
    setArtistProfileTab('all');
    setArtistPageSearch('');
    setArtistCategoryFilter('All');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavChange = (nextTab: ConsumerTab) => {
    setSelectedArtistId(null);
    setVideoPageOpen(false);
    // Stop and dismiss bottom audio mini-player when entering video-first surfaces (Taks, Series, Videos, AI Originals)
    if (nextTab === 'taks' || nextTab === 'series' || nextTab === 'videos' || nextTab === 'originals') {
      setIsPlaying(false);
      setCurrentTrack(null);
      setActiveSeriesContext(null);
    }
    setTab(nextTab);
  };

  const t = TRANSLATIONS[lang];
  const toggleLang = () => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    localStorage.setItem('domtak_theme', theme);
    document.documentElement.classList.toggle('light', theme === 'light');
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const selectedArtist = selectedArtistId ? artists.find((a) => a.id === selectedArtistId) || null : null;
  const labelRoster = selectedArtist?.accountType === 'ai_label'
    ? artists.filter((a) => a.labelId === selectedArtist.id)
    : [];
  const selectedArtistTracks = selectedArtist
    ? selectedArtist.accountType === 'ai_label'
      ? allTracks.filter((t) => labelRoster.some((r) => r.id === t.artistId) || t.artistId === selectedArtist.id)
      : allTracks.filter((t) => t.artistId === selectedArtist.id)
    : [];
  const parentLabel = selectedArtist?.labelId
    ? artists.find((a) => a.id === selectedArtist.labelId) || null
    : null;

  useEffect(() => {
    const token = localStorage.getItem('domtak_token');
    if (!token) {
      setAuthChecked(true);
      return;
    }
    fetchMe(token)
      .then((user) => {
        if (user) setCurrentUser(user);
        else localStorage.removeItem('domtak_token');
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    loadAll();
  }, [search, selectedGenre, tab, currentUser, portal]);

  const handleAuthenticated = (user: AuthUser, token: string) => {
    localStorage.setItem('domtak_token', token);
    setCurrentUser(user);
    showToast(lang === 'ar' ? `أهلاً بك في دُم تَك، ${user.displayName}!` : `Welcome to DomTak.ai, ${user.displayName}!`);
  };

  const handleSignOut = () => {
    localStorage.removeItem('domtak_token');
    setCurrentUser(null);
    setSelectedArtistId(null);
  };

  const handleSelectPlan = async (tier: 'domtak_audio' | 'domtak_full') => {
    try {
      const res = await upgradeToDomTakPlan(tier);
      setCurrentUser(res.user);
      showToast(res.message);
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Please sign in first');
    }
  };

  const handleFollowToggle = async (artistId: string) => {
    const res = await toggleFollowArtist(artistId);
    setArtists((prev) =>
      prev.map((a) => (a.id === artistId ? { ...a, followers: res.followers, isFollowing: res.isFollowing } : a))
    );
    showToast(res.isFollowing ? 'Following!' : 'Unfollowed');
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    try {
      await createPlaylist(newPlaylistName);
      setNewPlaylistName('');
      showToast('Playlist created!');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign in to create playlists');
    }
  };

  const handleAddToFirstPlaylist = async (track: Track) => {
    const target = playlists[0];
    if (!target) {
      showToast('Create a playlist in the Playlists tab first!');
      return;
    }
    await addTrackToPlaylist(target.id, track.id);
    showToast(`Added "${track.title}" to ${target.name}`);
    loadAll();
  };

  const openCommentsModal = async (track: Track) => {
    setCommentModalTrack(track);
    const list = await fetchComments(track.id);
    setComments(list);
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentModalTrack || !commentText.trim()) return;
    await postComment(commentModalTrack.id, commentText, 0);
    setCommentText('');
    const list = await fetchComments(commentModalTrack.id);
    setComments(list);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportModalTrack) return;
    const res = await reportTrackTakedown(
      reportModalTrack.id,
      reportEmail || currentUser?.email || 'reporter@domtak.ai',
      reportReason,
      reportDetails
    );
    setReportModalTrack(null);
    setReportDetails('');
    showToast(res.message);
  };

  // Audio plays as Audio (Spotify). Video opens dedicated YouTube Watch Page immediately!
  const handlePlayAudio = (track: Track) => {
    if (currentTrack?.id === track.id && playMode === 'audio') {
      setIsPlaying(!isPlaying);
      return;
    }
    setActiveSeriesContext(null);
    setPlayMode('audio');
    setVideoPageOpen(false);
    setCurrentTrack(track);
    setIsPlaying(true);
    recordPlay(track.id, 'audio').then(() => {
      setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, plays: t.plays + 1 } : t)));
    });
  };

  const handleOpenVideo = (track: Track) => {
    setActiveSeriesContext(null);
    setPlayMode('video');
    setVideoPageOpen(true);
    setCurrentTrack(track);
    setIsPlaying(true);
    recordPlay(track.id, 'video').then(() => {
      setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, plays: t.plays + 1 } : t)));
    });
  };

  const handlePlayTrack = (track: Track) => {
    if (tab === 'videos' && track.hasVideo) {
      handleOpenVideo(track);
    } else {
      handlePlayAudio(track);
    }
  };

  const handleNext = () => {
    if (activeSeriesContext) {
      const sortedEps = [...activeSeriesContext.series.episodes].sort(
        (a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber
      );
      const epIdx = sortedEps.findIndex((e) => e.id === activeSeriesContext.episodeId);
      if (epIdx !== -1 && epIdx + 1 < sortedEps.length) {
        handlePlaySeriesEpisode(activeSeriesContext.series, sortedEps[epIdx + 1]);
        return;
      }
    }
    if (!tracks.length || !currentTrack) return;
    const idx = tracks.findIndex((t) => t.id === currentTrack.id);
    const next = tracks[(idx + 1) % tracks.length];
    if (videoPageOpen && next.hasVideo) handleOpenVideo(next);
    else handlePlayAudio(next);
  };

  const handlePrev = () => {
    if (activeSeriesContext) {
      const sortedEps = [...activeSeriesContext.series.episodes].sort(
        (a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber
      );
      const epIdx = sortedEps.findIndex((e) => e.id === activeSeriesContext.episodeId);
      if (epIdx > 0) {
        handlePlaySeriesEpisode(activeSeriesContext.series, sortedEps[epIdx - 1]);
        return;
      }
    }
    if (!tracks.length || !currentTrack) return;
    const idx = tracks.findIndex((t) => t.id === currentTrack.id);
    const prev = tracks[(idx - 1 + tracks.length) % tracks.length];
    if (videoPageOpen && prev.hasVideo) handleOpenVideo(prev);
    else handlePlayAudio(prev);
  };

  const handleLike = async (track: Track) => {
    const res = await likeTrack(track.id);
    setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, likes: res.likes } : t)));
  };

  const handleConfirmTip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tipModalTrack) return;
    const res = await sendTip(tipModalTrack.id, tipAmount, buyerName || 'Web Fan');
    setTipModalTrack(null);
    setBuyerName('');
    showToast(res.message);
    loadAll();
  };

  const handleConfirmLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseModalTrack) return;
    setLicenseErr(null);
    try {
      const res = await buySyncLicense(licenseModalTrack.id, buyerName || 'Commercial Brand', {
        tiktok: whitelistTiktok.trim(),
        instagram: whitelistInstagram.trim(),
        facebook: whitelistFacebook.trim()
      });
      setIssuedCertificate(res.certificate);
      showToast(
        lang === 'ar'
          ? `تم إصدار شهادة الترخيص بنجاح! الكود: ${res.certificate.certificateId}`
          : `${res.message} Cert: ${res.certificate.certificateId}`
      );
      loadAll();
    } catch (err: any) {
      setLicenseErr(err?.message || (lang === 'ar' ? 'تعذّر إصدار الترخيص' : 'License purchase failed'));
    }
  };

  const handlePrintCertificate = (cert: NonNullable<typeof issuedCertificate>) => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;
    const wlRows = [
      cert.whitelist.tiktok ? `<li><strong>TikTok:</strong> ${cert.whitelist.tiktok}</li>` : '',
      cert.whitelist.instagram ? `<li><strong>Instagram:</strong> ${cert.whitelist.instagram}</li>` : '',
      cert.whitelist.facebook ? `<li><strong>Facebook:</strong> ${cert.whitelist.facebook}</li>` : ''
    ]
      .filter(Boolean)
      .join('');
    win.document.write(`<!doctype html><html><head><title>DomTak Sync License — ${cert.certificateId}</title>
      <style>body{font-family:system-ui,sans-serif;padding:40px;color:#0f172a;max-width:740px;margin:auto;line-height:1.6}
      .box{border:2px solid #7c3aed;border-radius:16px;padding:32px}
      h1{margin:0 0 4px;font-size:22px;color:#4c1d95}.sub{color:#64748b;font-size:12px;margin-bottom:20px}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;background:#f8fafc;padding:16px;border-radius:12px;margin:16px 0;font-size:13px}
      .code{font-family:monospace;font-weight:800;color:#5b21b6;font-size:15px}
      .foot{margin-top:24px;font-size:11px;color:#475569;border-top:1px solid #e2e8f0;padding-top:14px}</style></head>
      <body><div class="box">
      <h1>DomTak.ai — Official Non-Exclusive Sync License Certificate</h1>
      <div class="sub">Issued by UBITC Bro LLC (DomTak.ai) • Verification ID: <span class="code">${cert.certificateId}</span></div>
      <div class="grid">
        <div><strong>Track Title:</strong><br/>${cert.trackTitle}</div>
        <div><strong>Artist / Rights Holder:</strong><br/>${cert.artistName}</div>
        <div><strong>Official ISRC:</strong><br/><span class="code">${cert.isrc}</span></div>
        <div><strong>Licensee (Buyer):</strong><br/>${cert.buyerName}</div>
        <div><strong>License Fee Paid:</strong><br/>$${cert.amountUsd.toFixed(2)} USD</div>
        <div><strong>Issue Date (UTC):</strong><br/>${new Date(cert.issuedAt).toUTCString()}</div>
      </div>
      <p style="font-size:13px"><strong>Authorized Whitelist Channels (TikTok / Instagram / Facebook):</strong></p>
      <ul style="font-size:13px">${wlRows || '<li>General commercial usage by Licensee</li>'}</ul>
      <div class="foot">This certificate grants a perpetual, worldwide, <strong>non-exclusive</strong> commercial sync license to use the master recording identified by ISRC <strong>${cert.isrc}</strong> on TikTok, Instagram, Facebook, and commercial campaigns. The original Artist/Studio retains full master ownership and full freedom to distribute this ISRC across all external streaming platforms.</div>
      </div><script>window.onload=function(){window.print();}</script></body></html>`);
    win.document.close();
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-400 text-sm">
        {lang === 'ar' ? 'جاري تحميل دُم تَك.ai...' : 'Loading DomTak.ai...'}
      </div>
    );
  }

  // PORTAL 4: Dedicated Dynamic Admin Dashboard (/admin — 100% DB-Driven Tables)
  if (portal === 'admin') {
    return <AdminDashboard lang={lang} onBack={() => setPortal('consumer')} />;
  }

  // PORTAL 3: Dedicated Advertisers Portal (DomTak Ads Manager)
  if (portal === 'ads') {
    return (
      <AdvertisersPortal
        lang={lang}
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleLang={toggleLang}
        onBackToConsumer={() => setPortal('consumer')}
      />
    );
  }

  // PORTAL 2: Dedicated Professional Portal (Artists & Record Labels Registration + Pro Studio)
  if (portal === 'pro') {
    const isProUser = currentUser && (currentUser.role === 'artist' || currentUser.role === 'label');
    if (!isProUser) {
      return (
        <AuthOnboardingPage
          lang={lang}
          onToggleLang={toggleLang}
          onAuthenticated={(user, token) => {
            handleAuthenticated(user, token);
            if (user.role === 'listener') setPortal('consumer');
          }}
          onContinueAsGuest={() => setPortal('consumer')}
        />
      );
    }

    return (
      <div dir={t.dir} className="min-h-screen bg-zinc-950 text-zinc-100">
        <header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-xl border-b border-zinc-800 px-4 md:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <DomTakLogo size="sm" lang={lang} />
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-500/30 text-violet-300 text-xs font-semibold">
              <Briefcase className="w-3.5 h-3.5" /> {t.portalPro}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Persistent Sticky Credits Pill -> Direct In/Out Ledger */}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('domtak:open-credits-ledger'))}
              className="domtak-price-pill inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-violet-500/40 text-xs font-extrabold text-white cursor-pointer transition shadow-sm"
              title={lang === 'ar' ? 'رصيد الكريدت — اضغط لفتح كشف الحساب (الوارد والصادر)' : 'Credit Balance — Click for Credits Ledger (In/Out)'}
            >
              <Wallet className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>
                {lang === 'ar' ? 'رصيدك:' : 'Credits:'}{' '}
                {headerCreditBalance !== null ? headerCreditBalance.toLocaleString() : '—'}{' '}
                {lang === 'ar' ? 'كريدت' : 'cr'}
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-violet-600 text-white text-[10px] font-bold">
                {lang === 'ar' ? 'كشف الحساب' : 'Ledger'}
              </span>
            </button>

            {/* Sticky Top Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setHeaderNotifOpen((v) => !v);
                  if (!headerNotifOpen) {
                    setHeaderNotifs((prev) => {
                      const next = prev.map((n) => ({ ...n, read: true }));
                      try { localStorage.setItem('domtak_studio_notifications', JSON.stringify(next)); } catch {}
                      return next;
                    });
                  }
                }}
                className="relative p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center justify-center cursor-pointer"
                title={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
              >
                <Bell className="w-4 h-4 text-violet-400" />
                {unreadHeaderNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-[10px] font-extrabold text-zinc-950 flex items-center justify-center animate-pulse">
                    {unreadHeaderNotifs}
                  </span>
                )}
              </button>
              {headerNotifOpen && (
                <div className="absolute end-0 mt-2 w-80 rounded-2xl bg-zinc-950 border border-zinc-700 shadow-2xl p-3 space-y-2 z-50">
                  <div className="flex items-center justify-between text-xs font-extrabold text-white px-1">
                    <span>{lang === 'ar' ? 'الإشعارات' : 'Notifications'}</span>
                    <button type="button" onClick={() => setHeaderNotifOpen(false)} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
                  </div>
                  {headerNotifs.length === 0 ? (
                    <div className="text-[11px] text-zinc-400 py-4 text-center">
                      {lang === 'ar' ? 'لا توجد إشعارات جديدة حالياً.' : 'No notifications yet.'}
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto space-y-1.5">
                      {headerNotifs.map((n) => (
                        <div key={n.id} className="rounded-xl bg-zinc-900 border border-zinc-800 p-2.5 text-start">
                          <div className="text-xs font-bold text-emerald-300">{n.title}</div>
                          {n.body && <div className="text-[11px] text-zinc-300 mt-0.5">{n.body}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <PrayerModeGuard lang={lang} userCountry={currentUser?.country} />

            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center justify-center cursor-pointer"
              title={theme === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light Mode') : lang === 'ar' ? 'الوضع الليلي' : 'Dark Mode'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-violet-500" />}
            </button>
            <button
              onClick={toggleLang}
              className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Globe2 className="w-3.5 h-3.5 text-cyan-400" /> {lang === 'ar' ? 'English' : 'العربية'}
            </button>
            {currentUser?.role === 'admin' && (
              <button
                onClick={() => setPortal('admin')}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> {lang === 'ar' ? 'الأدمن' : 'Admin'}
              </button>
            )}
            <button
              onClick={() => setPortal('consumer')}
              className="px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> {t.proPortalBack}
            </button>
            <button
              onClick={handleSignOut}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
              title={t.signOut}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>
        <div className="max-w-7xl mx-auto p-4 md:p-8">
          <CreatorStudio
            lang={lang}
            currentUser={currentUser}
            artists={artists}
            dashboard={dashboard}
            onTrackUploaded={(newTrack) => {
              loadAll();
              handlePlayTrack(newTrack);
            }}
            onArtistCreated={loadAll}
            onOpenArtistPage={(aid) => {
              setPortal('consumer');
              openArtistProfile(aid);
            }}
          />
        </div>
      </div>
    );
  }

  // PORTAL 1: Dedicated Consumer Streaming Website (Full-Width Main Header + Mobile + Laptop + Car Mode)
  return (
    <div dir={t.dir} className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* FULL-WIDTH MAIN WEBSITE HEADER */}
      <header className="sticky top-0 z-40 w-full bg-zinc-950/90 backdrop-blur-xl border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => handleNavChange('discover')}
            className="shrink-0 cursor-pointer text-start"
          >
            <DomTakLogo size="sm" lang={lang} />
          </button>

          {/* Main Navigation Links (Desktop) */}
          <nav className="hidden lg:flex items-center gap-1">
            {(
              [
                ['discover', t.navDiscover],
                ['taks', t.navTaks],
                ['series', t.navSeries],
                ['originals', t.navOriginals],
                ['videos', t.navVideos],
                ['playlists', t.navPlaylists],
                ['personas', t.navPersonas]
              ] as [ConsumerTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setSelectedSeriesId(null);
                  handleNavChange(key);
                }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  !selectedArtist && tab === key
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Compact Search Bar */}
          <div className="relative flex-1 max-w-xs hidden sm:block">
            <Search className="w-4 h-4 text-zinc-500 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-full bg-zinc-900 border border-zinc-800 ps-9 pe-3.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>

          {/* Right/End Actions: Global Standard (Plus + Language + Sign In) */}
          <div className="flex items-center gap-2 shrink-0">
            {(!currentUser || currentUser.subscriptionTier === 'free') && (
              <button
                onClick={() => handleNavChange('pricing')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-black text-xs font-extrabold transition cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" /> {t.navPricing}
              </button>
            )}

            <PrayerModeGuard lang={lang} userCountry={currentUser?.country} />

            <button
              onClick={toggleTheme}
              className="p-2 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center justify-center cursor-pointer"
              title={theme === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light Mode') : lang === 'ar' ? 'الوضع الليلي' : 'Dark Mode'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-violet-500" />}
            </button>

            <button
              onClick={toggleLang}
              className="px-2.5 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer"
              title="Switch Language"
            >
              <Globe2 className="w-3.5 h-3.5 text-cyan-400" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            {currentUser ? (
              <div className="flex items-center gap-2 ps-1">
                <button
                  type="button"
                  onClick={() => {
                    if (currentUser.role === 'label' || currentUser.role === 'artist') {
                      setPortal('pro');
                    }
                  }}
                  className="hidden md:block text-end leading-tight cursor-pointer hover:opacity-85 transition"
                >
                  <div className="text-xs font-bold text-white max-w-[130px] truncate">{currentUser.displayName}</div>
                  <div className="text-[10px] text-emerald-400 font-semibold">
                    {currentUser.role === 'label'
                      ? (lang === 'ar' ? 'استوديو / شركة إنتاج' : 'Production Studio')
                      : currentUser.role === 'artist'
                      ? (lang === 'ar' ? 'فنان / مبدع' : 'Creator Studio')
                      : currentUser.subscriptionTier === 'domtak_full'
                      ? 'DomTak+ HD'
                      : currentUser.subscriptionTier === 'domtak_audio'
                      ? 'DomTak+ Audio'
                      : t.guestMode}
                  </div>
                </button>
                <button
                  onClick={handleSignOut}
                  className="p-2 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                  title={t.signOut}
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowConsumerAuth(true)}
                className="px-4 py-1.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition cursor-pointer"
              >
                {t.signInSignUp}
              </button>
            )}
          </div>
        </div>

        {/* Clean Responsive Nav Strip for Narrow / Mobile Screens */}
        <div className="lg:hidden border-t border-zinc-800/60 bg-zinc-950/95">
          <div className="max-w-7xl mx-auto px-4 py-2 flex items-center gap-2 overflow-x-auto text-xs">
            {(
              [
                ['discover', t.navDiscover],
                ['taks', t.navTaks],
                ['series', t.navSeries],
                ['originals', t.navOriginals],
                ['videos', t.navVideos],
                ['playlists', t.navPlaylists],
                ['personas', t.navPersonas]
              ] as [ConsumerTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setSelectedSeriesId(null);
                  handleNavChange(key);
                }}
                className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition cursor-pointer ${
                  !selectedArtist && tab === key ? 'bg-white text-black font-bold' : 'bg-zinc-900 text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-28">
        <div className="p-4 md:p-8 max-w-7xl mx-auto">
          {/* Toast Notification */}
          {toast && (
            <div className="fixed top-20 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-medium shadow-2xl">
              <CheckCircle2 className="w-4 h-4" /> {toast}
            </div>
          )}

          {/* ARTIST / LABEL PROFILE VIEW */}
          {selectedArtist && (
            <div className="space-y-8">
              <button
                onClick={() => setSelectedArtistId(null)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>

              {/* Profile Header with Banner & Avatar */}
              <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 overflow-hidden">
                {selectedArtist.bannerUrl && (
                  <div className="w-full h-44 md:h-56 relative overflow-hidden">
                    <img src={selectedArtist.bannerUrl} alt={`${selectedArtist.name} banner`} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/30 to-transparent" />
                  </div>
                )}
                <div className="p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center gap-6">
                <div
                  className={`w-24 h-24 md:w-28 md:h-28 rounded-3xl bg-gradient-to-br ${selectedArtist.avatarGradient} shrink-0 flex items-center justify-center shadow-2xl overflow-hidden border border-white/10`}
                >
                  {(selectedArtist.avatarUrl || ARTIST_AVATARS[selectedArtist.id]) ? (
                    <img
                      src={selectedArtist.avatarUrl || ARTIST_AVATARS[selectedArtist.id]}
                      alt={selectedArtist.name}
                      className="w-full h-full object-cover"
                    />
                  ) : selectedArtist.accountType === 'ai_label' ? (
                    <Building2 className="w-12 h-12 text-white" />
                  ) : (
                    <Sparkles className="w-12 h-12 text-white" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-violet-500/20 text-violet-300 uppercase">
                      {selectedArtist.accountType === 'ai_label'
                        ? (lang === 'ar' ? 'استوديو / شركة إنتاج' : 'Production Studio')
                        : selectedArtist.creatorCategory === 'comedian'
                        ? (lang === 'ar' ? 'ستاند أب كوميدي' : 'Stand-up Comedian')
                        : selectedArtist.creatorCategory === 'influencer'
                        ? (lang === 'ar' ? 'مؤثر وصانع محتوى' : 'Influencer / Creator')
                        : (lang === 'ar' ? 'مغني' : 'Singer')}
                    </span>
                    <span className="text-xs text-zinc-400">{selectedArtist.handle}</span>
                    {parentLabel && (
                      <button
                        onClick={() => openArtistProfile(parentLabel.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-[11px] text-cyan-300 transition cursor-pointer"
                      >
                        <Building2 className="w-3 h-3" /> {parentLabel.name}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-2">
                    <h1 className="text-3xl md:text-4xl font-extrabold text-white">{selectedArtist.name}</h1>
                    <IdentayVerificationBadge
                      lang={lang}
                      artist={selectedArtist}
                      parentStudio={parentLabel}
                      mode="pill"
                      onOpenStudio={(sid) => openArtistProfile(sid)}
                    />
                  </div>
                  <p className="text-sm text-zinc-300 mt-2 max-w-2xl leading-relaxed">{selectedArtist.bio}</p>
                  {selectedArtist.socialLinks && Object.values(selectedArtist.socialLinks).some(Boolean) && (
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      {selectedArtist.socialLinks.website && (
                        <a href={selectedArtist.socialLinks.website} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 text-[11px] font-semibold hover:bg-violet-500/25">{lang === 'ar' ? 'الموقع الرسمي' : 'Website'}</a>
                      )}
                      {selectedArtist.socialLinks.instagram && (
                        <a href={selectedArtist.socialLinks.instagram} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg bg-pink-500/15 border border-pink-500/30 text-pink-300 text-[11px] font-semibold hover:bg-pink-500/25">Instagram</a>
                      )}
                      {selectedArtist.socialLinks.x && (
                        <a href={selectedArtist.socialLinks.x} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold hover:bg-zinc-700">X</a>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-zinc-400">
                    <span><strong className="text-white">{selectedArtistTracks.length}</strong> {lang === 'ar' ? 'إصدار' : 'releases'}</span>
                    <span>•</span>
                    <span><strong className="text-white">{selectedArtist.followers.toLocaleString()}</strong> {lang === 'ar' ? 'متابع' : 'followers'}</span>
                    <span>•</span>
                    <span><strong className="text-white">{selectedArtist.monthlyListeners.toLocaleString()}</strong> {lang === 'ar' ? 'مستمع شهرياً' : 'monthly listeners'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleFollowToggle(selectedArtist.id)}
                    className={`flex items-center gap-1.5 px-4 py-3 rounded-2xl font-bold text-xs border transition cursor-pointer ${
                      selectedArtist.isFollowing
                        ? 'bg-zinc-800 border-zinc-700 text-emerald-300'
                        : 'bg-violet-600 hover:bg-violet-500 border-violet-500 text-white'
                    }`}
                  >
                    {selectedArtist.isFollowing ? (
                      <>
                        <UserCheck className="w-4 h-4" /> {lang === 'ar' ? 'متابَع' : 'Following'}
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" /> {lang === 'ar' ? 'متابعة' : 'Follow'}
                      </>
                    )}
                  </button>
                  {selectedArtistTracks[0] && (
                    <button
                      onClick={() => handlePlayTrack(selectedArtistTracks[0])}
                      className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-white hover:bg-zinc-200 text-black font-bold text-sm shadow-xl transition cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" /> Play All
                    </button>
                  )}
                </div>
                </div>
              </div>

              {/* World-Standard Public Page: Unified Tabs + Instant In-Page Search + Vertical Sections (YouTube + Spotify Standard) */}
              {(() => {
                const isStudio = selectedArtist.accountType === 'ai_label';
                const q = artistPageSearch.trim().toLowerCase();
                const matchesSearch = (text?: string | null) => !q || String(text || '').toLowerCase().includes(q);

                const filteredArtistTracks = selectedArtistTracks.filter(
                  (tr) => matchesSearch(tr.title) || matchesSearch(tr.genre) || matchesSearch(tr.artistName) || matchesSearch(tr.category)
                );
                const artistTaks = taksList.filter((tk) => tk.creatorId === selectedArtist.id && matchesSearch(tk.title));
                const artistSeries = seriesList.filter(
                  (sr) => sr.creatorId === selectedArtist.id && (matchesSearch(sr.title) || matchesSearch(sr.titleAr) || matchesSearch(sr.descriptionAr))
                );
                const filteredRoster = labelRoster.filter(
                  (p) => matchesSearch(p.name) || matchesSearch(p.handle) || matchesSearch(p.genre)
                );

                // Group releases/albums cleanly from tracks
                const albumsMap = new Map<string, { releaseId: string; title: string; releaseType: string; coverUrl?: string | null; coverGradient: string; tracks: Track[] }>();
                for (const tr of filteredArtistTracks) {
                  const key = tr.releaseId || tr.id;
                  if (!albumsMap.has(key)) {
                    albumsMap.set(key, {
                      releaseId: key,
                      title: tr.title,
                      releaseType: tr.releaseType || 'Single',
                      coverUrl: tr.coverUrl,
                      coverGradient: tr.coverGradient,
                      tracks: []
                    });
                  }
                  albumsMap.get(key)!.tracks.push(tr);
                }
                const groupedAlbums = Array.from(albumsMap.values());
                const popularTracks = [...filteredArtistTracks].sort((a, b) => (b.plays || 0) - (a.plays || 0)).slice(0, 5);
                const latestTrack = filteredArtistTracks[0] || null;
                const videoTracks = filteredArtistTracks.filter((tr) => Boolean(tr.hasVideo));

                const profileTabs: Array<{ id: 'all' | 'audio' | 'albums' | 'videos' | 'series' | 'taks' | 'cast' | 'about'; label: string }> = [
                  { id: 'all', label: lang === 'ar' ? 'الرئيسية' : 'Home' },
                  { id: 'audio', label: lang === 'ar' ? `الأغاني (${filteredArtistTracks.length})` : `Tracks (${filteredArtistTracks.length})` },
                  { id: 'albums', label: lang === 'ar' ? `الألبومات (${groupedAlbums.length})` : `Albums (${groupedAlbums.length})` },
                  { id: 'videos', label: lang === 'ar' ? `الفيديوهات (${videoTracks.length})` : `Videos (${videoTracks.length})` },
                  ...(isStudio || artistSeries.length > 0
                    ? [{ id: 'series' as const, label: lang === 'ar' ? `المسلسلات (${artistSeries.length})` : `Series (${artistSeries.length})` }]
                    : []),
                  ...(artistTaks.length > 0
                    ? [{ id: 'taks' as const, label: lang === 'ar' ? `تَكّات 9:16 (${artistTaks.length})` : `Taks (${artistTaks.length})` }]
                    : []),
                  ...(labelRoster.length > 0
                    ? [{ id: 'cast' as const, label: lang === 'ar' ? `${isStudio ? 'الفنانون' : 'الشخصيات'} (${filteredRoster.length})` : `${isStudio ? 'Artists' : 'Characters'} (${filteredRoster.length})` }]
                    : []),
                  { id: 'about', label: lang === 'ar' ? 'حول' : 'About' }
                ];
                const effectiveTab = profileTabs.some((t) => t.id === artistProfileTab) ? artistProfileTab : 'all';

                return (
                  <div className="space-y-6">
                    {/* Sticky Navigation Tabs + In-Page Search Bar */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-800 pb-2">
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                        {profileTabs.map((pt) => (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() => setArtistProfileTab(pt.id)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                              effectiveTab === pt.id
                                ? 'bg-violet-600 text-white'
                                : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                            }`}
                          >
                            {pt.label}
                          </button>
                        ))}
                      </div>

                      {/* Instant In-Page Search */}
                      <div className="relative w-full md:w-64 shrink-0">
                        <Search className={`w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 ${lang === 'ar' ? 'right-3' : 'left-3'}`} />
                        <input
                          type="text"
                          value={artistPageSearch}
                          onChange={(e) => setArtistPageSearch(e.target.value)}
                          placeholder={lang === 'ar' ? `ابحث في صفحة ${selectedArtist.name}...` : `Search ${selectedArtist.name}...`}
                          className={`w-full rounded-xl bg-zinc-900 border border-zinc-800 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 ${
                            lang === 'ar' ? 'pr-9 pl-7' : 'pl-9 pr-7'
                          }`}
                        />
                        {artistPageSearch && (
                          <button
                            type="button"
                            onClick={() => setArtistPageSearch('')}
                            className={`absolute top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs font-bold cursor-pointer ${
                              lang === 'ar' ? 'left-2.5' : 'right-2.5'
                            }`}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>

                    {/* HOME TAB: WORLD-STANDARD VERTICAL SECTIONS (SPOTLIGHT -> POPULAR -> ALBUMS -> VIDEOS/SERIES -> ROSTER) */}
                    {effectiveTab === 'all' && (
                      <div className="space-y-8">
                        {/* Section 1: Spotlight Latest Release */}
                        {latestTrack && !q && (
                          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                            <div
                              onClick={() => handlePlayTrack(latestTrack)}
                              className={`w-full sm:w-32 h-40 sm:h-32 rounded-xl bg-gradient-to-br ${latestTrack.coverGradient} overflow-hidden shrink-0 relative cursor-pointer group`}
                            >
                              {latestTrack.coverUrl && (
                                <img src={latestTrack.coverUrl} alt={latestTrack.title} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                              )}
                              <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                                <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center">
                                  <Play className="w-4 h-4 fill-current" />
                                </div>
                              </div>
                            </div>
                            <div className="flex-1 min-w-0 space-y-1.5">
                              <span className="text-[11px] font-bold text-violet-400 uppercase">
                                {lang === 'ar' ? 'أحدث إصدار' : 'Latest Release'}
                              </span>
                              <h3 className="text-lg font-black text-white truncate">{latestTrack.title}</h3>
                              <p className="text-xs text-zinc-400">
                                {latestTrack.releaseType || 'Single'} • {latestTrack.genre} • {latestTrack.plays.toLocaleString()} {lang === 'ar' ? 'تشغيل' : 'plays'}
                              </p>
                              <div className="pt-1 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handlePlayTrack(latestTrack)}
                                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  {lang === 'ar' ? 'تشغيل الآن' : 'Play Now'}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Section 2: Popular Tracks (Spotify-style Clean Numbered Rows) */}
                        {popularTracks.length > 0 && (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <h2 className="text-base font-black text-white">
                                {q
                                  ? lang === 'ar' ? `نتائج الأغاني (${filteredArtistTracks.length})` : `Matching Tracks (${filteredArtistTracks.length})`
                                  : lang === 'ar' ? 'أشهر الأغاني' : 'Popular'}
                              </h2>
                              {filteredArtistTracks.length > 5 && (
                                <button
                                  type="button"
                                  onClick={() => setArtistProfileTab('audio')}
                                  className="text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                                >
                                  {lang === 'ar' ? 'عرض الكل' : 'See all'}
                                </button>
                              )}
                            </div>
                            <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 divide-y divide-zinc-800/70">
                              {popularTracks.map((tr, idx) => {
                                const isActive = currentTrack?.id === tr.id;
                                return (
                                  <div
                                    key={tr.id}
                                    onClick={() => handlePlayTrack(tr)}
                                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-900 cursor-pointer transition"
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <span className="w-5 text-center text-xs font-mono text-zinc-500 shrink-0">{idx + 1}</span>
                                      <div className={`w-10 h-10 rounded-lg bg-gradient-to-br ${tr.coverGradient} overflow-hidden shrink-0`}>
                                        {tr.coverUrl && <img src={tr.coverUrl} alt={tr.title} className="w-full h-full object-cover" />}
                                      </div>
                                      <div className="min-w-0">
                                        <div className={`text-xs font-bold truncate ${isActive ? 'text-violet-400' : 'text-white'}`}>{tr.title}</div>
                                        <div className="text-[11px] text-zinc-400 truncate">{tr.artistName} • {tr.genre}</div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0">
                                      <span className="hidden sm:inline text-[11px] text-zinc-400 font-mono">
                                        {tr.plays.toLocaleString()}
                                      </span>
                                      <div className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-violet-600 text-white flex items-center justify-center transition">
                                        {isActive && isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Section 3: Albums & Releases */}
                        {groupedAlbums.length > 0 && (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <h2 className="text-base font-black text-white">
                                {lang === 'ar' ? 'الألبومات والإصدارات' : 'Albums & Releases'}
                              </h2>
                              <button
                                type="button"
                                onClick={() => setArtistProfileTab('albums')}
                                className="text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                              >
                                {lang === 'ar' ? 'عرض الكل' : 'See all'}
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                              {groupedAlbums.slice(0, 5).map((alb) => (
                                <button
                                  key={alb.releaseId}
                                  type="button"
                                  onClick={() => alb.tracks[0] && handlePlayTrack(alb.tracks[0])}
                                  className="text-start rounded-2xl bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800 p-2.5 space-y-2 transition cursor-pointer group"
                                >
                                  <div className={`w-full aspect-square rounded-xl bg-gradient-to-br ${alb.coverGradient} overflow-hidden`}>
                                    {alb.coverUrl && (
                                      <img src={alb.coverUrl} alt={alb.title} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                                    )}
                                  </div>
                                  <div className="px-0.5">
                                    <div className="text-xs font-bold text-white truncate">{alb.title}</div>
                                    <div className="text-[11px] text-zinc-400 truncate">
                                      {alb.releaseType} • {alb.tracks.length} {lang === 'ar' ? 'مقطع' : 'tracks'}
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Section 4: Series Preview (if any) */}
                        {artistSeries.length > 0 && (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <h2 className="text-base font-black text-white">
                                {lang === 'ar' ? 'المسلسلات والمواسم' : 'Series & Seasons'}
                              </h2>
                              <button
                                type="button"
                                onClick={() => setArtistProfileTab('series')}
                                className="text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                              >
                                {lang === 'ar' ? 'عرض الكل' : 'See all'}
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                              {artistSeries.slice(0, 3).map((sr) => (
                                <div
                                  key={sr.id}
                                  onClick={() => { setSelectedArtistId(null); setSelectedSeriesId(sr.id); setTab('series'); }}
                                  className="rounded-2xl bg-zinc-900/80 border border-zinc-800 hover:border-violet-500/50 overflow-hidden cursor-pointer transition group"
                                >
                                  <div className="relative h-36 bg-zinc-950 overflow-hidden">
                                    {(sr.bannerUrl || sr.posterUrl) && (
                                      <img src={sr.bannerUrl || sr.posterUrl || ''} alt={sr.title} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                                    )}
                                  </div>
                                  <div className="p-3.5">
                                    <div className="font-bold text-white text-xs">{lang === 'ar' ? sr.titleAr : sr.title}</div>
                                    <div className="text-[11px] text-zinc-400 mt-0.5">{sr.totalSeasons} {lang === 'ar' ? 'مواسم' : 'Seasons'}</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Section 5: Artists / Characters Roster (if any) */}
                        {filteredRoster.length > 0 && (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <h2 className="text-base font-black text-white">
                                {lang === 'ar'
                                  ? `${isStudio ? 'فنّانو' : 'شخصيات'} ${selectedArtist.name}`
                                  : `${isStudio ? 'Artists' : 'Characters'} — ${selectedArtist.name}`}
                              </h2>
                              <button
                                type="button"
                                onClick={() => setArtistProfileTab('cast')}
                                className="text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                              >
                                {lang === 'ar' ? 'عرض الكل' : 'See all'}
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                              {filteredRoster.map((persona) => (
                                <button
                                  key={persona.id}
                                  onClick={() => openArtistProfile(persona.id)}
                                  className="text-start rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-zinc-800 hover:border-violet-500/50 p-3.5 flex items-center gap-3 transition cursor-pointer"
                                >
                                  <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${persona.avatarGradient} shrink-0 flex items-center justify-center overflow-hidden`}>
                                    {persona.avatarUrl ? (
                                      <img src={persona.avatarUrl} alt={persona.name} className="w-full h-full object-cover" />
                                    ) : (
                                      <Sparkles className="w-5 h-5 text-white" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold text-white text-sm truncate">{persona.name}</div>
                                    <div className="text-xs text-zinc-400 truncate">{persona.genre} • {persona.handle}</div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* DEDICATED ALBUMS TAB */}
                    {effectiveTab === 'albums' && (
                      <div className="space-y-4">
                        {groupedAlbums.length === 0 ? (
                          <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
                            {lang === 'ar' ? 'لا توجد ألبومات أو إصدارات مطابقة حالياً.' : 'No matching albums yet.'}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                            {groupedAlbums.map((alb) => (
                              <button
                                key={alb.releaseId}
                                type="button"
                                onClick={() => alb.tracks[0] && handlePlayTrack(alb.tracks[0])}
                                className="text-start rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-zinc-800 hover:border-violet-500/50 p-3 space-y-2.5 transition cursor-pointer group"
                              >
                                <div className={`w-full aspect-square rounded-xl bg-gradient-to-br ${alb.coverGradient} overflow-hidden`}>
                                  {alb.coverUrl && (
                                    <img src={alb.coverUrl} alt={alb.title} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                                  )}
                                </div>
                                <div>
                                  <div className="text-sm font-bold text-white truncate">{alb.title}</div>
                                  <div className="text-xs text-zinc-400 mt-0.5">
                                    {alb.releaseType} • {alb.tracks.length} {lang === 'ar' ? 'مقطع' : 'tracks'}
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* DEDICATED ARTISTS / CAST TAB */}
                    {effectiveTab === 'cast' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {filteredRoster.map((persona) => (
                          <button
                            key={persona.id}
                            onClick={() => openArtistProfile(persona.id)}
                            className="text-start rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-zinc-800 hover:border-violet-500/50 p-4 flex items-center gap-3.5 transition cursor-pointer"
                          >
                            <div className={`w-14 h-14 rounded-xl bg-gradient-to-br ${persona.avatarGradient} shrink-0 flex items-center justify-center overflow-hidden`}>
                              {persona.avatarUrl ? (
                                <img src={persona.avatarUrl} alt={persona.name} className="w-full h-full object-cover" />
                              ) : (
                                <Sparkles className="w-5 h-5 text-white" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-white text-sm truncate">{persona.name}</div>
                              <div className="text-xs text-zinc-400 truncate">{persona.genre} • {persona.handle}</div>
                              <div className="text-[11px] text-zinc-500 mt-0.5">{persona.followers.toLocaleString()} {lang === 'ar' ? 'متابع' : 'followers'}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* SERIES & SEASONS TAB */}
                    {effectiveTab === 'series' && (
                      <div className="space-y-4">
                        {artistSeries.length === 0 ? (
                          <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
                            {lang === 'ar' ? 'لا توجد مسلسلات منشورة حالياً.' : 'No series published yet.'}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                            {artistSeries.map((sr) => (
                              <div
                                key={sr.id}
                                onClick={() => { setSelectedArtistId(null); setSelectedSeriesId(sr.id); setTab('series'); }}
                                className="rounded-2xl bg-zinc-900/80 border border-zinc-800 hover:border-violet-500/60 overflow-hidden cursor-pointer transition group"
                              >
                                <div className="relative h-44 bg-zinc-950 overflow-hidden">
                                  {(sr.bannerUrl || sr.posterUrl) && (
                                    <img src={sr.bannerUrl || sr.posterUrl || ''} alt={sr.title} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                                  )}
                                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/70 text-[11px] font-bold text-cyan-300">
                                    {sr.totalSeasons} {lang === 'ar' ? 'مواسم' : 'Seasons'}
                                  </span>
                                </div>
                                <div className="p-4">
                                  <div className="font-bold text-white text-sm">{lang === 'ar' ? sr.titleAr : sr.title}</div>
                                  <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{lang === 'ar' ? sr.descriptionAr : sr.description}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* TAKS 9:16 TAB */}
                    {effectiveTab === 'taks' && (
                      <div className="space-y-4">
                        {artistTaks.length === 0 ? (
                          <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
                            {lang === 'ar' ? 'لا توجد تَكّات 9:16 منشورة حالياً.' : 'No 9:16 Taks published yet.'}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                            {artistTaks.map((tk) => (
                              <button
                                key={tk.id}
                                type="button"
                                onClick={() => { setSelectedArtistId(null); setTab('taks'); }}
                                className="rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-violet-500/60 overflow-hidden text-start cursor-pointer group"
                              >
                                <div className="aspect-[9/16] bg-zinc-950 relative overflow-hidden">
                                  {tk.posterUrl ? (
                                    <img src={tk.posterUrl} alt={tk.title} className="w-full h-full object-cover group-hover:scale-105 transition" />
                                  ) : (
                                    <video src={tk.videoUrl} muted playsInline className="w-full h-full object-cover" />
                                  )}
                                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/90 to-transparent">
                                    <div className="text-xs font-bold text-white line-clamp-2">{tk.title}</div>
                                    <div className="text-[10px] text-zinc-300 mt-0.5">{tk.views.toLocaleString()} {lang === 'ar' ? 'مشاهدة' : 'views'}</div>
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* ABOUT & IDENTAY.COM DIGITAL PASSPORT TAB */}
                    {effectiveTab === 'about' && (
                      <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
                        <IdentayVerificationBadge
                          lang={lang}
                          artist={selectedArtist}
                          parentStudio={parentLabel}
                          mode="card"
                          onOpenStudio={(sid) => openArtistProfile(sid)}
                        />
                        <div className="pt-2 border-t border-zinc-800 space-y-1.5">
                          <div className="text-xs font-bold text-zinc-400">{lang === 'ar' ? 'نبذة عن الفنان / الاستوديو' : 'Biography'}</div>
                          <p className="text-sm text-zinc-300 leading-relaxed">{selectedArtist.bio}</p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Tracks Grid — shown on Videos (16:9) or Audio tabs (with instant in-page search filter) */}
              {(artistProfileTab === 'videos' || artistProfileTab === 'audio') && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Disc3 className="w-5 h-5 text-violet-400" />
                    {artistProfileTab === 'videos'
                      ? (lang === 'ar' ? 'فيديوهات 16:9' : 'Videos 16:9')
                      : (lang === 'ar' ? 'جميع الأغاني والصوتيات' : 'All Audio & Music')}
                  </h2>
                </div>

                {selectedArtistTracks.filter((tr) => {
                  const q = artistPageSearch.trim().toLowerCase();
                  if (q && !`${tr.title} ${tr.genre} ${tr.artistName}`.toLowerCase().includes(q)) return false;
                  if (artistProfileTab === 'videos') return Boolean(tr.hasVideo);
                  return true;
                }).length === 0 ? (
                  <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
                    {lang === 'ar'
                      ? `لا توجد إصدارات مطابقة في هذا التبويب لـ ${selectedArtist.name}.`
                      : `No matching releases in this tab for ${selectedArtist.name}.`}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {selectedArtistTracks
                      .filter((tr) => {
                        const q = artistPageSearch.trim().toLowerCase();
                        if (q && !`${tr.title} ${tr.genre} ${tr.artistName}`.toLowerCase().includes(q)) return false;
                        if (artistProfileTab === 'videos') return Boolean(tr.hasVideo);
                        return true;
                      })
                      .map((track) => {
                      const active = currentTrack?.id === track.id;
                      return (
                        <div
                          key={track.id}
                          className={`group rounded-2xl bg-zinc-900/80 border transition overflow-hidden flex flex-col ${
                            active ? 'border-violet-500 shadow-lg shadow-violet-500/10' : 'border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div
                            onClick={() => handlePlayTrack(track)}
                            className={`relative h-40 bg-gradient-to-br ${track.coverGradient} p-4 flex flex-col justify-between cursor-pointer overflow-hidden`}
                          >
                            {track.coverUrl && (
                              <img
                                src={track.coverUrl}
                                alt={track.title}
                                className="absolute inset-0 w-full h-full object-cover opacity-85 group-hover:scale-105 transition duration-500"
                              />
                            )}
                            <div className="relative z-10 flex items-center justify-between">
                              <span className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[11px] font-medium text-white">
                                {track.releaseType || 'Single'} • {track.genre}
                              </span>
                              {track.hasVideo && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] font-semibold text-cyan-300">
                                  <Video className="w-3 h-3" /> {lang === 'ar' ? 'فيديو كامل' : 'Full Video'}
                                </span>
                              )}
                            </div>
                            <div className="relative z-10 flex items-end justify-between">
                              <div className="text-xs font-medium text-white/90 bg-black/45 backdrop-blur-md px-2.5 py-1 rounded-lg">
                                {track.plays.toLocaleString()} {lang === 'ar' ? 'تشغيل' : 'plays'}
                              </div>
                              <div className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shadow-xl group-hover:scale-105 transition">
                                {active && isPlaying ? (
                                  <Pause className="w-5 h-5 fill-current" />
                                ) : (
                                  <Play className="w-5 h-5 fill-current ml-0.5" />
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <h3 className="font-bold text-white text-base truncate">{track.title}</h3>
                                {track.explicit && (
                                  <span className="px-1.5 py-0.5 rounded bg-zinc-700 text-[10px] font-bold text-zinc-200 shrink-0">
                                    E
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => openArtistProfile(track.artistId)}
                                className="text-xs text-zinc-400 hover:text-violet-300 hover:underline mt-0.5 cursor-pointer"
                              >
                                {track.artistName}
                              </button>
                            </div>
                            <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80 gap-2">
                              <button
                                onClick={() => handleLike(track)}
                                className="flex items-center gap-1 text-xs text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                              >
                                <Heart className="w-3.5 h-3.5" /> {track.likes.toLocaleString()}
                              </button>
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => setTipModalTrack(track)}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-medium transition cursor-pointer"
                                >
                                  <DollarSign className="w-3.5 h-3.5" /> {lang === 'ar' ? 'دعم' : 'Tip'}
                                </button>
                                <button
                                  onClick={() => setLicenseModalTrack(track)}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-medium transition cursor-pointer"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" /> {lang === 'ar' ? `ترخيص $${track.licensePriceUsd}` : `License $${track.licensePriceUsd}`}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              )}
            </div>
          )}

          {/* TAKS TAB (9:16 VERTICAL SMART BEHAVIOR FEED) */}
          {!selectedArtist && tab === 'taks' && (
            <TaksFeed
              lang={lang}
              onToast={showToast}
              onOpenLinkedTrack={(trackId) => {
                const found = allTracks.find((tr) => tr.id === trackId);
                if (found) {
                  if (found.hasVideo) handleOpenVideo(found);
                  else handlePlayTrack(found);
                }
              }}
              onOpenLinkedSeries={(sid) => {
                setIsPlaying(false);
                setCurrentTrack(null);
                setSelectedSeriesId(sid);
                setTab('series');
              }}
            />
          )}

          {/* AI SERIES TAB (NETFLIX / SHAHID STYLE SHOWS & EPISODES) */}
          {!selectedArtist && tab === 'series' && (
            <SeriesHub
              lang={lang}
              seriesList={seriesList}
              initialSeriesId={selectedSeriesId}
              onPlayEpisode={handlePlaySeriesEpisode}
            />
          )}

          {/* AI ORIGINALS TAB (NON-MUSIC AI CONTENT: COMEDY SKETCHES, AI DOCUMENTARY, SHORT FILMS, PODCASTS, KIDS) */}
          {!selectedArtist && tab === 'originals' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-white">
                    {lang === 'ar' ? 'عروض AI (محتوى غير غنائي)' : 'AI Originals (Non-Music Shows)'}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    {lang === 'ar'
                      ? 'سكيتشات كوميدية، وثائقيات AI، أفلام قصيرة، وبودكاست — منفصلة تماماً عن الأغاني.'
                      : 'AI Comedy Sketches, AI Documentaries, Short Films, Podcasts & Kids — cleanly separated from music.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {ORIGINALS_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setOriginalsCategory(c.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                        originalsCategory === c.id
                          ? 'bg-white text-black'
                          : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:bg-zinc-800'
                      }`}
                    >
                      {lang === 'ar' ? c.ar : c.en}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const originals = allTracks.filter((tr) => {
                  const isOriginal = NON_MUSIC_CAT_SET.has(tr.category || '');
                  if (!isOriginal) return false;
                  return originalsCategory === 'All' || tr.category === originalsCategory;
                });
                if (!originals.length) {
                  return (
                    <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-10 text-center text-sm text-zinc-400">
                      {lang === 'ar'
                        ? 'لا يوجد محتوى في هذا التصنيف حالياً — يمكنك رفعه مباشرة من بوابة الفنانين (/pro).'
                        : 'No shows in this category yet — creators can publish directly from /pro.'}
                    </div>
                  );
                }
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {originals.map((tr) => (
                      <VideoCard
                        key={tr.id}
                        track={tr}
                        lang={lang}
                        isActive={currentTrack?.id === tr.id && videoPageOpen}
                        isPlaying={isPlaying}
                        menuOpen={openMenuTrackId === tr.id}
                        artistAvatar={ARTIST_AVATARS[tr.artistId]}
                        onOpenVideo={handleOpenVideo}
                        onSelectArtist={openArtistProfile}
                        onToggleMenu={() => setOpenMenuTrackId(openMenuTrackId === tr.id ? null : tr.id)}
                        onCloseMenu={() => setOpenMenuTrackId(null)}
                        onLike={handleLike}
                        onAddToPlaylist={handleAddToFirstPlaylist}
                        onOpenComments={openCommentsModal}
                        onOpenTip={(item) => setTipModalTrack(item)}
                        onOpenLicense={(item) => setLicenseModalTrack(item)}
                        onOpenReport={(item) => setReportModalTrack(item)}
                      />
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* DISCOVER & VIDEOS TABS */}
          {!selectedArtist && (tab === 'discover' || tab === 'videos') && (
            <div className="space-y-8">
              {/* COLORFUL MULTI-PHOTO MOSAIC HERO HEADER */}
              {tab === 'discover' && (
                <div className="space-y-8">
                  <div className="hero-dark-surface relative rounded-3xl overflow-hidden border border-white/10 min-h-[340px] md:min-h-[400px] flex items-center shadow-2xl bg-zinc-950">
                    {/* Artistic Angled Photo Collage Background */}
                    <div className="absolute -inset-6 grid grid-cols-4 gap-3 -rotate-3 scale-105 opacity-75 pointer-events-none select-none">
                      <div className="space-y-3 -mt-6">
                        <img src="/images/nova-cover.jpg" alt="" className="w-full h-48 object-cover rounded-2xl shadow-lg" />
                        <img src="/images/hero-stage.jpg" alt="" className="w-full h-48 object-cover rounded-2xl shadow-lg" />
                      </div>
                      <div className="space-y-3 mt-4">
                        <img src="/images/layla-cover.jpg" alt="" className="w-full h-52 object-cover rounded-2xl shadow-lg" />
                        <img src="/images/kairo-cover.jpg" alt="" className="w-full h-44 object-cover rounded-2xl shadow-lg" />
                      </div>
                      <div className="space-y-3 -mt-4">
                        <img src="/images/kairo-cover.jpg" alt="" className="w-full h-44 object-cover rounded-2xl shadow-lg" />
                        <img src="/images/nova-cover.jpg" alt="" className="w-full h-52 object-cover rounded-2xl shadow-lg" />
                      </div>
                      <div className="space-y-3 mt-2">
                        <img src="/images/hero-stage.jpg" alt="" className="w-full h-48 object-cover rounded-2xl shadow-lg" />
                        <img src="/images/layla-cover.jpg" alt="" className="w-full h-48 object-cover rounded-2xl shadow-lg" />
                      </div>
                    </div>

                    {/* Rich Colorful Gradient Overlay (Violet / Fuchsia / Cyan / Deep Dark) */}
                    <div className="absolute inset-0 bg-gradient-to-br from-violet-950/90 via-zinc-950/75 to-fuchsia-950/80" />
                    <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent" />
                    <div className="absolute -top-24 -start-24 w-96 h-96 bg-violet-600/30 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute -bottom-24 -end-24 w-96 h-96 bg-cyan-500/25 rounded-full blur-3xl pointer-events-none" />

                    {/* Foreground Typography, Glass Icons & CTA Buttons */}
                    <div className="relative z-10 w-full p-7 md:p-12 flex flex-col items-start justify-center gap-6 max-w-3xl">
                      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-semibold text-white">
                        <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
                        <span>
                          {lang === 'ar'
                            ? 'منصة دُم تَك العالمية لموسيقى وفيديو الذكاء الاصطناعي'
                            : 'DomTak.ai — Global AI Music & Video Platform'}
                        </span>
                      </div>

                      <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight leading-[1.15] drop-shadow-lg">
                        {lang === 'ar'
                          ? 'منصة المبدعين والفنانين الافتراضيين — مسلسلات، أفلام، موسيقى وتَكّات.'
                          : 'The Home of Virtual Creators — AI Series, Films, Music & Taks.'}
                      </h1>

                      <p className="text-sm md:text-base text-zinc-200/90 leading-relaxed max-w-2xl">
                        {lang === 'ar'
                          ? 'شاهد المسلسلات والأفلام والكليبات والحفلات بالصوت والفيديو الكامل، أو أنتج أعمالك بالكامل من استوديو DomTak AI.'
                          : 'Stream AI series, films, music videos, and live shows in pure audio & full HD video, or produce your own in DomTak AI Studio.'}
                      </p>

                      {/* Feature Glass Pills with Icons */}
                      <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-zinc-100">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/40 backdrop-blur-md border border-white/10">
                          <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                          {lang === 'ar' ? 'وضع السيارة الصوتي' : 'Car Mode Audio'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/40 backdrop-blur-md border border-white/10">
                          <Video className="w-3.5 h-3.5 text-cyan-400" />
                          {lang === 'ar' ? 'فيديو كليبات Full HD' : 'Full HD Videos'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/40 backdrop-blur-md border border-white/10">
                          <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />
                          {lang === 'ar' ? 'محتوى موثق وقانوني' : 'Verified & Copyright-Clean'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/40 backdrop-blur-md border border-white/10">
                          <Crown className="w-3.5 h-3.5 text-amber-400" />
                          {lang === 'ar' ? 'باقات من $2.99' : 'Plans from $2.99'}
                        </span>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {tracks[0] && (
                          <button
                            onClick={() => handlePlayTrack(tracks[0])}
                            className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-500 hover:opacity-95 text-white font-extrabold text-sm shadow-xl shadow-fuchsia-600/25 transition cursor-pointer"
                          >
                            <Play className="w-4 h-4 fill-current" />
                            {lang === 'ar' ? 'ابدأ الاستماع الآن' : 'Start Listening'}
                          </button>
                        )}
                        <button
                          onClick={() => setPortal('pro')}
                          className="px-5 py-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white font-bold text-sm transition cursor-pointer"
                        >
                          {t.portalPro}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Circular Featured Virtual Stars Row (Spotify / Anghami Style) */}
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold text-white">
                        {lang === 'ar' ? 'نجوم دُم تَك الافتراضيين والليبلز' : 'Featured Virtual Stars & Labels'}
                      </h2>
                      <button
                        onClick={() => handleNavChange('personas')}
                        className="text-xs font-semibold text-violet-400 hover:text-violet-300 cursor-pointer"
                      >
                        {lang === 'ar' ? 'عرض الكل' : 'See All'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {artists.slice(0, 4).map((artist) => (
                        <button
                          key={artist.id}
                          type="button"
                          onClick={() => openArtistProfile(artist.id)}
                          className="group rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800/80 hover:border-violet-500/50 p-4 flex flex-col items-center text-center transition cursor-pointer"
                        >
                          <div className="w-24 h-24 md:w-28 md:h-28 rounded-full overflow-hidden border-2 border-white/10 group-hover:border-violet-400 transition shadow-xl">
                            {ARTIST_AVATARS[artist.id] ? (
                              <img
                                src={ARTIST_AVATARS[artist.id]}
                                alt={artist.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                              />
                            ) : (
                              <div className={`w-full h-full bg-gradient-to-br ${artist.avatarGradient} flex items-center justify-center`}>
                                <Sparkles className="w-8 h-8 text-white" />
                              </div>
                            )}
                          </div>
                          <div className="font-bold text-sm text-white mt-3 truncate w-full">{artist.name}</div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            {artist.accountType === 'ai_label'
                              ? lang === 'ar'
                                ? 'شركة إنتاج'
                                : 'Record Label'
                              : artist.genre}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Genre Chips (100% AR/EN) */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {GENRES.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setSelectedGenre(g.id)}
                    className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                      selectedGenre === g.id
                        ? 'bg-white text-black'
                        : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {lang === 'ar' ? g.ar : g.en}
                  </button>
                ))}
              </div>

              {/* Videos Tab -> YouTube 16:9 Video Cards | Home Tab -> Separated Video Row (16:9) + Audio Row (1:1) */}
              {tab === 'videos' ? (
                <div>
                  <h2 className="text-lg font-bold text-white mb-4">{t.videosTitle}</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {tracks.map((track) => (
                      <VideoCard
                        key={track.id}
                        track={track}
                        lang={lang}
                        isActive={currentTrack?.id === track.id && playMode === 'video'}
                        isPlaying={isPlaying}
                        menuOpen={openMenuTrackId === track.id}
                        artistAvatar={ARTIST_AVATARS[track.artistId]}
                        onOpenVideo={handleOpenVideo}
                        onSelectArtist={openArtistProfile}
                        onToggleMenu={() => setOpenMenuTrackId(openMenuTrackId === track.id ? null : track.id)}
                        onCloseMenu={() => setOpenMenuTrackId(null)}
                        onLike={handleLike}
                        onAddToPlaylist={handleAddToFirstPlaylist}
                        onOpenComments={openCommentsModal}
                        onOpenTip={(tr) => setTipModalTrack(tr)}
                        onOpenLicense={(tr) => setLicenseModalTrack(tr)}
                        onOpenReport={(tr) => setReportModalTrack(tr)}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-10">
                  {/* Section 1: Featured Videos (16:9 YouTube Cards — ALWAYS opens Video Watch Page!) */}
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold text-white">
                        {lang === 'ar' ? 'فيديوهات مميزة' : 'Featured Videos'}
                      </h2>
                      <button
                        type="button"
                        onClick={() => handleNavChange('videos')}
                        className="text-xs font-semibold text-violet-400 hover:text-violet-300 cursor-pointer"
                      >
                        {lang === 'ar' ? 'عرض الكل' : 'See All'}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {tracks
                        .filter((tr) => tr.hasVideo)
                        .map((track) => (
                          <VideoCard
                            key={`vid-${track.id}`}
                            track={track}
                            lang={lang}
                            isActive={currentTrack?.id === track.id && playMode === 'video'}
                            isPlaying={isPlaying}
                            menuOpen={openMenuTrackId === `vid-${track.id}`}
                            artistAvatar={ARTIST_AVATARS[track.artistId]}
                            onOpenVideo={handleOpenVideo}
                            onSelectArtist={openArtistProfile}
                            onToggleMenu={() =>
                              setOpenMenuTrackId(openMenuTrackId === `vid-${track.id}` ? null : `vid-${track.id}`)
                            }
                            onCloseMenu={() => setOpenMenuTrackId(null)}
                            onLike={handleLike}
                            onAddToPlaylist={handleAddToFirstPlaylist}
                            onOpenComments={openCommentsModal}
                            onOpenTip={(tr) => setTipModalTrack(tr)}
                            onOpenLicense={(tr) => setLicenseModalTrack(tr)}
                            onOpenReport={(tr) => setReportModalTrack(tr)}
                          />
                        ))}
                    </div>
                  </div>

                  {/* Section 2: Audio Tracks (1:1 Spotify Cards — Pure Audio, NO "Video" badge!) */}
                  <div>
                    <h2 className="text-lg font-bold text-white mb-4">
                      {lang === 'ar' ? 'أغاني للاستماع (صوت)' : 'Listen • Audio Releases'}
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5">
                      {tracks.map((track) => {
                        const active = currentTrack?.id === track.id && playMode === 'audio';
                        const menuOpen = openMenuTrackId === track.id;
                        return (
                          <div
                            key={track.id}
                            className={`group relative rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border transition p-3.5 flex flex-col ${
                              active ? 'border-violet-500/70 bg-zinc-900' : 'border-zinc-800/70 hover:border-zinc-700'
                            }`}
                          >
                            <div
                              onClick={() => handlePlayAudio(track)}
                              className={`relative aspect-square rounded-xl bg-gradient-to-br ${track.coverGradient} overflow-hidden cursor-pointer shadow-lg`}
                            >
                              {track.coverUrl && (
                                <img
                                  src={track.coverUrl}
                                  alt={track.title}
                                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                />
                              )}
                              <div
                                className={`absolute bottom-2.5 end-2.5 w-11 h-11 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black flex items-center justify-center shadow-2xl transition duration-200 ${
                                  active
                                    ? 'opacity-100 translate-y-0'
                                    : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
                                }`}
                              >
                                {active && isPlaying ? (
                                  <Pause className="w-5 h-5 fill-current" />
                                ) : (
                                  <Play className="w-5 h-5 fill-current ms-0.5" />
                                )}
                              </div>
                            </div>

                            <div className="pt-3 flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <h3 className="font-bold text-white text-sm truncate">{track.title}</h3>
                                  {track.explicit && (
                                    <span className="px-1 py-0.5 rounded bg-zinc-700 text-[9px] font-bold text-zinc-200 shrink-0">
                                      E
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openArtistProfile(track.artistId)}
                                  className="text-xs text-zinc-400 hover:text-white hover:underline mt-0.5 cursor-pointer truncate block text-start"
                                >
                                  {track.artistName}
                                </button>
                              </div>

                              <div className="relative shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setOpenMenuTrackId(menuOpen ? null : track.id)}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
                                  title={lang === 'ar' ? 'المزيد' : 'More'}
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>

                                {menuOpen && (
                                  <>
                                    <div className="fixed inset-0 z-20" onClick={() => setOpenMenuTrackId(null)} />
                                    <div className="absolute end-0 bottom-10 z-30 w-48 rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 text-xs space-y-0.5">
                                      <button
                                        onClick={() => {
                                          handleLike(track);
                                          setOpenMenuTrackId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                                      >
                                        <Heart className="w-3.5 h-3.5 text-rose-400" />
                                        {lang === 'ar' ? `إعجاب (${track.likes})` : `Like (${track.likes})`}
                                      </button>
                                      <button
                                        onClick={() => {
                                          handleAddToFirstPlaylist(track);
                                          setOpenMenuTrackId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5 text-emerald-400" />
                                        {lang === 'ar' ? 'إضافة للمكتبة' : 'Save to Library'}
                                      </button>
                                      <button
                                        onClick={() => {
                                          openCommentsModal(track);
                                          setOpenMenuTrackId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                                      >
                                        <MessageSquare className="w-3.5 h-3.5 text-violet-400" />
                                        {lang === 'ar' ? 'التعليقات' : 'Comments'}
                                      </button>
                                      <button
                                        onClick={() => {
                                          setTipModalTrack(track);
                                          setOpenMenuTrackId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-amber-300 cursor-pointer"
                                      >
                                        <DollarSign className="w-3.5 h-3.5" />
                                        {lang === 'ar' ? 'دعم الفنان' : 'Support Artist'}
                                      </button>
                                      <button
                                        onClick={() => {
                                          setLicenseModalTrack(track);
                                          setOpenMenuTrackId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-emerald-300 cursor-pointer"
                                      >
                                        <FileCheck2 className="w-3.5 h-3.5" />
                                        {lang === 'ar'
                                          ? `ترخيص تجاري ($${track.licensePriceUsd})`
                                          : `Sync License ($${track.licensePriceUsd})`}
                                      </button>
                                      <button
                                        onClick={() => {
                                          setReportModalTrack(track);
                                          setOpenMenuTrackId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-rose-400 cursor-pointer"
                                      >
                                        <Flag className="w-3.5 h-3.5" />
                                        {lang === 'ar' ? 'تبليغ (48 ساعة)' : 'Report (48h SLA)'}
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PLAYLISTS TAB (Listeners & Car Mode) */}
          {!selectedArtist && tab === 'playlists' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">
                    {lang === 'ar' ? 'قوائم التشغيل وقوائم السيارة' : 'Listener Playlists & Driving Mixes'}
                  </h1>
                  <p className="text-sm text-zinc-400 mt-1">
                    {lang === 'ar'
                      ? 'أنشئ قوائمك المخصصة لوضع السيارة وشارك أغانيك المفضلة.'
                      : 'Build custom playlists for Car Mode or share your favorite tracks.'}
                  </p>
                </div>
                <form onSubmit={handleCreatePlaylist} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder={lang === 'ar' ? 'اسم قائمة التشغيل...' : 'New playlist name...'}
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs cursor-pointer"
                  >
                    {lang === 'ar' ? '+ إنشاء' : '+ Create'}
                  </button>
                </form>
              </div>

              {playlists.length === 0 ? (
                <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-sm text-zinc-400">
                  No playlists yet. Register or Sign In and create your first Driving Mix!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {playlists.map((pl) => (
                    <div key={pl.id} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="font-bold text-white text-base">{pl.name}</h3>
                          <p className="text-xs text-zinc-400">{pl.description || `${pl.tracks.length} tracks`}</p>
                        </div>
                        {pl.tracks[0] && (
                          <button
                            onClick={() => handlePlayTrack(pl.tracks[0])}
                            className="p-2.5 rounded-full bg-emerald-500 text-black cursor-pointer"
                          >
                            <Play className="w-4 h-4 fill-current" />
                          </button>
                        )}
                      </div>
                      <div className="space-y-2">
                        {pl.tracks.length === 0 ? (
                          <div className="text-xs text-zinc-500">Click the + icon on any track in Discover to add it here.</div>
                        ) : (
                          pl.tracks.map((tr) => (
                            <div
                              key={tr.id}
                              onClick={() => handlePlayTrack(tr)}
                              className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800/70 cursor-pointer text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">{tr.title}</div>
                                <div className="text-zinc-400 truncate">{tr.artistName}</div>
                              </div>
                              <Play className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PERSONAS & LABELS TAB */}
          {!selectedArtist && tab === 'personas' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white">
                  {lang === 'ar' ? 'الفنانون وشركات الإنتاج' : 'AI Personas & Record Labels'}
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  {lang === 'ar'
                    ? 'اضغط على أي فنان أو شركة إنتاج لعرض وتشغيل جميع إصداراته.'
                    : 'Click any AI Persona or Record Label to browse and play all of their releases.'}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {artists.map((artist) => {
                  const count =
                    artist.accountType === 'ai_label'
                      ? allTracks.filter((t) => artists.some((p) => p.labelId === artist.id && p.id === t.artistId)).length
                      : allTracks.filter((t) => t.artistId === artist.id).length;
                  return (
                    <div
                      key={artist.id}
                      onClick={() => openArtistProfile(artist.id)}
                      className="rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-zinc-800 hover:border-violet-500/60 p-5 flex items-start gap-4 transition cursor-pointer"
                    >
                      <div
                        className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${artist.avatarGradient} shrink-0 flex items-center justify-center shadow-lg overflow-hidden border border-white/10`}
                      >
                        {ARTIST_AVATARS[artist.id] ? (
                          <img
                            src={ARTIST_AVATARS[artist.id]}
                            alt={artist.name}
                            className="w-full h-full object-cover"
                          />
                        ) : artist.accountType === 'ai_label' ? (
                          <Building2 className="w-7 h-7 text-white" />
                        ) : (
                          <Sparkles className="w-7 h-7 text-white" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-white text-base">{artist.name}</h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/20 text-violet-300 uppercase">
                            {artist.accountType === 'ai_label' ? (lang === 'ar' ? 'استوديو إنتاج' : 'AI Studio') : lang === 'ar' ? 'فنان AI' : 'AI Artist'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-800 text-zinc-300">
                            {count} {lang === 'ar' ? 'إصدار' : count === 1 ? 'track' : 'tracks'}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-400 mt-0.5">
                          {artist.handle} • {artist.genre}
                        </div>
                        <p className="text-xs text-zinc-300 mt-2 leading-relaxed">{artist.bio}</p>
                        <div className="flex items-center gap-4 mt-3 text-xs text-zinc-400">
                          <span>{artist.followers.toLocaleString()} {lang === 'ar' ? 'متابع' : 'followers'}</span>
                          <span>•</span>
                          <span>{artist.monthlyListeners.toLocaleString()} {lang === 'ar' ? 'مستمع شهرياً' : 'monthly listeners'}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* CONSUMER PRICING TAB */}
          {!selectedArtist && tab === 'pricing' && (
            <ConsumerPricing
              lang={lang}
              currentUser={currentUser}
              onSelectPlan={handleSelectPlan}
              onRequireSignIn={() => setShowConsumerAuth(true)}
            />
          )}

          {/* Global Standard Website Footer (Spotify / YouTube Style Business Portal Links) */}
          <footer className="mt-16 pt-8 border-t border-zinc-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-zinc-400">
            <DomTakLogo size="sm" lang={lang} />
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => setPortal('pro')}
                className="hover:text-white font-semibold transition cursor-pointer flex items-center gap-1.5"
              >
                <UploadCloud className="w-3.5 h-3.5 text-violet-400" />
                {lang === 'ar' ? 'دُم تَك للفنانين والليبلز' : 'DomTak for Artists & Labels'}
              </button>
              <button
                type="button"
                onClick={() => setPortal('ads')}
                className="hover:text-white font-semibold transition cursor-pointer flex items-center gap-1.5"
              >
                <Megaphone className="w-3.5 h-3.5 text-cyan-400" />
                {lang === 'ar' ? 'إعلانات دُم تَك (للمعلنين)' : 'DomTak Ads'}
              </button>
              <button
                type="button"
                onClick={() => handleNavChange('pricing')}
                className="hover:text-white font-semibold transition cursor-pointer"
              >
                {lang === 'ar' ? 'اشتراكات دُم تَك+' : 'DomTak+ Plans'}
              </button>
              <button
                type="button"
                onClick={() => setLegalModalTab('terms')}
                className="hover:text-white font-semibold transition cursor-pointer"
              >
                {lang === 'ar' ? 'الشروط والأحكام' : 'Terms & Conditions'}
              </button>
              <button
                type="button"
                onClick={() => setLegalModalTab('privacy')}
                className="hover:text-white font-semibold transition cursor-pointer"
              >
                {lang === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}
              </button>
              <button
                type="button"
                onClick={() => setShowDevMcpModal(true)}
                className="hover:text-cyan-300 font-semibold transition cursor-pointer"
              >
                {lang === 'ar' ? 'المطورين وMCP' : 'Developers & MCP'}
              </button>
            </div>
          </footer>
        </div>
      </main>

      {/* Incoming Viral Share Dedication Welcome Banner */}
      {dedicationBanner && (
        <div className="fixed top-20 inset-x-4 md:inset-x-auto md:start-1/2 md:-translate-x-1/2 z-[70] max-w-lg rounded-2xl bg-gradient-to-r from-violet-950/95 via-zinc-950/95 to-cyan-950/95 border border-violet-500/45 shadow-2xl px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-extrabold text-violet-300">
              {lang === 'ar'
                ? `${dedicationBanner.from || 'صديقك'} أهداك هذا العمل على دُم تَك.ai`
                : `${dedicationBanner.from || 'Your friend'} dedicated this to you on DomTak.ai`}
            </div>
            {dedicationBanner.msg && <div className="text-xs text-zinc-200">"{dedicationBanner.msg}"</div>}
          </div>
          <button
            type="button"
            onClick={() => setDedicationBanner(null)}
            className="p-1.5 rounded-lg bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Global Standard Developers, API & MCP Docs Modal */}
      {showDevMcpModal && (
        <DevelopersMcpModal
          lang={lang}
          onClose={() => setShowDevMcpModal(false)}
          onOpenProPortal={() => setPortal('pro')}
        />
      )}

      {/* Public Legal, Terms, Privacy & Ethics Center Modal */}
      {legalModalTab && (
        <LegalPolicyModal lang={lang} initialTab={legalModalTab} onClose={() => setLegalModalTab(null)} />
      )}

      {/* Consumer-Only Lightweight Sign In / Sign Up Modal */}
      {showConsumerAuth && (
        <ConsumerAuthModal
          lang={lang}
          onClose={() => setShowConsumerAuth(false)}
          onAuthenticated={handleAuthenticated}
        />
      )}

      {/* Web Monetization Modal: Quick Support + Custom Song/Clip Request (DomTak Payment Protection) */}
      {tipModalTrack && (
        <SupportArtistModal
          lang={lang}
          track={tipModalTrack}
          currentUser={currentUser}
          onClose={() => setTipModalTrack(null)}
          onCompleted={(msg) => {
            showToast(msg);
            loadAll();
          }}
        />
      )}

      {/* Web Monetization Modal: Commercial Sync License (ISRC Required + TikTok/IG/FB Whitelist + Printable Certificate) */}
      {licenseModalTrack && (
        <div
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-base">
                {lang === 'ar' ? 'ترخيص الاستخدام التجاري (Sync License)' : 'Commercial Sync License'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setLicenseModalTrack(null);
                  setIssuedCertificate(null);
                  setLicenseErr(null);
                }}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {issuedCertificate ? (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 space-y-2">
                  <div className="text-emerald-400 font-extrabold">
                    {lang === 'ar' ? '✓ تم إصدار شهادة الترخيص بنجاح!' : '✓ Sync License Certificate Issued!'}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">{lang === 'ar' ? 'رقم الشهادة:' : 'Certificate ID:'}</span>
                    <span className="font-mono font-bold text-violet-400">{issuedCertificate.certificateId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">ISRC:</span>
                    <span className="font-mono font-bold text-white">{issuedCertificate.isrc}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">{lang === 'ar' ? 'المشتري:' : 'Licensee:'}</span>
                    <span className="font-bold text-white">{issuedCertificate.buyerName}</span>
                  </div>
                  {(issuedCertificate.whitelist.tiktok || issuedCertificate.whitelist.instagram || issuedCertificate.whitelist.facebook) && (
                    <div className="pt-2 border-t border-zinc-800 text-[11px] text-zinc-300 space-y-0.5">
                      <div className="font-bold text-zinc-400">{lang === 'ar' ? 'حسابات القائمة البيضاء (Whitelist):' : 'Whitelisted Accounts:'}</div>
                      {issuedCertificate.whitelist.tiktok && <div>TikTok: {issuedCertificate.whitelist.tiktok}</div>}
                      {issuedCertificate.whitelist.instagram && <div>Instagram: {issuedCertificate.whitelist.instagram}</div>}
                      {issuedCertificate.whitelist.facebook && <div>Facebook: {issuedCertificate.whitelist.facebook}</div>}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handlePrintCertificate(issuedCertificate)}
                  className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs cursor-pointer"
                >
                  {lang === 'ar' ? 'طباعة / حفظ شهادة الترخيص الرسمية (PDF)' : 'Print / Save Official Certificate (PDF)'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmLicense} className="space-y-3.5">
                <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs space-y-1.5">
                  <div className="font-semibold text-white">{licenseModalTrack.title}</div>
                  <div className="text-zinc-400">
                    {lang === 'ar' ? 'الفنان:' : 'Artist:'} {licenseModalTrack.artistName}
                  </div>
                  <div className="text-zinc-300 font-mono text-[11px]">
                    ISRC:{' '}
                    {licenseModalTrack.isrc && licenseModalTrack.isrc !== 'NONE' ? (
                      <span className="text-violet-400 font-bold">{licenseModalTrack.isrc}</span>
                    ) : (
                      <span className="text-rose-400 font-bold">
                        {lang === 'ar' ? 'غير متوفر — الترخيص يتطلب كود ISRC' : 'Missing — ISRC required for licensing'}
                      </span>
                    )}
                  </div>
                  <div className="text-zinc-400 pt-1 leading-relaxed text-[11px]">
                    {lang === 'ar'
                      ? 'ترخيص استخدام تجاري غير حصري يشمل القائمة البيضاء (Whitelist) على TikTok و Instagram و Facebook + شهادة ترخيص رسمية.'
                      : 'Non-exclusive commercial sync license with Whitelist clearance on TikTok, Instagram & Facebook + official certificate.'}
                  </div>
                </div>

                {licenseErr && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-400">
                    {licenseErr}
                  </div>
                )}

                <input
                  type="text"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder={lang === 'ar' ? 'اسم الشركة أو البراند المشتري *' : 'Company / Brand Name *'}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white"
                />

                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-bold text-zinc-400">
                    {lang === 'ar'
                      ? 'حسابات النشر للقائمة البيضاء — Whitelist (اختياري):'
                      : 'Channels to Whitelist (Optional):'}
                  </div>
                  <input
                    type="text"
                    value={whitelistTiktok}
                    onChange={(e) => setWhitelistTiktok(e.target.value)}
                    placeholder={lang === 'ar' ? 'حساب أو رابط TikTok (مثال: @mybrand)' : 'TikTok handle or URL (@mybrand)'}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={whitelistInstagram}
                    onChange={(e) => setWhitelistInstagram(e.target.value)}
                    placeholder={lang === 'ar' ? 'حساب أو رابط Instagram (مثال: @mybrand)' : 'Instagram handle or URL (@mybrand)'}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={whitelistFacebook}
                    onChange={(e) => setWhitelistFacebook(e.target.value)}
                    placeholder={lang === 'ar' ? 'رابط صفحة Facebook' : 'Facebook Page URL'}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!licenseModalTrack.isrc || licenseModalTrack.isrc === 'NONE'}
                  className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-extrabold text-xs cursor-pointer"
                >
                  {lang === 'ar'
                    ? `شراء الترخيص وإصدار الشهادة — $${licenseModalTrack.licensePriceUsd}`
                    : `Purchase License & Issue Certificate — $${licenseModalTrack.licensePriceUsd}`}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Track Comments Modal */}
      {commentModalTrack && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-base truncate">Comments — {commentModalTrack.title}</h3>
              <button onClick={() => setCommentModalTrack(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2.5 pr-1">
              {comments.length === 0 ? (
                <div className="text-xs text-zinc-500">Be the first to comment on this track!</div>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-violet-300">{c.authorName}</span>
                      <span className="text-[10px] text-zinc-500">@{c.timestampSec}s</span>
                    </div>
                    <p className="text-zinc-200 mt-1">{c.body}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handlePostComment} className="flex gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-violet-600 text-white font-bold text-xs cursor-pointer">
                Post
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 48-Hour DMCA / Takedown Report Modal */}
      {reportModalTrack && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-base">Report Violation (48h SLA)</h3>
              <button type="button" onClick={() => setReportModalTrack(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              DomTak.ai enforces DMCA &amp; TAKE IT DOWN Act compliance with 48-hour review and removal.
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
            >
              <option>Unauthorized Voice/Likeness (Deepfake)</option>
              <option>Copyright / Plagiarism Infringement (DMCA)</option>
              <option>Missing AI Disclosure (EU AI Act)</option>
              <option>Abusive / Prohibited Content</option>
            </select>
            <input
              type="email"
              required
              value={reportEmail}
              onChange={(e) => setReportEmail(e.target.value)}
              placeholder="Your Contact Email *"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
            />
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Provide details or proof of ownership..."
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white resize-none"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer">
              Submit Takedown Notice
            </button>
          </form>
        </div>
      )}

      {/* Persistent Audio Player + Dedicated Video Watch Page */}
      <HybridPlayer
        lang={lang}
        track={currentTrack}
        playMode={playMode}
        videoPageOpen={videoPageOpen}
        onCloseVideoPage={() => {
          setVideoPageOpen(false);
          setIsPlaying(false);
          setCurrentTrack(null);
          setActiveSeriesContext(null);
        }}
        allTracks={allTracks}
        activeSeries={activeSeriesContext?.series || null}
        activeEpisodeId={activeSeriesContext?.episodeId || null}
        onSelectSeriesEpisode={handlePlaySeriesEpisode}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying(!isPlaying)}
        onNext={handleNext}
        onPrev={handlePrev}
        onLike={handleLike}
        onOpenTip={(t) => setTipModalTrack(t)}
        onOpenLicense={(t) => setLicenseModalTrack(t)}
        onSelectArtist={openArtistProfile}
        onSelectVideo={handleOpenVideo}
        onSelectHashtag={(genreTag) => {
          setSelectedGenre(genreTag);
          handleNavChange('discover');
        }}
      />
    </div>
  );
}
