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
  MessageSquare
} from 'lucide-react';
import { DomTakSelect } from './DomTakSelect';
import { CreditConfirmModal, DomTakPricePill, useDomTakPricing } from './CreditConfirmModal';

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
  qc?: { passed?: boolean; reason?: string; issues?: string[]; attempts?: number } | null;
}

interface CinaDirectorProps {
  lang: 'ar' | 'en';
  apiBase?: string;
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
  preloadedAudio = null,
  onConsumePreloadedAudio
}) => {
  const isAr = lang === 'ar';
  const [access, setAccess] = useState<{ allowed: boolean; voiceChatAllowed?: boolean; currentTier: string; batchCostCredits: number; balanceCredits: number } | null>(null);
  const [chatOpen, setChatOpen] = useState(true);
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
  const previewFramesTotalCost = (blueprint?.shots?.length || 1) * perFrameCost;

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
    if (!blueprint?.shots?.length) return;
    setGeneratingFrames(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/preview-frames`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          packId,
          shots: blueprint.shots,
          continuityLedger: blueprint.continuityLedger || '',
          aspectRatio
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate preview frames');
      setBlueprint({ ...blueprint, shots: data.shots });
      setMsg(
        isAr
          ? 'تم توليد وفحص كل صور المشاهد (مع ربط الاستمرارية)! راجع كل صورة، وإذا أعجبك الكل اضغط «اعتماد وريندر الفيديو».'
          : 'All continuity-chained storyboard frames generated & QC-checked! Review and approve before video rendering.'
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
          aspectRatio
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
    if (!blueprint?.shots?.length) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/render-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          packId,
          titleAr: blueprint.projectTitleAr,
          titleEn: blueprint.projectTitleEn,
          format,
          shots: blueprint.shots,
          aspectRatio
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

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-6">
      {/* Flagship CINA Director Header */}
      <div className="rounded-3xl bg-gradient-to-r from-zinc-900 via-violet-950/50 to-fuchsia-950/40 border border-violet-500/30 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-fuchsia-600 via-violet-600 to-amber-500 flex items-center justify-center shadow-xl">
            <Clapperboard className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-black text-white">
                {isAr ? 'سينا دايركتور — المخرج سينا' : 'CINA Director'}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold">
                CINA ENGINE • PRO & STUDIO
              </span>
            </div>
            <p className="text-xs text-zinc-300 mt-1">
              {isAr
                ? 'ارفع ملف .zip (أو صور مراجع + صوت + نص المشاهد) ← المخرج سينا يربط كل مشهد بمرجعه ← إنتاج كل المشاهد بالتوازي ومونتاج نهائي عالي الدقة بكبسة زر!'
                : 'Drop a .zip pack (or reference images + audio + script) → CINA auto-pairs every shot → parallel HD render + final studio export!'}
            </p>
          </div>
        </div>
        <div className="px-4 py-2 rounded-2xl bg-zinc-950/80 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-2">
          <span>
            {format === 'taks_9_16'
              ? isAr
                ? 'تكلفة الكليب القصير / التَكّة:'
                : 'Short Clip / Tak Cost:'
              : format === 'ai_series'
              ? isAr
                ? 'تكلفة حلقة المسلسل:'
                : 'Series Episode Cost:'
              : isAr
              ? 'تكلفة الفيديو الكامل:'
              : 'Full Production Cost:'}
          </span>
          <DomTakPricePill
            credits={activeBatchCost}
            lang={lang}
            suffixAr={format === 'ai_series' ? '/ دقيقة' : undefined}
            suffixEn={format === 'ai_series' ? '/ min' : undefined}
          />
        </div>
      </div>

      {access && !access.allowed && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-500/40 p-4 flex items-center gap-3 text-xs text-amber-200 font-bold">
          <Lock className="w-5 h-5 text-amber-400 shrink-0" />
          {isAr
            ? 'خدمة «سينا دايركتور (CINA Director)» حصرية لباقات Creator Pro و Studio Label — قم بالترقية من محفظة الكريديت لتفعيل الريندر المتوازي.'
            : 'CINA Director is exclusive to Creator Pro & Studio Label packs. Upgrade in Credits Wallet to unlock.'}
        </div>
      )}

      {msg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {err}
        </div>
      )}

      {/* VIP CINA CONVERSATIONAL VOICE-FIRST DIRECTOR CHAT */}
      <div className="rounded-3xl bg-zinc-900/95 border border-fuchsia-500/30 p-5 space-y-4 shadow-xl">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-fuchsia-600 to-cyan-500 flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                {isAr ? 'تحدث مع المخرج سينا (صوت أو نص — كل اللهجات)' : 'Talk to CINA Director (Voice & Text)'}
                <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-500/40 text-fuchsia-300 text-[10px] font-extrabold">
                  VIP VOICE STUDIO
                </span>
              </h3>
              <p className="text-[11px] text-zinc-400">
                {isAr
                  ? 'سجّل ملاحظتك الصوتية بأي لهجة عربية أو إنجليزية — سينا يكتب السكريبت، يغيّر الأزياء، وينتقد ويعيد أي لقطة مباشرة.'
                  : 'Speak naturally in any Arabic dialect or English — CINA writes scripts, updates wardrobes, and critiques/re-rolls any shot live.'}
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

                <div className="flex items-center gap-2">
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
                disabled={generatingFrames || batch?.status === 'running'}
                className="px-4 py-3 rounded-2xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white font-extrabold text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {generatingFrames ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4 text-violet-400" />}
                <span>
                  {isAr
                    ? '3) توليد ومعاينة صور المشاهد أولاً'
                    : '3) Preview & Approve Storyboard Frames'}
                </span>
                <DomTakPricePill credits={previewFramesTotalCost} lang={lang} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingAction({
                    title: isAr
                      ? `اعتماد الصور وإنتاج الفيديو النهائي (${blueprint.shots.length} مشاهد)`
                      : `Approve & Produce Final Video (${blueprint.shots.length} shots)`,
                    cost: activeBatchCost,
                    run: () => {
                      handleRenderBatch().then(() => refreshPricing());
                    }
                  })
                }
                disabled={batch?.status === 'running' || generatingFrames || (access !== null && !access.allowed)}
                className="px-5 py-3 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white font-black text-xs flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-50"
              >
                {batch?.status === 'running' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
                <span>
                  {isAr
                    ? `4) اعتماد الصور وإنتاج الـ ${blueprint.shots.length} مشاهد + الفيديو النهائي`
                    : `4) Approve & Produce ${blueprint.shots.length} Shots + Final Video`}
                </span>
                <DomTakPricePill credits={activeBatchCost} lang={lang} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {blueprint.shots.map((sh, idx) => {
              const liveShot = batch?.shots?.find((b: any) => b.shotNumber === sh.shotNumber);
              return (
                <div key={sh.shotNumber} className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-violet-600 text-white font-extrabold">Shot #{sh.shotNumber}</span>
                      <span className="font-bold text-white">{sh.cameraLabelAr}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-bold">
                         {sh.audioStartSec ?? idx * sh.durationSec}s–{(sh.audioStartSec ?? idx * sh.durationSec) + sh.durationSec}s
                      </span>
                      <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] border ${sh.cutMode === 'continue_seamless' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-fuchsia-500/15 border-fuchsia-500/30 text-fuchsia-300'}`}>
                        {sh.cutMode === 'continue_seamless'
                          ? (isAr ? ' استمرار سلس' : ' Seamless')
                          : (isAr ? ' قطع زاوية' : ' New Angle')}
                      </span>
                      {sh.isLipSync && (
                        <span className="px-2 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-[10px]">
                          {isAr ? 'تزامن الشفاه' : 'Vocal Sync'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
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
