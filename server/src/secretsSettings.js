import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Master encryption key: MUST come from Google Cloud Secret Manager env var `DOMTAK_MASTER_KEY` in production.
// In local dev only, auto-generates a random 32-byte key file inside server/data/ (gitignored, zero hardcoded keys!).
function getMasterKeyBuffer() {
  if (process.env.DOMTAK_MASTER_KEY) {
    return crypto.createHash('sha256').update(process.env.DOMTAK_MASTER_KEY).digest();
  }
  const keyFile = path.join(__dirname, '..', 'data', '.domtak_local_master_key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf-8').trim();
      if (hex.length >= 64) return Buffer.from(hex.slice(0, 64), 'hex');
    }
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    const fresh = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, fresh.toString('hex'), { mode: 0o600 });
    return fresh;
  } catch {
    return crypto.createHash('sha256').update(process.cwd()).digest();
  }
}

export function encryptSecret(plaintext) {
  const val = String(plaintext || '');
  if (!val) return '';
  const key = getMasterKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(val, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(ciphertext) {
  if (!ciphertext || !ciphertext.includes(':')) return '';
  try {
    const [ivHex, tagHex, encHex] = ciphertext.split(':');
    const key = getMasterKeyBuffer();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const dec = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return '';
  }
}

function maskValue(val, isSecret = true) {
  const s = String(val || '').trim();
  if (!s) return '';
  const looksLikeSecret = /^(re_|sk_|rk_|whsec_|AIza|ghp_|dtk_live_)/i.test(s);
  if (!isSecret && !looksLikeSecret) return s;
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

const DEFAULT_SECRET_SLOTS = [
  { key: 'STRIPE_PUBLISHABLE_KEY', category: 'stripe', labelEn: 'Stripe Publishable Key', labelAr: 'مفتاح Stripe العام (Publishable)', isSecret: 0 },
  { key: 'STRIPE_SECRET_KEY', category: 'stripe', labelEn: 'Stripe Secret Key', labelAr: 'مفتاح Stripe السري (Secret)', isSecret: 1 },
  { key: 'STRIPE_WEBHOOK_SECRET', category: 'stripe', labelEn: 'Stripe Webhook Secret', labelAr: 'مفتاح Stripe Webhook السري', isSecret: 1 },
  { key: 'STRIPE_MODE', category: 'stripe', labelEn: 'Stripe Mode (sandbox / live)', labelAr: 'وضع Stripe (sandbox أو live)', isSecret: 0 },
  { key: 'WHATSAPP_OTP_API_URL', category: 'whatsapp', labelEn: 'Company WhatsApp OTP API URL', labelAr: 'رابط API الواتساب للشركة (OTP)', isSecret: 0 },
  { key: 'WHATSAPP_OTP_API_KEY', category: 'whatsapp', labelEn: 'Company WhatsApp OTP API Key', labelAr: 'مفتاح API الواتساب السري', isSecret: 1 },
  { key: 'WHATSAPP_OTP_SENDER', category: 'whatsapp', labelEn: 'WhatsApp Sender Phone / ID', labelAr: 'رقم أو معرّف مرسل الواتساب', isSecret: 0 },
  { key: 'WISE_API_TOKEN', category: 'wise', labelEn: 'Wise Business API Token', labelAr: 'مفتاح Wise Business للتحويلات', isSecret: 1 },
  { key: 'WISE_PROFILE_ID', category: 'wise', labelEn: 'Wise Business Profile ID', labelAr: 'معرّف حساب Wise Business', isSecret: 0 },
  { key: 'SMTP_HOST', category: 'smtp', labelEn: 'Email SMTP Host', labelAr: 'سيرفر الإيميل (SMTP Host)', isSecret: 0 },
  { key: 'SMTP_USER', category: 'smtp', labelEn: 'Email SMTP User', labelAr: 'مستخدم الإيميل (SMTP User)', isSecret: 0 },
  { key: 'SMTP_PASS', category: 'smtp', labelEn: 'Email SMTP Password', labelAr: 'كلمة مرور الإيميل (SMTP Pass)', isSecret: 1 },
  { key: 'RESEND_API_KEY', category: 'resend_email', labelEn: 'Resend API Secret Key (Send & Receive All @domtak.ai)', labelAr: 'مفتاح Resend السري الوحيد (إرسال واستقبال كل إيميلات @domtak.ai)', isSecret: 1 },
  { key: 'R2_ACCOUNT_ID', category: 'cloudflare_edge', labelEn: 'Cloudflare Account ID (R2 Global Edge)', labelAr: 'معرّف حساب Cloudflare (Account ID)', isSecret: 0 },
  { key: 'R2_BUCKET_NAME', category: 'cloudflare_edge', labelEn: 'Cloudflare R2 Bucket Name (e.g. domtak-media)', labelAr: 'اسم حاوية Cloudflare R2 (مثل domtak-media)', isSecret: 0 },
  { key: 'R2_ACCESS_KEY_ID', category: 'cloudflare_edge', labelEn: 'Cloudflare R2 Access Key ID', labelAr: 'مفتاح وصول Cloudflare R2 (Access Key)', isSecret: 0 },
  { key: 'R2_SECRET_ACCESS_KEY', category: 'cloudflare_edge', labelEn: 'Cloudflare R2 Secret Access Key', labelAr: 'المفتاح السري لـ Cloudflare R2', isSecret: 1 },
  { key: 'CDN_BASE_URL', category: 'cloudflare_edge', labelEn: 'Global Edge Media Domain (e.g. https://media.domtak.ai)', labelAr: 'دومين الميديا العالمي (مثل https://media.domtak.ai)', isSecret: 0 },
  { key: 'ISRC_COUNTRY_CODE', category: 'isrc', labelEn: 'Official ISRC Country Code (e.g. US)', labelAr: 'كود الدولة الرسمي للـ ISRC (مثل US)', isSecret: 0 },
  { key: 'ISRC_REGISTRANT_CODE', category: 'isrc', labelEn: 'Official US ISRC 3-Char Registrant Code (from usisrc.org)', labelAr: 'كود الشركة الرسمي للـ ISRC ذو 3 خانات (من usisrc.org)', isSecret: 0 },
  { key: 'FAL_API_KEY', category: 'ai_music', labelEn: 'fal.ai API Secret Key (MiniMax Music Engine)', labelAr: 'مفتاح fal.ai السري (محرك MiniMax Music)', isSecret: 1 },
  { key: 'ELEVENLABS_API_KEY', category: 'ai_music', labelEn: 'ElevenLabs API Secret Key (Optional Music Engine)', labelAr: 'مفتاح ElevenLabs السري (اختياري للموسيقى)', isSecret: 1 }
];

const DEFAULT_SETTINGS = [
  { key: 'welcome_credits', category: 'credits', labelEn: 'Welcome Starter Credits (New Users)', labelAr: 'كريديت الترحيب للمستخدم الجديد', value: '200', type: 'number' },
  { key: 'kyc_trigger_usd', category: 'payouts', labelEn: 'Earnings Threshold to Trigger KYC ($)', labelAr: 'حد الأرباح لفتح توثيق الهوية ($)', value: '10', type: 'number' },
  { key: 'min_payout_usd', category: 'payouts', labelEn: 'Minimum Withdrawal Threshold ($)', labelAr: 'الحد الأدنى لسحب الأرباح ($)', value: '50', type: 'number' },
  { key: 'payout_hold_days', category: 'payouts', labelEn: 'Anti-Fraud Clearing Hold (Days)', labelAr: 'فترة الأمان قبل السحب (أيام)', value: '14', type: 'number' },
  { key: 'platform_fee_percent', category: 'tax_fees', labelEn: 'DomTak Platform Fee (%)', labelAr: 'عمولة المنصة (%)', value: '15', type: 'number' },
  { key: 'non_us_w8ben_tax_percent', category: 'tax_fees', labelEn: 'US Tax — Non-US Creator WITH W-8BEN (%)', labelAr: 'ضريبة أمريكا — خارج أمريكا مع W-8BEN (%)', value: '0', type: 'number' },
  { key: 'non_us_no_w8ben_tax_percent', category: 'tax_fees', labelEn: 'US Tax — Non-US Creator WITHOUT W-8BEN (%)', labelAr: 'ضريبة أمريكا — بدون W-8BEN (%)', value: '30', type: 'number' },
  { key: 'us_w9_tax_percent', category: 'tax_fees', labelEn: 'US Backup Withholding — US WITH W-9 (%)', labelAr: 'ضريبة الاستقطاع — داخل أمريكا مع W-9 (%)', value: '0', type: 'number' },
  { key: 'wise_local_fee_usd', category: 'tax_fees', labelEn: 'Wise Local / ACH / SEPA Transfer Fee ($)', labelAr: 'رسوم تحويل Wise محلي / ACH ($)', value: '1.50', type: 'number' },
  { key: 'swift_wire_fee_usd', category: 'tax_fees', labelEn: 'International SWIFT / MENA IBAN Fee ($)', labelAr: 'رسوم حوالة SWIFT / IBAN دولية ($)', value: '15.00', type: 'number' },
  { key: 'ad_grace_window_sec', category: 'ads_policy', labelEn: 'New Session Ad-Free Grace Window (sec)', labelAr: 'فترة بداية الجلسة بدون إعلانات (ثانية)', value: '60', type: 'number' },
  { key: 'ad_gap_taks', category: 'ads_policy', labelEn: 'Min Taks Between Vertical Ads', labelAr: 'أقل عدد تكات بين كل إعلانين', value: '6', type: 'number' },
  { key: 'ad_gap_tracks', category: 'ads_policy', labelEn: 'Min Songs Between Audio Ads', labelAr: 'أقل عدد أغاني بين إعلانات الصوت', value: '4', type: 'number' },
  { key: 'ad_max_same_per_day', category: 'ads_policy', labelEn: 'Max Times Same Ad Shown Per User/Day', labelAr: 'أقصى تكرار لنفس الإعلان باليوم للمستخدم', value: '2', type: 'number' },
  { key: 'ad_min_cooldown_min', category: 'ads_policy', labelEn: 'Min Minutes Before Same Ad Can Repeat', labelAr: 'أقل مدة قبل تكرار نفس الإعلان (دقيقة)', value: '45', type: 'number' },
  { key: 'ad_min_relevance_score', category: 'ads_policy', labelEn: 'Min Relevance Score to Serve Ad (0-100)', labelAr: 'أقل درجة ملاءمة لعرض الإعلان (0-100)', value: '20', type: 'number' },
  { key: 'auto_director_require_pro', category: 'credits', labelEn: 'Require Creator Pro / Studio Pack for Auto-Director (1=Yes, 0=Open)', labelAr: 'حصر مخرج دومتاك الأوتوماتيكي بباقة الكرييتور والاستوديو (1=نعم، 0=مفتوح)', value: '0', type: 'number' }
];

let seededVault = false;

export function seedSecretsAndSettings() {
  if (seededVault) return;
  const now = new Date().toISOString();

  const insSec = db.prepare(
    `INSERT OR IGNORE INTO admin_secrets
     (secret_key, category, label_en, label_ar, encrypted_value, masked_preview, is_secret, updated_at)
     VALUES (?, ?, ?, ?, '', '', ?, ?)`
  );
  for (const s of DEFAULT_SECRET_SLOTS) {
    insSec.run(s.key, s.category, s.labelEn, s.labelAr, s.isSecret, now);
  }

  const insSet = db.prepare(
    `INSERT OR IGNORE INTO admin_settings
     (setting_key, category, label_en, label_ar, value_text, value_type, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const st of DEFAULT_SETTINGS) {
    insSet.run(st.key, st.category, st.labelEn, st.labelAr, st.value, st.type, now);
  }
  seededVault = true;
}

export function listMaskedSecrets() {
  seedSecretsAndSettings();
  const rows = db.prepare('SELECT * FROM admin_secrets ORDER BY category ASC, secret_key ASC').all();
  return rows.map((r) => ({
    secretKey: r.secret_key,
    category: r.category,
    labelEn: r.label_en,
    labelAr: r.label_ar,
    maskedPreview: r.masked_preview || '',
    configured: Boolean(r.encrypted_value || process.env[r.secret_key]),
    source: r.encrypted_value ? 'admin_encrypted_vault' : process.env[r.secret_key] ? 'gcp_secret_env' : 'not_set',
    isSecret: Boolean(r.is_secret),
    updatedAt: r.updated_at
  }));
}

export function saveAdminSecret({ secretKey, value }) {
  seedSecretsAndSettings();
  const existing = db.prepare('SELECT * FROM admin_secrets WHERE secret_key = ?').get(secretKey);
  if (!existing) throw new Error(`Unknown secret key: ${secretKey}`);
  const cleanVal = String(value || '').trim();
  const enc = cleanVal ? encryptSecret(cleanVal) : '';
  const masked = cleanVal ? maskValue(cleanVal, Boolean(existing.is_secret)) : '';
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE admin_secrets SET encrypted_value = ?, masked_preview = ?, updated_at = ? WHERE secret_key = ?'
  ).run(enc, masked, now, secretKey);
  return listMaskedSecrets();
}

export function getDecryptedSecret(secretKey) {
  seedSecretsAndSettings();
  const row = db.prepare('SELECT encrypted_value FROM admin_secrets WHERE secret_key = ?').get(secretKey);
  if (row?.encrypted_value) {
    const dec = decryptSecret(row.encrypted_value);
    if (dec) return dec;
  }
  return process.env[secretKey] || '';
}

export function listAdminSettings() {
  seedSecretsAndSettings();
  return db.prepare('SELECT * FROM admin_settings ORDER BY category ASC, setting_key ASC').all().map((r) => ({
    settingKey: r.setting_key,
    category: r.category,
    labelEn: r.label_en,
    labelAr: r.label_ar,
    value: r.value_text,
    valueType: r.value_type,
    updatedAt: r.updated_at
  }));
}

export function getSettingsMap() {
  const map = {};
  for (const s of listAdminSettings()) {
    map[s.settingKey] = s.valueType === 'number' ? Number(s.value) : s.value;
  }
  return map;
}

export function updateAdminSetting({ settingKey, value }) {
  seedSecretsAndSettings();
  const existing = db.prepare('SELECT * FROM admin_settings WHERE setting_key = ?').get(settingKey);
  if (!existing) throw new Error(`Unknown setting key: ${settingKey}`);
  db.prepare('UPDATE admin_settings SET value_text = ?, updated_at = ? WHERE setting_key = ?').run(
    String(value).trim(),
    new Date().toISOString(),
    settingKey
  );
  return listAdminSettings();
}

/**
 * Sends a 6-digit OTP via the company's configured WhatsApp OTP Utility (read dynamically from Encrypted Vault).
 * Falls back to sandbox demo code when WHATSAPP_OTP_API_URL is not configured yet.
 */
export async function sendCompanyWhatsAppOtp({ phoneNumber, code, lang = 'ar' }) {
  const apiUrl = getDecryptedSecret('WHATSAPP_OTP_API_URL');
  const apiKey = getDecryptedSecret('WHATSAPP_OTP_API_KEY');
  const sender = getDecryptedSecret('WHATSAPP_OTP_SENDER');

  if (!apiUrl) {
    return { delivered: false, sandbox: true, demoCode: code };
  }

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const message =
    lang === 'ar'
      ? `كود التحقق الخاص بك في DomTak.ai هو: ${code} (صالح لمدة 10 دقائق)`
      : `Your DomTak.ai verification code is: ${code} (valid for 10 minutes)`;

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      to: phoneNumber,
      phone: phoneNumber,
      code,
      otp: code,
      sender: sender || undefined,
      message
    })
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`WhatsApp OTP API failed (${res.status}): ${txt.slice(0, 200)}`);
  }
  return { delivered: true, sandbox: false };
}

/**
 * Computes a Creator's complete monthly financial statement (100% dynamic from admin_settings + creator_payout_profiles):
 * Gross Earnings -> Platform Fee -> US IRS Tax Withholding (0% w/ W-8BEN or W-9, 30% w/o) -> Transfer Fee -> Net Payout!
 */
export function computeCreatorMonthlyStatement({ grossUsd, payoutProfile }) {
  const cfg = getSettingsMap();
  const gross = Number(grossUsd || 0);
  const platformFeePct = Number(cfg.platform_fee_percent ?? 15);
  const platformFeeUsd = Number(((gross * platformFeePct) / 100).toFixed(2));
  const afterPlatformUsd = Number(Math.max(0, gross - platformFeeUsd).toFixed(2));

  const residency = payoutProfile?.tax_residency || 'non_us';
  const taxSigned = Boolean(payoutProfile?.tax_form_signed);

  let taxRatePct = Number(cfg.non_us_no_w8ben_tax_percent ?? 30);
  let taxExplanationEn = '30% US statutory withholding (sign W-8BEN to reduce to 0%).';
  let taxExplanationAr = 'استقطاع ضريبي أمريكي 30% (وقّع نموذج W-8BEN لتصبح الضريبة 0%).';

  if (residency === 'non_us' && taxSigned) {
    taxRatePct = Number(cfg.non_us_w8ben_tax_percent ?? 0);
    taxExplanationEn = '0% US tax withholding — W-8BEN signed for Non-US Creator.';
    taxExplanationAr = '0% ضريبة أمريكية — نموذج W-8BEN موقّع للمبدع خارج أمريكا.';
  } else if (residency === 'us' && taxSigned) {
    taxRatePct = Number(cfg.us_w9_tax_percent ?? 0);
    taxExplanationEn = '0% backup withholding — W-9 signed (annual 1099-NEC issued).';
    taxExplanationAr = '0% استقطاع فوري — نموذج W-9 موقّع (يصدر نموذج 1099-NEC سنوياً).';
  }

  const taxWithheldUsd = Number(((afterPlatformUsd * taxRatePct) / 100).toFixed(2));
  const rail = payoutProfile?.payout_rail || 'swift_iban';
  const transferFeeUsd =
    afterPlatformUsd > 0
      ? Number((rail === 'wise_local' ? cfg.wise_local_fee_usd ?? 1.5 : cfg.swift_wire_fee_usd ?? 15).toFixed(2))
      : 0;

  const netPayoutUsd = Number(Math.max(0, afterPlatformUsd - taxWithheldUsd - transferFeeUsd).toFixed(2));
  const minPayoutUsd = Number(cfg.min_payout_usd ?? 50);
  const kycTriggerUsd = Number(cfg.kyc_trigger_usd ?? 10);

  return {
    grossEarningsUsd: gross,
    platformFeePercent: platformFeePct,
    platformFeeUsd,
    taxResidency: residency,
    taxFormType: payoutProfile?.tax_form_type || (residency === 'us' ? 'W-9' : 'W-8BEN'),
    taxFormSigned: taxSigned,
    taxRatePercent: taxRatePct,
    taxWithheldUsd,
    taxExplanationEn,
    taxExplanationAr,
    payoutRail: rail,
    transferFeeUsd,
    netPayoutUsd,
    minPayoutUsd,
    kycTriggerUsd,
    payoutHoldDays: Number(cfg.payout_hold_days ?? 14),
    eligibleForWithdrawal: netPayoutUsd >= minPayoutUsd && taxSigned && payoutProfile?.bank_status === 'verified'
  };
}
