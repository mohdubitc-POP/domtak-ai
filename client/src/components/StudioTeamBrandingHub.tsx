import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Globe2,
  Image as ImageIcon,
  Palette,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Video
} from 'lucide-react';
import type { Artist } from '../types';
import type { Lang } from '../i18n';
import { DomTakSelect } from './DomTakSelect';
import { updateArtistBranding } from '../api';

interface StudioTeamBrandingHubProps {
  lang: Lang;
  artists: Artist[];
  activeArtistId?: string;
  lockArtist?: boolean;
  totalMonthlyPlays?: number;
  mode?: 'all' | 'tier_only' | 'profile_only';
  hideTeamSection?: boolean;
  onUpdated: () => void;
}

interface TeamMember {
  id: string;
  studioId: string;
  memberName: string;
  memberEmail: string;
  role: 'owner' | 'editor' | 'finance';
  status: string;
  createdAt: string;
}

export const StudioTeamBrandingHub: React.FC<StudioTeamBrandingHubProps> = ({
  lang,
  artists,
  activeArtistId = '',
  lockArtist = false,
  totalMonthlyPlays = 0,
  mode = 'all',
  hideTeamSection = false,
  onUpdated
}) => {
  const ar = lang === 'ar';
  const [selectedArtistId, setSelectedArtistId] = useState(activeArtistId || artists[0]?.id || '');
  const [uploadingMedia, setUploadingMedia] = useState<'avatar' | 'banner' | null>(null);
  const selectedArtist = artists.find((a) => a.id === selectedArtistId) || artists[0] || null;

  // Profile Customization State
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [genre, setGenre] = useState('');
  const [trailerUrl, setTrailerUrl] = useState('');
  const [website, setWebsite] = useState('');
  const [instagram, setInstagram] = useState('');
  const [xHandle, setXHandle] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Team State
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'owner' | 'editor' | 'finance'>('editor');
  const [msg, setMsg] = useState<string | null>(null);

  const authHeader = (): Record<string, string> => {
    const t = localStorage.getItem('domtak_token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  };

  useEffect(() => {
    if (activeArtistId && artists.some((a) => a.id === activeArtistId)) {
      setSelectedArtistId(activeArtistId);
    } else if (!selectedArtistId && artists[0]?.id) {
      setSelectedArtistId(artists[0].id);
    }
  }, [activeArtistId, artists.length]);

  const handleArtistMediaUpload = async (kind: 'avatar' | 'banner', file: File | null) => {
    if (!file || !selectedArtist) return;
    setUploadingMedia(kind);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append(kind, file);
      await updateArtistBranding(selectedArtist.id, fd);
      setMsg(
        kind === 'banner'
          ? ar
            ? `تم تحديث غلاف صفحة "${selectedArtist.name}" بنجاح!`
            : `Updated channel banner for "${selectedArtist.name}"!`
          : ar
          ? `تم تحديث صورة/لوجو "${selectedArtist.name}" بنجاح!`
          : `Updated avatar for "${selectedArtist.name}"!`
      );
      onUpdated();
    } finally {
      setUploadingMedia(null);
    }
  };

  useEffect(() => {
    if (!selectedArtist) return;
    setName(selectedArtist.name || '');
    setBio(selectedArtist.bio || '');
    setGenre(selectedArtist.genre || '');
    setTrailerUrl(selectedArtist.trailerUrl || '');
    setWebsite(selectedArtist.socialLinks?.website || '');
    setInstagram(selectedArtist.socialLinks?.instagram || '');
    setXHandle(selectedArtist.socialLinks?.x || '');

    fetch(`/api/studio/team?studioId=${encodeURIComponent(selectedArtist.id)}`, { headers: authHeader() })
      .then((r) => r.json())
      .then((d) => setMembers(d.members || []))
      .catch(() => setMembers([]));
  }, [selectedArtist?.id]);

  // Compute Live 40% -> 50% -> 60% Tier Progress
  const effectivePlays = Math.max(totalMonthlyPlays, selectedArtist?.monthlyListeners || 0);
  const currentTier = effectivePlays >= 150000 ? 60 : effectivePlays >= 25000 ? 50 : 40;
  const nextTarget = currentTier === 40 ? 25000 : currentTier === 50 ? 150000 : 150000;
  const progressPct = currentTier === 60 ? 100 : Math.min(100, Math.round((effectivePlays / nextTarget) * 100));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedArtist) return;
    setSavingProfile(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/artists/${selectedArtist.id}/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({
          name,
          bio,
          genre,
          trailerUrl,
          socialLinks: { website, instagram, x: xHandle }
        })
      });
      if (res.ok) {
        setMsg(ar ? 'تم تحديث بيانات وتخصيص القناة بنجاح.' : 'Channel profile & customization saved.');
        onUpdated();
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedArtist || !memberName.trim() || !memberEmail.trim()) return;
    const res = await fetch('/api/studio/team', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({
        studioId: selectedArtist.id,
        memberName: memberName.trim(),
        memberEmail: memberEmail.trim(),
        role: memberRole
      })
    });
    if (res.ok) {
      setMemberName('');
      setMemberEmail('');
      setMsg(ar ? 'تمت إضافة عضو الفريق بصلاحياته المحددة.' : 'Team member added with assigned role.');
      const d = await fetch(`/api/studio/team?studioId=${encodeURIComponent(selectedArtist.id)}`, { headers: authHeader() }).then((r) => r.json());
      setMembers(d.members || []);
    }
  };

  const handleRemoveMember = async (id: string) => {
    await fetch(`/api/studio/team/${id}`, { method: 'DELETE', headers: authHeader() });
    setMembers((prev) => prev.filter((m) => m.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* 40% -> 50% -> 60% LIVE REVENUE SHARE TIER TRACKER + CSV EXPORT */}
      {mode !== 'profile_only' && (
      <div className="rounded-2xl bg-gradient-to-r from-violet-950/80 via-zinc-900 to-emerald-950/70 border border-zinc-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 uppercase tracking-wider">
              <Award className="w-4 h-4" />
              {ar ? 'سلّم أرباح المبدع (40% ← 50% ← 60%)' : 'Creator Revenue Share Ladder (40% → 50% → 60%)'}
            </div>
            <h2 className="text-xl font-extrabold text-white mt-1">
              {ar
                ? `نسبتك الحالية: ${currentTier}% للمبدع / ${100 - currentTier}% لدُم تَك`
                : `Your Current Share: ${currentTier}% Creator / ${100 - currentTier}% DomTak`}
            </h2>
            <p className="text-xs text-zinc-300 mt-1">
              {currentTier === 60
                ? ar
                  ? 'أنت في أعلى مستوى شريك (60%) — أقصى عائد على الإعلانات والاشتراكات والتراخيص.'
                  : 'You unlocked the top Partner tier (60%) across Ads, Subscriptions & Licenses.'
                : ar
                ? `الاستماعات/المشاهدات الحالية: ${effectivePlays.toLocaleString()} من ${nextTarget.toLocaleString()} للترقية للمستوى التالي (${currentTier + 10}%).`
                : `Current monthly plays: ${effectivePlays.toLocaleString()} / ${nextTarget.toLocaleString()} to unlock ${currentTier + 10}% share.`}
            </p>
          </div>
          <a
            href={`/api/creator/earnings/csv?token=${encodeURIComponent(localStorage.getItem('domtak_token') || '')}`}
            download="domtak-creator-earnings.csv"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            <Download className="w-4 h-4" />
            {ar ? 'تصدير كشف الأرباح (CSV)' : 'Export Earnings CSV'}
          </a>
        </div>

        <div className="space-y-1.5">
          <div className="h-3 rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-bold text-zinc-400">
            <span className={currentTier >= 40 ? 'text-violet-300' : ''}>{ar ? 'موثّق 40% (من أول يوم)' : 'Verified 40% (Day 1)'}</span>
            <span className={currentTier >= 50 ? 'text-cyan-300' : ''}>{ar ? 'صاعد 50% (25K + شخصية مثبّتة)' : 'Rising 50% (25K + Locked Character)'}</span>
            <span className={currentTier >= 60 ? 'text-emerald-300' : ''}>{ar ? 'شريك 60% (150K / استوديو)' : 'Partner 60% (150K / Studio)'}</span>
          </div>
        </div>
      </div>
      )}

      {mode !== 'tier_only' && msg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      {/* CHANNEL CUSTOMIZATION + STUDIO TEAM GRID */}
      {mode !== 'tier_only' && (
      <div className={`grid grid-cols-1 ${hideTeamSection ? '' : 'lg:grid-cols-2'} gap-6`}>
        {/* Channel Customization */}
        <form onSubmit={handleSaveProfile} className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-violet-400" />
              {ar ? 'تخصيص صفحة الفنان / الاستوديو' : 'Channel Customization'}
            </h3>
            {!lockArtist && (
              <div className="w-48">
                <DomTakSelect
                  value={selectedArtistId}
                  onChange={setSelectedArtistId}
                  searchable
                  options={artists.map((a) => ({ value: a.id, label: a.name, keywords: `${a.name} ${a.handle}` }))}
                />
              </div>
            )}
          </div>

          {/* Live 16:9 Channel Cover Banner & Avatar Uploader for Selected Artist */}
          {selectedArtist && (
            <div className="rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950">
              <div className="hero-dark-surface relative h-28 sm:h-32 bg-gradient-to-r from-violet-950 via-zinc-900 to-cyan-950 overflow-hidden">
                {selectedArtist.bannerUrl ? (
                  <img
                    src={selectedArtist.bannerUrl}
                    alt={selectedArtist.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                    {ar ? 'لا يوجد غلاف حالياً — اضغط لرفع غلاف 16:9' : 'No cover banner yet — click to upload 16:9 banner'}
                  </div>
                )}
                <label className="absolute top-2.5 end-2.5 px-3 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 border border-white/15 text-[11px] font-bold text-white cursor-pointer flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                  {uploadingMedia === 'banner'
                    ? ar
                      ? 'جاري الرفع...'
                      : 'Uploading...'
                    : ar
                    ? 'تغيير / رفع غلاف الصفحة (16:9)'
                    : 'Upload / Change Cover (16:9)'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleArtistMediaUpload('banner', e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 -mt-8 relative z-10">
                  <label className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-600 border-2 border-zinc-950 overflow-hidden flex items-center justify-center shadow-lg cursor-pointer group shrink-0">
                    {selectedArtist.avatarUrl ? (
                      <img src={selectedArtist.avatarUrl} alt={selectedArtist.name} className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-white" />
                    )}
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] font-bold text-white transition">
                      {uploadingMedia === 'avatar' ? '...' : ar ? 'تغيير' : 'Edit'}
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleArtistMediaUpload('avatar', e.target.files?.[0] || null)}
                    />
                  </label>
                  <div className="pt-4">
                    <div className="text-xs font-extrabold text-white">{selectedArtist.name}</div>
                    <div className="text-[11px] text-zinc-400">{selectedArtist.handle}</div>
                  </div>
                </div>
                <span className="text-[10px] text-zinc-400">
                  {ar ? 'اضغط على الصورة أو الغلاف للتعديل الفوري' : 'Click avatar or cover to update immediately'}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'الاسم المعروض' : 'Display Name'}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'النوع الفني' : 'Primary Genre'}</label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-zinc-400 mb-1">{ar ? 'النبذة التعريفية (Bio)' : 'Channel Bio'}</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-zinc-400 mb-1 flex items-center gap-1">
              <Video className="w-3.5 h-3.5 text-cyan-400" />
              {ar ? 'رابط الفيديو الترحيبي للقناة (Channel Trailer URL)' : 'Channel Trailer Video URL'}
            </label>
            <input
              type="url"
              value={trailerUrl}
              onChange={(e) => setTrailerUrl(e.target.value)}
              placeholder="https://media.domtak.ai/releases/..."
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1 flex items-center gap-1">
                <Globe2 className="w-3 h-3" /> {ar ? 'الموقع الرسمي' : 'Website'}
              </label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">Instagram</label>
              <input
                type="text"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@handle"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">X</label>
              <input
                type="text"
                value={xHandle}
                onChange={(e) => setXHandle(e.target.value)}
                placeholder="@handle"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {ar ? 'حفظ تخصيص القناة' : 'Save Channel Customization'}
          </button>
        </form>

        {/* Studio Team & Roles (Only shown at Studio Level, hidden for standalone artist) */}
        {!hideTeamSection && (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              {ar ? 'فريق العمل والصلاحيات (Studio Team & Roles)' : 'Studio Team & Permissions'}
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              {ar
                ? 'أضف فريقك بدون مشاركة كلمة المرور: مالك (كل الصلاحيات)، محرر (رفع وتعديل المحتوى فقط)، محاسب (الأرباح والتقارير فقط).'
                : 'Add team members without sharing passwords: Owner (full access), Editor (upload & edit only), Finance (earnings & CSV only).'}
            </p>
          </div>

          <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder={ar ? 'اسم العضو' : 'Member Name'}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
            />
            <input
              type="email"
              required
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              placeholder={ar ? 'البريد الإلكتروني' : 'Email Address'}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
            />
            <DomTakSelect
              value={memberRole}
              onChange={(v) => setMemberRole(v as 'owner' | 'editor' | 'finance')}
              options={[
                { value: 'editor', label: ar ? 'محرر محتوى (Editor)' : 'Content Editor' },
                { value: 'finance', label: ar ? 'مدير مالي (Finance)' : 'Finance & Payouts' },
                { value: 'owner', label: ar ? 'مالك مشارك (Owner)' : 'Co-Owner' }
              ]}
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> {ar ? 'إضافة للفريق' : 'Add Member'}
            </button>
          </form>

          <div className="space-y-2 pt-2">
            {members.length === 0 ? (
              <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-4 text-center text-xs text-zinc-500">
                {ar ? 'لم تتم إضافة أعضاء فريق بعد.' : 'No team members added yet.'}
              </div>
            ) : (
              members.map((m) => (
                <div key={m.id} className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      {m.memberName}
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300 uppercase">
                        {m.role}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400">{m.memberEmail}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(m.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3 text-[11px] text-zinc-400 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {ar
                ? 'حماية الحقوق وتوزيع العوائد الذكي (Smart Split) تتم تلقائياً بقرار IDENTAY.com — بدون تعقيدات أو محاكم داخل المنصة.'
                : 'IP verification & Smart Split revenue routing are governed automatically by IDENTAY.com.'}
            </span>
          </div>
        </div>
        )}
      </div>
      )}
    </div>
  );
};
