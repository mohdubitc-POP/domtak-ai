import React, { useEffect, useState } from 'react';
import {
  Clapperboard,
  Image as ImageIcon,
  Loader2,
  Pin,
  Sparkles,
  Trash2,
  Type,
  Upload,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import type { Lang } from '../i18n';
import { DomTakConfirmModal } from './DomTakConfirmModal';
import { DomTakVoiceMicButton } from './DomTakVoiceMicButton';

export interface GeneratedRefAsset {
  id: string;
  title: string;
  imageUrl: string;
  aspectRatio: '16:9' | '1:1' | '9:16';
  prompt: string;
  textOverlay?: {
    text: string;
    font: 'diwani' | 'ruqaa' | 'kufi' | 'amiri' | 'tajawal';
    color: string;
    position: 'top' | 'center' | 'bottom';
  } | null;
  pinned?: boolean;
  expiresAt?: string | null;
  createdAt: string;
}

interface VisualReferenceStudioProps {
  lang: Lang;
  onSendRefToCina?: (refFile: File, label: string) => void;
}

const FONT_OPTIONS: Array<{ id: 'diwani' | 'ruqaa' | 'kufi' | 'amiri' | 'tajawal'; ar: string; en: string; css: string }> = [
  { id: 'diwani', ar: 'ديواني / رقعة', en: 'Diwani / Ruqaa', css: '"Aref Ruqaa", serif' },
  { id: 'kufi', ar: 'كوفي هندسي', en: 'Kufi', css: '"Reem Kufi", sans-serif' },
  { id: 'amiri', ar: 'أميري كلاسيكي', en: 'Amiri Classic', css: '"Amiri", serif' },
  { id: 'tajawal', ar: 'تجوال عصري', en: 'Tajawal Modern', css: '"Tajawal", sans-serif' }
];

const COLOR_SWATCHES = ['#FACC15', '#FFFFFF', '#09090B', '#A855F7', '#F43F5E'];

function fontCssFor(id?: string) {
  return FONT_OPTIONS.find((f) => f.id === id)?.css || '"Tajawal", sans-serif';
}

export const VisualReferenceStudio: React.FC<VisualReferenceStudioProps> = ({ lang, onSendRefToCina }) => {
  const ar = lang === 'ar';
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '1:1' | '9:16'>('16:9');
  const [generating, setGenerating] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [gallery, setGallery] = useState<GeneratedRefAsset[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const activeItem = gallery.find((g) => g.id === activeId) || gallery[0] || null;
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editingTitleVal, setEditingTitleVal] = useState('');

  // Live Arabic Typography Overlay state (100% free, instant tweaks!)
  const [showTextControls, setShowTextControls] = useState(false);
  const [overlayText, setOverlayText] = useState('');
  const [overlayFont, setOverlayFont] = useState<'diwani' | 'ruqaa' | 'kufi' | 'amiri' | 'tajawal'>('diwani');
  const [overlayColor, setOverlayColor] = useState('#FACC15');
  const [overlayPos, setOverlayPos] = useState<'top' | 'center' | 'bottom'>('center');
  const [overlaySize, setOverlaySize] = useState(52);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<GeneratedRefAsset | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadGallery = async () => {
    try {
      const res = await fetch('/api/studio/visual-references');
      if (!res.ok) return;
      const data = await res.json();
      const items: GeneratedRefAsset[] = data.items || [];
      setGallery(items);
      if (items.length > 0 && !activeId) setActiveId(items[0].id);
    } catch {}
  };

  useEffect(() => {
    loadGallery();
  }, []);

  const handleRenameAsset = async (id: string) => {
    const clean = editingTitleVal.trim();
    setEditingTitleId(null);
    if (!clean) return;
    try {
      const res = await fetch(`/api/studio/visual-references/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ title: clean })
      });
      if (res.ok) {
        setGallery((prev) => prev.map((g) => (g.id === id ? { ...g, title: clean } : g)));
      }
    } catch {}
  };

  const handleTogglePinAsset = async (item: GeneratedRefAsset) => {
    const nextPinned = !item.pinned;
    try {
      const res = await fetch(`/api/studio/visual-references/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ pinned: nextPinned })
      });
      if (res.ok) {
        setGallery((prev) => prev.map((g) => (g.id === item.id ? { ...g, pinned: nextPinned } : g)));
      }
    } catch {}
  };

  useEffect(() => {
    if (!activeItem) return;
    if (activeItem.textOverlay?.text) {
      setOverlayText(activeItem.textOverlay.text);
      setOverlayFont(activeItem.textOverlay.font || 'diwani');
      setOverlayColor(activeItem.textOverlay.color || '#FACC15');
      setOverlayPos(activeItem.textOverlay.position || 'center');
      setShowTextControls(true);
    } else {
      setOverlayText('');
      setShowTextControls(false);
    }
  }, [activeItem?.id]);

  const authHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('domtak_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const handleUploadUserPhotos = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingPhotos(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      Array.from(fileList).forEach((f) => fd.append('images', f));
      const res = await fetch('/api/studio/visual-references/upload', {
        method: 'POST',
        headers: authHeaders(),
        body: fd
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Upload failed');
      const uploaded: GeneratedRefAsset[] = data.items || [];
      if (uploaded.length > 0) {
        setGallery((prev) => [...uploaded, ...prev]);
        setActiveId(uploaded[0].id);
        setStatusMsg(
          ar
            ? `تم رفع ${uploaded.length} صورة مرجعية إلى مكتبتك — يمكنك تسميتها أو إرسالها مباشرة لسينا (@ref).`
            : `Uploaded ${uploaded.length} reference image(s) to your library!`
        );
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Upload error');
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/studio/visual-reference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ prompt: prompt.trim(), aspectRatio })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to generate image');

      const created: GeneratedRefAsset = {
        id: data.id,
        title: data.title || prompt.trim().slice(0, 48),
        imageUrl: data.imageUrl,
        aspectRatio,
        prompt: prompt.trim(),
        textOverlay: data.textOverlay || null,
        pinned: Boolean(data.pinned),
        expiresAt: data.expiresAt || null,
        createdAt: data.createdAt || new Date().toISOString()
      };
      setGallery((prev) => [created, ...prev]);
      setActiveId(created.id);
      setStatusMsg(
        data.textOverlay?.text
          ? ar
            ? 'تم توليد الصورة النظيفة وطباعة الخط العربي فوقها بدقة! عدّل الخط أو اللون أو المكان بحرية.'
            : 'Clean artwork generated with crisp Arabic typography overlay! Adjust font, color, or position anytime.'
          : ar
          ? 'تم توليد صورة المرجع بنجاح — يمكنك إرسالها مباشرة للمخرج سينا (@ref) أو إضافة نص عربي فوقها.'
          : 'Reference image ready — send straight to CINA Director (@ref) or add Arabic typography.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Generation error');
    } finally {
      setGenerating(false);
    }
  };

  const renderCompositeFile = async (item: GeneratedRefAsset): Promise<File> => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = item.imageUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1024;
    canvas.height = img.naturalHeight || 1024;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const cleanText = overlayText.trim();
    if (cleanText) {
      const scale = canvas.width / 720;
      const px = Math.round(overlaySize * scale);
      ctx.font = `700 ${px}px ${fontCssFor(overlayFont)}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'rtl';
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = Math.round(16 * scale);
      ctx.shadowOffsetY = Math.round(4 * scale);
      ctx.fillStyle = overlayColor;

      const y =
        overlayPos === 'top'
          ? canvas.height * 0.16
          : overlayPos === 'bottom'
          ? canvas.height * 0.84
          : canvas.height * 0.5;
      ctx.fillText(cleanText, canvas.width / 2, y, canvas.width * 0.88);
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas export failed'))), 'image/png', 0.95);
    });
    return new File([blob], `${item.id}.png`, { type: 'image/png' });
  };

  const handleSendToCina = async () => {
    if (!activeItem || !onSendRefToCina || exporting) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const file = await renderCompositeFile(activeItem);
      onSendRefToCina(file, activeItem.prompt.slice(0, 40));
    } catch (e: any) {
      setErrorMsg(e?.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="space-y-5">
      {/* Clean Minimalist Header */}
      <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center shrink-0">
            <ImageIcon className="w-5 h-5 text-violet-300" />
          </div>
          <div>
            <h2 className="text-base font-black text-white">
              {ar ? 'استوديو الصور والمراجع السريع' : 'Quick Visual & Reference Studio'}
            </h2>
            <p className="text-xs text-zinc-400">
              {ar
                ? 'ارفع صورك المرجعية الخاصة أو ولّد صورة جديدة بثانيتين — مع إمكانية طباعة خط عربي أصلي فوقها وإرسالها لسينا.'
                : 'Upload your own reference photos or generate new ones in 2 seconds — with crisp Arabic typography overlay.'}
            </p>
          </div>
        </div>
        <label className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0">
          {uploadingPhotos ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 text-violet-400" />}
          {uploadingPhotos ? (ar ? 'جاري الرفع...' : 'Uploading...') : ar ? 'رفع صور من جهازك' : 'Upload Photos'}
          <input
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleUploadUserPhotos(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {/* Simple Prompt Form */}
      <form onSubmit={handleGenerate} className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-zinc-300">
              {ar
                ? 'اوصف الصورة أو المرجع المطلوب (عربي أو إنجليزي — تقدر تطلب كتابة جملة عربية بأي خط ولون):'
                : 'Describe your scene reference or cover (Arabic or English — optionally request Arabic text, font & color):'}
            </label>
            <DomTakVoiceMicButton value={prompt} onChange={setPrompt} lang={lang} />
          </div>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              ar
                ? 'مثال 1: مقهى قديم في عمّان ليلاً بإضاءة دافئة كمرجع لمشهد\nمثال 2: غلاف فني بعود خشبي وشموع، واكتب بالنص بالخط الديواني "السلام عليكم" باللون الأصفر'
                : 'e.g. Vintage Amman cafe at night with warm lantern lighting for a scene reference...'
            }
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: '16:9', ar: '16:9 مشهد سينما', en: '16:9 Cinema' },
                { id: '1:1', ar: '1:1 كفر مربع', en: '1:1 Cover' },
                { id: '9:16', ar: '9:16 تاك / بوستر', en: '9:16 Vertical' }
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setAspectRatio(r.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  aspectRatio === r.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
                }`}
              >
                {ar ? r.ar : r.en}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={generating || !prompt.trim()}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generating ? (ar ? 'جاري التوليد...' : 'Generating...') : ar ? 'توليد الصورة الآن' : 'Generate Image'}
          </button>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold px-3.5 py-2.5 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold px-3.5 py-2.5 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
          </div>
        )}
      </form>

      {/* Active Image Preview + Live Arabic Typography Controls */}
      {activeItem && (
        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4">
          <div className="relative mx-auto max-w-2xl rounded-xl overflow-hidden bg-black border border-zinc-800">
            <img src={activeItem.imageUrl} alt={activeItem.prompt} className="w-full h-auto block" />
            {overlayText.trim() && (
              <div
                className={`absolute inset-x-4 pointer-events-none text-center px-3 ${
                  overlayPos === 'top'
                    ? 'top-6'
                    : overlayPos === 'bottom'
                    ? 'bottom-6'
                    : 'top-1/2 -translate-y-1/2'
                }`}
                style={{
                  fontFamily: fontCssFor(overlayFont),
                  color: overlayColor,
                  fontSize: `${overlaySize}px`,
                  fontWeight: 700,
                  textShadow: '0 4px 18px rgba(0,0,0,0.85)',
                  lineHeight: 1.35
                }}
              >
                {overlayText}
              </div>
            )}
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setShowTextControls((v) => !v)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                showTextControls
                  ? 'bg-zinc-800 border-violet-500/50 text-white'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:text-white'
              }`}
            >
              <Type className="w-3.5 h-3.5 text-violet-400" />
              {ar ? 'إضافة / تعديل نص عربي على الصورة' : 'Add / Edit Arabic Text'}
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              {onSendRefToCina && (
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleSendToCina}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clapperboard className="w-3.5 h-3.5" />}
                  {ar ? 'إرسال كمرجع للمخرج سينا (@ref)' : 'Send to CINA Director (@ref)'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(activeItem)}
                className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-rose-400 hover:border-rose-500/30 cursor-pointer"
                title={ar ? 'حذف الصورة' : 'Delete image'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Compact Live Arabic Typography Tweaker (Zero Regeneration Cost!) */}
          {showTextControls && (
            <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-zinc-400">{ar ? 'النص العربي' : 'Text'}</label>
                  <input
                    type="text"
                    value={overlayText}
                    onChange={(e) => setOverlayText(e.target.value)}
                    placeholder={ar ? 'اكتب الجملة هنا... مثال: السلام عليكم' : 'Enter text...'}
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-zinc-400">{ar ? 'نوع الخط العربي' : 'Arabic Font'}</label>
                  <div className="flex flex-wrap gap-1.5">
                    {FONT_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setOverlayFont(f.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                          overlayFont === f.id
                            ? 'bg-violet-600 border-violet-500 text-white'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                        }`}
                      >
                        {ar ? f.ar : f.en}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-zinc-400">{ar ? 'اللون:' : 'Color:'}</span>
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setOverlayColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                        overlayColor === c ? 'border-violet-400 scale-110' : 'border-zinc-700'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={overlayColor}
                    onChange={(e) => setOverlayColor(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'top', ar: 'فوق', en: 'Top' },
                      { id: 'center', ar: 'بالنص', en: 'Center' },
                      { id: 'bottom', ar: 'تحت', en: 'Bottom' }
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setOverlayPos(p.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        overlayPos === p.id ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                      }`}
                    >
                      {ar ? p.ar : p.en}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-zinc-400">{ar ? 'الحجم:' : 'Size:'}</span>
                  <input
                    type="range"
                    min={24}
                    max={96}
                    value={overlaySize}
                    onChange={(e) => setOverlaySize(Number(e.target.value))}
                    className="w-24 accent-violet-500"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recent References Strip (DB-backed, 30-day auto-expiry unless pinned, click name to rename) */}
      {gallery.length > 0 && (
        <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs font-bold text-zinc-300">
              {ar
                ? `مكتبة الصور والمراجع (${gallery.length}) — اضغط على الاسم لتسميتها بحرية`
                : `Visual & Reference Library (${gallery.length}) — Click any name to rename`}
            </div>
            <span className="text-[11px] text-zinc-500">
              {ar ? 'تُحفظ تلقائياً لمدة 30 يوماً (ثبّت 📌 للحفظ الدائم)' : 'Auto-saved for 30 days (Pin 📌 to keep permanently)'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {gallery.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl overflow-hidden border bg-zinc-950 transition flex flex-col ${
                  item.id === activeItem?.id ? 'border-violet-500' : 'border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(item.id)}
                  className="w-full h-24 overflow-hidden cursor-pointer bg-black"
                >
                  <img src={item.imageUrl} alt={item.title} className="w-full h-full object-cover" />
                </button>
                <div className="p-2 flex items-center justify-between gap-1.5">
                  {editingTitleId === item.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={editingTitleVal}
                      onChange={(e) => setEditingTitleVal(e.target.value)}
                      onBlur={() => handleRenameAsset(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameAsset(item.id);
                        if (e.key === 'Escape') setEditingTitleId(null);
                      }}
                      className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-zinc-900 border border-violet-500 text-[11px] text-white focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTitleId(item.id);
                        setEditingTitleVal(item.title);
                      }}
                      className="flex-1 min-w-0 text-start text-[11px] font-bold text-zinc-200 hover:text-violet-300 truncate cursor-text"
                      title={ar ? 'اضغط لتغيير الاسم' : 'Click to rename'}
                    >
                      {item.title}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleTogglePinAsset(item)}
                    className={`p-1 rounded cursor-pointer shrink-0 ${
                      item.pinned ? 'text-violet-400 bg-violet-500/15' : 'text-zinc-500 hover:text-white'
                    }`}
                    title={ar ? 'تثبيت دائم (عدم الحذف بعد 30 يوم)' : 'Pin permanently'}
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteItem(item)}
                    className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                    title={ar ? 'حذف' : 'Delete'}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <DomTakConfirmModal
        open={Boolean(confirmDeleteItem)}
        lang={lang}
        title={ar ? 'تأكيد حذف الصورة' : 'Confirm Image Deletion'}
        message={
          ar
            ? `هل أنت متأكد من حذف «${confirmDeleteItem?.title || ''}» نهائياً من قاعدة البيانات؟`
            : `Are you sure you want to permanently delete "${confirmDeleteItem?.title || ''}"?`
        }
        onCancel={() => setConfirmDeleteItem(null)}
        onConfirm={async () => {
          if (!confirmDeleteItem) return;
          const targetId = confirmDeleteItem.id;
          setConfirmDeleteItem(null);
          try {
            await fetch(`/api/studio/visual-references/${encodeURIComponent(targetId)}`, {
              method: 'DELETE',
              headers: authHeaders()
            });
          } catch {}
          const next = gallery.filter((g) => g.id !== targetId);
          setGallery(next);
          if (activeId === targetId) setActiveId(next[0]?.id || '');
        }}
      />
    </div>
  );
};
