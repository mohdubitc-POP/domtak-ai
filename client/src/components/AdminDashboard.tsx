import React, { useEffect, useState } from 'react';
import {
  Coins,
  Sliders,
  Tag,
  ShieldCheck,
  TrendingUp,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  RefreshCw,
  Loader2
} from 'lucide-react';
import { DomTakSelect } from './DomTakSelect';

interface AdminPack {
  id: string;
  nameEn: string;
  nameAr: string;
  credits: number;
  priceUsd: number;
  badgeEn: string;
  badgeAr: string;
  popular: boolean;
  active: boolean;
  sortOrder: number;
}

interface AdminService {
  actionType: string;
  labelEn: string;
  labelAr: string;
  credits: number;
  apiCostUsd: number;
  provider: string;
  active: boolean;
}

interface AdminDiscount {
  id: string;
  code: string;
  descriptionEn: string;
  descriptionAr: string;
  discountPercent: number;
  bonusCredits: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
}

interface KycRow {
  id: string;
  user_id: string;
  full_legal_name: string;
  country: string;
  id_document_type: string;
  id_document_last4: string;
  id_front_url: string;
  selfie_url: string;
  voice_consent_signed: number;
  status: string;
  submitted_at: string;
}

interface MarginReport {
  totalCreditsSpent: number;
  totalBillableEvents: number;
  grossRevenueUsd: number;
  realApiGpuCostUsd: number;
  netProfitUsd: number;
  marginPercent: number;
  recentLedger: Array<{
    id: string;
    user_id: string;
    action_type: string;
    credits_delta: number;
    estimated_api_cost_usd: number;
    provider: string;
    note: string;
    created_at: string;
  }>;
}

interface AdminDashboardProps {
  lang: 'ar' | 'en';
  onBack: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ lang, onBack }) => {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<'packs' | 'services' | 'discounts' | 'kyc' | 'margin'>('packs');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [packs, setPacks] = useState<AdminPack[]>([]);
  const [services, setServices] = useState<AdminService[]>([]);
  const [discounts, setDiscounts] = useState<AdminDiscount[]>([]);
  const [kycRows, setKycRows] = useState<KycRow[]>([]);
  const [margin, setMargin] = useState<MarginReport | null>(null);

  // New Pack Form
  const [newPack, setNewPack] = useState({
    nameAr: '',
    nameEn: '',
    credits: 2000,
    priceUsd: 17.99,
    badgeAr: '',
    badgeEn: '',
    popular: false
  });

  // New Service Form
  const [newSvc, setNewSvc] = useState({
    actionType: '',
    labelAr: '',
    labelEn: '',
    credits: 20,
    apiCostUsd: 0.05,
    provider: 'modal_h100_ltx25'
  });

  // New Discount Form
  const [newDisc, setNewDisc] = useState({
    code: '',
    descriptionAr: '',
    descriptionEn: '',
    discountPercent: 15,
    bonusCredits: 50,
    maxUses: 500
  });

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/config');
      const data = await res.json();
      if (res.ok) {
        setPacks(data.packs || []);
        setServices(data.services || []);
        setDiscounts(data.discounts || []);
        setKycRows(data.kycSubmissions || []);
        setMargin(data.margin || null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const flash = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg(null), 3500);
  };

  const savePack = async (p: Partial<AdminPack>) => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/packs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(p)
      });
      const data = await res.json();
      if (res.ok) {
        setPacks(data.packs);
        flash(isAr ? 'تم حفظ الباقة بنجاح ✅' : 'Pack saved ✅');
      }
    } finally {
      setSaving(false);
    }
  };

  const removePack = async (id: string) => {
    const res = await fetch(`/api/admin/packs/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      setPacks(data.packs);
      flash(isAr ? 'تم حذف الباقة' : 'Pack deleted');
    }
  };

  const saveService = async (s: Partial<AdminService>) => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(s)
      });
      const data = await res.json();
      if (res.ok) {
        setServices(data.services);
        flash(isAr ? 'تم تحديث سعر الخدمة ✅' : 'Service pricing updated ✅');
      }
    } finally {
      setSaving(false);
    }
  };

  const removeService = async (actionType: string) => {
    const res = await fetch(`/api/admin/services/${actionType}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      setServices(data.services);
      flash(isAr ? 'تم حذف الخدمة' : 'Service deleted');
    }
  };

  const saveDiscount = async (d: Partial<AdminDiscount>) => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/discounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(d)
      });
      const data = await res.json();
      if (res.ok) {
        setDiscounts(data.discounts);
        flash(isAr ? 'تم حفظ كود الخصم ✅' : 'Promo code saved ✅');
      }
    } finally {
      setSaving(false);
    }
  };

  const removeDiscount = async (id: string) => {
    const res = await fetch(`/api/admin/discounts/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      setDiscounts(data.discounts);
      flash(isAr ? 'تم حذف كود الخصم' : 'Discount deleted');
    }
  };

  const reviewKyc = async (id: string, status: 'approved' | 'rejected') => {
    const res = await fetch(`/api/kyc/${id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    if (res.ok) {
      await loadConfig();
      flash(status === 'approved' ? (isAr ? 'تم قبول التوثيق ✅' : 'KYC Approved ✅') : isAr ? 'تم رفض الطلب' : 'KYC Rejected');
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="rounded-3xl bg-zinc-900/90 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-xl font-black text-white">
                {isAr ? 'لوحة تحكم الأدمن الديناميكية — DomTak.ai' : 'DomTak.ai Dynamic Admin Control Panel'}
              </h1>
              <p className="text-xs text-zinc-400">
                {isAr
                  ? 'كل الأسعار والباقات والخصومات والخدمات ديناميكية 100% من الجداول — صفر أرقام ثابتة في الكود.'
                  : '100% database-driven dynamic tables for Credit Packs, Service Pricing, Discounts, KYC & Live P&L.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadConfig}
            className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isAr ? 'تحديث الجداول' : 'Refresh'}
          </button>
        </div>

        {msg && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold px-4 py-3">
            {msg}
          </div>
        )}

        {/* Admin Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'packs', icon: Coins, ar: 'باقات الكريديت', en: 'Credit Packs' },
            { id: 'services', icon: Sliders, ar: 'أسعار الخدمات', en: 'Service Pricing' },
            { id: 'discounts', icon: Tag, ar: 'الخصومات والكوبونات', en: 'Discounts & Promos' },
            { id: 'kyc', icon: ShieldCheck, ar: 'طلبات الـ KYC', en: 'KYC Queue' },
            { id: 'margin', icon: TrendingUp, ar: 'الأرباح والهامش (P&L)', en: 'Live P&L Margin' }
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 whitespace-nowrap cursor-pointer transition ${
                  tab === t.id
                    ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-lg'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {isAr ? t.ar : t.en}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-zinc-400 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            {isAr ? 'جاري تحميل جداول الأدمن...' : 'Loading Admin Tables...'}
          </div>
        ) : (
          <>
            {/* TAB 1: CREDIT PACKS TABLE */}
            {tab === 'packs' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="p-3">{isAr ? 'الاسم (عربي)' : 'Name (AR)'}</th>
                        <th className="p-3">{isAr ? 'الاسم (إنجليزي)' : 'Name (EN)'}</th>
                        <th className="p-3">{isAr ? 'الكريديت' : 'Credits'}</th>
                        <th className="p-3">{isAr ? 'السعر ($)' : 'Price ($)'}</th>
                        <th className="p-3">{isAr ? 'الشارة' : 'Badge'}</th>
                        <th className="p-3">{isAr ? 'الحالة' : 'Active'}</th>
                        <th className="p-3">{isAr ? 'إجراء' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {packs.map((p, i) => (
                        <tr key={p.id} className="hover:bg-zinc-800/30">
                          <td className="p-2.5">
                            <input
                              value={p.nameAr}
                              onChange={(e) => {
                                const next = [...packs];
                                next[i] = { ...p, nameAr: e.target.value };
                                setPacks(next);
                              }}
                              className="w-36 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-white"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              value={p.nameEn}
                              onChange={(e) => {
                                const next = [...packs];
                                next[i] = { ...p, nameEn: e.target.value };
                                setPacks(next);
                              }}
                              className="w-36 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-white"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              type="number"
                              value={p.credits}
                              onChange={(e) => {
                                const next = [...packs];
                                next[i] = { ...p, credits: Number(e.target.value) };
                                setPacks(next);
                              }}
                              className="w-24 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-amber-300 font-bold"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              type="number"
                              step="0.01"
                              value={p.priceUsd}
                              onChange={(e) => {
                                const next = [...packs];
                                next[i] = { ...p, priceUsd: Number(e.target.value) };
                                setPacks(next);
                              }}
                              className="w-24 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-emerald-300 font-bold"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              value={p.badgeAr}
                              onChange={(e) => {
                                const next = [...packs];
                                next[i] = { ...p, badgeAr: e.target.value };
                                setPacks(next);
                              }}
                              className="w-40 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-zinc-200"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              checked={p.active}
                              onChange={(e) => {
                                const next = [...packs];
                                next[i] = { ...p, active: e.target.checked };
                                setPacks(next);
                              }}
                              className="accent-emerald-500 w-4 h-4"
                            />
                          </td>
                          <td className="p-2.5 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => savePack(p)}
                              disabled={saving}
                              className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {isAr ? 'حفظ' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => removePack(p.id)}
                              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-rose-600 text-zinc-300 hover:text-white cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Add New Pack Row */}
                <div className="rounded-2xl bg-zinc-900 border border-violet-500/30 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-violet-300 flex items-center gap-1.5">
                    <Plus className="w-4 h-4" /> {isAr ? 'إضافة باقة كريديت جديدة' : 'Add New Credit Pack'}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
                    <input
                      placeholder={isAr ? 'اسم عربي' : 'Arabic Name'}
                      value={newPack.nameAr}
                      onChange={(e) => setNewPack({ ...newPack, nameAr: e.target.value })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <input
                      placeholder={isAr ? 'اسم إنجليزي' : 'English Name'}
                      value={newPack.nameEn}
                      onChange={(e) => setNewPack({ ...newPack, nameEn: e.target.value })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <input
                      type="number"
                      placeholder="Credits"
                      value={newPack.credits}
                      onChange={(e) => setNewPack({ ...newPack, credits: Number(e.target.value) })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-amber-300"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Price USD"
                      value={newPack.priceUsd}
                      onChange={(e) => setNewPack({ ...newPack, priceUsd: Number(e.target.value) })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-emerald-300"
                    />
                    <input
                      placeholder={isAr ? 'شارة (اختياري)' : 'Badge'}
                      value={newPack.badgeAr}
                      onChange={(e) => setNewPack({ ...newPack, badgeAr: e.target.value, badgeEn: e.target.value })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newPack.nameAr && !newPack.nameEn) return;
                        savePack({ ...newPack, active: true, sortOrder: packs.length + 1 });
                        setNewPack({ nameAr: '', nameEn: '', credits: 2000, priceUsd: 17.99, badgeAr: '', badgeEn: '', popular: false });
                      }}
                      className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold px-3 py-2 cursor-pointer"
                    >
                      {isAr ? '+ إضافة الباقة' : '+ Add Pack'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: SERVICE PRICING TABLE */}
            {tab === 'services' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="p-3">{isAr ? 'كود الخدمة' : 'Action Key'}</th>
                        <th className="p-3">{isAr ? 'الوصف (عربي)' : 'Label (AR)'}</th>
                        <th className="p-3">{isAr ? 'سعر الكريديت' : 'Credits'}</th>
                        <th className="p-3">{isAr ? 'تكلفتنا ($)' : 'API Cost ($)'}</th>
                        <th className="p-3">{isAr ? 'الهامش %' : 'Margin %'}</th>
                        <th className="p-3">{isAr ? 'المحرّك' : 'Provider'}</th>
                        <th className="p-3">{isAr ? 'مفعل' : 'Active'}</th>
                        <th className="p-3">{isAr ? 'حفظ' : 'Save'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {services.map((s, i) => {
                        const sellUsd = s.credits / 100;
                        const mPct = sellUsd > 0 ? Math.round(((sellUsd - s.apiCostUsd) / sellUsd) * 100) : 0;
                        return (
                          <tr key={s.actionType} className="hover:bg-zinc-800/30">
                            <td className="p-2.5 font-mono text-cyan-300 font-bold">{s.actionType}</td>
                            <td className="p-2.5">
                              <input
                                value={s.labelAr}
                                onChange={(e) => {
                                  const next = [...services];
                                  next[i] = { ...s, labelAr: e.target.value };
                                  setServices(next);
                                }}
                                className="w-52 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-white"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="number"
                                value={s.credits}
                                onChange={(e) => {
                                  const next = [...services];
                                  next[i] = { ...s, credits: Number(e.target.value) };
                                  setServices(next);
                                }}
                                className="w-20 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-amber-300 font-bold"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="number"
                                step="0.005"
                                value={s.apiCostUsd}
                                onChange={(e) => {
                                  const next = [...services];
                                  next[i] = { ...s, apiCostUsd: Number(e.target.value) };
                                  setServices(next);
                                }}
                                className="w-24 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-zinc-200"
                              />
                            </td>
                            <td className="p-2.5">
                              <span className={`font-extrabold ${mPct >= 50 ? 'text-emerald-400' : 'text-amber-400'}`}>
                                {mPct}%
                              </span>
                            </td>
                            <td className="p-2.5 w-44">
                              <DomTakSelect
                                dir={isAr ? 'rtl' : 'ltr'}
                                value={s.provider}
                                onChange={(val) => {
                                  const next = [...services];
                                  next[i] = { ...s, provider: val };
                                  setServices(next);
                                }}
                                options={[
                                  { value: 'modal_h100_ltx25', label: 'Modal H100 (LTX 2.5)' },
                                  { value: 'modal_a100_flux_kontext', label: 'Modal A100 (FLUX)' },
                                  { value: 'vertex_gemini_4_neon', label: 'Vertex Gemini 4 Neon' },
                                  { value: 'vertex_gemini_3_8_flash', label: 'Vertex Gemini 3.8 Flash' },
                                  { value: 'vertex_lyria', label: 'Vertex Lyria' },
                                  { value: 'vertex_veo_3_1', label: 'Vertex Veo 3.1' }
                                ]}
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="checkbox"
                                checked={s.active}
                                onChange={(e) => {
                                  const next = [...services];
                                  next[i] = { ...s, active: e.target.checked };
                                  setServices(next);
                                }}
                                className="accent-emerald-500 w-4 h-4"
                              />
                            </td>
                            <td className="p-2.5 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => saveService(s)}
                                className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                {isAr ? 'حفظ' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeService(s.actionType)}
                                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-rose-600 text-zinc-300 hover:text-white cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Add New Service */}
                <div className="rounded-2xl bg-zinc-900 border border-cyan-500/30 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                    <Plus className="w-4 h-4" /> {isAr ? 'إضافة خدمة جديدة للتسعير' : 'Add New Billable Service'}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
                    <input
                      placeholder="key (e.g. veo_clip)"
                      value={newSvc.actionType}
                      onChange={(e) => setNewSvc({ ...newSvc, actionType: e.target.value })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white font-mono"
                    />
                    <input
                      placeholder={isAr ? 'اسم عربي' : 'Arabic Label'}
                      value={newSvc.labelAr}
                      onChange={(e) => setNewSvc({ ...newSvc, labelAr: e.target.value })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <input
                      placeholder={isAr ? 'اسم إنجليزي' : 'English Label'}
                      value={newSvc.labelEn}
                      onChange={(e) => setNewSvc({ ...newSvc, labelEn: e.target.value })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <input
                      type="number"
                      placeholder="Credits"
                      value={newSvc.credits}
                      onChange={(e) => setNewSvc({ ...newSvc, credits: Number(e.target.value) })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-amber-300"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="API Cost $"
                      value={newSvc.apiCostUsd}
                      onChange={(e) => setNewSvc({ ...newSvc, apiCostUsd: Number(e.target.value) })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newSvc.actionType.trim()) return;
                        saveService({ ...newSvc, active: true });
                        setNewSvc({ actionType: '', labelAr: '', labelEn: '', credits: 20, apiCostUsd: 0.05, provider: 'modal_h100_ltx25' });
                      }}
                      className="rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold px-3 py-2 cursor-pointer"
                    >
                      {isAr ? '+ إضافة الخدمة' : '+ Add Service'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: DISCOUNTS & PROMO CODES TABLE */}
            {tab === 'discounts' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="p-3">{isAr ? 'الكود' : 'Code'}</th>
                        <th className="p-3">{isAr ? 'الوصف' : 'Description'}</th>
                        <th className="p-3">{isAr ? 'خصم %' : 'Discount %'}</th>
                        <th className="p-3">{isAr ? 'كريديت هدية' : 'Bonus Cr'}</th>
                        <th className="p-3">{isAr ? 'الاستخدام' : 'Used / Max'}</th>
                        <th className="p-3">{isAr ? 'مفعل' : 'Active'}</th>
                        <th className="p-3">{isAr ? 'إجراء' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {discounts.map((d, i) => (
                        <tr key={d.id} className="hover:bg-zinc-800/30">
                          <td className="p-2.5 font-mono font-black text-amber-300">{d.code}</td>
                          <td className="p-2.5 text-zinc-200">{isAr ? d.descriptionAr || d.descriptionEn : d.descriptionEn || d.descriptionAr}</td>
                          <td className="p-2.5 font-bold text-emerald-400">{d.discountPercent}%</td>
                          <td className="p-2.5 font-bold text-fuchsia-400">+{d.bonusCredits}</td>
                          <td className="p-2.5 text-zinc-400">
                            {d.usedCount} / {d.maxUses}
                          </td>
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              checked={d.active}
                              onChange={(e) => {
                                const next = [...discounts];
                                next[i] = { ...d, active: e.target.checked };
                                setDiscounts(next);
                                saveDiscount(next[i]);
                              }}
                              className="accent-emerald-500 w-4 h-4"
                            />
                          </td>
                          <td className="p-2.5">
                            <button
                              type="button"
                              onClick={() => removeDiscount(d.id)}
                              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-rose-600 text-zinc-300 hover:text-white cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Add New Discount */}
                <div className="rounded-2xl bg-zinc-900 border border-amber-500/30 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                    <Plus className="w-4 h-4" /> {isAr ? 'إنشاء كود خصم جديد' : 'Create Promo / Discount Code'}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
                    <input
                      placeholder="CODE (e.g. RAMADAN30)"
                      value={newDisc.code}
                      onChange={(e) => setNewDisc({ ...newDisc, code: e.target.value.toUpperCase() })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-amber-300 font-mono font-bold"
                    />
                    <input
                      placeholder={isAr ? 'وصف الخصم' : 'Description'}
                      value={newDisc.descriptionAr}
                      onChange={(e) => setNewDisc({ ...newDisc, descriptionAr: e.target.value, descriptionEn: e.target.value })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <input
                      type="number"
                      placeholder="Discount %"
                      value={newDisc.discountPercent}
                      onChange={(e) => setNewDisc({ ...newDisc, discountPercent: Number(e.target.value) })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-emerald-300"
                    />
                    <input
                      type="number"
                      placeholder="Bonus Credits"
                      value={newDisc.bonusCredits}
                      onChange={(e) => setNewDisc({ ...newDisc, bonusCredits: Number(e.target.value) })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-fuchsia-300"
                    />
                    <input
                      type="number"
                      placeholder="Max Uses"
                      value={newDisc.maxUses}
                      onChange={(e) => setNewDisc({ ...newDisc, maxUses: Number(e.target.value) })}
                      className="rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newDisc.code.trim()) return;
                        saveDiscount({ ...newDisc, active: true });
                        setNewDisc({ code: '', descriptionAr: '', descriptionEn: '', discountPercent: 15, bonusCredits: 50, maxUses: 500 });
                      }}
                      className="rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold px-3 py-2 cursor-pointer"
                    >
                      {isAr ? '+ حفظ الكود' : '+ Add Code'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: KYC REVIEW TABLE */}
            {tab === 'kyc' && (
              <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                    <tr>
                      <th className="p-3">{isAr ? 'الاسم القانوني' : 'Legal Name'}</th>
                      <th className="p-3">{isAr ? 'الدولة' : 'Country'}</th>
                      <th className="p-3">{isAr ? 'الوثيقة' : 'Document'}</th>
                      <th className="p-3">{isAr ? 'موافقة الصوت' : 'Voice Consent'}</th>
                      <th className="p-3">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="p-3">{isAr ? 'القرار' : 'Review'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {kycRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-zinc-500">
                          {isAr ? 'لا توجد طلبات KYC بعد.' : 'No KYC submissions yet.'}
                        </td>
                      </tr>
                    ) : (
                      kycRows.map((k) => (
                        <tr key={k.id} className="hover:bg-zinc-800/30">
                          <td className="p-3 font-bold text-white">{k.full_legal_name}</td>
                          <td className="p-3 text-zinc-300">{k.country}</td>
                          <td className="p-3 text-zinc-300">
                            {k.id_document_type} {k.id_document_last4 ? `••••${k.id_document_last4}` : ''}
                          </td>
                          <td className="p-3">
                            {k.voice_consent_signed ? (
                              <span className="text-emerald-400 font-bold">✓ Signed</span>
                            ) : (
                              <span className="text-rose-400">✗ No</span>
                            )}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                k.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : k.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {k.status}
                            </span>
                          </td>
                          <td className="p-3 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => reviewKyc(k.id, 'approved')}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isAr ? 'قبول' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              onClick={() => reviewKyc(k.id, 'rejected')}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {isAr ? 'رفض' : 'Reject'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* TAB 5: LIVE P&L MARGIN & LEDGER */}
            {tab === 'margin' && margin && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
                    <div className="text-xs text-zinc-400">{isAr ? 'إجمالي الإيراد ($)' : 'Gross Revenue ($)'}</div>
                    <div className="text-2xl font-black text-emerald-400 mt-1">${margin.grossRevenueUsd.toFixed(2)}</div>
                  </div>
                  <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
                    <div className="text-xs text-zinc-400">{isAr ? 'تكلفة الـ GPU / API ($)' : 'Real API/GPU Cost ($)'}</div>
                    <div className="text-2xl font-black text-rose-400 mt-1">${margin.realApiGpuCostUsd.toFixed(2)}</div>
                  </div>
                  <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
                    <div className="text-xs text-zinc-400">{isAr ? 'صافي الربح ($)' : 'Net Profit ($)'}</div>
                    <div className="text-2xl font-black text-amber-400 mt-1">${margin.netProfitUsd.toFixed(2)}</div>
                  </div>
                  <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
                    <div className="text-xs text-zinc-400">{isAr ? 'هامش الربح %' : 'Profit Margin %'}</div>
                    <div className="text-2xl font-black text-cyan-400 mt-1">{margin.marginPercent}%</div>
                  </div>
                </div>

                <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="p-3">{isAr ? 'العملية' : 'Action'}</th>
                        <th className="p-3">{isAr ? 'المستخدم' : 'User'}</th>
                        <th className="p-3">{isAr ? 'الكريديت' : 'Credits'}</th>
                        <th className="p-3">{isAr ? 'تكلفتنا ($)' : 'API Cost'}</th>
                        <th className="p-3">{isAr ? 'المزود' : 'Provider'}</th>
                        <th className="p-3">{isAr ? 'الوقت' : 'Time'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {margin.recentLedger.map((l) => (
                        <tr key={l.id}>
                          <td className="p-2.5 font-semibold text-white">{l.note || l.action_type}</td>
                          <td className="p-2.5 font-mono text-zinc-400">{l.user_id}</td>
                          <td className={`p-2.5 font-bold ${l.credits_delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {l.credits_delta >= 0 ? `+${l.credits_delta}` : l.credits_delta}
                          </td>
                          <td className="p-2.5 text-zinc-300">${Number(l.estimated_api_cost_usd || 0).toFixed(4)}</td>
                          <td className="p-2.5 text-cyan-300 font-mono">{l.provider}</td>
                          <td className="p-2.5 text-zinc-500">{new Date(l.created_at).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
