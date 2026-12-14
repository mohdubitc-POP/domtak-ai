import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Coins, RefreshCw } from 'lucide-react';
import { emitCreditsUpdated } from './CreditConfirmModal';
import type { Artist } from '../types';
import type { Lang } from '../i18n';
import { DomTakSelect } from './DomTakSelect';

interface LedgerRow {
  id: string;
  actionType: string;
  creditsDelta: number;
  balanceAfter: number;
  note: string;
  createdAt: string;
}

interface WalletSummary {
  wallet: {
    balanceCredits: number;
    lifetimePurchasedCredits: number;
    lifetimeSpentCredits: number;
    tier: string;
  };
  ledger: LedgerRow[];
}

interface CreditsDualWalletPanelProps {
  lang: Lang;
  artists: Artist[];
  activeArtistId?: string;
  onConverted?: () => void;
}

export const CreditsDualWalletPanel: React.FC<CreditsDualWalletPanelProps> = ({
  lang,
  artists,
  activeArtistId = '',
  onConverted
}) => {
  const ar = lang === 'ar';
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string>(activeArtistId || artists[0]?.id || '');
  const [amountUsd, setAmountUsd] = useState<string>('10');
  const [converting, setConverting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const authHeaders = (): Record<string, string> => {
    const t = localStorage.getItem('domtak_token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  };

  const loadLedger = async () => {
    try {
      const res = await fetch('/api/credits/ledger', { headers: authHeaders() });
      if (res.ok) {
        const d = await res.json();
        setSummary({
          wallet: {
            balanceCredits: Number(d.wallet?.balance_credits ?? d.wallet?.balanceCredits ?? 0),
            lifetimePurchasedCredits: Number(d.wallet?.lifetime_purchased_credits ?? d.wallet?.lifetimePurchasedCredits ?? 0),
            lifetimeSpentCredits: Number(d.wallet?.lifetime_spent_credits ?? d.wallet?.lifetimeSpentCredits ?? 0),
            tier: d.wallet?.tier || 'starter'
          },
          ledger: (d.ledger || []).map((r: Record<string, unknown>) => ({
            id: String(r.id || ''),
            actionType: String(r.action_type || r.actionType || ''),
            creditsDelta: Number(r.credits_delta ?? r.creditsDelta ?? 0),
            balanceAfter: Number(r.balance_after ?? r.balanceAfter ?? 0),
            note: String(r.note || ''),
            createdAt: String(r.created_at || r.createdAt || '')
          }))
        });
      }
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    loadLedger();
  }, []);

  useEffect(() => {
    if (activeArtistId && artists.some((a) => a.id === activeArtistId)) {
      setSelectedArtistId(activeArtistId);
    } else if (!selectedArtistId && artists[0]?.id) {
      setSelectedArtistId(artists[0].id);
    }
  }, [activeArtistId, artists.length]);

  const targetArtist = artists.find((a) => a.id === selectedArtistId) || artists[0] || null;
  const availableCashUsd = Number(targetArtist?.earnings?.availableToWithdraw ?? 0);
  const parsedAmt = Math.max(0, Number(amountUsd) || 0);
  const previewBase = Math.round(parsedAmt * 100);
  const previewBonus = Math.round(previewBase * 0.15);
  const previewTotal = previewBase + previewBonus;

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!targetArtist) return;
    setConverting(true);
    try {
      const res = await fetch('/api/credits/convert-from-earnings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ artistId: targetArtist.id, amountUsd: parsedAmt })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Conversion failed');
      setMsg(
        ar
          ? `تم تحويل $${data.convertedUsd.toFixed(2)} من أرباح ${targetArtist.name} إلى ${data.totalCreditsAdded.toLocaleString()} كريدت (+${data.bonusCredits} بونص)!`
          : `Converted $${data.convertedUsd.toFixed(2)} into ${data.totalCreditsAdded.toLocaleString()} credits (+${data.bonusCredits} bonus)!`
      );
      await loadLedger();
      emitCreditsUpdated();
      onConverted?.();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Conversion failed');
    } finally {
      setConverting(false);
    }
  };

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="space-y-5">
      {/* 1) Production Credits Balance + One-Way Cash -> Credits (+15% Bonus) Converter */}
      <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-violet-400">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">
                {ar ? 'محفظة كريدت الإنتاج وتحويل الأرباح (+15% بونص)' : 'Production Credits & Cash-to-Credits (+15% Bonus)'}
              </h3>
              <p className="text-xs text-zinc-400">
                {ar
                  ? 'يمكنك تحويل أي مبلغ من أرباحك الكاش إلى كريدت إنتاج مع +15% بونص فوري (التحويل باتجاه واحد فقط: من الكاش إلى الكريدت).'
                  : 'Convert any amount from your Cash Earnings into Production Credits with +15% instant bonus (strictly one-way: Cash → Credits).'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-4 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-end">
              <div className="text-[10px] font-bold text-zinc-400">{ar ? 'رصيد الكريدت الحالي' : 'Credits Balance'}</div>
              <div className="text-lg font-extrabold text-white">
                {(summary?.wallet.balanceCredits ?? 0).toLocaleString()} <span className="text-xs font-bold text-violet-400">{ar ? 'كريدت' : 'cr'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={loadLedger}
              className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 cursor-pointer"
              title={ar ? 'تحديث الرصيد' : 'Refresh'}
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* One-Way Converter Form */}
        <form onSubmit={handleConvert} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-3 border-t border-zinc-800">
          {!activeArtistId && (
            <div className="md:col-span-4">
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {ar ? 'التحويل من أرباح:' : 'Convert From Artist:'}
              </label>
              <DomTakSelect
                dir={ar ? 'rtl' : 'ltr'}
                value={selectedArtistId}
                onChange={setSelectedArtistId}
                options={artists.map((a) => ({
                  value: a.id,
                  label: `${a.name} ($${(a.earnings.availableToWithdraw ?? 0).toFixed(2)})`
                }))}
              />
            </div>
          )}

          <div className={activeArtistId ? 'md:col-span-4' : 'md:col-span-3'}>
            <label className="block text-[11px] font-bold text-zinc-400 mb-1">
              {ar ? `المبلغ بالدولار (المتاح: $${availableCashUsd.toFixed(2)})` : `USD Amount (Avail: $${availableCashUsd.toFixed(2)})`}
            </label>
            <input
              type="number"
              min={1}
              step="0.5"
              value={amountUsd}
              onChange={(e) => setAmountUsd(e.target.value)}
              className="w-full h-[38px] rounded-xl bg-zinc-950 border border-zinc-700 px-3 text-xs font-bold text-white"
            />
          </div>

          <div className={activeArtistId ? 'md:col-span-5' : 'md:col-span-3'}>
            <div className="h-[38px] rounded-xl bg-zinc-950 border border-zinc-800 px-3 flex items-center justify-between text-xs">
              <span className="text-zinc-400">{ar ? 'ستحصل على:' : 'You Receive:'}</span>
              <span className="font-extrabold text-emerald-400">
                {previewTotal.toLocaleString()} {ar ? 'كريدت' : 'cr'} (+15%)
              </span>
            </div>
          </div>

          <div className={activeArtistId ? 'md:col-span-3' : 'md:col-span-2'}>
            <button
              type="submit"
              disabled={converting || parsedAmt < 1}
              className="w-full h-[38px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-extrabold transition cursor-pointer"
            >
              {converting ? '...' : ar ? 'تحويل لكريدت' : 'Convert Now'}
            </button>
          </div>
        </form>

        {msg && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
          </div>
        )}
        {err && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2 text-xs text-rose-300">
            {err}
          </div>
        )}
      </div>

      {/* 2) Complete Credits In / Out Ledger Table */}
      <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-base font-extrabold text-white">
            {ar ? 'كشف حركة الكريدت (الداخل والخارج — In / Out)' : 'Credits Activity Ledger (In / Out)'}
          </h3>
          <div className="flex items-center gap-3 text-xs font-bold">
            <span className="text-emerald-400">
              {ar ? 'إجمالي المضاف:' : 'Total In:'} +{(summary?.wallet.lifetimePurchasedCredits ?? 0).toLocaleString()}
            </span>
            <span className="text-rose-400">
              {ar ? 'إجمالي المصروف:' : 'Total Out:'} -{(summary?.wallet.lifetimeSpentCredits ?? 0).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="text-zinc-500 border-b border-zinc-800">
              <tr>
                <th className="pb-2.5 text-start font-medium">{ar ? 'الاتجاه' : 'Type'}</th>
                <th className="pb-2.5 text-start font-medium">{ar ? 'العملية / الخدمة' : 'Activity / Service'}</th>
                <th className="pb-2.5 text-start font-medium">{ar ? 'التغيير' : 'Delta'}</th>
                <th className="pb-2.5 text-start font-medium">{ar ? 'الرصيد بعد' : 'Balance'}</th>
                <th className="pb-2.5 text-start font-medium">{ar ? 'التاريخ' : 'Date'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {!summary || summary.ledger.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-5 text-center text-zinc-400">
                    {ar ? 'لا توجد حركات كريدت بعد.' : 'No credit activity yet.'}
                  </td>
                </tr>
              ) : (
                summary.ledger.map((row) => {
                  const isIn = row.creditsDelta >= 0;
                  return (
                    <tr key={row.id} className="text-zinc-300">
                      <td className="py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            isIn ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {isIn ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                          {isIn ? (ar ? 'داخل (In)' : 'In') : ar ? 'خارج (Out)' : 'Out'}
                        </span>
                      </td>
                      <td className="py-2.5 font-semibold text-white">{row.note || row.actionType}</td>
                      <td className={`py-2.5 font-extrabold ${isIn ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isIn ? `+${row.creditsDelta.toLocaleString()}` : row.creditsDelta.toLocaleString()}
                      </td>
                      <td className="py-2.5 font-mono text-zinc-300">{row.balanceAfter.toLocaleString()}</td>
                      <td className="py-2.5 text-zinc-400">
                        {row.createdAt ? new Date(row.createdAt).toLocaleString(ar ? 'ar-JO' : 'en-US') : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
