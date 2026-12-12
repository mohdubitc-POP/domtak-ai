import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cpu,
  Film,
  Fingerprint,
  Images,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';
import type { Artist, CharacterLoraJob, CharacterLoraMode } from '../types';
import type { Lang } from '../i18n';
import {
  createLoraJob,
  deleteLoraJob,
  fetchLoraJobs,
  triggerLoraAngles,
  triggerLoraMotion,
  triggerLoraTrain
} from '../api';
import { DomTakSelect } from './DomTakSelect';

interface CharacterLoraStudioProps {
  lang: Lang;
  artists: Artist[];
  onArtistUpdated: () => void;
}

export const CharacterLoraStudio: React.FC<CharacterLoraStudioProps> = ({
  lang,
  artists,
  onArtistUpdated
}) => {
  const ar = lang === 'ar';
  const selectableArtists = artists.filter((a) => a.accountType !== 'ai_label');
  const [selectedArtistId, setSelectedArtistId] = useState<string>(
    selectableArtists[0]?.id || artists[0]?.id || ''
  );
  const [mode, setMode] = useState<CharacterLoraMode>('single_photo_expand');
  const [triggerToken, setTriggerToken] = useState('');
  const [identifaiAssetId, setIdentifaiAssetId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [clipFiles, setClipFiles] = useState<File[]>([]);

  // Mandatory Character Rules Sheet checkboxes
  const [ruleLighting, setRuleLighting] = useState(false);
  const [ruleNoWatermark, setRuleNoWatermark] = useState(false);
  const [ruleIpOwnership, setRuleIpOwnership] = useState(false);
  const allRulesAccepted = ruleLighting && ruleNoWatermark && ruleIpOwnership;

  const [jobs, setJobs] = useState<CharacterLoraJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedArtist = artists.find((a) => a.id === selectedArtistId) || null;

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
    if (!selectedArtistId && (selectableArtists[0]?.id || artists[0]?.id)) {
      setSelectedArtistId(selectableArtists[0]?.id || artists[0]?.id);
    }
  }, [artists.length]);

  useEffect(() => {
    if (selectedArtistId) loadJobs(selectedArtistId);
  }, [selectedArtistId]);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedArtistId) {
      setErrorMsg(ar ? 'اختر فناناً أو شخصية أولاً.' : 'Select an artist or persona first.');
      return;
    }
    if (!allRulesAccepted) {
      setErrorMsg(
        ar
          ? 'يجب الموافقة على جميع بنود ورقة شروط الشخصية وحقوق الملكية قبل المتابعة.'
          : 'Please accept all Character Rules & IP ownership terms before continuing.'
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
    if ((mode === 'pro_multi_angle' || mode === 'single_photo_expand') && !identifaiAssetId.trim()) {
      setErrorMsg(
        ar
          ? 'الشخصيات القادمة من عندك يجب توثيقها أولاً في IDENTAY.com وإدخال رقم شهادة الأصل (IDENTAY Asset ID) قبل التدريب أو النشر.'
          : 'Client-owned characters must be certified on IDENTAY.com first. Enter your IDENTAY Asset Certificate ID to continue.'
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
      const fd = new FormData();
      fd.append('artistId', selectedArtistId);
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
        ar
          ? 'تم إنشاء ملف تثبيت الشخصية بنجاح! يمكنك الآن تشغيل مراحل التوسيع والحركة والتدريب بالترتيب.'
          : 'Character setup created! You can now run each stage in order.'
      );
      await loadJobs(selectedArtistId);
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
    try {
      if (stage === 'angles') {
        await triggerLoraAngles(jobId);
        setSuccessMsg(
          ar
            ? 'تم توليد ورقة الزوايا المتعددة! راجع الصور أدناه قبل توليد فيديوهات الحركة.'
            : 'Multi-angle sheet generated! Review the angles below before generating motion clips.'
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
            ? 'تم تدريب وتثبيت الشخصية على سينا ستوديو وتوثيقها على IDENTAY.com! يمكنك الآن استدعاؤها باسمها مباشرة في سينا دايركتور.'
            : 'Character trained on CINA Studio and verified on IDENTAY.com! You can now call it by name directly in CINA Director.'
        );
        onArtistUpdated();
      }
      await loadJobs(selectedArtistId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pipeline stage failed');
      await loadJobs(selectedArtistId);
    } finally {
      setBusyJobId(null);
      setBusyStage(null);
    }
  };

  const handleDelete = async (jobId: string) => {
    await deleteLoraJob(jobId);
    await loadJobs(selectedArtistId);
  };

  const statusLabel = (s: CharacterLoraJob['status']) => {
    const map: Record<CharacterLoraJob['status'], { ar: string; en: string; cls: string }> = {
      draft: { ar: 'مسودة — جاهز لتوليد الزوايا', en: 'Draft — Ready for Angles', cls: 'bg-zinc-800 text-zinc-300 border-zinc-700' },
      angles_ready: { ar: 'الزوايا جاهزة — بانتظار فيديوهات الحركة', en: 'Angles Ready — Next: 4 Motion Clips', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
      motion_ready: { ar: 'الزوايا + الحركة جاهزة للتدريب', en: 'Dataset + Motion Ready for CINA Training', cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
      training: { ar: 'جاري تدريب الشخصية على سينا ستوديو...', en: 'Training Character on CINA Studio...', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
      completed: { ar: 'مثبّت ومسجّل على IDENTAY', en: 'Locked & Registered on IDENTAY', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
      failed: { ar: 'توقف بخطأ — أعد المحاولة', en: 'Failed — Retry', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' }
    };
    return map[s] || map.draft;
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-violet-950/80 via-zinc-900 to-cyan-950/70 border border-zinc-800 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold text-cyan-300 uppercase tracking-wider">
            <Fingerprint className="w-4 h-4" />
            {ar ? 'هوية الشخصية وتدريب سينا ستوديو — IDENTAY.com' : 'IDENTAY.com Character Identity & CINA Studio Training'}
          </div>
          <h2 className="text-xl md:text-2xl font-extrabold text-white mt-1">
            {ar
              ? 'ثبّت شخصيتك على سينا ستوديو ونادِها باسمها في أي وقت'
              : 'Lock Your Character on CINA Studio & Call It By Name Anytime'}
          </h2>
          <p className="text-xs md:text-sm text-zinc-300 mt-1 max-w-3xl">
            {ar
              ? 'صورة واحدة لا تكفي لتثبيت شخصية سينمائية. يتم تخزين هوية واسم الشخصية عندك وتدريبها على سينا ستوديو (زوايا متعددة + مقاطع حركة) لتستدعيها باسمها فقط داخل سينا دايركتور.'
              : 'A single photo is never enough for cinematic consistency. Your Character Identity and Name are saved in your account and trained on CINA Studio (multi-angle + motion clips) so you simply call it by name inside CINA Director.'}
          </p>
        </div>

        {/* Artist Selector */}
        <div className="w-full lg:w-72 shrink-0 space-y-1.5">
          <label className="text-[11px] font-bold text-zinc-300 uppercase">
            {ar ? 'اختر الفنان / الشخصية' : 'Target Artist / Persona'}
          </label>
          <DomTakSelect
            value={selectedArtistId}
            onChange={setSelectedArtistId}
            searchable
            searchPlaceholder={ar ? 'ابحث عن فنان...' : 'Search artist...'}
            options={(selectableArtists.length ? selectableArtists : artists).map((a) => ({
              value: a.id,
              label: `${a.name} (${a.handle})${a.loraPath ? (ar ? ' — مثبّت' : ' — Locked') : ''}`,
              keywords: `${a.name} ${a.handle} ${a.genre}`
            }))}
          />
          {selectedArtist?.loraPath && (
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              {ar ? 'الشخصية مسجّلة:' : 'Registered Character:'}{' '}
              <span className="font-mono text-[10px] truncate max-w-[180px]">{selectedArtist.loraPath}</span>
            </div>
          )}
        </div>
      </div>

      {/* 3 Entry Path Selector Cards */}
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
            {ar ? 'عندي صورة وحدة (توسيع تلقائي + فيديو)' : 'Single Photo -> Auto Sheet + Motion'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            {ar
              ? 'ارفع صورة أمامية واحدة وفق ورقة الشروط؛ نولّد لك كل الزوايا لتوافق عليها، ثم نجهّز مقاطع الحركة وندرّبها على سينا ستوديو.'
              : 'Upload 1 clean portrait under our rules; we generate all angles for your approval, then motion clips & CINA Studio training.'}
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

      {/* Creation Form */}
      <form onSubmit={handleCreateJob} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5">
              {ar ? 'اسم استدعاء الشخصية في سينا دايركتور' : 'Character Call Name (in CINA Director)'}
            </label>
            <input
              type="text"
              value={triggerToken}
              onChange={(e) => setTriggerToken(e.target.value)}
              placeholder={ar ? 'مثال: زيد أو zaid — تناديها بهذا الاسم فقط' : 'e.g. zaid — simply call your character by this name'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>
          {mode === 'generate_new' && (
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {ar ? 'وصف الشخصية الجديدة بالتفصيل' : 'Detailed New Character Description'}
              </label>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  ar
                    ? 'شاب عربي في الثلاثين، لحية خفيفة مرتبة، جاكيت عصري داكن، إضاءة استوديو سينمائية...'
                    : 'Charismatic 30yo Arab male artist, short neat beard, modern dark jacket, studio lighting...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-fuchsia-500"
              />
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
                    ? 'رفع صورة أمامية واحدة واضحة للشخصية'
                    : 'Upload 1 Clean Front Portrait'}
                </span>
                <span className="text-[11px] font-semibold text-cyan-300">
                  {photoFiles.length} {ar ? 'ملف' : 'files'}
                </span>
              </div>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple={mode === 'pro_multi_angle'}
                onChange={(e) => setPhotoFiles(Array.from(e.target.files || []))}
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

        {/* Mandatory IdentifAI Verification & Direct Account Link Gate */}
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <ShieldCheck className="w-4 h-4" />
              {ar
                ? 'إلزامي: توثيق الهوية وتسجيل الأصل على IDENTAY.com'
                : 'Mandatory: IDENTAY.com Account & Asset IP Registration'}
            </div>
            <a
              href="https://identay.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-bold transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {ar ? 'تسجيل وتوثيق على IDENTAY.com' : 'Register & Certify on IDENTAY.com'}
            </a>
          </div>
          <p className="text-[11px] text-zinc-300 leading-relaxed">
            {ar
              ? 'أول مرة تسجّل فيها (كمبدع فردي أو كاستوديو إنتاج — لكل منهما مسار توثيق خاص) يجب ربط حسابك بـ IDENTAY.com. أي شخصية قادمة من عندك (أو أغنية/صوت ترفعه للمنصة) يجب توثيقها أولاً في IDENTAY.com للحصول على رقم شهادة الأصل.'
              : 'First-time Creators (Individual KYC) and Production Studios (Commercial Registry KYC) must verify & link their IDENTAY.com account. Every client-owned character (and every uploaded song/audio track) must carry an IDENTAY Asset Certificate ID.'}
          </p>
          {mode !== 'generate_new' ? (
            <div>
              <label className="block text-[11px] font-bold text-amber-200 mb-1">
                {ar
                  ? 'رقم شهادة توثيق الشخصية على IDENTAY.com (إلزامي للشخصيات المرفوعة) *'
                  : 'IDENTAY.com Character Certificate ID (Required for Uploaded Characters) *'}
              </label>
              <input
                type="text"
                value={identifaiAssetId}
                onChange={(e) => setIdentifaiAssetId(e.target.value)}
                placeholder="IDTY-CHAR-2026-XXXXXX"
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-950 border border-amber-500/40 text-xs font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          ) : (
            <div className="text-[11px] text-emerald-300 font-medium">
              {ar
                ? 'في مسار «توليد شخصية جديدة»، سيتم تسجيل هوية الشخصية واسمها تلقائياً في حسابك المربوط على IDENTAY.com فور اكتمال التدريب.'
                : 'In "Generate New Character" mode, the approved Character Identity & name are automatically registered to your linked IDENTAY.com vault upon completion.'}
            </div>
          )}
        </div>

        {/* Mandatory Character Rules Agreement ("ورقة شروط الشخصية") */}
        <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <ShieldCheck className="w-4 h-4" />
            {ar ? 'ورقة شروط تثبيت الشخصية وحقوق IDENTAY.com (إلزامي)' : 'Character Quality Rules & IDENTAY.com IP Agreement (Required)'}
          </div>
          <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={ruleLighting}
              onChange={(e) => setRuleLighting(e.target.checked)}
              className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-violet-600"
            />
            <span>
              {ar
                ? 'الصورة واضحة بإنارة نظيفة ووجه مكشوف بالكامل (بدون نظارات شمسية، بدون فلاتر مبالغ فيها، وبدون قص للرأس).'
                : 'Clear lighting and unobstructed face (no sunglasses, heavy beauty filters, or cropped head).'}
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={ruleNoWatermark}
              onChange={(e) => setRuleNoWatermark(e.target.checked)}
              className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-violet-600"
            />
            <span>
              {ar
                ? 'خالية تماماً من العلامات المائية أو النصوص أو صور أشخاص حقيقيين دون إذن خطي.'
                : 'Zero watermarks, text overlays, or unauthorized likenesses of real third parties.'}
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={ruleIpOwnership}
              onChange={(e) => setRuleIpOwnership(e.target.checked)}
              className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-violet-600"
            />
            <span>
              {ar
                ? 'أقرّ بملكيتي الكاملة لحقوق الشخصية وأوافق على تجهيز الزوايا ومقاطع الحركة لتدريبها على سينا ستوديو وتوثيقها على IDENTAY.com.'
                : 'I confirm full IP ownership and approve generating multi-angle sheets & motion clips for CINA Studio training and IDENTAY.com registration.'}
            </span>
          </label>
        </div>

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
              ? 'ملاحظة: إنشاء الملف مجاني تماماً؛ لا يتم استهلاك أي GPU إلا عند ضغطك على أزرار المراحل أدناه.'
              : 'Note: Creating a draft job uses zero GPU; compute only runs when you explicitly click a pipeline stage below.'}
          </div>
          <button
            type="submit"
            disabled={submitting || !allRulesAccepted}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
            {ar ? 'إنشاء ملف تثبيت الشخصية' : 'Create Character Identity'}
          </button>
        </div>
      </form>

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
              return (
                <div key={job.id} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs font-bold text-violet-300">
                        {job.triggerToken}
                      </span>
                      {job.identifaiAssetId && (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 font-mono text-[11px] font-bold text-amber-300">
                          IDENTAY: {job.identifaiAssetId}
                        </span>
                      )}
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

                  {/* Source / Angle Sheet Previews */}
                  {(job.angleSheet.length > 0 || job.sourcePhotos.length > 0) && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-zinc-400">
                        {job.angleSheet.length > 0
                          ? ar
                            ? `ورقة الزوايا المعتمدة (${job.angleSheet.length} صور)`
                            : `Multi-Angle Sheet (${job.angleSheet.length} images)`
                          : ar
                          ? `الصورة المصدرية (${job.sourcePhotos.length})`
                          : `Source Portrait (${job.sourcePhotos.length})`}
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {(job.angleSheet.length > 0 ? job.angleSheet : job.sourcePhotos).map((img, i) => (
                          <div key={i} className="aspect-square rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 relative">
                            <img src={img.url} alt="" className="w-full h-full object-cover" />
                            {'label' in img && img.label && (
                              <div className="absolute bottom-0 inset-x-0 bg-black/70 px-1.5 py-0.5 text-[10px] text-white truncate">
                                {img.label}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Motion Clips Summary */}
                  {job.motionClips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-cyan-300">
                      <Film className="w-4 h-4" />
                      <span className="font-bold">
                        {ar
                          ? `تم تجهيز ${job.motionClips.length} مقاطع حركة (49 إطار) لتثبيت الوجه أثناء المشي:`
                          : `${job.motionClips.length} Motion Clips (49f) Ready:`}
                      </span>
                      {job.motionClips.map((c, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-[11px]">
                          {c.label}
                        </span>
                      ))}
                    </div>
                  )}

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

                  {/* Stage Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-zinc-800">
                    {job.mode !== 'pro_multi_angle' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => runStage(job.id, 'angles')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold transition cursor-pointer disabled:opacity-40"
                      >
                        {isBusy && busyStage === 'angles' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        {ar ? 'المرحلة 1: تجهيز زوايا الشخصية' : 'Stage 1: Generate Multi-Angle Sheet'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy || (job.angleSheet.length === 0 && job.sourcePhotos.length < 6)}
                      onClick={() => runStage(job.id, 'motion')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-200 text-xs font-bold transition cursor-pointer disabled:opacity-40"
                    >
                      {isBusy && busyStage === 'motion' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Film className="w-3.5 h-3.5" />
                      )}
                      {ar ? 'المرحلة 2: توليد 4 فيديوهات حركة (49 إطار)' : 'Stage 2: Generate 4 Motion Clips (49f)'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || (job.angleSheet.length === 0 && job.sourcePhotos.length < 4)}
                      onClick={() => runStage(job.id, 'train')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-40"
                    >
                      {isBusy && busyStage === 'train' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Cpu className="w-3.5 h-3.5" />
                      )}
                      {ar ? 'المرحلة 3: تدريب وتثبيت الشخصية على سينا ستوديو' : 'Stage 3: Train & Lock Character on CINA Studio'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
