import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';

const DEFAULT_PACKS = [
  {
    id: 'pack_starter',
    nameEn: 'Starter Pack',
    nameAr: 'باقة البداية',
    credits: 1000,
    priceUsd: 9.99,
    badgeAr: 'مثالية للتجربة',
    badgeEn: 'Great to start',
    isPopular: 0,
    sortOrder: 1
  },
  {
    id: 'pack_creator',
    nameEn: 'Creator Pro',
    nameAr: 'باقة الكرييتور برو',
    credits: 3500,
    priceUsd: 29.99,
    badgeAr: 'الأكثر طلباً (+16% مجاناً)',
    badgeEn: 'Most Popular (+16% bonus)',
    isPopular: 1,
    sortOrder: 2
  },
  {
    id: 'pack_studio',
    nameEn: 'Studio Label',
    nameAr: 'باقة الاستوديو والشركات',
    credits: 10000,
    priceUsd: 79.99,
    badgeAr: 'أفضل قيمة (+25% مجاناً)',
    badgeEn: 'Best Value (+25% bonus)',
    isPopular: 0,
    sortOrder: 3
  }
];

const DEFAULT_SERVICES = [
  { actionType: 'director_plan', credits: 10, apiCostUsd: 0.10, provider: 'vertex_gemini_4_neon', labelAr: 'خطة إخراج ذكية (Gemini 4 Neon)', labelEn: 'AI Director Storyboard (Gemini 4 Neon)' },
  { actionType: 'ai_cover', credits: 15, apiCostUsd: 0.015, provider: 'vertex_gemini_3_8_flash', labelAr: 'توليد غلاف ألبوم / بوستر AI', labelEn: 'AI Cover / Poster Concept' },
  { actionType: 'scene_regen', credits: 5, apiCostUsd: 0.005, provider: 'vertex_gemini_3_8_flash', labelAr: 'إعادة كتابة مشهد واحد', labelEn: 'Regenerate Single Scene' },
  { actionType: 'flux_keyframe', credits: 10, apiCostUsd: 0.015, provider: 'modal_a100_flux_kontext', labelAr: 'صورة مشهد HD (FLUX.1-Kontext + Auto-QC)', labelEn: 'HD Keyframe (FLUX.1-Kontext + Auto-QC)' },
  { actionType: 'ltx25_video', credits: 30, apiCostUsd: 0.095, provider: 'modal_h100_ltx25', labelAr: 'فيديو مشهد HD (8–10ث على H100 + Lip-Sync)', labelEn: 'HD Scene Video (8–10s H100 + Lip-Sync)' },
  { actionType: 'lyria_song', credits: 50, apiCostUsd: 0.08, provider: 'vertex_lyria', labelAr: 'توليد أغنية AI كاملة (Vertex Lyria)', labelEn: 'AI Music Track (Vertex Lyria)' },
  { actionType: 'auto_director_batch', credits: 150, apiCostUsd: 0.45, provider: 'modal_h100_ltx25', labelAr: 'سينا دايركتور — المخرج سينا (Batch + Master MP4)', labelEn: 'CINA Director (Parallel Batch + Master MP4)' }
];

let seededAdminTables = false;

export function seedDynamicAdminDefaults() {
  if (seededAdminTables) return;
  const now = new Date().toISOString();

  const packCount = db.prepare('SELECT COUNT(*) AS c FROM admin_credit_packs').get()?.c || 0;
  if (packCount === 0) {
    const ins = db.prepare(
      `INSERT OR IGNORE INTO admin_credit_packs
       (id, name_en, name_ar, credits, price_usd, badge_en, badge_ar, is_popular, is_active, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );
    for (const p of DEFAULT_PACKS) {
      ins.run(p.id, p.nameEn, p.nameAr, p.credits, p.priceUsd, p.badgeEn, p.badgeAr, p.isPopular, p.sortOrder, now);
    }
  }

  const svcCount = db.prepare('SELECT COUNT(*) AS c FROM admin_service_pricing').get()?.c || 0;
  if (svcCount === 0) {
    const ins = db.prepare(
      `INSERT OR IGNORE INTO admin_service_pricing
       (action_type, label_en, label_ar, credits, api_cost_usd, provider, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    );
    for (const s of DEFAULT_SERVICES) {
      ins.run(s.actionType, s.labelEn, s.labelAr, s.credits, s.apiCostUsd, s.provider, now);
    }
  }

  const discCount = db.prepare('SELECT COUNT(*) AS c FROM admin_discounts').get()?.c || 0;
  if (discCount === 0) {
    db.prepare(
      `INSERT OR IGNORE INTO admin_discounts
       (id, code, description_en, description_ar, discount_percent, bonus_credits, max_uses, used_count, is_active, expires_at, created_at)
       VALUES ('disc-launch', 'DOMTAK20', 'Launch 20% off + 100 bonus credits', 'خصم الإطلاق 20% + 100 كريديت هدية', 20, 100, 1000, 0, 1, NULL, ?)`
    ).run(now);
  }
  seededAdminTables = true;
}

function mapPackRow(r) {
  return {
    id: r.id,
    nameEn: r.name_en,
    nameAr: r.name_ar,
    credits: Number(r.credits),
    priceUsd: Number(r.price_usd),
    badgeEn: r.badge_en || '',
    badgeAr: r.badge_ar || '',
    popular: Boolean(r.is_popular),
    active: Boolean(r.is_active),
    sortOrder: Number(r.sort_order || 0),
    updatedAt: r.updated_at
  };
}

function mapServiceRow(r) {
  return {
    actionType: r.action_type,
    labelEn: r.label_en,
    labelAr: r.label_ar,
    credits: Number(r.credits),
    apiCostUsd: Number(r.api_cost_usd || 0),
    provider: r.provider || 'domtak',
    active: Boolean(r.is_active),
    updatedAt: r.updated_at
  };
}

function mapDiscountRow(r) {
  return {
    id: r.id,
    code: r.code,
    descriptionEn: r.description_en || '',
    descriptionAr: r.description_ar || '',
    discountPercent: Number(r.discount_percent || 0),
    bonusCredits: Number(r.bonus_credits || 0),
    maxUses: Number(r.max_uses || 1000),
    usedCount: Number(r.used_count || 0),
    active: Boolean(r.is_active),
    expiresAt: r.expires_at || null,
    createdAt: r.created_at
  };
}

// --- DYNAMIC ADMIN CRUD: CREDIT PACKS ---
export function listAllPacks(onlyActive = false) {
  seedDynamicAdminDefaults();
  const rows = onlyActive
    ? db.prepare('SELECT * FROM admin_credit_packs WHERE is_active = 1 ORDER BY sort_order ASC, price_usd ASC').all()
    : db.prepare('SELECT * FROM admin_credit_packs ORDER BY sort_order ASC, price_usd ASC').all();
  return rows.map(mapPackRow);
}

export function upsertPack(data) {
  seedDynamicAdminDefaults();
  const now = new Date().toISOString();
  const id = data.id?.trim() || `pack_${uuidv4().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO admin_credit_packs (id, name_en, name_ar, credits, price_usd, badge_en, badge_ar, is_popular, is_active, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name_en = excluded.name_en,
       name_ar = excluded.name_ar,
       credits = excluded.credits,
       price_usd = excluded.price_usd,
       badge_en = excluded.badge_en,
       badge_ar = excluded.badge_ar,
       is_popular = excluded.is_popular,
       is_active = excluded.is_active,
       sort_order = excluded.sort_order,
       updated_at = excluded.updated_at`
  ).run(
    id,
    String(data.nameEn || 'Custom Pack').trim(),
    String(data.nameAr || data.nameEn || 'باقة مخصصة').trim(),
    Math.max(1, Number(data.credits || 500)),
    Math.max(0, Number(data.priceUsd || 4.99)),
    String(data.badgeEn || '').trim(),
    String(data.badgeAr || '').trim(),
    data.popular ? 1 : 0,
    data.active === false ? 0 : 1,
    Number(data.sortOrder || 0),
    now
  );
  return mapPackRow(db.prepare('SELECT * FROM admin_credit_packs WHERE id = ?').get(id));
}

export function deletePack(id) {
  seedDynamicAdminDefaults();
  db.prepare('DELETE FROM admin_credit_packs WHERE id = ?').run(id);
}

// --- DYNAMIC ADMIN CRUD: SERVICE PRICING ---
export function listAllServices(onlyActive = false) {
  seedDynamicAdminDefaults();
  const rows = onlyActive
    ? db.prepare('SELECT * FROM admin_service_pricing WHERE is_active = 1 ORDER BY credits ASC').all()
    : db.prepare('SELECT * FROM admin_service_pricing ORDER BY credits ASC').all();
  return rows.map(mapServiceRow);
}

export function getActivePricingMap() {
  const list = listAllServices(true);
  const map = {};
  for (const s of list) {
    map[s.actionType] = s;
  }
  return map;
}

export function upsertService(data) {
  seedDynamicAdminDefaults();
  const now = new Date().toISOString();
  const actionType = String(data.actionType || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
  if (!actionType) throw new Error('actionType is required');
  db.prepare(
    `INSERT INTO admin_service_pricing (action_type, label_en, label_ar, credits, api_cost_usd, provider, is_active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(action_type) DO UPDATE SET
       label_en = excluded.label_en,
       label_ar = excluded.label_ar,
       credits = excluded.credits,
       api_cost_usd = excluded.api_cost_usd,
       provider = excluded.provider,
       is_active = excluded.is_active,
       updated_at = excluded.updated_at`
  ).run(
    actionType,
    String(data.labelEn || actionType).trim(),
    String(data.labelAr || data.labelEn || actionType).trim(),
    Math.max(0, Number(data.credits || 0)),
    Math.max(0, Number(data.apiCostUsd || 0)),
    String(data.provider || 'domtak').trim(),
    data.active === false ? 0 : 1,
    now
  );
  return mapServiceRow(db.prepare('SELECT * FROM admin_service_pricing WHERE action_type = ?').get(actionType));
}

export function deleteService(actionType) {
  seedDynamicAdminDefaults();
  db.prepare('DELETE FROM admin_service_pricing WHERE action_type = ?').run(actionType);
}

// --- DYNAMIC ADMIN CRUD: DISCOUNTS / PROMO CODES ---
export function listAllDiscounts() {
  seedDynamicAdminDefaults();
  return db.prepare('SELECT * FROM admin_discounts ORDER BY created_at DESC').all().map(mapDiscountRow);
}

export function upsertDiscount(data) {
  seedDynamicAdminDefaults();
  const now = new Date().toISOString();
  const id = data.id?.trim() || `disc-${uuidv4().slice(0, 8)}`;
  const code = String(data.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!code) throw new Error('Promo code is required');

  db.prepare(
    `INSERT INTO admin_discounts (id, code, description_en, description_ar, discount_percent, bonus_credits, max_uses, used_count, is_active, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       code = excluded.code,
       description_en = excluded.description_en,
       description_ar = excluded.description_ar,
       discount_percent = excluded.discount_percent,
       bonus_credits = excluded.bonus_credits,
       max_uses = excluded.max_uses,
       is_active = excluded.is_active,
       expires_at = excluded.expires_at`
  ).run(
    id,
    code,
    String(data.descriptionEn || '').trim(),
    String(data.descriptionAr || '').trim(),
    Math.max(0, Math.min(100, Number(data.discountPercent || 0))),
    Math.max(0, Number(data.bonusCredits || 0)),
    Math.max(1, Number(data.maxUses || 1000)),
    data.active === false ? 0 : 1,
    data.expiresAt || null,
    now
  );
  return mapDiscountRow(db.prepare('SELECT * FROM admin_discounts WHERE id = ?').get(id));
}

export function deleteDiscount(id) {
  seedDynamicAdminDefaults();
  db.prepare('DELETE FROM admin_discounts WHERE id = ?').run(id);
}

export function validatePromoCode(rawCode) {
  seedDynamicAdminDefaults();
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return null;
  const row = db.prepare('SELECT * FROM admin_discounts WHERE code = ? AND is_active = 1').get(code);
  if (!row) return null;
  if (row.used_count >= row.max_uses) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return null;
  return mapDiscountRow(row);
}

// --- WALLET, CHARGING, REFUNDS & TOP-UP (100% DYNAMIC FROM DB) ---
export function ensureWallet(userId = 'demo-creator', initialCredits = 500) {
  seedDynamicAdminDefaults();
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
  seedDynamicAdminDefaults();
  const row = db.prepare('SELECT * FROM admin_service_pricing WHERE action_type = ? AND is_active = 1').get(actionType);
  if (!row) throw new Error(`Service "${actionType}" is not configured or inactive in Admin Pricing.`);
  const spec = mapServiceRow(row);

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

export function topupCredits({ userId = 'demo-creator', packId, promoCode = '', paymentRef = '' }) {
  seedDynamicAdminDefaults();
  const packs = listAllPacks(true);
  const pack = packs.find((p) => p.id === packId) || packs[0];
  if (!pack) throw new Error('No active credit packs configured in Admin.');

  const promo = promoCode ? validatePromoCode(promoCode) : null;
  const finalPriceUsd = promo
    ? Number((pack.priceUsd * (1 - promo.discountPercent / 100)).toFixed(2))
    : pack.priceUsd;
  const totalCredits = pack.credits + (promo?.bonusCredits || 0);

  const wallet = ensureWallet(userId);
  const now = new Date().toISOString();
  const nextBalance = wallet.balance_credits + totalCredits;
  const nextTier = pack.credits >= 10000 ? 'studio_pro' : pack.credits >= 3000 ? 'creator' : wallet.tier;

  db.prepare(
    `UPDATE credit_wallets
     SET balance_credits = ?, lifetime_purchased_credits = lifetime_purchased_credits + ?, tier = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(nextBalance, totalCredits, nextTier, now, wallet.user_id);

  if (promo) {
    db.prepare('UPDATE admin_discounts SET used_count = used_count + 1 WHERE id = ?').run(promo.id);
  }

  const ledgerId = `led-${uuidv4().slice(0, 8)}`;
  const baseNote = promo
    ? `${pack.nameEn} ($${finalPriceUsd} via ${promo.code}, +${promo.bonusCredits} bonus)`
    : `${pack.nameEn} ($${finalPriceUsd})`;
  const note = paymentRef ? `${baseNote} [${paymentRef}]` : baseNote;
  const provider = paymentRef ? 'stripe' : 'stripe_sandbox';
  db.prepare(
    `INSERT INTO credit_ledger (id, user_id, project_id, action_type, credits_delta, balance_after, estimated_api_cost_usd, provider, note, created_at)
     VALUES (?, ?, NULL, 'topup', ?, ?, 0, ?, ?, ?)`
  ).run(ledgerId, wallet.user_id, totalCredits, nextBalance, provider, note, now);

  return { pack, promoApplied: promo, finalPriceUsd, totalCreditsAdded: totalCredits, balanceAfter: nextBalance, ledgerId };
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
    packs: listAllPacks(true),
    pricing: getActivePricingMap(),
    recentLedger: ledger
  };
}

export function getAdminMarginReport() {
  seedDynamicAdminDefaults();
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

  const recentLedger = db.prepare('SELECT * FROM credit_ledger ORDER BY created_at DESC LIMIT 50').all();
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
    marginPercent,
    recentLedger
  };
}
