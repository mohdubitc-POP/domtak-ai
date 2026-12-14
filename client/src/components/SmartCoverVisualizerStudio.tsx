import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  CheckCircle2,
  Loader2,
  Palette,
  Sliders,
  Sparkles,
  Video,
  Wand2
} from 'lucide-react';
import type { Lang } from '../i18n';
import { CreditConfirmModal, DomTakPricePill, emitCreditsUpdated } from './CreditConfirmModal';

interface VisualStylePreset {
  id: string;
  nameAr: string;
  nameEn: string;
  badgeAr: string;
  badgeEn: string;
  descAr: string;
  descEn: string;
  previewUrl: string | null;
  swatchGradient: string;
}

interface EqualizerPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
}

interface EqualizerColor {
  id: string;
  nameAr: string;
  nameEn: string;
  hex: string;
}

interface SmartCoverVisualizerStudioProps {
  lang: Lang;
  audioFile: File | null;
  coverFile: File | null;
  coverPreview: string | null;
  onGeneratedCover: (coverUrl: string, coverAsFile: File) => void;
  onRenderedVisualizerVideo: (videoUrl: string, videoAsFile: File) => void;
}

export const SmartCoverVisualizerStudio: React.FC<SmartCoverVisualizerStudioProps> = ({
  lang,
  audioFile,
  coverFile,
  coverPreview,
  onGeneratedCover,
  onRenderedVisualizerVideo
}) => {
  const ar = lang === 'ar';
  const [expanded, setExpanded] = useState(false);
  const [styles, setStyles] = useState<VisualStylePreset[]>([]);
  const [equalizers, setEqualizers] = useState<EqualizerPreset[]>([]);
  const [colors, setColors] = useState<EqualizerColor[]>([]);

  const [selectedStyleId, setSelectedStyleId] = useState<string>('oil_over_photo_relief');
  const [userPrompt, setUserPrompt] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '1:1'>('16:9');
  const [generatingCover, setGeneratingCover] = useState(false);
  const [confirmCoverOpen, setConfirmCoverOpen] = useState(false);
  const [coverCreditCost, setCoverCreditCost] = useState<number>(15);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [generatedCoverUrl, setGeneratedCoverUrl] = useState<string | null>(null);

  const [enableEqualizerVideo, setEnableEqualizerVideo] = useState(true);
  const [selectedEqStyle, setSelectedEqStyle] = useState<string>('bottom_bars');
  const [selectedEqColor, setSelectedEqColor] = useState<string>('cyan');
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);
  const [renderedVideoFile, setRenderedVideoFile] = useState<File | null>(null);
  const [videoApproved, setVideoApproved] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/studio/cover-styles')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setStyles(data.styles || []);
        setEqualizers(data.equalizers || []);
        setColors(data.colors || []);
      })
      .catch(() => {});

    const tok = localStorage.getItem('domtak_token');
    if (tok) {
      fetch('/api/credits/ledger', { headers: { Authorization: `Bearer ${tok}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((w) => {
          if (!w) return;
          const bal = w.wallet?.balance_credits ?? w.wallet?.balanceCredits;
          if (typeof bal === 'number') setCreditBalance(bal);
          const covSvc = (w.pricing || []).find?.((p: { actionType?: string; action_type?: string }) => (p.actionType || p.action_type) === 'smart_cover');
          if (covSvc && typeof covSvc.credits === 'number') setCoverCreditCost(covSvc.credits);
        })
        .catch(() => {});
    }
  }, []);

  const activeStyle = styles.find((s) => s.id === selectedStyleId) || styles[0] || null;
  const isAudioSelected =
    Boolean(audioFile) &&
    (audioFile!.type.startsWith('audio/') || /\.(mp3|wav|flac|m4a|ogg)$/i.test(audioFile!.name));

  const executeGenerateCover = async () => {
    setConfirmCoverOpen(false);
    setErrorMsg(null);
    setStatusMsg(null);
    setGeneratingCover(true);
    try {
      const token = localStorage.getItem('domtak_token');
      const res = await fetch('/api/studio/generate-cover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          styleId: selectedStyleId,
          userPrompt: userPrompt.trim(),
          aspectRatio,
          reserveEqualizerSpace: enableEqualizerVideo && selectedEqStyle !== 'none'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cover generation failed');

      setGeneratedCoverUrl(data.coverUrl);
      if (typeof data.balanceCredits === 'number') setCreditBalance(data.balanceCredits);
      emitCreditsUpdated();
      // Fetch image blob so CreatorStudio attaches it directly as cover File
      const imgResp = await fetch(data.coverUrl);
      const blob = await imgResp.blob();
      const fileObj = new File([blob], `domtak-cover-${selectedStyleId}.png`, { type: 'image/png' });
      onGeneratedCover(data.coverUrl, fileObj);
      setStatusMsg(
        ar
          ? `تم توليد الكفر بنجاح خلال ${data.elapsedSeconds || 8} ثواني وإرفاقه تلقائياً بالإصدار!`
          : `Cover generated in ${data.elapsedSeconds || 8}s and automatically attached to your release!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate cover');
    } finally {
      setGeneratingCover(false);
    }
  };

  const handleRenderVisualizerVideo = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!audioFile || !isAudioSelected) {
      setErrorMsg(
        ar
          ? 'اختر ملف الأغنية الصوتي (MP3 / WAV / FLAC) بالأسفل أولاً لتجهيز فيديو الإيكولايزر.'
          : 'Select an audio file (MP3 / WAV / FLAC) below first to render your equalizer video.'
      );
      return;
    }
    if (!coverFile && !generatedCoverUrl) {
      setErrorMsg(
        ar
          ? 'ولّد كفر بالذكاء الاصطناعي أو ارفع صورة كفر أولاً.'
          : 'Generate an AI cover or upload a cover image first.'
      );
      return;
    }

    setRenderingVideo(true);
    try {
      const token = localStorage.getItem('domtak_token');
      const fd = new FormData();
      fd.append('audio', audioFile);
      if (coverFile) fd.append('cover', coverFile);
      if (generatedCoverUrl) fd.append('coverUrl', generatedCoverUrl);
      fd.append('equalizerStyle', enableEqualizerVideo ? selectedEqStyle : 'none');
      fd.append('equalizerColor', selectedEqColor);

      const res = await fetch('/api/studio/render-visualizer', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Visualizer render failed');

      setRenderedVideoUrl(data.videoUrl);
      setVideoApproved(false);
      const vidResp = await fetch(data.videoUrl);
      const blob = await vidResp.blob();
      const vidFile = new File([blob], `domtak-visualizer-${Date.now()}.mp4`, { type: 'video/mp4' });
      setRenderedVideoFile(vidFile);
      setStatusMsg(
        ar
          ? `تم تجهيز المعاينة خلال ${data.elapsedSeconds || 2} ثانية — شغّل الفيديو بالأسفل واضغط "موافقة واعتماد" إذا أعجبك شكله.`
          : `Preview ready in ${data.elapsedSeconds || 2}s — watch below and click "Approve & Use" if you like it.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to render video');
    } finally {
      setRenderingVideo(false);
    }
  };

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="rounded-2xl bg-gradient-to-br from-violet-950/35 via-zinc-950 to-cyan-950/25 border border-violet-500/30 p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-violet-600/25 border border-violet-500/40 flex items-center justify-center text-violet-300">
            <Wand2 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
              {ar ? 'استوديو الكفر الذكي وفيديو الإيكولايزر المتحرك' : 'Smart Cover & Beat-Equalizer Video Studio'}
              <DomTakPricePill credits={coverCreditCost} lang={lang} />
              <DomTakPricePill credits={0} lang={lang} />
            </h3>
            <p className="text-[11px] text-zinc-400">
              {ar
                ? 'اختر ثيم بصري + أضف وصفك (البرومبت) لتوليد كفر احترافي، وحوّل أغنيتك الصوتية لفيديو HD بإيكولايزر يتحرك على الإيقاع أو بدونه.'
                : 'Pick a visual theme + write your custom prompt to generate cover art, and optionally turn your audio song into a beat-synced HD video.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 cursor-pointer"
        >
          {expanded ? (ar ? 'إخفاء المساعد' : 'Collapse') : ar ? 'فتح المساعد الذكي' : 'Open Smart Studio'}
        </button>
      </div>

      {expanded && (
        <div className="space-y-5">
          {/* Step 1: Multi-Theme Visual Picker (8 Diverse Themes) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-violet-400" />
                {ar ? '1) اختر الثيم البصري للكفر (8 ستايلات متنوعة):' : '1) Choose Visual Cover Theme (8 Diverse Styles):'}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAspectRatio('16:9')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                    aspectRatio === '16:9'
                      ? 'bg-violet-600 text-white border-violet-500'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                  }`}
                >
                  {ar ? '16:9 (فيديو وتلفزيون)' : '16:9 (Video / TV)'}
                </button>
                <button
                  type="button"
                  onClick={() => setAspectRatio('1:1')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                    aspectRatio === '1:1'
                      ? 'bg-violet-600 text-white border-violet-500'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                  }`}
                >
                  {ar ? '1:1 (كفر ألبوم صوتي)' : '1:1 (Audio Album)'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {styles.map((st) => {
                const active = st.id === selectedStyleId;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStyleId(st.id)}
                    className={`text-start rounded-xl overflow-hidden border transition cursor-pointer group ${
                      active
                        ? 'border-violet-400 ring-2 ring-violet-500/40 bg-violet-500/15'
                        : 'border-zinc-800 hover:border-zinc-600 bg-zinc-900/70'
                    }`}
                  >
                    <div className={`relative h-20 w-full bg-gradient-to-br ${st.swatchGradient} overflow-hidden`}>
                      {st.previewUrl ? (
                        <img
                          src={st.previewUrl}
                          alt={ar ? st.nameAr : st.nameEn}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-black/15">
                          <Sparkles className="w-5 h-5 text-white/80" />
                        </div>
                      )}
                      <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-white">
                        {ar ? st.badgeAr : st.badgeEn}
                      </span>
                      {active && (
                        <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-violet-600 text-white flex items-center justify-center shadow">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                    <div className="p-2">
                      <div className="text-[11px] font-bold text-white line-clamp-1">
                        {ar ? st.nameAr : st.nameEn}
                      </div>
                      <div className="text-[10px] text-zinc-400 line-clamp-2 mt-0.5 leading-snug">
                        {ar ? st.descAr : st.descEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Custom Prompt on Top of Selected Theme */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              {ar
                ? `2) اكتب وصفك الخاص (البرومبت) فوق ثيم "${activeStyle?.nameAr || ''}":`
                : `2) Write Your Custom Prompt on top of "${activeStyle?.nameEn || ''}":`}
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                placeholder={
                  ar
                    ? 'مثال: عازف عود بملابس تراثية مع سماعات ونظارة نيون وعازف ساكسفون بالخلف...'
                    : 'e.g. Middle Eastern Oud virtuoso in studio headphones with a saxophonist in the background...'
                }
                className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-violet-500"
              />
              <button
                type="button"
                disabled={generatingCover}
                onClick={() => setConfirmCoverOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-extrabold transition cursor-pointer shrink-0"
              >
                {generatingCover ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {ar ? 'جاري التوليد...' : 'Generating...'}
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>{ar ? 'توليد الكفر الآن' : 'Generate Cover'}</span>
                    <DomTakPricePill credits={coverCreditCost} lang={lang} />
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Step 3: Optional Audio-to-Video Beat-Synced Equalizer */}
          <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <AudioLines className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-bold text-white">
                  {ar ? '3) فيديو الإيكولايزر المتحرك على الإيقاع (اختياري):' : '3) Beat-Synced Equalizer HD Video (Optional):'}
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableEqualizerVideo}
                  onChange={(e) => setEnableEqualizerVideo(e.target.checked)}
                  className="accent-cyan-500 w-4 h-4 cursor-pointer"
                />
                {ar ? 'تفعيل الإيكولايزر المتحرك على الإيقاع' : 'Enable Beat-Synced Equalizer'}
              </label>
            </div>

            {enableEqualizerVideo && (
              <div className="space-y-3">
                {/* 4 Equalizer Shapes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {equalizers.map((eq) => {
                    const active = selectedEqStyle === eq.id;
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => setSelectedEqStyle(eq.id)}
                        className={`text-start p-2.5 rounded-xl border transition cursor-pointer ${
                          active
                            ? 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-zinc-900/70 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                        }`}
                      >
                        <div className="text-xs font-bold flex items-center justify-between gap-1">
                          <span>{ar ? eq.nameAr : eq.nameEn}</span>
                          {active && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-1 leading-snug">{ar ? eq.descAr : eq.descEn}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Equalizer Accent Color + Render Action */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1">
                      <Sliders className="w-3.5 h-3.5" /> {ar ? 'لون الإيكولايزر:' : 'Color:'}
                    </span>
                    {colors.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedEqColor(c.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                          selectedEqColor === c.id
                            ? 'bg-white text-black border-white'
                            : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-zinc-500'
                        }`}
                      >
                        {ar ? c.nameAr : c.nameEn}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={renderingVideo}
                    onClick={handleRenderVisualizerVideo}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 disabled:opacity-60 text-white text-xs font-extrabold transition cursor-pointer shrink-0"
                  >
                    {renderingVideo ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {ar ? 'جاري تركيب الإيكولايزر...' : 'Rendering HD Video...'}
                      </>
                    ) : (
                      <>
                        <Video className="w-4 h-4" />
                        <span>{ar ? 'تحويل الأغنية لفيديو HD بإيكولايزر' : 'Render Beat-Equalizer HD Video'}</span>
                        <DomTakPricePill credits={0} lang={lang} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Inline Rendered Video Preview + Explicit Creator Approval */}
            {renderedVideoUrl && (
              <div className="pt-2 space-y-2.5">
                <div className="text-[11px] font-bold text-cyan-300 flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5" />
                  {ar
                    ? 'معاينة الكفر المتحرك مع الإيكولايزر — شاهده واسمعه ثم وافق عليه:'
                    : 'Preview your Beat-Equalizer Cover Video — watch & approve before publishing:'}
                </div>
                <video
                  src={renderedVideoUrl}
                  controls
                  className="w-full max-w-xl rounded-xl border border-zinc-700 bg-black aspect-video"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={!renderedVideoFile}
                    onClick={() => {
                      if (!renderedVideoFile || !renderedVideoUrl) return;
                      onRenderedVisualizerVideo(renderedVideoUrl, renderedVideoFile);
                      setVideoApproved(true);
                      setStatusMsg(
                        ar
                          ? 'تمت الموافقة واعتماد فيديو الإيكولايزر للإصدار — اضغط "نشر الإصدار" بالأسفل لحفظه (خاص قيد فحص IDENTAY).'
                          : 'Approved & attached! Click "Publish Release" below to save it as Private pending IDENTAY checks.'
                      );
                    }}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      videoApproved
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-black'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {videoApproved
                      ? ar
                        ? 'تمت الموافقة والاعتماد للنشر'
                        : 'Approved & Attached'
                      : ar
                      ? 'موافقة واعتماد هذا الفيديو للنشر'
                      : 'Approve & Use This Video'}
                  </button>
                </div>
              </div>
            )}

            {/* Status / Error Feedback */}
            {statusMsg && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {errorMsg}
              </div>
            )}
          </div>

          {coverPreview && !renderedVideoUrl && (
            <div className="text-[11px] text-zinc-400">
              {ar
                ? 'ملاحظة: بمجرد اختيار ملف الأغنية الصوتي بالأسفل والضغط على "تحويل الأغنية لفيديو HD بإيكولايزر"، يتم دمج الكفر مع الإيكولايزر المتحرك تلقائياً وإرفاقه للنشر.'
                : 'Tip: Once you attach your audio track below and click "Render Beat-Equalizer HD Video", your cover + live equalizer are merged and auto-attached for publishing.'}
            </div>
          )}
        </div>
      )}
      <CreditConfirmModal
        lang={lang}
        open={confirmCoverOpen}
        serviceTitle={ar ? 'توليد كفر ذكي للأغنية' : 'Smart AI Cover Generation'}
        costCredits={coverCreditCost}
        currentBalance={creditBalance}
        busy={generatingCover}
        onConfirm={executeGenerateCover}
        onCancel={() => setConfirmCoverOpen(false)}
      />
    </div>
  );
};
