import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Disc3,
  Image as ImageIcon,
  Loader2,
  Music2,
  Plus,
  ShieldCheck,
  Trash2,
  UploadCloud
} from 'lucide-react';
import type { Artist, Track } from '../types';
import type { Lang } from '../i18n';
import { uploadTrack } from '../api';
import { DomTakSelect } from './DomTakSelect';
import type { LibrarySongPayload } from './LyriaMusicStudio';

interface AlbumTrackDraft {
  id: string;
  title: string;
  file: File | null;
  librarySongId?: string;
  lyricist: string;
  composer: string;
  customIsrc: string;
}

interface MultiTrackAlbumBuilderProps {
  lang: Lang;
  artist: Artist;
  initialLibrarySong?: LibrarySongPayload | null;
  onConsumeInitialSong?: () => void;
  onAlbumPublished: (lastTrack?: Track) => void;
}

function makeEmptyTrack(index: number): AlbumTrackDraft {
  return {
    id: `row-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    file: null,
    lyricist: '',
    composer: '',
    customIsrc: ''
  };
}

export const MultiTrackAlbumBuilder: React.FC<MultiTrackAlbumBuilderProps> = ({
  lang,
  artist,
  initialLibrarySong = null,
  onConsumeInitialSong,
  onAlbumPublished
}) => {
  const ar = lang === 'ar';
  const [librarySongs, setLibrarySongs] = useState<Array<{ id: string; title: string; audioUrl: string }>>([]);
  const [albumTitle, setAlbumTitle] = useState('');
  const [releaseType, setReleaseType] = useState<'Album' | 'EP'>('Album');
  const [genre, setGenre] = useState(artist.genre || 'Pop');
  const [language, setLanguage] = useState('Arabic');
  const [albumIsrcMode, setAlbumIsrcMode] = useState<'none' | 'auto_domtak' | 'custom'>('none');
  const [upcCode, setUpcCode] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [rows, setRows] = useState<AlbumTrackDraft[]>([
    makeEmptyTrack(1),
    makeEmptyTrack(2),
    makeEmptyTrack(3),
    makeEmptyTrack(4),
    makeEmptyTrack(5),
    makeEmptyTrack(6)
  ]);

  const handleTrackCountChange = (countStr: string) => {
    const targetCount = Math.max(2, Math.min(24, Number(countStr) || 6));
    setRows((prev) => {
      if (targetCount === prev.length) return prev;
      if (targetCount < prev.length) return prev.slice(0, targetCount);
      const extra: AlbumTrackDraft[] = [];
      for (let i = prev.length; i < targetCount; i++) {
        extra.push(makeEmptyTrack(i + 1));
      }
      return [...prev, ...extra];
    });
  };

  const [submitting, setSubmitting] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleCoverPick = (f: File | null) => {
    setCoverFile(f);
    if (!f) {
      setCoverPreview(null);
      return;
    }
    setCoverPreview(URL.createObjectURL(f));
  };

  const updateRow = (id: string, patch: Partial<AlbumTrackDraft>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const attachLibrarySongToRow = async (rowId: string, song: { id: string; title: string; audioUrl: string }) => {
    try {
      const resp = await fetch(song.audioUrl);
      if (!resp.ok) return;
      const blob = await resp.blob();
      const ext = song.audioUrl.endsWith('.mp3') ? 'mp3' : 'wav';
      const f = new File([blob], `${song.title.replace(/\s+/g, '_')}.${ext}`, {
        type: ext === 'mp3' ? 'audio/mpeg' : 'audio/wav'
      });
      setRows((prev) =>
        prev.map((r) =>
          r.id === rowId
            ? { ...r, title: r.title.trim() ? r.title : song.title, file: f, librarySongId: song.id }
            : r
        )
      );
    } catch {
      // ignore fetch errors
    }
  };

  useEffect(() => {
    fetch(`/api/lyria/generations?artistId=${encodeURIComponent(artist.id)}`)
      .then((r) => (r.ok ? r.json() : { generations: [] }))
      .then((d) => {
        const ready = (d.generations || []).filter((g: any) => Boolean(g.audioUrl));
        setLibrarySongs(ready.map((g: any) => ({ id: g.id, title: g.title, audioUrl: g.audioUrl })));
      })
      .catch(() => setLibrarySongs([]));
  }, [artist.id]);

  useEffect(() => {
    if (!initialLibrarySong?.audioUrl) return;
    const emptyRow = rows.find((r) => !r.file) || rows[0];
    if (emptyRow) {
      attachLibrarySongToRow(emptyRow.id, initialLibrarySong);
    }
    onConsumeInitialSong?.();
  }, [initialLibrarySong?.id]);

  const handlePublishAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!albumTitle.trim()) {
      setErrorMsg(ar ? 'اكتب اسم الألبوم أولاً.' : 'Please enter the Album title first.');
      return;
    }
    const validRows = rows.filter((r) => r.title.trim() && r.file);
    if (validRows.length < 2) {
      setErrorMsg(
        ar
          ? 'أضف على الأقل أغنيتين (اسم + ملف صوتي/فيديو) لإنشاء الألبوم أو الميني ألبوم.'
          : 'Add at least 2 complete tracks (Title + Audio/Video file) to publish an Album or EP.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem('domtak_token');
      setProgressText(ar ? '1/2 جاري إنشاء سجل الألبوم وكود UPC...' : '1/2 Creating Album container & UPC...');
      const albRes = await fetch('/api/albums', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          artistId: artist.id,
          title: albumTitle.trim(),
          releaseType,
          upcCode: upcCode.trim(),
          genre
        })
      });
      const albData = await albRes.json();
      if (!albRes.ok || !albData.album) {
        throw new Error(albData.error || 'Failed to create album');
      }

      const albumId = albData.album.id;
      let lastUploadedTrack: Track | undefined;

      for (let i = 0; i < validRows.length; i++) {
        const row = validRows[i];
        setProgressText(
          ar
            ? `2/2 جاري رفع الأغنية ${i + 1} من ${validRows.length}: "${row.title}"...`
            : `2/2 Uploading track ${i + 1} of ${validRows.length}: "${row.title}"...`
        );
        const fd = new FormData();
        fd.append('media', row.file!);
        if (coverFile) fd.append('cover', coverFile);
        fd.append('title', row.title.trim());
        fd.append('artistId', artist.id);
        fd.append('albumId', albumId);
        fd.append('trackNumber', String(i + 1));
        fd.append('genre', genre);
        fd.append('category', row.file!.type.startsWith('video/') ? 'Music Video' : 'Official Audio');
        fd.append('releaseType', releaseType);
        fd.append('language', language);
        fd.append('explicit', 'false');
        fd.append('isrcMode', albumIsrcMode);
        if (albumIsrcMode === 'custom') fd.append('isrc', row.customIsrc.trim());
        fd.append('visibility', 'private');
        fd.append('commercialRightsConfirmed', 'true');
        fd.append('toolUsed', 'DomTak Studio Album Release');
        fd.append('humanContribution', 'Artist Direction & Mastering');
        fd.append('licensePriceUsd', '29');

        const credits = [
          { role: 'lyricist', personName: row.lyricist.trim() },
          { role: 'composer', personName: row.composer.trim() }
        ].filter((c) => c.personName);
        if (credits.length) fd.append('creditsJson', JSON.stringify(credits));

        const uploaded = await uploadTrack(fd);
        lastUploadedTrack = uploaded.track;
      }

      setSuccessMsg(
        ar
          ? `تم نشر الألبوم "${albData.album.title}" (${validRows.length} أغاني • UPC: ${albData.album.upcCode}) بحالة "خاص — قيد فحص IDENTAY"!`
          : `Album "${albData.album.title}" (${validRows.length} tracks • UPC: ${albData.album.upcCode}) uploaded as Private pending IDENTAY checks!`
      );
      setAlbumTitle('');
      setUpcCode('');
      setCoverFile(null);
      setCoverPreview(null);
      setRows([makeEmptyTrack(1), makeEmptyTrack(2), makeEmptyTrack(3), makeEmptyTrack(4), makeEmptyTrack(5), makeEmptyTrack(6)]);
      onAlbumPublished(lastUploadedTrack);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Album upload failed');
    } finally {
      setSubmitting(false);
      setProgressText(null);
    }
  };

  return (
    <form
      onSubmit={handlePublishAlbum}
      dir={ar ? 'rtl' : 'ltr'}
      className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-600/20 border border-cyan-500/35 flex items-center justify-center text-cyan-300">
            <Disc3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-white">
              {ar ? `إنشاء ألبوم / EP كامل للفنان: ${artist.name}` : `Multi-Track Album / EP Builder — ${artist.name}`}
            </h2>
            <p className="text-xs text-zinc-400">
              {ar
                ? 'المعيار العالمي: عبّي بيانات الألبوم والغلاف مرة واحدة فوق، وأضف 6 إلى 12 أغنية تحته — ينرفع الألبوم كامل دفعة واحدة بحالة خاص قيد فحص IDENTAY.'
                : 'Global Standard: Set Album cover, genre & UPC once at the top, add 6–12 tracks below, and publish the entire Album in one click (Private pending IDENTAY checks).'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold text-emerald-300">
          <ShieldCheck className="w-3.5 h-3.5" />
          {ar ? 'IFPI / DDEX ألبوم معياري' : 'IFPI / DDEX Standard'}
        </span>
      </div>

      {/* Step 1: Album-Level Metadata (Filled ONCE) */}
      <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-4">
        <div className="text-xs font-extrabold text-violet-300">
          {ar ? '1) بيانات الألبوم الأساسية (تُعبّأ مرة واحدة لكل الأغاني):' : '1) Album Metadata (Shared Across All Tracks):'}
        </div>

        <div className="flex flex-col md:flex-row gap-4 items-start">
          {/* Album Cover 1:1 */}
          <label className="w-28 h-28 rounded-2xl bg-zinc-900 border-2 border-dashed border-zinc-700 hover:border-cyan-500 overflow-hidden shrink-0 flex flex-col items-center justify-center cursor-pointer transition">
            {coverPreview ? (
              <img src={coverPreview} alt="Album Cover" className="w-full h-full object-cover" />
            ) : (
              <div className="text-center p-2">
                <ImageIcon className="w-6 h-6 text-zinc-500 mx-auto" />
                <span className="text-[10px] font-bold text-zinc-400 block mt-1">
                  {ar ? 'غلاف الألبوم 1:1' : '1:1 Cover'}
                </span>
              </div>
            )}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => handleCoverPick(e.target.files?.[0] || null)} />
          </label>

          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {ar ? 'اسم الألبوم *' : 'Album Title *'}
              </label>
              <input
                type="text"
                required
                value={albumTitle}
                onChange={(e) => setAlbumTitle(e.target.value)}
                placeholder={ar ? 'مثال: ليالي النيون 2026' : 'e.g. Neon Nights 2026'}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {ar ? 'نوع الإصدار' : 'Release Format'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={releaseType}
                onChange={(v) => setReleaseType(v as 'Album' | 'EP')}
                options={[
                  { value: 'Album', label: ar ? 'ألبوم كامل (6–12 أغنية)' : 'Full Album (6–12 Tracks)' },
                  { value: 'EP', label: ar ? 'ميني ألبوم EP (4–6 أغاني)' : 'EP (4–6 Tracks)' }
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {ar ? 'النوع الموسيقي' : 'Genre'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={genre}
                onChange={setGenre}
                options={[
                  { value: 'Pop', label: ar ? 'بوب (Pop)' : 'Pop' },
                  { value: 'Arabic Electronic', label: ar ? 'إلكتروني عربي' : 'Arabic Electronic' },
                  { value: 'Lo-Fi / Chill', label: ar ? 'لوفاي وهادئ' : 'Lo-Fi / Chill' },
                  { value: 'Pop / Vocal AI', label: ar ? 'غنائي حديث' : 'Pop / Vocal AI' },
                  { value: 'Hip-Hop / Trap', label: ar ? 'هيب هوب وتراب' : 'Hip-Hop / Trap' },
                  { value: 'Cinematic', label: ar ? 'سينمائي' : 'Cinematic' }
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'اللغة' : 'Language'}</label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={language}
                onChange={setLanguage}
                options={[
                  { value: 'Arabic', label: ar ? 'العربية' : 'Arabic' },
                  { value: 'English', label: ar ? 'الإنجليزية' : 'English' },
                  { value: 'Instrumental', label: ar ? 'موسيقى فقط' : 'Instrumental' },
                  { value: 'Multi-Language', label: ar ? 'متعدد اللغات' : 'Multi-Language' }
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {ar ? 'عدد أغاني الألبوم' : 'Number of Tracks'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={String(rows.length)}
                onChange={handleTrackCountChange}
                options={[4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 20].map((n) => ({
                  value: String(n),
                  label: ar ? `${n} أغاني` : `${n} Tracks`
                }))}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {ar ? 'خيار ISRC لكل أغاني الألبوم (اختيار واحد للألبوم كله)' : 'ISRC Policy for Entire Album (One Setting)'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={albumIsrcMode}
                onChange={(v) => setAlbumIsrcMode(v as 'none' | 'auto_domtak' | 'custom')}
                options={[
                  { value: 'none', label: ar ? 'بدون ISRC (توثيق IDENTAY فقط)' : 'No ISRC (IDENTAY Only)' },
                  {
                    value: 'auto_domtak',
                    label: ar ? 'إصدار ISRC رسمي من دُم تَك (QT-B2A) لكل أغاني الألبوم' : 'Auto-Issue Official DomTak ISRC (QT-B2A) for All Tracks'
                  },
                  { value: 'custom', label: ar ? 'إدخال أكواد ISRC خاصة بي لكل أغنية' : 'Enter My Own ISRC per Track' }
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {ar ? 'كود UPC للألبوم (اختياري)' : 'Album UPC (Optional)'}
              </label>
              <input
                type="text"
                value={upcCode}
                onChange={(e) => setUpcCode(e.target.value)}
                placeholder={ar ? 'تلقائي' : 'Auto'}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-xs font-mono text-white"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Step 2: Stacked Multi-Track Rows (6 default rows + Add/Remove up to 20) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-extrabold text-white flex items-center gap-2">
            <Music2 className="w-4 h-4 text-cyan-400" />
            {ar ? `2) أغاني الألبوم (${rows.length} مسارات جاهزة):` : `2) Album Tracklist (${rows.length} Track Slots):`}
          </div>
          <button
            type="button"
            onClick={() => setRows((prev) => [...prev, makeEmptyTrack(prev.length + 1)])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-200 text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {ar ? 'إضافة أغنية أخرى للألبوم' : 'Add Another Track'}
          </button>
        </div>

        <div className="space-y-2.5">
          {rows.map((row, idx) => (
            <div
              key={row.id}
              className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
            >
              <div className="md:col-span-1 flex items-center justify-between md:justify-center">
                <span className="w-7 h-7 rounded-lg bg-violet-600/25 border border-violet-500/40 text-violet-200 text-xs font-extrabold flex items-center justify-center">
                  {idx + 1}
                </span>
                {rows.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
                    className="md:hidden text-zinc-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="md:col-span-3">
                <input
                  type="text"
                  value={row.title}
                  onChange={(e) => updateRow(row.id, { title: e.target.value })}
                  placeholder={ar ? `عنوان الأغنية #${idx + 1}` : `Track #${idx + 1} Title`}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-dashed border-zinc-700 text-xs text-zinc-300 cursor-pointer truncate">
                  <UploadCloud className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span className="truncate">
                    {row.file ? row.file.name : ar ? 'ارفع ملف صوت / فيديو...' : 'Upload audio/video...'}
                  </span>
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    className="hidden"
                    onChange={(e) => updateRow(row.id, { file: e.target.files?.[0] || null, librarySongId: undefined })}
                  />
                </label>
                {librarySongs.length > 0 && (
                  <DomTakSelect
                    dir={ar ? 'rtl' : 'ltr'}
                    value={row.librarySongId || ''}
                    onChange={(songId) => {
                      const picked = librarySongs.find((s) => s.id === songId);
                      if (picked) attachLibrarySongToRow(row.id, picked);
                    }}
                    options={[
                      {
                        value: '',
                        label: ar ? 'أو اختر من مكتبة الأغاني المولّدة...' : 'Or pick from Generated Library...'
                      },
                      ...librarySongs.map((s) => ({ value: s.id, label: s.title }))
                    ]}
                  />
                )}
              </div>

              <div className={albumIsrcMode === 'custom' ? 'md:col-span-2 grid grid-cols-2 gap-1.5' : 'md:col-span-4 grid grid-cols-2 gap-1.5'}>
                <input
                  type="text"
                  value={row.lyricist}
                  onChange={(e) => updateRow(row.id, { lyricist: e.target.value })}
                  placeholder={ar ? 'كاتب الكلمات' : 'Writer'}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-2 text-[11px] text-white"
                />
                <input
                  type="text"
                  value={row.composer}
                  onChange={(e) => updateRow(row.id, { composer: e.target.value })}
                  placeholder={ar ? 'الملحّن' : 'Composer'}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-2 text-[11px] text-white"
                />
              </div>

              {albumIsrcMode === 'custom' && (
                <div className="md:col-span-2">
                  <input
                    type="text"
                    value={row.customIsrc}
                    onChange={(e) => updateRow(row.id, { customIsrc: e.target.value })}
                    placeholder="QT-B2A-26-00001"
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-[11px] font-mono text-white"
                  />
                </div>
              )}

              <div className="hidden md:flex md:col-span-1 justify-center">
                {rows.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-900 cursor-pointer"
                    title={ar ? 'حذف المسار' : 'Remove track'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {progressText && (
        <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/30 px-4 py-2.5 text-xs text-cyan-200 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          {progressText}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {successMsg}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full md:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:opacity-95 disabled:opacity-50 text-white font-extrabold text-xs transition cursor-pointer inline-flex items-center justify-center gap-2"
      >
        {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Disc3 className="w-4 h-4" />}
        {submitting
          ? ar
            ? 'جاري رفع الألبوم وأغانيه...'
            : 'Uploading Album & Tracks...'
          : ar
          ? `رفع الألبوم كامل لـ ${artist.name} (خاص قيد فحص IDENTAY)`
          : `Publish Full Album for ${artist.name} (Private Pending IDENTAY)`}
      </button>
    </form>
  );
};
