import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';

export const CREDIT_PACKS = [
  {
    id: 'pack_starter',
    nameEn: 'Starter Pack',
    nameAr: 'باقة البداية',
    credits: 1000,
    priceUsd: 9.99,
    badgeAr: 'مثالية للتجربة',
    badgeEn: 'Great to start'
  },
  {
    id: 'pack_creator',
    nameEn: 'Creator Pro',
    nameAr: 'باقة الكرييتور برو',
    credits: 3500,
    priceUsd: 29.99,
    popular: true,
    badgeAr: 'الأكثر طلباً (+16% مجاناً)',
    badgeEn: 'Most Popular (+16% bonus)'
  },
  {
    id: 'pack_studio',
    nameEn: 'Studio Label',
    nameAr: 'باقة الاستوديو والشركات',
    credits: 10000,
    priceUsd: 79.99,
    badgeAr: 'أفضل قيمة (+25% مجاناً)',
    badgeEn: 'Best Value (+25% bonus)'
  }
];

// Official DomTak.ai Credit Pricing (100 Credits = $1.00 USD) + Exact Real API/GPU Cost for Margin Tracking
export const ACTION_PRICING = {
  director_plan: {
    credits: 10,
    apiCostUsd: 0.10,
    provider: 'vertex_gemini_4_neon',
    labelAr: 'خطة إخراج ذكية (Gemini 4 Neon)',
    labelEn: 'AI Director Storyboard (Gemini 4 Neon)'
  },
  ai_cover: {
    credits: 15,
    apiCostUsd: 0.015,
    provider: 'vertex_gemini_3_8_flash',
    labelAr: 'توليد غلاف ألبوم / بوستر AI',
    labelEn: 'AI Cover / Poster Concept'
  },
  scene_regen: {
    credits: 5,
    apiCostUsd: 0.005,
    provider: 'vertex_gemini_3_8_flash',
    labelAr: 'إعادة كتابة مشهد واحد',
    labelEn: 'Regenerate Single Scene'
  },
  flux_keyframe: {
    credits: 10,
    apiCostUsd: 0.015,
    provider: 'modal_a100_flux_kontext',
    labelAr: 'صورة مشهد HD (FLUX.1-Kontext + Auto-QC)',
    labelEn: 'HD Keyframe (FLUX.1-Kontext + Auto-QC)'
  },
  ltx25_video: {
    credits: 30,
    apiCostUsd: 0.095,
    provider: 'modal_h100_ltx25',
    labelAr: 'فيديو مشهد HD (8–10ث على H100 + Lip-Sync)',
    labelEn: 'HD Scene Video (8–10s H100 + Lip-Sync)'
  },
  lyria_song: {
    credits: 50,
    apiCostUsd: 0.08,
    provider: 'vertex_lyria',
    labelAr: 'توليد أغنية AI كاملة (Vertex Lyria)',
    labelEn: 'AI Music Track (Vertex Lyria)'
  }
};

export function ensureWallet(userId = 'demo-creator', initialCredits = 500) {
  const uid = userId || 'demo-creator';
  let row = db.prepare('SELECT * FROM credit_wallets WHERE user_id = ?').get(uid);
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO credit_wallets (user_id, balance_credits, lifetime_purchased_credits, lifetime_spent_credits, tier, updated_at)
       VALUES (?, ?, 0, 0, 'starter', ?)`
    ).run(uid, initialCredits, now);
    db.prepare(
      `INSERT INTO credit_ledger (id, user_id, project_id, action_type, credits_delta, balance_after, estimated_api_cost_usd, provider, note, created_at)
       VALUES (?, ?, NULL, 'welcome_bonus', ?, ?, 0, 'domtak', 'Welcome starter credits', ?)`
    ).run(`led-${uuidv4().slice(0, 8)}`, uid, initialCredits, initialCredits, now);
    row = db.prepare('SELECT * FROM credit_wallets WHERE user_id = ?').get(uid);
  }
  return row;
}

export function chargeCredits({ userId = 'demo-creator', actionType, projectId = null, note = '' }) {
  const spec = ACTION_PRICING[actionType];
  if (!spec) throw new Error(`Unknown credit action: ${actionType}`);
  const wallet = ensureWallet(userId);
  if (wallet.balance_credits < spec.credits) {
    const err = new Error(
      `Insufficient credits: need ${spec.credits} credits for ${actionType}, current balance is ${wallet.balance_credits}.`
    );
    err.statusCode = 402;
    err.requiredCredits = spec.credits;
    err.balanceCredits = wallet.balance_credits;
    throw err;
  }

  const now = new Date().toISOString();
  const nextBalance = wallet.balance_credits - spec.credits;
  db.prepare(
    `UPDATE credit_wallets
     SET balance_credits = ?, lifetime_spent_credits = lifetime_spent_credits + ?, updated_at = ?
     WHERE user_id = ?`
  ).run(nextBalance, spec.credits, now, wallet.user_id);

  const ledgerId = `led-${uuidv4().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO credit_ledger (id, user_id, project_id, action_type, credits_delta, balance_after, estimated_api_cost_usd, provider, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    ledgerId,
    wallet.user_id,
    projectId,
    actionType,
    -spec.credits,
    nextBalance,
    spec.apiCostUsd,
    spec.provider,
    note || spec.labelEn,
    now
  );

  if (projectId) {
    db.prepare('UPDATE creator_projects SET credits_spent = credits_spent + ? WHERE id = ?').run(spec.credits, projectId);
  }

  return {
    ledgerId,
    chargedCredits: spec.credits,
    balanceAfter: nextBalance,
    estimatedApiCostUsd: spec.apiCostUsd
  };
}

export function refundCredits({ userId = 'demo-creator', credits, projectId = null, reason = 'Render failed — automatic refund' }) {
  if (!credits || credits <= 0) return null;
  const wallet = ensureWallet(userId);
  const now = new Date().toISOString();
  const nextBalance = wallet.balance_credits + credits;
  db.prepare(
    `UPDATE credit_wallets
     SET balance_credits = ?, lifetime_spent_credits = MAX(0, lifetime_spent_credits - ?), updated_at = ?
     WHERE user_id = ?`
  ).run(nextBalance, credits, now, wallet.user_id);

  const ledgerId = `led-${uuidv4().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO credit_ledger (id, user_id, project_id, action_type, credits_delta, balance_after, estimated_api_cost_usd, provider, note, created_at)
     VALUES (?, ?, ?, 'refund', ?, ?, 0, 'domtak', ?, ?)`
  ).run(ledgerId, wallet.user_id, projectId, credits, nextBalance, reason, now);
  return { ledgerId, refundedCredits: credits, balanceAfter: nextBalance };
}

export function topupCredits({ userId = 'demo-creator', packId }) {
  const pack = CREDIT_PACKS.find((p) => p.id === packId) || CREDIT_PACKS[0];
  const wallet = ensureWallet(userId);
  const now = new Date().toISOString();
  const nextBalance = wallet.balance_credits + pack.credits;
  const nextTier = pack.id === 'pack_studio' ? 'studio_pro' : pack.id === 'pack_creator' ? 'creator' : wallet.tier;

  db.prepare(
    `UPDATE credit_wallets
     SET balance_credits = ?, lifetime_purchased_credits = lifetime_purchased_credits + ?, tier = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(nextBalance, pack.credits, nextTier, now, wallet.user_id);

  const ledgerId = `led-${uuidv4().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO credit_ledger (id, user_id, project_id, action_type, credits_delta, balance_after, estimated_api_cost_usd, provider, note, created_at)
     VALUES (?, ?, NULL, 'topup', ?, ?, 0, 'stripe_sandbox', ?, ?)`
  ).run(ledgerId, wallet.user_id, pack.credits, nextBalance, `${pack.nameEn} ($${pack.priceUsd})`, now);

  return { pack, balanceAfter: nextBalance, ledgerId };
}

export function getWalletSummary(userId = 'demo-creator') {
  const wallet = ensureWallet(userId);
  const ledger = db
    .prepare('SELECT * FROM credit_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(wallet.user_id);
  const latestKyc = db
    .prepare('SELECT * FROM kyc_verifications WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 1')
    .get(wallet.user_id);

  return {
    userId: wallet.user_id,
    balanceCredits: wallet.balance_credits,
    usdValue: Number((wallet.balance_credits / 100).toFixed(2)),
    lifetimePurchasedCredits: wallet.lifetime_purchased_credits,
    lifetimeSpentCredits: wallet.lifetime_spent_credits,
    tier: wallet.tier,
    kycStatus: latestKyc?.status || 'unverified',
    kyc: latestKyc || null,
    packs: CREDIT_PACKS,
    pricing: ACTION_PRICING,
    recentLedger: ledger
  };
}

export function getAdminMarginReport() {
  const agg = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN credits_delta < 0 THEN -credits_delta ELSE 0 END), 0) AS total_credits_spent,
         COALESCE(SUM(estimated_api_cost_usd), 0) AS total_api_cost_usd,
         COUNT(*) AS total_events
       FROM credit_ledger
       WHERE action_type NOT IN ('welcome_bonus', 'topup', 'refund')`
    )
    .get();

  const grossUsd = Number(((agg?.total_credits_spent || 0) / 100).toFixed(4));
  const apiCostUsd = Number((agg?.total_api_cost_usd || 0).toFixed(4));
  const netProfitUsd = Number((grossUsd - apiCostUsd).toFixed(4));
  const marginPercent = grossUsd > 0 ? Number(((netProfitUsd / grossUsd) * 100).toFixed(1)) : 0;

  return {
    totalCreditsSpent: agg?.total_credits_spent || 0,
    totalBillableEvents: agg?.total_events || 0,
    grossRevenueUsd: grossUsd,
    realApiGpuCostUsd: apiCostUsd,
    netProfitUsd,
    marginPercent
  };
}
