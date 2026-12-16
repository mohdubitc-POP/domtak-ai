import React, { useEffect, useRef, useState } from 'react';
import {
  Clapperboard,
  Upload,
  Sparkles,
  Rocket,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Film,
  Image as ImageIcon,
  Music,
  Download,
  Lock,
  Mic,
  Square,
  Send,
  MessageSquare,
  FolderOpen,
  Plus,
  Trash2,
  Check,
  UserCheck,
  Clock,
  ArrowRight,
  Volume2,
  AudioLines,
  Play
} from 'lucide-react';
import { DomTakSelect } from './DomTakSelect';
import { DomTakVoiceMicButton } from './DomTakVoiceMicButton';
import { DomTakAudioPlayer, DomTakVideoPlayer } from './DomTakMediaPlayer';
import { CreditConfirmModal, DomTakPricePill, useDomTakPricing } from './CreditConfirmModal';
import { DomTakConfirmModal } from './DomTakConfirmModal';
import { CinaChatWorkspace } from './CinaChatWorkspace';
import { isNativeSpeechSupported, startInstantVoiceDictation, type LiveSpeechController } from '../utils/instantVoiceInput';
import type { Artist } from '../types';
import {
  createCinaProject,
  deleteCinaProject,
  fetchArtistVoiceHistory,
  fetchCinaProjects,
  updateCinaProject,
  type CharacterVaultItem,
  type CinaProject,
  type CinaProjectType
} from '../api';

interface RefAsset {
  tag: string;
  filename: string;
  publicUrl: string;
}

interface SfxCueItem {
  id?: string;
  titleAr: string;
  prompt: string;
  startOffsetSec?: number;
  durationSec?: number;
  volume?: number;
  audioUrl?: string;
  localPath?: string;
}

interface StudioAudioAsset {
  id: string;
  projectId: string | null;
  assetType: 'score' | 'sfx';
  scope: 'project' | 'scene';
  shotNumber: number | null;
  title: string;
  prompt: string;
  mood: string;
  audioUrl: string;
  localPath?: string | null;
  durationSec: number;
  startOffsetSec: number;
  volume: number;
  engine: string;
  pinned: boolean;
  createdAt: string;
}

interface BlueprintShot {
  shotNumber: number;
  refTag: string;
  refPreviewUrl?: string;
  cutMode?: 'new_angle' | 'continue_seamless';
  isLipSync?: boolean;
  cameraLabelAr: string;
  audioStartSec?: number;
  durationSec: number;
  dialogueOrLyrics?: string;
  sfxCues?: SfxCueItem[];
  fluxPrompt: string;
  endFluxPrompt?: string;
  ltxPrompt: string;
  imageUrl?: string;
  modalImagePath?: string;
  approved?: boolean;
  qc?: { passed?: boolean; reason?: string; issues?: string[]; attempts?: number } | null;
}

interface CinaDirectorProps {
  lang: 'ar' | 'en';
  apiBase?: string;
  artists?: Artist[];
  activeArtistId?: string;
  preloadedAudio?: { id: string; title: string; audioUrl: string } | null;
  onConsumePreloadedAudio?: () => void;
  preloadedRefFile?: { file: File; label: string } | null;
  onConsumePreloadedRefFile?: () => void;
}

/**
 * Standalone Portable React Module: "CINA Director" (سينا دايركتور — المخرج سينا).
 * Drop into any React app with: <CinaDirector lang="ar" apiBase="/api/cina-director" />
 */
export const CinaDirector: React.FC<CinaDirectorProps> = ({
  lang,
  apiBase = '/api/cina-director',
  artists = [],
  activeArtistId,
  preloadedAudio = null,
  onConsumePreloadedAudio,
  preloadedRefFile = null,
  onConsumePreloadedRefFile
}) => {
  const isAr = lang === 'ar';
  const [access, setAccess] = useState<{ allowed: boolean; voiceChatAllowed?: boolean; currentTier: string; batchCostCredits: number; balanceCredits: number } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'cina'; text: string; action?: string; targetShot?: number | null }>>([
    {
      role: 'cina',
      text: isAr
        ? 'أهلاً بك مع المخرج سينا  — احكي معي بالصوت (بأي لهجة عربية أو إنجليزية) أو اكتب فكرتك، وراح أكتبلك السكريبت والأزياء وأعدّل أي لقطة تطلبها خطوة بخطوة!'
        : 'Welcome to CINA Director  — speak by voice or type your vision, and I will direct your script, Act wardrobes, and critique/refine any shot step-by-step!'
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [briefRecording, setBriefRecording] = useState(false);
  const [briefTranscribing, setBriefTranscribing] = useState(false);
  const [briefRecSec, setBriefRecSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const briefRecRef = useRef<MediaRecorder | null>(null);
  const briefLiveRecRef = useRef<LiveSpeechController | null>(null);
  const briefBaseTextRef = useRef<string>('');
  const briefChunksRef = useRef<Blob[]>([]);
  const briefTimerRef = useRef<number | null>(null);
  const [packId, setPackId] = useState<string | null>(null);
  const [assets, setAssets] = useState<RefAsset[]>([]);
  const [audioAsset, setAudioAsset] = useState<{
    filename: string;
    publicUrl: string;
    vocalsFilename?: string | null;
    vocalsPublicUrl?: string | null;
    instrumentalFilename?: string | null;
    instrumentalPublicUrl?: string | null;
  } | null>(null);
  const [uploadingStems, setUploadingStems] = useState(false);
  const [librarySongs, setLibrarySongs] = useState<Array<{ id: string; artistId: string; artistName?: string; title: string; audioUrl: string; status: string }>>([]);
  const [selectedLibrarySongId, setSelectedLibrarySongId] = useState<string>('');
  const [preparedLibrarySongId, setPreparedLibrarySongId] = useState<string>('');
  const [clipDurationMode, setClipDurationMode] = useState<'30s' | '60s' | 'full'>('30s');
  const [importingLibrarySong, setImportingLibrarySong] = useState(false);
  const [promptsText, setPromptsText] = useState('');
  const [brief, setBrief] = useState('');
  const [format, setFormat] = useState('music_video');
  const [aspectRatio, setAspectRatio] = useState('16:9');

  // Hierarchical CINA Projects & Locked Character Cast
  const [projects, setProjects] = useState<CinaProject[]>([]);
  const [activeProjectType, setActiveProjectType] = useState<CinaProjectType>('series');
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [selectedCharacterIds, setSelectedCharacterIds] = useState<string[]>([]);
  const selectedCharacterId = selectedCharacterIds[0] || '';
  const [promotedCharItems, setPromotedCharItems] = useState<CharacterVaultItem[]>([]);

  const parseCastIds = (raw?: string | null): string[] =>
    String(raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const toggleCastMember = async (charId: string) => {
    const next = selectedCharacterIds.includes(charId)
      ? selectedCharacterIds.filter((x) => x !== charId)
      : [...selectedCharacterIds, charId];
    setSelectedCharacterIds(next);
    if (activeProject) {
      try {
        const joined = next.length > 0 ? next.join(',') : null;
        const updated = await updateCinaProject(activeProject.id, { characterArtistId: joined });
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      } catch {}
    }
  };
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const lockedCharacters = artists.filter((a) => Boolean(a.loraPath || a.voiceCapsulePath || a.voiceRefUrl));
  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const activeSeriesTitle = activeProject?.projectType === 'series' ? activeProject.title : '';
  const seriesEpisodes = activeSeriesTitle
    ? projects
        .filter((p) => p.projectType === 'series' && p.title === activeSeriesTitle)
        .sort((a, b) => a.seasonNum - b.seasonNum || a.episodeNum - b.episodeNum)
    : [];

  // Group saved projects for the Projects Hub (series grouped cleanly by title)
  const groupedHubProjects = React.useMemo(() => {
    const out: Array<{ project: CinaProject; episodeCount: number }> = [];
    const seenSeries = new Set<string>();
    for (const p of projects) {
      if (p.projectType === 'series') {
        if (seenSeries.has(p.title)) continue;
        seenSeries.add(p.title);
        const eps = projects.filter((x) => x.projectType === 'series' && x.title === p.title);
        const firstEp = [...eps].sort((a, b) => a.seasonNum - b.seasonNum || a.episodeNum - b.episodeNum)[0] || p;
        out.push({ project: firstEp, episodeCount: eps.length });
      } else {
        out.push({ project: p, episodeCount: 1 });
      }
    }
    return out;
  }, [projects]);

  const [uploading, setUploading] = useState(false);
  const [directorMode, setDirectorMode] = useState<'auto' | 'manual' | 'chat'>('auto');
  const [enhancingShotNum, setEnhancingShotNum] = useState<number | null>(null);
  const [planning, setPlanning] = useState(false);
  const [generatingFrames, setGeneratingFrames] = useState(false);
  const [rerollingShotNum, setRerollingShotNum] = useState<number | null>(null);
  const [blueprint, setBlueprint] = useState<{
    projectTitleAr: string;
    projectTitleEn: string;
    directorSummaryAr: string;
    continuityLedger?: string;
    soundtrack?: { titleAr?: string; mood?: string; bpm?: number; prompt?: string };
    shots: BlueprintShot[];
  } | null>(null);

  // Cinema Soundtrack (Score) & Sound Effects (SFX) Studio state
  const [audioAssets, setAudioAssets] = useState<StudioAudioAsset[]>([]);
  const [selectedScoreId, setSelectedScoreId] = useState<string | null>(null);
  const [scorePanelOpen, setScorePanelOpen] = useState(false);
  const [scoreScope, setScoreScope] = useState<'project' | 'scene'>('project');
  const [scoreMood, setScoreMood] = useState('دراما سينمائية');
  const [scoreBpm, setScoreBpm] = useState(86);
  const [scorePrompt, setScorePrompt] = useState('');
  const [generatingScore, setGeneratingScore] = useState(false);
  const [sfxDrawerShotNum, setSfxDrawerShotNum] = useState<number | null>(null);
  const [sfxPromptInput, setSfxPromptInput] = useState('');
  const [sfxOffsetInput, setSfxOffsetInput] = useState('0');
  const [sfxDurationInput, setSfxDurationInput] = useState('4');
  const [generatingSfxKey, setGeneratingSfxKey] = useState<string | null>(null);

  const [batch, setBatch] = useState<any>(null);
  const [timelinePreviewShotNum, setTimelinePreviewShotNum] = useState<number | null>(null);
  const [historyBatches, setHistoryBatches] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { prices, balance, refreshPricing } = useDomTakPricing();
  const [pendingAction, setPendingAction] = useState<{
    title: string;
    cost: number;
    run: () => void;
  } | null>(null);

  const effectiveBalance = balance ?? access?.balanceCredits ?? null;
  const activeBatchCost =
    format === 'taks_9_16'
      ? (prices.cina_short_clip ?? 300)
      : format === 'ai_series'
      ? (prices.cina_series_minute ?? 400)
      : (prices.auto_director_batch ?? access?.batchCostCredits ?? 1200);
  const blueprintCost = prices.director_plan ?? 10;
  const perFrameCost = prices.flux_keyframe ?? 10;
  const regenFrameCost = prices.scene_regen ?? 5;
  const approvedShots = (blueprint?.shots || []).filter((s) => s.approved !== false);
  const totalTimelineSec = approvedShots.reduce((acc, s) => acc + (Number(s.durationSec) || 6), 0);
  const previewFramesTotalCost = Math.max(1, approvedShots.length) * perFrameCost;

  const formatTimeSec = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  useEffect(() => {
    fetchCinaProjects(activeArtistId)
      .then((list) => {
        setProjects(list);
      })
      .catch(() => {});
  }, [activeArtistId]);

  useEffect(() => {
    if (!selectedCharacterId) {
      setPromotedCharItems([]);
      return;
    }
    fetchArtistVoiceHistory(selectedCharacterId, true)
      .then(setPromotedCharItems)
      .catch(() => setPromotedCharItems([]));
  }, [selectedCharacterId]);

  const mapProjectTypeToFormat = (pt: CinaProjectType) => {
    if (pt === 'series') return 'ai_series';
    if (pt === 'taks_9_16') return 'taks_9_16';
    if (pt === 'short_film' || pt === 'commercial') return 'short_film';
    return 'music_video';
  };

  const handleSelectProjectType = (pt: CinaProjectType) => {
    setActiveProjectType(pt);
    setFormat(mapProjectTypeToFormat(pt));
    if (pt === 'taks_9_16') setAspectRatio('9:16');
    else setAspectRatio('16:9');
  };

  const hydratePackById = async (pid: string | null | undefined) => {
    if (!pid) return;
    try {
      const r = await fetch(`${apiBase}/pack/${encodeURIComponent(pid)}`, { headers: authHeaders() });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok) {
        setPackId(d.packId);
        if (Array.isArray(d.assets)) setAssets(d.assets);
        if (d.audioAsset) setAudioAsset(d.audioAsset);
        if (d.promptsText) setPromptsText(d.promptsText);
      }
    } catch {}
  };

  const findMatchingBatchForProject = (proj: CinaProject | null, savedBp: any, batchesList: any[]) => {
    if (!proj || !Array.isArray(batchesList) || batchesList.length === 0) return null;
    const lastId = savedBp?.lastBatchId || null;
    if (lastId) {
      const byId = batchesList.find((b) => b.id === lastId);
      if (byId) return byId;
    }
    const savedPack = savedBp?.packId || null;
    const candidates = batchesList.filter(
      (b) =>
        (savedPack && b.packId === savedPack) ||
        b.titleAr === proj.title ||
        b.titleEn === proj.title
    );
    if (candidates.length === 0) return null;
    return candidates.find((b) => b.status === 'completed' && b.masterVideoUrl) || candidates[0];
  };

  const handleOpenProject = (proj: CinaProject) => {
    setActiveProjectId(proj.id);
    setTimelinePreviewShotNum(null);
    try {
      sessionStorage.setItem('domtak_cina_open_project_id', proj.id);
    } catch {}
    setActiveProjectType(proj.projectType);
    setFormat(mapProjectTypeToFormat(proj.projectType));
    setAspectRatio(proj.projectType === 'taks_9_16' ? '9:16' : '16:9');
    const cast = parseCastIds(proj.characterArtistId);
    setSelectedCharacterIds(cast);
    const savedBp = proj.blueprint && typeof proj.blueprint === 'object' ? proj.blueprint : null;
    const savedShots = Array.isArray(savedBp?.shots) && savedBp.shots.length > 0 ? savedBp : null;
    const matchingBatch = findMatchingBatchForProject(proj, savedBp, historyBatches);
    if (savedShots) {
      setBlueprint(savedShots);
    } else if (matchingBatch && Array.isArray(matchingBatch.shots) && matchingBatch.shots.length > 0) {
      setBlueprint({
        projectTitleAr: matchingBatch.titleAr || proj.title,
        projectTitleEn: matchingBatch.titleEn || proj.title,
        directorSummaryAr: '',
        shots: matchingBatch.shots.map((s: any, i: number) => ({
          shotNumber: Number(s.shotNumber || i + 1),
          refTag: s.refTag || '@ref_1',
          cutMode: s.cutMode === 'continue_seamless' ? 'continue_seamless' : 'new_angle',
          isLipSync: Boolean(s.isLipSync),
          cameraLabelAr: s.cameraLabelAr || `مشهد #${i + 1}`,
          durationSec: Number(s.durationSec || 6),
          fluxPrompt: s.fluxPrompt || '',
          ltxPrompt: s.ltxPrompt || '',
          imageUrl: s.imageUrl || undefined,
          approved: true
        }))
      });
    } else {
      setBlueprint(null);
    }
    setBatch(matchingBatch);
    const savedPackId = savedBp?.packId || matchingBatch?.packId || null;
    setPackId(savedPackId);
    setAssets([]);
    setAudioAsset(null);
    setBrief(typeof savedBp?.brief === 'string' ? savedBp.brief : '');
    if (savedPackId) {
      hydratePackById(savedPackId);
    }
    try {
      localStorage.removeItem('domtak_cina_active_batch_id');
    } catch {}
    setMsg(null);
    setErr(null);
  };

  // Auto-attach the project's saved Final Video / batch whenever historyBatches loads after opening a project
  useEffect(() => {
    if (!activeProject || batch || historyBatches.length === 0) return;
    const savedBp = activeProject.blueprint && typeof activeProject.blueprint === 'object' ? activeProject.blueprint : blueprint;
    const matched = findMatchingBatchForProject(activeProject, savedBp, historyBatches);
    if (matched) {
      setBatch(matched);
      if (matched.status === 'running' && matched.id) {
        resumeBatchPolling(matched.id);
      }
    }
  }, [activeProject, batch, historyBatches, blueprint]);

  // Auto-persist project workspace (shots + uploaded packId/audio + brief + lastBatchId) to DB so NOTHING is ever lost!
  useEffect(() => {
    if (!activeProjectId) return;
    if (!blueprint && !packId && !brief.trim() && !batch?.id) return;
    const t = window.setTimeout(() => {
      const payload = {
        ...(blueprint || {
          projectTitleAr: activeProject?.title || '',
          projectTitleEn: activeProject?.title || '',
          directorSummaryAr: '',
          shots: []
        }),
        packId: packId || null,
        brief: brief || '',
        lastBatchId: batch?.id || (blueprint as any)?.lastBatchId || null
      };
      updateCinaProject(activeProjectId, { blueprint: payload } as any)
        .then((updated) => {
          setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        })
        .catch(() => {});
    }, 700);
    return () => window.clearTimeout(t);
  }, [activeProjectId, blueprint, packId, brief, batch?.id, batch?.masterVideoUrl]);

  const handleCreateProject = async () => {
    const clean = newProjectTitle.trim();
    if (!clean) return;
    setErr(null);
    try {
      const created = await createCinaProject({
        ownerArtistId: activeArtistId,
        projectType: activeProjectType,
        title: clean,
        seasonNum: 1,
        episodeNum: 1,
        episodeTitle: activeProjectType === 'series' ? (isAr ? 'الحلقة 1' : 'Episode 1') : '',
        characterArtistId: selectedCharacterIds.length > 0 ? selectedCharacterIds.join(',') : null
      });
      setProjects((prev) => [created, ...prev]);
      handleOpenProject(created);
      setNewProjectTitle('');
      setMsg(isAr ? `تم إنشاء المشروع «${created.title}» بنجاح.` : `Project "${created.title}" created.`);
    } catch (e: any) {
      setErr(e?.message || 'Failed to create project');
    }
  };

  const handleAddEpisode = async () => {
    if (!activeProject || activeProject.projectType !== 'series') return;
    const nextEpNum = Math.max(0, ...seriesEpisodes.map((e) => e.episodeNum)) + 1;
    setErr(null);
    try {
      const created = await createCinaProject({
        ownerArtistId: activeArtistId,
        projectType: 'series',
        title: activeProject.title,
        seasonNum: activeProject.seasonNum || 1,
        episodeNum: nextEpNum,
        episodeTitle: isAr ? `الحلقة ${nextEpNum}` : `Episode ${nextEpNum}`,
        characterArtistId: selectedCharacterIds.length > 0 ? selectedCharacterIds.join(',') : activeProject.characterArtistId || null
      });
      setProjects((prev) => [created, ...prev]);
      setActiveProjectId(created.id);
      setBlueprint(null);
      setBatch(null);
      setMsg(isAr ? `تمت إضافة الحلقة ${nextEpNum} في «${created.title}»` : `Added Episode ${nextEpNum}`);
    } catch (e: any) {
      setErr(e?.message || 'Failed to add episode');
    }
  };


  const executeDeleteProject = async (proj: CinaProject) => {
    try {
      await deleteCinaProject(proj.id);
      setProjects((prev) => prev.filter((p) => p.id !== proj.id));
      setHistoryBatches((prev) => prev.filter((b) => b.titleAr !== proj.title && b.titleEn !== proj.title));
      try {
        if (sessionStorage.getItem('domtak_cina_open_project_id') === proj.id) {
          sessionStorage.removeItem('domtak_cina_open_project_id');
        }
      } catch {}
      if (activeProjectId === proj.id) {
        setActiveProjectId('');
        setBlueprint(null);
        setBatch(null);
      }
      setMsg(isAr ? `تم حذف «${proj.title}» بنجاح.` : `Deleted "${proj.title}".`);
    } catch (e: any) {
      setErr(e?.message || 'Delete failed');
    }
  };

  const requestDeleteProject = (proj: CinaProject) => {
    setConfirmDelete({
      title: isAr ? 'تأكيد حذف المشروع' : 'Confirm Project Deletion',
      message: isAr
        ? `هل أنت متأكد أنك تريد حذف «${proj.title}»${proj.projectType === 'series' ? ` (حلقة ${proj.episodeNum})` : ''}؟ لا يمكن التراجع عن هذه الخطوة.`
        : `Are you sure you want to delete "${proj.title}"? This action cannot be undone.`,
      onConfirm: () => executeDeleteProject(proj)
    });
  };

  const handleAttachPromotedAudio = async (item: CharacterVaultItem) => {
    try {
      const resp = await fetch(item.url);
      if (!resp.ok) return;
      const blob = await resp.blob();
      const ext = item.url.endsWith('.mp3') ? 'mp3' : 'wav';
      const f = new File([blob], `${item.title.replace(/\s+/g, '_')}.${ext}`, {
        type: ext === 'mp3' ? 'audio/mpeg' : 'audio/wav'
      });
      await handleUploadFilesArray(
        [f],
        isAr ? `تم ربط المقطع «${item.title}» بالمشروع.` : `Attached "${item.title}" to this project.`
      );
    } catch {
      setErr(isAr ? 'تعذّر تحميل المقطع الصوتي.' : 'Failed to load audio.');
    }
  };

  const toggleApproveShot = (shotNumber: number) => {
    if (!blueprint) return;
    setBlueprint({
      ...blueprint,
      shots: blueprint.shots.map((s) =>
        s.shotNumber === shotNumber ? { ...s, approved: s.approved === false ? true : false } : s
      )
    });
  };

  const requestDeleteSingleShot = (shotNumber: number) => {
    setConfirmDelete({
      title: isAr ? `حذف المشهد #${shotNumber}` : `Delete Scene #${shotNumber}`,
      message: isAr
        ? `هل أنت متأكد من حذف المشهد #${shotNumber} من التايم لاين؟`
        : `Are you sure you want to delete Scene #${shotNumber}?`,
      onConfirm: () => {
        if (!blueprint) return;
        const remaining = blueprint.shots
          .filter((s) => s.shotNumber !== shotNumber)
          .map((s, i) => ({ ...s, shotNumber: i + 1 }));
        setBlueprint(remaining.length > 0 ? { ...blueprint, shots: remaining } : null);
      }
    });
  };

  const requestClearAllShots = () => {
    setConfirmDelete({
      title: isAr ? 'حذف جميع المشاهد' : 'Clear All Scenes',
      message: isAr
        ? 'هل أنت متأكد أنك تريد حذف جميع المشاهد الحالية من المشروع؟'
        : 'Are you sure you want to remove all current scenes from this project?',
      onConfirm: () => {
        setBlueprint(null);
        setBatch(null);
        setMsg(isAr ? 'تم حذف جميع المشاهد — يمكنك بناء خطة جديدة الآن.' : 'All scenes cleared.');
      }
    });
  };

  const handleAddManualShot = () => {
    const existing = blueprint?.shots || [];
    const nextNum = existing.length + 1;
    const prevEndSec = existing.reduce((acc, s) => acc + (Number(s.durationSec) || 6), 0);
    const newShot: BlueprintShot = {
      shotNumber: nextNum,
      refTag: assets[0]?.tag || '',
      cutMode: nextNum === 1 ? 'new_angle' : 'new_angle',
      isLipSync: format === 'music_video' || format === 'live_concert',
      cameraLabelAr: isAr ? `مشهد يدوي #${nextNum}` : `Manual Shot #${nextNum}`,
      audioStartSec: prevEndSec,
      durationSec: 6,
      fluxPrompt: '',
      endFluxPrompt: '',
      ltxPrompt: '',
      approved: true
    };
    setBlueprint({
      projectTitleAr: activeProject?.title || blueprint?.projectTitleAr || (isAr ? 'مشروع سينا' : 'CINA Project'),
      projectTitleEn: activeProject?.title || blueprint?.projectTitleEn || 'CINA Project',
      directorSummaryAr: blueprint?.directorSummaryAr || (isAr ? 'توزيع المشاهد بالوضع اليدوي الحر.' : 'Manual shot-by-shot timeline.'),
      continuityLedger: blueprint?.continuityLedger || '',
      shots: [...existing, newShot]
    });
  };

  const handleExtendShot = (idx: number) => {
    if (!blueprint?.shots?.[idx]) return;
    const base = blueprint.shots[idx];
    const extended: BlueprintShot = {
      shotNumber: idx + 2,
      refTag: base.refTag || '',
      cutMode: 'continue_seamless',
      isLipSync: base.isLipSync,
      cameraLabelAr: isAr ? `تمديد سلس لـ #${base.shotNumber}` : `Extend #${base.shotNumber}`,
      audioStartSec: (base.audioStartSec ?? 0) + (Number(base.durationSec) || 6),
      durationSec: base.durationSec || 6,
      fluxPrompt: base.endFluxPrompt || base.fluxPrompt || '',
      endFluxPrompt: '',
      ltxPrompt: base.ltxPrompt || base.fluxPrompt || '',
      approved: true
    };
    const next = [...blueprint.shots];
    next.splice(idx + 1, 0, extended);
    const renumbered = next.map((s, i) => ({ ...s, shotNumber: i + 1 }));
    setBlueprint({ ...blueprint, shots: renumbered });
    setMsg(isAr ? `تمت إضافة تمديد سلس (Extend) بعد المشهد #${base.shotNumber}!` : `Added seamless extend after Shot #${base.shotNumber}!`);
  };

  const handleUploadSingleShotRef = async (idx: number, file: File | null) => {
    if (!file || !blueprint?.shots?.[idx]) return;
    setUploading(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('files', file);
      const res = await fetch(`${apiBase}/ingest`, {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      const newAssets: RefAsset[] = data.assets || [];
      if (data.packId && !packId) setPackId(data.packId);
      if (newAssets.length > 0) {
        setAssets((prev) => {
          const merged = [...prev];
          for (const a of newAssets) {
            if (!merged.some((x) => x.publicUrl === a.publicUrl)) merged.push(a);
          }
          return merged;
        });
        const next = [...blueprint.shots];
        next[idx] = { ...next[idx], refTag: newAssets[0].tag };
        setBlueprint({ ...blueprint, shots: next });
        setMsg(isAr ? `تم رفع صورة المرجع وربطها مباشرة بالمشهد #${idx + 1}!` : `Uploaded and linked reference image to Shot #${idx + 1}!`);
      }
    } catch (e: any) {
      setErr(e?.message || 'Upload error');
    } finally {
      setUploading(false);
    }
  };

  const handleEnhanceShotPrompt = async (idx: number) => {
    const sh = blueprint?.shots?.[idx];
    if (!sh) return;
    const raw = (sh.fluxPrompt || sh.ltxPrompt || '').trim();
    if (!raw) {
      setErr(isAr ? 'اكتب فكرة المشهد أولاً ليحسّنها عقل سينا.' : 'Write a brief scene idea first.');
      return;
    }
    setEnhancingShotNum(sh.shotNumber);
    setErr(null);
    try {
      const res = await fetch(`${apiBase}/enhance-prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ prompt: raw })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Enhance failed');
      const next = [...blueprint!.shots];
      next[idx] = { ...sh, fluxPrompt: data.enhancedPrompt, ltxPrompt: data.enhancedPrompt };
      setBlueprint({ ...blueprint!, shots: next });
    } catch (e: any) {
      setErr(e?.message || 'Prompt enhance error');
    } finally {
      setEnhancingShotNum(null);
    }
  };

  const authHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('domtak_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const resumeBatchPolling = (batchId: string) => {
    try {
      localStorage.setItem('domtak_cina_active_batch_id', batchId);
    } catch {}
    const poll = async () => {
      try {
        const pr = await fetch(`${apiBase}/batches/${batchId}`);
        const pd = await pr.json();
        if (pr.ok && pd.batch) {
          setBatch(pd.batch);
          if (pd.batch.status === 'running') {
            window.setTimeout(poll, 4000);
          } else if (pd.batch.status === 'completed') {
            setMsg(isAr ? 'أنجز المخرج سينا الفيديو النهائي بتزامن 100% بنجاح! ' : 'CINA Final HD Video rendered & stitched with 100% sync! ');
            fetch(`${apiBase}/history`, { headers: authHeaders() })
              .then((r) => r.json())
              .then((hd) => {
                if (hd?.ok && Array.isArray(hd.batches)) setHistoryBatches(hd.batches);
              })
              .catch(() => {});
          } else if (pd.batch.status === 'failed') {
            setErr(pd.batch.error || 'Batch failed');
          }
        }
      } catch {
        window.setTimeout(poll, 5000);
      }
    };
    poll();
  };

  useEffect(() => {
    fetch(`${apiBase}/access`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok) setAccess(d);
      })
      .catch(() => {});
    fetch(`${apiBase}/history`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.batches)) {
          setHistoryBatches(d.batches);
        }
      })
      .catch(() => {});
    fetch('/api/lyria/generations', { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d?.generations) ? d.generations : [];
        setLibrarySongs(list.filter((s: any) => s.status === 'completed' && s.audioUrl));
      })
      .catch(() => {});
  }, [apiBase]);

  const handleUploadFilesArray = async (filesArr: File[], customBanner?: string) => {
    if (!filesArr.length) return;
    setUploading(true);
    setErr(null);
    setMsg(null);
    try {
      const fd = new FormData();
      filesArr.forEach((f) => fd.append('files', f));
      const res = await fetch(`${apiBase}/ingest`, {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setPackId(data.packId);
      setAssets(data.assets || []);
      setAudioAsset(data.audioAsset || null);
      if (data.promptsText) setPromptsText(data.promptsText);
      setMsg(
        customBanner ||
          (isAr
            ? `تم استيراد الحزمة بنجاح: ${data.assets?.length || 0} صور مرجعية (@ref_1..${data.assets?.length || 0})${data.audioAsset ? ' + ملف صوت' : ''}!`
            : `Pack imported: ${data.assets?.length || 0} reference images${data.audioAsset ? ' + audio' : ''}!`)
      );
    } catch (e: any) {
      setErr(e?.message || 'Upload error');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadPack = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    await handleUploadFilesArray(Array.from(fileList));
  };

  const handleUploadStem = async (kind: 'vocals' | 'instrumental', file: File | null) => {
    if (!file) return;
    setUploadingStems(true);
    setErr(null);
    setMsg(null);
    try {
      const fd = new FormData();
      if (packId) fd.append('packId', packId);
      fd.append(kind, file);
      const res = await fetch(`${apiBase}/ingest-stems`, {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Stem upload failed');
      setPackId(data.packId);
      setAudioAsset(data.audioAsset || null);
      setMsg(
        kind === 'vocals'
          ? isAr
            ? `تم رفع ملف الغناء الصافي «${file.name}» — سيُستخدم لتزامن الشفاه بدقة 100%!`
            : `Uploaded pure vocals stem "${file.name}" for ultra-accurate lip-sync!`
          : isAr
          ? `تم رفع ملف الموسيقى «${file.name}» — سيُدمج تلقائياً في الصوت النهائي للفيديو!`
          : `Uploaded instrumental stem "${file.name}" for final HD video mix!`
      );
    } catch (e: any) {
      setErr(e?.message || 'Stem upload failed');
    } finally {
      setUploadingStems(false);
    }
  };

  useEffect(() => {
    if (!preloadedAudio?.audioUrl) return;
    (async () => {
      try {
        const resp = await fetch(preloadedAudio.audioUrl);
        if (!resp.ok) return;
        const blob = await resp.blob();
        const ext = preloadedAudio.audioUrl.endsWith('.mp3') ? 'mp3' : 'wav';
        const f = new File([blob], `${preloadedAudio.title.replace(/\s+/g, '_')}.${ext}`, {
          type: ext === 'mp3' ? 'audio/mpeg' : 'audio/wav'
        });
        setFormat('music_video');
        if (!brief.trim()) {
          setBrief(
            isAr
              ? `فيديو كليب سينمائي لأغنية "${preloadedAudio.title}"`
              : `Cinematic music video for "${preloadedAudio.title}"`
          );
        }
        await handleUploadFilesArray(
          [f],
          isAr
            ? `تم تحميل أغنية "${preloadedAudio.title}" من مكتبة الفنان مباشرة في سينا دايركتور! أضف صور المراجع أو ابدأ التخطيط الآن.`
            : `Loaded "${preloadedAudio.title}" from your Artist Library straight into CINA Director!`
        );
      } finally {
        onConsumePreloadedAudio?.();
      }
    })();
  }, [preloadedAudio?.id]);

  useEffect(() => {
    if (!preloadedRefFile?.file) return;
    (async () => {
      try {
        await handleUploadFilesArray(
          [preloadedRefFile.file],
          isAr
            ? `تمت إضافة صورة المرجع «${preloadedRefFile.label || 'مرجع'}» مباشرة في حزمة سينا (@ref)!`
            : `Added reference image "${preloadedRefFile.label || 'ref'}" directly to CINA Asset Dock!`
        );
      } finally {
        onConsumePreloadedRefFile?.();
      }
    })();
  }, [preloadedRefFile?.file]);

  const toggleBriefVoiceRecording = async () => {
    if (briefRecording) {
      if (briefLiveRecRef.current) {
        briefLiveRecRef.current.stop();
        briefLiveRecRef.current = null;
      } else {
        briefRecRef.current?.stop();
      }
      setBriefRecording(false);
      if (briefTimerRef.current) {
        window.clearInterval(briefTimerRef.current);
        briefTimerRef.current = null;
      }
      return;
    }
    setErr(null);

    // 1) Primary: Instant $0.00 Live Native Speech-to-Text (0.0s latency, zero Vertex calls!)
    if (isNativeSpeechSupported()) {
      briefBaseTextRef.current = brief.trim();
      setBriefRecSec(0);
      briefTimerRef.current = window.setInterval(() => setBriefRecSec((s) => s + 1), 1000);
      const ctrl = startInstantVoiceDictation({
        lang,
        onInterim: (liveTxt) => {
          const base = briefBaseTextRef.current;
          setBrief(base ? `${base} ${liveTxt}`.trim() : liveTxt);
        },
        onEnd: () => {
          briefLiveRecRef.current = null;
          setBriefRecording(false);
          if (briefTimerRef.current) {
            window.clearInterval(briefTimerRef.current);
            briefTimerRef.current = null;
          }
        },
        onError: (eMsg) => {
          setErr(eMsg);
        }
      });
      if (ctrl) {
        briefLiveRecRef.current = ctrl;
        setBriefRecording(true);
        return;
      }
    }

    // 2) Fallback only if browser has no native SpeechRecognition
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      } catch {
        rec = new MediaRecorder(stream);
      }
      briefChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) briefChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const cleanType = (rec.mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
        const ext = cleanType.includes('mp4') ? 'm4a' : cleanType.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(briefChunksRef.current, { type: cleanType });
        if (blob.size < 400) return;
        setBriefTranscribing(true);
        try {
          const fd = new FormData();
          fd.append('audio', blob, `brief.${ext}`);
          const res = await fetch(`${apiBase}/transcribe`, {
            method: 'POST',
            headers: authHeaders(),
            body: fd
          });
          const data = await res.json().catch(() => ({}));
          const spoken = String(data?.transcript || data?.text || '').trim();
          if (res.ok && spoken) {
            setBrief((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
          } else {
            setErr(data.error || (isAr ? 'تعذّر تحويل الصوت إلى نص.' : 'Could not transcribe voice.'));
          }
        } catch (e: any) {
          setErr(e?.message || 'Transcription error');
        } finally {
          setBriefTranscribing(false);
        }
      };
      briefRecRef.current = rec;
      setBriefRecSec(0);
      briefTimerRef.current = window.setInterval(() => setBriefRecSec((s) => s + 1), 1000);
      rec.start();
      setBriefRecording(true);
    } catch {
      setErr(isAr ? 'يرجى السماح بصلاحية الميكروفون للتحدث.' : 'Please allow microphone access.');
    }
  };

  const handleBuildBlueprint = async () => {
    setPlanning(true);
    setErr(null);
    setMsg(null);
    try {
      let effectivePackId = packId;
      // Automatic Wizard Step 1: Prepare selected library song (separate Lead Vocals + Instrumental) seamlessly!
      if (selectedLibrarySongId && preparedLibrarySongId !== selectedLibrarySongId) {
        setImportingLibrarySong(true);
        setMsg(
          isAr
            ? 'الخطوة 1: جاري تجهيز الأغنية... (فصل الغناء الرئيسي عن الكورال والموسيقى وتحليل وقفات الصوت)'
            : 'Step 1: Preparing song... (separating Lead Vocals + Instrumental & analyzing vocal pauses)'
        );
        try {
          const prepRes = await fetch(`${apiBase}/ingest-song`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders() },
            body: JSON.stringify({ songId: selectedLibrarySongId, packId: effectivePackId })
          });
          const prepData = await prepRes.json().catch(() => ({}));
          if (!prepRes.ok) throw new Error(prepData?.error || 'Failed to prepare song');
          effectivePackId = prepData.packId || effectivePackId;
          setPackId(effectivePackId);
          if (prepData.audioAsset) setAudioAsset(prepData.audioAsset);
          setPreparedLibrarySongId(selectedLibrarySongId);
        } finally {
          setImportingLibrarySong(false);
        }
      }

      setMsg(
        isAr
          ? 'الخطوة 2: جاري تخطيط المشاهد وقصّها ذكياً على وقفات الغناء...'
          : 'Step 2: Planning scenes & aligning cuts to vocal pauses...'
      );
      const res = await fetch(`${apiBase}/blueprint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          packId: effectivePackId,
          brief,
          format,
          aspectRatio,
          promptsText,
          clipDurationMode,
          characterArtistId: selectedCharacterIds.length > 0 ? selectedCharacterIds.join(',') : null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Blueprint failed');
      setBlueprint(data.blueprint);
      setMsg(
        isAr
          ? `جهّز لك المخرج سينا خطة من ${data.blueprint.shots.length} مشاهد مربوطة بالمراجع — راجعها واضغط ريندر دفعة واحدة!`
          : `CINA Director blueprint ready (${data.blueprint.shots.length} reference-linked shots)!`
      );
    } catch (e: any) {
      setErr(e?.message || 'Blueprint error');
    } finally {
      setPlanning(false);
    }
  };

  const handlePreviewFrames = async () => {
    if (!blueprint?.shots?.length || approvedShots.length === 0) return;
    setGeneratingFrames(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/preview-frames`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          packId,
          shots: approvedShots,
          continuityLedger: blueprint.continuityLedger || '',
          aspectRatio,
          characterArtistId: selectedCharacterIds.length > 0 ? selectedCharacterIds.join(',') : null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate preview frames');
      const byNum = new Map<number, BlueprintShot>((data.shots || []).map((s: BlueprintShot) => [s.shotNumber, s]));
      setBlueprint({
        ...blueprint,
        shots: blueprint.shots.map((s) => (byNum.has(s.shotNumber) ? { ...s, ...byNum.get(s.shotNumber)! } : s))
      });
      setMsg(
        isAr
          ? 'تم توليد صور المشاهد المعتمدة — راجعها واضغط «اعتماد وإنتاج الفيديو النهائي».'
          : 'Approved storyboard frames generated! Review before final render.'
      );
    } catch (e: any) {
      setErr(e?.message || 'Preview frame error');
    } finally {
      setGeneratingFrames(false);
    }
  };

  const handleRegenerateSingleFrame = async (idx: number) => {
    if (!blueprint?.shots?.[idx]) return;
    const shot = blueprint.shots[idx];
    const prevModal = idx > 0 ? (blueprint.shots[idx - 1]?.modalImagePath || null) : null;
    setRerollingShotNum(shot.shotNumber);
    setErr(null);
    try {
      const res = await fetch(`${apiBase}/regenerate-frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          packId,
          shot,
          prevShotModalImagePath: prevModal,
          continuityLedger: blueprint.continuityLedger || '',
          aspectRatio,
          characterArtistId: selectedCharacterIds.length > 0 ? selectedCharacterIds.join(',') : null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Frame regeneration failed');
      const next = [...blueprint.shots];
      next[idx] = data.shot;
      setBlueprint({ ...blueprint, shots: next });
    } catch (e: any) {
      setErr(e?.message || 'Frame regeneration error');
    } finally {
      setRerollingShotNum(null);
    }
  };

  const loadAudioAssets = async (projId: string | null) => {
    try {
      const qs = projId ? `?projectId=${encodeURIComponent(projId)}` : '';
      const res = await fetch(`${apiBase}/audio-assets${qs}`, { headers: authHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.items)) {
        setAudioAssets(data.items);
        const defaultScore = data.items.find((a: StudioAudioAsset) => a.assetType === 'score' && a.scope === 'project');
        if (defaultScore && !selectedScoreId) setSelectedScoreId(defaultScore.id);
      }
    } catch {}
  };

  useEffect(() => {
    loadAudioAssets(activeProjectId || null);
  }, [activeProjectId, apiBase]);

  const handleGenerateScore = async (override?: { prompt?: string; mood?: string; bpm?: number; title?: string; scope?: 'project' | 'scene'; shotNumber?: number | null }) => {
    const p = String(override?.prompt ?? scorePrompt).trim();
    if (!p) {
      setErr(isAr ? 'اكتب وصف الموسيقى التصويرية المطلوبة أولاً.' : 'Describe the soundtrack you want first.');
      return;
    }
    setGeneratingScore(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/generate-score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          projectId: activeProjectId || null,
          scope: override?.scope || scoreScope,
          shotNumber: override?.shotNumber ?? null,
          title: override?.title || '',
          prompt: p,
          mood: override?.mood || scoreMood,
          bpm: override?.bpm || scoreBpm,
          durationSec: (override?.scope || scoreScope) === 'scene' ? 25 : 60
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Score generation failed');
      if (data.asset) {
        setAudioAssets((prev) => [data.asset, ...prev]);
        if (data.asset.scope === 'project') setSelectedScoreId(data.asset.id);
        setScorePrompt('');
        setMsg(isAr ? `تم توليد الموسيقى التصويرية وحفظها للمشروع: «${data.asset.title}»` : `Soundtrack generated & saved: "${data.asset.title}"`);
      }
    } catch (e: any) {
      setErr(e?.message || 'Score generation error');
    } finally {
      setGeneratingScore(false);
    }
  };

  const handleGenerateShotSfx = async ({
    shotNumber,
    prompt,
    title = '',
    startOffsetSec = 0,
    durationSec = 4,
    volume = 0.85,
    keyTag
  }: {
    shotNumber: number;
    prompt: string;
    title?: string;
    startOffsetSec?: number;
    durationSec?: number;
    volume?: number;
    keyTag: string;
  }) => {
    const clean = String(prompt || '').trim();
    if (!clean) {
      setErr(isAr ? 'اكتب وصف المؤثر الصوتي (مثلاً: صوت مطر ورعد، صرير باب، خطوات...)' : 'Describe the sound effect first.');
      return;
    }
    setGeneratingSfxKey(keyTag);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/generate-sfx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          projectId: activeProjectId || null,
          shotNumber,
          title,
          prompt: clean,
          startOffsetSec,
          durationSec,
          volume
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'SFX generation failed');
      if (data.asset) {
        setAudioAssets((prev) => [data.asset, ...prev]);
        setSfxPromptInput('');
        setSfxDrawerShotNum(null);
        setMsg(isAr ? `تم توليد المؤثر الصوتي وربطه بالمشهد #${shotNumber} عند الثانية ${startOffsetSec}s` : `SFX generated & attached to Shot #${shotNumber} at ${startOffsetSec}s`);
      }
    } catch (e: any) {
      setErr(e?.message || 'SFX generation error');
    } finally {
      setGeneratingSfxKey(null);
    }
  };

  const handleUploadAudioAsset = async (assetType: 'score' | 'sfx', file: File | null, shotNumber: number | null = null) => {
    if (!file) return;
    setErr(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('audio', file);
      fd.append('assetType', assetType);
      fd.append('scope', assetType === 'score' && shotNumber === null ? 'project' : 'scene');
      if (activeProjectId) fd.append('projectId', activeProjectId);
      if (shotNumber !== null) fd.append('shotNumber', String(shotNumber));
      const res = await fetch(`${apiBase}/audio-assets/upload`, {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Audio upload failed');
      if (data.asset) {
        setAudioAssets((prev) => [data.asset, ...prev]);
        if (assetType === 'score' && shotNumber === null) setSelectedScoreId(data.asset.id);
        setMsg(isAr ? `تم رفع الملف الصوتي وحفظه: «${data.asset.title}»` : `Audio uploaded: "${data.asset.title}"`);
      }
    } catch (e: any) {
      setErr(e?.message || 'Audio upload error');
    }
  };

  const requestDeleteAudioAsset = (asset: StudioAudioAsset) => {
    setConfirmDelete({
      title: isAr ? 'حذف الملف الصوتي؟' : 'Delete Audio Asset?',
      message: isAr ? `هل أنت متأكد من حذف «${asset.title}» نهائياً؟` : `Permanently delete "${asset.title}"?`,
      onConfirm: async () => {
        setConfirmDelete(null);
        try {
          const res = await fetch(`${apiBase}/audio-assets/${encodeURIComponent(asset.id)}`, {
            method: 'DELETE',
            headers: authHeaders()
          });
          if (res.ok) {
            setAudioAssets((prev) => prev.filter((a) => a.id !== asset.id));
            if (selectedScoreId === asset.id) setSelectedScoreId(null);
          }
        } catch {}
      }
    });
  };

  const handleRenderBatch = async () => {
    if (!blueprint?.shots?.length || approvedShots.length === 0) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/render-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          packId,
          projectId: activeProjectId || null,
          scoreAudioId: selectedScoreId || null,
          titleAr: activeProject ? activeProject.title : blueprint.projectTitleAr,
          titleEn: activeProject ? activeProject.title : blueprint.projectTitleEn,
          format,
          shots: approvedShots,
          aspectRatio,
          characterArtistId: selectedCharacterIds.length > 0 ? selectedCharacterIds.join(',') : null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Batch render failed to start');
      setBatch(data.batch);
      resumeBatchPolling(data.batch.id);
    } catch (e: any) {
      setErr(e?.message || 'Batch error');
    }
  };

  const handleSendCinaChat = async (overrideText?: string) => {
    const text = String(overrideText ?? chatInput).trim();
    if (!text || chatSending) return;
    setChatInput('');
    setErr(null);
    const nextHistory = [...chatMessages, { role: 'user' as const, text }];
    setChatMessages(nextHistory);
    setChatSending(true);
    try {
      const res = await fetch(`${apiBase}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          packId,
          message: text,
          history: nextHistory.slice(-10),
          currentBlueprint: blueprint,
          format,
          aspectRatio
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'CINA chat failed');
      if (data.updatedBlueprint?.shots?.length) {
        setBlueprint(data.updatedBlueprint);
      }
      setChatMessages((prev) => [
        ...prev,
        {
          role: 'cina',
          text: data.reply || (isAr ? 'تم التحديث!' : 'Updated!'),
          action: data.suggestedAction,
          targetShot: data.targetShotNumber
        }
      ]);
    } catch (e: any) {
      setErr(e?.message || 'Chat error');
    } finally {
      setChatSending(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append('audio', blob, 'voice-note.webm');
          const res = await fetch(`${apiBase}/transcribe`, {
            method: 'POST',
            headers: authHeaders(),
            body: fd
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Transcription failed');
          if (data.transcript) {
            await handleSendCinaChat(data.transcript);
          }
        } catch (e: any) {
          setErr(e?.message || 'Voice transcription error');
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setIsRecording(true);
    } catch {
      setErr(isAr ? 'يرجى السماح بالوصول إلى الميكروفون للتحدث مع المخرج سينا.' : 'Please allow microphone access to speak with CINA.');
    }
  };

  const refOptions = [
    { value: '', label: isAr ? 'بدون صورة مرجعية (Text-to-Image)' : 'No Reference (Text-to-Image)' },
    ...assets.map((a) => ({ value: a.tag, label: `${a.tag} — ${a.filename}` }))
  ];

  const projectTypeLabel = (pt: CinaProjectType) => {
    const map: Record<CinaProjectType, { ar: string; en: string }> = {
      series: { ar: 'مسلسل', en: 'Series' },
      music_video: { ar: 'فيديو كليب', en: 'Music Video' },
      short_film: { ar: 'فيلم قصير', en: 'Short Film' },
      commercial: { ar: 'إعلان', en: 'Commercial' },
      taks_9_16: { ar: 'تاك 9:16', en: 'Taks 9:16' }
    };
    return isAr ? map[pt]?.ar || pt : map[pt]?.en || pt;
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-5">
      {msg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {err}
        </div>
      )}

      {/* =====================================================================
          VIEW 1: PROJECTS HUB (CLEAN ENTRY — NO STUDIO CLUTTER BEFORE PROJECT)
         ===================================================================== */}
      {!activeProject ? (
        <div className="space-y-5">
          {/* Create New Project Card */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center">
                <Clapperboard className="w-5 h-5 text-violet-300" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">
                  {isAr ? 'إنشاء مشروع جديد في سينا' : 'Create a New CINA Project'}
                </h2>
                <p className="text-xs text-zinc-400">
                  {isAr
                    ? 'اختر نوع المشروع واسمه والشخصية المثبّتة — وبعدها يفتح لك الاستوديو والحلقات مباشرة.'
                    : 'Choose project type, title, and locked character — then enter the studio immediately.'}
                </p>
              </div>
            </div>

            {/* Project Type Selector */}
            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { id: 'series', ar: 'مسلسل', en: 'Series' },
                  { id: 'music_video', ar: 'فيديو كليب', en: 'Music Video' },
                  { id: 'short_film', ar: 'فيلم قصير', en: 'Short Film' },
                  { id: 'commercial', ar: 'إعلان', en: 'Commercial' },
                  { id: 'taks_9_16', ar: 'تاك 9:16', en: 'Taks 9:16' }
                ] as Array<{ id: CinaProjectType; ar: string; en: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectProjectType(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeProjectType === tab.id
                      ? 'bg-violet-600 text-white'
                      : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
                  }`}
                >
                  {isAr ? tab.ar : tab.en}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="md:col-span-2 space-y-1.5">
                <label className="text-[11px] font-bold text-zinc-400">
                  {activeProjectType === 'series'
                    ? isAr ? 'اسم المسلسل' : 'Series Name'
                    : isAr ? 'اسم المشروع' : 'Project Name'}
                </label>
                <input
                  type="text"
                  value={newProjectTitle}
                  onChange={(e) => setNewProjectTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateProject();
                  }}
                  placeholder={
                    activeProjectType === 'series'
                      ? isAr ? 'مثال: ليالي عمّان' : 'e.g. Amman Nights'
                      : isAr ? 'اكتب اسم المشروع هنا...' : 'Enter project title...'
                  }
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-zinc-400">
                  {isAr ? `الشخصيات المثبّتة في المشروع (${selectedCharacterIds.length} محدد)` : `Cast Characters (${selectedCharacterIds.length} selected)`}
                </label>
                {lockedCharacters.length === 0 ? (
                  <div className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-[11px] text-zinc-500">
                    {isAr ? 'لا توجد شخصيات مثبّتة بعد' : 'No locked characters yet'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 rounded-xl bg-zinc-950 border border-zinc-800 p-2 min-h-[40px]">
                    {lockedCharacters.map((c) => {
                      const checked = selectedCharacterIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleCastMember(c.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border cursor-pointer transition ${
                            checked
                              ? 'bg-violet-600/25 border-violet-500 text-white'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3 text-violet-300" />}
                          <span>{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={handleCreateProject}
                disabled={!newProjectTitle.trim()}
                className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {isAr ? 'إنشاء المشروع والدخول' : 'Create & Open Project'}
              </button>
            </div>
          </div>

          {/* Saved Projects List */}
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-zinc-400" />
                {isAr ? `مشاريعك المحفوظة (${groupedHubProjects.length})` : `Your Projects (${groupedHubProjects.length})`}
              </h3>
            </div>

            {groupedHubProjects.length === 0 ? (
              <p className="text-xs text-zinc-500 py-4 text-center">
                {isAr
                  ? 'لا توجد مشاريع بعد — أنشئ مشروعك الأول من الأعلى لتبدأ.'
                  : 'No projects yet — create your first project above to begin.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {groupedHubProjects.map(({ project: p, episodeCount }) => {
                  const charObj = lockedCharacters.find((c) => c.id === p.characterArtistId);
                  return (
                    <div
                      key={p.id}
                      onClick={() => handleOpenProject(p)}
                      className="rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 p-4 flex flex-col justify-between gap-3 cursor-pointer transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-black text-white truncate">{p.title}</div>
                          <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px] text-zinc-400">
                            <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800">
                              {projectTypeLabel(p.projectType)}
                            </span>
                            {p.projectType === 'series' && (
                              <span>{isAr ? `${episodeCount} حلقات` : `${episodeCount} eps`}</span>
                            )}
                            {charObj && (
                              <span className="text-violet-300 font-semibold">{charObj.name}</span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestDeleteProject(p);
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                          title={isAr ? 'حذف المشروع' : 'Delete Project'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-[11px] font-bold text-violet-300">
                        {isAr ? 'فتح المشروع ←' : 'Open Project →'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* =====================================================================
           VIEW 2: INSIDE AN OPEN PROJECT (EPISODES, CAST, DIRECTOR, TIMELINE)
           ===================================================================== */
        <div className="space-y-5">
          {/* Open Project Header & Episode/Cast Bar */}
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      sessionStorage.removeItem('domtak_cina_open_project_id');
                    } catch {}
                    setActiveProjectId('');
                    setBlueprint(null);
                    setBatch(null);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowRight className={`w-3.5 h-3.5 ${isAr ? '' : 'rotate-180'}`} />
                  {isAr ? 'كل المشاريع' : 'All Projects'}
                </button>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black text-white">{activeProject.title}</h2>
                  <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-300 text-[11px] font-bold">
                    {projectTypeLabel(activeProject.projectType)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-2">
                  <span>{isAr ? 'التكلفة:' : 'Cost:'}</span>
                  <DomTakPricePill
                    credits={activeBatchCost}
                    lang={lang}
                    suffixAr={format === 'ai_series' ? '/ دقيقة' : undefined}
                    suffixEn={format === 'ai_series' ? '/ min' : undefined}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => requestDeleteProject(activeProject)}
                  className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-rose-400 hover:border-rose-500/30 cursor-pointer"
                  title={isAr ? 'حذف المشروع' : 'Delete Project'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Series Episodes Strip */}
            {activeProject.projectType === 'series' && (
              <div className="pt-2.5 border-t border-zinc-800 flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-zinc-400">
                  {isAr ? `الموسم ${activeProject.seasonNum}:` : `Season ${activeProject.seasonNum}:`}
                </span>
                {seriesEpisodes.map((ep) => (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => {
                      setActiveProjectId(ep.id);
                      setBlueprint(null);
                      setBatch(null);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                      ep.id === activeProject.id
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {isAr ? `حلقة ${ep.episodeNum}` : `Ep ${ep.episodeNum}`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleAddEpisode}
                  className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isAr ? 'حلقة جديدة' : 'New Episode'}
                </button>
              </div>
            )}

            {/* Multi-Character Cast Selection & Promoted Clips Row */}
            <div className="pt-2.5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <UserCheck className="w-4 h-4 text-zinc-400 shrink-0" />
                <span className="text-[11px] font-bold text-zinc-400 shrink-0">
                  {isAr ? `طاقم الشخصيات (${selectedCharacterIds.length}):` : `Cast (${selectedCharacterIds.length}):`}
                </span>
                {lockedCharacters.map((c) => {
                  const checked = selectedCharacterIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCastMember(c.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border cursor-pointer transition ${
                        checked
                          ? 'bg-violet-600/25 border-violet-500 text-white'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 text-violet-300" />}
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>

              {selectedCharacterId && (
                <div className="flex items-center gap-2 flex-wrap">
                  {promotedCharItems.length > 0 ? (
                    <>
                      <span className="text-[11px] text-zinc-400">
                        {isAr ? 'مقاطع مُرحّلة:' : 'Promoted clips:'}
                      </span>
                      {promotedCharItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => item.kind === 'audio' && handleAttachPromotedAudio(item)}
                          className="px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {item.kind === 'audio' ? <Music className="w-3 h-3 text-violet-400" /> : <Film className="w-3 h-3 text-violet-400" />}
                          <span>{item.title}</span>
                        </button>
                      ))}
                    </>
                  ) : (
                    <span className="text-[11px] text-zinc-500">
                      {isAr
                        ? 'تجارب الشخصية معزولة — لن تظهر هنا إلا المقاطع المُرحّلة لسينا.'
                        : 'Character tests stay isolated unless promoted to CINA.'}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {access && !access.allowed && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-center gap-3 text-xs text-amber-200 font-bold">
              <Lock className="w-5 h-5 text-amber-400 shrink-0" />
              {isAr
                ? 'خدمة «سينا دايركتور» حصرية لباقات Creator Pro و Studio Label.'
                : 'CINA Director is exclusive to Creator Pro & Studio Label packs.'}
            </div>
          )}

          {/* Clean Mode Switch: Auto Director (CINA) vs Manual Shot Builder (Runway/Kling style) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-900 border border-zinc-800 p-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDirectorMode('auto')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  directorMode === 'auto'
                    ? 'bg-violet-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {isAr ? 'المخرج الذكي (سينا)' : 'Auto Director (CINA)'}
              </button>
              <button
                type="button"
                onClick={() => setDirectorMode('manual')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  directorMode === 'manual'
                    ? 'bg-violet-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {isAr ? 'الوضع اليدوي الحر (مشهد بمشهد)' : 'Manual Shot Builder'}
              </button>
              <button
                type="button"
                onClick={() => setDirectorMode('chat')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                  directorMode === 'chat'
                    ? 'bg-violet-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{isAr ? 'تشات سينا (صوت ونص)' : 'CINA Chat (Voice & Text)'}</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              {directorMode === 'manual' && (
                <button
                  type="button"
                  onClick={handleAddManualShot}
                  className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-violet-400" />
                  {isAr ? 'إضافة مشهد جديد للتايم لاين' : 'Add New Scene'}
                </button>
              )}
              <span className="text-[11px] text-zinc-500 px-1 hidden sm:inline">
                {directorMode === 'chat'
                  ? isAr ? 'احكي مع سينا بالصوت أو النص داخل هذا المشروع — كل شيء ينحفظ مباشرة.' : 'Talk to CINA inside this project — everything syncs live.'
                  : directorMode === 'manual'
                    ? isAr ? 'ابنِ كل مشهد بنفسك (بداية + نهاية + مرجع) مع مساعدة عقل سينا بالبرومبت.' : 'Build each scene manually with Start/End frames & optional CINA prompt polish.'
                    : isAr ? 'سينا يخطط كل المشاهد والزوايا تلقائياً من فكرتك.' : 'CINA plans all shots automatically from your brief.'}
              </span>
            </div>
          </div>

          {directorMode === 'chat' ? (
            <CinaChatWorkspace
              lang={lang}
              apiBase={apiBase}
              projectId={activeProject.id}
              projectTitle={activeProject.title}
              onBlueprintUpdated={(bp) => setBlueprint(bp)}
              onOpenDirectorGrid={() => setDirectorMode('manual')}
            />
          ) : (
            <>
      {/* CINA CONVERSATIONAL VOICE-FIRST DIRECTOR CHAT */}
      <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-violet-300" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                {isAr ? 'تحدث مع المخرج سينا (صوت أو نص)' : 'Talk to CINA Director (Voice & Text)'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {isAr
                  ? 'سجّل ملاحظتك الصوتية أو اكتبها — سينا يكتب السكريبت ويعدّل أي مشهد مباشرة.'
                  : 'Speak or type naturally — CINA writes scripts and refines any shot live.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
          >
            {chatOpen ? (isAr ? 'إخفاء الشات' : 'Hide Chat') : (isAr ? 'فتح شات سينا' : 'Open CINA Chat')}
          </button>
        </div>

        {chatOpen && (
          <>
            {access && access.voiceChatAllowed === false ? (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-center gap-3 text-xs text-amber-200 font-bold">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                {isAr
                  ? 'شات المخرج سينا الصوتي (VIP Voice Studio) متاح لمشتركي باقات Creator Pro و Studio Label.'
                  : 'CINA Voice Director Chat requires an active Creator Pro or Studio Label subscription.'}
              </div>
            ) : (
              <>
                <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
                  {chatMessages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          m.role === 'user'
                            ? 'bg-violet-600/30 border border-violet-500/40 text-white'
                            : 'bg-zinc-950/90 border border-zinc-800 text-zinc-200'
                        }`}
                      >
                        <div className="text-[10px] font-black mb-1 text-zinc-400">
                          {m.role === 'user' ? (isAr ? 'أنت' : 'You') : (isAr ? ' المخرج سينا' : ' CINA Director')}
                        </div>
                        {m.text}
                        {m.role === 'cina' && m.action === 'preview_frames' && blueprint && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingAction({
                                title: isAr
                                  ? `توليد صور المعاينة (${blueprint.shots.length} مشاهد)`
                                  : `Generate Storyboard Frames (${blueprint.shots.length} shots)`,
                                cost: previewFramesTotalCost,
                                run: () => {
                                  handlePreviewFrames().then(() => refreshPricing());
                                }
                              })
                            }
                            disabled={generatingFrames}
                            className="mt-2.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>{isAr ? 'توليد صور المشاهد للمعاينة الآن' : 'Generate Storyboard Keyframes Now'}</span>
                            <DomTakPricePill credits={previewFramesTotalCost} lang={lang} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {(chatSending || transcribing) && (
                    <div className="flex items-center gap-2 text-xs text-fuchsia-300 font-bold px-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {transcribing
                        ? (isAr ? 'جاري تحويل صوتك لنص بدقة عبر كل اللهجات...' : 'Transcribing your voice note...')
                        : (isAr ? 'المخرج سينا يفكّر ويحدّث الخطة...' : 'CINA Director is thinking...')}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleVoiceRecording}
                    disabled={transcribing || chatSending}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition ${
                      isRecording
                        ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                        : 'bg-gradient-to-r from-fuchsia-600 to-violet-600 hover:opacity-95 text-white'
                    }`}
                  >
                    {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    {isRecording ? (isAr ? 'إيقاف وإرسال' : 'Stop & Send') : (isAr ? 'احكي بالصوت' : 'Voice')}
                  </button>
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendCinaChat();
                      }
                    }}
                    placeholder={
                      isAr
                        ? 'اكتب أو احكي بالصوت لسينا... مثلاً: بدي سكريبت فضائي بـ 3 أزياء مختلفة مع لامبورغيني'
                        : 'Type or speak to CINA... e.g., Direct a 3-act sci-fi music video with a Lamborghini'
                    }
                    className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-fuchsia-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleSendCinaChat()}
                    disabled={chatSending || !chatInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isAr ? 'إرسال' : 'Send'}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* STEP 1: ZIP / MULTI-FILE ASSET DOCK */}
      <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs flex items-center justify-center">1</span>
            {isAr ? 'ارفع ملف .ZIP أو صور المراجع والصوت (CINA Asset Dock)' : 'Upload .ZIP Pack or Reference Images & Audio'}
          </h3>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              {uploadingStems ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5 text-violet-400" />}
              {isAr ? 'رفع الغناء الصافي (Vocals)' : 'Upload Vocals'}
              <input
                type="file"
                accept="audio/*,.wav,.mp3,.m4a"
                className="hidden"
                onChange={(e) => handleUploadStem('vocals', e.target.files?.[0] || null)}
              />
            </label>
            <label className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              {uploadingStems ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Music className="w-3.5 h-3.5 text-violet-400" />}
              {isAr ? 'رفع الموسيقى (Instrumental)' : 'Upload Instrumental'}
              <input
                type="file"
                accept="audio/*,.wav,.mp3,.m4a"
                className="hidden"
                onChange={(e) => handleUploadStem('instrumental', e.target.files?.[0] || null)}
              />
            </label>
            <label className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {isAr ? 'رفع .ZIP أو صور مراجع' : 'Upload .ZIP or Refs'}
              <input
                type="file"
                multiple
                accept=".zip,image/*,audio/*,.txt,.md,.csv,.json"
                className="hidden"
                onChange={(e) => handleUploadPack(e.target.files)}
              />
            </label>
          </div>
        </div>

        {/* Option B: Pick Audio Song directly from Artist's Song Library + Pre-Listen Player + Clip Scope (CINA auto-prepares inside wizard!) */}
        {librarySongs.length > 0 && (() => {
          const charIds = new Set([selectedCharacterId, ...selectedCharacterIds, activeArtistId].filter(Boolean));
          const artistSongs = librarySongs.filter((s) => charIds.has(s.artistId));
          const displaySongs = artistSongs.length > 0 ? artistSongs : librarySongs;
          const chosenSong = displaySongs.find((s) => s.id === selectedLibrarySongId) || null;
          return (
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-200 shrink-0">
                  <Music className="w-4 h-4 text-violet-400" />
                  <span>
                    {isAr
                      ? 'أو اختر أغنية من مكتبة الفنان (استمع لها وسينا يجهّزها تلقائياً):'
                      : 'Or pick a song from Artist Library (preview — CINA auto-prepares it):'}
                  </span>
                </div>
                <div className="flex-1 min-w-[200px]">
                  <DomTakSelect
                    value={selectedLibrarySongId}
                    onChange={(val) => {
                      setSelectedLibrarySongId(val);
                      if (val !== preparedLibrarySongId) setPreparedLibrarySongId('');
                    }}
                    placeholder={isAr ? 'اختر أغنية من المكتبة للاستماع...' : 'Choose an audio song to preview...'}
                    options={displaySongs.map((s) => ({
                      value: s.id,
                      label: `${s.title}${s.artistName ? ` — ${s.artistName}` : ''}`
                    }))}
                  />
                </div>
                {format === 'music_video' && (
                  <div className="flex items-center gap-1 rounded-xl bg-zinc-900 border border-zinc-800 p-1 shrink-0">
                    {(
                      [
                        { id: '30s', ar: '30 ثانية', en: '30s Teaser' },
                        { id: '60s', ar: '60 ثانية', en: '60s Cut' },
                        { id: 'full', ar: 'كامل الأغنية', en: 'Full Song' }
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setClipDurationMode(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                          clipDurationMode === opt.id
                            ? 'bg-violet-600 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {isAr ? opt.ar : opt.en}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {chosenSong?.audioUrl && (
                <div className="pt-1.5 border-t border-zinc-800/80 space-y-1.5">
                  <DomTakAudioPlayer key={chosenSong.id} src={chosenSong.audioUrl} compact />
                  <div className="text-[11px] text-zinc-400 flex items-center justify-between gap-2">
                    <span>
                      {preparedLibrarySongId === chosenSong.id
                        ? isAr
                          ? '✓ تم تجهيز الأغنية وفصل الغناء والموسيقى بنجاح.'
                          : '✓ Song prepared (Lead Vocals & Instrumental separated).'
                        : isAr
                          ? 'سيقوم سينا تلقائياً بتجهيز الأغنية وفصل الغناء والقص على وقفات الصوت عند تخطيط المشاهد.'
                          : 'CINA will automatically prepare the song & cut scenes on vocal pauses when planning.'}
                    </span>
                    {importingLibrarySong && <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400 shrink-0" />}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {assets.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {assets.map((a) => (
              <div key={a.tag} className="rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950">
                <img src={a.publicUrl} alt={a.filename} className="w-full h-24 object-cover" />
                <div className="px-2 py-1 text-[10px] flex items-center justify-between gap-1">
                  <span className="font-mono font-black text-fuchsia-300">{a.tag}</span>
                  <span className="truncate text-zinc-400">{a.filename}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {audioAsset && (
          <div className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-zinc-200 font-bold flex items-center gap-2">
                <Music className="w-4 h-4 text-violet-400" /> {audioAsset.filename}
              </span>
              <div className="w-full sm:max-w-xs">
                <DomTakAudioPlayer src={audioAsset.publicUrl} compact />
              </div>
            </div>
            {(audioAsset.vocalsFilename || audioAsset.instrumentalFilename) && (
              <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-zinc-800/80 text-[11px] text-zinc-400">
                {audioAsset.vocalsFilename && (
                  <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-emerald-300 font-semibold">
                    ✓ {isAr ? 'غناء صافي (Lip-Sync):' : 'Vocals:'} {audioAsset.vocalsFilename}
                  </span>
                )}
                {audioAsset.instrumentalFilename && (
                  <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-violet-300 font-semibold">
                    ✓ {isAr ? 'موسيقى (Master Mix):' : 'Instrumental:'} {audioAsset.instrumentalFilename}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {directorMode === 'auto' && (
        <>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="md:col-span-2">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-zinc-400">
                {isAr ? 'فكرة العمل أو تعليماتك للمخرج سينا (عربي أو إنجليزي)' : 'Production Brief for CINA Director'}
              </label>
              <button
                type="button"
                disabled={briefTranscribing}
                onClick={toggleBriefVoiceRecording}
                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border transition cursor-pointer disabled:opacity-40 ${
                  briefRecording
                    ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                    : 'bg-zinc-950 hover:bg-violet-600/20 border-zinc-700 text-violet-300'
                }`}
                title={briefRecording ? (isAr ? 'إيقاف التسجيل' : 'Stop recording') : (isAr ? 'سجّل فكرة العمل بالصوت' : 'Dictate brief by voice')}
              >
                {briefTranscribing ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : briefRecording ? (
                  <>
                    <Square className="w-2.5 h-2.5" />
                    <span className="font-mono">0:{String(briefRecSec).padStart(2, '0')}</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3 h-3" />
                    <span>{isAr ? 'احكي الفكرة بالصوت' : 'Voice Brief'}</span>
                  </>
                )}
              </button>
            </div>
            <input
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder={
                briefRecording
                  ? isAr ? 'جاري تسجيل فكرتك... اضغط إيقاف عند الانتهاء' : 'Recording your idea... tap stop when done'
                  : briefTranscribing
                    ? isAr ? 'جاري تحويل صوتك لنص...' : 'Transcribing voice...'
                    : isAr ? 'مثال: فيديو كليب سينمائي يجمع @ref_1 على المسرح مع @ref_2...' : 'e.g. Cinematic music video combining @ref_1 and @ref_2...'
              }
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3.5 py-2.5 text-white"
            />
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">{isAr ? 'نوع الإنتاج' : 'Format'}</label>
            <DomTakSelect
              dir={isAr ? 'rtl' : 'ltr'}
              value={format}
              onChange={setFormat}
              options={[
                { value: 'music_video', label: isAr ? 'فيديو كليب' : 'Music Video' },
                { value: 'live_concert', label: isAr ? 'حفلة لايف' : 'Live Concert' },
                { value: 'ai_series', label: isAr ? 'حلقة مسلسل AI' : 'AI Series Episode' },
                { value: 'short_film', label: isAr ? 'فيلم قصير' : 'Short Film' },
                { value: 'taks_9_16', label: isAr ? 'تَكّات 9:16' : 'Taks 9:16' }
              ]}
            />
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">{isAr ? 'الأبعاد' : 'Aspect Ratio'}</label>
            <DomTakSelect
              dir={isAr ? 'rtl' : 'ltr'}
              value={aspectRatio}
              onChange={setAspectRatio}
              options={[
                { value: '16:9', label: '16:9 Cinema HD' },
                { value: '9:16', label: '9:16 Vertical (Taks)' }
              ]}
            />
          </div>
        </div>

        {lockedCharacters.length > 0 && selectedCharacterIds.length === 0 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap text-xs text-amber-200">
            <span>
              {isAr
                ? 'تنبيه: لم تختر شخصية مثبّتة لهذا المشروع بعد — اختر الشخصية لتثبيت وجهها في كل المشاهد.'
                : 'Reminder: No locked character selected yet — select one to lock face consistency across all shots.'}
            </span>
            <button
              type="button"
              onClick={() => toggleCastMember(lockedCharacters[0].id)}
              className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-bold text-[11px] cursor-pointer"
            >
              {isAr ? `تفعيل ${lockedCharacters[0].name}` : `Enable ${lockedCharacters[0].name}`}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() =>
            setPendingAction({
              title: isAr ? 'بناء خطة المشاهد مع المخرج سينا' : 'Generate CINA Director Blueprint',
              cost: blueprintCost,
              run: () => {
                handleBuildBlueprint().then(() => refreshPricing());
              }
            })
          }
          disabled={planning}
          className="px-5 py-3 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {planning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{isAr ? 'بناء خطة المشاهد مع المخرج سينا' : 'Generate CINA Director Blueprint'}</span>
          <DomTakPricePill credits={blueprintCost} lang={lang} />
        </button>
        </>
        )}
      </div>

      {/* STEP 2: VISUAL SHOT BLUEPRINT GRID */}
      {blueprint && (
        <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-white">
                {isAr ? blueprint.projectTitleAr : blueprint.projectTitleEn}
              </h3>
              {blueprint.directorSummaryAr && <p className="text-xs text-zinc-400 mt-0.5">{blueprint.directorSummaryAr}</p>}
              {blueprint.continuityLedger && (
                <p className="text-[11px] text-emerald-300/90 mt-1 font-semibold">
                   {isAr ? 'دفتر الاستمرارية (Rule #18):' : 'Continuity Ledger:'} {blueprint.continuityLedger}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={requestClearAllShots}
                disabled={generatingFrames || batch?.status === 'running'}
                className="px-3.5 py-2.5 rounded-xl bg-zinc-950 hover:bg-rose-500/10 border border-zinc-800 hover:border-rose-500/30 text-zinc-300 hover:text-rose-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'حذف كل المشاهد' : 'Clear All Scenes'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingAction({
                    title: isAr
                      ? `توليد صور المعاينة (${approvedShots.length} مشاهد معتمدة)`
                      : `Generate Storyboard Frames (${approvedShots.length} approved shots)`,
                    cost: previewFramesTotalCost,
                    run: () => {
                      handlePreviewFrames().then(() => refreshPricing());
                    }
                  })
                }
                disabled={generatingFrames || batch?.status === 'running' || approvedShots.length === 0}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {generatingFrames ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4 text-violet-400" />}
                <span>
                  {isAr
                    ? `معاينة الصور (${approvedShots.length})`
                    : `Preview Frames (${approvedShots.length})`}
                </span>
                <DomTakPricePill credits={previewFramesTotalCost} lang={lang} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingAction({
                    title: isAr
                      ? `اعتماد وإنتاج الفيديو النهائي (${approvedShots.length} مشاهد)`
                      : `Approve & Produce Final Video (${approvedShots.length} shots)`,
                    cost: activeBatchCost,
                    run: () => {
                      handleRenderBatch().then(() => refreshPricing());
                    }
                  })
                }
                disabled={batch?.status === 'running' || generatingFrames || approvedShots.length === 0 || (access !== null && !access.allowed)}
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {batch?.status === 'running' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
                <span>
                  {isAr
                    ? `إنتاج ${approvedShots.length} مشاهد + الفيديو النهائي`
                    : `Produce ${approvedShots.length} Shots + Final Video`}
                </span>
                <DomTakPricePill credits={activeBatchCost} lang={lang} />
              </button>
            </div>
          </div>

          {/* CINEMA SOUNDTRACK & SFX STUDIO BAR (WORKS IN BOTH MANUAL & AUTO CINA MODE) */}
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setScorePanelOpen((v) => !v)}
                className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer"
              >
                <AudioLines className="w-4 h-4 text-violet-400" />
                <span>
                  {isAr
                    ? 'الموسيقى التصويرية والمؤثرات الصوتية (للمشروع أو المشاهد)'
                    : 'Cinema Soundtrack & Sound Effects (Project / Scene)'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-400">
                  {audioAssets.filter((a) => a.assetType === 'score').length} {isAr ? 'موسيقى' : 'Score'} · {audioAssets.filter((a) => a.assetType === 'sfx').length} {isAr ? 'مؤثرات' : 'SFX'}
                </span>
              </button>
              <div className="flex items-center gap-1.5">
                {blueprint.soundtrack?.prompt && (
                  <button
                    type="button"
                    disabled={generatingScore}
                    onClick={() =>
                      handleGenerateScore({
                        prompt: blueprint.soundtrack?.prompt || '',
                        mood: blueprint.soundtrack?.mood || 'دراما سينمائية',
                        bpm: blueprint.soundtrack?.bpm || 86,
                        title: blueprint.soundtrack?.titleAr || '',
                        scope: 'project'
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {generatingScore ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                    {isAr ? 'ولّد الموسيقى المقترحة من سينا' : 'Generate CINA Suggested Score'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScorePanelOpen((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-bold text-zinc-300 cursor-pointer"
                >
                  {scorePanelOpen ? (isAr ? 'إغلاق' : 'Hide') : (isAr ? '+ موسيقى تصويرية' : '+ Soundtrack')}
                </button>
              </div>
            </div>

            {scorePanelOpen && (
              <div className="pt-2 border-t border-zinc-900 space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <div className="md:col-span-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={scorePrompt}
                      onChange={(e) => setScorePrompt(e.target.value)}
                      placeholder={
                        isAr
                          ? 'وصف الموسيقى التصويرية (مثلاً: وتريات حزينة وعود شرقي بطيء لمشهد وداع درامي)...'
                          : 'Describe instrumental score (e.g. tense dark cello & Arabic oud for suspense scene)...'
                      }
                      className="flex-1 min-w-0 rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white placeholder-zinc-500"
                    />
                    <DomTakVoiceMicButton value={scorePrompt} onChange={setScorePrompt} lang={lang} />
                  </div>
                  <select
                    value={scoreMood}
                    onChange={(e) => setScoreMood(e.target.value)}
                    className="rounded-xl bg-zinc-900 border border-zinc-800 px-2.5 py-2 text-xs text-zinc-200"
                  >
                    <option value="دراما سينمائية">{isAr ? 'دراما سينمائية' : 'Cinematic Drama'}</option>
                    <option value="تشويق وغموض">{isAr ? 'تشويق وغموض' : 'Suspense & Mystery'}</option>
                    <option value="أكشن وحماس">{isAr ? 'أكشن وحماس' : 'Epic Action'}</option>
                    <option value="رومانسي دافئ">{isAr ? 'رومانسي دافئ' : 'Warm Romantic'}</option>
                    <option value="رعب وتوتر">{isAr ? 'رعب وتوتر' : 'Horror & Tension'}</option>
                    <option value="شرقي طربي هادئ">{isAr ? 'شرقي عود وناي' : 'Arabesque Oud & Ney'}</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={generatingScore}
                      onClick={() => handleGenerateScore()}
                      className="flex-1 px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      {generatingScore ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Music className="w-3.5 h-3.5" />}
                      {isAr ? 'توليد موسيقى' : 'Generate'}
                    </button>
                    <label className="px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-xs inline-flex items-center gap-1 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-violet-400" />
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                          handleUploadAudioAsset('score', e.target.files?.[0] || null, null);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-zinc-400 flex-wrap">
                  <span>{isAr ? 'النطاق:' : 'Scope:'}</span>
                  <button
                    type="button"
                    onClick={() => setScoreScope('project')}
                    className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${
                      scoreScope === 'project' ? 'bg-violet-600 text-white' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                    }`}
                  >
                    {isAr ? 'للكل (الفيلم / المسلسل)' : 'Full Film / Series'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setScoreScope('scene')}
                    className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${
                      scoreScope === 'scene' ? 'bg-violet-600 text-white' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                    }`}
                  >
                    {isAr ? 'مقطع قصير لمشهد' : 'Single Scene Cue'}
                  </button>
                  <span className="text-zinc-500">·</span>
                  <span>BPM:</span>
                  <input
                    type="number"
                    min={55}
                    max={170}
                    value={scoreBpm}
                    onChange={(e) => setScoreBpm(Number(e.target.value) || 86)}
                    className="w-16 rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-0.5 text-xs text-white"
                  />
                </div>

                {audioAssets.filter((a) => a.assetType === 'score').length > 0 && (
                  <div className="space-y-1.5">
                    {audioAssets
                      .filter((a) => a.assetType === 'score')
                      .map((sc) => {
                        const isSelected = selectedScoreId === sc.id;
                        return (
                          <div
                            key={sc.id}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 border ${
                              isSelected ? 'bg-violet-600/15 border-violet-500/40' : 'bg-zinc-900/70 border-zinc-800'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedScoreId(isSelected ? null : sc.id)}
                              className="flex items-center gap-2 text-right cursor-pointer"
                            >
                              <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${isSelected ? 'bg-violet-600 border-violet-500 text-white' : 'border-zinc-600'}`}>
                                {isSelected && <Check className="w-2.5 h-2.5" />}
                              </span>
                              <div>
                                <div className="text-xs font-bold text-white">{sc.title}</div>
                                <div className="text-[10px] text-zinc-400">
                                  {sc.mood || (isAr ? 'موسيقى تصويرية' : 'Score')} · {sc.durationSec}s
                                </div>
                              </div>
                            </button>
                            <div className="flex items-center gap-2">
                              <DomTakAudioPlayer src={sc.audioUrl} compact className="w-48" />
                              <button
                                type="button"
                                onClick={() => requestDeleteAudioAsset(sc)}
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                title={isAr ? 'حذف' : 'Delete'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {blueprint.shots.map((sh, idx) => {
              const liveShot = batch?.shots?.find((b: any) => b.shotNumber === sh.shotNumber);
              const isApproved = sh.approved !== false;
              return (
                <div
                  key={sh.shotNumber}
                  className={`rounded-2xl bg-zinc-950 border p-4 space-y-2.5 text-xs transition ${
                    isApproved ? 'border-zinc-800' : 'border-zinc-800/60 opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                      <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-100 font-bold shrink-0">#{sh.shotNumber}</span>
                      <input
                        type="text"
                        value={sh.cameraLabelAr}
                        onChange={(e) => {
                          const next = [...blueprint.shots];
                          next[idx] = { ...sh, cameraLabelAr: e.target.value };
                          setBlueprint({ ...blueprint, shots: next });
                        }}
                        className="flex-1 min-w-0 bg-transparent border-b border-transparent focus:border-violet-500 text-xs font-bold text-white focus:outline-none py-0.5"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleExtendShot(idx)}
                        className="px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-violet-600/20 border border-zinc-700 hover:border-violet-500/40 text-violet-300 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        title={isAr ? 'تمديد سلس (Extend) يبدأ من آخر فريم بهذا المشهد' : 'Seamless Extend from last frame'}
                      >
                        <Plus className="w-2.5 h-2.5" />
                        {isAr ? 'تمديد (Extend)' : 'Extend'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleApproveShot(sh.shotNumber)}
                        className={`px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1 border cursor-pointer transition ${
                          isApproved
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                        {isApproved ? (isAr ? 'معتمد' : 'Approved') : (isAr ? 'مستبعد' : 'Excluded')}
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDeleteSingleShot(sh.shotNumber)}
                        className="p-1 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        title={isAr ? 'حذف هذا المشهد' : 'Delete scene'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Pro Shot Controls: Duration (4s/6s/8s/10s) + Cut Mode + Lip-Sync */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-1 border-y border-zinc-900 text-[10px]">
                    <div className="flex items-center gap-1">
                      <span className="text-zinc-500 font-bold">{isAr ? 'المدة:' : 'Dur:'}</span>
                      {[4, 6, 8, 10].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => {
                            const next = [...blueprint.shots];
                            next[idx] = { ...sh, durationSec: sec };
                            setBlueprint({ ...blueprint, shots: next });
                          }}
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer transition ${
                            Number(sh.durationSec) === sec
                              ? 'bg-violet-600 text-white'
                              : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...blueprint.shots];
                          next[idx] = {
                            ...sh,
                            cutMode: sh.cutMode === 'continue_seamless' ? 'new_angle' : 'continue_seamless'
                          };
                          setBlueprint({ ...blueprint, shots: next });
                        }}
                        className={`px-2 py-0.5 rounded border font-bold cursor-pointer ${
                          sh.cutMode === 'continue_seamless'
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sh.cutMode === 'continue_seamless'
                          ? isAr ? 'استمرار سلس' : 'Seamless'
                          : isAr ? 'زاوية جديدة' : 'New Angle'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...blueprint.shots];
                          next[idx] = { ...sh, isLipSync: !sh.isLipSync };
                          setBlueprint({ ...blueprint, shots: next });
                        }}
                        className={`px-2 py-0.5 rounded border font-bold cursor-pointer ${
                          sh.isLipSync
                            ? 'bg-violet-600/20 border-violet-500/40 text-violet-200'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-white'
                        }`}
                      >
                        {sh.isLipSync ? (isAr ? 'شفاه: شغّال' : 'Lip-Sync ON') : (isAr ? 'شفاه: مطفّي' : 'Lip-Sync OFF')}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-violet-400 shrink-0" />
                    <DomTakSelect
                      dir={isAr ? 'rtl' : 'ltr'}
                      className="flex-1"
                      value={sh.refTag}
                      onChange={(newTag) => {
                        const next = [...blueprint.shots];
                        next[idx] = { ...sh, refTag: newTag };
                        setBlueprint({ ...blueprint, shots: next });
                      }}
                      options={refOptions}
                    />
                    <label className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer shrink-0">
                      <Upload className="w-3 h-3 text-violet-400" />
                      {isAr ? 'رفع صورة' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleUploadSingleShotRef(idx, e.target.files?.[0] || null);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[10px] font-bold text-zinc-400">
                      {isAr ? 'وصف صورة البداية وحركة المشهد (Start Frame & Motion)' : 'Start Frame & Motion Prompt'}
                    </label>
                    <button
                      type="button"
                      disabled={enhancingShotNum === sh.shotNumber}
                      onClick={() => handleEnhanceShotPrompt(idx)}
                      className="px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-bold text-violet-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      title={isAr ? 'يحسّن وصف المشهد سينمائياً بعقل سينا (نص فقط)' : 'Enhance scene prompt with CINA Brain'}
                    >
                      {enhancingShotNum === sh.shotNumber ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Sparkles className="w-2.5 h-2.5" />}
                      {isAr ? 'حسّن البرومبت بعقل سينا' : 'Enhance Prompt'}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={sh.fluxPrompt}
                    onChange={(e) => {
                      const next = [...blueprint.shots];
                      next[idx] = { ...sh, fluxPrompt: e.target.value, ltxPrompt: e.target.value };
                      setBlueprint({ ...blueprint, shots: next });
                    }}
                    placeholder={isAr ? 'اكتب وصف المشهد بالعربي أو الإنجليزي واضغط «حسّن البرومبت»...' : 'Describe the scene & motion...'}
                    className="w-full rounded-xl bg-zinc-900 border border-zinc-800 p-2 text-[11px] text-zinc-300"
                  />

                  <label className="block text-[10px] font-bold text-zinc-400">
                    {isAr ? 'صورة النهاية (End Frame — اختياري لحركة سلسة)' : 'End Frame Prompt (Optional Start→End Motion)'}
                  </label>
                  <textarea
                    rows={2}
                    value={sh.endFluxPrompt || ''}
                    placeholder={isAr ? 'اختياري: وصف الوضعية النهائية للقطة...' : 'Optional: describe final camera/subject pose at end of shot...'}
                    onChange={(e) => {
                      const next = [...blueprint.shots];
                      next[idx] = { ...sh, endFluxPrompt: e.target.value };
                      setBlueprint({ ...blueprint, shots: next });
                    }}
                    className="w-full rounded-xl bg-zinc-900/70 border border-zinc-800 p-2 text-[11px] text-zinc-300"
                  />

                  {/* PER-SHOT SOUND EFFECTS (SFX / FOLEY) STRIP */}
                  <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-zinc-300 inline-flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-violet-400" />
                        {isAr ? 'المؤثرات الصوتية للمشهد' : 'Scene Sound Effects (SFX)'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSfxDrawerShotNum(sfxDrawerShotNum === sh.shotNumber ? null : sh.shotNumber);
                            setSfxPromptInput('');
                            setSfxOffsetInput('0');
                            setSfxDurationInput('4');
                          }}
                          className="px-2 py-0.5 rounded-md bg-zinc-950 hover:bg-violet-600/20 border border-zinc-700 text-[10px] font-bold text-violet-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          {isAr ? 'مؤثر صوتي' : 'Add SFX'}
                        </button>
                        <label className="px-2 py-0.5 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-bold text-zinc-300 inline-flex items-center gap-1 cursor-pointer">
                          <Upload className="w-2.5 h-2.5 text-zinc-400" />
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => {
                              handleUploadAudioAsset('sfx', e.target.files?.[0] || null, sh.shotNumber);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {/* CINA-suggested SFX cues (1-click generate) */}
                    {Array.isArray(sh.sfxCues) && sh.sfxCues.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {sh.sfxCues.map((cue, cIdx) => {
                          const cueKey = `cue-${sh.shotNumber}-${cIdx}`;
                          return (
                            <button
                              key={cueKey}
                              type="button"
                              disabled={generatingSfxKey === cueKey}
                              onClick={() =>
                                handleGenerateShotSfx({
                                  shotNumber: sh.shotNumber,
                                  prompt: cue.prompt || cue.titleAr,
                                  title: cue.titleAr,
                                  startOffsetSec: cue.startOffsetSec ?? 0,
                                  durationSec: cue.durationSec ?? 4,
                                  volume: cue.volume ?? 0.85,
                                  keyTag: cueKey
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/30 text-[10px] font-bold text-violet-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              {generatingSfxKey === cueKey ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Sparkles className="w-2.5 h-2.5" />}
                              <span>{cue.titleAr}</span>
                              <span className="text-[9px] text-zinc-400">@{cue.startOffsetSec ?? 0}s</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Generated / Uploaded SFX attached to this shot */}
                    {audioAssets
                      .filter((a) => a.shotNumber === sh.shotNumber)
                      .map((fx) => (
                        <div key={fx.id} className="flex items-center justify-between gap-2 rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5">
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-bold text-white truncate">{fx.title}</div>
                            <div className="text-[9px] text-zinc-500">
                              {isAr ? `يبدأ عند ${fx.startOffsetSec}s · المدة ${fx.durationSec}s` : `@${fx.startOffsetSec}s · ${fx.durationSec}s`}
                            </div>
                          </div>
                          <DomTakAudioPlayer src={fx.audioUrl} compact className="w-40 shrink-0" />
                          <button
                            type="button"
                            onClick={() => requestDeleteAudioAsset(fx)}
                            className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                            title={isAr ? 'حذف المؤثر' : 'Delete SFX'}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}

                    {/* Inline SFX Generator Drawer */}
                    {sfxDrawerShotNum === sh.shotNumber && (
                      <div className="pt-1.5 border-t border-zinc-800 space-y-2">
                        <input
                          type="text"
                          value={sfxPromptInput}
                          onChange={(e) => setSfxPromptInput(e.target.value)}
                          placeholder={isAr ? 'وصف المؤثر (مثلاً: صوت مطر غزير ورعد، صرير باب، فرامل سيارة...)' : 'Describe SFX (e.g. heavy rain & thunder, wooden door creak...)'}
                          className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-[11px] text-white placeholder-zinc-500"
                        />
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[10px]">
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1 text-zinc-400">
                              <span>{isAr ? 'يبدأ عند (ث):' : 'Start (s):'}</span>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max={sh.durationSec}
                                value={sfxOffsetInput}
                                onChange={(e) => setSfxOffsetInput(e.target.value)}
                                className="w-12 rounded bg-zinc-950 border border-zinc-700 px-1.5 py-0.5 text-white"
                              />
                            </label>
                            <label className="flex items-center gap-1 text-zinc-400">
                              <span>{isAr ? 'المدة (ث):' : 'Dur (s):'}</span>
                              <input
                                type="number"
                                step="0.5"
                                min="1"
                                max="15"
                                value={sfxDurationInput}
                                onChange={(e) => setSfxDurationInput(e.target.value)}
                                className="w-12 rounded bg-zinc-950 border border-zinc-700 px-1.5 py-0.5 text-white"
                              />
                            </label>
                          </div>
                          <button
                            type="button"
                            disabled={generatingSfxKey === `manual-${sh.shotNumber}`}
                            onClick={() =>
                              handleGenerateShotSfx({
                                shotNumber: sh.shotNumber,
                                prompt: sfxPromptInput,
                                startOffsetSec: Number(sfxOffsetInput) || 0,
                                durationSec: Number(sfxDurationInput) || 4,
                                keyTag: `manual-${sh.shotNumber}`
                              })
                            }
                            className="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            {generatingSfxKey === `manual-${sh.shotNumber}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                            {isAr ? 'توليد المؤثر' : 'Generate SFX'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {sh.imageUrl && (
                    <div className="rounded-xl overflow-hidden border border-zinc-800 bg-black space-y-1.5 p-2">
                      <img src={sh.imageUrl} alt={`Shot #${sh.shotNumber}`} className="w-full h-40 object-cover rounded-lg" />
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className={sh.qc?.passed === false ? 'text-amber-300 font-bold' : 'text-emerald-400 font-bold'}>
                          {sh.qc?.passed === false
                            ? ` QC: ${sh.qc.reason || 'Needs review'}`
                            : `✓ Continuity & Blocking QC OK`}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAction({
                              title: isAr
                                ? `إعادة توليد صورة المشهد #${sh.shotNumber}`
                                : `Regenerate Frame — Shot #${sh.shotNumber}`,
                              cost: regenFrameCost,
                              run: () => {
                                handleRegenerateSingleFrame(idx).then(() => refreshPricing());
                              }
                            })
                          }
                          disabled={rerollingShotNum === sh.shotNumber || generatingFrames}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          <span>
                            {rerollingShotNum === sh.shotNumber
                              ? (isAr ? 'جاري التوليد...' : 'Re-rolling...')
                              : (isAr ? 'إعادة توليد الصورة' : 'Re-roll Frame')}
                          </span>
                          <DomTakPricePill credits={regenFrameCost} lang={lang} />
                        </button>
                      </div>
                    </div>
                  )}

                  {liveShot && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-cyan-300 font-bold">{liveShot.status}</span>
                        <span className="text-zinc-400">{liveShot.progress}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-violet-500 to-emerald-400 transition-all" style={{ width: `${Math.max(5, liveShot.progress)}%` }} />
                      </div>
                      {liveShot.videoUrl && (
                        <DomTakVideoPlayer src={liveShot.videoUrl} className="w-full max-h-48 mt-1" />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* SMART FINAL TIMELINE STRIP (APPROVED SCENES IN ORDER) */}
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-zinc-200">
                <Clock className="w-4 h-4 text-violet-400" />
                <span>
                  {isAr
                    ? `التايم لاين النهائي (${approvedShots.length} من ${blueprint.shots.length} مشاهد معتمدة)`
                    : `Final Timeline (${approvedShots.length} of ${blueprint.shots.length} approved scenes)`}
                </span>
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                {isAr ? `المدة الإجمالية: ${formatTimeSec(totalTimelineSec)}` : `Total: ${formatTimeSec(totalTimelineSec)}`}
              </span>
            </div>

            {approvedShots.length === 0 ? (
              <div className="text-[11px] text-zinc-500 py-2">
                {isAr ? 'لا توجد مشاهد معتمدة في التايم لاين حالياً.' : 'No approved scenes in the timeline.'}
              </div>
            ) : (
              <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                {(() => {
                  let cursor = 0;
                  return approvedShots.map((sh) => {
                    const start = cursor;
                    const dur = Number(sh.durationSec) || 6;
                    cursor += dur;
                    const liveShot = batch?.shots?.find((b: any) => b.shotNumber === sh.shotNumber);
                    const isSelectedInTimeline = timelinePreviewShotNum === sh.shotNumber;
                    return (
                      <div
                        key={sh.shotNumber}
                        onClick={() => setTimelinePreviewShotNum((prev) => (prev === sh.shotNumber ? null : sh.shotNumber))}
                        className={`min-w-[148px] max-w-[186px] shrink-0 rounded-xl bg-zinc-900 border p-2.5 flex flex-col justify-between gap-1.5 cursor-pointer transition ${
                          isSelectedInTimeline
                            ? 'border-violet-500 ring-1 ring-violet-500/60 bg-zinc-900/95'
                            : 'border-zinc-800 hover:border-violet-500/50'
                        }`}
                        title={isAr ? 'اضغط لتشغيل ومعاينة المشهد' : 'Click to play & preview scene'}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-white truncate">#{sh.shotNumber} {sh.cameraLabelAr}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleApproveShot(sh.shotNumber);
                            }}
                            className="text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                            title={isAr ? 'استبعاد من التايم لاين' : 'Remove from timeline'}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        {(sh.imageUrl || liveShot?.videoUrl) && (
                          <div className="relative w-full h-14 rounded-md overflow-hidden bg-black">
                            {sh.imageUrl ? (
                              <img src={sh.imageUrl} alt={`#${sh.shotNumber}`} className="w-full h-full object-cover" />
                            ) : (
                              <video src={liveShot?.videoUrl} muted playsInline className="w-full h-full object-cover" />
                            )}
                            {liveShot?.videoUrl && (
                              <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                                <span className="w-6 h-6 rounded-full bg-violet-600/90 text-white flex items-center justify-center shadow">
                                  <Play className="w-3 h-3 fill-current" />
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                          <span>{formatTimeSec(start)} – {formatTimeSec(start + dur)}</span>
                          <span className={liveShot?.videoUrl ? 'text-emerald-400 font-bold' : sh.imageUrl ? 'text-violet-300' : 'text-zinc-500'}>
                            {liveShot?.videoUrl ? (isAr ? '▶ تشغيل' : '▶ Play') : sh.imageUrl ? '✓ Frame' : `${dur}s`}
                          </span>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}

            {/* Inline Shot Video / Frame Preview when user clicks any shot in the Timeline */}
            {timelinePreviewShotNum !== null && (() => {
              const selShot = approvedShots.find((s) => s.shotNumber === timelinePreviewShotNum);
              const selLive = batch?.shots?.find((b: any) => b.shotNumber === timelinePreviewShotNum);
              if (!selShot && !selLive) return null;
              return (
                <div className="rounded-xl bg-zinc-900 border border-violet-500/40 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white flex items-center gap-2">
                      <Play className="w-3.5 h-3.5 text-violet-400" />
                      {isAr
                        ? `معاينة المشهد #${timelinePreviewShotNum}${selShot?.cameraLabelAr ? ` — ${selShot.cameraLabelAr}` : ''}`
                        : `Preview Shot #${timelinePreviewShotNum}${selShot?.cameraLabelAr ? ` — ${selShot.cameraLabelAr}` : ''}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTimelinePreviewShotNum(null)}
                      className="text-zinc-400 hover:text-white text-xs px-2 py-0.5 rounded bg-zinc-800 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  {selLive?.videoUrl ? (
                    <DomTakVideoPlayer key={selLive.videoUrl} src={selLive.videoUrl} className="w-full max-h-[360px]" />
                  ) : selShot?.imageUrl ? (
                    <div className="space-y-1.5">
                      <img src={selShot.imageUrl} alt={`#${timelinePreviewShotNum}`} className="w-full max-h-[300px] object-contain rounded-xl bg-black border border-zinc-800" />
                      <div className="text-[11px] text-zinc-400">
                        {isAr ? 'هذا المشهد يحتوي على الصورة المرجعية فقط — اضغط «بدء التوليد» لتوليد الفيديو.' : 'Preview frame only — render to play video.'}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-zinc-400 py-2">
                      {isAr ? 'لم يتم توليد فيديو لهذا المشهد بعد.' : 'No video generated for this shot yet.'}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* STEP 3: FINAL MASTER HD MP4 OUTPUT */}
      {batch && (
        <div className="rounded-3xl bg-zinc-900 border border-emerald-500/40 p-5 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-sm font-extrabold text-white flex items-center gap-2">
              <Film className="w-5 h-5 text-emerald-400" />
              {batch.stageLabelAr}
            </div>
            <span className="text-xs font-black text-emerald-400">{batch.progress}%</span>
          </div>
          <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-500" style={{ width: `${Math.max(5, batch.progress)}%` }} />
          </div>

          {batch.masterVideoUrl && (
            <div className="space-y-3 pt-2">
              <DomTakVideoPlayer src={batch.masterVideoUrl} className="w-full max-h-[440px]" />
              <a
                href={batch.masterVideoUrl}
                download
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-extrabold"
              >
                <Download className="w-4 h-4" />
                {isAr ? 'تحميل الفيديو النهائي عالي الدقة' : 'Download Final HD Video'}
              </a>
            </div>
          )}
        </div>
      )}
      {/* SAVED PRODUCTION HISTORY — SCOPED STRICTLY TO THIS PROJECT */}
      {(() => {
        const lastSavedBatchId = (blueprint as any)?.lastBatchId || (activeProject?.blueprint as any)?.lastBatchId || null;
        const projectBatches = activeProject
          ? historyBatches.filter(
              (hb) =>
                (lastSavedBatchId && hb.id === lastSavedBatchId) ||
                (packId && hb.packId === packId) ||
                hb.titleAr === activeProject.title ||
                hb.titleEn === activeProject.title
            )
          : historyBatches;
        if (projectBatches.length === 0) return null;
        return (
        <div className="rounded-3xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-3">
          <h4 className="text-xs font-extrabold text-zinc-300 flex items-center gap-2">
            <Film className="w-4 h-4 text-violet-400" />
            {isAr ? `الإنتاجات المحفوظة لهذا المشروع (${projectBatches.length})` : `Saved Productions (${projectBatches.length})`}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            {projectBatches.slice(0, 6).map((hb) => (
              <div
                key={hb.id}
                className="rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 p-3 flex items-start justify-between gap-2 transition"
              >
                <button
                  type="button"
                  onClick={() => {
                    setBatch(hb);
                    if (!blueprint && Array.isArray(hb.shots) && hb.shots.length > 0) {
                      setBlueprint({
                        projectTitleAr: hb.titleAr || activeProject?.title || 'مشروع سينا',
                        projectTitleEn: hb.titleEn || activeProject?.title || 'CINA Project',
                        directorSummaryAr: '',
                        shots: hb.shots.map((s: any, i: number) => ({
                          shotNumber: Number(s.shotNumber || i + 1),
                          refTag: s.refTag || '@ref_1',
                          cutMode: s.cutMode === 'continue_seamless' ? 'continue_seamless' : 'new_angle',
                          isLipSync: Boolean(s.isLipSync),
                          cameraLabelAr: s.cameraLabelAr || `مشهد #${i + 1}`,
                          durationSec: Number(s.durationSec || 6),
                          fluxPrompt: s.fluxPrompt || '',
                          ltxPrompt: s.ltxPrompt || '',
                          imageUrl: s.imageUrl || undefined,
                          approved: true
                        }))
                      });
                    }
                  }}
                  className="text-start flex-1 min-w-0 space-y-1 cursor-pointer"
                >
                  <div className="font-bold text-white truncate">{isAr ? hb.titleAr || hb.id : hb.titleEn || hb.id}</div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span>{hb.shots?.length || 0} {isAr ? 'مشاهد' : 'shots'}</span>
                    <span className={hb.status === 'completed' ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                      {hb.status} ({hb.progress}%)
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({
                      title: isAr ? 'حذف هذا الإنتاج من السجل؟' : 'Delete Saved Production?',
                      message: isAr ? `هل أنت متأكد من حذف «${hb.titleAr || hb.id}» نهائياً؟` : `Permanently delete "${hb.titleEn || hb.id}"?`,
                      onConfirm: async () => {
                        try {
                          const r = await fetch(`${apiBase}/batches/${encodeURIComponent(hb.id)}`, {
                            method: 'DELETE',
                            headers: authHeaders()
                          });
                          if (r.ok) {
                            setHistoryBatches((prev) => prev.filter((x) => x.id !== hb.id));
                            if (batch?.id === hb.id) setBatch(null);
                          }
                        } catch {}
                      }
                    })
                  }
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  title={isAr ? 'حذف الإنتاج' : 'Delete production'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
        );
      })()}
            </>
          )}
        </div>
      )}

      <DomTakConfirmModal
        open={Boolean(confirmDelete)}
        lang={lang}
        title={confirmDelete?.title || ''}
        message={confirmDelete?.message || ''}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const fn = confirmDelete?.onConfirm;
          setConfirmDelete(null);
          fn?.();
        }}
      />

      <CreditConfirmModal
        lang={lang}
        open={Boolean(pendingAction)}
        serviceTitle={pendingAction?.title || ''}
        costCredits={pendingAction?.cost || 0}
        currentBalance={effectiveBalance}
        busy={planning || generatingFrames || batch?.status === 'running' || rerollingShotNum !== null}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          if (!pendingAction) return;
          const fn = pendingAction.run;
          setPendingAction(null);
          fn();
        }}
      />
    </div>
  );
};
