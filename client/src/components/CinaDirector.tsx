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
  ArrowRight
} from 'lucide-react';
import { DomTakSelect } from './DomTakSelect';
import { CreditConfirmModal, DomTakPricePill, useDomTakPricing } from './CreditConfirmModal';
import { DomTakConfirmModal } from './DomTakConfirmModal';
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
  onConsumePreloadedAudio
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
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [packId, setPackId] = useState<string | null>(null);
  const [assets, setAssets] = useState<RefAsset[]>([]);
  const [audioAsset, setAudioAsset] = useState<{ filename: string; publicUrl: string } | null>(null);
  const [promptsText, setPromptsText] = useState('');
  const [brief, setBrief] = useState('');
  const [format, setFormat] = useState('music_video');
  const [aspectRatio, setAspectRatio] = useState('16:9');

  // Hierarchical CINA Projects & Locked Character Cast
  const [projects, setProjects] = useState<CinaProject[]>([]);
  const [activeProjectType, setActiveProjectType] = useState<CinaProjectType>('series');
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('');
  const [promotedCharItems, setPromotedCharItems] = useState<CharacterVaultItem[]>([]);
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
  const [planning, setPlanning] = useState(false);
  const [generatingFrames, setGeneratingFrames] = useState(false);
  const [rerollingShotNum, setRerollingShotNum] = useState<number | null>(null);
  const [blueprint, setBlueprint] = useState<{
    projectTitleAr: string;
    projectTitleEn: string;
    directorSummaryAr: string;
    continuityLedger?: string;
    shots: BlueprintShot[];
  } | null>(null);

  const [batch, setBatch] = useState<any>(null);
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

  const handleOpenProject = (proj: CinaProject) => {
    setActiveProjectId(proj.id);
    setActiveProjectType(proj.projectType);
    setFormat(mapProjectTypeToFormat(proj.projectType));
    setAspectRatio(proj.projectType === 'taks_9_16' ? '9:16' : '16:9');
    setSelectedCharacterId(proj.characterArtistId || '');
    setMsg(null);
    setErr(null);
  };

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
        characterArtistId: selectedCharacterId || null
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
        characterArtistId: selectedCharacterId || activeProject.characterArtistId || null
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

  const handleSelectCharacter = async (charId: string) => {
    setSelectedCharacterId(charId);
    if (activeProject) {
      try {
        const updated = await updateCinaProject(activeProject.id, { characterArtistId: charId || null });
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      } catch {
        // non-fatal
      }
    }
  };

  const executeDeleteProject = async (proj: CinaProject) => {
    try {
      await deleteCinaProject(proj.id);
      setProjects((prev) => prev.filter((p) => p.id !== proj.id));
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
          const savedId = (() => { try { return localStorage.getItem('domtak_cina_active_batch_id'); } catch { return null; } })();
          const active = d.batches.find((b: any) => b.status === 'running') || (savedId ? d.batches.find((b: any) => b.id === savedId) : null);
          if (active?.id) {
            resumeBatchPolling(active.id);
          }
        }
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

  const handleBuildBlueprint = async () => {
    setPlanning(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/blueprint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ packId, brief, format, aspectRatio, promptsText })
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
          characterArtistId: selectedCharacterId || null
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
          characterArtistId: selectedCharacterId || null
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
          titleAr: activeProject ? activeProject.title : blueprint.projectTitleAr,
          titleEn: activeProject ? activeProject.title : blueprint.projectTitleEn,
          format,
          shots: approvedShots,
          aspectRatio,
          characterArtistId: selectedCharacterId || null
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
                  {isAr ? 'الشخصية المثبّتة (اختياري)' : 'Locked Character (Optional)'}
                </label>
                <DomTakSelect
                  dir={isAr ? 'rtl' : 'ltr'}
                  value={selectedCharacterId}
                  onChange={setSelectedCharacterId}
                  options={[
                    { value: '', label: isAr ? 'بدون شخصية حالياً' : 'No character yet' },
                    ...lockedCharacters.map((c) => ({
                      value: c.id,
                      label: `${c.name}${c.loraPath ? (isAr ? ' (وجه + صوت)' : ' (Face + Voice)') : ''}`
                    }))
                  ]}
                />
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

            {/* Locked Character & Promoted Clips Row */}
            <div className="pt-2.5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[260px]">
                <UserCheck className="w-4 h-4 text-zinc-400 shrink-0" />
                <span className="text-[11px] font-bold text-zinc-400 shrink-0">
                  {isAr ? 'الشخصية:' : 'Character:'}
                </span>
                <div className="flex-1">
                  <DomTakSelect
                    dir={isAr ? 'rtl' : 'ltr'}
                    value={selectedCharacterId}
                    onChange={handleSelectCharacter}
                    options={[
                      { value: '', label: isAr ? 'بدون شخصية مربوطة' : 'No character attached' },
                      ...lockedCharacters.map((c) => ({
                        value: c.id,
                        label: `${c.name}${c.loraPath ? (isAr ? ' (وجه + صوت)' : ' (Face + Voice)') : ''}`
                      }))
                    ]}
                  />
                </div>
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
          <label className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:opacity-95 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {isAr ? 'رفع .ZIP أو عدة ملفات' : 'Upload .ZIP or Files'}
            <input
              type="file"
              multiple
              accept=".zip,image/*,audio/*,.txt,.md,.csv,.json"
              className="hidden"
              onChange={(e) => handleUploadPack(e.target.files)}
            />
          </label>
        </div>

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
          <div className="rounded-xl bg-zinc-950 border border-cyan-500/30 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="text-cyan-300 font-bold flex items-center gap-2">
              <Music className="w-4 h-4" /> {audioAsset.filename}
            </span>
            <audio src={audioAsset.publicUrl} controls className="h-8 max-w-xs" />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="md:col-span-2">
            <label className="block text-zinc-400 mb-1">
              {isAr ? 'فكرة العمل أو تعليماتك للمخرج سينا (عربي أو إنجليزي)' : 'Production Brief for CINA Director'}
            </label>
            <input
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder={isAr ? 'مثال: فيديو كليب سينمائي يجمع @ref_1 على المسرح مع @ref_2...' : 'e.g. Cinematic music video combining @ref_1 and @ref_2...'}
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
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-100 font-bold">#{sh.shotNumber}</span>
                      <span className="font-bold text-white">{sh.cameraLabelAr}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold">
                        {sh.durationSec}s
                      </span>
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

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-fuchsia-400 shrink-0" />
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
                  </div>

                  <label className="block text-[10px] font-bold text-zinc-400">
                    {isAr ? 'وصف صورة البداية (Start Frame)' : 'Start Frame Description'}
                  </label>
                  <textarea
                    rows={2}
                    value={sh.fluxPrompt}
                    onChange={(e) => {
                      const next = [...blueprint.shots];
                      next[idx] = { ...sh, fluxPrompt: e.target.value };
                      setBlueprint({ ...blueprint, shots: next });
                    }}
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
                        <video src={liveShot.videoUrl} controls playsInline className="w-full max-h-40 rounded-xl bg-black mt-1" />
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
                    return (
                      <div
                        key={sh.shotNumber}
                        className="min-w-[140px] max-w-[180px] shrink-0 rounded-xl bg-zinc-900 border border-zinc-800 p-2.5 flex flex-col justify-between gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-white truncate">#{sh.shotNumber} {sh.cameraLabelAr}</span>
                          <button
                            type="button"
                            onClick={() => toggleApproveShot(sh.shotNumber)}
                            className="text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                            title={isAr ? 'استبعاد من التايم لاين' : 'Remove from timeline'}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        {sh.imageUrl && (
                          <img src={sh.imageUrl} alt={`#${sh.shotNumber}`} className="w-full h-14 object-cover rounded-md bg-black" />
                        )}
                        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                          <span>{formatTimeSec(start)} – {formatTimeSec(start + dur)}</span>
                          <span className={liveShot?.videoUrl ? 'text-emerald-400' : sh.imageUrl ? 'text-violet-300' : 'text-zinc-500'}>
                            {liveShot?.videoUrl ? '✓ HD' : sh.imageUrl ? '✓ Frame' : `${dur}s`}
                          </span>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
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
              <video src={batch.masterVideoUrl} controls playsInline className="w-full max-h-[420px] rounded-2xl bg-black border border-zinc-800" />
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
      {/* SAVED PRODUCTION HISTORY (FROM DB) */}
      {historyBatches.length > 0 && (
        <div className="rounded-3xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-3">
          <h4 className="text-xs font-extrabold text-zinc-300 flex items-center gap-2">
            <Film className="w-4 h-4 text-violet-400" />
            {isAr ? 'الإنتاجات المحفوظة سابقاً (CINA DB History)' : 'Saved CINA Productions (DB History)'}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            {historyBatches.slice(0, 6).map((hb) => (
              <button
                key={hb.id}
                type="button"
                onClick={() => setBatch(hb)}
                className="text-start rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 p-3 space-y-1 cursor-pointer transition"
              >
                <div className="font-bold text-white truncate">{isAr ? hb.titleAr || hb.id : hb.titleEn || hb.id}</div>
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span>{hb.shots?.length || 0} {isAr ? 'مشاهد' : 'shots'}</span>
                  <span className={hb.status === 'completed' ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                    {hb.status} ({hb.progress}%)
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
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
