import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Mic,
  Square,
  Music,
  Upload,
  Image as ImageIcon,
  Clapperboard,
  Wand2,
  CheckCircle2,
  Loader2,
  Film,
  Send,
  Tv,
  Smartphone,
  Smile,
  Globe,
  MessageSquare,
  Users,
  Plus,
  ArrowLeft,
  FolderOpen,
  RefreshCw,
  Rocket,
  Sliders,
  Trash2,
  ArrowUp,
  ArrowDown,
  Headphones,
  Coins,
  ShieldCheck
} from 'lucide-react';
import { CreditsKycPanel } from './CreditsKycPanel';
import type { Artist } from '../types';
import type { Lang } from '../i18n';

interface StudioDirectorBrainProps {
  lang: Lang;
  artists: Artist[];
}

interface DirectorScene {
  sceneNumber: number;
  startSec: number;
  endSec: number;
  type: string;
  cameraLabelAr: string;
  dialogueOrLyrics?: string;
  audioSource: string;
  fluxPrompt?: string;
  ltxPrompt: string;
  renderedImageUrl?: string;
  renderedVideoUrl?: string;
  modalImagePath?: string;
  modalVideoPath?: string;
  qc?: { passed?: boolean; detectedText?: string; reason?: string; attempts?: number };
}

interface StudioEpisode {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  status: 'draft' | 'published';
  publishedEpisodeId?: string | null;
  scenes?: DirectorScene[];
}

interface StudioProject {
  id: string;
  artistId?: string | null;
  creatorName: string;
  format: string;
  title: string;
  titleAr: string;
  description: string;
  coverUrl?: string | null;
  audioUrl?: string | null;
  videoUrl?: string | null;
  status: 'draft' | 'published';
  publishedRefType?: string | null;
  publishedRefId?: string | null;
  effects: { lut: string; transition: string; subtitles: boolean };
  plan: {
    selectedConcept?: string;
    resolution?: { width: number; height: number; fps: number };
    crowdTalkIntro?: { enabled: boolean; dialect: string; text: string };
    characters?: { name: string; role: string; fluxPortraitPrompt: string }[];
    masterFluxPrompt?: string;
    scenes?: DirectorScene[];
  };
  chatHistory: { role: 'user' | 'director'; text: string }[];
  episodes: StudioEpisode[];
  updatedAt: string;
}

interface ConceptSuggestion {
  id: string;
  titleAr: string;
  titleEn: string;
  pitchAr: string;
  pitchEn: string;
  recommended?: boolean;
}

const FORMAT_CARDS = [
  { id: 'ai_series', ar: 'مسلسل AI', en: 'AI Series', descAr: 'مواسم وحلقات منفصلة + شخصيات ثابتة', descEn: 'Seasons, episodes & locked cast', icon: Tv, needsMusic: false },
  { id: 'audio_song', ar: 'أغنية صوتية + غلاف', en: 'Audio Song + Cover', descAr: 'ولّد أو ارفع أغنيتك + صمّم غلافها', descEn: 'Generate/upload audio + AI cover', icon: Headphones, needsMusic: true },
  { id: 'music_video', ar: 'فيديو كليب', en: 'Music Video', descAr: 'سيناريو ومشاهد على كلمات الأغنية', descEn: 'Narrative video synced to song', icon: Film, needsMusic: true },
  { id: 'taks_9_16', ar: 'تَكّات / ريلز 9:16', en: 'Taks / Reels 9:16', descAr: 'فيديو عمودي سريع 15–30 ثانية', descEn: 'Fast 9:16 vertical short', icon: Smartphone, needsMusic: true },
  { id: 'live_concert', ar: 'حفلة لايف', en: 'Live Concert', descAr: 'مسرح DOMTAK + فرقة + جمهور', descEn: 'DOMTAK stage + band + crowd', icon: Music, needsMusic: true },
  { id: 'short_film', ar: 'فيلم قصير', en: 'Short Film', descAr: 'قصة سينمائية قصيرة 2–5 دقائق', descEn: '2–5 min cinematic short film', icon: Clapperboard, needsMusic: false },
  { id: 'feature_film', ar: 'فيلم كامل', en: 'Feature Film', descAr: 'فصول ومشاهد ممتدة + شخصيات', descEn: 'Multi-act film production', icon: Globe, needsMusic: false },
  { id: 'comedy_sketch', ar: 'سكيتش / وثائقي', en: 'Sketch / Doc', descAr: 'كوميديا أو وثائقي بسرد صوتي', descEn: 'Comedy sketch or documentary', icon: Smile, needsMusic: false }
] as const;

const LUT_OPTIONS = [
  { id: 'golden_stage', ar: 'ذهبي سينمائي (DOMTAK)', en: 'Golden Stage' },
  { id: 'neon_rain', ar: 'نيون ليلي ومطر', en: 'Neon Rain' },
  { id: 'cinema_film', ar: 'فيلم 35mm كلاسيكي', en: '35mm Cinema' },
  { id: 'natural', ar: 'ألوان طبيعية صافية', en: 'Natural Clean' }
];

const TRANSITION_OPTIONS = [
  { id: 'cut', ar: 'قطع سينمائي مباشر (Cut)', en: 'Sharp Cut' },
  { id: 'crossfade', ar: 'تلاشي ناعم (Crossfade)', en: 'Smooth Crossfade' },
  { id: 'beat_flash', ar: 'فلاش على الإيقاع (Beat Flash)', en: 'Beat Flash' }
];

export const StudioDirectorBrain: React.FC<StudioDirectorBrainProps> = ({ lang, artists }) => {
  const isAr = lang === 'ar';

  // Saved Projects Library State
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newFormat, setNewFormat] = useState<string>('ai_series');
  const [newTitle, setNewTitle] = useState('');

  // Active Episode (for AI Series)
  const [activeEpisodeId, setActiveEpisodeId] = useState<string | null>(null);

  // Vertex Lyria Music Generator
  const [musicPrompt, setMusicPrompt] = useState('');
  const [generatingMusic, setGeneratingMusic] = useState(false);

  // Multimodal Inputs
  const [songFile, setSongFile] = useState<File | null>(null);
  const [refImageFile, setRefImageFile] = useState<File | null>(null);
  const [textBrief, setTextBrief] = useState('');
  const [suggestions, setSuggestions] = useState<ConceptSuggestion[]>([]);

  // Voice Note Recorder
  const [recording, setRecording] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  // Actions Loading & Messages
  const [directing, setDirecting] = useState(false);
  const [regenSceneNum, setRegenSceneNum] = useState<number | null>(null);
  const [sceneJobs, setSceneJobs] = useState<Record<number, { id: string; status: string; stageLabelAr: string; progress: number; elapsedSeconds?: number; error?: string }>>({});
  const [publishing, setPublishing] = useState(false);
  const [aiCoverPrompt, setAiCoverPrompt] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [kycStatus, setKycStatus] = useState<string>('unverified');
  const [walletModalTab, setWalletModalTab] = useState<'credits' | 'kyc' | null>(null);

  const loadWallet = async () => {
    try {
      const token = localStorage.getItem('domtak_token');
      const res = await fetch('/api/credits/wallet', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (res.ok && data.wallet) {
        setWalletBalance(data.wallet.balanceCredits);
        setKycStatus(data.wallet.kycStatus || 'unverified');
      }
    } catch {
      // Ignore transient wallet load failure
    }
  };

  const loadProjects = async () => {
    try {
      const res = await fetch('/api/studio/projects');
      const data = await res.json();
      if (res.ok) setProjects(data.projects || []);
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    loadProjects();
    loadWallet();
  }, []);

  const openProject = (proj: StudioProject) => {
    setActiveProject(proj);
    setActiveEpisodeId(proj.episodes?.[0]?.id || null);
    setSuggestions([]);
    setAiCoverPrompt(null);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setErrorMsg(null);
    const res = await fetch('/api/studio/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format: newFormat,
        title: newTitle.trim(),
        titleAr: newTitle.trim(),
        artistId: artists[0]?.id || null,
        creatorName: artists[0]?.name || 'DomTak Creator'
      })
    });
    const data = await res.json();
    if (res.ok && data.project) {
      setProjects((prev) => [data.project, ...prev]);
      openProject(data.project);
      setNewTitle('');
      setShowNewModal(false);
    }
  };

  const patchActiveProject = async (updates: Partial<StudioProject>) => {
    if (!activeProject) return;
    const res = await fetch(`/api/studio/projects/${activeProject.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    const data = await res.json();
    if (res.ok && data.project) {
      setActiveProject(data.project);
      setProjects((prev) => prev.map((p) => (p.id === data.project.id ? data.project : p)));
    }
  };

  const handleDeleteProject = async (id: string) => {
    await fetch(`/api/studio/projects/${id}`, { method: 'DELETE' });
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProject?.id === id) setActiveProject(null);
  };

  const handleUploadProjectMedia = async (file: File, kind: 'cover' | 'audio') => {
    if (!activeProject) return;
    setStatusMsg(null);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('kind', kind);
    const res = await fetch(`/api/studio/projects/${activeProject.id}/media`, { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.project) {
      setActiveProject(data.project);
      setProjects((prev) => prev.map((p) => (p.id === data.project.id ? data.project : p)));
      setStatusMsg(kind === 'cover' ? (isAr ? 'تم رفع الغلاف وحفظه في المشروع!' : 'Cover saved!') : isAr ? 'تم رفع الصوت وحفظه!' : 'Audio saved!');
    }
  };

  const handleGenerateAiCoverConcept = async () => {
    if (!activeProject) return;
    setErrorMsg(null);
    const res = await fetch(`/api/studio/projects/${activeProject.id}/ai-cover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: activeProject.description })
    });
    const data = await res.json();
    if (res.ok && data.coverFluxPrompt) {
      setAiCoverPrompt(data.coverFluxPrompt);
      setStatusMsg(isAr ? 'جهّز Gemini برومبت الغلاف الاحترافي (Positive-Only FLUX)!' : 'Gemini crafted your AI Cover prompt!');
    }
  };

  const handleGenerateMusic = async () => {
    if (!activeProject || !musicPrompt.trim()) return;
    setGeneratingMusic(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/brain/music/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: musicPrompt.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Music generation failed');
      await patchActiveProject({ audioUrl: data.audioUrl });
      setStatusMsg(isAr ? 'تم توليد الأغنية عبر Vertex AI Lyria وحفظها في المشروع!' : 'Generated via Vertex Lyria & saved to project!');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Vertex Lyria error');
    } finally {
      setGeneratingMusic(false);
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      setErrorMsg(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setVoiceBlob(blob);
        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append('voice', blob, 'voice-brief.webm');
          const res = await fetch('/api/brain/transcribe', { method: 'POST', body: fd });
          const data = await res.json();
          if (res.ok && data.transcript) {
            setTextBrief((prev) => (prev ? `${prev}\n${data.transcript}` : data.transcript));
          }
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setErrorMsg(isAr ? 'يرجى السماح بصلاحية الميكروفون.' : 'Please allow microphone access.');
    }
  };

  const handleRunGeminiDirector = async (selectedConceptTitle = '') => {
    if (!activeProject) return;
    setDirecting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    const activeEp = activeProject.episodes.find((ep) => ep.id === activeEpisodeId);
    const userMsg =
      selectedConceptTitle ||
      textBrief.trim() ||
      (isAr ? `اقترح أفكار ومشاهد لـ ${activeProject.title}` : `Direct scenes for ${activeProject.title}`);

    try {
      const fd = new FormData();
      fd.append('artistName', activeProject.creatorName);
      fd.append('format', activeProject.format);
      fd.append('projectTitle', activeProject.title);
      if (activeEp) {
        fd.append('seasonNumber', String(activeEp.seasonNumber));
        fd.append('episodeNumber', String(activeEp.episodeNumber));
      }
      if (textBrief.trim()) fd.append('textBrief', textBrief.trim());
      if (selectedConceptTitle) fd.append('selectedConceptTitle', selectedConceptTitle);
      if (activeProject.chatHistory.length > 0) {
        fd.append('conversationHistory', JSON.stringify(activeProject.chatHistory));
      }
      if (songFile) fd.append('songAudio', songFile);
      if (voiceBlob) fd.append('voiceBrief', voiceBlob, 'voice-brief.webm');
      if (refImageFile) fd.append('referenceImage', refImageFile);

      const res = await fetch('/api/brain/direct', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gemini Director failed');

      setSuggestions(data.suggestions || []);
      const reply =
        data.directorReply ||
        (isAr
          ? `تم تحديث ${data.directorPlan?.scenes?.length || 0} مشاهد في المشروع!`
          : `Updated ${data.directorPlan?.scenes?.length || 0} scenes!`);

      const nextHistory = [
        ...activeProject.chatHistory,
        { role: 'user' as const, text: userMsg },
        { role: 'director' as const, text: reply }
      ];

      // If AI Series, also attach scenes onto the active Episode
      let nextEpisodes = activeProject.episodes;
      if (activeProject.format === 'ai_series' && activeEp && data.directorPlan?.scenes) {
        nextEpisodes = activeProject.episodes.map((ep) =>
          ep.id === activeEp.id ? { ...ep, scenes: data.directorPlan.scenes } : ep
        );
      }

      await patchActiveProject({
        plan: data.directorPlan || activeProject.plan,
        chatHistory: nextHistory,
        episodes: nextEpisodes
      });
      setTextBrief('');
      setVoiceBlob(null);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Gemini Director error');
    } finally {
      setDirecting(false);
    }
  };

  const handleRegenerateSingleScene = async (sceneNumber: number) => {
    if (!activeProject) return;
    setRegenSceneNum(sceneNumber);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/studio/projects/${activeProject.id}/scenes/${sceneNumber}/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: textBrief.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scene regenerate failed');
      setActiveProject(data.project);
      setProjects((prev) => prev.map((p) => (p.id === data.project.id ? data.project : p)));
      setStatusMsg(isAr ? `تمت إعادة توليد المشهد #${sceneNumber} لوحده بنجاح!` : `Scene #${sceneNumber} regenerated!`);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Scene regeneration failed');
    } finally {
      setRegenSceneNum(null);
    }
  };

  const handleRenderSceneOnModal = async (sceneNumber: number, mode: 'keyframe' | 'video') => {
    if (!activeProject) return;
    setErrorMsg(null);
    setSceneJobs((prev) => ({
      ...prev,
      [sceneNumber]: {
        id: 'starting',
        status: 'running',
        stageLabelAr: mode === 'keyframe' ? 'جاري إرسال الصورة إلى FLUX A100...' : 'جاري إرسال المشهد إلى Modal H100...',
        progress: 8
      }
    }));

    try {
      let refImageBase64: string | undefined;
      if (refImageFile) {
        refImageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read reference image'));
          reader.readAsDataURL(refImageFile);
        });
      }
      const res = await fetch(`/api/studio/projects/${activeProject.id}/scenes/${sceneNumber}/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, refImageBase64 })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Modal render failed to start');

      const jobId = data.job.id;
      if (data.billing?.balanceAfter !== undefined) {
        setWalletBalance(data.billing.balanceAfter);
      }
      setSceneJobs((prev) => ({ ...prev, [sceneNumber]: data.job }));

      // Poll live render progress every 3.5 seconds until completed or failed
      const poll = async () => {
        try {
          const pr = await fetch(`/api/studio/render-jobs/${jobId}`);
          const pd = await pr.json();
          if (!pr.ok || !pd.job) return;
          setSceneJobs((prev) => ({ ...prev, [sceneNumber]: pd.job }));
          if (pd.project) {
            setActiveProject(pd.project);
            setProjects((prev) => prev.map((p) => (p.id === pd.project.id ? pd.project : p)));
          }
          if (pd.job.status === 'running') {
            window.setTimeout(poll, 3500);
          } else if (pd.job.status === 'completed') {
            setStatusMsg(
              isAr
                ? `تم ريندر المشهد #${sceneNumber} على Modal GPU وحفظه في المشروع!`
                : `Scene #${sceneNumber} rendered on Modal GPU and saved!`
            );
          } else if (pd.job.status === 'failed') {
            setErrorMsg(pd.job.error || 'Render failed');
          }
        } catch {
          // Retry once on transient network blip
          window.setTimeout(poll, 5000);
        }
      };
      window.setTimeout(poll, 3500);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Modal GPU render error');
      setSceneJobs((prev) => ({
        ...prev,
        [sceneNumber]: { id: 'err', status: 'failed', stageLabelAr: e?.message || 'خطأ في الريندر', progress: 0, error: e?.message }
      }));
    }
  };

  const handleMoveScene = async (index: number, direction: -1 | 1) => {
    if (!activeProject?.plan?.scenes) return;
    const arr = [...activeProject.plan.scenes];
    const target = index + direction;
    if (target < 0 || target >= arr.length) return;
    [arr[index], arr[target]] = [arr[target], arr[index]];
    const renumbered = arr.map((s, i) => ({ ...s, sceneNumber: i + 1 }));
    await patchActiveProject({ plan: { ...activeProject.plan, scenes: renumbered } });
  };

  const handleAddEpisode = async () => {
    if (!activeProject) return;
    const nextNum = activeProject.episodes.length + 1;
    const newEp: StudioEpisode = {
      id: `ep-${Date.now().toString(36)}`,
      seasonNumber: 1,
      episodeNumber: nextNum,
      title: isAr ? `الحلقة ${nextNum}` : `Episode ${nextNum}`,
      status: 'draft',
      publishedEpisodeId: null,
      scenes: []
    };
    const nextEps = [...activeProject.episodes, newEp];
    await patchActiveProject({ episodes: nextEps });
    setActiveEpisodeId(newEp.id);
  };

  const handlePublish = async (episodeId?: string) => {
    if (!activeProject) return;
    setPublishing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/studio/projects/${activeProject.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Publish failed');
      setActiveProject(data.project);
      setProjects((prev) => prev.map((p) => (p.id === data.project.id ? data.project : p)));
      setStatusMsg(
        episodeId
          ? isAr
            ? 'تم نشر الحلقة مباشرة على صفحة المسلسل في DomTak.ai! ✅'
            : 'Episode published live to DomTak.ai! ✅'
          : isAr
          ? 'تم نشر المشروع مباشرة على صفحتك في DomTak.ai! ✅'
          : 'Project published live to your DomTak.ai page! ✅'
      );
    } catch (e: any) {
      setErrorMsg(e?.message || 'Publish failed');
    } finally {
      setPublishing(false);
    }
  };

  const getFormatMeta = (id: string) => FORMAT_CARDS.find((f) => f.id === id) || FORMAT_CARDS[0];

  // =========================================================================
  // VIEW A: MY SAVED PROJECTS LIBRARY (DRAFT & PUBLISHED — LEAVE & RETURN!)
  // =========================================================================
  if (!activeProject) {
    return (
      <div className="space-y-6">
        <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shadow-lg">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white">
                {isAr ? 'استوديو DomTak AI — مشاريعي المحفوظة (Gemini Brain)' : 'DomTak AI Studio — My Saved Projects (Gemini Brain)'}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isAr
                  ? 'كل مشروع ينحفظ كـ مسودة (Draft) لتروح وترجع عليه بأي وقت، تعدّل وتعيد أي مشهد، وتنشره على صفحتك بضغطة زر!'
                  : 'Every project saves as a Draft so you can leave & resume anytime, edit/regenerate any scene, and publish with one click.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setWalletModalTab('credits')}
              className="px-3.5 py-2.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Coins className="w-4 h-4" />
              {walletBalance !== null ? `${walletBalance.toLocaleString()} ${isAr ? 'كريديت' : 'Credits'}` : isAr ? 'المحفظة' : 'Wallet'}
            </button>
            <button
              type="button"
              onClick={() => setWalletModalTab('kyc')}
              className={`px-3.5 py-2.5 rounded-2xl border font-extrabold text-xs flex items-center gap-1.5 cursor-pointer ${
                kycStatus === 'approved'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              {kycStatus === 'approved'
                ? isAr
                  ? 'موثّق KYC ✓'
                  : 'KYC Verified ✓'
                : kycStatus === 'pending_review'
                ? isAr
                  ? 'KYC قيد المراجعة'
                  : 'KYC Pending'
                : isAr
                ? 'توثيق KYC'
                : 'Verify KYC'}
            </button>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:opacity-95 text-white font-extrabold text-sm flex items-center gap-2 shadow-xl cursor-pointer"
            >
              <Plus className="w-5 h-5" />
              {isAr ? 'مشروع جديد' : 'New Project'}
            </button>
          </div>
        </div>

        {walletModalTab && (
          <CreditsKycPanel
            lang={lang}
            authToken={localStorage.getItem('domtak_token')}
            initialTab={walletModalTab}
            onClose={() => setWalletModalTab(null)}
            onWalletUpdated={(w) => {
              setWalletBalance(w.balanceCredits);
              setKycStatus(w.kycStatus);
            }}
          />
        )}

        {/* New Project Modal / Inline Drawer */}
        {showNewModal && (
          <form onSubmit={handleCreateProject} className="rounded-3xl bg-zinc-900 border border-violet-500/40 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-white">
                {isAr ? 'اختر نوع المشروع الجديد (يُحفظ كمسودة أولاً):' : 'Choose Your New Project Type (Starts as Draft):'}
              </h3>
              <button type="button" onClick={() => setShowNewModal(false)} className="text-xs text-zinc-400 hover:text-white cursor-pointer">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {FORMAT_CARDS.map((card) => {
                const Icon = card.icon;
                const selected = newFormat === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setNewFormat(card.id)}
                    className={`text-start p-3.5 rounded-2xl border transition cursor-pointer space-y-1.5 ${
                      selected ? 'bg-violet-600/20 border-violet-500' : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${selected ? 'text-violet-300' : 'text-zinc-400'}`} />
                    <div className="font-extrabold text-xs text-white">{isAr ? card.ar : card.en}</div>
                    <div className="text-[11px] text-zinc-400">{isAr ? card.descAr : card.descEn}</div>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={isAr ? 'اكتب اسم المشروع / المسلسل / الأغنية / الفيلم...' : 'Enter project / series / song / film title...'}
                className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-3 text-sm text-white"
              />
              <button
                type="submit"
                className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
              >
                {isAr ? 'إنشاء المسودة والدخول للاستوديو' : 'Create Draft & Open Studio'}
              </button>
            </div>
          </form>
        )}

        {/* Saved Projects Grid */}
        {loadingProjects ? (
          <div className="rounded-3xl bg-zinc-900/60 border border-zinc-800 p-12 text-center text-sm text-zinc-400">
            {isAr ? 'جاري تحميل مشاريعك...' : 'Loading your studio projects...'}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-3xl bg-zinc-900/60 border border-dashed border-zinc-700 p-12 text-center space-y-3">
            <FolderOpen className="w-10 h-10 text-violet-400 mx-auto" />
            <div className="font-bold text-white text-base">
              {isAr ? 'ما عندك مشاريع بعد — ابدأ أول مشروع هسا!' : 'No saved projects yet — start your first one!'}
            </div>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              {isAr
                ? 'سواء بدك تعمل مسلسل بحلقات، أغنية صوتية مع غلاف، فيديو كليب، تَكّات 9:16، أو فيلم قصير — كل شي بينحفظ هون.'
                : 'Series with episodes, audio songs with AI covers, music videos, 9:16 Taks, or short films — everything saves here.'}
            </p>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs cursor-pointer"
            >
              + {isAr ? 'إنشاء أول مشروع' : 'Create First Project'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((p) => {
              const meta = getFormatMeta(p.format);
              const Icon = meta.icon;
              return (
                <div
                  key={p.id}
                  className="rounded-2xl bg-zinc-900/90 border border-zinc-800 hover:border-violet-500/60 overflow-hidden flex flex-col justify-between transition"
                >
                  <div className="h-32 bg-gradient-to-br from-violet-900/60 via-zinc-900 to-zinc-950 relative p-3 flex flex-col justify-between">
                    {p.coverUrl && <img src={p.coverUrl} alt={p.title} className="absolute inset-0 w-full h-full object-cover opacity-75" />}
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-black/65 text-[11px] font-bold text-white flex items-center gap-1">
                        <Icon className="w-3 h-3" /> {isAr ? meta.ar : meta.en}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          p.status === 'published' ? 'bg-emerald-600 text-white' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {p.status === 'published' ? (isAr ? 'منشور ✅' : 'Published ✅') : isAr ? 'مسودة (Draft)' : 'Draft'}
                      </span>
                    </div>
                  </div>
                  <div className="p-4 space-y-3">
                    <div>
                      <h3 className="font-extrabold text-white text-base truncate">{p.title}</h3>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {p.format === 'ai_series'
                          ? `${p.episodes.length} ${isAr ? 'حلقات' : 'episodes'}`
                          : `${p.plan?.scenes?.length || 0} ${isAr ? 'مشاهد' : 'scenes'}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openProject(p)}
                        className="flex-1 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs cursor-pointer"
                      >
                        {isAr ? 'فتح ومتابعة العمل' : 'Open & Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(p.id)}
                        className="p-2 rounded-xl bg-zinc-800 hover:bg-rose-600 text-zinc-400 hover:text-white transition cursor-pointer"
                        title={isAr ? 'حذف' : 'Delete'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW B: ACTIVE PROJECT WORKSPACE (COVER, EPISODES, GEMINI, MONTAGE, PUBLISH)
  // =========================================================================
  const meta = getFormatMeta(activeProject.format);
  const scenes = activeProject.plan?.scenes || [];

  return (
    <div className="space-y-6">
      {/* Top Workspace Bar: Back + Title + Status + One-Click Publish */}
      <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setActiveProject(null)}
            className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-500/20 text-violet-300">
                {isAr ? meta.ar : meta.en}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  activeProject.status === 'published'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {activeProject.status === 'published' ? (isAr ? 'منشور على صفحتك ✅' : 'Published ✅') : isAr ? 'مسودة محفوظة (Draft)' : 'Saved Draft'}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-white truncate mt-1">{activeProject.title}</h2>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setWalletModalTab('credits')}
            className="px-3 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <Coins className="w-4 h-4" />
            {walletBalance !== null ? `${walletBalance.toLocaleString()} ${isAr ? 'كريديت' : 'cr'}` : isAr ? 'المحفظة' : 'Wallet'}
          </button>
          <button
            type="button"
            onClick={() => setWalletModalTab('kyc')}
            className={`px-3 py-2.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ${
              kycStatus === 'approved'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {kycStatus === 'approved' ? (isAr ? 'KYC ✓' : 'KYC ✓') : 'KYC'}
          </button>
          <label className="px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer">
            <ImageIcon className="w-4 h-4 text-cyan-400" />
            {isAr ? 'رفع غلاف (Cover)' : 'Upload Cover'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleUploadProjectMedia(e.target.files[0], 'cover')}
            />
          </label>
          <button
            type="button"
            onClick={handleGenerateAiCoverConcept}
            className="px-3.5 py-2.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 text-xs font-bold text-violet-300 flex items-center gap-1.5 cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            {isAr ? 'تصميم غلاف AI' : 'AI Cover'}
          </button>
          <button
            type="button"
            onClick={() => handlePublish()}
            disabled={publishing}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs flex items-center gap-2 shadow-lg cursor-pointer"
          >
            {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
            {activeProject.status === 'published'
              ? isAr
                ? 'تحديث النشر'
                : 'Update Published'
              : isAr
              ? 'نشر على صفحتي (Publish)'
              : 'Publish to My Page'}
          </button>
        </div>
      </div>

      {errorMsg && <div className="rounded-2xl bg-rose-500/15 border border-rose-500/30 p-3.5 text-xs text-rose-300 font-semibold">{errorMsg}</div>}
      {statusMsg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-3.5 text-xs text-emerald-300 font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
        </div>
      )}
      {aiCoverPrompt && (
        <div className="rounded-2xl bg-violet-500/10 border border-violet-500/30 p-3.5 text-xs text-zinc-200">
          <strong className="text-violet-300">{isAr ? 'برومبت الغلاف المولّد من Gemini:' : 'AI Cover Prompt:'}</strong> {aiCoverPrompt}
        </div>
      )}

      {/* IF AI SERIES: SEASONS & EPISODES MANAGER (PUBLISH EACH EPISODE WITH ONE CLICK!) */}
      {activeProject.format === 'ai_series' && (
        <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-sm text-white flex items-center gap-2">
              <Tv className="w-4 h-4 text-fuchsia-400" />
              {isAr ? 'حلقات المسلسل (انشر المسلسل أولاً ثم انشر كل حلقة بضغطة زر):' : 'Series Episodes (Publish Series, then Publish Each Episode):'}
            </div>
            <button
              type="button"
              onClick={handleAddEpisode}
              className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {isAr ? 'إضافة حلقة جديدة' : 'Add Episode'}
            </button>
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {activeProject.episodes.map((ep) => {
              const selected = ep.id === activeEpisodeId;
              return (
                <div
                  key={ep.id}
                  onClick={() => setActiveEpisodeId(ep.id)}
                  className={`shrink-0 rounded-2xl border p-3 flex items-center gap-3 cursor-pointer transition ${
                    selected ? 'bg-violet-600/20 border-violet-500' : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div>
                    <div className="text-xs font-extrabold text-white">
                      S{ep.seasonNumber} • {ep.title}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {ep.status === 'published' ? (isAr ? 'منشورة ✅' : 'Published ✅') : isAr ? 'مسودة' : 'Draft'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePublish(ep.id);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    {ep.status === 'published' ? (isAr ? 'منشورة' : 'Live') : isAr ? 'نشر الحلقة' : 'Publish Ep'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* IF AUDIO/MUSIC FORMAT: VERTEX LYRIA MUSIC OR AUDIO UPLOAD */}
      {meta.needsMusic && (
        <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-3">
          <div className="font-bold text-sm text-white flex items-center gap-2">
            <Music className="w-4 h-4 text-violet-400" />
            {isAr ? 'الصوت والموسيقى (ولّد بـ Vertex Lyria أو ارفع أغنيتك)' : 'Audio & Music (Generate via Vertex Lyria or Upload)'}
          </div>
          <div className="flex flex-col md:flex-row gap-2.5">
            <input
              type="text"
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              placeholder={isAr ? 'اوصف الموسيقى لتوليدها بـ Vertex Lyria...' : 'Describe music to generate via Vertex Lyria...'}
              className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
            />
            <button
              type="button"
              onClick={handleGenerateMusic}
              disabled={generatingMusic || !musicPrompt.trim()}
              className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {generatingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {isAr ? 'توليد (Lyria)' : 'Generate'}
            </button>
            <label className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4 text-cyan-400" />
              {isAr ? 'رفع أغنية' : 'Upload Audio'}
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setSongFile(f);
                    handleUploadProjectMedia(f, 'audio');
                  }
                }}
              />
            </label>
          </div>
          {activeProject.audioUrl && <audio controls src={activeProject.audioUrl} className="w-full" />}
        </div>
      )}

      {/* GEMINI BRAIN STEP-BY-STEP CO-DIRECTOR */}
      <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-sm text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-violet-400" />
            {isAr ? 'عقل المخرج Gemini (يمشي معك خطوة بخطوة بالصوت أو الكتابة)' : 'Gemini Co-Director (Step-by-Step via Voice or Text)'}
          </div>
          <div className="flex items-center gap-2">
            <label className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer">
              <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
              {refImageFile ? refImageFile.name.slice(0, 14) : isAr ? 'صورة Reference' : 'Reference Img'}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => setRefImageFile(e.target.files?.[0] || null)} />
            </label>
            <button
              type="button"
              onClick={toggleRecording}
              disabled={transcribing}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                recording ? 'bg-rose-600 text-white animate-pulse' : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {transcribing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : recording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
              {recording ? (isAr ? 'إيقاف وتفريغ' : 'Stop') : isAr ? 'احكِ بالصوت' : 'Voice Brief'}
            </button>
          </div>
        </div>

        {activeProject.chatHistory.length > 0 && (
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-2 max-h-52 overflow-y-auto">
            {activeProject.chatHistory.map((m, i) => (
              <div
                key={i}
                className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                  m.role === 'user' ? 'bg-violet-600/15 border border-violet-500/30 text-white' : 'bg-zinc-900 border border-zinc-800 text-zinc-200'
                }`}
              >
                <strong className="me-1.5">{m.role === 'user' ? (isAr ? 'أنت:' : 'You:') : isAr ? 'Gemini المخرج:' : 'Gemini:'}</strong>
                {m.text}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={textBrief}
            onChange={(e) => setTextBrief(e.target.value)}
            placeholder={
              isAr
                ? 'احكِ للمخرج شو بدك أو اتركه فاضي ليقترحلك 3 أفكار ومشاهد...'
                : 'Tell Gemini what you want, or leave blank for 3 concepts...'
            }
            className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-3 text-sm text-white"
          />
          <button
            type="button"
            onClick={() => handleRunGeminiDirector('')}
            disabled={directing}
            className="px-5 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:opacity-95 disabled:opacity-50 text-white font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            {directing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {isAr ? 'توجيه Gemini' : 'Ask Gemini'}
          </button>
        </div>

        {suggestions.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {suggestions.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleRunGeminiDirector(isAr ? c.titleAr : c.titleEn)}
                className="text-start rounded-2xl bg-zinc-950 hover:border-violet-500 border border-zinc-800 p-3.5 space-y-1 cursor-pointer transition"
              >
                <div className="font-extrabold text-xs text-white">{isAr ? c.titleAr : c.titleEn}</div>
                <p className="text-[11px] text-zinc-400">{isAr ? c.pitchAr : c.pitchEn}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* MINI-MONTAGE, EFFECTS & PER-SCENE REGENERATE */}
      <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="font-extrabold text-sm text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-cyan-400" />
            {isAr ? `المونتاج والمؤثرات والمشاهد (${scenes.length} مشاهد)` : `Mini-Montage, Effects & Scenes (${scenes.length})`}
          </div>
          {/* Effects Bar */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={activeProject.effects?.lut || 'golden_stage'}
              onChange={(e) => patchActiveProject({ effects: { ...activeProject.effects, lut: e.target.value } })}
              className="rounded-xl bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-white"
            >
              {LUT_OPTIONS.map((l) => (
                <option key={l.id} value={l.id}>{isAr ? l.ar : l.en}</option>
              ))}
            </select>
            <select
              value={activeProject.effects?.transition || 'cut'}
              onChange={(e) => patchActiveProject({ effects: { ...activeProject.effects, transition: e.target.value } })}
              className="rounded-xl bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-white"
            >
              {TRANSITION_OPTIONS.map((tr) => (
                <option key={tr.id} value={tr.id}>{isAr ? tr.ar : tr.en}</option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(activeProject.effects?.subtitles)}
                onChange={(e) => patchActiveProject({ effects: { ...activeProject.effects, subtitles: e.target.checked } })}
              />
              {isAr ? 'ترجمة/كلمات' : 'Subtitles'}
            </label>
          </div>
        </div>

        {activeProject.plan?.characters && activeProject.plan.characters.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="text-amber-300 font-bold flex items-center gap-1">
              <Users className="w-3.5 h-3.5" /> {isAr ? 'الشخصيات:' : 'Cast:'}
            </span>
            {activeProject.plan.characters.map((ch, idx) => (
              <span key={idx} className="px-2.5 py-0.5 rounded-full bg-zinc-950 border border-zinc-800 text-white font-semibold">
                {ch.name}
              </span>
            ))}
          </div>
        )}

        {scenes.length === 0 ? (
          <div className="rounded-2xl bg-zinc-950 border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-400">
            {isAr
              ? 'اضغط «توجيه Gemini» فوق عشان يبني لك المشاهد خطوة بخطوة وتقدر تعيد توليد أي مشهد لوحده!'
              : 'Click "Ask Gemini" above to generate your scenes — then reorder or regenerate any single scene!'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {scenes.map((sc, idx) => {
              const job = sceneJobs[sc.sceneNumber];
              const isRendering = job?.status === 'running';
              return (
              <div key={sc.sceneNumber} className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-violet-600 text-white text-[11px] font-bold">#{sc.sceneNumber}</span>
                      <span className="text-xs font-bold text-white">{sc.cameraLabelAr || sc.type}</span>
                      <span className="text-[11px] text-cyan-300 font-semibold">{sc.startSec}s → {sc.endSec}s</span>
                      <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-[10px] text-zinc-300">{sc.audioSource}</span>
                      {sc.qc?.passed && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                          ✓ Auto-QC
                        </span>
                      )}
                    </div>
                    {sc.dialogueOrLyrics && <div className="text-xs font-semibold text-amber-300">💬 {sc.dialogueOrLyrics}</div>}
                    <p className="text-xs text-zinc-400 leading-relaxed">{sc.ltxPrompt}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveScene(idx, -1)}
                      disabled={idx === 0}
                      className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white cursor-pointer"
                      title={isAr ? 'تقديم المشهد' : 'Move Up'}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveScene(idx, 1)}
                      disabled={idx === scenes.length - 1}
                      className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white cursor-pointer"
                      title={isAr ? 'تأخير المشهد' : 'Move Down'}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRegenerateSingleScene(sc.sceneNumber)}
                      disabled={regenSceneNum === sc.sceneNumber || isRendering}
                      className="px-2.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      {regenSceneNum === sc.sceneNumber ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      {isAr ? 'تعديل' : 'Regen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRenderSceneOnModal(sc.sceneNumber, 'keyframe')}
                      disabled={isRendering}
                      className="px-2.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title={isAr ? 'توليد صورة FLUX A100 + فحص Auto-QC' : 'Generate FLUX Keyframe + Auto-QC'}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      {isAr ? 'صورة FLUX' : 'FLUX Image'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRenderSceneOnModal(sc.sceneNumber, 'video')}
                      disabled={isRendering}
                      className="px-3 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title={isAr ? 'ريندر فيديو HD على Modal H100 (LTX 2.5)' : 'Render HD Video on Modal H100'}
                    >
                      {isRendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                      {isAr ? 'ريندر H100' : 'Render H100'}
                    </button>
                  </div>
                </div>

                {job && (job.status === 'running' || job.status === 'failed') && (
                  <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className={job.status === 'failed' ? 'text-rose-400 font-semibold' : 'text-cyan-300 font-semibold'}>
                        {job.stageLabelAr}
                      </span>
                      <span className="text-zinc-400">
                        {job.progress}% {job.elapsedSeconds ? `• ${job.elapsedSeconds}s` : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${job.status === 'failed' ? 'bg-rose-500' : 'bg-gradient-to-r from-violet-500 to-cyan-400'}`}
                        style={{ width: `${Math.max(5, job.progress)}%` }}
                      />
                    </div>
                  </div>
                )}

                {(sc.renderedImageUrl || sc.renderedVideoUrl) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {sc.renderedImageUrl && (
                      <div className="rounded-xl overflow-hidden border border-zinc-800 bg-black">
                        <div className="px-2.5 py-1 text-[10px] font-bold text-zinc-400 bg-zinc-900/90 flex items-center justify-between">
                          <span>FLUX.1 Keyframe</span>
                          {sc.qc?.detectedText && <span className="text-emerald-400">OCR: {sc.qc.detectedText}</span>}
                        </div>
                        <img src={sc.renderedImageUrl} alt={`Scene ${sc.sceneNumber}`} className="w-full max-h-56 object-cover" />
                      </div>
                    )}
                    {sc.renderedVideoUrl && (
                      <div className="rounded-xl overflow-hidden border border-violet-500/40 bg-black">
                        <div className="px-2.5 py-1 text-[10px] font-bold text-violet-300 bg-zinc-900/90">
                          LTX 2.5 H100 HD Video
                        </div>
                        <video src={sc.renderedVideoUrl} controls playsInline className="w-full max-h-56 bg-black" />
                      </div>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}
      </div>

      {walletModalTab && (
        <CreditsKycPanel
          lang={lang}
          authToken={localStorage.getItem('domtak_token')}
          initialTab={walletModalTab}
          onClose={() => setWalletModalTab(null)}
          onWalletUpdated={(w) => {
            setWalletBalance(w.balanceCredits);
            setKycStatus(w.kycStatus);
          }}
        />
      )}
    </div>
  );
};
