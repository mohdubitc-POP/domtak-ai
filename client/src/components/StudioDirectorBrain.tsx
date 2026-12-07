import React, { useRef, useState } from 'react';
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
  Volume2,
  Film,
  Send,
  Tv,
  Smartphone,
  Smile,
  Globe,
  MessageSquare,
  Users
} from 'lucide-react';
import type { Artist } from '../types';
import type { Lang } from '../i18n';

interface StudioDirectorBrainProps {
  lang: Lang;
  artists: Artist[];
}

interface ConceptSuggestion {
  id: string;
  titleAr: string;
  titleEn: string;
  pitchAr: string;
  pitchEn: string;
  stageOrLocation: string;
  recommended?: boolean;
}

interface DirectorScene {
  sceneNumber: number;
  startSec: number;
  endSec: number;
  type: string;
  cameraLabelAr: string;
  dialogueOrLyrics?: string;
  audioSource: string;
  ltxPrompt: string;
}

interface BrainResult {
  directorReply?: string;
  voiceTranscript?: string;
  songAnalysis?: {
    detectedLyricsExcerpt?: string;
    dialect?: string;
    mood?: string;
    detectedInstruments?: string[];
    estimatedBpm?: number;
  };
  suggestions?: ConceptSuggestion[];
  directorPlan?: {
    format?: string;
    projectTitle?: string;
    selectedConcept?: string;
    resolution?: { width: number; height: number; fps: number };
    crowdTalkIntro?: { enabled: boolean; dialect: string; text: string };
    characters?: { name: string; role: string; fluxPortraitPrompt: string }[];
    masterFluxPrompt?: string;
    stageWideFluxPrompt?: string;
    scenes?: DirectorScene[];
  };
}

const FORMAT_CARDS = [
  { id: 'ai_series', ar: 'مسلسل AI', en: 'AI Series', descAr: 'مواسم، حلقات، شخصيات وحوار مشهد بمشهد', descEn: 'Seasons, episodes, characters & dialogue', icon: Tv, needsMusic: false },
  { id: 'music_video', ar: 'فيديو كليب', en: 'Music Video', descAr: 'قصة وسيناريو درامي على كلمات الأغنية', descEn: 'Story-driven music video from lyrics', icon: Film, needsMusic: true },
  { id: 'taks_9_16', ar: 'تَكّات / ريلز', en: 'Taks / Reels 9:16', descAr: 'فيديو عمودي سريع 9:16 بخطّاف قوي', descEn: 'High-retention 9:16 vertical shorts', icon: Smartphone, needsMusic: true },
  { id: 'live_concert', ar: 'حفلة لايف', en: 'Live Stage', descAr: 'مسرح DOMTAK + فرقة متزامنة + جمهور', descEn: 'DOMTAK stage + synced band + crowd', icon: Music, needsMusic: true },
  { id: 'comedy_sketch', ar: 'سكيتش كوميدي', en: 'Comedy Sketch', descAr: 'مشاهد وحوار كوميدي وتوقيت ذكي', descEn: 'Character comedy & punchline beats', icon: Smile, needsMusic: false },
  { id: 'documentary', ar: 'وثائقي / فيلم', en: 'Documentary', descAr: 'سرد صوتي وفصول سينمائية', descEn: 'Narrated documentary & short film', icon: Globe, needsMusic: false }
] as const;

export const StudioDirectorBrain: React.FC<StudioDirectorBrainProps> = ({ lang, artists }) => {
  const isAr = lang === 'ar';

  // Selected Universal Format
  const [format, setFormat] = useState<string>('ai_series');
  const activeFormat = FORMAT_CARDS.find((f) => f.id === format) || FORMAT_CARDS[0];

  // Project Metadata (adapts to Series / Music Video / Reels / Sketch / Doc / Live)
  const [projectTitle, setProjectTitle] = useState('');
  const [seasonNumber, setSeasonNumber] = useState(1);
  const [episodeNumber, setEpisodeNumber] = useState(1);
  const [charactersText, setCharactersText] = useState('');
  const [artistName, setArtistName] = useState(artists[0]?.name || 'The Shadow');

  // Optional Vertex AI Lyria Music Generator (for Music Video / Live / Reels)
  const [musicPrompt, setMusicPrompt] = useState('');
  const [generatingMusic, setGeneratingMusic] = useState(false);
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);
  const [generatedLyriaPrompt, setGeneratedLyriaPrompt] = useState<string | null>(null);

  // Multimodal Inputs
  const [songFile, setSongFile] = useState<File | null>(null);
  const [refImageFile, setRefImageFile] = useState<File | null>(null);
  const [textBrief, setTextBrief] = useState('');

  // Step-by-Step Interactive Conversation with Gemini Brain
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'director'; text: string }[]>([]);

  // Voice Note Recorder (Audio-to-Text)
  const [recording, setRecording] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  // Director Brain Output
  const [directing, setDirecting] = useState(false);
  const [brainResult, setBrainResult] = useState<BrainResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dispatchMsg, setDispatchMsg] = useState<string | null>(null);

  const handleGenerateMusic = async () => {
    if (!musicPrompt.trim()) return;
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
      setGeneratedAudioUrl(data.audioUrl);
      setGeneratedLyriaPrompt(data.lyriaPrompt);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Vertex AI Lyria error');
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
            if (data.detectedFormat && FORMAT_CARDS.some((f) => f.id === data.detectedFormat)) {
              setFormat(data.detectedFormat);
            }
          }
        } catch {
          // Keep voiceBlob attached so /api/brain/direct hears it directly
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setErrorMsg(isAr ? 'يرجى السماح بصلاحية الميكروفون لتسجيل طلبك بالصوت.' : 'Please allow microphone access.');
    }
  };

  const handleRunDirectorBrain = async (selectedConceptTitle = '') => {
    setDirecting(true);
    setErrorMsg(null);
    setDispatchMsg(null);
    const userMessage = selectedConceptTitle
      ? `${isAr ? 'اخترت الفكرة:' : 'Selected concept:'} ${selectedConceptTitle}`
      : textBrief.trim() || (projectTitle ? `${activeFormat.ar}: ${projectTitle}` : `${isAr ? 'اقترح لي أفكار ومشاهد لـ' : 'Suggest concepts for'} ${activeFormat.en}`);

    const nextHistory = [...chatHistory, { role: 'user' as const, text: userMessage }];

    try {
      const fd = new FormData();
      fd.append('artistName', artistName);
      fd.append('format', format);
      if (projectTitle.trim()) fd.append('projectTitle', projectTitle.trim());
      fd.append('seasonNumber', String(seasonNumber));
      fd.append('episodeNumber', String(episodeNumber));
      if (charactersText.trim()) fd.append('charactersText', charactersText.trim());
      if (textBrief.trim()) fd.append('textBrief', textBrief.trim());
      if (selectedConceptTitle) fd.append('selectedConceptTitle', selectedConceptTitle);
      if (chatHistory.length > 0) fd.append('conversationHistory', JSON.stringify(chatHistory));
      if (songFile) fd.append('songAudio', songFile);
      if (voiceBlob) fd.append('voiceBrief', voiceBlob, 'voice-brief.webm');
      if (refImageFile) fd.append('referenceImage', refImageFile);

      const res = await fetch('/api/brain/direct', { method: 'POST', body: fd });
      const data: BrainResult & { error?: string } = await res.json();
      if (!res.ok) throw new Error(data.error || 'Director Brain failed');

      setBrainResult(data);
      const replyText =
        data.directorReply ||
        (isAr
          ? `جهّزتلك خطة الإخراج (${data.directorPlan?.scenes?.length || 0} مشاهد) — احكيلي أي تعديل بالصوت أو الكتابة وبنحدّثها خطوة بخطوة!`
          : `Prepared ${data.directorPlan?.scenes?.length || 0} scenes — tell me any refinement by voice or text!`);
      setChatHistory([...nextHistory, { role: 'director', text: replyText }]);
      setTextBrief('');
      setVoiceBlob(null);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Vertex AI Gemini Director error');
    } finally {
      setDirecting(false);
    }
  };

  const handleDispatchToModal = async () => {
    if (!brainResult?.directorPlan) return;
    setDispatchMsg(null);
    try {
      const res = await fetch('/api/engine/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: format,
          artistName,
          prompt: brainResult.directorPlan.masterFluxPrompt || projectTitle || format,
          payload: brainResult.directorPlan
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Dispatch failed');
      setDispatchMsg(
        isAr
          ? `تم اعتماد خطة الإخراج وإرسالها لمحرك DomTak بنجاح (Job: ${data.job?.id || 'queued'})!`
          : `Director plan queued on DomTak Media Engine (Job: ${data.job?.id || 'queued'})!`
      );
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to dispatch plan');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shadow-lg">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white">
                {isAr ? 'عقل المخرج AI الشامل — لكل خدمات DomTak' : 'Universal AI Director Brain — All DomTak Formats'}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isAr
                  ? 'مسلسلات AI، فيديو كليب، تَكّات/ريلز، حفلات لايف، سكيتشات كوميدية، ووثائقيات — يمشي معك Gemini خطوة بخطوة مشهد بمشهد بالصوت أو الكتابة!'
                  : 'AI Series, Music Videos, Taks/Reels, Live Concerts, Comedy Sketches & Documentaries — Gemini directs with you step-by-step via voice or text.'}
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Vertex AI • Gemini 3 + Lyria
          </span>
        </div>
      </div>

      {/* STEP 0: 6-Format Universal Picker */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {FORMAT_CARDS.map((card) => {
          const Icon = card.icon;
          const active = format === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setFormat(card.id);
                setChatHistory([]);
                setBrainResult(null);
              }}
              className={`text-start p-3.5 rounded-2xl border transition cursor-pointer space-y-1.5 ${
                active
                  ? 'bg-violet-600/20 border-violet-500 shadow-lg'
                  : 'bg-zinc-900/80 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-violet-300' : 'text-zinc-400'}`} />
              <div className="font-extrabold text-xs text-white">{isAr ? card.ar : card.en}</div>
              <div className="text-[11px] text-zinc-400 leading-snug">{isAr ? card.descAr : card.descEn}</div>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-500/30 p-4 text-sm text-rose-300 font-medium">
          {errorMsg}
        </div>
      )}

      {dispatchMsg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-4 text-sm text-emerald-300 font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {dispatchMsg}
        </div>
      )}

      {/* OPTIONAL: Vertex AI Lyria Music Generator (shown for Music Video / Live Concert / Reels) */}
      {activeFormat.needsMusic && (
        <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
          <div className="flex items-center gap-2 font-bold text-white">
            <Music className="w-5 h-5 text-violet-400" />
            <span>{isAr ? 'توليد موسيقى/أغنية جديدة عبر Vertex AI Lyria (اختياري)' : 'Generate New Track via Vertex AI Lyria (Optional)'}</span>
          </div>
          <div className="flex flex-col md:flex-row gap-3">
            <input
              type="text"
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              placeholder={
                isAr
                  ? 'مثال: موسيقى روك-بوب عربية حماسية مع جيتار إلكتروني ودرامز، 105 BPM...'
                  : 'e.g. Emotional Arabic rock-pop ballad with electric guitar, live drums, 105 BPM...'
              }
              className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-3 text-sm text-white"
            />
            <button
              type="button"
              onClick={handleGenerateMusic}
              disabled={generatingMusic || !musicPrompt.trim()}
              className="px-5 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              {generatingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {isAr ? 'توليد موسيقى (Lyria-002)' : 'Generate Music (Lyria-002)'}
            </button>
          </div>
          {generatedAudioUrl && (
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-2">
              <audio controls src={generatedAudioUrl} className="w-full" />
              {generatedLyriaPrompt && <p className="text-[11px] text-zinc-400">Prompt: {generatedLyriaPrompt}</p>}
            </div>
          )}
        </div>
      )}

      {/* Adaptive Project Setup + Multimodal Director Workspace */}
      <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
        <div className="flex items-center gap-2 font-bold text-white">
          <Clapperboard className="w-5 h-5 text-cyan-400" />
          <span>
            {isAr
              ? `إعداد مشروع: ${activeFormat.ar} (يمشي معك Gemini خطوة بخطوة)`
              : `Project Setup: ${activeFormat.en} (Step-by-Step with Gemini)`}
          </span>
        </div>

        {/* Dynamic Fields by Format */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className={format === 'ai_series' ? 'md:col-span-1' : 'md:col-span-2'}>
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
              {format === 'ai_series'
                ? isAr
                  ? 'اسم المسلسل'
                  : 'Series Name'
                : isAr
                ? 'عنوان العمل / الفكرة'
                : 'Project / Video Title'}
            </label>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder={
                format === 'ai_series'
                  ? isAr
                    ? 'مثال: ظلال عمّان'
                    : 'e.g. Shadows of Amman'
                  : isAr
                  ? 'مثال: كليب خذلتني / ريلز تشويقي...'
                  : 'e.g. Midnight Rain Music Video...'
              }
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          {format === 'ai_series' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1.5">{isAr ? 'الموسم' : 'Season'}</label>
                  <input
                    type="number"
                    min={1}
                    value={seasonNumber}
                    onChange={(e) => setSeasonNumber(Number(e.target.value) || 1)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1.5">{isAr ? 'الحلقة' : 'Episode'}</label>
                  <input
                    type="number"
                    min={1}
                    value={episodeNumber}
                    onChange={(e) => setEpisodeNumber(Number(e.target.value) || 1)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                  {isAr ? 'الشخصيات الرئيسية (اختياري)' : 'Main Characters (Optional)'}
                </label>
                <input
                  type="text"
                  value={charactersText}
                  onChange={(e) => setCharactersText(e.target.value)}
                  placeholder={isAr ? 'مثال: طارق (بطل)، ليلى (محققة)' : 'e.g. Tariq, Layla'}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                {isAr ? 'الفنان / البطل' : 'Artist / Lead Talent'}
              </label>
              <input
                type="text"
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          )}
        </div>

        {/* File uploads: Audio (optional) + Reference Image (optional) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center gap-3 p-4 rounded-2xl bg-zinc-950 border border-dashed border-zinc-700 hover:border-violet-500 cursor-pointer transition">
            <Upload className="w-5 h-5 text-violet-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {songFile
                  ? songFile.name
                  : activeFormat.needsMusic
                  ? isAr
                    ? 'ارفع الأغنية ليسمعها Gemini (MP3 / WAV)'
                    : 'Upload Song Audio for Gemini'
                  : isAr
                  ? 'ملف صوت / حوار مرجعي (اختياري)'
                  : 'Audio / Dialogue Reference (Optional)'}
              </div>
              <div className="text-xs text-zinc-400">
                {isAr ? 'يقرأ الكلمات واللهجة والآلات تلقائياً' : 'Auto-reads lyrics, dialect & instruments'}
              </div>
            </div>
            <input type="file" accept="audio/*" className="hidden" onChange={(e) => setSongFile(e.target.files?.[0] || null)} />
          </label>

          <label className="flex items-center gap-3 p-4 rounded-2xl bg-zinc-950 border border-dashed border-zinc-700 hover:border-cyan-500 cursor-pointer transition">
            <ImageIcon className="w-5 h-5 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {refImageFile ? refImageFile.name : isAr ? 'صورة مرجعية Reference للشخصية أو المكان (اختياري)' : 'Character or Location Reference Image (Optional)'}
              </div>
              <div className="text-xs text-zinc-400">
                {isAr ? 'يثبت الشخصية أو الجو البصري بـ FLUX Kontext' : 'Locks character or visual mood via Kontext'}
              </div>
            </div>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => setRefImageFile(e.target.files?.[0] || null)} />
          </label>
        </div>

        {/* Step-by-Step Conversation Thread with Gemini Brain */}
        {chatHistory.length > 0 && (
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-3 max-h-60 overflow-y-auto">
            <div className="text-xs font-bold text-violet-300 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              {isAr ? 'محادثة الإخراج خطوة بخطوة مع Gemini Brain:' : 'Step-by-Step Co-Direction with Gemini Brain:'}
            </div>
            {chatHistory.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-violet-600/15 border border-violet-500/30 text-white'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-200'
                }`}
              >
                <span className="font-extrabold me-1.5">
                  {m.role === 'user' ? (isAr ? 'أنت:' : 'You:') : isAr ? 'المخرج AI:' : 'AI Director:'}
                </span>
                {m.text}
              </div>
            ))}
          </div>
        )}

        {/* Voice-to-Text Mic + Step-by-Step Prompt Input */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-zinc-400">
              {chatHistory.length > 0
                ? isAr
                  ? 'أكمل مع المخرج خطوة بخطوة (عدّل مشهد، غيّر حوار، أضف لقطة بالصوت أو الكتابة):'
                  : 'Continue step-by-step (tweak a scene, change dialogue, add a shot by voice or text):'
                : isAr
                ? 'احكِ فكرتك بالصوت (Audio-to-Text) أو اكتبها — أو اتركها فاضية ليقترح لك Gemini 3 أفكار!'
                : 'Speak your idea (Audio-to-Text), type it, or leave blank for 3 Gemini suggestions!'}
            </label>
            <button
              type="button"
              onClick={toggleRecording}
              disabled={transcribing}
              className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
                recording
                  ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30'
              }`}
            >
              {transcribing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {isAr ? 'جاري تفريغ الصوت...' : 'Transcribing...'}
                </>
              ) : recording ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  {isAr ? 'إيقاف التسجيل وتفريغ الصوت' : 'Stop & Transcribe'}
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  {isAr ? 'احكِ للمخرج بالصوت (Audio-to-Text)' : 'Speak to Director'}
                </>
              )}
            </button>
          </div>
          <textarea
            rows={3}
            value={textBrief}
            onChange={(e) => setTextBrief(e.target.value)}
            placeholder={
              format === 'ai_series'
                ? isAr
                  ? 'مثال: الحلقة الأولى تبدأ بمطاردة في وسط البلد ليلاً، بعدين حوار متوتر في مقهى قديم...'
                  : 'e.g. Episode 1 opens with a night chase downtown, then a tense dialogue in an old cafe...'
                : isAr
                ? 'احكِ بالمايك أو اكتب شو بدك بالمشهد — أو اتركه فاضي عشان Gemini يقترح عليك 3 أفكار!'
                : 'Speak or type your vision — or leave blank for 3 AI concept suggestions!'
            }
            className="w-full rounded-2xl bg-zinc-950 border border-zinc-800 px-4 py-3 text-sm text-white resize-none"
          />
        </div>

        <button
          type="button"
          onClick={() => handleRunDirectorBrain('')}
          disabled={directing}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:opacity-95 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-xl cursor-pointer"
        >
          {directing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
          {directing
            ? isAr
              ? 'جاري التفكير وبناء المشاهد عبر Gemini 3...'
              : 'Gemini 3 is directing your scenes...'
            : chatHistory.length > 0
            ? isAr
              ? 'إرسال التعديل وتحديث المشاهد خطوة بخطوة'
              : 'Send Refinement & Update Scenes'
            : isAr
            ? `ابدأ الإخراج مع Gemini Brain (${activeFormat.ar})`
            : `Start Directing with Gemini Brain (${activeFormat.en})`}
        </button>
      </div>

      {/* Director Output: Analysis + 3 Suggestions + Characters + Scene-by-Scene Storyboard */}
      {brainResult && (
        <div className="space-y-6">
          {brainResult.songAnalysis && (brainResult.songAnalysis.detectedLyricsExcerpt || brainResult.songAnalysis.mood) && (
            <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-3">
              <h3 className="font-bold text-white flex items-center gap-2">
                <Volume2 className="w-5 h-5 text-emerald-400" />
                {isAr ? 'تحليل Gemini Brain' : 'Gemini Brain Analysis'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3">
                  <div className="text-zinc-400">{isAr ? 'اللهجة والمزاج' : 'Dialect & Mood'}</div>
                  <div className="font-bold text-white mt-1">
                    {brainResult.songAnalysis.dialect} • {brainResult.songAnalysis.mood}
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3">
                  <div className="text-zinc-400">{isAr ? 'العناصر / الآلات' : 'Elements / Instruments'}</div>
                  <div className="font-bold text-cyan-300 mt-1">
                    {(brainResult.songAnalysis.detectedInstruments || []).join(' • ') || activeFormat.ar}
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3">
                  <div className="text-zinc-400">{isAr ? 'الفكرة / الكلمات' : 'Theme / Lyrics'}</div>
                  <div className="font-bold text-white mt-1 line-clamp-2">
                    {brainResult.songAnalysis.detectedLyricsExcerpt || '—'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {brainResult.suggestions && brainResult.suggestions.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-bold text-white text-base">
                {isAr ? 'اقتراحات المخرج (اضغط على أي فكرة لتوليد مشاهدها فوراً):' : 'Director Concept Suggestions (Click any):'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {brainResult.suggestions.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleRunDirectorBrain(isAr ? c.titleAr : c.titleEn)}
                    className="text-start rounded-2xl bg-zinc-900/90 hover:border-violet-500 border border-zinc-800 p-4 space-y-2 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm text-white">{isAr ? c.titleAr : c.titleEn}</span>
                      {c.recommended && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300">
                          {isAr ? 'موصى به' : 'Best Fit'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{isAr ? c.pitchAr : c.pitchEn}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {brainResult.directorPlan && (
            <div className="rounded-3xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-extrabold text-white flex items-center gap-2">
                  <Film className="w-5 h-5 text-violet-400" />
                  {isAr
                    ? `السيناريو والمشاهد: ${brainResult.directorPlan.projectTitle || brainResult.directorPlan.selectedConcept || ''}`
                    : `Storyboard: ${brainResult.directorPlan.projectTitle || brainResult.directorPlan.selectedConcept || ''}`}
                  {brainResult.directorPlan.resolution && (
                    <span className="text-xs font-semibold text-cyan-300">
                      ({brainResult.directorPlan.resolution.width}×{brainResult.directorPlan.resolution.height})
                    </span>
                  )}
                </h3>
                <button
                  type="button"
                  onClick={handleDispatchToModal}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {isAr ? 'اعتماد وإرسال للتنفيذ على Modal H100' : 'Approve & Execute on Modal H100'}
                </button>
              </div>

              {brainResult.directorPlan.characters && brainResult.directorPlan.characters.length > 0 && (
                <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    {isAr ? 'الشخصيات المثبتة (Kontext Character Lock):' : 'Locked Characters:'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {brainResult.directorPlan.characters.map((ch, idx) => (
                      <span key={idx} className="px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-white font-semibold">
                        {ch.name} ({ch.role})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {brainResult.directorPlan.crowdTalkIntro?.enabled && brainResult.directorPlan.crowdTalkIntro.text && (
                <div className="rounded-2xl bg-violet-500/10 border border-violet-500/30 p-3.5 text-xs">
                  <span className="font-bold text-violet-300">
                    {isAr ? 'مقدمة الكلام مع الجمهور (Voice Clone): ' : 'Live Crowd-Talk Intro: '}
                  </span>
                  <span className="text-white">{brainResult.directorPlan.crowdTalkIntro.text}</span>
                </div>
              )}

              <div className="space-y-2.5">
                {(brainResult.directorPlan.scenes || []).map((sc) => (
                  <div
                    key={sc.sceneNumber}
                    className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-violet-600 text-white text-[11px] font-bold">
                        #{sc.sceneNumber}
                      </span>
                      <span className="text-xs font-bold text-white">{sc.cameraLabelAr || sc.type}</span>
                      <span className="text-[11px] text-cyan-300 font-semibold">
                        {sc.startSec}s → {sc.endSec}s
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-[10px] text-zinc-300">
                        Audio: {sc.audioSource}
                      </span>
                    </div>
                    {sc.dialogueOrLyrics && (
                      <div className="text-xs font-semibold text-amber-300">
                        💬 {sc.dialogueOrLyrics}
                      </div>
                    )}
                    <p className="text-xs text-zinc-400 leading-relaxed">{sc.ltxPrompt}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
