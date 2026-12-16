import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Clapperboard,
  Disc3,
  Loader2,
  Mic2,
  Music2,
  Pin,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UploadCloud,
  Rocket,
  X,
  MessageSquare
} from 'lucide-react';
import type { Artist } from '../types';
import type { Lang } from '../i18n';
import { DomTakSelect } from './DomTakSelect';
import { CreditConfirmModal, DomTakPricePill, emitCreditsUpdated } from './CreditConfirmModal';
import { DomTakConfirmModal } from './DomTakConfirmModal';
import { DomTakVoiceMicButton } from './DomTakVoiceMicButton';
import { CinaChatWorkspace } from './CinaChatWorkspace';
import { DomTakAudioPlayer } from './DomTakMediaPlayer';

interface LyriaStylePreset {
  id: string;
  artistId: string | null;
  name: string;
  genre: string;
  mood: string;
  bpm: number;
  vocalProfile: string;
  instruments: string[];
  instrumentalOnly: boolean;
  negativePrompt: string;
  stylePrompt: string;
  isDefault: boolean;
}

interface LyriaGenerationRow {
  id: string;
  artistId: string;
  artistName: string;
  title: string;
  modelId: string;
  lyrics?: string;
  instrumentalOnly: boolean;
  durationSec: number;
  audioUrl: string | null;
  coverUrl?: string | null;
  status: string;
  vaultState?: 'draft' | 'approved' | 'published';
  pinned?: boolean;
  expiresAt?: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface LibrarySongPayload {
  id: string;
  title: string;
  audioUrl: string;
  coverUrl?: string | null;
  lyrics?: string;
}

interface LyriaMusicStudioProps {
  lang: Lang;
  artist: Artist | null;
  artists?: Artist[];
  onPublished?: () => void;
  onSendSongToPublish?: (song: LibrarySongPayload) => void;
  onSendSongToAlbum?: (song: LibrarySongPayload) => void;
  onSendSongToCina?: (song: LibrarySongPayload) => void;
}

const INSTRUMENT_CHOICES = [
  { id: 'Oud', ar: 'عود', en: 'Oud' },
  { id: 'Ney', ar: 'ناي', en: 'Ney' },
  { id: 'Qanun', ar: 'قانون', en: 'Qanun' },
  { id: 'Buzuq', ar: 'بزق', en: 'Buzuq' },
  { id: 'Oriental Violin', ar: 'كمان شرقي', en: 'Oriental Violin' },
  { id: 'Darbuka', ar: 'دربكة / إيقاع شرقي', en: 'Darbuka' },
  { id: 'Daf', ar: 'دف / رق', en: 'Daf / Riq' },
  { id: 'Piano', ar: 'بيانو', en: 'Piano' },
  { id: 'Strings', ar: 'وتريات سينمائية', en: 'Cinema Strings' },
  { id: 'Cello', ar: 'تشيلو', en: 'Cello' },
  { id: 'Saxophone', ar: 'ساكسفون', en: 'Saxophone' },
  { id: 'Electric Guitar', ar: 'جيتار', en: 'Guitar' },
  { id: 'Modern Synth', ar: 'سينث عصري', en: 'Modern Synth' },
  { id: 'Deep Sub Bass', ar: 'باص عميق', en: 'Deep Bass' }
];

export const LyriaMusicStudio: React.FC<LyriaMusicStudioProps> = ({
  lang,
  artist,
  artists = [],
  onPublished,
  onSendSongToPublish,
  onSendSongToAlbum,
  onSendSongToCina
}) => {
  const ar = lang === 'ar';
  const publishableArtists = artists.filter((a) => a.accountType !== 'ai_label');
  const [previewCover, setPreviewCover] = useState<{ url: string; title: string } | null>(null);
  const [confirmDeleteGen, setConfirmDeleteGen] = useState<{ id: string; title: string } | null>(null);
  const [confirmUnpublishGen, setConfirmUnpublishGen] = useState<LyriaGenerationRow | null>(null);
  const [unpublishingId, setUnpublishingId] = useState<string | null>(null);
  const [confirmDeleteCover, setConfirmDeleteCover] = useState<{ id: string; title: string } | null>(null);
  const [regenCoverId, setRegenCoverId] = useState<string | null>(null);
  const [coverPromptOpenId, setCoverPromptOpenId] = useState<string | null>(null);
  const [coverPromptText, setCoverPromptText] = useState<string>('');
  const [directPublishGen, setDirectPublishGen] = useState<LyriaGenerationRow | null>(null);
  const [publishArtistId, setPublishArtistId] = useState<string>('');
  const [publishTitle, setPublishTitle] = useState<string>('');
  const [publishingDirect, setPublishingDirect] = useState(false);
  const [abuHuroofBusy, setAbuHuroofBusy] = useState(false);
  const [lyricsBeforeAbuHuroof, setLyricsBeforeAbuHuroof] = useState<string | null>(null);
  const [abuHuroofAmbiguous, setAbuHuroofAmbiguous] = useState<Array<{ raw: string; suggested: string }>>([]);
  // 2 Clean Modes: 'compose' (Create Song) | 'new_style' (Build & Save a Brand-New Style from Scratch)
  const [studioMode, setStudioMode] = useState<'compose' | 'new_style'>('compose');
  const [cinaSongChatOpen, setCinaSongChatOpen] = useState(false);
  const [freePromptMode, setFreePromptMode] = useState(false);
  const [styles, setStyles] = useState<LyriaStylePreset[]>([]);
  const [generations, setGenerations] = useState<LyriaGenerationRow[]>([]);
  const [selectedStyleId, setSelectedStyleId] = useState<string>('');

  // Song / Style Studio Form State (Default: Vocals & Lyrics — flagship engine chosen automatically)
  const [title, setTitle] = useState('');
  const [instrumentalOnly, setInstrumentalOnly] = useState(false);
  const [genre, setGenre] = useState('');
  const [mood, setMood] = useState('Emotional & Romantic');
  const [bpm, setBpm] = useState('96');
  const [vocalProfile, setVocalProfile] = useState('warm_female');
  const [vocalSignaturePrompt, setVocalSignaturePrompt] = useState('');
  const [savedVocalSignaturePrompt, setSavedVocalSignaturePrompt] = useState('');
  const [savingVocalSig, setSavingVocalSig] = useState(false);
  const [updatingStyle, setUpdatingStyle] = useState(false);
  const [instruments, setInstruments] = useState<string[]>(['Oud', 'Strings', 'Modern Synth']);
  const [customInstruments, setCustomInstruments] = useState('');
  const [stylePrompt, setStylePrompt] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');

  // Save Style State (Artist-specific or Shared across entire Studio)
  const [newStyleName, setNewStyleName] = useState('');
  const [styleScope, setStyleScope] = useState<'artist' | 'studio'>('artist');
  const [savingStyle, setSavingStyle] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [songCreditCost, setSongCreditCost] = useState<number>(50);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 4200);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  useEffect(() => {
    if (!errorMsg) return;
    const t = window.setTimeout(() => setErrorMsg(null), 6000);
    return () => window.clearTimeout(t);
  }, [errorMsg]);

  const authHeaders = (): Record<string, string> => {
    const t = localStorage.getItem('domtak_token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  };

  const loadData = async () => {
    const qs = artist?.id ? `?artistId=${encodeURIComponent(artist.id)}` : '';
    try {
      const [sRes, gRes, wRes] = await Promise.all([
        fetch(`/api/lyria/styles${qs}`).then((r) => (r.ok ? r.json() : { styles: [] })),
        fetch(`/api/lyria/generations${qs}`).then((r) => (r.ok ? r.json() : { generations: [] })),
        fetch('/api/credits/ledger', { headers: authHeaders() }).then((r) => (r.ok ? r.json() : null))
      ]);
      setStyles(sRes.styles || []);
      const loadedSig = String(sRes.vocalSignaturePrompt || '');
      setVocalSignaturePrompt(loadedSig);
      setSavedVocalSignaturePrompt(loadedSig);
      setGenerations(gRes.generations || []);
      if (wRes) {
        const bal = wRes.wallet?.balance_credits ?? wRes.wallet?.balanceCredits;
        if (typeof bal === 'number') setCreditBalance(bal);
        const songSvc = (wRes.pricing || []).find?.((p: { actionType?: string; action_type?: string }) => (p.actionType || p.action_type) === 'lyria_song');
        if (songSvc && typeof songSvc.credits === 'number') setSongCreditCost(songSvc.credits);
      }
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    loadData();
  }, [artist?.id]);

  // Auto-refresh cover art silently if a recently generated song is still finishing its background Modal FLUX cover
  useEffect(() => {
    const missingRecentCover = generations.some(
      (g) => g.status === 'completed' && !g.coverUrl && Date.now() - new Date(g.createdAt).getTime() < 90_000
    );
    if (!missingRecentCover) return;
    const t = window.setTimeout(() => {
      loadData();
    }, 5000);
  return () => window.clearTimeout(t);
  }, [generations]);

  const applyStylePreset = (presetId: string) => {
    setSelectedStyleId(presetId);
    const found = styles.find((s) => s.id === presetId);
    if (!found) return;
    setStudioMode('compose');
    setGenre(found.genre);
    setMood(found.mood);
    setBpm(String(found.bpm));
    setVocalProfile(found.vocalProfile);
    setInstruments(found.instruments || []);
    setInstrumentalOnly(Boolean(found.instrumentalOnly));
    setStylePrompt(found.stylePrompt || '');
    setNegativePrompt(found.negativePrompt || '');
    setStatusMsg(
      ar ? `تم تحميل ستايل "${found.name}" — جاهز لتأليف الأغنية.` : `Loaded style "${found.name}" — ready to compose.`
    );
    setErrorMsg(null);
  };

  const toggleInstrument = (inst: string) => {
    setInstruments((prev) => (prev.includes(inst) ? prev.filter((x) => x !== inst) : [...prev, inst]));
  };

  const allCombinedInstruments = () => {
    const extra = customInstruments
      .split(/[,،]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    return Array.from(new Set([...instruments, ...extra]));
  };

  const openNewBlankStyleBuilder = () => {
    setStudioMode('new_style');
    setSelectedStyleId('');
    setNewStyleName('');
    setGenre('');
    setInstruments([]);
    setCustomInstruments('');
    setStylePrompt('');
    setNegativePrompt('');
    setInstrumentalOnly(false);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleSaveStyle = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!newStyleName.trim()) {
      setErrorMsg(ar ? 'اكتب اسماً للستايل الجديد (مثال: يمني حضرمي عصري أو ستايل نوفا).' : 'Enter a name for this new style.');
      return;
    }
    setSavingStyle(true);
    try {
      const res = await fetch('/api/lyria/styles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          artistId: styleScope === 'artist' ? artist?.id || null : null,
          name: newStyleName.trim(),
          genre: genre.trim() || newStyleName.trim(),
          mood,
          bpm: Number(bpm) || 100,
          vocalProfile,
          vocalSignaturePrompt: vocalSignaturePrompt.trim(),
          instruments: allCombinedInstruments(),
          instrumentalOnly,
          negativePrompt,
          stylePrompt
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save style');
      setNewStyleName('');
      await loadData();
      if (data.style?.id) setSelectedStyleId(data.style.id);
      setStudioMode('compose');
      setStatusMsg(
        ar
          ? `تم حفظ الستايل "${data.style.name}" في مكتبتك وهو جاهز الآن لتأليف أغنيتك!`
          : `Style "${data.style.name}" saved and loaded — ready to compose!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save style');
    } finally {
      setSavingStyle(false);
    }
  };

  const handleDeleteStyle = async (id: string) => {
    await fetch(`/api/lyria/styles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders()
    });
    if (selectedStyleId === id) setSelectedStyleId('');
    await loadData();
  };

  const handleSaveVocalSignature = async () => {
    if (!artist?.id) return;
    setSavingVocalSig(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/artists/${encodeURIComponent(artist.id)}/vocal-signature`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ vocalSignaturePrompt: vocalSignaturePrompt.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save vocal signature');
      const savedSig = String(data.vocalSignaturePrompt ?? vocalSignaturePrompt.trim());
      setSavedVocalSignaturePrompt(savedSig);
      setStatusMsg(
        ar
          ? `تم تثبيت بصمة صوت "${artist.name}" في قاعدة البيانات — ستُدمج تلقائياً في كل أغانيها القادمة!`
          : `Saved vocal signature for "${artist.name}" — it will auto-inject into every vocal song!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save vocal signature');
    } finally {
      setSavingVocalSig(false);
    }
  };

  const requestGenerateConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!title.trim()) {
      setErrorMsg(ar ? 'اكتب عنوان الأغنية أولاً.' : 'Please enter a song title first.');
      return;
    }
    setConfirmOpen(true);
  };

  const executeGenerateSong = async () => {
    setConfirmOpen(false);
    setErrorMsg(null);
    setStatusMsg(null);
    setGenerating(true);
    try {
      const res = await fetch('/api/lyria/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          artistId: artist?.id || 'artist-nova',
          artistName: artist?.name || 'DomTak Artist',
          title: title.trim(),
          modelId: 'lyria-3-pro-preview',
          stylePresetId: selectedStyleId || null,
          genre,
          mood,
          bpm: Number(bpm) || 100,
          vocalProfile,
          vocalSignaturePrompt: vocalSignaturePrompt.trim(),
          instruments: allCombinedInstruments(),
          instrumentalOnly,
          stylePrompt,
          lyrics,
          negativePrompt,
          freePromptMode
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed');
      setStatusMsg(ar ? 'تم توليد الأغنية وحفظها بنجاح!' : 'Song generated and saved!');
      await loadData();
      emitCreditsUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Song generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleTogglePinGeneration = async (g: LyriaGenerationRow) => {
    try {
      await fetch(`/api/lyria/generations/${g.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ pinned: !g.pinned })
      });
      await loadData();
    } catch {
      // ignore
    }
  };

  const selectedStyle = styles.find((s) => s.id === selectedStyleId) || null;
  const isVocalSigDirty = vocalSignaturePrompt.trim() !== savedVocalSignaturePrompt.trim();
  const isSelectedStyleDirty = React.useMemo(() => {
    if (!selectedStyle) return false;
    const extraInsts = customInstruments.split(',').map((s) => s.trim()).filter(Boolean);
    const mergedInsts = [...instruments, ...extraInsts].sort().join('|');
    const origInsts = [...(selectedStyle.instruments || [])].sort().join('|');
  return (
      genre.trim() !== (selectedStyle.genre || '').trim() ||
      mood.trim() !== (selectedStyle.mood || '').trim() ||
      Number(bpm || 100) !== Number(selectedStyle.bpm || 100) ||
      vocalProfile !== (selectedStyle.vocalProfile || 'warm_female') ||
      instrumentalOnly !== Boolean(selectedStyle.instrumentalOnly) ||
      negativePrompt.trim() !== (selectedStyle.negativePrompt || '').trim() ||
      stylePrompt.trim() !== (selectedStyle.stylePrompt || '').trim() ||
      mergedInsts !== origInsts
    );
  }, [selectedStyle, genre, mood, bpm, vocalProfile, instrumentalOnly, negativePrompt, stylePrompt, instruments, customInstruments]);

  const handleUpdateSelectedStyle = async () => {
    if (!selectedStyle || updatingStyle) return;
    setUpdatingStyle(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const extraInsts = customInstruments.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await fetch(`/api/lyria/styles/${encodeURIComponent(selectedStyle.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          genre,
          mood,
          bpm: Number(bpm) || 100,
          vocalProfile,
          instruments: Array.from(new Set([...instruments, ...extraInsts])),
          instrumentalOnly,
          negativePrompt,
          stylePrompt
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to update style');
      await loadData();
      setStatusMsg(
        ar ? `تم حفظ تعديلات ستايل «${selectedStyle.name}» في قاعدة البيانات!` : `Saved changes to "${selectedStyle.name}"!`
      );
    } catch (e: any) {
      setErrorMsg(e?.message || 'Update failed');
    } finally {
      setUpdatingStyle(false);
    }
  };

  const handleApplyAbuHuroof = async () => {
    if (!lyrics.trim() || abuHuroofBusy) return;
    setAbuHuroofBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/lyria/abu-huroof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ lyrics })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Abu Huroof failed');
      if (lyricsBeforeAbuHuroof === null) {
        setLyricsBeforeAbuHuroof(lyrics);
      }
      setLyrics(data.convertedLyrics || lyrics);
      setAbuHuroofAmbiguous(Array.isArray(data.ambiguousWords) ? data.ambiguousWords : []);
      setStatusMsg(
        ar
          ? 'تم ضبط حروف الكلمات بـ «أبو الحروف» بنسبة 100% بدون أي تدخل خارجي — راجع الكلمات المعلّمة بالأسفل لو حابب تعدّل تشكيلها.'
          : 'Lyrics adapted with pure Abu Huroof rules! Review flagged words below if needed.'
      );
    } catch (e: any) {
      setErrorMsg(e?.message || 'Abu Huroof error');
    } finally {
      setAbuHuroofBusy(false);
    }
  };

  const handleUndoAbuHuroof = () => {
    if (lyricsBeforeAbuHuroof === null) return;
    setLyrics(lyricsBeforeAbuHuroof);
    setLyricsBeforeAbuHuroof(null);
    setAbuHuroofAmbiguous([]);
  };

  const executeDeleteGeneration = async (id: string) => {
    try {
      const res = await fetch(`/api/lyria/generations/${id}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErrorMsg(d?.error || (ar ? 'تعذّر حذف الأغنية.' : 'Failed to delete song.'));
        return;
      }
      await loadData();
    } catch {
      setErrorMsg(ar ? 'تعذّر حذف الأغنية.' : 'Failed to delete song.');
    }
  };

  const openDirectPublishModal = (g: LyriaGenerationRow) => {
    setDirectPublishGen(g);
    setPublishTitle(g.title);
    const defaultArt =
      (artist && artist.accountType !== 'ai_label' ? artist.id : '') ||
      publishableArtists[0]?.id ||
      '';
    setPublishArtistId(defaultArt);
    setErrorMsg(null);
  };

  const handleConfirmDirectPublish = async () => {
    if (!directPublishGen || !publishArtistId) {
      setErrorMsg(ar ? 'يجب اختيار الفنان قبل النشر.' : 'Please select an artist before publishing.');
      return;
    }
    setPublishingDirect(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/lyria/generations/${directPublishGen.id}/direct-publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          artistId: publishArtistId,
          title: publishTitle.trim() || directPublishGen.title
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Direct publish failed');
      setDirectPublishGen(null);
      setStatusMsg(
        ar
          ? `تم نشر «${data.title}» مباشرة على صفحة الفنان ${data.artistName}!`
          : `Published "${data.title}" directly under ${data.artistName}!`
      );
      await loadData();
      onPublished?.();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Publish failed');
    } finally {
      setPublishingDirect(false);
    }
  };

  const executeUnpublishGeneration = async (g: LyriaGenerationRow) => {
    setUnpublishingId(g.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/lyria/generations/${g.id}/unpublish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Unpublish failed');
      setStatusMsg(
        ar
          ? `تم إلغاء نشر «${g.title}» وإزالتها من المنصة (بقيت محفوظة في الاستوديو).`
          : `Unpublished "${g.title}" from the platform (kept safely in your studio).`
      );
      await loadData();
      onPublished?.();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Unpublish failed');
    } finally {
      setUnpublishingId(null);
    }
  };

  const approveAndRoute = async (
    g: LyriaGenerationRow,
    router?: (song: LibrarySongPayload) => void
  ) => {
    if (!g.audioUrl || !router) return;
    try {
      await fetch(`/api/lyria/generations/${g.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ vaultState: 'approved', pinned: true })
      });
    } catch {
      // proceed even if patch fails
    }
    router({ id: g.id, title: g.title, audioUrl: g.audioUrl, coverUrl: g.coverUrl || null, lyrics: g.lyrics || '' });
  };

  const handleDeleteCoverOnly = async (genId: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/lyria/generations/${encodeURIComponent(genId)}/cover`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete cover');
      setGenerations((prev) => prev.map((x) => (x.id === genId ? { ...x, coverUrl: null } : x)));
      setStatusMsg(ar ? 'تم حذف غلاف الأغنية.' : 'Song cover deleted.');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to delete cover');
    }
  };

  const handleRegenerateCoverOnly = async (genId: string, customPrompt = '') => {
    setRegenCoverId(genId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/lyria/generations/${encodeURIComponent(genId)}/cover/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ customPrompt: customPrompt.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to regenerate cover');
      if (data.generation?.coverUrl) {
        setGenerations((prev) => prev.map((x) => (x.id === genId ? { ...x, coverUrl: data.generation.coverUrl } : x)));
        setCoverPromptOpenId(null);
        setCoverPromptText('');
        setStatusMsg(ar ? 'تم توليد غلاف جديد للأغنية بنجاح!' : 'New song cover generated!');
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to regenerate cover');
    } finally {
      setRegenCoverId(null);
    }
  };

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="space-y-6">
      {/* Minimalist Header (100% DomTak Brand — Zero Third-Party Model Names!) */}
      <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-violet-400 shrink-0">
            <Music2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-extrabold text-white">
                {ar
                  ? `استوديو تأليف وتوليد الأغاني — دُم تَك${artist ? ` (${artist.name})` : ''}`
                  : `DomTak AI Music Studio${artist ? ` — ${artist.name}` : ''}`}
              </h2>
              <DomTakPricePill credits={songCreditCost} lang={lang} />
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {ar
                ? 'ألّف أغنية كاملة بغناء وكلمات أو موسيقى فقط، أنشئ ستايلاتك الخاصة بالعربي أو الإنجليزي واحفظها للفنان أو للاستوديو كله.'
                : 'Compose full vocal songs or instrumentals, build your own reusable styles in Arabic or English, and send songs straight to publishing.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setStudioMode('compose')}
            className={`text-xs font-bold px-3.5 py-2 rounded-xl border transition cursor-pointer ${
              studioMode === 'compose'
                ? 'bg-violet-600 text-white border-violet-500'
                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-100'
            }`}
          >
            {ar ? 'تأليف أغنية' : 'Compose Song'}
          </button>
          <button
            type="button"
            onClick={openNewBlankStyleBuilder}
            className={`text-xs font-bold px-3.5 py-2 rounded-xl border transition cursor-pointer ${
              studioMode === 'new_style'
                ? 'bg-violet-600 text-white border-violet-500'
                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-100'
            }`}
          >
            {ar ? '+ ستايل جديد من الصفر' : '+ New Style From Scratch'}
          </button>
          <button
            type="button"
            onClick={() => setCinaSongChatOpen((v) => !v)}
            className={`text-xs font-bold px-3.5 py-2 rounded-xl border transition inline-flex items-center gap-1.5 cursor-pointer ${
              cinaSongChatOpen
                ? 'bg-violet-600 text-white border-violet-500'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-violet-300'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{ar ? 'تشات سينا (صوت ونص)' : 'CINA Assistant'}</span>
          </button>
        </div>
      </div>

      {cinaSongChatOpen && (
        <CinaChatWorkspace
          lang={lang}
          apiBase="/api/cina-director"
          screenContext="songs"
          projectTitle={ar ? 'استوديو تأليف وتوليد الأغاني' : 'Song Composition Studio'}
          activeSongDraft={{
            artistId: artist?.id || null,
            artistName: artist?.name || '',
            title,
            genre,
            mood,
            bpm: Number(bpm) || 100,
            stylePrompt,
            lyrics
          }}
          onApplySongDraft={(draft) => {
            if (draft.title) setTitle(draft.title);
            if (draft.lyrics) setLyrics(draft.lyrics);
            if (draft.genre) setGenre(draft.genre);
            if (draft.mood) setMood(draft.mood);
            if (draft.bpm) setBpm(String(draft.bpm));
            if (draft.stylePrompt) setStylePrompt(draft.stylePrompt);
          }}
          onStylePresetCreated={() => {
            loadData();
          }}
        />
      )}

      {/* Main 2-Column Clean Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Form (8 cols): Cleanly switches between COMPOSE SONG vs BUILD NEW STYLE */}
        <form
          onSubmit={(e) => {
            if (studioMode === 'new_style') {
              e.preventDefault();
              handleSaveStyle();
            } else {
              requestGenerateConfirmation(e);
            }
          }}
          className="lg:col-span-8 rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-5"
        >
          {studioMode === 'new_style' ? (
            /* DEDICATED NEW STYLE HEADER: Zero song-title or load-style clutter! */
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-zinc-800">
              <div className="sm:col-span-7">
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  {ar ? 'اسم الستايل الموسيقي الجديد *' : 'New Musical Style Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={newStyleName}
                  onChange={(e) => setNewStyleName(e.target.value)}
                  placeholder={ar ? 'مثال: يمني حضرمي عصري، طرب مصري-شامي، ستايل نوفا...' : 'e.g. Yemeni Hadrami Modern, NOVA Signature...'}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  {ar ? 'أين يُحفظ هذا الستايل؟' : 'Save Style For'}
                </label>
                <DomTakSelect
                  dir={ar ? 'rtl' : 'ltr'}
                  value={styleScope}
                  onChange={(v) => setStyleScope(v as 'artist' | 'studio')}
                  options={[
                    {
                      value: 'artist',
                      label: artist ? (ar ? `خاص بـ ${artist.name}` : `Only ${artist.name}`) : ar ? 'خاص بالفنان' : 'Artist Only'
                    },
                    {
                      value: 'studio',
                      label: ar ? 'مشترك لكل فناني الاستوديو' : 'Shared Across Entire Studio'
                    }
                  ]}
                />
              </div>
            </div>
          ) : (
            /* COMPOSE SONG HEADER: Load Saved Style + Song Title */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-zinc-800">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-zinc-300">
                    {ar ? 'تحميل ستايل موسيقي محفوظ' : 'Load Saved Musical Style'}
                  </label>
                  {selectedStyle && isSelectedStyleDirty && (
                    <button
                      type="button"
                      disabled={updatingStyle}
                      onClick={handleUpdateSelectedStyle}
                      className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shadow-md shadow-violet-600/25 cursor-pointer transition"
                    >
                      <BookmarkPlus className="w-3 h-3" />
                      {updatingStyle ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ تعديلات الستايل' : 'Save Style Changes'}
                    </button>
                  )}
                </div>
                <DomTakSelect
                  dir={ar ? 'rtl' : 'ltr'}
                  value={selectedStyleId}
                  onChange={applyStylePreset}
                  searchable
                  placeholder={ar ? 'اختر من مكتبة الستايلات...' : 'Choose a saved style...'}
                  options={styles.map((s) => ({
                    value: s.id,
                    label: s.name,
                    sublabel: `${s.genre} • ${s.bpm} BPM${s.isDefault ? '' : ar ? ' • محفوظ' : ' • Saved'}`
                  }))}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  {ar ? 'عنوان الأغنية الجديدة *' : 'New Song Title *'}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={ar ? 'مثال: سحر الليل في عمّان' : 'e.g. Midnight Mirage'}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>
          )}

          {/* Clean Toggle: Guided Template vs Pure Free Prompt (Zero Contradictions!) */}
          {studioMode === 'compose' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-zinc-800 p-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFreePromptMode(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    !freePromptMode
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ar ? 'وضع القالب الذكي' : 'Guided Template'}
                </button>
                <button
                  type="button"
                  onClick={() => setFreePromptMode(true)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    freePromptMode
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ar ? 'برومبت حر صافي (بدون تدخل القالب)' : 'Pure Free Prompt'}
                </button>
              </div>
              <span className="text-[11px] text-zinc-500 px-1.5">
                {freePromptMode
                  ? ar ? 'يُرسل برومبتك وكلماتك كما هي 100% بدون أي إضافة.' : 'Sends your exact prompt & lyrics with zero injected tags.'
                  : ar ? 'يبني البرومبت من الستايل والآلات والسرعة.' : 'Builds prompt from style, instruments & BPM.'}
              </span>
            </div>
          )}

          {/* Song Mode Switch (Default: Vocals & Lyrics — No confusing model picker!) */}
          {(!freePromptMode || studioMode === 'new_style') && (
          <>
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-zinc-300">
              {ar ? 'ماذا تريد أن تؤلّف؟' : 'What are you creating?'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setInstrumentalOnly(false)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  !instrumentalOnly
                    ? 'bg-violet-600 text-white border-violet-500'
                    : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <Mic2 className="w-3.5 h-3.5" />
                {ar ? 'أغنية بغناء وكلمات' : 'Song (Vocals & Lyrics)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInstrumentalOnly(true);
                  setGenre('Cinematic Orchestral');
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  instrumentalOnly && genre === 'Cinematic Orchestral'
                    ? 'bg-violet-600 text-white border-violet-500'
                    : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <Music2 className="w-3.5 h-3.5" />
                {ar ? 'موسيقى تصويرية (Soundtrack)' : 'Cinematic Soundtrack'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInstrumentalOnly(true);
                  if (genre === 'Cinematic Orchestral') setGenre('Lo-Fi / Chill');
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  instrumentalOnly && genre !== 'Cinematic Orchestral'
                    ? 'bg-violet-600 text-white border-violet-500'
                    : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <Music2 className="w-3.5 h-3.5" />
                {ar ? 'موسيقى / بيتس بدون غناء' : 'Instrumental / Beats'}
              </button>
            </div>
          </div>

          {/* Artist Persistent Vocal Signature Card (Auto-Injected into EVERY Vocal Song for Consistent Voice!) */}
          {artist && !instrumentalOnly && (
            <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mic2 className="w-4 h-4 text-violet-400 shrink-0" />
                  <span className="text-xs font-extrabold text-white">
                    {ar
                      ? `بصمة صوت ${artist.name} المثبّتة (تُدمج تلقائياً في كل أغانيها)`
                      : `${artist.name} Persistent Vocal Signature (Auto-Injected)`}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={savingVocalSig}
                  onClick={handleSaveVocalSignature}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer shrink-0 transition ${
                    isVocalSigDirty
                      ? 'bg-violet-600 hover:bg-violet-500 border-violet-500 text-white shadow-md shadow-violet-600/25'
                      : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-300'
                  }`}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {savingVocalSig ? '...' : ar ? `تثبيت بصمة صوت ${artist.name}` : 'Save Vocal Signature'}
                </button>
              </div>
              <input
                type="text"
                value={vocalSignaturePrompt}
                onChange={(e) => setVocalSignaturePrompt(e.target.value)}
                placeholder={
                  ar
                    ? 'اكتب وصف خامة صوت الفنان مرة واحدة ليحافظ عليها بكل أغانيه (مثال: صوت أنثوي دافئ عميق ببحّة عربية ناعمة، أداء إحساسي نقي...)'
                    : 'Describe this artist’s exact vocal timbre once so every song preserves their signature voice...'
                }
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
              />
            </div>
          )}

          {/* Core Musical DNA Controls (Strict 1-line labels + items-end baseline alignment) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1.5 whitespace-nowrap truncate">
                {ar ? 'اللون الموسيقي' : 'Genre / Flavor'}
              </label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder={ar ? 'يمني، عراقي، مصري، شامي...' : 'Yemeni, Iraqi, Egyptian...'}
                className="w-full h-[38px] rounded-xl bg-zinc-950 border border-zinc-700 px-3 text-xs font-bold text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1.5 whitespace-nowrap truncate">
                {ar ? 'الحالة المزاجية' : 'Mood'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={mood}
                onChange={setMood}
                options={[
                  { value: 'Emotional & Romantic', label: ar ? 'عاطفي ورومانسي' : 'Emotional & Romantic' },
                  { value: 'Groovy & Uplifting', label: ar ? 'إيقاعي ومبهج' : 'Groovy & Uplifting' },
                  { value: 'Confident & Atmospheric', label: ar ? 'فخم وليلي' : 'Confident & Atmospheric' },
                  { value: 'Dramatic & Suspenseful', label: ar ? 'درامي ومشوّق' : 'Dramatic & Suspenseful' },
                  { value: 'Calm & Dreamy', label: ar ? 'هادئ وحالم' : 'Calm & Dreamy' },
                  { value: 'Energetic & Club', label: ar ? 'حماسي وسريع' : 'Energetic & Club' }
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'سرعة الإيقاع (BPM)' : 'Tempo (BPM)'}</label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={bpm}
                onChange={setBpm}
                options={[
                  { value: '75', label: ar ? 'بطيء وهادئ (75 BPM)' : 'Slow (75 BPM)' },
                  { value: '88', label: ar ? 'طربي رومانسي (88 BPM)' : 'Mid-Slow (88 BPM)' },
                  { value: '96', label: ar ? 'متوسط متوازن (96 BPM)' : 'Balanced (96 BPM)' },
                  { value: '108', label: ar ? 'إيقاعي راقص (108 BPM)' : 'Groovy (108 BPM)' },
                  { value: '124', label: ar ? 'سريع / هاوس (124 BPM)' : 'Upbeat / House (124 BPM)' }
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'خامة الصوت' : 'Vocal Profile'}</label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={instrumentalOnly ? 'none' : vocalProfile}
                onChange={setVocalProfile}
                options={[
                  { value: 'warm_female', label: ar ? 'صوت أنثوي دافئ' : 'Warm Female Vocal' },
                  { value: 'soulful_male', label: ar ? 'صوت ذكوري إحساسي' : 'Soulful Male Vocal' },
                  { value: 'deep_male', label: ar ? 'صوت ذكوري عميق' : 'Deep Baritone Male' },
                  { value: 'duet', label: ar ? 'دويتو (ذكر وأنثى)' : 'Male & Female Duet' },
                  { value: 'choir', label: ar ? 'كورال سينمائي' : 'Cinematic Choir' },
                  { value: 'none', label: ar ? 'بدون غناء (موسيقى)' : 'No Vocals' }
                ]}
              />
            </div>
          </div>

          {/* Instruments Clean Chips + Unlimited Custom Instruments Input */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-zinc-300 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
              {ar ? 'الآلات الموسيقية (اختر أو أضف أي آلة بحرية):' : 'Instruments (Pick or type any custom instruments):'}
            </label>
            <div className="flex flex-wrap gap-2">
              {INSTRUMENT_CHOICES.map((inst) => {
                const active = instruments.includes(inst.id);
  return (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => toggleInstrument(inst.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-violet-600 text-white border-violet-500'
                        : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {ar ? inst.ar : inst.en}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={customInstruments}
              onChange={(e) => setCustomInstruments(e.target.value)}
              placeholder={
                ar
                  ? 'آلات إضافية غير موجودة بالأعلى (مثال: ربابة، أكورديون، مجوز، فلوت، 808... افصل بفاصلة)'
                  : 'Additional custom instruments (e.g. Rababa, Accordion, Flute, 808 bass... comma-separated)'
              }
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
            />
          </div>
          </>
          )}

          {/* Expanded Style & Prompt Direction (Arabic & English) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                {ar
                  ? 'توجيه البرومبت والستايل الموسيقي (يدعم العربية والإنجليزية بحرية كاملة):'
                  : 'Music Prompt & Style Direction (Supports Arabic & English):'}
              </label>
              <DomTakVoiceMicButton value={stylePrompt} onChange={setStylePrompt} lang={lang} />
            </div>
            <textarea
              rows={4}
              value={stylePrompt}
              onChange={(e) => setStylePrompt(e.target.value)}
              placeholder={
                ar
                  ? 'اكتب وصف الأغنية والجو والتوزيع والإحساس بالتفصيل (عربي أو إنجليزي)... مثال: أغنية عربية حديثة تبدأ بتقسيم عود دافئ ثم يدخل إيقاع هادئ مع صوت أنثوي ناعم ووتريات سينمائية في الكورس...'
                  : 'Describe the song atmosphere, arrangement, transitions, and energy in Arabic or English...'
              }
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-violet-500 resize-y"
            />
          </div>

          {/* Structured Lyrics (Only in Compose Song mode when Vocals mode is ON) */}
          {studioMode === 'compose' && !instrumentalOnly && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-zinc-300">
                  {ar
                    ? 'كلمات الأغنية (اختياري — يدعم مقاطع [Verse] و [Chorus]):'
                    : 'Song Lyrics (Optional — supports [Verse] / [Chorus] sections):'}
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <DomTakVoiceMicButton value={lyrics} onChange={setLyrics} lang={lang} />
                  {lyricsBeforeAbuHuroof !== null && (
                    <button
                      type="button"
                      onClick={handleUndoAbuHuroof}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-bold text-zinc-200 cursor-pointer"
                    >
                      {ar ? 'تراجع للأصل' : 'Undo Original'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleApplyAbuHuroof}
                    disabled={abuHuroofBusy || !lyrics.trim()}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      `${genre} ${stylePrompt}`.toLowerCase().includes('egypt') ||
                      `${genre} ${stylePrompt}`.includes('مصري')
                        ? 'bg-violet-600/20 border-violet-500/50 text-violet-200 hover:bg-violet-600/30'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white hover:border-zinc-500'
                    }`}
                    title={
                      ar
                        ? 'يضبط نطق الحروف والتشكيل للهجة المصرية تلقائياً (أبو الحروف — مجاني وفوري)'
                        : 'Adapt letters & diacritics for authentic Egyptian singing pronunciation (Abu Huroof)'
                    }
                  >
                    {abuHuroofBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-violet-400" />}
                    <span>{ar ? 'ضبط النطق المصري (أبو الحروف)' : 'Egyptian Phonetics (Abu Huroof)'}</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={4}
                value={lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                placeholder={
                  ar
                    ? '[Verse 1]\nفي سكون الليل ناديتك...\n\n[Chorus]\nيا قمر عمّان ضوّي طريقنا...'
                    : '[Verse 1]\nUnder neon skies tonight...\n\n[Chorus]\nHold the rhythm, feel the light...'
                }
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-violet-500 resize-y"
              />
              {abuHuroofAmbiguous.length > 0 && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-[11px] text-amber-200 leading-relaxed">
                  <strong>⚠ {ar ? 'كلمات لها أكثر من قراءة (مكتوبة بالقراءة الأشهر — عدّل تشكيلها براحتك لو حابب):' : 'Words with multiple readings (adjust diacritics if desired):'}</strong>{' '}
                  {abuHuroofAmbiguous.map((w) => w.suggested).join(' • ')}
                </div>
              )}
            </div>
          )}

          {/* Negative Prompt */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5">
              {ar ? 'ما تريد تجنّبه في التوزيع (Negative Prompt — اختياري):' : 'Avoid in Mix (Negative Prompt — Optional):'}
            </label>
            <input
              type="text"
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder={ar ? 'مثال: بدون صخب ميتال، بدون تشويش...' : 'e.g. no heavy metal, no harsh distortion'}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-xs text-white"
            />
          </div>

          {statusMsg && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Clean Action Bar: Dedicated Save Style in new_style mode, or Compose + Quick Save in compose mode */}
          {studioMode === 'new_style' ? (
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setStudioMode('compose')}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-200 cursor-pointer"
              >
                {ar ? 'رجوع لتأليف أغنية' : 'Back to Compose'}
              </button>
              <button
                type="submit"
                disabled={savingStyle}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-extrabold transition cursor-pointer"
              >
                <BookmarkPlus className="w-4 h-4" />
                {savingStyle ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ الستايل في مكتبتي الآن' : 'Save Style to My Library'}
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-3 border-t border-zinc-800">
              {selectedStyle && isSelectedStyleDirty && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-violet-600/10 border border-violet-500/35 px-3.5 py-2.5">
                  <span className="text-xs font-bold text-violet-200">
                    {ar
                      ? `عدّلت إعدادات ستايل «${selectedStyle.name}» — احفظ التعديلات على نفس الستايل:`
                      : `You modified "${selectedStyle.name}" — save changes to this style:`}
                  </span>
                  <button
                    type="button"
                    disabled={updatingStyle}
                    onClick={handleUpdateSelectedStyle}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold cursor-pointer shadow-md shadow-violet-600/25"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    {updatingStyle ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ تعديلات الستايل' : 'Save Style Changes'}
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={newStyleName}
                  onChange={(e) => setNewStyleName(e.target.value)}
                  placeholder={ar ? 'احفظ هذه الإعدادات كستايل جديد (اختياري)...' : 'Save current settings as a new style (optional)...'}
                  className="sm:col-span-5 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
                />
                <div className="sm:col-span-4">
                  <DomTakSelect
                    dir={ar ? 'rtl' : 'ltr'}
                    value={styleScope}
                    onChange={(v) => setStyleScope(v as 'artist' | 'studio')}
                    options={[
                      {
                        value: 'artist',
                        label: artist ? (ar ? `خاص بـ ${artist.name}` : `Only ${artist.name}`) : ar ? 'خاص بالفنان' : 'Artist Only'
                      },
                      {
                        value: 'studio',
                        label: ar ? 'مشترك لكل فناني الاستوديو' : 'Shared Across Entire Studio'
                      }
                    ]}
                  />
                </div>
                <button
                  type="button"
                  disabled={savingStyle}
                  onClick={handleSaveStyle}
                  className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-white transition cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {savingStyle ? '...' : ar ? 'حفظ الستايل' : 'Save Style'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <span>{ar ? 'تكلفة التأليف والتوليد:' : 'Generation Cost:'}</span>
                  <DomTakPricePill credits={songCreditCost} lang={lang} />
                </div>
                <button
                  type="submit"
                  disabled={generating}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-extrabold transition cursor-pointer"
                >
                  {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {generating
                    ? ar
                      ? 'جاري تأليف وتوليد الأغنية...'
                      : 'Composing Your Song...'
                    : ar
                    ? `توليد الأغنية الآن${artist ? ` لـ ${artist.name}` : ''}`
                    : `Generate Song${artist ? ` for ${artist.name}` : ''}`}
                </button>
              </div>
            </div>
          )}
        </form>

        {/* Right Sidebar (4 cols): Saved Styles Library + Generated Songs History */}
        <div className="lg:col-span-4 space-y-5">
          {/* Saved Styles List */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-white">
              {ar ? `مكتبة الستايلات المحفوظة (${styles.length})` : `Saved Musical Styles (${styles.length})`}
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto pe-1">
              {styles.map((st) => {
                const active = selectedStyleId === st.id;
  return (
                  <div
                    key={st.id}
                    className={`rounded-xl border p-3 transition flex items-start justify-between gap-2 ${
                      active
                        ? 'bg-violet-500/15 border-violet-500'
                        : 'bg-zinc-950 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applyStylePreset(st.id)}
                      className="text-start flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-bold text-white truncate">{st.name}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {st.genre} • {st.bpm} BPM • {st.instrumentalOnly ? (ar ? 'موسيقى' : 'Instrumental') : ar ? 'غناء' : 'Vocals'}
                      </div>
                    </button>
                    {!st.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleDeleteStyle(st.id)}
                        className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                        title={ar ? 'حذف الستايل' : 'Delete Style'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Generated Songs Draft Vault & 3-Way Publishing Hub */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-white">
                {ar ? `مكتبة الأغاني المولّدة (${generations.length})` : `Generated Songs Vault (${generations.length})`}
              </h3>
              <span className="text-[10px] font-bold text-zinc-400">
                {ar ? 'مسودّات خاصة' : 'Private Drafts'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {ar
                ? 'جرّب أكثر من محاولة بحريّة؛ الأغنية اللي بتعجبك اعتمدها مباشرة للنشر منفردة أو داخل ألبوم أو لفيديو كليب في سينا من غير إعادة رفع.'
                : 'Iterate freely — approve your favorite take to publish as a Single, add to an Album, or direct a CINA Music Video with zero re-uploading.'}
            </p>
            {generations.length === 0 ? (
              <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 text-center text-xs text-zinc-400">
                {ar
                  ? `لا توجد أغاني مولّدة لـ ${artist?.name || 'هذا الفنان'} بعد.`
                  : `No generated songs for ${artist?.name || 'this artist'} yet.`}
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pe-1">
                {generations.map((g) => {
                  const isApproved = g.vaultState === 'approved' || g.vaultState === 'published';
  return (
                    <div key={g.id} className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-2.5">
                          {g.coverUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewCover({ url: g.coverUrl!, title: g.title })}
                              className="w-16 h-16 rounded-xl overflow-hidden border border-zinc-700 hover:border-violet-400 shrink-0 bg-zinc-900 cursor-zoom-in transition"
                              title={ar ? 'اضغط لتكبير الكفر' : 'Click to view full cover'}
                            >
                              <img
                                src={g.coverUrl}
                                alt={g.title}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-16 h-16 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                              <Music2 className="w-5 h-5 text-zinc-500" />
                            </div>
                          )}
                          <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-white truncate">{g.title}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 border ${
                                isApproved
                                  ? 'bg-violet-600/15 border-violet-500/40 text-violet-300'
                                  : g.pinned
                                  ? 'bg-zinc-800 border-zinc-600 text-zinc-200'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                              }`}
                            >
                              {isApproved
                                ? ar
                                  ? 'معتمدة'
                                  : 'Approved'
                                : g.pinned
                                ? ar
                                  ? 'مثبّتة'
                                  : 'Pinned'
                                : ar
                                ? 'مسودّة (30 يوم)'
                                : 'Draft (30d)'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePinGeneration(g)}
                            className={`p-1 rounded-lg cursor-pointer transition ${
                              g.pinned
                                ? 'text-violet-400 bg-violet-500/15'
                                : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800'
                            }`}
                            title={ar ? 'تثبيت وحفظ دائم' : 'Pin & keep permanently'}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGen({ id: g.id, title: g.title })}
                            className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition"
                            title={ar ? 'حذف المحاولة' : 'Delete take'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          disabled={regenCoverId === g.id}
                          onClick={() => {
                            setCoverPromptOpenId(coverPromptOpenId === g.id ? null : g.id);
                            setCoverPromptText('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-violet-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {regenCoverId === g.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                          {g.coverUrl
                            ? ar ? 'توليد كفر جديد' : 'Regenerate Cover'
                            : ar ? 'توليد كفر للأغنية' : 'Generate Cover'}
                        </button>
                        {g.coverUrl && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCover({ id: g.id, title: g.title })}
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-rose-500/10 border border-zinc-800 hover:border-rose-500/30 text-[10px] font-bold text-zinc-400 hover:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            {ar ? 'حذف الكفر' : 'Delete Cover'}
                          </button>
                        )}
                      </div>

                      {coverPromptOpenId === g.id && (
                        <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-2.5 space-y-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={coverPromptText}
                              onChange={(e) => setCoverPromptText(e.target.value)}
                              placeholder={
                                ar
                                  ? 'اوصف شكل الكفر اللي ببالك (أو اتركه فاضي للتوليد التلقائي من الكلمات)...'
                                  : 'Describe your cover idea (or leave blank for auto from lyrics)...'
                              }
                              className="flex-1 min-w-0 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-[11px] text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
                            />
                            <DomTakVoiceMicButton value={coverPromptText} onChange={setCoverPromptText} lang={lang} />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={regenCoverId === g.id || !coverPromptText.trim()}
                              onClick={() => handleRegenerateCoverOnly(g.id, coverPromptText)}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                            >
                              {ar ? 'توليد حسب وصفي' : 'Generate From My Prompt'}
                            </button>
                            <button
                              type="button"
                              disabled={regenCoverId === g.id}
                              onClick={() => handleRegenerateCoverOnly(g.id, '')}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-[10px] font-bold cursor-pointer"
                            >
                              {ar ? 'توليد تلقائي من الكلمات' : 'Auto From Lyrics'}
                            </button>
                          </div>
                        </div>
                      )}

                      {g.audioUrl && <DomTakAudioPlayer src={g.audioUrl} compact />}

                      {g.audioUrl && (
                        <div className="grid grid-cols-1 gap-1.5 pt-1">
                          {g.vaultState === 'published' ? (
                            <button
                              type="button"
                              disabled={unpublishingId === g.id}
                              onClick={() => setConfirmUnpublishGen(g)}
                              className="w-full py-1.5 px-3 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-rose-200 text-[11px] font-bold cursor-pointer transition inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              {unpublishingId === g.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                              {ar ? 'إلغاء النشر من المنصة' : 'Unpublish from Platform'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openDirectPublishModal(g)}
                              className="w-full py-1.5 px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold cursor-pointer transition inline-flex items-center justify-center gap-1.5"
                            >
                              <Rocket className="w-3.5 h-3.5" />
                              {ar ? 'نشر مباشر على المنصة' : 'Direct Publish to Platform'}
                            </button>
                          )}
                          {onSendSongToPublish && (
                            <button
                              type="button"
                              onClick={() => approveAndRoute(g, onSendSongToPublish)}
                              className="w-full py-1.5 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-[11px] font-bold cursor-pointer transition inline-flex items-center justify-center gap-1.5"
                            >
                              <UploadCloud className="w-3.5 h-3.5 text-violet-400" />
                              {ar ? 'تخصيص ونشر (تعديل الكفر + ISRC)' : 'Customize & Publish (Cover + ISRC)'}
                            </button>
                          )}
                          <div className="grid grid-cols-2 gap-1.5">
                            {onSendSongToAlbum && (
                              <button
                                type="button"
                                onClick={() => approveAndRoute(g, onSendSongToAlbum)}
                                className="py-1.5 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-[11px] font-bold cursor-pointer transition inline-flex items-center justify-center gap-1"
                              >
                                <Disc3 className="w-3.5 h-3.5 text-violet-400" />
                                {ar ? 'إضافة لألبوم' : 'Add to Album'}
                              </button>
                            )}
                            {onSendSongToCina && (
                              <button
                                type="button"
                                onClick={() => approveAndRoute(g, onSendSongToCina)}
                                className="py-1.5 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-[11px] font-bold cursor-pointer transition inline-flex items-center justify-center gap-1"
                              >
                                <Clapperboard className="w-3.5 h-3.5 text-violet-400" />
                                {ar ? 'فيديو كليب سينا' : 'CINA Video'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* Cover Art Full-Size Lightbox */}
      {previewCover && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewCover(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-black text-white truncate">{previewCover.title}</span>
              <button
                type="button"
                onClick={() => setPreviewCover(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewCover.url}
              alt={previewCover.title}
              className="w-full aspect-square rounded-xl object-cover bg-black border border-zinc-800"
            />
          </div>
        </div>
      )}

      {/* Direct Publish Modal (Mandatory Artist Selection) */}
      {directPublishGen && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !publishingDirect && setDirectPublishGen(null)}
        >
          <div
            dir={ar ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">
                {ar ? 'نشر مباشر على المنصة' : 'Direct Publish to Platform'}
              </h3>
              <button
                type="button"
                disabled={publishingDirect}
                onClick={() => setDirectPublishGen(null)}
                className="p-1 rounded-lg text-zinc-500 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {directPublishGen.coverUrl && (
              <img
                src={directPublishGen.coverUrl}
                alt={directPublishGen.title}
                className="w-24 h-24 rounded-xl object-cover border border-zinc-800 mx-auto"
              />
            )}

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">
                  {ar ? 'اسم الأغنية' : 'Song Title'}
                </label>
                <input
                  type="text"
                  value={publishTitle}
                  onChange={(e) => setPublishTitle(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">
                  {ar ? 'اختر الفنان (إجباري قبل النشر)' : 'Select Artist (Required)'}
                </label>
                <DomTakSelect
                  dir={ar ? 'rtl' : 'ltr'}
                  value={publishArtistId}
                  onChange={setPublishArtistId}
                  options={
                    publishableArtists.length > 0
                      ? publishableArtists.map((a) => ({ value: a.id, label: a.name }))
                      : [{ value: '', label: ar ? 'لا يوجد فنان — أضف فناناً أولاً' : 'No artist found' }]
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={publishingDirect}
                onClick={() => setDirectPublishGen(null)}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-200 cursor-pointer"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={publishingDirect || !publishArtistId}
                onClick={handleConfirmDirectPublish}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {publishingDirect ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
                {ar ? 'نشر الآن' : 'Publish Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating DomTak Action Toast Popup — always visible right where you are */}
      {(statusMsg || errorMsg) && (
        <div
          dir={ar ? 'rtl' : 'ltr'}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-md w-[92vw] pointer-events-auto"
        >
          <div
            className={`rounded-2xl px-4 py-3 shadow-2xl backdrop-blur-md border flex items-center justify-between gap-3 text-xs font-bold ${
              errorMsg
                ? 'bg-zinc-950/95 border-rose-500/50 text-rose-200'
                : 'bg-zinc-950/95 border-violet-500/50 text-white'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                  errorMsg ? 'bg-rose-500/20 text-rose-300' : 'bg-violet-600/25 text-violet-300'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
              </span>
              <span className="leading-snug">{errorMsg || statusMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setStatusMsg(null);
                setErrorMsg(null);
              }}
              className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <DomTakConfirmModal
        open={Boolean(confirmDeleteCover)}
        lang={lang}
        title={ar ? 'حذف غلاف الأغنية؟' : 'Delete Song Cover?'}
        message={
          ar
            ? `هل أنت متأكد من حذف غلاف أغنية «${confirmDeleteCover?.title || ''}»؟ يمكنك توليد غلاف جديد في أي وقت.`
            : `Delete the cover art for "${confirmDeleteCover?.title || ''}"? You can regenerate a new one anytime.`
        }
        confirmLabel={ar ? 'نعم، حذف الكفر' : 'Yes, Delete Cover'}
        onCancel={() => setConfirmDeleteCover(null)}
        onConfirm={() => {
          if (confirmDeleteCover) handleDeleteCoverOnly(confirmDeleteCover.id);
          setConfirmDeleteCover(null);
        }}
      />

      <DomTakConfirmModal
        open={Boolean(confirmUnpublishGen)}
        lang={lang}
        title={ar ? 'تأكيد إلغاء النشر من المنصة' : 'Confirm Unpublish from Platform'}
        message={
          ar
            ? `هل أنت متأكد من إلغاء نشر «${confirmUnpublishGen?.title || ''}» وإزالتها من المنصة؟ ستفقد الأغنية مشاهداتها وتفاعلها وأي أرباح مرتبطة بها (وستبقى محفوظة داخل الاستوديو كمسودة).`
            : `Are you sure you want to unpublish "${confirmUnpublishGen?.title || ''}"? It will be removed from the platform along with its plays and future earnings (kept as a draft in your studio).`
        }
        confirmLabel={ar ? 'نعم، إلغاء النشر' : 'Yes, Unpublish'}
        onCancel={() => setConfirmUnpublishGen(null)}
        onConfirm={() => {
          const target = confirmUnpublishGen;
          setConfirmUnpublishGen(null);
          if (target) executeUnpublishGeneration(target);
        }}
      />

      <DomTakConfirmModal
        open={Boolean(confirmDeleteGen)}
        lang={lang}
        title={ar ? 'تأكيد حذف الأغنية' : 'Confirm Song Deletion'}
        message={
          ar
            ? `هل أنت متأكد من حذف «${confirmDeleteGen?.title || ''}» نهائياً؟`
            : `Are you sure you want to permanently delete "${confirmDeleteGen?.title || ''}"?`
        }
        onCancel={() => setConfirmDeleteGen(null)}
        onConfirm={() => {
          const targetId = confirmDeleteGen?.id;
          setConfirmDeleteGen(null);
          if (targetId) executeDeleteGeneration(targetId);
        }}
      />

      <CreditConfirmModal
        lang={lang}
        open={confirmOpen}
        serviceTitle={ar ? `تأليف وتوليد أغنية "${title || ''}"` : `Compose Song "${title || ''}"`}
        costCredits={songCreditCost}
        currentBalance={creditBalance}
        busy={generating}
        onConfirm={executeGenerateSong}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
