import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Mic,
  Square,
  Send,
  Volume2,
  VolumeX,
  Loader2,
  Film,
  Image as ImageIcon,
  Music,
  Pin,
  Trash2,
  FolderOpen,
  CheckCircle2,
  Clapperboard,
  Play,
  AudioLines,
  Paperclip
} from 'lucide-react';
import { DomTakConfirmModal } from './DomTakConfirmModal';
import { DomTakAudioPlayer, DomTakVideoPlayer } from './DomTakMediaPlayer';
import { isNativeSpeechSupported, startInstantVoiceDictation, type LiveSpeechController } from '../utils/instantVoiceInput';

interface ChatAttachment {
  kind: 'image' | 'audio' | 'video' | 'shots' | 'batch_progress' | 'project' | 'lyrics_draft' | 'style_preset';
  id?: string;
  batchId?: string;
  projectId?: string;
  title?: string;
  projectType?: string;
  imageUrl?: string;
  audioUrl?: string;
  videoUrl?: string;
  assetType?: 'song' | 'score' | 'sfx';
  durationSec?: number;
  shotNumber?: number | null;
  startOffsetSec?: number;
  pinned?: boolean;
  status?: string;
  progress?: number;
  lyrics?: string;
  genre?: string;
  mood?: string;
  bpm?: number;
  stylePrompt?: string;
  isAbuHuroof?: boolean;
  ambiguous?: Array<{ word?: string; options?: string[] }>;
  shots?: Array<{
    shotNumber: number;
    cameraLabelAr: string;
    durationSec: number;
    cutMode?: string;
    isLipSync?: boolean;
    fluxPrompt?: string;
  }>;
}

interface ChatMessageItem {
  id: string;
  projectId: string | null;
  role: 'user' | 'cina';
  text: string;
  voiceUrl?: string | null;
  actions?: Array<{ type: string; ok: boolean; label: string }>;
  attachments?: ChatAttachment[];
  createdAt: string;
}

interface WorkspaceSnapshot {
  projects: Array<{ id: string; title: string; projectType: string; shotCount: number }>;
  activeProject: {
    id: string;
    title: string;
    projectType: string;
    characterIds: string[];
    blueprint?: { shots?: any[] } | null;
  } | null;
  characters: Array<{ id: string; name: string; hasVisualLock: boolean; hasVoiceLock: boolean }>;
  visualReferences: Array<{ id: string; title: string; imageUrl: string; pinned: boolean }>;
  audioAssets: Array<{ id: string; assetType: string; title: string; shotNumber: number | null }>;
  recentBatches: Array<{ id: string; titleAr: string; status: string; progress: number; masterVideoUrl?: string | null }>;
  recentSongs?: Array<{ id: string; title: string; artistName?: string; audioUrl?: string; coverUrl?: string }>;
  stylePresets?: Array<{ id: string; name: string; genre?: string; mood?: string; bpm?: number }>;
}

interface ActiveSongDraft {
  artistId?: string | null;
  artistName?: string;
  title?: string;
  genre?: string;
  mood?: string;
  bpm?: number;
  stylePrompt?: string;
  lyrics?: string;
}

interface CinaChatWorkspaceProps {
  lang: 'ar' | 'en';
  apiBase?: string;
  projectId?: string | null;
  projectTitle?: string;
  screenContext?: 'director' | 'songs';
  activeSongDraft?: ActiveSongDraft | null;
  onApplySongDraft?: (draft: ActiveSongDraft) => void;
  onStylePresetCreated?: () => void;
  onBlueprintUpdated?: (blueprint: any) => void;
  onOpenDirectorGrid?: () => void;
}

export const CinaChatWorkspace: React.FC<CinaChatWorkspaceProps> = ({
  lang,
  apiBase = '/api/cina-director',
  projectId = null,
  projectTitle = '',
  screenContext = 'director',
  activeSongDraft = null,
  onApplySongDraft,
  onStylePresetCreated,
  onBlueprintUpdated,
  onOpenDirectorGrid
}) => {
  const isAr = lang === 'ar';
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string>(projectId || '');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [liveBatches, setLiveBatches] = useState<Record<string, { status: string; progress: number; masterVideoUrl?: string | null; stageLabelAr?: string }>>({});

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const liveSpeechRef = useRef<LiveSpeechController | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);

  const authHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('domtak_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadState = async (projId?: string | null) => {
    try {
      const params = new URLSearchParams();
      if (projId) params.set('projectId', projId);
      if (activeSongDraft?.artistId) params.set('artistId', activeSongDraft.artistId);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`${apiBase}/agent/state${qs}`, { headers: authHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setWorkspace(data.workspace || null);
        setActiveProjectId(data.workspace?.activeProject?.id || projId || null);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActiveProjectId(projectId || '');
    loadState(projectId || null);
  }, [projectId, activeSongDraft?.artistId, apiBase]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages.length, sending]);

  // Poll any running batch_progress cards directly inside the chat thread
  useEffect(() => {
    const batchIds = new Set<string>();
    messages.forEach((m) => {
      (m.attachments || []).forEach((att) => {
        if (att.kind === 'batch_progress' && att.batchId) {
          const live = liveBatches[att.batchId];
          if (!live || live.status === 'running') batchIds.add(att.batchId);
        }
      });
    });
    if (batchIds.size === 0) return;

    const timer = window.setInterval(async () => {
      for (const bid of Array.from(batchIds)) {
        try {
          const r = await fetch(`${apiBase}/batches/${encodeURIComponent(bid)}`, { headers: authHeaders() });
          const d = await r.json().catch(() => ({}));
          if (r.ok && d?.batch) {
            setLiveBatches((prev) => ({
              ...prev,
              [bid]: {
                status: d.batch.status,
                progress: Number(d.batch.progress || 0),
                masterVideoUrl: d.batch.masterVideoUrl || null,
                stageLabelAr: d.batch.stageLabelAr || ''
              }
            }));
          }
        } catch {}
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [messages, liveBatches, apiBase]);

  const unlockAudioForAutoplay = () => {
    try {
      if (!audioPlayerRef.current) {
        audioPlayerRef.current = new Audio();
      }
      audioPlayerRef.current.muted = true;
      audioPlayerRef.current.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      audioPlayerRef.current.play().then(() => {
        if (audioPlayerRef.current) {
          audioPlayerRef.current.pause();
          audioPlayerRef.current.muted = false;
        }
      }).catch(() => {});
    } catch {}
  };

  const playVoiceUrl = (url: string) => {
    try {
      if (!audioPlayerRef.current) {
        audioPlayerRef.current = new Audio();
      }
      const a = audioPlayerRef.current;
      a.pause();
      a.muted = false;
      a.src = url;
      a.load();
      a.play().catch(() => {});
    } catch {}
  };

  const handleSend = async (overrideText?: string, extraScriptSheetText?: string) => {
    const text = String(overrideText ?? input).trim();
    if (!text || sending) return;
    if (voiceReplyEnabled) unlockAudioForAutoplay();
    setInput('');
    setErr(null);
    setSending(true);

    const optimisticUser: ChatMessageItem = {
      id: `tmp-${Date.now()}`,
      projectId: activeProjectId || null,
      role: 'user',
      text,
      createdAt: new Date().toISOString()
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await fetch(`${apiBase}/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          projectId: activeProjectId || null,
          message: text,
          voiceReply: voiceReplyEnabled,
          asyncVoice: true,
          screenContext,
          activeSongDraft,
          scriptSheetText: extraScriptSheetText || ''
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'تعذّر التواصل مع سينا');

      setMessages((prev) => {
        const cleaned = prev.filter((m) => m.id !== optimisticUser.id);
        return [...cleaned, data.userMessage, data.assistantMessage].filter(Boolean);
      });
      if (data.workspace) {
        setWorkspace(data.workspace);
        if (data.workspace.activeProject?.id) {
          setActiveProjectId(data.workspace.activeProject.id);
        }
        if (data.workspace.activeProject?.blueprint?.shots?.length && onBlueprintUpdated) {
          onBlueprintUpdated(data.workspace.activeProject.blueprint);
        }
      }
      const atts: ChatAttachment[] = Array.isArray(data.assistantMessage?.attachments) ? data.assistantMessage.attachments : [];
      const lyricsAtt = atts.find((a) => a.kind === 'lyrics_draft' && a.lyrics);
      if (lyricsAtt && onApplySongDraft) {
        onApplySongDraft({
          title: lyricsAtt.title,
          lyrics: lyricsAtt.lyrics,
          genre: lyricsAtt.genre,
          mood: lyricsAtt.mood,
          bpm: lyricsAtt.bpm,
          stylePrompt: lyricsAtt.stylePrompt
        });
      }
      const executedTypes: string[] = Array.isArray(data.assistantMessage?.actions)
        ? data.assistantMessage.actions.map((x: any) => String(x?.type || ''))
        : [];
      if (
        (atts.some((a) => a.kind === 'style_preset') ||
          executedTypes.some((t) => ['save_style_preset', 'generate_song', 'regenerate_song_cover', 'delete_song_cover'].includes(t))) &&
        onStylePresetCreated
      ) {
        onStylePresetCreated();
      }
      if (voiceReplyEnabled && data.assistantMessage?.voiceUrl) {
        playVoiceUrl(data.assistantMessage.voiceUrl);
      } else if (voiceReplyEnabled && (data.assistantMessage?.spokenSummaryAr || data.assistantMessage?.text)) {
        const msgId = data.assistantMessage.id;
        const ttsText = data.assistantMessage.spokenSummaryAr || data.assistantMessage.text;
        fetch(`${apiBase}/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({ text: ttsText })
        })
          .then((r) => r.json())
          .then((td) => {
            if (td?.voiceUrl) {
              setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, voiceUrl: td.voiceUrl } : m)));
              playVoiceUrl(td.voiceUrl);
            }
          })
          .catch(() => {});
      }
    } catch (e: any) {
      setErr(e?.message || 'خطأ في الاتصال بسينا');
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecording) {
      if (liveSpeechRef.current) {
        liveSpeechRef.current.stop();
        liveSpeechRef.current = null;
      } else {
        mediaRecorderRef.current?.stop();
      }
      setIsRecording(false);
      if (recTimerRef.current) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      return;
    }
    setErr(null);
    if (voiceReplyEnabled) unlockAudioForAutoplay();

    // 1) Primary: Instant $0.00 Live Native Speech-to-Text (0.0s latency, zero Vertex calls!)
    if (isNativeSpeechSupported()) {
      setRecordSeconds(0);
      recTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
      const ctrl = startInstantVoiceDictation({
        lang,
        onInterim: (liveTxt) => {
          setInput(liveTxt);
        },
        onEnd: (finalTxt) => {
          liveSpeechRef.current = null;
          setIsRecording(false);
          if (recTimerRef.current) {
            window.clearInterval(recTimerRef.current);
            recTimerRef.current = null;
          }
          if (finalTxt.trim()) {
            handleSend(finalTxt.trim());
          }
        },
        onError: (eMsg) => setErr(eMsg)
      });
      if (ctrl) {
        liveSpeechRef.current = ctrl;
        setIsRecording(true);
        return;
      }
    }

    // 2) Fallback only if browser lacks native SpeechRecognition
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      } catch {
        rec = new MediaRecorder(stream);
      }
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const cleanType = (rec.mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
        const ext = cleanType.includes('mp4') ? 'm4a' : cleanType.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunksRef.current, { type: cleanType });
        if (blob.size < 400) return;
        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append('audio', blob, `voice.${ext}`);
          const res = await fetch(`${apiBase}/transcribe`, {
            method: 'POST',
            headers: authHeaders(),
            body: fd
          });
          const data = await res.json().catch(() => ({}));
          const spoken = String(data?.transcript || data?.text || '').trim();
          if (res.ok && spoken) {
            await handleSend(spoken);
          } else {
            setErr(data.error || (isAr ? 'تعذّر تحويل الصوت إلى نص، جرّب التحدث بوضوح أكثر.' : 'Could not transcribe voice.'));
          }
        } catch (e: any) {
          setErr(e?.message || 'Transcription error');
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = rec;
      setRecordSeconds(0);
      recTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
      rec.start();
      setIsRecording(true);
    } catch {
      setErr(isAr ? 'يرجى السماح بصلاحية الميكروفون للتحدث مع سينا.' : 'Please allow microphone access to speak with CINA.');
    }
  };

  const handleUploadChatFile = async (file: File | null) => {
    if (!file) return;
    setUploadingRef(true);
    setErr(null);
    try {
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
      if (isImage) {
        const fd = new FormData();
        fd.append('images', file);
        const res = await fetch('/api/studio/visual-references/upload', {
          method: 'POST',
          headers: authHeaders(),
          body: fd
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Upload failed');
        const uploaded = Array.isArray(data.items) ? data.items[0] : null;
        await loadState(activeProjectId || null);
        if (uploaded) {
          await handleSend(
            isAr
              ? `رفعت لك صورة مرجعية جديدة باسم «${uploaded.title}» — ثبّتها واعتمدها ضمن مراجع هذا المشروع.`
              : `I uploaded a new visual reference "${uploaded.title}" — pin it for this project.`
          );
        }
      } else {
        const fd = new FormData();
        fd.append('script', file);
        const res = await fetch(`${apiBase}/agent/upload-script`, {
          method: 'POST',
          headers: authHeaders(),
          body: fd
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to read script sheet');
        const imgCount = Array.isArray(data.extractedImages) ? data.extractedImages.length : 0;
        const imgNote =
          imgCount > 0
            ? isAr
              ? ` (وتم استخراج وحفظ ${imgCount} صور مرجعية منها تلقائياً)`
              : ` (with ${imgCount} embedded reference images extracted & saved)`
            : '';
        await loadState(activeProjectId || null);
        await handleSend(
          isAr
            ? `رفعت لك الورقة الإخراجية «${data.filename}»${imgNote} — اقرأها بعناية وابنِ خطة المشاهد والتفاصيل للمشروع بدون ما تبدأ الرندر قبل موافقتي.`
            : `I uploaded the Director Script Sheet "${data.filename}"${imgNote} — read it carefully and plan the scenes for review before rendering.`,
          String(data.text || '')
        );
      }
    } catch (e: any) {
      setErr(e?.message || (isAr ? 'تعذّر رفع الملف' : 'Failed to upload file'));
    } finally {
      setUploadingRef(false);
    }
  };

  const handleClearHistory = async () => {
    setConfirmClear(false);
    try {
      const qs = activeProjectId ? `?projectId=${encodeURIComponent(activeProjectId)}` : '';
      await fetch(`${apiBase}/agent/messages${qs}`, { method: 'DELETE', headers: authHeaders() });
      setMessages([]);
    } catch {}
  };

  const isSongsMode = screenContext === 'songs';

  const quickPrompts = isSongsMode
    ? isAr
      ? [
          'اكتب لي كلمات أغنية مصرية طربية عن الشوق',
          'شو الستايلات الموسيقية الموجودة عندنا في قاعدة البيانات؟',
          'مرّر الكلمات الحالية على محرك أبو الحروف',
          'غيّر لي غلاف الأغنية الأخيرة لستايل عود وإضاءة ليلية هادئة',
          'فرجيني الأغاني المولّدة مؤخراً'
        ]
      : [
          'Write Egyptian Tarab lyrics about longing',
          'What musical styles do we currently have saved?',
          'Run Abu Huroof phonetic check on the current lyrics',
          'Regenerate the latest song cover with warm oud night lighting',
          'Show my recently generated songs'
        ]
    : isAr
      ? [
          'ابني لي 4 مشاهد سينمائية لهذا المشروع',
          'ولّد لي مؤثر صوت مطر ورعد وحطه بالمشهد الثاني عند الثانية 2',
          'ولّد لي موسيقى تصويرية درامية بدون غناء للمشروع',
          'ولّد لي صورة مرجعية لمقهى دمشقي قديم بالليل وثبّتها',
          'فرجيني المشاهد والصوتيات الموجودة بالمشروع الحالي'
        ]
      : [
          'Plan 4 cinematic shots for this project',
          'Generate heavy rain & thunder SFX and attach to Shot #2 at 2s',
          'Generate a dramatic instrumental soundtrack for this project',
          'Generate and pin a visual reference of a rainy neon street at night',
          'Show me the current scenes and audio assets in this project'
        ];

  const shotCount = workspace?.activeProject?.blueprint?.shots?.length || 0;
  const refCount = workspace?.visualReferences?.length || 0;
  const audioCount = workspace?.audioAssets?.length || 0;
  const videoCount = (workspace?.recentBatches || []).filter((b) => b.masterVideoUrl).length;
  const songsCount = workspace?.recentSongs?.length || 0;
  const stylesCount = workspace?.stylePresets?.length || 0;

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[72vh]">
      {/* SIDEBAR: ACTIVE PROJECT & LIVE VAULT SNAPSHOT */}
      <aside className="lg:col-span-3 rounded-3xl bg-zinc-900/90 border border-zinc-800 p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-violet-400" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white">{isAr ? 'تشات سينا' : 'CINA Chat'}</h2>
              <p className="text-[10px] text-zinc-400">{isAr ? 'المخرج المساعد بالصوت والنص' : 'Voice & Text Studio Assistant'}</p>
            </div>
          </div>
          {onOpenDirectorGrid && (
            <button
              type="button"
              onClick={onOpenDirectorGrid}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-300 cursor-pointer"
              title={isAr ? 'فتح لوحة المشاهد اليدوية' : 'Open Director Grid'}
            >
              {isAr ? 'لوحة المشاهد' : 'Grid View'}
            </button>
          )}
        </div>

        {/* Context-Aware Sidebar: Song Studio vs Film/Video Project */}
        {isSongsMode ? (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => handleSend(isAr ? 'فرجيني الأغاني المولّدة مؤخراً' : 'Show my recently generated songs')}
              className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
            >
              <Music className="w-4 h-4 text-violet-400 mb-1" />
              <div className="font-bold text-white">{songsCount}</div>
              <div className="text-[10px] text-zinc-400">{isAr ? 'الأغاني المولّدة' : 'Songs'}</div>
            </button>
            <button
              type="button"
              onClick={() => handleSend(isAr ? 'شو الستايلات الموسيقية الموجودة عندنا؟' : 'What musical styles are saved?')}
              className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
            >
              <AudioLines className="w-4 h-4 text-violet-400 mb-1" />
              <div className="font-bold text-white">{stylesCount}</div>
              <div className="text-[10px] text-zinc-400">{isAr ? 'الستايلات' : 'Styles'}</div>
            </button>
            <button
              type="button"
              onClick={() => handleSend(isAr ? 'مرّر الكلمات الحالية على أبو الحروف' : 'Run Abu Huroof on current lyrics')}
              className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
            >
              <Sparkles className="w-4 h-4 text-violet-400 mb-1" />
              <div className="font-bold text-white">{isAr ? 'أبو الحروف' : 'Abu Huroof'}</div>
              <div className="text-[10px] text-zinc-400">{isAr ? 'ضبط التشكيل' : 'Phonetic Check'}</div>
            </button>
            <button
              type="button"
              onClick={() => handleSend(isAr ? 'غيّر لي غلاف الأغنية الأخيرة بستايل فني نظيف بدون كتابة' : 'Regenerate latest song cover')}
              className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
            >
              <ImageIcon className="w-4 h-4 text-violet-400 mb-1" />
              <div className="font-bold text-white">{isAr ? 'الغلاف' : 'Cover Art'}</div>
              <div className="text-[10px] text-zinc-400">{isAr ? 'توليد / تعديل' : 'Design / Regen'}</div>
            </button>
          </div>
        ) : (
          <>
            {/* Project Switcher */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-zinc-400 flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-violet-400" />
                <span>{isAr ? 'المشروع النشط' : 'Active Project'}</span>
              </div>
              <select
                value={activeProjectId || ''}
                onChange={(e) => {
                  const id = e.target.value || projectId || '';
                  setActiveProjectId(id);
                  loadState(id || null);
                }}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              >
                {(!workspace?.projects || workspace.projects.length === 0) && (
                  <option value="">{isAr ? 'لا توجد مشاريع بعد (اطلب من سينا إنشاء مشروع)' : 'No projects yet'}</option>
                )}
                {(workspace?.projects || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.shotCount} {isAr ? 'مشاهد' : 'shots'})
                  </option>
                ))}
              </select>
            </div>

            {/* Live Vault Quick Actions */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleSend(isAr ? 'فرجيني المشاهد الموجودة بالمشروع الحالي' : 'Show me the shots in the current project')}
                className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
              >
                <Clapperboard className="w-4 h-4 text-violet-400 mb-1" />
                <div className="font-bold text-white">{shotCount}</div>
                <div className="text-[10px] text-zinc-400">{isAr ? 'المشاهد' : 'Shots'}</div>
              </button>
              <button
                type="button"
                onClick={() => handleSend(isAr ? 'فرجيني الصور المرجعية المثبتة' : 'Show me my visual references')}
                className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
              >
                <ImageIcon className="w-4 h-4 text-violet-400 mb-1" />
                <div className="font-bold text-white">{refCount}</div>
                <div className="text-[10px] text-zinc-400">{isAr ? 'المراجع' : 'References'}</div>
              </button>
              <button
                type="button"
                onClick={() => handleSend(isAr ? 'فرجيني الموسيقى التصويرية والمؤثرات الصوتية' : 'Show me soundtracks and SFX')}
                className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
              >
                <AudioLines className="w-4 h-4 text-violet-400 mb-1" />
                <div className="font-bold text-white">{audioCount}</div>
                <div className="text-[10px] text-zinc-400">{isAr ? 'موسيقى ومؤثرات' : 'Score & SFX'}</div>
              </button>
              <button
                type="button"
                onClick={() => handleSend(isAr ? 'فرجيني الفيديوهات المنتجة' : 'Show me rendered videos')}
                className="rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 p-2.5 text-right cursor-pointer transition"
              >
                <Film className="w-4 h-4 text-violet-400 mb-1" />
                <div className="font-bold text-white">{videoCount}</div>
                <div className="text-[10px] text-zinc-400">{isAr ? 'فيديوهات' : 'Videos'}</div>
              </button>
            </div>
          </>
        )}

        {/* Locked Characters list */}
        {(workspace?.characters || []).length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
            <div className="text-[10px] font-bold text-zinc-500">
              {isAr ? 'الشخصيات المتاحة بالاستوديو' : 'Studio Characters'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(workspace?.characters || []).slice(0, 8).map((ch) => (
                <span
                  key={ch.id}
                  className="px-2 py-0.5 rounded-full bg-zinc-950 border border-zinc-800 text-[10px] text-zinc-300"
                >
                  {ch.name}
                </span>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* MAIN CONVERSATIONAL WORKSPACE */}
      <section className="lg:col-span-9 rounded-3xl bg-zinc-900/90 border border-zinc-800 flex flex-col overflow-hidden min-h-[72vh] max-h-[82vh]">
        {/* Header Bar */}
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2 bg-zinc-950/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="text-xs font-extrabold text-white truncate">
              {isSongsMode
                ? isAr ? 'سينا — مساعد تأليف الأغاني والستايلات والأغلفة' : 'CINA — Songwriting, Styles & Cover Assistant'
                : isAr
                  ? `سينا داخل المشروع: ${projectTitle || workspace?.activeProject?.title || 'مشروع نشط'}`
                  : `CINA inside project: ${projectTitle || workspace?.activeProject?.title || 'Active Project'}`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setVoiceReplyEnabled((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                voiceReplyEnabled
                  ? 'bg-violet-600/20 border-violet-500/40 text-violet-200'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              {voiceReplyEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{voiceReplyEnabled ? (isAr ? 'رد صوتي: شغّال' : 'Voice Reply ON') : (isAr ? 'رد صوتي: مطفّي' : 'Voice Reply OFF')}</span>
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="p-1.5 rounded-xl bg-zinc-900 hover:bg-rose-500/10 border border-zinc-800 text-zinc-400 hover:text-rose-300 cursor-pointer"
                title={isAr ? 'مسح المحادثة' : 'Clear Chat'}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Messages Stream (scrolls ONLY inside this box — never jumps the outer page!) */}
        <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-zinc-400 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
              <span>{isAr ? 'جاري تجهيز سينا...' : 'Loading CINA...'}</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="max-w-xl mx-auto py-8 text-center space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6 text-violet-400" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-black text-white">
                  {isAr ? 'أهلاً بك في تشات سينا' : 'Welcome to CINA Chat'}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {isSongsMode
                    ? isAr
                      ? 'احكي معي بالصوت أو اكتب — بكتبلك كلمات أغاني بأي لهجة، بعدّللك أي حرف أو تشكيل، بمرّرها على أبو الحروف، بإنشئلك ستايلات جديدة، وبولّدلك أو بعدّللك غلاف الأغنية.'
                      : 'Speak or type naturally — I write & refine Arabic lyrics, diacritics, Abu Huroof checks, reusable styles, and song cover art.'
                    : isAr
                      ? 'احكي معي بالصوت أو اكتب اللي بدك إياه — ببحث بمشاريعك، ببني المشاهد، بولّد الموسيقى التصويرية والمؤثرات الصوتية والصور المرجعية، وبعمل الرندر وبفرجيك كل شيء هون مباشرة.'
                      : 'Speak or type naturally — I search your projects, plan scenes, generate soundtracks, SFX & references, and render videos right here in chat.'}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {quickPrompts.map((qp, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleSend(qp)}
                    className="px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-violet-500/40 text-xs text-zinc-300 hover:text-white transition cursor-pointer"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 space-y-3 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-violet-600 text-white'
                      : 'bg-zinc-950 border border-zinc-800 text-zinc-200'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.text}</div>

                  {/* Voice replay button on CINA message */}
                  {m.role === 'cina' && m.voiceUrl && (
                    <button
                      type="button"
                      onClick={() => playVoiceUrl(m.voiceUrl!)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-violet-300 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{isAr ? 'استماع لرد سينا الصوتي' : 'Play CINA Voice'}</span>
                    </button>
                  )}

                  {/* Executed Studio Actions */}
                  {Array.isArray(m.actions) && m.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.actions.map((a, idx) => (
                        <span
                          key={idx}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            a.ok
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {a.label}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Rich Inline Media Attachments */}
                  {Array.isArray(m.attachments) && m.attachments.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      {m.attachments.map((att, aIdx) => {
                        if (att.kind === 'image' && att.imageUrl) {
                          return (
                            <div key={aIdx} className="rounded-xl overflow-hidden border border-zinc-800 bg-black max-w-md">
                              <img src={att.imageUrl} alt={att.title || 'Reference'} className="w-full max-h-64 object-cover" />
                              <div className="px-3 py-2 flex items-center justify-between text-[11px] bg-zinc-900/90">
                                <span className="font-bold text-white truncate">{att.title}</span>
                                {att.pinned && (
                                  <span className="inline-flex items-center gap-1 text-violet-300 font-bold text-[10px]">
                                    <Pin className="w-3 h-3" /> {isAr ? 'مثبّت' : 'Pinned'}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        }
                        if (att.kind === 'audio' && att.audioUrl) {
                          return (
                            <div key={aIdx} className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 space-y-2 max-w-md">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {att.assetType === 'sfx' ? (
                                    <Volume2 className="w-4 h-4 text-violet-400 shrink-0" />
                                  ) : (
                                    <Music className="w-4 h-4 text-violet-400 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-white truncate">{att.title}</div>
                                    <div className="text-[10px] text-zinc-400">
                                      {att.assetType === 'song'
                                        ? isAr ? 'أغنية مولّدة' : 'Generated Song'
                                        : att.assetType === 'score'
                                          ? isAr ? 'موسيقى تصويرية' : 'Soundtrack'
                                          : isAr ? 'مؤثر صوتي' : 'SFX'}
                                      {att.shotNumber ? ` · ${isAr ? `المشهد #${att.shotNumber}` : `Shot #${att.shotNumber}`}` : ''}
                                      {att.startOffsetSec !== undefined && att.shotNumber ? ` @ ${att.startOffsetSec}s` : ''}
                                      {att.durationSec ? ` · ${att.durationSec}s` : ''}
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <DomTakAudioPlayer src={att.audioUrl} compact />
                            </div>
                          );
                        }
                        if (att.kind === 'video' && att.videoUrl) {
                          return (
                            <div key={aIdx} className="space-y-1.5 max-w-lg">
                              <DomTakVideoPlayer src={att.videoUrl} />
                              {att.title && <div className="px-1 text-[11px] font-bold text-white">{att.title}</div>}
                            </div>
                          );
                        }
                        if (att.kind === 'batch_progress' && att.batchId) {
                          const live = liveBatches[att.batchId];
                          const status = live?.status || att.status || 'running';
                          const progress = live?.progress ?? att.progress ?? 10;
                          const videoUrl = live?.masterVideoUrl || null;
                          return (
                            <div key={aIdx} className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 space-y-2 max-w-lg">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-white flex items-center gap-1.5">
                                  <Film className="w-3.5 h-3.5 text-violet-400" />
                                  {live?.stageLabelAr || att.title || (isAr ? 'جاري إنتاج الفيديو...' : 'Rendering Video...')}
                                </span>
                                <span className="font-mono text-violet-300">{progress}%</span>
                              </div>
                              {status === 'running' && (
                                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                                  <div className="h-full bg-violet-500 transition-all" style={{ width: `${Math.max(8, progress)}%` }} />
                                </div>
                              )}
                              {videoUrl && <DomTakVideoPlayer src={videoUrl} className="mt-2" />}
                            </div>
                          );
                        }
                        if (att.kind === 'lyrics_draft' && att.lyrics) {
                          return (
                            <div key={aIdx} className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 space-y-2 max-w-lg">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-white flex items-center gap-1.5">
                                  <Music className="w-3.5 h-3.5 text-violet-400" />
                                  {att.title || (isAr ? 'مسودّة الكلمات' : 'Lyrics Draft')}
                                </span>
                                <span className="text-[10px] text-emerald-400 font-bold">
                                  {isAr ? '✓ محدّثة في خانة الكلمات' : '✓ Synced to Lyrics Box'}
                                </span>
                              </div>
                              <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-200 bg-zinc-950 rounded-lg p-2.5 border border-zinc-800 max-h-56 overflow-y-auto">
                                {att.lyrics}
                              </pre>
                            </div>
                          );
                        }
                        if (att.kind === 'style_preset') {
                          return (
                            <div key={aIdx} className="rounded-xl bg-zinc-900 border border-violet-500/30 p-3 text-xs space-y-1 max-w-md">
                              <div className="font-bold text-white">{att.title}</div>
                              <div className="text-[11px] text-zinc-400">
                                {att.genre} · {att.mood} · {att.bpm} BPM
                              </div>
                            </div>
                          );
                        }
                        if (att.kind === 'shots' && Array.isArray(att.shots)) {
                          return (
                            <div key={aIdx} className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 space-y-2">
                              <div className="text-[11px] font-bold text-white flex items-center justify-between">
                                <span>{att.title || (isAr ? 'خطة المشاهد' : 'Scenes Plan')}</span>
                                <span className="text-zinc-400">{att.shots.length} {isAr ? 'مشاهد' : 'shots'}</span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {att.shots.map((sh) => (
                                  <div key={sh.shotNumber} className="rounded-lg bg-zinc-950 border border-zinc-800 p-2 space-y-1">
                                    <div className="flex items-center justify-between gap-1 text-[11px]">
                                      <span className="font-bold text-white truncate">#{sh.shotNumber} {sh.cameraLabelAr}</span>
                                      <span className="px-1.5 py-0.5 rounded bg-violet-600/20 text-violet-300 font-mono text-[10px] shrink-0">
                                        {sh.durationSec}s
                                      </span>
                                    </div>
                                    {sh.fluxPrompt && (
                                      <p className="text-[10px] text-zinc-400 line-clamp-2">{sh.fluxPrompt}</p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        }
                        return null;
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-end justify-end">
              <div className="rounded-2xl bg-zinc-950 border border-zinc-800 px-4 py-3 text-xs text-zinc-300 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                <span>{isAr ? 'سينا يشتغل على طلبك الآن...' : 'CINA is working on your request...'}</span>
              </div>
            </div>
          )}
        </div>

        {err && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
            {err}
          </div>
        )}

        {/* Voice-First + Photo Upload + Text Composer */}
        <div className="p-3 border-t border-zinc-800 bg-zinc-950/80 flex items-center gap-2">
          <button
            type="button"
            disabled={transcribing || sending}
            onClick={toggleVoiceRecording}
            className={`px-3 h-11 rounded-2xl flex items-center justify-center gap-1.5 shrink-0 transition cursor-pointer disabled:opacity-40 ${
              isRecording
                ? 'bg-rose-600 text-white animate-pulse'
                : 'bg-zinc-900 hover:bg-violet-600/20 border border-zinc-700 text-violet-300'
            }`}
            title={isRecording ? (isAr ? 'إيقاف وإرسال الصوت' : 'Stop & Send Voice') : (isAr ? 'تحدث مع سينا بالصوت' : 'Speak to CINA')}
          >
            {transcribing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isRecording ? (
              <>
                <Square className="w-3.5 h-3.5" />
                <span className="text-[11px] font-mono font-bold">0:{String(recordSeconds).padStart(2, '0')}</span>
              </>
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <label
            className={`w-11 h-11 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition ${
              uploadingRef ? 'opacity-50 pointer-events-none' : ''
            }`}
            title={
              isSongsMode
                ? isAr ? 'رفع صورة مرجعية لغلاف الأغنية' : 'Upload cover reference image'
                : isAr ? 'رفع صورة مرجعية أو ورقة إخراجية (PDF / DOCX / ZIP / TXT)' : 'Upload reference photo or Director Script Sheet (PDF/DOCX/ZIP/TXT)'
            }
          >
            {uploadingRef ? <Loader2 className="w-4 h-4 animate-spin text-violet-400" /> : <Paperclip className="w-4 h-4" />}
            <input
              type="file"
              accept={isSongsMode ? 'image/*' : 'image/*,.pdf,.docx,.zip,.txt,.md,.csv,.json'}
              className="hidden"
              onChange={(e) => {
                handleUploadChatFile(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
          </label>

          <input
            type="text"
            value={input}
            disabled={sending || transcribing}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={
              isRecording
                ? isAr ? 'جاري التسجيل... اضغط المربع للإرسال' : 'Recording... tap square to send'
                : transcribing
                  ? isAr ? 'جاري تحويل صوتك بدقة...' : 'Transcribing voice...'
                  : isSongsMode
                    ? isAr ? 'احكي مع سينا عن الأغنية، الكلمات، التشكيل، الستايل، أو شكل الغلاف...' : 'Ask CINA about lyrics, diacritics, styles, or cover art...'
                    : isAr ? 'احكي مع سينا أو اكتب أمرك (مثلاً: ولّد مؤثر رعد وحطه بالمشهد 2)...' : 'Speak or type your command to CINA...'
            }
            className="flex-1 rounded-2xl bg-zinc-900 border border-zinc-800 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
          />

          <button
            type="button"
            disabled={!input.trim() || sending || transcribing}
            onClick={() => handleSend()}
            className="px-4 h-11 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">{isAr ? 'إرسال' : 'Send'}</span>
          </button>
        </div>
      </section>

      <DomTakConfirmModal
        open={confirmClear}
        lang={lang}
        title={isAr ? 'مسح محادثة سينا؟' : 'Clear CINA Chat?'}
        message={
          isAr
            ? 'سيتم مسح رسائل التشات فقط — مشاريعك ومشاهدك ومراجعك وصوتياتك ستبقى محفوظة بالكامل.'
            : 'Only chat messages will be cleared — your projects, shots, references, and audio assets remain safely saved.'
        }
        confirmLabel={isAr ? 'نعم، مسح المحادثة' : 'Yes, Clear Chat'}
        onCancel={() => setConfirmClear(false)}
        onConfirm={handleClearHistory}
      />
    </div>
  );
};
