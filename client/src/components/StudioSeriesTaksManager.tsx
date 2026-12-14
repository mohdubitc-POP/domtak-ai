import React, { useEffect, useState } from 'react';
import { Clapperboard, Flame, PlusCircle, CheckCircle2, Film } from 'lucide-react';
import type { AiSeries, Artist } from '../types';
import type { Lang } from '../i18n';
import { addSeriesEpisode, createSeries, fetchSeries, publishTak } from '../api';
import { DomTakSelect } from './DomTakSelect';

interface StudioSeriesTaksManagerProps {
  lang: Lang;
  artists: Artist[];
  activeArtistId?: string;
  hideSeries?: boolean;
  lockArtist?: boolean;
}

export const StudioSeriesTaksManager: React.FC<StudioSeriesTaksManagerProps> = ({
  lang,
  artists,
  activeArtistId = '',
  hideSeries = false,
  lockArtist = false
}) => {
  const ar = lang === 'ar';
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>(activeArtistId || artists[0]?.id || '');
  const [seriesList, setSeriesList] = useState<AiSeries[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 1. Create Series Form
  const [sTitle, setSTitle] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sGenre, setSGenre] = useState('AI Sci-Fi Drama');
  const [sYear, setSYear] = useState('2026');

  // 2. Add Episode to Any Season Form
  const [epSeriesId, setEpSeriesId] = useState('');
  const [epSeason, setEpSeason] = useState('1');
  const [epNumber, setEpNumber] = useState('1');
  const [epTitle, setEpTitle] = useState('');
  const [epDesc, setEpDesc] = useState('');
  const [epFile, setEpFile] = useState<File | null>(null);

  // 3. Publish Tak (9:16) Form
  const [takTitle, setTakTitle] = useState('');
  const [takCaption, setTakCaption] = useState('');
  const [takCategory, setTakCategory] = useState('AI Comedy Sketches');
  const [takTags, setTakTags] = useState('comedy,ai,sketches');
  const [takFile, setTakFile] = useState<File | null>(null);

  const loadShows = async () => {
    const list = await fetchSeries();
    setSeriesList(list);
    if (!epSeriesId && list[0]) setEpSeriesId(list[0].id);
  };

  useEffect(() => {
    loadShows();
  }, []);

  useEffect(() => {
    if (activeArtistId && artists.some((a) => a.id === activeArtistId)) {
      setSelectedCreatorId(activeArtistId);
    } else if (!selectedCreatorId && artists[0]?.id) {
      setSelectedCreatorId(artists[0].id);
    }
  }, [activeArtistId, artists.length]);

  const primaryCreator =
    artists.find((a) => a.id === selectedCreatorId) || artists[0] || { id: 'artist-nova', name: 'DomTak Studio' };

  const handleCreateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sTitle.trim()) return;
    setBusy(true);
    try {
      const res = await createSeries({
        creatorId: primaryCreator.id,
        creatorName: primaryCreator.name,
        title: sTitle,
        titleAr: sTitle,
        description: sDesc,
        descriptionAr: sDesc,
        genre: sGenre,
        genreAr: sGenre,
        releaseYear: Number(sYear) || 2026
      });
      setSTitle('');
      setSDesc('');
      setEpSeriesId(res.series.id);
      await loadShows();
      setStatusMsg(ar ? `تم إنشاء المسلسل "${res.series.titleAr}" بنجاح!` : `Series "${res.series.title}" created!`);
    } finally {
      setBusy(false);
    }
  };

  const handleAddEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!epSeriesId || !epTitle.trim()) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('seasonNumber', epSeason);
      fd.append('episodeNumber', epNumber);
      fd.append('title', epTitle);
      fd.append('titleAr', epTitle);
      fd.append('description', epDesc);
      fd.append('descriptionAr', epDesc);
      if (epFile) fd.append('media', epFile);
      await addSeriesEpisode(epSeriesId, fd);
      setEpTitle('');
      setEpDesc('');
      setEpFile(null);
      await loadShows();
      setStatusMsg(
        ar
          ? `تمت إضافة الحلقة ${epNumber} إلى الموسم ${epSeason} وحفظها في الداتابيز!`
          : `Added Episode ${epNumber} to Season ${epSeason}!`
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePublishTak = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!takTitle.trim()) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('creatorId', primaryCreator.id);
      fd.append('creatorName', primaryCreator.name);
      fd.append('title', takTitle);
      fd.append('titleAr', takTitle);
      fd.append('caption', takCaption);
      fd.append('captionAr', takCaption);
      fd.append('category', takCategory);
      fd.append('tags', takTags);
      if (takFile) fd.append('media', takFile);
      await publishTak(fd);
      setTakTitle('');
      setTakCaption('');
      setTakFile(null);
      setStatusMsg(ar ? 'تم نشر التَكّة الجديدة وإضافتها لمحرك التوصية الذكي!' : 'New Tak published to Smart Feed!');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Creator / Artist Dropdown Selector (Hidden when already locked inside an Artist's page!) */}
      {!lockArtist && (
        <div className="rounded-2xl bg-zinc-900/85 border border-zinc-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-bold text-zinc-200">
            {ar ? 'النشر باسم الفنان / الاستوديو:' : 'Publishing As Artist / Studio:'}
          </div>
          <div className="sm:w-72">
            <DomTakSelect
              dir={ar ? 'rtl' : 'ltr'}
              value={selectedCreatorId || primaryCreator.id}
              onChange={setSelectedCreatorId}
              searchable
              options={artists.map((a) => ({
                value: a.id,
                label: a.name,
                sublabel: a.handle,
                keywords: `${a.name} ${a.handle}`
              }))}
            />
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {statusMsg}
        </div>
      )}

      {!hideSeries && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form 1: Create Series */}
        <form onSubmit={handleCreateSeries} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Clapperboard className="w-4 h-4 text-violet-400" />
            {ar ? '1) إنشاء مسلسل AI جديد' : '1) Create New AI Series'}
          </h3>
          <input
            type="text"
            required
            value={sTitle}
            onChange={(e) => setSTitle(e.target.value)}
            placeholder={ar ? 'اسم المسلسل (مثال: أسرار المدار)' : 'Series Title'}
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
          />
          <textarea
            rows={2}
            value={sDesc}
            onChange={(e) => setSDesc(e.target.value)}
            placeholder={ar ? 'وصف المسلسل وقصته...' : 'Series synopsis & description...'}
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500 resize-none"
          />
          <div className="grid grid-cols-2 gap-3">
            <DomTakSelect
              dir={ar ? 'rtl' : 'ltr'}
              value={sGenre}
              onChange={setSGenre}
              options={[
                { value: 'AI Sci-Fi Drama', label: ar ? 'خيال علمي ودراما AI' : 'AI Sci-Fi Drama' },
                { value: 'AI Comedy-Drama', label: ar ? 'كوميديا ودراما AI' : 'AI Comedy-Drama' },
                { value: 'AI Documentary Series', label: ar ? 'سلسلة وثائقية AI' : 'AI Documentary Series' },
                { value: 'AI Animation', label: ar ? 'أنيميشن وقصص AI' : 'AI Animation' }
              ]}
            />
            <input
              type="number"
              value={sYear}
              onChange={(e) => setSYear(e.target.value)}
              className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            {ar ? 'إنشاء المسلسل في الداتابيز' : 'Create Series'}
          </button>
        </form>

        {/* Form 2: Add Episode to Any Season (Season 1, 2, 3...) */}
        <form onSubmit={handleAddEpisode} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Film className="w-4 h-4 text-cyan-400" />
            {ar ? '2) إضافة حلقة لأي موسم (Season 1 / 2 / 3...)' : '2) Add Episode to Any Season'}
          </h3>
          <DomTakSelect
            dir={ar ? 'rtl' : 'ltr'}
            value={epSeriesId}
            onChange={setEpSeriesId}
            placeholder={ar ? 'اختر المسلسل...' : 'Select Series...'}
            options={seriesList.map((s) => ({
              value: s.id,
              label: `${ar ? s.titleAr : s.title} (${s.episodes.length} ${ar ? 'حلقات' : 'eps'})`
            }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'رقم الموسم (Season)' : 'Season #'}</label>
              <input
                type="number"
                min={1}
                value={epSeason}
                onChange={(e) => setEpSeason(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">{ar ? 'رقم الحلقة (Episode)' : 'Episode #'}</label>
              <input
                type="number"
                min={1}
                value={epNumber}
                onChange={(e) => setEpNumber(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
          <input
            type="text"
            required
            value={epTitle}
            onChange={(e) => setEpTitle(e.target.value)}
            placeholder={ar ? 'عنوان الحلقة (مثال: الحلقة 2 — البوابة)' : 'Episode Title'}
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white"
          />
          <textarea
            rows={2}
            value={epDesc}
            onChange={(e) => setEpDesc(e.target.value)}
            placeholder={ar ? 'وصف أحداث الحلقة...' : 'Episode description...'}
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white resize-none"
          />
          <input
            type="file"
            accept="video/mp4,video/webm"
            onChange={(e) => setEpFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-zinc-400 file:me-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:text-white"
          />
          <button
            type="submit"
            disabled={busy || !epSeriesId}
            className="w-full py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-extrabold transition cursor-pointer"
          >
            {ar ? `حفظ الحلقة في الموسم ${epSeason}` : `Save Episode to Season ${epSeason}`}
          </button>
        </form>
      </div>
      )}

      {/* Form 3: Publish New Tak (9:16) to Smart Behavior Engine */}
      <form onSubmit={handlePublishTak} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-4">
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <Flame className="w-4 h-4 text-fuchsia-400" />
          {hideSeries
            ? ar
              ? `نشر تَكّة جديدة (9:16) للفنان ${primaryCreator.name}`
              : `Publish New Tak (9:16 Short) for ${primaryCreator.name}`
            : ar
            ? '3) نشر تَكّة جديدة (9:16) — مرتبطة بالعقل الذكي'
            : '3) Publish New Tak (9:16 Short)'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={takTitle}
            onChange={(e) => setTakTitle(e.target.value)}
            placeholder={ar ? 'عنوان التَكّة...' : 'Tak Title...'}
            className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
          />
          <DomTakSelect
            dir={ar ? 'rtl' : 'ltr'}
            value={takCategory}
            onChange={setTakCategory}
            options={[
              { value: 'AI Comedy Sketches', label: ar ? 'سكيتشات كوميدية (Comedy Sketches)' : 'AI Comedy Sketches' },
              { value: 'AI Documentary', label: ar ? 'وثائقيات AI (AI Documentary)' : 'AI Documentary' },
              { value: 'Music Video', label: ar ? 'موسيقى وفيديو' : 'Music Video' },
              { value: 'AI Series', label: ar ? 'إعلان مسلسل AI' : 'AI Series' },
              { value: 'AI Short Film', label: ar ? 'فيلم AI قصير' : 'AI Short Film' }
            ]}
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            value={takCaption}
            onChange={(e) => setTakCaption(e.target.value)}
            placeholder={ar ? 'وصف قصير للتَكّة...' : 'Short caption...'}
            className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white"
          />
          <input
            type="text"
            value={takTags}
            onChange={(e) => setTakTags(e.target.value)}
            placeholder={ar ? 'وسوم للعقل الذكي (مفصولة بفاصلة: comedy,ai)' : 'Tags for behavior engine (comma separated)'}
            className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2 text-sm text-white"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="file"
            accept="video/mp4,video/webm"
            onChange={(e) => setTakFile(e.target.files?.[0] || null)}
            className="text-xs text-zinc-400 file:me-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:opacity-95 text-white text-xs font-extrabold transition cursor-pointer"
          >
            {ar ? 'نشر التَكّة الآن' : 'Publish Tak'}
          </button>
        </div>
      </form>
    </div>
  );
};
