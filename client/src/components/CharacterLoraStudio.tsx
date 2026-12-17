import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Cpu,
  Film,
  Fingerprint,
  Images,
  Layers,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Volume2,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';
import type { Artist, CharacterLoraJob, CharacterLoraMode } from '../types';
import type { Lang } from '../i18n';
import {
  approveAllLoraAngles,
  approveLoraAngle,
  createLoraJob,
  deleteArtistVoiceHistoryItem,
  deleteLoraJob,
  fetchArtistVoiceHistory,
  fetchLoraJobs,
  generateArtistTalkingVideo,
  generateArtistVoiceSpeech,
  pollLoraTrainStatus,
  regenerateLoraAngle,
  regenerateLoraMotionClip,
  renameArtistVoiceHistoryItem,
  togglePromoteVaultItemToCina,
  triggerLoraAngles,
  triggerLoraMotion,
  triggerLoraTrain,
  uploadArtistLiveMicAudio,
  uploadArtistVoiceProfile,
  type CharacterVaultItem
} from '../api';
import { DomTakSelect } from './DomTakSelect';
import { DomTakVoiceMicButton } from './DomTakVoiceMicButton';
import { CreditConfirmModal, DomTakPricePill, emitCreditsUpdated, useDomTakPricing } from './CreditConfirmModal';
import { DomTakConfirmModal } from './DomTakConfirmModal';

interface CharacterLoraStudioProps {
  lang: Lang;
  artists: Artist[];
  activeArtistId?: string;
  lockArtist?: boolean;
  onArtistUpdated: () => void;
}

/** Sleek, compact DomTak custom audio player (zero default browser bar, zero download button) */
const DomTakMiniAudioPlayer: React.FC<{ src: string; label?: string; autoPlay?: boolean }> = ({
  src,
  label,
  autoPlay = false
}) => {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);

  useEffect(() => {
    setPlaying(false);
    setCur(0);
    setDur(0);
    if (autoPlay && audioRef.current) {
      audioRef.current.play().then(() => setPlaying(true)).catch(() => {});
    }
  }, [src, autoPlay]);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const fmt = (s: number) => {
    if (!Number.isFinite(s) || s < 0) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

  return (
    <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-zinc-900/90 border border-zinc-800 w-full">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCur(e.currentTarget.currentTime || 0)}
        onEnded={() => {
          setPlaying(false);
          setCur(0);
        }}
        className="hidden"
      />
      <button
        type="button"
        onClick={toggle}
        className="w-8 h-8 rounded-full bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shrink-0 transition cursor-pointer shadow-sm"
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ms-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        {label && <div className="text-[10px] font-bold text-zinc-300 truncate">{label}</div>}
        <div
          className="h-1.5 rounded-full bg-zinc-800 overflow-hidden cursor-pointer"
          onClick={(e) => {
            const el = audioRef.current;
            if (!el || !dur) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            el.currentTime = ratio * dur;
          }}
        >
          <div className="h-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-100" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <span className="text-[10px] font-mono text-zinc-400 shrink-0">
        {fmt(cur)} / {fmt(dur)}
      </span>
    </div>
  );
};

export const CharacterLoraStudio: React.FC<CharacterLoraStudioProps> = ({
  lang,
  artists,
  activeArtistId = '',
  lockArtist = false,
  onArtistUpdated
}) => {
  const ar = lang === 'ar';
  const selectableArtists = artists.filter((a) => a.accountType !== 'ai_label');
  const [selectedArtistId, setSelectedArtistId] = useState<string>(
    activeArtistId || selectableArtists[0]?.id || artists[0]?.id || ''
  );
  const [mode, setMode] = useState<CharacterLoraMode>('single_photo_expand');
  const [triggerToken, setTriggerToken] = useState('');
  const [identifaiAssetId, setIdentifaiAssetId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [clipFiles, setClipFiles] = useState<File[]>([]);

  // Legal Responsibility Gate (ONLY required when uploading photos — NOT for generate_new!)
  const [responsibilityAccepted, setResponsibilityAccepted] = useState(false);
  const [ruleLighting, setRuleLighting] = useState(true);
  const needsResponsibilityGate = mode !== 'generate_new';
  const canCreate = needsResponsibilityGate ? responsibilityAccepted : true;

  const [jobs, setJobs] = useState<CharacterLoraJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [busyAngleKeys, setBusyAngleKeys] = useState<string[]>([]);
  const [busyClipKeys, setBusyClipKeys] = useState<string[]>([]);
  const [liveStatusLabel, setLiveStatusLabel] = useState<string | null>(null);
  const [liveElapsedSec, setLiveElapsedSec] = useState<number>(0);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [celebrationToken, setCelebrationToken] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; label: string } | null>(null);
  const [redoTarget, setRedoTarget] = useState<{ jobId: string; angleId: string; label: string; kind?: 'angle' | 'clip' } | null>(null);
  const [redoNote, setRedoNote] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Voice Locking & Dialect Speech Test state
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceDialect, setVoiceDialect] = useState<string>('خليجي');
  const [voiceRulesAccepted, setVoiceRulesAccepted] = useState<boolean>(false);
  const [voiceUploading, setVoiceUploading] = useState<boolean>(false);
  const [showFaceSetup, setShowFaceSetup] = useState<boolean>(false);
  const [showVoiceSetup, setShowVoiceSetup] = useState<boolean>(false);
  const [speakText, setSpeakText] = useState<string>('');
  const [speakEmotion, setSpeakEmotion] = useState<string>('neutral');
  const [talkingScenePrompt, setTalkingScenePrompt] = useState<string>('');
  const [speakingBusy, setSpeakingBusy] = useState<boolean>(false);
  const [isRecordingMic, setIsRecordingMic] = useState<boolean>(false);
  const [micUploading, setMicUploading] = useState<boolean>(false);
  const [micRecorderRef] = useState<{ current: MediaRecorder | null }>({ current: null });
  const [micChunksRef] = useState<{ current: Blob[] }>({ current: [] });
  const [generatedSpeech, setGeneratedSpeech] = useState<{ audioUrl: string; audioModalPath: string } | null>(null);
  const [talkingVideoBusy, setTalkingVideoBusy] = useState<boolean>(false);
  const [generatedTalkingVideo, setGeneratedTalkingVideo] = useState<string | null>(null);
  const [voiceHistory, setVoiceHistory] = useState<CharacterVaultItem[]>([]);
  const [editingVaultId, setEditingVaultId] = useState<string | null>(null);
  const [editingVaultTitle, setEditingVaultTitle] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceSuccess, setVoiceSuccess] = useState<string | null>(null);
  const { prices, balance, refreshPricing } = useDomTakPricing();
  const [pendingStage, setPendingStage] = useState<{
    jobId: string;
    stage: 'angles' | 'motion' | 'train';
    title: string;
    cost: number;
  } | null>(null);

  const stageCost = (stage: 'angles' | 'motion' | 'train') => {
    if (stage === 'angles') return prices.flux_keyframe ?? 10;
    if (stage === 'motion') return prices.ltx25_video ?? 35;
    return prices.character_lora_train ?? 500;
  };

  const requestStage = (jobId: string, stage: 'angles' | 'motion' | 'train') => {
    const title =
      stage === 'angles'
        ? ar
          ? 'المرحلة 1: تجهيز زوايا الشخصية'
          : 'Stage 1: Generate Multi-Angle Sheet'
        : stage === 'motion'
        ? ar
          ? 'المرحلة 2: تجهيز 4 مقاطع حركة للشخصية'
          : 'Stage 2: Generate 4 Motion Clips'
        : ar
        ? 'المرحلة 3: تثبيت هوية الشخصية نهائياً على سينا ستوديو'
        : 'Stage 3: Lock Character Identity on CINA Studio';
    setPendingStage({ jobId, stage, title, cost: stageCost(stage) });
  };

  const [localAddedArtists, setLocalAddedArtists] = useState<Artist[]>([]);
  const [targetScope, setTargetScope] = useState<'studio_crew' | 'existing_artist'>(lockArtist ? 'existing_artist' : 'studio_crew');
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [newCharOpen, setNewCharOpen] = useState(false);
  const [newCharName, setNewCharName] = useState('');
  const [newCharCategory, setNewCharCategory] = useState<'actor' | 'singer' | 'host'>('actor');
  const [creatingChar, setCreatingChar] = useState(false);

  const allArtists = React.useMemo(() => {
    const map = new Map<string, Artist>();
    for (const a of artists) map.set(a.id, a);
    for (const a of localAddedArtists) map.set(a.id, a);
    return Array.from(map.values());
  }, [artists, localAddedArtists]);

  const selectedArtist = allArtists.find((a) => a.id === selectedArtistId) || null;
  const isFaceLocked = Boolean(selectedArtist?.loraPath || jobs.some((j) => j.artistId === selectedArtistId && j.status === 'completed'));
  const isVoiceLocked = Boolean(selectedArtist?.voiceRefUrl || selectedArtist?.voiceCapsulePath);

  useEffect(() => {
    setShowFaceSetup(false);
    setShowVoiceSetup(false);
    if (selectedArtistId) {
      fetchArtistVoiceHistory(selectedArtistId).then(setVoiceHistory).catch(() => setVoiceHistory([]));
    }
  }, [selectedArtistId]);

  const loadJobs = async (artistId?: string) => {
    setLoadingJobs(true);
    try {
      const list = await fetchLoraJobs(artistId || undefined);
      setJobs(list);
    } catch {
      // ignore
    } finally {
      setLoadingJobs(false);
    }
  };

  useEffect(() => {
    if (activeArtistId && artists.some((a) => a.id === activeArtistId)) {
      setSelectedArtistId(activeArtistId);
    } else if (!selectedArtistId && (selectableArtists[0]?.id || artists[0]?.id)) {
      setSelectedArtistId(selectableArtists[0]?.id || artists[0]?.id);
    }
  }, [activeArtistId, artists.length]);

  useEffect(() => {
    if (selectedArtistId) loadJobs(selectedArtistId);
  }, [selectedArtistId]);

  // Auto-poll every 3s while any character job is generating angles asynchronously (eliminates 100s timeout!)
  useEffect(() => {
    const hasGeneratingAngles = jobs.some((j) => (j.status as string) === 'generating_angles');
    if (!hasGeneratingAngles || !selectedArtistId) return;
    const t = window.setInterval(() => {
      loadJobs(selectedArtistId);
    }, 3000);
    return () => window.clearInterval(t);
  }, [jobs, selectedArtistId]);

  const handleCreateStudioCharacter = async () => {
    const clean = newCharName.trim();
    if (!clean) return;
    setCreatingChar(true);
    setErrorMsg(null);
    try {
      const token = localStorage.getItem('domtak_token');
      const res = await fetch('/api/studio/characters', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ name: clean, creatorCategory: newCharCategory })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.character) throw new Error(data?.error || 'Failed to create character');
      const created: Artist = data.character;
      setLocalAddedArtists((prev) => [created, ...prev]);
      setSelectedArtistId(created.id);
      setTriggerToken(clean);
      setNewCharName('');
      setNewCharOpen(false);
      setSuccessMsg(
        ar
          ? `تم إنشاء الشخصية المستقلة «${created.name}» للاستوديو! يمكنك الآن توليد زواياها واستخدامها مع كل فنانيك في المخرج سينا.`
          : `Created independent studio character "${created.name}"! Generate angles now and cast across any project.`
      );
      onArtistUpdated?.();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to create studio character');
    } finally {
      setCreatingChar(false);
    }
  };

  // Keep Character Call Name (triggerToken) permanently pre-filled from saved jobs, loraPath, or localStorage (never blank!)
  useEffect(() => {
    if (!selectedArtistId) return;
    const savedFromJob = jobs.find((j) => j.artistId === selectedArtistId && j.triggerToken)?.triggerToken;
    const artistObj = artists.find((a) => a.id === selectedArtistId);
    const savedFromLora = artistObj?.loraPath
      ? artistObj.loraPath.split('/').pop()?.replace(/\.safetensors$/i, '').split('_')[0] || ''
      : '';
    let savedLocal = '';
    try {
      savedLocal = localStorage.getItem(`domtak_char_trigger_${selectedArtistId}`) || '';
    } catch {}
    const resolved = savedFromJob || savedFromLora || savedLocal;
    if (resolved) {
      setTriggerToken(resolved);
    }
  }, [selectedArtistId, jobs, artists]);

  // 1-second wall-clock ticker while any job is in `training` status (survives refresh & navigating away!)
  useEffect(() => {
    const hasTraining = jobs.some((j) => j.status === 'training');
    if (!hasTraining) return;
    setNowTickMs(Date.now());
    const id = window.setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [jobs]);

  // Live elapsed-seconds ticker whenever any angle/clip/stage is generating
  useEffect(() => {
    if (!liveStatusLabel) {
      setLiveElapsedSec(0);
      return;
    }
    setLiveElapsedSec(0);
    const id = window.setInterval(() => setLiveElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [liveStatusLabel]);

  // Auto-poll any job currently in `training` status every 15s
  useEffect(() => {
    const trainingJobs = jobs.filter((j) => j.status === 'training' && j.trainCallId);
    if (!trainingJobs.length) return;
    const timer = window.setInterval(async () => {
      for (const tj of trainingJobs) {
        try {
          const { modalStatus, job } = await pollLoraTrainStatus(tj.id);
          setJobs((prev) => prev.map((x) => (x.id === job.id ? job : x)));
          if (modalStatus === 'completed') {
            const msg = ar
              ? `🎉 تم تثبيت هوية الشخصية (${job.triggerToken}) بنجاح! جاهزة للاستدعاء باسمها في سينا دايركتور.`
              : `🎉 Character (${job.triggerToken}) locked successfully! Ready to call by name in CINA Director.`;
            setSuccessMsg(msg);
            setCelebrationToken(job.triggerToken);
            window.dispatchEvent(
              new CustomEvent('domtak:notification', {
                detail: {
                  id: `char-done-${job.id}`,
                  title: ar ? `تم تثبيت الشخصية (${job.triggerToken})` : `Character Locked (${job.triggerToken})`,
                  body: msg,
                  createdAt: new Date().toISOString()
                }
              })
            );
            onArtistUpdated();
          }
        } catch {
          // ignore transient poll errors
        }
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [jobs, ar, onArtistUpdated]);

  const handleToggleAngleApprove = async (jobId: string, angleId: string, nextApproved: boolean) => {
    setErrorMsg(null);
    const key = `${jobId}:${angleId}`;
    setBusyAngleKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    try {
      const updated = await approveLoraAngle(jobId, angleId, nextApproved);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update approval');
    } finally {
      setBusyAngleKeys((prev) => prev.filter((k) => k !== key));
    }
  };

  const handleApproveAllAngles = async (jobId: string) => {
    setErrorMsg(null);
    setBusyJobId(jobId);
    setBusyStage('approve_all');
    try {
      const updated = await approveAllLoraAngles(jobId);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      setSuccessMsg(
        ar
          ? 'تم اعتماد جميع الزوايا! يمكنك الآن الانتقال لتوليد مقاطع الحركة أو تثبيت الشخصية مباشرة.'
          : 'All angles approved! You can now generate motion clips or proceed to character training.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to approve angles');
    } finally {
      setBusyJobId(null);
      setBusyStage(null);
      setLiveStatusLabel(null);
    }
  };

  const handleRegenerateAngle = async (jobId: string, angleId: string, note = '') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const targetLabel = redoTarget?.label || angleId;
    const key = `${jobId}:${angleId}`;
    setRedoTarget(null);
    setRedoNote('');
    setBusyAngleKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setLiveStatusLabel(ar ? `جاري إعادة توليد زاوية «${targetLabel}» على السيرفر...` : `Regenerating "${targetLabel}" on GPU...`);
    try {
      const updated = await regenerateLoraAngle(jobId, angleId, note);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      setSuccessMsg(
        ar
          ? 'تم إعادة توليد الزاوية حسب ملاحظتك (مع الاحتفاظ بكل الزوايا المعتمدة سابقاً)! راجعها واضغط موافق إذا أعجبتك.'
          : 'Angle regenerated with your correction (all previously approved angles stayed locked)! Review and click Approve.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Angle regeneration failed');
    } finally {
      setBusyAngleKeys((prev) => prev.filter((k) => k !== key));
      setLiveStatusLabel(null);
    }
  };

  const handleRegenerateMotionClip = async (jobId: string, clipId: string, note = '') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const targetLabel = redoTarget?.label || clipId;
    const key = `${jobId}:${clipId}`;
    setRedoTarget(null);
    setRedoNote('');
    setBusyClipKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setLiveStatusLabel(ar ? `جاري إعادة توليد فيديو «${targetLabel}» على السيرفر...` : `Regenerating motion clip "${targetLabel}" on GPU...`);
    try {
      const updated = await regenerateLoraMotionClip(jobId, clipId, note);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      setSuccessMsg(
        ar ? 'تم إعادة توليد مقطع الحركة بنسخة جديدة كاملة الوجه!' : 'Motion clip regenerated with full uncropped framing!'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Motion clip regeneration failed');
    } finally {
      setBusyClipKeys((prev) => prev.filter((k) => k !== key));
      setLiveStatusLabel(null);
    }
  };

  const handleManualPollTrain = async (jobId: string) => {
    setErrorMsg(null);
    setBusyJobId(jobId);
    setBusyStage('poll');
    try {
      const { modalStatus, job } = await pollLoraTrainStatus(jobId);
      setJobs((prev) => prev.map((j) => (j.id === job.id ? job : j)));
      if (modalStatus === 'completed') {
        const msg = ar
          ? `🎉 تم تثبيت هوية الشخصية (${job.triggerToken}) بنجاح! جاهزة للاستدعاء باسمها في سينا دايركتور.`
          : `🎉 Character (${job.triggerToken}) locked successfully!`;
        setSuccessMsg(msg);
        setCelebrationToken(job.triggerToken);
        window.dispatchEvent(
          new CustomEvent('domtak:notification', {
            detail: {
              id: `char-done-${job.id}`,
              title: ar ? `تم تثبيت الشخصية (${job.triggerToken})` : `Character Locked (${job.triggerToken})`,
              body: msg,
              createdAt: new Date().toISOString()
            }
          })
        );
        onArtistUpdated();
      } else if (modalStatus === 'failed') {
        setErrorMsg(job.errorMessage || (ar ? 'توقف التدريب بخطأ.' : 'Training failed.'));
      } else {
        setSuccessMsg(ar ? 'التدريب ما زال جارياً على السيرفر — يرجى الانتظار...' : 'Training is still running on GPU...');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to check training status');
    } finally {
      setBusyJobId(null);
      setBusyStage(null);
      setLiveStatusLabel(null);
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (targetScope === 'existing_artist' && !selectedArtistId) {
      setErrorMsg(ar ? 'اختر فناناً أو شخصية أولاً.' : 'Select an artist or persona first.');
      return;
    }
    if (targetScope === 'studio_crew' && !triggerToken.trim()) {
      setErrorMsg(ar ? 'اكتب اسم الشخصية الجديدة (مثال: حَكم).' : 'Enter the new character name (e.g. Hakam).');
      return;
    }
    if (needsResponsibilityGate && !responsibilityAccepted) {
      setErrorMsg(
        ar
          ? 'يرجى تأكيد المسؤولية القانونية والموافقة على فحص الشخصية عبر IDENTAY.com قبل رفع الصور.'
          : 'Please confirm legal responsibility and IDENTAY.com screening before uploading character photos.'
      );
      return;
    }
    if (mode === 'pro_multi_angle' && photoFiles.length < 6) {
      setErrorMsg(
        ar
          ? 'مسار المحترفين يتطلب 6 صور متعددة الزوايا على الأقل (يُفضل 12–20 صورة).'
          : 'Pro Multi-Angle upload requires at least 6 multi-angle photos (12-20 recommended).'
      );
      return;
    }
    if (mode === 'single_photo_expand' && photoFiles.length < 1) {
      setErrorMsg(ar ? 'يرجى رفع صورة أمامية واضحة للشخصية.' : 'Please upload 1 clean front portrait.');
      return;
    }
    if (mode === 'generate_new' && !prompt.trim()) {
      setErrorMsg(ar ? 'يرجى كتابة وصف تفصيلي للشخصية الجديدة.' : 'Please describe the new character.');
      return;
    }

    setSubmitting(true);
    try {
      let effectiveArtistId = selectedArtistId;
      // Independent Studio Crew Character: create a brand-new Crew/Actor entity under the Studio automatically!
      if (targetScope === 'studio_crew') {
        const token = localStorage.getItem('domtak_token');
        const createRes = await fetch('/api/studio/characters', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            name: triggerToken.trim(),
            creatorCategory: 'actor',
            bio: prompt.trim().slice(0, 300)
          })
        });
        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createData?.character?.id) {
          throw new Error(createData?.error || 'Failed to create studio crew character');
        }
        const createdChar: Artist = createData.character;
        effectiveArtistId = createdChar.id;
        setLocalAddedArtists((prev) => [createdChar, ...prev]);
        setSelectedArtistId(createdChar.id);
        setShowCreateForm(false);
        onArtistUpdated?.();
      }

      const fd = new FormData();
      fd.append('artistId', effectiveArtistId);
      fd.append('mode', mode);
      fd.append('triggerToken', triggerToken.trim());
      fd.append('identifaiAssetId', identifaiAssetId.trim());
      fd.append('prompt', prompt.trim());
      fd.append('rulesAccepted', 'true');
      photoFiles.forEach((f) => fd.append('photos', f));
      clipFiles.forEach((f) => fd.append('clips', f));

      await createLoraJob(fd);
      setPhotoFiles([]);
      setClipFiles([]);
      setIdentifaiAssetId('');
      setPrompt('');
      setSuccessMsg(
        targetScope === 'studio_crew'
          ? ar
            ? `تم إنشاء الشخصية الجديدة «${triggerToken.trim()}» ضمن طاقم الاستوديو (Crew) بنجاح! اضغط الآن «توليد الـ 6 زوايا».`
            : `Created new Studio Crew character "${triggerToken.trim()}"! Now click Generate 6 Angles.`
          : ar
            ? 'تم إنشاء ملف تثبيت الشخصية بنجاح! يمكنك الآن تشغيل مراحل التوسيع والحركة والتدريب بالترتيب.'
            : 'Character setup created! You can now run each stage in order.'
      );
      await loadJobs(effectiveArtistId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create job');
    } finally {
      setSubmitting(false);
    }
  };

  const runStage = async (jobId: string, stage: 'angles' | 'motion' | 'train') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyJobId(jobId);
    setBusyStage(stage);
    setLiveStatusLabel(
      stage === 'angles'
        ? ar
          ? 'جاري توليد الـ 6 زوايا على السيرفر...'
          : 'Generating 6 studio angles on GPU...'
        : stage === 'motion'
        ? ar
          ? 'جاري توليد الـ 4 مقاطع حركة على السيرفر...'
          : 'Generating 4 motion clips on GPU...'
        : ar
        ? 'جاري إرسال الشخصية للتدريب النهائي...'
        : 'Dispatching character training to GPU...'
    );
    try {
      if (stage === 'angles') {
        await triggerLoraAngles(jobId);
        setSuccessMsg(
          ar
            ? 'بدأ توليد الـ 6 زوايا في الخلفية! ستظهر كل صورة تلقائياً أول بأول خلال ثوانٍ.'
            : 'Generating 6 studio angles in the background! Each photo will appear live automatically.'
        );
      } else if (stage === 'motion') {
        await triggerLoraMotion(jobId);
        setSuccessMsg(
          ar
            ? 'تم توليد 4 مقاطع فيديو حركة (49 إطار) لتثبيت الملامح أثناء المشي والتعبير.'
            : '4 short 49-frame motion clips generated to lock facial identity during movement.'
        );
      } else if (stage === 'train') {
        await triggerLoraTrain(jobId);
        setSuccessMsg(
          ar
            ? 'تم إرسال الشخصية للتدريب والتثبيت على سينا ستوديو! سيستمر التحديث تلقائياً كل 15 ثانية حتى اكتمال التثبيت.'
            : 'Character sent for training on CINA Studio! Status will auto-update every 15 seconds until complete.'
        );
      }
      await loadJobs(selectedArtistId);
      await refreshPricing();
      emitCreditsUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pipeline stage failed');
      await loadJobs(selectedArtistId);
    } finally {
      setBusyJobId(null);
      setBusyStage(null);
      setLiveStatusLabel(null);
    }
  };

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const handleDelete = (jobId: string) => {
    setConfirmDelete({
      title: ar ? 'تأكيد حذف مشروع الشخصية' : 'Confirm Delete',
      message: ar
        ? 'هل أنت متأكد أنك تريد حذف هذه المسودة؟ لا يمكن التراجع عن الحذف.'
        : 'Are you sure you want to delete this draft? This action cannot be undone.',
      onConfirm: async () => {
        await deleteLoraJob(jobId);
        await loadJobs(selectedArtistId);
      }
    });
  };

  const handleUploadVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setVoiceError(null);
    setVoiceSuccess(null);
    if (!selectedArtistId) {
      setVoiceError(ar ? 'اختر شخصية أولاً.' : 'Select a character first.');
      return;
    }
    if (!voiceRulesAccepted) {
      setVoiceError(
        ar
          ? 'يرجى تأكيد المسؤولية القانونية والموافقة على فحص الصوت عبر IDENTAY.com.'
          : 'Please confirm legal responsibility and IDENTAY.com voice screening first.'
      );
      return;
    }
    if (!voiceFile) {
      setVoiceError(ar ? 'يرجى اختيار ملف صوتي (1–5 دقائق).' : 'Please select a voice audio file (1–5 min).');
      return;
    }
    setVoiceUploading(true);
    try {
      const fd = new FormData();
      fd.append('voice', voiceFile);
      fd.append('dialect', voiceDialect);
      fd.append('rulesAccepted', 'true');
      await uploadArtistVoiceProfile(selectedArtistId, fd);
      setVoiceFile(null);
      setShowVoiceSetup(false);
      setVoiceSuccess(
        ar
          ? 'تم تثبيت صوت الشخصية وربطه ببطاقتها بنجاح! اكتب أي جملة أدناه لتجربته فوراً.'
          : 'Character voice locked & linked! Type any line below to test it right away.'
      );
      onArtistUpdated();
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice lock failed');
    } finally {
      setVoiceUploading(false);
    }
  };

  const handleSpeakTest = async () => {
    setVoiceError(null);
    setVoiceSuccess(null);
    if (!selectedArtistId || !speakText.trim()) {
      setVoiceError(ar ? 'اكتب الجملة المراد نطقها أولاً.' : 'Enter a line to speak first.');
      return;
    }
    setSpeakingBusy(true);
    try {
      const langId = voiceDialect === 'English' ? 'en' : 'ar';
      const out = await generateArtistVoiceSpeech(selectedArtistId, speakText.trim(), langId, speakEmotion);
      setGeneratedSpeech({ audioUrl: out.audioUrl, audioModalPath: out.audioModalPath });
      setGeneratedTalkingVideo(null);
      fetchArtistVoiceHistory(selectedArtistId).then(setVoiceHistory).catch(() => {});
      setVoiceSuccess(
        ar
          ? 'تم توليد الصوت بصوت الشخصية! اسمعه الآن أو اضغط «توليد فيديو ناطق» لربطه مع شكل الشخصية.'
          : 'Voice line generated! Play it below or click Generate Talking Video to sync with the character.'
      );
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Speech generation failed');
    } finally {
      setSpeakingBusy(false);
    }
  };

  const handleStartMicRecord = async () => {
    setVoiceError(null);
    setVoiceSuccess(null);
    if (!selectedArtistId) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(micChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size < 500) return;
        setMicUploading(true);
        try {
          const out = await uploadArtistLiveMicAudio(selectedArtistId, blob, `mic_${Date.now()}.webm`);
          setGeneratedSpeech({ audioUrl: out.audioUrl, audioModalPath: out.audioModalPath });
          setGeneratedTalkingVideo(null);
          fetchArtistVoiceHistory(selectedArtistId).then(setVoiceHistory).catch(() => {});
          setVoiceSuccess(
            ar
              ? 'تم تسجيل وتنقية صوتك بقواعد سينا! اسمعه الآن واضغط «توليد فيديو ناطق» ليحكي فيه شكل الشخصية.'
              : 'Live voice recorded & cleaned with CINA audio rules! Click Generate Talking Video below.'
          );
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Mic upload failed');
        } finally {
          setMicUploading(false);
        }
      };
      micRecorderRef.current = mr;
      mr.start();
      setIsRecordingMic(true);
    } catch {
      setVoiceError(ar ? 'تعذّر الوصول للمايكروفون — يرجى السماح بصلاحية المايكروفون في المتصفح.' : 'Microphone permission denied.');
    }
  };

  const handleStopMicRecord = () => {
    if (micRecorderRef.current && micRecorderRef.current.state !== 'inactive') {
      micRecorderRef.current.stop();
    }
    setIsRecordingMic(false);
  };

  const handleSaveVaultRename = async (itemId: string) => {
    const clean = editingVaultTitle.trim();
    setEditingVaultId(null);
    if (!selectedArtistId || !clean) return;
    try {
      const updated = await renameArtistVoiceHistoryItem(selectedArtistId, itemId, clean);
      setVoiceHistory((prev) => prev.map((x) => (x.id === itemId ? { ...x, title: updated.title } : x)));
    } catch {
      // ignore
    }
  };

  const handleDeleteVaultItem = (itemId: string) => {
    if (!selectedArtistId) return;
    const item = voiceHistory.find((x) => x.id === itemId);
    setConfirmDelete({
      title: ar ? 'تأكيد الحذف من المكتبة' : 'Confirm Delete from Vault',
      message: ar
        ? `هل أنت متأكد من حذف «${item?.title || 'هذا المقطع'}» نهائياً من المكتبة؟`
        : `Are you sure you want to permanently delete "${item?.title || 'this item'}"?`,
      onConfirm: async () => {
        try {
          await deleteArtistVoiceHistoryItem(selectedArtistId, itemId);
          setVoiceHistory((prev) => prev.filter((x) => x.id !== itemId));
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Delete failed');
        }
      }
    });
  };

  const handleTogglePromoteVaultItem = async (item: CharacterVaultItem) => {
    if (!selectedArtistId) return;
    const next = !item.promotedToCina;
    try {
      await togglePromoteVaultItemToCina(selectedArtistId, item.id, next);
      setVoiceHistory((prev) => prev.map((x) => (x.id === item.id ? { ...x, promotedToCina: next } : x)));
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleTalkingVideo = async () => {
    if (!selectedArtistId || !generatedSpeech?.audioModalPath) return;
    setVoiceError(null);
    setVoiceSuccess(null);
    setTalkingVideoBusy(true);
    try {
      const out = await generateArtistTalkingVideo(selectedArtistId, generatedSpeech.audioModalPath, talkingScenePrompt.trim());
      setGeneratedTalkingVideo(out.videoUrl);
      fetchArtistVoiceHistory(selectedArtistId).then(setVoiceHistory).catch(() => {});
      setVoiceSuccess(
        ar ? 'تم توليد الفيديو الناطق بصورة وصوت الشخصية بنجاح!' : 'Talking video rendered with locked character face & voice!'
      );
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Talking video failed');
    } finally {
      setTalkingVideoBusy(false);
    }
  };

  const statusLabel = (s: CharacterLoraJob['status']) => {
    const map: Record<CharacterLoraJob['status'], { ar: string; en: string; cls: string }> = {
      draft: { ar: '1. مسودة — جاهز لتوليد الزوايا', en: '1. Draft — Ready for Angles', cls: 'bg-zinc-800 text-zinc-300 border-zinc-700' },
      angles_ready: { ar: '2. الزوايا جاهزة — راجعها واضغط موافق أو إعادة', en: '2. Angles Ready — Review & Approve', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
      angles_approved: { ar: '2. تم اعتماد الزوايا — جاهز لمقاطع الحركة', en: '2. Angles Approved — Ready for Motion', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
      motion_ready: { ar: '3. الزوايا + الحركة جاهزة للتثبيت', en: '3. Angles + Motion Ready to Lock', cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
      training: { ar: '4. جاري تدريب وتثبيت الشخصية...', en: '4. Training Character Identity...', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
      completed: { ar: 'مثبّت وجاهز للاستدعاء بالاسم', en: 'Locked & Ready to Call by Name', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
      failed: { ar: 'توقف بخطأ — أعد المحاولة', en: 'Failed — Retry', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' }
    };
    return map[s] || map.draft;
  };

  return (
    <div className="space-y-6">
      {/* Animated Character Lock Celebration Banner */}
      {celebrationToken && (
        <div className="rounded-2xl bg-gradient-to-r from-emerald-600/25 via-violet-600/20 to-cyan-600/25 border border-emerald-400/50 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl animate-bounce">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <div className="text-sm font-extrabold text-white">
                {ar ? `تم تثبيت هوية الشخصية «${celebrationToken}» بنجاح!` : `Character "${celebrationToken}" Locked Successfully!`}
              </div>
              <div className="text-xs text-emerald-200">
                {ar
                  ? 'يمكنك الآن استدعاؤها باسمها مباشرة داخل سينا دايركتور لإنتاج الأغاني والفيديوهات.'
                  : 'You can now call this character by name directly in CINA Director.'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCelebrationToken(null)}
            className="px-3 py-1.5 rounded-lg bg-zinc-950/70 hover:bg-zinc-900 border border-zinc-700 text-xs font-bold text-white cursor-pointer"
          >
            {ar ? 'تمام ✓' : 'Got it ✓'}
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold text-violet-400 uppercase tracking-wider flex-wrap">
            <Fingerprint className="w-4 h-4" />
            <span>{ar ? 'هوية الشخصية — سينا ستوديو • IDENTAY.com' : 'IDENTAY.com Character Identity — CINA Studio'}</span>
            <DomTakPricePill credits={prices.character_lora_train ?? 500} lang={lang} />
          </div>
          <h2 className="text-xl md:text-2xl font-extrabold text-white mt-1">
            {ar
              ? 'ثبّت شخصيتك على سينا ستوديو ونادِها باسمها في أي وقت'
              : 'Lock Your Character on CINA Studio & Call It By Name Anytime'}
          </h2>
          <p className="text-xs md:text-sm text-zinc-300 mt-1 max-w-3xl">
            {ar
              ? 'صورة واحدة لا تكفي لتثبيت شخصية سينمائية. يتم حفظ هوية واسم الشخصية عندك وتجهيزها على سينا ستوديو (زوايا متعددة + مقاطع حركة) لتستدعيها باسمها فقط داخل سينا دايركتور.'
              : 'A single photo is never enough for cinematic consistency. Your Character Identity and Name are saved in your account and prepared on CINA Studio (multi-angle + motion clips) so you simply call it by name inside CINA Director.'}
          </p>
        </div>

        {/* Artist Selector */}
        <div className="w-full lg:w-72 shrink-0 space-y-1.5">
          <label className="text-[11px] font-bold text-zinc-300 uppercase">
            {ar ? 'اختر الفنان / الشخصية' : 'Target Artist / Persona'}
          </label>
          {lockArtist && selectedArtist ? (
            <div className="px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-cyan-500/40 text-xs font-extrabold text-white flex items-center justify-between gap-2">
              <span>{selectedArtist.name}</span>
              <span className="text-[11px] font-normal text-zinc-400">{selectedArtist.handle}</span>
            </div>
          ) : (
            <DomTakSelect
              value={selectedArtistId}
              onChange={setSelectedArtistId}
              searchable
              searchPlaceholder={ar ? 'ابحث عن فنان...' : 'Search artist...'}
              options={(selectableArtists.length ? [...localAddedArtists, ...selectableArtists.filter((a) => !localAddedArtists.some((l) => l.id === a.id))] : allArtists).map((a) => ({
                value: a.id,
                label: `${a.name} (${a.handle})${a.loraPath ? (ar ? ' — مثبّت' : ' — Locked') : ''}`,
                keywords: `${a.name} ${a.handle} ${a.genre}`
              }))}
            />
          )}
          <button
            type="button"
            onClick={() => setNewCharOpen((v) => !v)}
            className="w-full py-2 px-3 rounded-xl bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/40 text-violet-200 text-xs font-bold cursor-pointer transition inline-flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {ar ? '+ شخصية / ممثل جديد للاستوديو (مستقل)' : '+ New Independent Studio Character / Actor'}
          </button>
          {newCharOpen && (
            <div className="rounded-xl bg-zinc-950 border border-violet-500/40 p-3 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newCharName}
                  onChange={(e) => setNewCharName(e.target.value)}
                  placeholder={ar ? 'اسم الشخصية (مثال: حَكم)' : 'Character name (e.g. Hakam)'}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                />
                <DomTakVoiceMicButton value={newCharName} onChange={setNewCharName} lang={lang} />
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'actor', ar: 'ممثل للاستوديو', en: 'Studio Actor' },
                    { id: 'singer', ar: 'فنان جديد', en: 'New Artist' },
                    { id: 'host', ar: 'مذيع / ضيف', en: 'Host / Guest' }
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setNewCharCategory(r.id)}
                    className={`flex-1 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition ${
                      newCharCategory === r.id
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {ar ? r.ar : r.en}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={creatingChar || !newCharName.trim()}
                onClick={handleCreateStudioCharacter}
                className="w-full py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                {creatingChar ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                {ar ? 'حفظ وإنشاء الشخصية' : 'Create Character'}
              </button>
            </div>
          )}
          {(selectedArtist?.loraPath || jobs.some((j) => j.status === 'completed')) && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-extrabold text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {ar
                ? `شخصية ${selectedArtist?.name || ''} مثبّتة وجاهزة — يمكنك استدعاؤها باسمها مباشرة في المخرج سينا!`
                : `${selectedArtist?.name || 'Character'} is Locked & Ready — call by name anytime in CINA Director!`}
            </div>
          )}
        </div>
      </div>

      {/* 3 Entry Path Selector Cards & Creation Form — Collapsed automatically once Character Face is Locked! */}
      {isFaceLocked && !showFaceSetup ? (
        <div className="rounded-2xl bg-zinc-900/80 border border-emerald-500/35 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-extrabold text-white">
                  {ar ? 'هوية الشخصية مثبّتة ومقفولة' : 'Character Identity Locked'}
                </span>
                {triggerToken && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-zinc-950 border border-emerald-500/40 font-mono text-xs font-extrabold text-emerald-300">
                    {triggerToken}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                {ar
                  ? 'تم اعتماد الإقرار وتثبيت شكل الشخصية بالكامل. يمكنك استدعاؤها باسمها مباشرة في سينا دايركتور أو اختبار صوتها أدناه.'
                  : 'Agreement accepted and character identity locked. Call it by name in CINA Director or test its voice below.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setResponsibilityAccepted(false);
              setShowFaceSetup(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-200 transition cursor-pointer"
          >
            {ar ? 'إعادة بناء / تعديل الشخصية من جديد' : 'Rebuild / Re-train Character'}
          </button>
        </div>
      ) : (
      <>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setMode('pro_multi_angle')}
          className={`text-start rounded-2xl p-5 border transition cursor-pointer ${
            mode === 'pro_multi_angle'
              ? 'bg-violet-600/15 border-violet-500 ring-1 ring-violet-500/40'
              : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="w-10 h-10 rounded-xl bg-violet-500/20 text-violet-300 flex items-center justify-center">
              <Images className="w-5 h-5" />
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300">
              {ar ? 'مسار 1 — للمحترفين' : 'Path 1 — Pro'}
            </span>
          </div>
          <h3 className="font-bold text-white text-sm">
            {ar ? 'عندي صور الشخصية من كل الزوايا' : 'Upload Multi-Angle Dataset'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            {ar
              ? 'ارفع 12–20 صورة للشخصية (أمامي، جانبي، 3/4، تعابير، جسم كامل) + اختيارياً 2–4 فيديوهات قصيرة جاهزة.'
              : 'Upload 12–20 multi-angle character photos (front, 3/4, profile, full-body) + optional 2–4 short motion clips.'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode('single_photo_expand')}
          className={`text-start rounded-2xl p-5 border transition cursor-pointer ${
            mode === 'single_photo_expand'
              ? 'bg-cyan-600/15 border-cyan-500 ring-1 ring-cyan-500/40'
              : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="w-10 h-10 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300">
              {ar ? 'مسار 2 — موصى به' : 'Path 2 — Recommended'}
            </span>
          </div>
          <h3 className="font-bold text-white text-sm">
            {ar ? 'عندي صور مرجعية (1–10 صور) ← توليد كل الزوايا تلقائياً' : 'Reference Photos (1–10) -> Auto Multi-Angle Sheet'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            {ar
              ? 'ارفع من 1 إلى 10 صور مرجعية للشخصية (أي زوايا متوفرة)؛ السيستم يفهم تفاصيلها وستايلها تلقائياً ويولّد لك كل الـ 6 زوايا لتوافق عليها أو تعيدها قبل التدريب.'
              : 'Upload 1–10 reference photos (any angles you have); our engine learns the character & consistent look automatically and generates all 6 studio angles for your approval.'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode('generate_new')}
          className={`text-start rounded-2xl p-5 border transition cursor-pointer ${
            mode === 'generate_new'
              ? 'bg-fuchsia-600/15 border-fuchsia-500 ring-1 ring-fuchsia-500/40'
              : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="w-10 h-10 rounded-xl bg-fuchsia-500/20 text-fuchsia-300 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-500/20 text-fuchsia-300">
              {ar ? 'مسار 3 — شخصية جديدة' : 'Path 3 — From Scratch'}
            </span>
          </div>
          <h3 className="font-bold text-white text-sm">
            {ar ? 'توليد شخصية جديدة من الصفر' : 'Generate Brand-New Character'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            {ar
              ? 'اوصف الشخصية (العمر، الستايل، الملابس) ونولّدها لك، ثم تعتمد الزوايا وندرّبها على سينا ستوديو لتستدعيها باسمها.'
              : 'Describe your character, approve the generated angles, then train it on CINA Studio to call it by name anytime.'}
          </p>
        </button>
      </div>

      {/* Studio Character Gallery FIRST: see all existing Studio/Artist characters cleanly, then click "+ New Character" */}
      {!lockArtist && (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-violet-400" />
              <h3 className="text-sm font-extrabold text-white">
                {ar ? 'شخصيات وفنانو الاستوديو' : 'Studio Characters & Cast Roster'}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-[10px] font-bold text-zinc-300">
                {(selectableArtists.length ? [...localAddedArtists, ...selectableArtists.filter((a) => !localAddedArtists.some((l) => l.id === a.id))] : allArtists).length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm((v) => !v);
                setTargetScope('studio_crew');
                setTriggerToken('');
              }}
              className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {showCreateForm
                ? ar ? 'إخفاء نموذج الإنشاء' : 'Hide Create Form'
                : ar ? '+ إنشاء شخصية جديدة' : '+ Create New Character'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {(selectableArtists.length ? [...localAddedArtists, ...selectableArtists.filter((a) => !localAddedArtists.some((l) => l.id === a.id))] : allArtists).map((a) => {
              const isSel = a.id === selectedArtistId;
              const isCrew = a.id.startsWith('char-') || a.genre === 'Studio Cast';
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setSelectedArtistId(a.id);
                    setShowCreateForm(false);
                  }}
                  className={`text-start rounded-xl p-3 border transition cursor-pointer flex flex-col gap-1.5 ${
                    isSel
                      ? 'bg-violet-600/15 border-violet-500 ring-1 ring-violet-500/40'
                      : 'bg-zinc-950/70 border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-extrabold text-white truncate">{a.name}</span>
                    {a.loraPath && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className={`px-1.5 py-0.5 rounded font-bold ${isCrew ? 'bg-violet-500/15 text-violet-300' : 'bg-zinc-800 text-zinc-400'}`}>
                      {isCrew ? (ar ? 'طاقم الاستوديو' : 'Studio Crew') : (ar ? 'فنان' : 'Artist')}
                    </span>
                    <span className="text-zinc-500 truncate">{a.loraPath ? (ar ? 'مثبّت' : 'Locked') : (ar ? 'مسودة' : 'Draft')}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Creation Form (Collapsible when browsing existing characters so the workspace stays crystal-clean!) */}
      {(showCreateForm || lockArtist || jobs.length === 0) && (
      <form onSubmit={handleCreateJob} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
        {/* Ownership Scope Toggle: Independent Studio Crew Character vs Link to Existing Singer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
          <span className="text-xs font-bold text-zinc-300">
            {ar ? 'تبعية الشخصية الجديدة:' : 'New Character Ownership:'}
          </span>
          <div className="flex items-center gap-1.5 rounded-xl bg-zinc-950 border border-zinc-800 p-1">
            <button
              type="button"
              onClick={() => {
                setTargetScope('studio_crew');
                setTriggerToken('');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                targetScope === 'studio_crew'
                  ? 'bg-violet-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {ar ? 'شخصية مستقلة ضمن طاقم الاستوديو (Crew)' : 'Independent Studio Crew Character'}
            </button>
            <button
              type="button"
              onClick={() => setTargetScope('existing_artist')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                targetScope === 'existing_artist'
                  ? 'bg-violet-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {ar
                ? `ربط بفنان موجود (${selectedArtist?.name || 'اختر من الأعلى'})`
                : `Link to Existing Artist (${selectedArtist?.name || 'Select above'})`}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5">
              {ar ? 'اسم استدعاء الشخصية في سينا دايركتور' : 'Character Call Name (in CINA Director)'}
            </label>
            <input
              type="text"
              value={triggerToken}
              onChange={(e) => {
                const v = e.target.value;
                setTriggerToken(v);
                if (selectedArtistId) {
                  try {
                    localStorage.setItem(`domtak_char_trigger_${selectedArtistId}`, v);
                  } catch {}
                }
              }}
              placeholder={ar ? 'مثال: زيد أو zaid — تناديها بهذا الاسم فقط' : 'e.g. zaid — simply call your character by this name'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>
          {(mode === 'generate_new' || mode === 'single_photo_expand') && (
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {mode === 'generate_new'
                  ? ar
                    ? 'وصف الشخصية الجديدة بالتفصيل'
                    : 'Detailed New Character Description'
                  : ar
                  ? 'ملاحظة مرنة للستايل (اختياري — اتركه فارغاً ليفهم السيستم تلقائياً من الصور)'
                  : 'Flexible Style Note (Optional — leave blank to infer automatically from photos)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    mode === 'generate_new'
                      ? ar
                        ? 'شاب عربي في الثلاثين، لحية خفيفة مرتبة، جاكيت عصري داكن، إضاءة استوديو سينمائية...'
                        : 'Charismatic 30yo Arab male artist, short neat beard, modern dark jacket, studio lighting...'
                      : ar
                      ? 'مثال اختياري: حافظ على نفس غطاء الرأس والنظارة، ونوّع ألوان اللبس...'
                      : 'Optional: e.g. keep signature headwear & eyewear, vary outfit colors...'
                  }
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-fuchsia-500"
                />
                <DomTakVoiceMicButton value={prompt} onChange={setPrompt} lang={lang} size="md" />
              </div>
            </div>
          )}
        </div>

        {/* File Uploads based on Path */}
        {mode !== 'generate_new' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4 text-cyan-400" />
                  {mode === 'pro_multi_angle'
                    ? ar
                      ? 'رفع صور الزوايا المتعددة (6–24 صورة)'
                      : 'Upload Multi-Angle Photos (6–24 images)'
                    : ar
                    ? 'رفع صور مرجعية للشخصية (1–10 صور — أي زوايا متوفرة)'
                    : 'Upload Reference Photos (1–10 images — any available angles)'}
                </span>
                <span className="text-[11px] font-semibold text-cyan-300">
                  {photoFiles.length} {ar ? 'ملف' : 'files'}
                </span>
              </div>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  setPhotoFiles(mode === 'single_photo_expand' ? picked.slice(0, 10) : picked.slice(0, 24));
                }}
                className="block w-full text-xs text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-violet-600 file:text-white hover:file:bg-violet-500 cursor-pointer"
              />
            </div>

            {mode === 'pro_multi_angle' && (
              <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Film className="w-4 h-4 text-violet-400" />
                    {ar ? 'فيديوهات حركة قصيرة 2–3 ثواني (اختياري)' : 'Short Motion Clips 2–3s (Optional)'}
                  </span>
                  <span className="text-[11px] font-semibold text-violet-300">
                    {clipFiles.length} {ar ? 'فيديو' : 'clips'}
                  </span>
                </div>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  multiple
                  onChange={(e) => setClipFiles(Array.from(e.target.files || []))}
                  className="block w-full text-xs text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-zinc-800 file:text-zinc-200 hover:file:bg-zinc-700 cursor-pointer"
                />
              </div>
            )}
          </div>
        )}

        {/* Legal Responsibility & IDENTAY Screening Gate (Conditional by Path) */}
        {mode === 'generate_new' ? (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex items-start gap-3">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-200 leading-relaxed">
              <div className="font-bold text-emerald-300 mb-0.5">
                {ar ? 'شخصية مبتكرة من الصفر بالذكاء الاصطناعي — أنت حر بالكامل' : 'Brand-New AI Character — Full Creative Freedom'}
              </div>
              {ar
                ? 'بما أنك تبتكر شخصية جديدة من الصفر، لا تحتاج لرفع تفويض طرف ثالث. سنولّد لك 6 زوايا لتراجعها وتوافق عليها أو تعيد توليد أي زاوية قبل التثبيت.'
                : 'Since you are creating an original AI character from scratch, no third-party likeness notice is needed. We will generate 6 studio angles for your review and approval before locking.'}
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <ShieldCheck className="w-4 h-4" />
                {ar
                  ? 'إقرار المسؤولية القانونية وفحص IDENTAY.com (إلزامي عند رفع صور شخصية)'
                  : 'Legal Responsibility & IDENTAY.com Screening (Required for Uploaded Photos)'}
              </div>
              <a
                href="https://identay.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-bold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {ar ? 'توثيق عبر IDENTAY.com' : 'Verify on IDENTAY.com'}
              </a>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-zinc-100 cursor-pointer bg-zinc-950/60 border border-amber-500/25 rounded-xl p-3">
              <input
                type="checkbox"
                checked={responsibilityAccepted}
                onChange={(e) => setResponsibilityAccepted(e.target.checked)}
                className="mt-0.5 rounded border-amber-500/60 bg-zinc-900 text-violet-600"
              />
              <span className="leading-relaxed">
                {ar
                  ? 'أقرّ بأن رفع وتدريب هذه الشخصية يقع على مسؤوليتي القانونية الكاملة، وأوافق على ربطها وفحصها عبر IDENTAY.com للتأكد من أنها ليست شخصية مشهورة أو عامة أو مسجلة مسبقاً لطرف آخر.'
                  : 'I take full legal responsibility for uploading and training this character, and agree to screening via IDENTAY.com to verify it is not a celebrity, public figure, or already registered to another owner.'}
              </span>
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  {ar
                    ? 'رقم شهادة IDENTAY.com (اختياري الآن — يُربط تلقائياً عند التفعيل)'
                    : 'IDENTAY.com Certificate ID (Optional for now — auto-screened when linked)'}
                </label>
                <input
                  type="text"
                  value={identifaiAssetId}
                  onChange={(e) => setIdentifaiAssetId(e.target.value)}
                  placeholder="IDTY-CHAR-2026-XXXXXX"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
                />
              </div>
              <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={ruleLighting}
                  onChange={(e) => setRuleLighting(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-violet-600"
                />
                <span>
                  {ar
                    ? 'إضاءة واضحة، وجه مكشوف بدون نظارات شمسية أو علامات مائية.'
                    : 'Clear lighting, unobstructed face, zero watermarks.'}
                </span>
              </label>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-zinc-400">
            {ar
              ? 'ملاحظة: إنشاء الملف مجاني تماماً؛ لا يتم خصم أي كريدت إلا عند موافقتك وتأكيدك على المراحل أدناه.'
              : 'Note: Creating a draft profile is free; credits are only deducted after you confirm each stage below.'}
          </div>
          <div className="flex items-center gap-2">
            {isFaceLocked && (
              <button
                type="button"
                onClick={() => setShowFaceSetup(false)}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition cursor-pointer"
              >
                {ar ? 'إغلاق' : 'Close'}
              </button>
            )}
            <button
              type="submit"
              disabled={submitting || !canCreate}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
              <span>{ar ? 'إنشاء ملف تثبيت الشخصية' : 'Create Character Identity'}</span>
              <DomTakPricePill credits={0} lang={lang} />
            </button>
          </div>
        </div>
      </form>
      )}
      </>
      )}

      {/* Active & Past Jobs Pipeline Tracker */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-violet-400" />
            {ar ? 'مكتبة شخصياتي المثبّتة في سينا ستوديو' : 'My CINA Studio Characters'}
          </h3>
          {loadingJobs && <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />}
        </div>

        {jobs.length === 0 ? (
          <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
            {ar
              ? 'لا توجد شخصيات مثبّتة لهذا الفنان بعد. اختر أحد المسارات الثلاثة أعلاه للبدء.'
              : 'No trained characters yet for this artist. Choose one of the 3 paths above to start.'}
          </div>
        ) : (
          <div className="space-y-4">
            {jobs.map((job) => {
              const st = statusLabel(job.status);
              const isBusy = busyJobId === job.id;
              const approvedCount = job.angleSheet.filter((a) => a.approved).length;
              const totalAngles = job.angleSheet.length;
              const anglesReadyForNext = approvedCount >= 4;
              const stepIdx =
                job.status === 'completed'
                  ? 4
                  : job.status === 'training'
                  ? 3.5
                  : job.status === 'motion_ready'
                  ? 3
                  : anglesReadyForNext || job.status === 'angles_approved'
                  ? 2.5
                  : totalAngles > 0
                  ? 2
                  : 1;

              return (
                <div key={job.id} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs font-bold text-violet-300">
                        {job.triggerToken}
                      </span>
                      {job.identifaiAssetId ? (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 font-mono text-[11px] font-bold text-amber-300">
                          IDENTAY: {job.identifaiAssetId}
                        </span>
                      ) : job.mode !== 'generate_new' ? (
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] font-semibold text-zinc-300">
                          {ar ? 'فحص IDENTAY: جاهز عند الربط' : 'IDENTAY Check: Queued'}
                        </span>
                      ) : null}
                      <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${st.cls}`}>
                        {ar ? st.ar : st.en}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(job.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      title={ar ? 'حذف المسودة' : 'Delete Job'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* 4-Step Pipeline Progress Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    {[
                      { n: 1, ar: '1. المصدر / الوصف', en: '1. Source / Prompt', done: stepIdx >= 1 },
                      { n: 2, ar: '2. الزوايا والموافقة', en: '2. Angles & Approval', done: stepIdx >= 2.5, active: stepIdx === 2 },
                      { n: 3, ar: '3. مقاطع الحركة', en: '3. Motion Clips', done: stepIdx >= 3 },
                      { n: 4, ar: '4. تثبيت الشخصية', en: '4. Lock Identity', done: stepIdx >= 4, active: stepIdx === 3.5 }
                    ].map((step) => (
                      <div
                        key={step.n}
                        className={`px-3 py-2 rounded-xl border font-bold flex items-center gap-2 ${
                          step.done
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : step.active
                            ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                            : 'bg-zinc-950/60 border-zinc-800 text-zinc-500'
                        }`}
                      >
                        <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${step.done ? 'text-emerald-400' : 'opacity-30'}`} />
                        <span className="truncate">{ar ? step.ar : step.en}</span>
                      </div>
                    ))}
                  </div>

                  {/* Live Async Generating Angles Banner (streams 1/6 -> 6/6 with ZERO timeout!) */}
                  {(job.status as string) === 'generating_angles' && (
                    <div className="rounded-xl bg-violet-600/20 border border-violet-500/50 px-4 py-3 flex items-center justify-between gap-3 animate-pulse">
                      <div className="flex items-center gap-2.5 text-xs font-extrabold text-violet-200">
                        <Loader2 className="w-4 h-4 animate-spin text-violet-300 shrink-0" />
                        <span>
                          {ar
                            ? `جاري توليد زوايا الشخصية بالخلفية (${job.angleSheet.length} / 6)... تظهر كل صورة تلقائياً فور جاهزيتها`
                            : `Generating character studio angles in background (${job.angleSheet.length} / 6)...`}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-zinc-950/80 border border-violet-500/40 font-mono text-[11px] font-bold text-violet-200 shrink-0">
                        {job.angleSheet.length}/6
                      </span>
                    </div>
                  )}

                  {/* Live Generating Progress Banner (Always visible with elapsed seconds!) */}
                  {(isBusy || busyAngleKeys.some((k) => k.startsWith(`${job.id}:`)) || busyClipKeys.some((k) => k.startsWith(`${job.id}:`))) && liveStatusLabel && (
                    <div className="rounded-xl bg-violet-600/20 border border-violet-500/50 px-4 py-3 flex items-center justify-between gap-3 animate-pulse">
                      <div className="flex items-center gap-2.5 text-xs font-extrabold text-violet-200">
                        <Loader2 className="w-4 h-4 animate-spin text-violet-300 shrink-0" />
                        <span>{liveStatusLabel}</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-zinc-950/80 border border-violet-500/40 font-mono text-[11px] font-bold text-violet-200 shrink-0">
                        {liveElapsedSec}s
                      </span>
                    </div>
                  )}

                  {/* Source Photos Preview (if no angle sheet yet) */}
                  {job.angleSheet.length === 0 && job.sourcePhotos.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-zinc-400">
                        {ar ? `الصورة المصدرية المرفوعة (${job.sourcePhotos.length})` : `Uploaded Source Portrait (${job.sourcePhotos.length})`}
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {job.sourcePhotos.map((img, i) => (
                          <div key={i} className="aspect-square rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800">
                            <img src={img.url} alt="" className="w-full h-full object-cover" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Interactive Multi-Angle Sheet with Per-Angle Approve + Re-roll */}
                  {job.angleSheet.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-zinc-200 flex items-center gap-2">
                          <span>
                            {ar
                              ? `مراجعة زوايا الشخصية — معتمد ${approvedCount} من ${totalAngles}`
                              : `Character Angle Review — Approved ${approvedCount} of ${totalAngles}`}
                          </span>
                          {!anglesReadyForNext && (
                            <span className="text-[11px] font-normal text-amber-300">
                              {ar ? '(اعتمد 4 زوايا على الأقل للمتابعة)' : '(Approve at least 4 angles to continue)'}
                            </span>
                          )}
                        </div>
                        {approvedCount < totalAngles && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleApproveAllAngles(job.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold transition cursor-pointer disabled:opacity-40"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {ar ? 'اعتماد جميع الزوايا' : 'Approve All Angles'}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        {job.angleSheet.map((img) => {
                          const angleKey = `${job.id}:${img.id}`;
                          const angleBusy = busyAngleKeys.includes(angleKey) || (isBusy && busyStage === 'angles');
                          return (
                            <div
                              key={img.id}
                              className={`rounded-xl overflow-hidden bg-zinc-950 border transition flex flex-col ${
                                img.approved ? 'border-emerald-500/60 ring-1 ring-emerald-500/30' : 'border-zinc-800'
                              }`}
                            >
                              <div
                                className="aspect-square relative bg-zinc-950 cursor-zoom-in"
                                onClick={() => img.url && setPreviewImage({ url: img.url, label: ar ? img.labelAr || img.label : img.label })}
                                title={ar ? 'اضغط لتكبير الصورة بالكامل' : 'Click to inspect full image'}
                              >
                                {img.url ? (
                                  <img src={img.url} alt={img.label} className="w-full h-full object-contain bg-zinc-950" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-zinc-600 text-[11px]">—</div>
                                )}
                                {angleBusy && (
                                  <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-1.5 px-2 text-center">
                                    <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
                                    <span className="text-[10px] font-bold text-violet-200">
                                      {ar ? `جاري التوليد... ${liveElapsedSec}ث` : `Generating... ${liveElapsedSec}s`}
                                    </span>
                                  </div>
                                )}
                                <div className="absolute bottom-0 inset-x-0 bg-black/75 px-2 py-1 text-[10px] font-semibold text-white truncate">
                                  {ar ? img.labelAr || img.label : img.label}
                                </div>
                              </div>
                              <div className="p-1.5 grid grid-cols-2 gap-1 bg-zinc-900/90">
                                <button
                                  type="button"
                                  disabled={angleBusy || isBusy}
                                  onClick={() => handleToggleAngleApprove(job.id, img.id, !img.approved)}
                                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] font-bold transition cursor-pointer disabled:opacity-40 ${
                                    img.approved
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-zinc-800 hover:bg-emerald-600/30 text-zinc-200 border border-zinc-700'
                                  }`}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{ar ? (img.approved ? 'معتمد' : 'مستبعد') : img.approved ? 'Included' : 'Excluded'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={angleBusy || isBusy}
                                  onClick={() => {
                                    setRedoTarget({
                                      jobId: job.id,
                                      angleId: img.id,
                                      label: ar ? img.labelAr || img.label : img.label
                                    });
                                    setRedoNote('');
                                  }}
                                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-[10px] font-bold transition cursor-pointer disabled:opacity-40"
                                  title={ar ? 'إعادة توليد هذه الزاوية مع تحديد السبب' : 'Regenerate this angle with reason'}
                                >
                                  <RefreshCw className={`w-3 h-3 ${angleBusy ? 'animate-spin' : ''}`} />
                                  <span>{ar ? 'إعادة' : 'Redo'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Motion Clips Video Previews */}
                  {job.motionClips.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                        <Film className="w-4 h-4" />
                        <span>
                          {ar
                            ? `مقاطع الحركة الجاهزة (${job.motionClips.length} مقاطع) لتثبيت الملامح أثناء الحركة:`
                            : `Motion Reference Clips (${job.motionClips.length}) Ready:`}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {job.motionClips.map((c, idx) => {
                          const cid = c.id || `clip-${idx}`;
                          const clipBusy = busyClipKeys.includes(`${job.id}:${cid}`) || (isBusy && busyStage === 'motion');
                          return (
                            <div key={cid} className="rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 flex flex-col">
                              <div className="relative bg-black">
                                {c.url ? (
                                  <video
                                    src={c.url}
                                    controls
                                    muted
                                    loop
                                    playsInline
                                    className="w-full aspect-video object-contain bg-black"
                                  />
                                ) : null}
                                {clipBusy && (
                                  <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-1.5 px-2 text-center">
                                    <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
                                    <span className="text-[10px] font-bold text-violet-200">
                                      {ar ? `جاري التوليد... ${liveElapsedSec}ث` : `Generating... ${liveElapsedSec}s`}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 bg-zinc-900/90">
                                <span className="text-[10px] font-semibold text-zinc-300 truncate">
                                  {ar ? c.labelAr || c.label : c.label}
                                </span>
                                {c.source !== 'uploaded' && (
                                  <button
                                    type="button"
                                    disabled={clipBusy || isBusy}
                                    onClick={() => {
                                      setRedoTarget({
                                        jobId: job.id,
                                        angleId: cid,
                                        label: ar ? c.labelAr || c.label : c.label,
                                        kind: 'clip'
                                      });
                                      setRedoNote('');
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10px] font-bold text-zinc-200 cursor-pointer shrink-0 disabled:opacity-40"
                                  >
                                    <RefreshCw className={`w-2.5 h-2.5 ${clipBusy ? 'animate-spin' : ''}`} />
                                    <span>{ar ? 'إعادة' : 'Redo'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {job.status === 'training' && (() => {
                    const startedMs = new Date(job.updatedAt || job.createdAt).getTime();
                    const elapsedSec = Math.max(0, Math.floor((nowTickMs - startedMs) / 1000));
                    const elapsedMin = Math.floor(elapsedSec / 60);
                    const remSec = elapsedSec % 60;
                    const estTotalMin = 30;
                    const etaMin = Math.max(1, estTotalMin - elapsedMin);
                    const pct = Math.min(95, Math.max(5, Math.round((elapsedMin / estTotalMin) * 100)));
                    return (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 text-xs text-amber-200 font-bold">
                            <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
                            <span>
                              {ar
                                ? `جاري تدريب وتثبيت الشخصية (${job.triggerToken}) — مضى ${elapsedMin} د ${String(remSec).padStart(2, '0')} ث • المتبقي تقريباً ~${etaMin} دقيقة`
                                : `Training (${job.triggerToken}) — Elapsed ${elapsedMin}m ${String(remSec).padStart(2, '0')}s • Est. ~${etaMin} min remaining`}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleManualPollTrain(job.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-bold transition cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isBusy && busyStage === 'poll' ? 'animate-spin' : ''}`} />
                            {ar ? 'تحديث الحالة' : 'Refresh'}
                          </button>
                        </div>
                        <div className="w-full h-2 rounded-full bg-zinc-950 overflow-hidden border border-amber-500/20">
                          <div
                            className="h-full bg-gradient-to-r from-amber-500 to-violet-500 transition-all duration-700"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-amber-200/80">
                          {ar
                            ? 'التدريب شغّال بالخلفية على السيرفر — يمكنك التنقل بحرية ومتابعة شغلك في المنصة، وسيصلك إشعار فوق فور الانتهاء.'
                            : 'Training runs in the background — feel free to continue working elsewhere in DomTak; you will get a notification when ready.'}
                        </div>
                      </div>
                    );
                  })()}

                  {job.loraPath && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-xs text-emerald-300 font-mono">
                      {ar ? `تم تثبيت الشخصية بنجاح — استدعِها باسم: ${job.triggerToken}` : `Character Locked — Call by name: ${job.triggerToken}`}
                    </div>
                  )}

                  {job.errorMessage && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-300">
                      {job.errorMessage}
                    </div>
                  )}

                  {/* Clear Guided Wizard Next-Step Bar */}
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-zinc-200">
                      <span className="font-extrabold text-violet-300">
                        {totalAngles === 0
                          ? ar
                            ? 'الخطوة التالية (1 من 3): '
                            : 'Next Step (1 of 3): '
                          : !anglesReadyForNext
                          ? ar
                            ? 'الخطوة الحالية (مراجعة الزوايا): '
                            : 'Current Step (Review Angles): '
                          : job.motionClips.length === 0
                          ? ar
                            ? 'الخطوة التالية (2 من 3): '
                            : 'Next Step (2 of 3): '
                          : job.status === 'completed'
                          ? ar
                            ? 'مكتمل ✓ '
                            : 'Done ✓ '
                          : ar
                          ? 'الخطوة الأخيرة (3 من 3): '
                          : 'Final Step (3 of 3): '}
                      </span>
                      <span className="text-zinc-300">
                        {totalAngles === 0
                          ? ar
                            ? 'ولّد الـ 6 زوايا للشخصية من صورك المرجعية.'
                            : 'Generate the 6 studio angles from your reference photos.'
                          : !anglesReadyForNext
                          ? ar
                            ? `اضغط «موافق» على 4 زوايا على الأقل (معتمد الآن ${approvedCount} من ${totalAngles})، أو اضغط «إعادة» لتعديل أي زاوية مع كتابة السبب.`
                            : `Approve at least 4 angles (${approvedCount}/${totalAngles} approved), or click Redo on any angle with your correction.`
                          : job.motionClips.length === 0
                          ? ar
                            ? `ممتاز (${approvedCount} زوايا معتمدة)! اضغط الآن لتوليد 4 مقاطع حركة مربّعة كاملة الوجه.`
                            : `Great (${approvedCount} angles approved)! Click now to generate 4 uncropped 1:1 motion clips.`
                          : job.status === 'completed'
                          ? ar
                            ? `الشخصية مثبّتة وجاهزة باسم ${job.triggerToken}!`
                            : `Character locked and ready as ${job.triggerToken}!`
                          : ar
                          ? 'الزوايا ومقاطع الحركة جاهزة — اضغط لتثبيت هوية الشخصية نهائياً.'
                          : 'Angles & motion clips are ready — click to lock character identity.'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {job.mode !== 'pro_multi_angle' && (
                        <button
                          type="button"
                          disabled={isBusy || job.status === 'training'}
                          onClick={() => requestStage(job.id, 'angles')}
                          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-40 ${
                            totalAngles === 0
                              ? 'bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-600/25'
                              : 'bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200'
                          }`}
                        >
                          {isBusy && busyStage === 'angles' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Camera className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {totalAngles > 0
                              ? ar
                                ? 'إعادة كل الزوايا'
                                : 'Redo All Angles'
                              : ar
                              ? '1. توليد 6 زوايا للشخصية'
                              : '1. Generate 6 Angles'}
                          </span>
                          <DomTakPricePill credits={stageCost('angles')} lang={lang} />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy || job.status === 'training' || !anglesReadyForNext}
                        onClick={() => requestStage(job.id, 'train')}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-40 ${
                          anglesReadyForNext && job.status !== 'completed'
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/25'
                            : 'bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100'
                        }`}
                      >
                        {isBusy && busyStage === 'train' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Cpu className="w-3.5 h-3.5" />
                        )}
                        <span>{ar ? 'تثبيت هوية الشخصية الآن (تدريب مباشر)' : 'Lock Character Identity Now'}</span>
                        <DomTakPricePill credits={stageCost('train')} lang={lang} />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || job.status === 'training' || !anglesReadyForNext}
                        onClick={() => requestStage(job.id, 'motion')}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-bold transition cursor-pointer disabled:opacity-40"
                      >
                        {isBusy && busyStage === 'motion' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Film className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {job.motionClips.length > 0
                            ? ar
                              ? 'تحديث 4 مقاطع حركة (اختياري)'
                              : 'Refresh 4 Motion Clips (Optional)'
                            : ar
                            ? '+ ترقية بـ 4 مقاطع حركة (اختياري)'
                            : '+ Add 4 Motion Clips (Optional)'}
                        </span>
                        <DomTakPricePill credits={stageCost('motion')} lang={lang} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Character Voice Locking & Dialect Speech Test */}
      <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-cyan-400 uppercase tracking-wider">
              <Mic className="w-4 h-4" />
              <span>{ar ? 'تثبيت صوت الشخصية واللهجة — IDENTAY.com' : 'Character Voice & Dialect Lock — IDENTAY.com'}</span>
            </div>
            <h3 className="text-base md:text-lg font-extrabold text-white mt-1">
              {ar
                ? `ربط صوت ولهجة ${selectedArtist?.name || 'الشخصية'} ببطاقتها في سينا ستوديو`
                : `Lock ${selectedArtist?.name || 'Character'} Voice & Dialect in CINA Studio`}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {ar
                ? 'ارفع تسجيلاً صوتياً نظيفاً (1–5 دقائق) بنفس لهجة الشخصية؛ نربطه تلقائياً مع شكلها المثبّت لتنطق أي نص تكتبه بنفس الصوت واللهجة.'
                : 'Upload 1–5 minutes of clean speech in the character’s natural dialect; we link it to the character profile so any script is spoken in their exact voice.'}
            </p>
          </div>

          {(selectedArtist?.voiceRefUrl || selectedArtist?.voiceCapsulePath) && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-300">
                <Volume2 className="w-4 h-4" />
                <span>
                  {ar
                    ? `✓ بصمة الصوت جاهزة (${selectedArtist.voiceDialect || 'خليجي'})`
                    : `✓ Voice Identity Ready (${selectedArtist.voiceDialect || 'Arabic'})`}
                </span>
              </div>
              {isVoiceLocked && !showVoiceSetup && (
                <button
                  type="button"
                  onClick={() => {
                    setVoiceRulesAccepted(false);
                    setVoiceFile(null);
                    setShowVoiceSetup(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-bold text-zinc-200 transition cursor-pointer"
                >
                  {ar ? 'تغيير الصوت من جديد' : 'Replace Voice'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Voice Upload & Legal Agreement Form — Hidden automatically once Voice/Capsule is locked! */}
        {(!isVoiceLocked || showVoiceSetup) && (
        <form onSubmit={handleUploadVoice} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4 text-cyan-400" />
                  {ar ? 'رفع عيّنة الصوت (1–5 دقائق — WAV / MP3 / M4A)' : 'Upload Voice Sample (1–5 min — WAV / MP3 / M4A)'}
                </span>
                {voiceFile && <span className="text-[11px] text-cyan-300 truncate max-w-[140px]">{voiceFile.name}</span>}
              </div>
              <input
                type="file"
                accept="audio/wav,audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/ogg,audio/webm"
                onChange={(e) => setVoiceFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-cyan-600 file:text-white hover:file:bg-cyan-500 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-300">
                {ar ? 'لهجة الشخصية المعتمدة' : 'Character Dialect'}
              </label>
              <DomTakSelect
                value={voiceDialect}
                onChange={setVoiceDialect}
                options={[
                  { value: 'خليجي', label: ar ? 'خليجي / سعودي' : 'Gulf / Saudi Arabic' },
                  { value: 'شامي', label: ar ? 'شامي / أردني / لبناني' : 'Levantine Arabic' },
                  { value: 'مصري', label: ar ? 'مصري' : 'Egyptian Arabic' },
                  { value: 'فصحى إخبارية', label: ar ? 'عربية فصحى (مذيع / وثائقي)' : 'Modern Standard Arabic (News/Doc)' },
                  { value: 'مغربي', label: ar ? 'مغربي / شمال أفريقيا' : 'Maghrebi Arabic' },
                  { value: 'English', label: 'English' }
                ]}
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
            <input
              type="checkbox"
              checked={voiceRulesAccepted}
              onChange={(e) => setVoiceRulesAccepted(e.target.checked)}
              className="mt-0.5 rounded border-amber-500/60 bg-zinc-900 text-violet-600"
            />
            <span className="leading-relaxed">
              {ar
                ? 'أقرّ بأنني أملك الحق القانوني الكامل والتفويض لاستخدام هذا الصوت، وأوافق على فحصه عبر IDENTAY.com للتأكد من عدم انتحال صوت شخص آخر.'
                : 'I confirm full legal rights and authorization to use this voice, and agree to IDENTAY.com screening against unauthorized voice impersonation.'}
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {selectedArtist?.voiceRefUrl ? (
              <div className="flex items-center gap-2 text-xs text-zinc-300 max-w-xs w-full">
                <DomTakMiniAudioPlayer src={selectedArtist.voiceRefUrl} label={ar ? 'العيّنة المحفوظة' : 'Saved Reference'} />
              </div>
            ) : (
              <div className="text-[11px] text-zinc-400">
                {ar ? 'تُنظّف العيّنة تلقائياً وتُحفظ على بطاقة الشخصية مباشرة.' : 'Audio is auto-normalized and linked to the character card.'}
              </div>
            )}

            <div className="flex flex-col items-end gap-1">
              {voiceFile && !voiceRulesAccepted && (
                <span className="text-[11px] font-bold text-amber-300">
                  {ar ? '↑ علّم صح على إقرار المسؤولية أعلاه لتفعيل الزر' : '↑ Check the legal responsibility box above to enable'}
                </span>
              )}
              <div className="flex items-center gap-2">
                {isVoiceLocked && (
                  <button
                    type="button"
                    onClick={() => setShowVoiceSetup(false)}
                    className="px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition cursor-pointer"
                  >
                    {ar ? 'إلغاء' : 'Cancel'}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={voiceUploading || !voiceRulesAccepted || !voiceFile}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
                >
                  {voiceUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
                  <span>{ar ? 'تثبيت الصوت على بطاقة الشخصية' : 'Lock Voice to Character'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
        )}

        {/* Live Dialect Speech & Talking Video Tester (Enabled once voice is locked) */}
        {selectedArtist?.voiceRefUrl && (
          <div className="pt-4 border-t border-zinc-800 space-y-3">
            <div className="text-xs font-bold text-white flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-violet-400" />
              <span>
                {ar
                  ? `جرّب صوت ${selectedArtist.name} بلهجته (${selectedArtist.voiceDialect || 'خليجي'}) الآن:`
                  : `Test ${selectedArtist.name}’s locked voice (${selectedArtist.voiceDialect || 'Arabic'}) now:`}
              </span>
            </div>

            {/* Emotion / Tone Selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-zinc-400 me-1">
                {ar ? 'نبرة الأداء:' : 'Tone / Emotion:'}
              </span>
              {[
                { id: 'neutral', ar: 'طبيعي', en: 'Natural' },
                { id: 'calm', ar: 'هادي', en: 'Calm' },
                { id: 'slow', ar: 'بطيء / وقور', en: 'Slow / Deep' },
                { id: 'sad', ar: 'حزين', en: 'Sad' },
                { id: 'excited', ar: 'متحمّس', en: 'Excited' },
                { id: 'angry', ar: 'معصّب / حاد', en: 'Angry / Intense' }
              ].map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => setSpeakEmotion(em.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    speakEmotion === em.id
                      ? 'bg-violet-600 border-violet-500 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {ar ? em.ar : em.en}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              value={speakText}
              onChange={(e) => setSpeakText(e.target.value)}
              placeholder={
                ar
                  ? 'اكتب الجملة بنفس اللهجة (مثال: أهلاً وسهلاً فيكم، اليوم عندنا مفاجأة رهيبة في دُم تَك...)'
                  : 'Type a line in the character’s natural dialect...'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={speakingBusy || !speakText.trim()}
                onClick={handleSpeakTest}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
              >
                {speakingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>{ar ? 'توليد الصوت (تجربة)' : 'Generate Voice Line'}</span>
              </button>

              {!isRecordingMic ? (
                <button
                  type="button"
                  disabled={micUploading}
                  onClick={handleStartMicRecord}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
                >
                  {micUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>
                    {micUploading
                      ? ar
                        ? 'جاري تجهيز الصوت ببصمة الشخصية...'
                        : 'Preparing voice...'
                      : ar
                      ? '🎙️ احكِ المشهد بصوتك'
                      : '🎙️ Speak the Scene Live'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopMicRecord}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition cursor-pointer animate-pulse"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{ar ? '⏹ إيقاف التسجيل' : '⏹ Stop Recording'}</span>
                </button>
              )}
            </div>

            {/* Step 2: Generated / Voice Audio Player (Custom DomTak Mini Player — Zero Download!) */}
            {generatedSpeech && (
              <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-3">
                <DomTakMiniAudioPlayer
                  src={generatedSpeech.audioUrl}
                  label={ar ? '1. الصوت الجاهز' : '1. Ready Audio'}
                  autoPlay
                />

                {/* Optional Scene Description for Talking Video */}
                <input
                  type="text"
                  value={talkingScenePrompt}
                  onChange={(e) => setTalkingScenePrompt(e.target.value)}
                  placeholder={
                    ar
                      ? 'وصف المشهد للتجربة (اختياري — مثال: استوديو أخبار حديث بإضاءة محايدة، أو مكتب عصري...)'
                      : 'Optional scene description (e.g. modern news studio with clean neutral lighting...)'
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                />

                {/* Step 3: Talking Video Button cleanly BELOW the audio player */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400">
                    {ar
                      ? 'عجبك الصوت؟ اضغط لتوليد فيديو ناطق بنفس هذا الصوت مع شكل الشخصية:'
                      : 'Happy with the audio? Generate a lip-synced talking video with the character:'}
                  </span>
                  <button
                    type="button"
                    disabled={talkingVideoBusy}
                    onClick={handleTalkingVideo}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer shadow-lg shadow-emerald-600/20"
                  >
                    {talkingVideoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                    <span>
                      {talkingVideoBusy
                        ? ar
                          ? 'جاري توليد الفيديو الناطق...'
                          : 'Generating Talking Video...'
                        : ar
                        ? '2. توليد فيديو ناطق بهذا الصوت'
                        : '2. Generate Talking Video with This Audio'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Step 4: Rendered Talking Video Player (Compact Uniform Size — No Download!) */}
            {generatedTalkingVideo && (
              <div className="rounded-xl overflow-hidden bg-zinc-950 border border-emerald-500/40 max-w-xs p-2 space-y-1.5">
                <video
                  src={generatedTalkingVideo}
                  controls
                  controlsList="nodownload noplaybackrate"
                  disablePictureInPicture
                  onContextMenu={(e) => e.preventDefault()}
                  autoPlay
                  playsInline
                  className="w-full aspect-video rounded-lg bg-black object-contain"
                />
                <div className="text-[11px] font-bold text-emerald-300 px-1">
                  {ar ? 'أحدث فيديو ناطق (محفوظ بالمكتبة أدناه)' : 'Latest Talking Video (Saved in Library below)'}
                </div>
              </div>
            )}

            {/* Saved Tests Vault (SQLite-backed • Uniform Compact Size • Click Title to Rename • Delete) */}
            {voiceHistory.length > 0 && (
              <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
                <div className="text-xs font-bold text-zinc-300">
                  {ar
                    ? `مكتبة مقاطع وأصوات الشخصية (${voiceHistory.length}) — اضغط على الاسم لتعديله مباشرة`
                    : `Character Media Vault (${voiceHistory.length}) — Click any title to rename`}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {voiceHistory.map((item) => {
                    const isEditing = editingVaultId === item.id;
                    return (
                      <div key={item.id} className="rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 flex flex-col justify-between gap-2">
                        {item.kind === 'video' ? (
                          <video
                            src={item.url}
                            controls
                            controlsList="nodownload noplaybackrate"
                            disablePictureInPicture
                            onContextMenu={(e) => e.preventDefault()}
                            playsInline
                            className="w-full aspect-video rounded-lg bg-black object-contain"
                          />
                        ) : (
                          <DomTakMiniAudioPlayer src={item.url} />
                        )}

                        <div className="flex items-center justify-between gap-2 px-0.5">
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingVaultTitle}
                              onChange={(e) => setEditingVaultTitle(e.target.value)}
                              onBlur={() => handleSaveVaultRename(item.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveVaultRename(item.id);
                                if (e.key === 'Escape') setEditingVaultId(null);
                              }}
                              className="flex-1 min-w-0 px-2 py-0.5 rounded-md bg-zinc-900 border border-violet-500 text-xs font-bold text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingVaultId(item.id);
                                setEditingVaultTitle(item.title);
                              }}
                              className="flex-1 min-w-0 text-start text-xs font-bold text-zinc-200 hover:text-violet-300 truncate cursor-text transition"
                              title={ar ? 'اضغط لتغيير الاسم (يُحفظ تلقائياً)' : 'Click to rename (auto-saves)'}
                            >
                              {item.title}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleTogglePromoteVaultItem(item)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer shrink-0 border ${
                              item.promotedToCina
                                ? 'bg-violet-600/20 border-violet-500/40 text-violet-300'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                            }`}
                            title={
                              ar
                                ? 'التجارب تبقى معزولة هنا — فعّل هذا الخيار فقط للمقاطع التي تريد ظهورها في مشاريع سينا'
                                : 'Tests stay isolated here — enable only for clips you want visible inside CINA projects'
                            }
                          >
                            {item.promotedToCina
                              ? ar ? 'في سينا ✓' : 'In CINA ✓'
                              : ar ? 'ترحيل لسينا' : 'Send to CINA'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteVaultItem(item.id)}
                            className="p-1 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                            title={ar ? 'حذف من المكتبة والداتابيز' : 'Delete from Vault'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {voiceError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{voiceError}</span>
          </div>
        )}
        {voiceSuccess && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{voiceSuccess}</span>
          </div>
        )}
      </div>

      {/* Fullscreen Image Lightbox Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 gap-3 cursor-zoom-out"
          onClick={() => setPreviewImage(null)}
        >
          <div className="flex items-center justify-between w-full max-w-4xl text-white text-sm font-bold" onClick={(e) => e.stopPropagation()}>
            <span>{previewImage.label}</span>
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer"
            >
              {ar ? 'إغلاق ✕' : 'Close ✕'}
            </button>
          </div>
          <img
            src={previewImage.url}
            alt={previewImage.label}
            className="max-h-[82vh] max-w-[92vw] rounded-2xl border border-zinc-700 object-contain bg-zinc-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Redo Angle Reason Modal */}
      {redoTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-700 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-violet-400" />
                <span>
                  {ar ? `تعديل وإعادة توليد: ${redoTarget.label}` : `Correct & Redo: ${redoTarget.label}`}
                </span>
              </h4>
              <button
                type="button"
                onClick={() => setRedoTarget(null)}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-zinc-400">
              {ar
                ? 'اكتب شو اللي ما عجبك أو اختر من الخيارات السريعة أدناه عشان نعدّله بهذه الزاوية فقط (باقي الزوايا المعتمدة تبقى محفوظة):'
                : 'Tell us what to fix in this angle (all other approved angles remain saved):'}
            </p>

            <div className="flex flex-wrap gap-1.5">
              {(ar
                ? [
                    'حافظ على نفس اللبس والإكسسوارات كما في الصور',
                    'إظهار الرأس والوجه بالكامل مع مساحة فوق الرأس',
                    'ملامح مطابقة أكثر وزاوية أوضح',
                    'إضاءة استوديو أنظف وخلفية محايدة'
                  ]
                : [
                    'Keep exact outfit & accessories from photos',
                    'Show full head & face with generous headroom',
                    'Closer facial likeness & clearer angle',
                    'Cleaner studio lighting & neutral backdrop'
                  ]
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setRedoNote((prev) => (prev ? `${prev}، ${chip}` : chip))}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-violet-600/30 border border-zinc-700 text-[11px] font-semibold text-zinc-200 transition cursor-pointer"
                >
                  + {chip}
                </button>
              ))}
            </div>

            {/* Emotion / Tone Selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-zinc-400 me-1">
                {ar ? 'نبرة الأداء:' : 'Tone / Emotion:'}
              </span>
              {[
                { id: 'neutral', ar: 'طبيعي', en: 'Natural' },
                { id: 'calm', ar: 'هادي', en: 'Calm' },
                { id: 'slow', ar: 'بطيء / وقور', en: 'Slow / Deep' },
                { id: 'sad', ar: 'حزين', en: 'Sad' },
                { id: 'excited', ar: 'متحمّس', en: 'Excited' },
                { id: 'angry', ar: 'معصّب / حاد', en: 'Angry / Intense' }
              ].map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => setSpeakEmotion(em.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    speakEmotion === em.id
                      ? 'bg-violet-600 border-violet-500 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {ar ? em.ar : em.en}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={redoNote}
              onChange={(e) => setRedoNote(e.target.value)}
              placeholder={
                ar
                  ? 'مثال: لبّسه ثوب كامل بدل البنطلون، وخلي الشماغ والنظارة نفسهم بالضبط...'
                  : 'e.g. Wear a full-length thobe instead of pants, keep exact eyewear...'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRedoTarget(null)}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() =>
                  redoTarget.kind === 'clip'
                    ? handleRegenerateMotionClip(redoTarget.jobId, redoTarget.angleId, redoNote)
                    : handleRegenerateAngle(redoTarget.jobId, redoTarget.angleId, redoNote)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{ar ? 'إعادة التوليد بالتعديل' : 'Regenerate with Fix'}</span>
              </button>
            </div>
          </div>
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
        open={Boolean(pendingStage)}
        serviceTitle={pendingStage?.title || ''}
        costCredits={pendingStage?.cost || 0}
        currentBalance={balance}
        busy={Boolean(busyJobId)}
        onCancel={() => setPendingStage(null)}
        onConfirm={() => {
          if (!pendingStage) return;
          const { jobId, stage } = pendingStage;
          setPendingStage(null);
          runStage(jobId, stage);
        }}
      />
    </div>
  );
};
