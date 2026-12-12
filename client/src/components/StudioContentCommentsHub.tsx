import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Hash,
  Headphones,
  KeyRound,
  MessageSquare,
  Pin,
  Plus,
  Reply,
  Save,
  ShieldCheck,
  Trash2,
  Video,
  X,
  Gift,
  Send
} from 'lucide-react';
import type { Artist, Track, TrackComment } from '../types';
import type { Lang } from '../i18n';
import { DomTakSelect } from './DomTakSelect';

interface StudioContentCommentsHubProps {
  lang: Lang;
  artists: Artist[];
  activeArtistId?: string;
  onRefreshAll?: () => void;
}

interface CreatorApiKey {
  id: string;
  artistId: string;
  label: string;
  apiKey: string;
  webhookUrl: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

interface CustomRequestRow {
  id: string;
  artistId: string;
  artistName: string;
  buyerName: string;
  buyerEmail: string;
  tier: 'song_50' | 'video_100' | 'clip_200';
  amountUsd: number;
  recipientName: string;
  dedicationNotes: string;
  status: string;
  deliveryUrl: string | null;
  revisionsUsed: number;
  dueAt: string;
  createdAt: string;
}

export const StudioContentCommentsHub: React.FC<StudioContentCommentsHubProps> = ({
  lang,
  artists,
  activeArtistId = '',
  onRefreshAll
}) => {
  const ar = lang === 'ar';
  const [subTab, setSubTab] = useState<'content' | 'comments' | 'requests' | 'api'>('content');
  const [filterArtistId, setFilterArtistId] = useState<string>(activeArtistId || '');

  useEffect(() => {
    setFilterArtistId(activeArtistId || '');
  }, [activeArtistId]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [comments, setComments] = useState<TrackComment[]>([]);
  const [customRequests, setCustomRequests] = useState<CustomRequestRow[]>([]);
  const [deliveryDrafts, setDeliveryDrafts] = useState<Record<string, string>>({});
  const [apiKeys, setApiKeys] = useState<CreatorApiKey[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Edit Track Modal State
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editHashtags, setEditHashtags] = useState('');
  const [editLyrics, setEditLyrics] = useState('');
  const [editVisibility, setEditVisibility] = useState<'public' | 'unlisted' | 'private' | 'scheduled'>('public');
  const [editScheduledAt, setEditScheduledAt] = useState('');
  const [editCommentsEnabled, setEditCommentsEnabled] = useState(true);
  const [editMadeForKids, setEditMadeForKids] = useState(false);
  const [editLicensePrice, setEditLicensePrice] = useState('29');
  const [editIdentayId, setEditIdentayId] = useState('');

  // Reply State
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');

  // API Key Creation State
  const [newKeyArtistId, setNewKeyArtistId] = useState(artists[0]?.id || '');
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyWebhook, setNewKeyWebhook] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const authHeader = (): Record<string, string> => {
    const t = localStorage.getItem('domtak_token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  };

  const loadData = async () => {
    const qs = filterArtistId ? `&artistId=${encodeURIComponent(filterArtistId)}` : '';
    const artistQs = filterArtistId ? `?artistId=${encodeURIComponent(filterArtistId)}` : '';
    const [tRes, cRes, rRes, kRes] = await Promise.all([
      fetch(`/api/tracks?includeUnpublished=true${qs}`, { headers: authHeader() }).then((r) => r.json()).catch(() => ({ tracks: [] })),
      fetch(`/api/creator/comments${artistQs}`, { headers: authHeader() }).then((r) => r.json()).catch(() => ({ comments: [] })),
      fetch(`/api/custom-requests${artistQs}`, { headers: authHeader() }).then((r) => r.json()).catch(() => ({ requests: [] })),
      fetch(`/api/creator/api-keys${artistQs}`, { headers: authHeader() }).then((r) => r.json()).catch(() => ({ keys: [] }))
    ]);
    setTracks(tRes.tracks || []);
    setComments(cRes.comments || []);
    setCustomRequests(rRes.requests || []);
    setApiKeys(kRes.keys || []);
  };

  useEffect(() => {
    loadData();
  }, [filterArtistId]);

  useEffect(() => {
    if (!newKeyArtistId && artists[0]?.id) setNewKeyArtistId(artists[0].id);
  }, [artists.length]);

  const openEdit = (tr: Track) => {
    setEditingTrack(tr);
    setEditTitle(tr.title);
    setEditDesc(tr.description || '');
    setEditHashtags(tr.hashtags || '');
    setEditLyrics(tr.lyrics || '');
    setEditVisibility(tr.visibility || 'public');
    setEditScheduledAt(tr.scheduledAt ? tr.scheduledAt.slice(0, 16) : '');
    setEditCommentsEnabled(tr.commentsEnabled !== false);
    setEditMadeForKids(Boolean(tr.isMadeForKids));
    setEditLicensePrice(String(tr.licensePriceUsd || 29));
    setEditIdentayId(tr.identifaiAssetId || '');
  };

  const handleSaveTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrack) return;
    const res = await fetch(`/api/tracks/${editingTrack.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({
        title: editTitle,
        description: editDesc,
        hashtags: editHashtags,
        lyrics: editLyrics,
        visibility: editVisibility,
        scheduledAt: editVisibility === 'scheduled' && editScheduledAt ? new Date(editScheduledAt).toISOString() : null,
        commentsEnabled: editMadeForKids ? false : editCommentsEnabled,
        isMadeForKids: editMadeForKids,
        licensePriceUsd: Number(editLicensePrice) || 29,
        identifaiAssetId: editIdentayId
      })
    });
    if (res.ok) {
      setEditingTrack(null);
      setStatusMsg(ar ? 'تم حفظ تعديلات الإصدار بنجاح.' : 'Release updated successfully.');
      await loadData();
      onRefreshAll?.();
    }
  };

  const handleDeleteTrack = async (id: string) => {
    await fetch(`/api/tracks/${id}`, { method: 'DELETE', headers: authHeader() });
    setStatusMsg(ar ? 'تم حذف الإصدار.' : 'Release deleted.');
    await loadData();
    onRefreshAll?.();
  };

  const handleReplySubmit = async (commentId: string) => {
    if (!replyBody.trim()) return;
    const res = await fetch(`/api/creator/comments/${commentId}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ body: replyBody.trim() })
    });
    if (res.ok) {
      setReplyTargetId(null);
      setReplyBody('');
      setStatusMsg(ar ? 'تم إرسال رد المبدع.' : 'Creator reply posted.');
      await loadData();
    }
  };

  const handleTogglePin = async (c: TrackComment) => {
    await fetch(`/api/creator/comments/${c.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ isPinned: !c.isPinned })
    });
    await loadData();
  };

  const handleDeleteComment = async (id: string) => {
    await fetch(`/api/creator/comments/${id}`, { method: 'DELETE', headers: authHeader() });
    await loadData();
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyArtistId) return;
    const res = await fetch('/api/creator/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({
        artistId: newKeyArtistId,
        label: newKeyLabel.trim() || (ar ? 'مفتاح نشر وردود عالمي' : 'Global Publishing Key'),
        webhookUrl: newKeyWebhook.trim()
      })
    });
    if (res.ok) {
      setNewKeyLabel('');
      setNewKeyWebhook('');
      setStatusMsg(ar ? 'تم إنشاء مفتاح Creator API بنجاح.' : 'Creator API key generated.');
      await loadData();
    }
  };

  const handleDeliverCustomRequest = async (id: string) => {
    const url = (deliveryDrafts[id] || '').trim();
    if (!url) return;
    const res = await fetch(`/api/custom-requests/${id}/deliver`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ deliveryUrl: url })
    });
    if (res.ok) {
      setStatusMsg(ar ? 'تم تسليم الطلب الخاص للعميل بانتظار اعتماده.' : 'Custom request delivered to buyer for approval.');
      await loadData();
    }
  };

  const handleDeleteApiKey = async (id: string) => {
    await fetch(`/api/creator/api-keys/${id}`, { method: 'DELETE', headers: authHeader() });
    await loadData();
  };

  const copyText = (id: string, val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const topLevelComments = comments.filter((c) => !c.parentId);
  const repliesByParent = comments.reduce<Record<string, TrackComment[]>>((acc, c) => {
    if (c.parentId) {
      acc[c.parentId] = acc[c.parentId] || [];
      acc[c.parentId].push(c);
    }
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs + Artist Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab('content')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === 'content' ? 'bg-violet-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            {ar ? `إدارة المحتوى (${tracks.length})` : `Content Manager (${tracks.length})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('comments')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === 'comments' ? 'bg-cyan-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {ar ? `التعليقات والردود (${comments.length})` : `Comments & Replies (${comments.length})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('requests')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === 'requests' ? 'bg-amber-500 text-black' : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            {ar ? `الطلبات الخاصة (${customRequests.length})` : `Custom Requests (${customRequests.length})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('api')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === 'api' ? 'bg-emerald-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            {ar ? 'API النشر والردود العالمي' : 'Creator Publishing & Replies API'}
          </button>
        </div>

        <div className="w-full md:w-64">
          <DomTakSelect
            value={filterArtistId}
            onChange={setFilterArtistId}
            searchable
            searchPlaceholder={ar ? 'تصفية حسب الفنان...' : 'Filter by artist...'}
            options={[
              { value: '', label: ar ? 'جميع الفنانين والإصدارات' : 'All Artists & Releases' },
              ...artists.map((a) => ({ value: a.id, label: `${a.name} (${a.handle})`, keywords: `${a.name} ${a.handle}` }))
            ]}
          />
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-300 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {statusMsg}
          </span>
          <button type="button" onClick={() => setStatusMsg(null)} className="text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SUB-TAB 1: CONTENT MANAGER */}
      {subTab === 'content' && (
        <div className="space-y-3">
          {tracks.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
              {ar ? 'لا توجد إصدارات مطابقة حالياً.' : 'No releases found.'}
            </div>
          ) : (
            tracks.map((tr) => (
              <div
                key={tr.id}
                className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className={`w-14 h-14 rounded-xl bg-gradient-to-br ${tr.coverGradient} shrink-0 overflow-hidden flex items-center justify-center`}>
                    {tr.coverUrl ? (
                      <img src={tr.coverUrl} alt={tr.title} className="w-full h-full object-cover" />
                    ) : tr.hasVideo ? (
                      <Video className="w-5 h-5 text-white" />
                    ) : (
                      <Headphones className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-sm truncate">{tr.title}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-zinc-800 text-zinc-300">
                        {tr.hasVideo ? (ar ? 'فيديو' : 'Video') : ar ? 'صوت' : 'Audio'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          (tr.visibility || 'public') === 'public'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : tr.visibility === 'scheduled'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {tr.visibility || 'public'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-950 border border-zinc-800 text-zinc-300 flex items-center gap-1">
                        {tr.commentsEnabled === false ? <EyeOff className="w-3 h-3 text-rose-400" /> : <MessageSquare className="w-3 h-3 text-cyan-400" />}
                        {tr.commentsEnabled === false ? (ar ? 'التعليقات مغلقة' : 'Comments Off') : ar ? 'التعليقات مفعّلة' : 'Comments On'}
                      </span>
                      {tr.isMadeForKids && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
                          {ar ? 'مخصص للأطفال (COPPA)' : 'Made for Kids (COPPA)'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400">
                      {tr.artistName} • {tr.plays.toLocaleString()} {ar ? 'مشاهدة/استماع' : 'plays'} • ${tr.licensePriceUsd} {ar ? 'ترخيص' : 'license'}
                      {tr.identifaiAssetId && <span className="ms-2 font-mono text-amber-300">IDENTAY: {tr.identifaiAssetId}</span>}
                    </div>
                    {tr.hashtags && (
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-cyan-300">
                        <Hash className="w-3 h-3" />
                        <span>{tr.hashtags}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(tr)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-200 text-xs font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> {ar ? 'تعديل / جدولة / هاشتاج' : 'Edit / Schedule'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTrack(tr.id)}
                    className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 cursor-pointer"
                    title={ar ? 'حذف' : 'Delete'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 2: THREADED COMMENTS & REPLIES (AUDIO + VIDEO) */}
      {subTab === 'comments' && (
        <div className="space-y-4">
          {topLevelComments.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
              {ar ? 'لا توجد تعليقات بعد على أعمالك الصوتية أو المرئية.' : 'No comments yet across your audio & video releases.'}
            </div>
          ) : (
            topLevelComments.map((c) => {
              const replies = repliesByParent[c.id] || [];
              return (
                <div key={c.id} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-xs">{c.authorName}</span>
                      {c.isCreatorReply && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold">
                          {ar ? 'المبدع' : 'Creator'}
                        </span>
                      )}
                      {c.isPinned && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                          <Pin className="w-3 h-3" /> {ar ? 'مثبّت' : 'Pinned'}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[10px] text-zinc-300 inline-flex items-center gap-1">
                        {c.trackHasVideo ? <Video className="w-3 h-3 text-cyan-400" /> : <Headphones className="w-3 h-3 text-violet-400" />}
                        {c.trackTitle || c.trackId}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReplyTargetId(replyTargetId === c.id ? null : c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 text-[11px] font-bold cursor-pointer"
                      >
                        <Reply className="w-3 h-3" /> {ar ? 'رد' : 'Reply'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[11px] font-bold cursor-pointer"
                      >
                        <Pin className="w-3 h-3" /> {c.isPinned ? (ar ? 'إلغاء التثبيت' : 'Unpin') : ar ? 'تثبيت' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(c.id)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-200 leading-relaxed">{c.body}</p>

                  {/* Replies Thread */}
                  {replies.length > 0 && (
                    <div className="ms-4 ps-3 border-s-2 border-zinc-800 space-y-2">
                      {replies.map((rep) => (
                        <div key={rep.id} className="rounded-xl bg-zinc-950/80 border border-zinc-800/80 p-3 flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-xs text-white">{rep.authorName}</span>
                              {rep.isCreatorReply && (
                                <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold">
                                  {ar ? 'رد المبدع' : 'Creator Reply'}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-300">{rep.body}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(rep.id)}
                            className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inline Reply Box */}
                  {replyTargetId === c.id && (
                    <div className="flex items-center gap-2 pt-2">
                      <input
                        type="text"
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder={ar ? 'اكتب ردك الرسمي على المتابع...' : 'Write your official creator reply...'}
                        className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-cyan-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleReplySubmit(c.id)}
                        className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                      >
                        {ar ? 'إرسال الرد' : 'Send Reply'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUB-TAB 3: CUSTOM GIFT REQUESTS ($50 / $100 / $200) */}
      {subTab === 'requests' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-gradient-to-r from-amber-950/50 via-zinc-900 to-violet-950/60 border border-zinc-800 p-4 text-xs text-zinc-300">
            {ar
              ? 'الطلبات الخاصة الواردة من الجمهور ($50 أغنية باسم العميل • $100 فيديو إهداء • $200 أغنية + فيديو كليب). سلّم العمل خلال 5 أيام ليتم اعتماد الطلب وتحويل حصتك تلقائياً.'
              : 'Incoming Custom Fan Requests ($50 Custom Song • $100 Video Greeting • $200 Song + Music Video). Deliver within 5 days for buyer approval & payout.'}
          </div>
          {customRequests.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
              {ar ? 'لا توجد طلبات إهداء خاصة واردة حالياً.' : 'No incoming custom requests yet.'}
            </div>
          ) : (
            customRequests.map((reqRow) => (
              <div key={reqRow.id} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-extrabold">
                      ${reqRow.amountUsd}
                    </span>
                    <span className="font-bold text-white text-sm">
                      {ar ? `إهداء باسم: ${reqRow.recipientName}` : `For: ${reqRow.recipientName}`}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-[10px] font-bold">
                      {reqRow.status}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400">
                    {reqRow.artistName} • {reqRow.buyerEmail}
                  </span>
                </div>
                {reqRow.dedicationNotes && <p className="text-xs text-zinc-300 whitespace-pre-wrap">{reqRow.dedicationNotes}</p>}
                {reqRow.deliveryUrl && (
                  <div className="text-xs text-emerald-300 font-mono truncate">
                    {ar ? 'رابط التسليم:' : 'Delivered URL:'} {reqRow.deliveryUrl}
                  </div>
                )}
                {(reqRow.status === 'held' || reqRow.status === 'revision_requested') && (
                  <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                    <input
                      type="url"
                      value={deliveryDrafts[reqRow.id] || ''}
                      onChange={(e) => setDeliveryDrafts((prev) => ({ ...prev, [reqRow.id]: e.target.value }))}
                      placeholder={ar ? 'ضع رابط الأغنية أو الفيديو الجاهز للتسليم...' : 'Paste finished song/video URL to deliver...'}
                      className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeliverCustomRequest(reqRow.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> {ar ? 'تسليم الطلب' : 'Deliver Order'}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 4: CREATOR PUBLISHING & SOCIAL REPLIES PUBLIC API (v1) */}
      {subTab === 'api' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-gradient-to-r from-emerald-950/70 via-zinc-900 to-cyan-950/60 border border-zinc-800 p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <KeyRound className="w-4 h-4" />
              {ar ? 'واجهة برمجة المبدعين العالمية (DomTak Creator API v1)' : 'DomTak Global Creator Publishing & Replies API (v1)'}
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {ar
                ? 'اربط حسابك أو استوديوك مع منصات النشر وإدارة السوشيال ميديا العالمية لتعديل المحتوى والهاشتاج والجدولة والرد على جميع تعليقات المتابعين على الصوت والفيديو من مكان واحد.'
                : 'Connect your artist or studio with global publishing & social management platforms to edit releases, hashtags, schedules, and reply to all audio & video fan comments programmatically.'}
            </p>
          </div>

          <form onSubmit={handleCreateApiKey} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'الفنان / الاستوديو' : 'Artist / Studio'}</label>
              <DomTakSelect
                value={newKeyArtistId}
                onChange={setNewKeyArtistId}
                searchable
                options={artists.map((a) => ({ value: a.id, label: a.name, keywords: `${a.name} ${a.handle}` }))}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'اسم المنصة / التكامل' : 'Integration Label'}</label>
              <input
                type="text"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder={ar ? 'مثال: Postati / منصة النشر' : 'e.g. Global Social Manager'}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'رابط Webhook (اختياري)' : 'Webhook URL (Optional)'}</label>
              <input
                type="url"
                value={newKeyWebhook}
                onChange={(e) => setNewKeyWebhook(e.target.value)}
                placeholder="https://partner.app/webhooks/domtak"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {ar ? 'إنشاء مفتاح API' : 'Generate API Key'}
            </button>
          </form>

          {/* Active Keys */}
          <div className="space-y-2.5">
            {apiKeys.map((k) => (
              <div key={k.id} className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-white">{k.label}</div>
                  <div className="font-mono text-xs text-emerald-300 bg-zinc-950 px-2.5 py-1 rounded-lg border border-zinc-800 inline-block">
                    {k.apiKey}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(k.id, k.apiKey)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> {copiedId === k.id ? (ar ? 'تم النسخ' : 'Copied') : ar ? 'نسخ المفتاح' : 'Copy Key'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteApiKey(k.id)}
                    className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Ready-to-Use Endpoint Reference */}
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-2.5 font-mono text-[11px] text-zinc-300" dir="ltr">
            <div className="text-xs font-sans font-bold text-cyan-300">DomTak Creator API v1 — Header: X-DomTak-API-Key: &lt;your_key&gt;</div>
            <div><span className="text-emerald-400">GET</span>    /api/v1/creator/content — List all releases (audio & video)</div>
            <div><span className="text-amber-400">PATCH</span>  /api/v1/creator/content/:id — Edit title, description, hashtags, lyrics, visibility, schedule, commentsEnabled</div>
            <div><span className="text-rose-400">DELETE</span> /api/v1/creator/content/:id — Remove release</div>
            <div><span className="text-emerald-400">GET</span>    /api/v1/creator/comments — Fetch all fan comments & threads (audio + video)</div>
            <div><span className="text-cyan-400">POST</span>   /api/v1/creator/comments/:id/reply — Post official creator reply to any client comment</div>
            <div><span className="text-amber-400">PATCH</span>  /api/v1/creator/comments/:id — Pin/Unpin or Hide comment</div>
          </div>

          {/* 1-Click Official MCP Server Setup for AI Agents */}
          {(() => {
            const sampleKey = apiKeys[0]?.apiKey || 'dtk_live_YOUR_API_KEY';
            const mcpJson = JSON.stringify(
              {
                mcpServers: {
                  domtak: {
                    command: 'node',
                    args: ['mcp/domtak-mcp-server.js'],
                    env: {
                      DOMTAK_API_URL: window.location.origin,
                      DOMTAK_API_KEY: sampleKey
                    }
                  }
                }
              },
              null,
              2
            );
            return (
              <div className="rounded-2xl bg-gradient-to-br from-violet-950/50 via-zinc-950 to-cyan-950/40 border border-violet-500/35 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-violet-300">
                      {ar ? 'ربط أي وكيل ذكاء اصطناعي عبر MCP (DomTak Creator & Studio MCP)' : 'Connect Any AI Agent via MCP (DomTak Creator & Studio MCP)'}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {ar
                        ? 'انسخ هذا الإعداد في أي وكيل AI (Gemini / Claude / Antigravity / Cursor) ليدير قناتك ويرد على التعليقات والطلبات تلقائياً.'
                        : 'Paste this into any MCP-compatible AI agent to manage your catalog, hashtags, comments, and custom requests autonomously.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText('mcp-json', mcpJson)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === 'mcp-json' ? (ar ? 'تم النسخ' : 'Copied') : ar ? 'نسخ إعداد MCP' : 'Copy MCP Config'}
                  </button>
                </div>
                <pre dir="ltr" className="rounded-xl bg-black/70 border border-zinc-800 p-3.5 text-[11px] font-mono text-cyan-200 overflow-x-auto">
                  {mcpJson}
                </pre>
              </div>
            );
          })()}
        </div>
      )}

      {/* EDIT TRACK MODAL */}
      {editingTrack && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTrack}
            className="w-full max-w-2xl rounded-2xl bg-zinc-900 border border-zinc-700 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-violet-400" />
                {ar ? 'تعديل الإصدار والهاشتاج والجدولة' : 'Edit Release, Hashtags & Schedule'}
              </h3>
              <button type="button" onClick={() => setEditingTrack(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'العنوان' : 'Title'}</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'رقم شهادة IDENTAY.com' : 'IDENTAY.com Asset ID'}</label>
                <input
                  type="text"
                  value={editIdentayId}
                  onChange={(e) => setEditIdentayId(e.target.value)}
                  placeholder="IDTY-TRACK-2026-XXXX"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'الوصف (Description)' : 'Description'}</label>
              <textarea
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'الهاشتاج (Hashtags)' : 'Hashtags'}</label>
              <input
                type="text"
                value={editHashtags}
                onChange={(e) => setEditHashtags(e.target.value)}
                placeholder="#DomTak #ArabicPop #AIOriginal #دُم_تَك"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-cyan-300"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'كلمات الأغنية / النص (Lyrics)' : 'Lyrics / Transcript'}</label>
              <textarea
                rows={3}
                value={editLyrics}
                onChange={(e) => setEditLyrics(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'حالة الظهور' : 'Visibility'}</label>
                <DomTakSelect
                  value={editVisibility}
                  onChange={(v) => setEditVisibility(v as 'public' | 'unlisted' | 'private' | 'scheduled')}
                  options={[
                    { value: 'public', label: ar ? 'عام (Public)' : 'Public' },
                    { value: 'unlisted', label: ar ? 'غير مدرج (Unlisted)' : 'Unlisted' },
                    { value: 'private', label: ar ? 'خاص (Private)' : 'Private' },
                    { value: 'scheduled', label: ar ? 'مجدول (Scheduled)' : 'Scheduled' }
                  ]}
                />
              </div>
              {editVisibility === 'scheduled' && (
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'تاريخ النشر المجدول' : 'Scheduled Date'}</label>
                  <input
                    type="datetime-local"
                    value={editScheduledAt}
                    onChange={(e) => setEditScheduledAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">{ar ? 'سعر الترخيص التجاري ($)' : 'Sync License ($)'}</label>
                <input
                  type="number"
                  min={5}
                  value={editLicensePrice}
                  onChange={(e) => setEditLicensePrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-sky-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={editMadeForKids}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setEditMadeForKids(checked);
                  if (checked) setEditCommentsEnabled(false);
                }}
                className="rounded border-zinc-700 bg-zinc-950 text-sky-500"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
              <span>
                {ar
                  ? 'مخصص للأطفال (COPPA — يغلق التعليقات ويمنع الإعلانات السلوكية تلقائياً)'
                  : 'Made for Kids (U.S. COPPA — automatically disables comments & personalized ads)'}
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                disabled={editMadeForKids}
                checked={!editMadeForKids && editCommentsEnabled}
                onChange={(e) => setEditCommentsEnabled(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-950 text-violet-600 disabled:opacity-40"
              />
              <Eye className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {ar
                  ? 'تفعيل التعليقات والردود على هذا الإصدار (سواء صوتي أو فيديو)'
                  : 'Enable threaded comments & replies on this release (Audio or Video)'}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> {ar ? 'حفظ التعديلات' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
