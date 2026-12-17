import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { db, rawDb, mapArtistRow, mapTrackRow } from './db.js';
import { generateHlsAbrPackage, transcodeAndPublishHlsToEdge } from './hls.js';
import { signJwt, verifyJwt } from './jwt.js';
import { aiModerateSubmission, aiTriageTakedown, computeFileSha256 } from './aiAutomation.js';
import { createSignedUploadUrl, getStorageStatus, streamGcsUploadFallback, uploadToEdgeStorage } from './storage.js';
import { bootstrapPostgresSchema, flushPostgresWrites, getPostgresStatus } from './postgres.js';
import { decideAdForListener } from './adEngine.js';
import { compileDomTakPrompts, dispatchToModalEngine, getMediaEngineStatus } from './mediaEngine.js';
import {
  generateCoverPrompt,
  generateVertexMusic,
  getBrainStatus,
  regenerateSingleScene,
  runDirectorBrain,
  transcribeVoiceBrief,
  verifyImageWithGeminiQC
} from './vertexBrain.js';
import {
  computeCreatorMonthlyStatement,
  getSettingsMap,
  listAdminSettings,
  listMaskedSecrets,
  saveAdminSecret,
  sendCompanyWhatsAppOtp,
  updateAdminSetting
} from './secretsSettings.js';
import {
  AGE_BANDS,
  INTEREST_TAXONOMY,
  evolveUserPersonaWithAI,
  getAudienceProfile,
  getPlatformAudienceInsights,
  rankItemsForUser,
  recordAdInteraction,
  recordBehaviorSignal,
  selectTargetedAd,
  updateAudienceDemographics
} from './behaviorAdBrain.js';
import {
  createStripePaymentIntent,
  getPublicStripeConfig,
  handleStripeWebhookEvent,
  verifyAndConfirmStripePayment
} from './stripePayments.js';
import { createCinaDirectorRouter } from '../../modules/cina-director/server/router.js';
import {
  MODAL_ENGINE_URL,
  getModalHealth,
  getRenderJob,
  listProjectRenderJobs,
  startSceneRenderJob,
  uploadAssetToModal
} from './modalBridge.js';
import {
  generateStudioCover,
  getStudioCoverCatalogPayload,
  renderBeatEqualizerVideo
} from './visualizerStudio.js';
import {
  deleteLyriaGeneration,
  deleteLyriaGenerationCover,
  deleteLyriaStylePreset,
  generateLyria3Song,
  listLyriaGenerations,
  listLyriaStyles,
  regenerateLyriaGenerationCover,
  saveLyriaStylePreset,
  updateLyriaStylePreset,
  updateLyriaGeneration
} from './lyriaStudio.js';
import {
  chargeCredits,
  convertCashEarningsToCredits,
  deleteDiscount,
  deletePack,
  deleteService,
  ensureWallet,
  getAdminMarginReport,
  getWalletSummary,
  listAllDiscounts,
  listAllPacks,
  listAllServices,
  refundCredits,
  topupCredits,
  upsertDiscount,
  upsertPack,
  upsertService,
  validatePromoCode
} from './creditsKyc.js';
import {
  getResendConfig,
  processResendInboundWebhook,
  sendDomTakEmail,
  syncResendInbox
} from './resendMail.js';
import { detectEmailLang, renderPinEmail } from './emailTemplates.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4000;
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const AUDIO_DIR = path.join(UPLOADS_DIR, 'audio');
const VIDEO_DIR = path.join(UPLOADS_DIR, 'video');
const HLS_DIR = path.join(UPLOADS_DIR, 'hls');
const COVERS_DIR = path.join(UPLOADS_DIR, 'covers');
const ADS_DIR = path.join(UPLOADS_DIR, 'ads');

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(VIDEO_DIR, { recursive: true });
fs.mkdirSync(HLS_DIR, { recursive: true });
fs.mkdirSync(COVERS_DIR, { recursive: true });
fs.mkdirSync(ADS_DIR, { recursive: true });

app.use(cors());

// Stripe Webhook MUST receive raw Buffer BEFORE express.json() for HMAC-SHA256 signature verification
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  try {
    const out = handleStripeWebhookEvent(req.body, req.headers['stripe-signature']);
    res.json({ ok: true, ...out });
  } catch (err) {
    res.status(err?.statusCode || 400).json({ error: err?.message || 'Stripe webhook failed' });
  }
});

app.use(express.json());
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/uploads', streamGcsUploadFallback);

// Embedded Stripe Elements PaymentIntent API (Publishable + Secret Key — works with or without Webhook!)
app.get('/api/stripe/config', (_req, res) => {
  res.json({ ok: true, ...getPublicStripeConfig() });
});

app.post('/api/stripe/create-payment-intent', async (req, res) => {
  try {
    const authUser = getAuthUser(req);
    const uid = authUser?.id || 'demo-creator';
    const { packId, promoCode = '', autoRenew = false } = req.body || {};
    if (!packId) return res.status(400).json({ error: 'packId is required' });
    const intent = await createStripePaymentIntent({
      userId: uid,
      userEmail: authUser?.email || '',
      packId,
      promoCode,
      autoRenew: Boolean(autoRenew)
    });
    res.json({ ok: true, ...intent });
  } catch (err) {
    res.status(err?.statusCode || 500).json({ error: err?.message || 'Failed to create Stripe PaymentIntent' });
  }
});

app.post('/api/stripe/confirm-payment', async (req, res) => {
  try {
    const { paymentIntentId } = req.body || {};
    if (!paymentIntentId) return res.status(400).json({ error: 'paymentIntentId is required' });
    const result = await verifyAndConfirmStripePayment(paymentIntentId);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(err?.statusCode || 500).json({ error: err?.message || 'Failed to confirm Stripe payment' });
  }
});

// Global Edge CDN Cache Policy (Cloudflare 330+ Global Edges)
app.use((req, res, next) => {
  const p = req.path || '';
  if (
    p.startsWith('/api/auth') ||
    p.startsWith('/api/admin') ||
    p.startsWith('/api/credits') ||
    p.startsWith('/api/creator') ||
    p.startsWith('/api/cina-director')
  ) {
    res.setHeader('Cache-Control', 'private, no-store, no-cache');
  } else if (
    req.method === 'GET' &&
    !req.headers.authorization &&
    (p === '/api/tracks' ||
      p === '/api/artists' ||
      p === '/api/taks' ||
      p === '/api/series' ||
      p === '/api/genres' ||
      p.startsWith('/api/explore'))
  ) {
    res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=60, stale-while-revalidate=300');
    res.setHeader('CDN-Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.setHeader('Vary', 'Accept-Encoding');
  }
  next();
});

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(hash, 'hex'));
}

// Stateless HMAC-SHA256 JWT authentication (works across horizontally scaled GCP Cloud Run instances!)
function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const claims = verifyJwt(token);
  if (!claims?.sub) return null;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(claims.sub) || null;
}

function mapUserRow(u) {
  return {
    id: u.id,
    role: u.role,
    email: u.email,
    displayName: u.display_name,
    country: u.country,
    legalEntityName: u.legal_entity_name,
    rosterSize: u.roster_size,
    payoutCurrency: u.payout_currency,
    personaCategory: u.persona_category,
    subscriptionTier: u.subscription_tier,
    artistId: u.artist_id,
    verificationStatus: u.verification_status,
    createdAt: u.created_at
  };
}

// Multer storage for audio, full video, cover art, and ad creatives
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'cover' || file.fieldname === 'avatar' || file.fieldname === 'banner') return cb(null, COVERS_DIR);
    if (file.fieldname === 'creativeMedia') return cb(null, ADS_DIR);
    cb(null, file.mimetype.startsWith('video/') ? VIDEO_DIR : AUDIO_DIR);
  },
  filename: (req, file, cb) => {
    const defaultExt =
      file.fieldname === 'cover' || file.fieldname === 'avatar' || file.fieldname === 'banner'
        ? '.jpg'
        : file.mimetype.startsWith('video/') ? '.mp4' : '.mp3';
    const ext = path.extname(file.originalname) || defaultExt;
    cb(null, `${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024 }
});

async function getDurationSec(filePath) {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ]);
    const parsed = Math.round(parseFloat(stdout.trim()));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
  } catch {
    return 30;
  }
}

async function extractAudioFromVideo(videoPath, outputMp3Path) {
  await execFileAsync('ffmpeg', ['-y', '-i', videoPath, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outputMp3Path]);
}

function streamMediaFile(req, res, filePath, contentType) {
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Media file not found' });

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400');

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 1024 * 1024 - 1, fileSize - 1);
    if (start >= fileSize || end >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': end - start + 1,
      'Content-Type': contentType
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Length': fileSize, 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  }
}

// --- HEALTH & DB STATS ---
app.get('/api/health', (req, res) => {
  const counts = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    artists: db.prepare('SELECT COUNT(*) AS c FROM artists').get().c,
    tracks: db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c,
    playlists: db.prepare('SELECT COUNT(*) AS c FROM playlists').get().c,
    taks: db.prepare('SELECT COUNT(*) AS c FROM short_videos').get().c,
    series: db.prepare('SELECT COUNT(*) AS c FROM series').get().c
  };
  const isrcCountry = (process.env.ISRC_COUNTRY_CODE || 'DT').toUpperCase();
  const isrcRegistrant = (process.env.ISRC_REGISTRANT_CODE || 'AI0').toUpperCase();
  res.json({
    status: 'ok',
    platform: 'DomTak.ai',
    auth: 'Stateless JWT (HS256)',
    automation: 'Autonomous AI Moderation + SHA-256 Duplicate Guard',
    storage: getStorageStatus(),
    postgres: getPostgresStatus(),
    isrc: {
      countryCode: isrcCountry,
      registrantCode: isrcRegistrant,
      mode: process.env.ISRC_REGISTRANT_CODE ? 'official_iso3901' : 'internal_placeholder'
    },
    counts,
    identityVerificationHook: 'ready_for_identifai'
  });
});

// --- DIRECT-TO-GCS V4 SIGNED UPLOAD URL (ZERO CLOUD RUN RAM PRESSURE) ---
app.post('/api/media/upload-url', async (req, res) => {
  try {
    const { folder = 'uploads', filename = 'media.mp4', contentType = 'video/mp4' } = req.body || {};
    const signed = await createSignedUploadUrl({ folder, filename, contentType });
    res.json(signed);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create signed upload URL' });
  }
});

// --- AUTH & GLOBAL ONBOARDING (LISTENER / PRO ARTIST / RECORD LABEL) ---
app.post('/api/auth/register', (req, res) => {
  const {
    role = 'artist',
    email,
    password,
    confirmPassword,
    requireEmailCode = false,
    displayName,
    handle,
    country = 'United States',
    genre = 'Pop',
    legalEntityName = '',
    rosterSize = '1-5',
    payoutCurrency = 'USD',
    personaCategory = 'ai_persona',
    bio = '',
    acceptedTerms = false,
    acceptedRightsPolicy = false
  } = req.body;

  if (!email || !password || !displayName) {
    return res.status(400).json({ error: 'Display name, email, and password are required.' });
  }
  if (confirmPassword !== undefined && String(password) !== String(confirmPassword)) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (!acceptedTerms || (role !== 'listener' && !acceptedRightsPolicy)) {
    return res.status(400).json({ error: 'You must accept the Platform Terms and Policies.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists. Please Sign In.' });
  }

  const now = new Date().toISOString();
  const userId = `usr-${uuidv4().slice(0, 8)}`;
  let linkedArtistId = null;
  let linkedArtist = null;

  if (role === 'label' || role === 'artist') {
    const accountType =
      role === 'label'
        ? 'ai_label'
        : personaCategory === 'human_artist'
        ? 'human_artist'
        : personaCategory === 'digital_twin'
        ? 'digital_twin'
        : 'ai_persona';

    linkedArtistId = `${role === 'label' ? 'label' : 'artist'}-${uuidv4().slice(0, 8)}`;
    const cleanHandle =
      handle?.trim() || `@${String(displayName).toLowerCase().replace(/[^a-z0-9]/g, '') || 'creator'}`;

    const artistBio =
      bio.trim() ||
      (role === 'label'
        ? `Registered music label (${country}) • Roster: ${rosterSize} artists.`
        : `${personaCategory === 'digital_twin' ? 'Authorized Digital Twin' : personaCategory === 'human_artist' ? 'Independent Artist' : 'Original AI Persona'} based in ${country}.`);

    const grad =
      role === 'label'
        ? 'from-indigo-600 via-purple-700 to-pink-600'
        : 'from-violet-600 via-fuchsia-600 to-cyan-500';

    db.prepare(`
      INSERT INTO artists (
        id, owner_user_id, name, handle, account_type, label_id, bio, avatar_gradient,
        genre, followers_count, monthly_listeners, verification_status, external_identity_id,
        royalty_balance_usd, tips_balance_usd, licenses_balance_usd, paid_out_usd, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'pending_link', NULL, 0, 0, 0, 0, ?)
    `).run(
      linkedArtistId,
      userId,
      String(displayName).trim(),
      cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`,
      accountType,
      null,
      artistBio,
      grad,
      genre,
      now
    );

    linkedArtist = mapArtistRow(db.prepare('SELECT * FROM artists WHERE id = ?').get(linkedArtistId));
  }

  db.prepare(`
    INSERT INTO users (
      id, role, email, password_hash, display_name, country, legal_entity_name,
      roster_size, payout_currency, persona_category, subscription_tier, artist_id,
      verification_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'free', ?, 'pending_link', ?)
  `).run(
    userId,
    role,
    normalizedEmail,
    hashPassword(String(password)),
    String(displayName).trim(),
    country,
    legalEntityName.trim() || null,
    role === 'label' ? rosterSize : null,
    payoutCurrency,
    role === 'artist' ? personaCategory : null,
    linkedArtistId,
    now
  );

  // Automatically give every new user a starter "Car Mode Favorites" playlist!
  const plId = `pl-${uuidv4().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO playlists (id, user_id, name, description, is_public, created_at)
    VALUES (?, ?, 'My Driving Mix', 'Audio-only favorites ready for Car Mode.', 1, ?)
  `).run(plId, userId, now);

  // Automatically give every new user starter credits from dynamic Admin setting
  const welcomeCredits = Number(getSettingsMap().welcome_credits ?? 200);
  const wallet = ensureWallet(userId, welcomeCredits);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);

  if (requireEmailCode) {
    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO email_verifications (id, user_id, email, code, expires_at, verified_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`
    ).run(`otp-${uuidv4().slice(0, 8)}`, user.id, normalizedEmail, otpCode, expiresAt, now);

    return res.status(201).json({
      pendingVerification: true,
      email: normalizedEmail,
      // Returned in sandbox mode until SMTP_HOST is configured
      demoCode: process.env.SMTP_HOST ? undefined : otpCode
    });
  }

  const token = signJwt({ sub: user.id, role: user.role });
  res.status(201).json({ token, user: mapUserRow(user), artist: linkedArtist, wallet });
});

// Verify 6-Digit Email OTP & Auto-Login Immediately (NO re-entering email/password!)
app.post('/api/auth/verify-email', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  if (!email || !code) return res.status(400).json({ error: 'Email and 6-digit verification code are required.' });

  const row = db
    .prepare('SELECT * FROM email_verifications WHERE email = ? AND verified_at IS NULL ORDER BY created_at DESC LIMIT 1')
    .get(email);
  if (!row) return res.status(404).json({ error: 'No pending verification code found for this email.' });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
  }
  if (row.code !== code) {
    return res.status(400).json({ error: 'Invalid verification code. Please check and try again.' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE email_verifications SET verified_at = ? WHERE id = ?').run(now, row.id);
  db.prepare("UPDATE users SET verification_status = CASE WHEN verification_status = 'pending_link' THEN 'email_verified' ELSE verification_status END WHERE id = ?").run(row.user_id);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const token = signJwt({ sub: user.id, role: user.role });
  const wallet = getWalletSummary(user.id);
  res.json({ ok: true, token, user: mapUserRow(user), wallet });
});

app.post('/api/auth/resend-code', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ error: 'Email is required.' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  const now = new Date().toISOString();
  const otpCode = String(crypto.randomInt(100000, 999999));
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO email_verifications (id, user_id, email, code, expires_at, verified_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`
  ).run(`otp-${uuidv4().slice(0, 8)}`, user.id, email, otpCode, expiresAt, now);

  res.json({ ok: true, email, demoCode: process.env.SMTP_HOST ? undefined : otpCode });
});

// Change Password Anytime (Current Password + New Password + Confirm New Password)
app.post('/api/auth/change-password', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in first to change your password.' });
  const { currentPassword, newPassword, confirmNewPassword } = req.body || {};
  if (!currentPassword || !newPassword || !confirmNewPassword) {
    return res.status(400).json({ error: 'Current password, new password, and confirmation are required.' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }
  if (String(newPassword) !== String(confirmNewPassword)) {
    return res.status(400).json({ error: 'New passwords do not match.' });
  }
  if (hashPassword(String(currentPassword)) !== user.password_hash) {
    return res.status(403).json({ error: 'Current password is incorrect.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(newPassword)), user.id);
  res.json({ ok: true, message: 'Password updated successfully.' });
});

// 2FA Security (Company WhatsApp OTP + Email OTP — No Google Authenticator required)
app.get('/api/auth/2fa/status', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const row = db.prepare('SELECT * FROM user_security_2fa WHERE user_id = ?').get(uid);
  res.json({
    ok: true,
    userId: uid,
    twofaEnabled: Boolean(row?.twofa_enabled),
    twofaMethod: row?.twofa_method || 'whatsapp',
    phoneNumber: row?.phone_number || ''
  });
});

app.post('/api/auth/2fa/send-code', async (req, res) => {
  try {
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const method = req.body?.method === 'email' ? 'email' : 'whatsapp';
    const phoneNumber = String(req.body?.phoneNumber || '').trim();
    if (method === 'whatsapp' && !phoneNumber) {
      return res.status(400).json({ error: 'WhatsApp phone number is required (e.g. +96279...).' });
    }
    const code = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO user_security_2fa (user_id, phone_number, twofa_enabled, twofa_method, pending_code, pending_expires_at, updated_at)
       VALUES (?, ?, 0, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         phone_number = CASE WHEN excluded.phone_number != '' THEN excluded.phone_number ELSE user_security_2fa.phone_number END,
         twofa_method = excluded.twofa_method,
         pending_code = excluded.pending_code,
         pending_expires_at = excluded.pending_expires_at,
         updated_at = excluded.updated_at`
    ).run(uid, phoneNumber, method, code, expiresAt, now);

    let delivery = { delivered: false, sandbox: true, demoCode: code };
    if (method === 'whatsapp') {
      delivery = await sendCompanyWhatsAppOtp({ phoneNumber, code, lang: req.body?.lang || 'ar' });
    }
    res.json({ ok: true, method, phoneNumber, ...delivery });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed to send 2FA code' });
  }
});

app.post('/api/auth/2fa/verify', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const code = String(req.body?.code || '').trim();
  const enable = req.body?.enable !== false;
  const row = db.prepare('SELECT * FROM user_security_2fa WHERE user_id = ?').get(uid);
  if (!row || !row.pending_code) return res.status(400).json({ error: 'No pending 2FA code. Request a code first.' });
  if (new Date(row.pending_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: '2FA code expired. Please request a new code.' });
  }
  if (row.pending_code !== code) return res.status(400).json({ error: 'Invalid 6-digit 2FA code.' });

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE user_security_2fa SET twofa_enabled = ?, pending_code = "", pending_expires_at = NULL, updated_at = ? WHERE user_id = ?'
  ).run(enable ? 1 : 0, now, uid);

  res.json({
    ok: true,
    twofaEnabled: enable,
    twofaMethod: row.twofa_method,
    phoneNumber: row.phone_number
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
  if (!user || !verifyPassword(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signJwt({ sub: user.id, role: user.role });
  res.json({ token, user: mapUserRow(user) });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  res.json({ user: mapUserRow(user) });
});

app.post('/api/auth/upgrade', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in first to choose a plan.' });

  const requestedTier = req.body?.tier === 'domtak_audio' ? 'domtak_audio' : 'domtak_full';
  const priceUsd = requestedTier === 'domtak_audio' ? 2.99 : 4.99;
  const planTitle =
    requestedTier === 'domtak_audio'
      ? 'DomTak+ Audio & Car Mode ($2.99/mo)'
      : 'DomTak+ Full Video & Hi-Fi ($4.99/mo)';

  db.prepare(`UPDATE users SET subscription_tier = ? WHERE id = ?`).run(requestedTier, user.id);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO transactions (id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, created_at)
    VALUES (?, 'subscription', NULL, ?, NULL, ?, ?, ?, ?, ?, ?)
  `).run(
    `tx-${uuidv4().slice(0, 8)}`,
    planTitle,
    user.id,
    user.display_name,
    priceUsd,
    Number((priceUsd * 0.8).toFixed(2)),
    Number((priceUsd * 0.2).toFixed(2)),
    now
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ user: mapUserRow(updated), message: `Activated ${planTitle}!` });
});

// --- MEDIA STREAMING ROUTES ---
app.get('/api/stream/audio/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(AUDIO_DIR, safeName);
  const ext = path.extname(safeName).toLowerCase();
  const mime = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : ext === '.ogg' ? 'audio/ogg' : 'audio/mpeg';
  streamMediaFile(req, res, filePath, mime);
});

app.get('/api/stream/video/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(VIDEO_DIR, safeName);
  const ext = path.extname(safeName).toLowerCase();
  const mime = ext === '.webm' ? 'video/webm' : 'video/mp4';
  streamMediaFile(req, res, filePath, mime);
});

app.get('/api/stream/ads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(ADS_DIR, safeName);
  const ext = path.extname(safeName).toLowerCase();
  const mime = ext === '.mp4' ? 'video/mp4' : ext === '.webm' ? 'video/webm' : ext === '.wav' ? 'audio/wav' : 'audio/mpeg';
  streamMediaFile(req, res, filePath, mime);
});

app.get('/api/stream/cover/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(COVERS_DIR, safeName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Cover image not found' });
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

// Serve Real HLS Adaptive Bitrate Manifests (.m3u8) and Segments (.ts)
app.use(
  '/api/stream/hls',
  express.static(HLS_DIR, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.m3u8')) {
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'public, max-age=60');
      } else if (filePath.endsWith('.ts')) {
        res.setHeader('Content-Type', 'video/mp2t');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }
  })
);

// --- TRACKS & RELEASES API ---
app.get('/api/tracks', (req, res) => {
  const { q, genre, category, artistId, videoOnly, includeUnpublished } = req.query;
  const conditions = [];
  const params = [];

  if (includeUnpublished !== 'true') {
    conditions.push("(visibility = 'public' OR visibility IS NULL OR (visibility = 'scheduled' AND scheduled_at <= ?))");
    params.push(new Date().toISOString());
  }
  if (q) {
    conditions.push('(LOWER(title) LIKE ? OR LOWER(artist_name) LIKE ? OR LOWER(genre) LIKE ? OR LOWER(category) LIKE ? OR LOWER(hashtags) LIKE ? OR LOWER(description) LIKE ?)');
    const like = `%${String(q).toLowerCase()}%`;
    params.push(like, like, like, like, like, like);
  }
  if (genre && genre !== 'All') {
    conditions.push('LOWER(genre) = ?');
    params.push(String(genre).toLowerCase());
  }
  if (category && category !== 'All') {
    conditions.push('LOWER(category) = ?');
    params.push(String(category).toLowerCase());
  }
  if (artistId) {
    conditions.push('artist_id = ?');
    params.push(String(artistId));
  }
  if (videoOnly === 'true') {
    conditions.push('has_video = 1');
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM tracks ${where} ORDER BY created_at DESC`).all(...params);
  const splitStmt = db.prepare('SELECT * FROM royalty_splits WHERE track_id = ?');

  const tracks = rows.map((r) => mapTrackRow(r, splitStmt.all(r.id)));
  res.json({ tracks });
});

// --- GLOBAL DDEX / IFPI STANDARD: ALBUMS & EPs (UPC at Album level + Unique QTB2A ISRC per Track/Video) ---
app.get('/api/albums', (req, res) => {
  const { artistId } = req.query;
  const rows = artistId
    ? db.prepare('SELECT * FROM albums WHERE artist_id = ? ORDER BY created_at DESC').all(String(artistId))
    : db.prepare('SELECT * FROM albums ORDER BY created_at DESC').all();

  const trackStmt = db.prepare(
    'SELECT id, title, artist_id, artist_name, isrc, has_video, duration_sec, cover_url, track_number, category, created_at FROM tracks WHERE album_id = ? ORDER BY track_number ASC, created_at ASC'
  );

  const albums = rows.map((a) => ({
    id: a.id,
    artistId: a.artist_id,
    artistName: a.artist_name,
    title: a.title,
    releaseType: a.release_type,
    upcCode: a.upc_code,
    catalogNumber: a.catalog_number,
    coverUrl: a.cover_url,
    genre: a.genre,
    releaseYear: a.release_year,
    description: a.description,
    createdAt: a.created_at,
    tracks: trackStmt.all(a.id).map((t) => ({
      id: t.id,
      title: t.title,
      artistId: t.artist_id,
      artistName: t.artist_name,
      isrc: t.isrc,
      hasVideo: Boolean(t.has_video),
      durationSec: t.duration_sec,
      coverUrl: t.cover_url,
      trackNumber: t.track_number || 1,
      category: t.category,
      createdAt: t.created_at
    }))
  }));

  res.json({ albums });
});

app.post('/api/albums', requireAuth, (req, res) => {
  try {
    const {
      artistId,
      title,
      releaseType = 'Album',
      upcCode = '',
      genre = 'Pop',
      releaseYear = new Date().getFullYear(),
      description = '',
      coverUrl = null
    } = req.body || {};

    if (!artistId || !String(title || '').trim()) {
      return res.status(400).json({ error: 'Artist and Album title are required.' });
    }
    const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(String(artistId));
    if (!artist) {
      return res.status(404).json({ error: 'Artist not found.' });
    }

    const id = `alb-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const yy = String(new Date().getFullYear()).slice(-2);
    const albCount = db.prepare('SELECT COUNT(*) AS c FROM albums').get().c + 1;
    const catalogNumber = `DTK-ALB-${yy}-${String(albCount).padStart(4, '0')}`;
    const autoUpc = `840${yy}${String(albCount).padStart(6, '0')}1`;
    const cleanType = ['Album', 'EP', 'Single'].includes(releaseType) ? releaseType : 'Album';

    db.prepare(`
      INSERT INTO albums (
        id, artist_id, artist_name, title, release_type, upc_code, catalog_number, cover_url, genre, release_year, description, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      artist.id,
      artist.name,
      String(title).trim(),
      cleanType,
      String(upcCode || '').trim() || autoUpc,
      catalogNumber,
      coverUrl || artist.avatar_url || null,
      String(genre || artist.genre || 'Pop').trim(),
      Number(releaseYear) || new Date().getFullYear(),
      String(description || '').trim(),
      now
    );

    const created = db.prepare('SELECT * FROM albums WHERE id = ?').get(id);
    res.status(201).json({
      ok: true,
      album: {
        id: created.id,
        artistId: created.artist_id,
        artistName: created.artist_name,
        title: created.title,
        releaseType: created.release_type,
        upcCode: created.upc_code,
        catalogNumber: created.catalog_number,
        coverUrl: created.cover_url,
        genre: created.genre,
        releaseYear: created.release_year,
        description: created.description,
        createdAt: created.created_at,
        tracks: []
      }
    });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed to create album' });
  }
});

app.delete('/api/albums/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  db.prepare('UPDATE tracks SET album_id = NULL WHERE album_id = ?').run(id);
  db.prepare('DELETE FROM albums WHERE id = ?').run(id);
  res.json({ ok: true });
});

// --- LYRIA 3 MUSIC GENERATION STUDIO & REUSABLE STYLE PRESETS ---
app.get('/api/lyria/styles', (req, res) => {
  const { artistId = '' } = req.query;
  let vocalSignaturePrompt = '';
  if (artistId) {
    const row = db.prepare('SELECT vocal_signature_prompt FROM artists WHERE id = ?').get(String(artistId));
    vocalSignaturePrompt = row?.vocal_signature_prompt || '';
  }
  res.json({ styles: listLyriaStyles(String(artistId || '')), vocalSignaturePrompt });
});

app.patch('/api/artists/:id/vocal-signature', requireAuth, (req, res) => {
  const { id } = req.params;
  const sig = String(req.body?.vocalSignaturePrompt || '').trim();
  const exists = db.prepare('SELECT id FROM artists WHERE id = ?').get(id);
  if (!exists) return res.status(404).json({ error: 'Artist not found' });
  db.prepare('UPDATE artists SET vocal_signature_prompt = ? WHERE id = ?').run(sig, id);
  res.json({ ok: true, artistId: id, vocalSignaturePrompt: sig });
});

app.post('/api/lyria/styles', requireAuth, (req, res) => {
  try {
    const preset = saveLyriaStylePreset(req.body || {});
    res.status(201).json({ ok: true, style: preset });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Failed to save musical style' });
  }
});

app.patch('/api/lyria/styles/:id', requireAuth, (req, res) => {
  const updated = updateLyriaStylePreset(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Style preset not found' });
  res.json({ ok: true, style: updated });
});

app.delete('/api/lyria/styles/:id', requireAuth, (req, res) => {
  res.json(deleteLyriaStylePreset(req.params.id));
});

app.get('/api/lyria/generations', (req, res) => {
  const { artistId = '' } = req.query;
  res.json({ generations: listLyriaGenerations(String(artistId || '')) });
});

app.patch('/api/lyria/generations/:id', requireAuth, (req, res) => {
  try {
    const updated = updateLyriaGeneration(req.params.id, req.body || {});
    res.json({ ok: true, generation: updated });
  } catch (err) {
    res.status(404).json({ error: err?.message || 'Generated song not found' });
  }
});

app.delete('/api/lyria/generations/:id', requireAuth, (req, res) => {
  res.json(deleteLyriaGeneration(req.params.id, UPLOADS_DIR));
});

app.delete('/api/lyria/generations/:id/cover', requireAuth, (req, res) => {
  try {
    const generation = deleteLyriaGenerationCover(req.params.id, UPLOADS_DIR);
    res.json({ ok: true, generation });
  } catch (err) {
    res.status(404).json({ error: err?.message || 'Generated song not found' });
  }
});

app.post('/api/lyria/generations/:id/cover/regenerate', requireAuth, async (req, res) => {
  try {
    const generation = await regenerateLyriaGenerationCover(req.params.id, {
      customPrompt: req.body?.customPrompt || '',
      uploadsRoot: UPLOADS_DIR
    });
    res.json({ ok: true, generation });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'تعذّر إعادة توليد الغلاف' });
  }
});

// Abu Huroof (أبو الحروف) — 100% Pure Offline Arabic Phonetic Engine (ZERO Gemini, ZERO external deps)
app.post('/api/lyria/abu-huroof', async (req, res) => {
  const lyrics = String(req.body?.lyrics || '');
  if (!lyrics.trim()) {
    return res.status(400).json({ error: 'يرجى كتابة كلمات الأغنية أولاً.' });
  }
  const bridgeScript = path.resolve(__dirname, '../abu_huroof/tools/domtak_bridge.py');
  if (!fs.existsSync(bridgeScript)) {
    return res.status(500).json({ error: 'Abu Huroof engine not found on server.' });
  }
  try {
    const { spawn } = await import('child_process');
    const abuResult = await new Promise((resolve, reject) => {
      const child = spawn('python3', [bridgeScript], {
        cwd: path.resolve(__dirname, '../abu_huroof'),
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
      child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
      child.on('error', (err) => reject(err));
      child.on('close', (code) => {
        if (code !== 0) return reject(new Error(stderr.trim() || `Abu Huroof exited with code ${code}`));
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(new Error('Invalid output from Abu Huroof engine.'));
        }
      });
      child.stdin.write(lyrics, 'utf8');
      child.stdin.end();
    });

    return res.json({
      ok: true,
      convertedLyrics: abuResult.convertedLyrics || lyrics,
      ambiguousWords: Array.isArray(abuResult.ambiguousWords) ? abuResult.ambiguousWords : []
    });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Abu Huroof conversion failed' });
  }
});

app.post('/api/lyria/generations/:id/direct-publish', requireAuth, (req, res) => {
  const gen = db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(req.params.id));
  if (!gen || !gen.audio_url) {
    return res.status(404).json({ error: 'Generated song not found or audio not ready.' });
  }
  const chosenArtistId = String(req.body?.artistId || '').trim();
  if (!chosenArtistId) {
    return res.status(400).json({ error: 'يجب اختيار الفنان قبل النشر المباشر.' });
  }
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(chosenArtistId);
  if (!artist) {
    return res.status(404).json({ error: 'Selected artist not found.' });
  }
  const cleanTitle = String(req.body?.title || gen.title || 'DomTak Original').trim().slice(0, 120);
  const now = new Date().toISOString();
  const relId = `rel-${uuidv4().slice(0, 8)}`;
  const trackId = `track-${uuidv4().slice(0, 8)}`;
  const isrc = `DT-AI-26-${Math.floor(10000 + Math.random() * 89999)}`;

  db.prepare(`
    INSERT INTO releases (id, artist_id, title, release_type, cover_url, cover_gradient, upc_code, copyright_line, genre, language, release_date, created_at)
    VALUES (?, ?, ?, 'Single', ?, ?, ?, ?, 'Arabic Pop', 'Arabic', ?, ?)
  `).run(
    relId,
    artist.id,
    cleanTitle,
    gen.cover_url || artist.avatar_url || '/images/layla-cover.jpg',
    artist.avatar_gradient || 'from-violet-600 via-indigo-700 to-zinc-900',
    `DT-UPC-2026-${Math.floor(1000 + Math.random() * 8999)}`,
    `℗ 2026 ${artist.name}`,
    now.slice(0, 10),
    now
  );

  db.prepare(`
    INSERT INTO tracks (
      id, release_id, artist_id, artist_name, title, genre, release_type, language, explicit, isrc,
      duration_sec, audio_url, video_url, hls_url, has_video, cover_url, cover_gradient, plays_count, likes_count,
      is_ai_generated, tool_used, human_contribution, commercial_rights_confirmed, originality_check_passed,
      license_price_usd, lyrics, visibility, created_at
    ) VALUES (?, ?, ?, ?, ?, 'Arabic Pop', 'Single', 'Arabic', 0, ?, ?, ?, NULL, NULL, 0, ?, ?, 0, 0, 1, 'DomTak Music Engine', 'Lyrics & Direction by Creator', 1, 1, 29, ?, 'public', ?)
  `).run(
    trackId,
    relId,
    artist.id,
    artist.name,
    cleanTitle,
    isrc,
    Number(gen.duration_sec || 120),
    gen.audio_url,
    gen.cover_url || artist.avatar_url || '/images/layla-cover.jpg',
    artist.avatar_gradient || 'from-violet-600 via-indigo-700 to-zinc-900',
    String(gen.lyrics || ''),
    now
  );

  db.prepare(`UPDATE lyria_song_generations SET vault_state = 'published', pinned = 1 WHERE id = ?`).run(gen.id);
  res.status(201).json({ ok: true, trackId, releaseId: relId, artistName: artist.name, title: cleanTitle });
});

app.post('/api/lyria/generations/:id/unpublish', requireAuth, (req, res) => {
  const gen = db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(req.params.id));
  if (!gen) {
    return res.status(404).json({ error: 'Generated song not found.' });
  }
  const matchingTracks = db
    .prepare('SELECT id, release_id FROM tracks WHERE audio_url = ? OR (artist_id = ? AND title = ?)')
    .all(gen.audio_url || '', gen.artist_id || '', gen.title || '');
  let removedTracks = 0;
  for (const tr of matchingTracks) {
    db.prepare('DELETE FROM tracks WHERE id = ?').run(tr.id);
    removedTracks += 1;
    if (tr.release_id) {
      const rem = db.prepare('SELECT COUNT(*) AS cnt FROM tracks WHERE release_id = ?').get(tr.release_id);
      if (!rem || Number(rem.cnt) === 0) {
        db.prepare('DELETE FROM releases WHERE id = ?').run(tr.release_id);
      }
    }
  }
  db.prepare(`UPDATE lyria_song_generations SET vault_state = 'draft' WHERE id = ?`).run(gen.id);
  res.json({ ok: true, unpublished: true, removedTracks, id: gen.id, title: gen.title });
});

// --- CREDITS IN/OUT LEDGER & ONE-WAY CASH EARNINGS -> CREDITS (+15% BONUS) ---
app.get('/api/credits/ledger', requireAuth, (req, res) => {
  const userId = req.authUser?.id || 'demo-creator';
  res.json(getWalletSummary(userId));
});

app.post('/api/credits/convert-from-earnings', requireAuth, (req, res) => {
  try {
    const userId = req.authUser?.id || 'demo-creator';
    const { artistId, amountUsd } = req.body || {};
    const result = convertCashEarningsToCredits({ userId, artistId, amountUsd });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Conversion failed' });
  }
});

app.post('/api/lyria/generate', requireAuth, async (req, res) => {
  const userId = req.authUser?.id || 'demo-creator';
  let charged = null;
  try {
    charged = chargeCredits({
      userId,
      actionType: 'lyria_song',
      note: `Song Generation: ${String(req.body?.title || 'Untitled').slice(0, 60)}`
    });
  } catch (err) {
    return res.status(err.statusCode || 402).json({
      error: err.message,
      requiredCredits: err.requiredCredits,
      balanceCredits: err.balanceCredits
    });
  }
  try {
    const body = req.body || {};
    const artist = body.artistId
      ? db.prepare('SELECT id, name FROM artists WHERE id = ?').get(String(body.artistId))
      : null;
    const result = await generateLyria3Song({
      ...body,
      artistId: artist?.id || body.artistId || 'artist-nova',
      artistName: artist?.name || body.artistName || 'DomTak Artist',
      uploadsRoot: UPLOADS_DIR
    });
    res.json({ ...result, creditsCharged: charged.chargedCredits, balanceAfter: charged.balanceAfter });
  } catch (err) {
    if (charged?.chargedCredits) {
      refundCredits({ userId, credits: charged.chargedCredits, reason: 'Song generation failed — auto refund' });
    }
    res.status(502).json({ error: err?.message || 'Song generation failed (credits refunded)' });
  }
});

// Smart Cover & Beat-Synced Equalizer Visualizer Studio (Creator All-in-One)
app.get('/api/studio/cover-styles', (_req, res) => {
  res.json(getStudioCoverCatalogPayload());
});

// Unified Visual & Reference Studio (Scene @ref + Covers + Smart Arabic Typography Split)
app.post('/api/studio/visual-reference', requireAuth, async (req, res) => {
  const rawPrompt = String(req.body?.prompt || '').trim();
  const aspectRatio = ['16:9', '9:16', '1:1'].includes(String(req.body?.aspectRatio))
    ? String(req.body.aspectRatio)
    : '16:9';
  const purpose = String(req.body?.purpose || 'scene_ref');
  if (!rawPrompt) {
    return res.status(400).json({ error: 'يرجى كتابة وصف الصورة أو المشهد المطلوب.' });
  }

  try {
    // 1. Smart Text Brain: splits user prompt into clean textless visualPrompt (for FLUX) + optional Arabic textOverlay JSON
    let visualPrompt = `${rawPrompt}. Clean cinematic editorial composition, high detail, strictly no text, no letters, no Arabic script, no watermarks.`;
    let textOverlay = null;

    try {
      let token = process.env.VERTEX_ACCESS_TOKEN || '';
      if (!token) {
        try {
          const metaRes = await fetch(
            'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
            { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(1200) }
          );
          if (metaRes.ok) {
            const md = await metaRes.json();
            if (md?.access_token) token = md.access_token;
          }
        } catch {}
      }
      if (!token) {
        const { execSync } = await import('child_process');
        token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
      }
      const gcpProject = process.env.GCP_PROJECT_ID || 'ubitcbro-domtak';
      const geminiModel = process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash';
      const sys = [
        'You are a Visual & Reference Art Director for an Arabic & Global film/music studio.',
        'Read the user prompt (Arabic or English).',
        '1. Build "visualPrompt": a rich, vivid English image generation prompt for FLUX (60-90 words). STRICTLY NO TEXT, NO LETTERS, NO ARABIC SCRIPT, NO WATERMARKS. If the user asked to write text on the image, leave clean calm negative space in the requested position (top/center/bottom) for programmatic typography overlay.',
        '2. ONLY IF the user explicitly asked to write words/title/phrase on the image, fill "textOverlay": {"text":"exact phrase in original language","font":"diwani|ruqaa|kufi|amiri|tajawal","color":"#HEXCOLOR","position":"top|center|bottom"}. Otherwise set "textOverlay": null.',
        'Return strict JSON only: {"visualPrompt":"...","textOverlay":null|{...}}'
      ].join('\n');

      const gRes = await fetch(
        `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${geminiModel}:generateContent`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${sys}\n\nPurpose: ${purpose}\nAspect Ratio: ${aspectRatio}\nUser Request: ${rawPrompt}` }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.4 }
          }),
          signal: AbortSignal.timeout(8000)
        }
      );
      if (gRes.ok) {
        const gData = await gRes.json().catch(() => ({}));
        const parsed = JSON.parse(gData?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
        if (parsed?.visualPrompt && String(parsed.visualPrompt).trim().length > 15) {
          visualPrompt = `${String(parsed.visualPrompt).trim()} Strictly no text, no letters, no Arabic script, no typography, no watermarks.`;
        }
        if (parsed?.textOverlay?.text) {
          textOverlay = {
            text: String(parsed.textOverlay.text).trim(),
            font: ['diwani', 'ruqaa', 'kufi', 'amiri', 'tajawal'].includes(parsed.textOverlay.font)
              ? parsed.textOverlay.font
              : 'tajawal',
            color: /^#[0-9a-fA-F]{3,8}$/.test(String(parsed.textOverlay.color || ''))
              ? String(parsed.textOverlay.color)
              : '#FACC15',
            position: ['top', 'center', 'bottom'].includes(parsed.textOverlay.position)
              ? parsed.textOverlay.position
              : 'center'
          };
        }
      }
    } catch (aiErr) {
      console.warn('[VisualRef] Prompt splitter fallback:', aiErr?.message);
    }

    const id = `vref-${uuidv4().slice(0, 8)}`;
    let imageUrl = null;
    let engineUsed = 'fal';

    // 2. Primary: fal.ai FLUX Schnell (~2s, $0.003)
    const falKey = String(process.env.FAL_API_KEY || getDecryptedSecret('FAL_API_KEY') || '').trim();
    const falSize =
      aspectRatio === '16:9' ? 'landscape_16_9' : aspectRatio === '9:16' ? 'portrait_16_9' : 'square_hd';
    if (falKey) {
      try {
        const falRes = await fetch('https://fal.run/fal-ai/flux/schnell', {
          method: 'POST',
          headers: { Authorization: `Key ${falKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: visualPrompt,
            image_size: falSize,
            num_inference_steps: 4,
            num_images: 1
          }),
          signal: AbortSignal.timeout(25000)
        });
        const falData = await falRes.json().catch(() => ({}));
        const falUrl = falData?.images?.[0]?.url || '';
        if (falRes.ok && falUrl) {
          const dl = await fetch(falUrl);
          if (dl.ok) {
            const fname = `${id}.jpg`;
            fs.writeFileSync(path.join(IMAGES_DIR, fname), Buffer.from(await dl.arrayBuffer()));
            imageUrl = `/uploads/images/${fname}`;
          }
        }
      } catch (e) {
        console.warn('[VisualRef] fal.ai fallback to Modal:', e?.message);
      }
    }

    // 3. Automatic Fallback: Our own Modal FLUX.1-dev engine
    if (!imageUrl) {
      engineUsed = 'modal';
      const w = aspectRatio === '16:9' ? 1280 : aspectRatio === '9:16' ? 720 : 1024;
      const h = aspectRatio === '16:9' ? 720 : aspectRatio === '9:16' ? 1280 : 1024;
      const headers = { 'Content-Type': 'application/json' };
      if (process.env.MODAL_ENGINE_API_KEY) headers['x-domtak-key'] = process.env.MODAL_ENGINE_API_KEY;
      const subRes = await fetch(`${MODAL_ENGINE_URL}/image`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ prompt: visualPrompt, width: w, height: h, jobId: id })
      });
      const sub = await subRes.json().catch(() => ({}));
      if (!subRes.ok || !sub?.modalCallId) {
        throw new Error('تعذّر توليد الصورة حالياً.');
      }
      let outPath = null;
      for (let i = 0; i < 45; i += 1) {
        await new Promise((r) => setTimeout(r, 2000));
        const stRes = await fetch(`${MODAL_ENGINE_URL}/jobs/${encodeURIComponent(sub.modalCallId)}`, { headers });
        const st = await stRes.json().catch(() => ({}));
        if (st?.status === 'completed' && st?.result?.outputPath) {
          outPath = st.result.outputPath;
          break;
        }
        if (st?.status === 'failed') throw new Error(st?.error || 'Image generation failed');
      }
      if (!outPath) throw new Error('Image generation timed out');
      const rel = String(outPath).replace(/^\/domtak_out\//, '');
      const dl = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`, { headers });
      const fname = `${id}.png`;
      fs.writeFileSync(path.join(IMAGES_DIR, fname), Buffer.from(await dl.arrayBuffer()));
      imageUrl = `/uploads/images/${fname}`;
    }

    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const defaultTitle = rawPrompt.slice(0, 48) || `صورة مرجع ${id.slice(-4)}`;
    const uid = req.authUser?.id || 'demo-creator';
    db.prepare(`
      INSERT INTO studio_visual_assets (
        id, owner_user_id, title, image_url, aspect_ratio, prompt, text_overlay_json, pinned, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      id,
      uid,
      defaultTitle,
      imageUrl,
      aspectRatio,
      rawPrompt,
      textOverlay ? JSON.stringify(textOverlay) : null,
      expiresAt,
      createdAt
    );

    return res.json({
      ok: true,
      id,
      title: defaultTitle,
      imageUrl,
      aspectRatio,
      purpose,
      visualPrompt,
      textOverlay,
      pinned: false,
      expiresAt,
      engineUsed,
      createdAt
    });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed to generate visual reference' });
  }
});

// List, Rename/Pin, and Delete Studio Visual & Reference Assets (with automatic 30-day expired draft cleanup)
app.get('/api/studio/visual-references', (req, res) => {
  try {
    const nowIso = new Date().toISOString();
    db.prepare('DELETE FROM studio_visual_assets WHERE pinned = 0 AND expires_at IS NOT NULL AND expires_at < ?').run(nowIso);
  } catch {}
  const rows = db
    .prepare('SELECT * FROM studio_visual_assets ORDER BY pinned DESC, created_at DESC LIMIT 60')
    .all();
  res.json({
    ok: true,
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      imageUrl: r.image_url,
      aspectRatio: r.aspect_ratio || '16:9',
      prompt: r.prompt || '',
      textOverlay: r.text_overlay_json ? (() => { try { return JSON.parse(r.text_overlay_json); } catch { return null; } })() : null,
      pinned: Boolean(r.pinned),
      expiresAt: r.expires_at || null,
      createdAt: r.created_at
    }))
  });
});

// Direct User Photo Upload into Visual & Reference Library (supports multiple images, 30-day retention unless pinned)
const visualRefUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
app.post('/api/studio/visual-references/upload', requireAuth, visualRefUpload.array('images', 15), (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'يرجى اختيار صورة واحدة على الأقل للرفع.' });
  const uid = req.authUser?.id || 'demo-creator';
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const inserted = [];

  for (const f of files) {
    if (!f?.buffer) continue;
    const ext = (path.extname(f.originalname || '.png') || '.png').replace(/[^.a-zA-Z0-9]/g, '').toLowerCase() || '.png';
    const id = `vref-${uuidv4().slice(0, 8)}`;
    const fname = `${id}${ext}`;
    fs.writeFileSync(path.join(IMAGES_DIR, fname), f.buffer);
    const imageUrl = `/uploads/images/${fname}`;
    const title = path.basename(f.originalname || fname, path.extname(f.originalname || fname)).slice(0, 60) || `مرجع ${id.slice(-4)}`;
    db.prepare(`
      INSERT INTO studio_visual_assets (
        id, owner_user_id, title, image_url, aspect_ratio, prompt, text_overlay_json, pinned, expires_at, created_at
      ) VALUES (?, ?, ?, ?, '16:9', '', NULL, 0, ?, ?)
    `).run(id, uid, title, imageUrl, expiresAt, createdAt);
    inserted.push({ id, title, imageUrl, aspectRatio: '16:9', prompt: '', textOverlay: null, pinned: false, expiresAt, createdAt });
  }
  res.status(201).json({ ok: true, items: inserted });
});

app.patch('/api/studio/visual-references/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM studio_visual_assets WHERE id = ?').get(String(req.params.id));
  if (!row) return res.status(404).json({ error: 'Visual asset not found' });
  const nextTitle = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 80) : row.title;
  const nextPinned = typeof req.body?.pinned === 'boolean' ? (req.body.pinned ? 1 : 0) : Number(row.pinned || 0);
  db.prepare('UPDATE studio_visual_assets SET title = ?, pinned = ? WHERE id = ?').run(nextTitle, nextPinned, row.id);
  res.json({ ok: true, id: row.id, title: nextTitle, pinned: Boolean(nextPinned) });
});

app.delete('/api/studio/visual-references/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM studio_visual_assets WHERE id = ?').get(String(req.params.id));
  if (!row) return res.status(404).json({ error: 'Visual asset not found' });
  db.prepare('DELETE FROM studio_visual_assets WHERE id = ?').run(row.id);
  try {
    const cleanRel = String(row.image_url || '').replace(/^\/uploads\//, '').replace(/^\/+/, '');
    const fp = path.join(UPLOADS_DIR, cleanRel);
    if (cleanRel.startsWith('images/') && fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {}
  res.json({ ok: true, deletedId: row.id });
});

// CINA Brain Text-Only Motion Prompt Enhancer (for Manual Shot Builder — zero images/audio sent!)
app.post('/api/cina-director/enhance-prompt', requireAuth, async (req, res) => {
  const raw = String(req.body?.prompt || '').trim();
  if (!raw) return res.status(400).json({ error: 'اكتب فكرة المشهد أولاً.' });
  try {
    let token = process.env.VERTEX_ACCESS_TOKEN || '';
    if (!token) {
      try {
        const metaRes = await fetch(
          'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
          { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(1200) }
        );
        if (metaRes.ok) {
          const md = await metaRes.json();
          if (md?.access_token) token = md.access_token;
        }
      } catch {}
    }
    if (!token) {
      const { execSync } = await import('child_process');
      token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
    }
    const gcpProject = process.env.GCP_PROJECT_ID || 'ubitcbro-domtak';
    const geminiModel = process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash';
    const gRes = await fetch(
      `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are CINA Director's cinematographer. Rewrite the creator's rough scene idea (Arabic or English) into ONE crisp, cinematic English video motion prompt (45-70 words) describing camera movement, lighting, framing, subject motion, and atmosphere. Positive visual description only, no explanations, plain text.\n\nScene Idea: ${raw}`
                }
              ]
            }
          ],
          generationConfig: { temperature: 0.6, maxOutputTokens: 160 }
        }),
        signal: AbortSignal.timeout(8000)
      }
    );
    const gData = await gRes.json().catch(() => ({}));
    const enhanced = String(gData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    if (!gRes.ok || !enhanced) throw new Error('Prompt enhancement unavailable');
    res.json({ ok: true, enhancedPrompt: enhanced });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed to enhance prompt' });
  }
});

app.post('/api/studio/generate-cover', requireAuth, async (req, res) => {
  const userId = req.authUser?.id || 'demo-creator';
  let charged = null;
  try {
    charged = chargeCredits({
      userId,
      actionType: 'smart_cover',
      note: `Smart Cover (${String(req.body?.styleId || 'default')})`
    });
  } catch (err) {
    return res.status(err.statusCode || 402).json({
      error: err.message,
      requiredCredits: err.requiredCredits,
      balanceCredits: err.balanceCredits
    });
  }
  try {
    const { styleId, userPrompt, aspectRatio = '16:9', reserveEqualizerSpace = true } = req.body || {};
    const result = await generateStudioCover({
      styleId,
      userPrompt,
      aspectRatio,
      reserveEqualizerSpace,
      uploadsRoot: UPLOADS_DIR
    });
    res.json({ ...result, creditsCharged: charged.chargedCredits, balanceAfter: charged.balanceAfter });
  } catch (err) {
    if (charged?.chargedCredits) {
      refundCredits({ userId, credits: charged.chargedCredits, reason: 'Smart Cover failed — auto refund' });
    }
    res.status(500).json({ error: err?.message || 'Cover generation failed (credits refunded)' });
  }
});

app.post(
  '/api/studio/render-visualizer',
  requireAuth,
  upload.fields([
    { name: 'audio', maxCount: 1 },
    { name: 'cover', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const files = req.files || {};
      const audioFile = files.audio?.[0];
      const coverFile = files.cover?.[0];
      const {
        coverUrl = '',
        equalizerStyle = 'bottom_bars',
        equalizerColor = 'cyan',
        maxDurationSec = null
      } = req.body || {};

      if (!audioFile) {
        return res.status(400).json({ error: 'Please upload an audio track (MP3/WAV/FLAC) first.' });
      }

      let resolvedCoverPath = coverFile?.path || '';
      if (!resolvedCoverPath && coverUrl) {
        // Resolve local /uploads/... or /images/... cover URL safely
        const cleanRel = String(coverUrl).replace(/^\/+/, '');
        if (cleanRel.startsWith('uploads/')) {
          const candidate = path.resolve(UPLOADS_DIR, cleanRel.replace(/^uploads\//, ''));
          if (candidate.startsWith(path.resolve(UPLOADS_DIR)) && fs.existsSync(candidate)) {
            resolvedCoverPath = candidate;
          }
        } else if (cleanRel.startsWith('images/')) {
          const publicDir = path.resolve(__dirname, '../../client/public');
          const candidate = path.resolve(publicDir, cleanRel);
          if (candidate.startsWith(publicDir) && fs.existsSync(candidate)) {
            resolvedCoverPath = candidate;
          }
        }
      }

      if (!resolvedCoverPath || !fs.existsSync(resolvedCoverPath)) {
        return res.status(400).json({ error: 'Please upload or generate a cover image first.' });
      }

      const result = await renderBeatEqualizerVideo({
        audioPath: audioFile.path,
        coverPath: resolvedCoverPath,
        equalizerStyle,
        equalizerColor,
        uploadsRoot: UPLOADS_DIR,
        maxDurationSec: maxDurationSec ? Number(maxDurationSec) : null
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Visualizer render failed' });
    }
  }
);

app.post(
  '/api/tracks/upload',
  upload.fields([
    { name: 'media', maxCount: 1 },
    { name: 'cover', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const files = req.files || {};
      const mediaFile = files.media?.[0];
      const coverFile = files.cover?.[0];

      if (!mediaFile) {
        return res.status(400).json({ error: 'Please attach an audio (MP3/WAV/FLAC) or video (MP4/MOV) file.' });
      }
      if (coverFile) {
        const allowedImg = ['image/jpeg', 'image/png', 'image/webp'];
        if (!allowedImg.includes(coverFile.mimetype)) {
          fs.unlinkSync(coverFile.path);
          return res.status(400).json({ error: 'Cover art must be JPG, PNG, or WebP.' });
        }
        if (coverFile.size > 10 * 1024 * 1024) {
          fs.unlinkSync(coverFile.path);
          return res.status(400).json({ error: 'Cover art must be 10MB or smaller.' });
        }
      }

      const {
        title,
        artistId,
        genre = 'Pop',
        category = 'Music Video',
        releaseType = 'Single',
        language = 'English',
        explicit = 'false',
        isrc = '',
        toolUsed = 'AI Music Engine',
        humanContribution = 'Curated & Mastered by Creator',
        licensePriceUsd = '29',
        commercialRightsConfirmed = 'true',
        splitsJson = '',
        description = '',
        hashtags = '',
        lyrics = '',
        visibility = 'public',
        scheduledAt = '',
        commentsEnabled = 'true',
        identifaiAssetId = ''
      } = req.body;

      if (!title || !artistId) {
        return res.status(400).json({ error: 'Title and Artist/Persona are required.' });
      }

      const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId);
      if (!artist) return res.status(404).json({ error: 'Selected artist or persona not found.' });

      // 1. Autonomous Zero-Employee Duplicate File Blocker (SHA-256)
      const mediaSha256 = computeFileSha256(mediaFile.path);
      const duplicate = db.prepare('SELECT id, title, artist_name FROM tracks WHERE media_sha256 = ?').get(mediaSha256);
      if (duplicate) {
        fs.unlinkSync(mediaFile.path);
        if (coverFile) fs.unlinkSync(coverFile.path);
        return res.status(409).json({
          error: `Duplicate media blocked automatically: this file already exists on DomTak.ai ("${duplicate.title}" by ${duplicate.artist_name}).`
        });
      }

      // 2. Autonomous AI Content & Anti-Impersonation Check
      const aiVerdict = await aiModerateSubmission({
        title,
        text: `${humanContribution} ${toolUsed}`,
        artistType: artist.account_type
      });
      if (!aiVerdict.approved) {
        fs.unlinkSync(mediaFile.path);
        if (coverFile) fs.unlinkSync(coverFile.path);
        return res.status(422).json({ error: aiVerdict.reason });
      }

      // Validate optional Royalty Splits JSON
      let parsedSplits = [];
      if (splitsJson) {
        try {
          parsedSplits = JSON.parse(splitsJson);
          if (Array.isArray(parsedSplits) && parsedSplits.length > 0) {
            const total = parsedSplits.reduce((s, item) => s + Number(item.sharePercent || 0), 0);
            if (Math.round(total) !== 100) {
              return res.status(400).json({ error: `Royalty splits must total 100% (currently ${total}%).` });
            }
          }
        } catch {
          return res.status(400).json({ error: 'Invalid royalty splits format.' });
        }
      }

      const isVideo = mediaFile.mimetype.startsWith('video/');
      let audioUrl = '';
      let videoUrl = null;
      let hlsUrl = null;
      let durationSec = 30;

      if (isVideo) {
        const videoFilename = mediaFile.filename;
        const videoSlug = path.parse(videoFilename).name;
        const videoPath = path.join(VIDEO_DIR, videoFilename);
        const extractedAudioName = `${videoSlug}-audio.mp3`;
        const extractedAudioPath = path.join(AUDIO_DIR, extractedAudioName);
        const hlsOutDir = path.join(HLS_DIR, videoSlug);

        // Extract Car-Mode MP3 + Generate Real GCP CPU HLS Adaptive Bitrate (4K HDR10 / 1080p / 720p / 480p / 360p) -> Cloudflare R2
        const [, hlsResult] = await Promise.all([
          extractAudioFromVideo(videoPath, extractedAudioPath),
          transcodeAndPublishHlsToEdge(videoPath, hlsOutDir, videoSlug)
        ]);
        durationSec = await getDurationSec(videoPath);
        const edgeVideoUrl = await uploadToEdgeStorage(videoPath, `video/${videoFilename}`, 'video/mp4').catch(() => null);
        const edgeAudioUrl = await uploadToEdgeStorage(extractedAudioPath, `audio/${extractedAudioName}`, 'audio/mpeg').catch(() => null);
        videoUrl = edgeVideoUrl || `/api/stream/video/${videoFilename}`;
        hlsUrl = hlsResult.hlsUrl || `/api/stream/hls/${videoSlug}/master.m3u8`;
        audioUrl = edgeAudioUrl || `/api/stream/audio/${extractedAudioName}`;
      } else {
        const audioFilename = mediaFile.filename;
        durationSec = await getDurationSec(path.join(AUDIO_DIR, audioFilename));
        audioUrl = `/api/stream/audio/${audioFilename}`;
      }

      const gradients = [
        'from-violet-600 via-fuchsia-600 to-cyan-500',
        'from-amber-500 via-orange-600 to-rose-600',
        'from-emerald-500 via-teal-600 to-sky-600',
        'from-blue-600 via-indigo-700 to-purple-600'
      ];
      const count = db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c;
      const coverGradient = gradients[count % gradients.length];
      const coverUrl = coverFile ? `/api/stream/cover/${coverFile.filename}` : null;
      const now = new Date().toISOString();

      const releaseId = `rel-${uuidv4().slice(0, 8)}`;
      const trackId = `track-${uuidv4().slice(0, 8)}`;
      // ISRC is strictly OPTIONAL per creator choice:
      // - isrcMode === 'none' -> '' (IDENTAY.com certification only, does NOT consume a QTB2A sequence number!)
      // - isrcMode === 'custom' -> validates strict ISO 3901 (CC-XXX-YY-NNNNN or 12 alphanumeric chars)
      // - isrcMode === 'auto_domtak' -> allocates next monotonic official QT-B2A-YY-NNNNN from isrc_sequences
      const rawIsrcMode = String(req.body.isrcMode || (String(isrc || '').trim() ? 'custom' : 'none')).trim();
      let finalIsrc = '';
      if (rawIsrcMode === 'custom') {
        const cleaned = String(isrc || '').trim().toUpperCase().replace(/\s+/g, '');
        const compact = cleaned.replace(/-/g, '');
        if (!/^[A-Z]{2}[A-Z0-9]{3}[0-9]{2}[0-9]{5}$/.test(compact)) {
          return res.status(400).json({
            error: 'Invalid ISRC format. Global ISO 3901 standard requires 12 characters: CC-XXX-YY-NNNNN (e.g. QT-B2A-26-00001).'
          });
        }
        finalIsrc = `${compact.slice(0, 2)}-${compact.slice(2, 5)}-${compact.slice(5, 7)}-${compact.slice(7, 12)}`;
      } else if (rawIsrcMode === 'auto_domtak') {
        const isrcCountry = (getDecryptedSecret('ISRC_COUNTRY_CODE') || process.env.ISRC_COUNTRY_CODE || 'QT').toUpperCase().slice(0, 2);
        const isrcReg = (getDecryptedSecret('ISRC_REGISTRANT_CODE') || process.env.ISRC_REGISTRANT_CODE || 'B2A').toUpperCase().slice(0, 3);
        const yy = String(new Date().getFullYear()).slice(-2);
        db.prepare('INSERT OR IGNORE INTO isrc_sequences (year_two, last_seq) VALUES (?, 0)').run(yy);
        db.prepare('UPDATE isrc_sequences SET last_seq = last_seq + 1 WHERE year_two = ?').run(yy);
        const nextSeq = db.prepare('SELECT last_seq FROM isrc_sequences WHERE year_two = ?').get(yy).last_seq;
        const seqNum = String(nextSeq).padStart(5, '0');
        finalIsrc = `${isrcCountry}-${isrcReg}-${yy}-${seqNum}`;
      }

      // Create Release record
      db.prepare(`
        INSERT INTO releases (id, artist_id, title, release_type, cover_url, cover_gradient, upc_code, copyright_line, genre, language, release_date, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        releaseId,
        artist.id,
        title.trim(),
        releaseType,
        coverUrl,
        coverGradient,
        `DT-UPC-26-${uuidv4().slice(0, 4).toUpperCase()}`,
        `℗ ${new Date().getFullYear()} ${artist.name}`,
        genre,
        language,
        now.slice(0, 10),
        now
      );

      // Create Track record (with SHA-256 fingerprint, Album link, Track #, Category, Hashtags, Visibility, Comments & IDENTAY.com ID)
      const cleanVisibility = ['public', 'unlisted', 'private', 'scheduled'].includes(visibility) ? visibility : 'public';
      const cleanAlbumId = String(req.body.albumId || '').trim() || null;
      let resolvedTrackNumber = Number(req.body.trackNumber || 0) || 1;
      if (cleanAlbumId && !Number(req.body.trackNumber)) {
        const maxRow = db
          .prepare('SELECT COALESCE(MAX(track_number), 0) AS m FROM tracks WHERE album_id = ?')
          .get(cleanAlbumId);
        resolvedTrackNumber = (maxRow?.m || 0) + 1;
      }

      db.prepare(`
        INSERT INTO tracks (
          id, release_id, artist_id, artist_name, title, genre, category, release_type, language, explicit, isrc, media_sha256,
          duration_sec, audio_url, video_url, hls_url, has_video, cover_url, cover_gradient, plays_count, likes_count,
          is_ai_generated, tool_used, human_contribution, commercial_rights_confirmed, originality_check_passed,
          license_price_usd, description, hashtags, lyrics, visibility, scheduled_at, comments_enabled, identifai_asset_id, album_id, track_number, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        trackId,
        releaseId,
        artist.id,
        artist.name,
        title.trim(),
        genre,
        category,
        releaseType,
        language,
        explicit === 'true' ? 1 : 0,
        finalIsrc,
        mediaSha256,
        durationSec,
        audioUrl,
        videoUrl,
        hlsUrl,
        isVideo ? 1 : 0,
        coverUrl,
        coverGradient,
        toolUsed,
        humanContribution,
        commercialRightsConfirmed === 'true' ? 1 : 0,
        Math.max(5, Number(licensePriceUsd) || 29),
        String(description || '').trim(),
        String(hashtags || '').trim(),
        String(lyrics || '').trim(),
        cleanVisibility,
        cleanVisibility === 'scheduled' && scheduledAt ? String(scheduledAt).trim() : null,
        commentsEnabled === 'false' || commentsEnabled === false ? 0 : 1,
        String(identifaiAssetId || '').trim() || null,
        cleanAlbumId,
        resolvedTrackNumber,
        now
      );

      // Insert Creative Credits (Lyricist, Composer, Producer/Arranger, AI Creative Director) into track_credits table
      if (req.body.creditsJson) {
        try {
          const parsedCredits = JSON.parse(String(req.body.creditsJson));
          if (Array.isArray(parsedCredits)) {
            const creditInsert = db.prepare(
              'INSERT INTO track_credits (id, track_id, role, person_name, contribution_note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
            );
            for (const c of parsedCredits) {
              const pName = String(c?.personName || '').trim();
              const role = String(c?.role || '').trim();
              if (pName && role) {
                creditInsert.run(
                  `cred-${uuidv4().slice(0, 8)}`,
                  trackId,
                  role,
                  pName,
                  String(c?.note || '').trim(),
                  now
                );
              }
            }
          }
        } catch {}
      }

      // Insert Royalty Splits (default 100% to artist if not provided)
      const splitInsert = db.prepare(`
        INSERT INTO royalty_splits (id, track_id, recipient_name, recipient_email, role_label, share_percent, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      if (parsedSplits.length > 0) {
        for (const s of parsedSplits) {
          splitInsert.run(
            `sp-${uuidv4().slice(0, 8)}`,
            trackId,
            String(s.recipientName || artist.name).trim(),
            s.recipientEmail ? String(s.recipientEmail).trim() : null,
            String(s.roleLabel || 'Collaborator').trim(),
            Number(s.sharePercent),
            now
          );
        }
      } else {
        splitInsert.run(`sp-${uuidv4().slice(0, 8)}`, trackId, artist.name, null, 'Primary Rights Holder', 100, now);
      }

      const createdRow = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId);
      const splits = db.prepare('SELECT * FROM royalty_splits WHERE track_id = ?').all(trackId);

      res.status(201).json({
        track: mapTrackRow(createdRow, splits),
        carModeOptimized: true,
        message: isVideo
          ? 'Full video + Cover Art + Royalty Splits published & Car-Mode audio extracted!'
          : 'Audio release + Cover Art + Royalty Splits published to DomTak.ai!'
      });
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({ error: 'Failed to process uploaded media file.' });
    }
  }
);

app.post('/api/tracks/:id/play', (req, res) => {
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  const mode = ['audio', 'video', 'car_mode'].includes(req.body?.mode) ? req.body.mode : 'audio';
  const listenerName = user?.display_name || req.body?.listenerName || 'Guest Listener';
  const country = user?.country || req.body?.country || 'Saudi Arabia';
  const royaltyIncrement = user?.subscription_tier === 'domtak_plus' || user?.subscription_tier === 'domtak_full' ? 0.025 : 0.01;

  db.prepare('UPDATE tracks SET plays_count = plays_count + 1 WHERE id = ?').run(track.id);
  db.prepare('UPDATE artists SET royalty_balance_usd = royalty_balance_usd + ? WHERE id = ?').run(
    royaltyIncrement,
    track.artist_id
  );
  db.prepare(
    'INSERT INTO play_events (id, track_id, user_id, listener_name, country, mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(`pe-${uuidv4().slice(0, 8)}`, track.id, user?.id || null, listenerName, country, mode, new Date().toISOString());

  const updated = db.prepare('SELECT plays_count FROM tracks WHERE id = ?').get(track.id);
  res.json({ plays: updated.plays_count });
});

app.post('/api/tracks/:id/like', (req, res) => {
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  if (user) {
    const exists = db.prepare('SELECT 1 FROM track_likes WHERE user_id = ? AND track_id = ?').get(user.id, track.id);
    if (exists) {
      db.prepare('DELETE FROM track_likes WHERE user_id = ? AND track_id = ?').run(user.id, track.id);
      db.prepare('UPDATE tracks SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(track.id);
    } else {
      db.prepare('INSERT INTO track_likes (user_id, track_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        track.id,
        new Date().toISOString()
      );
      db.prepare('UPDATE tracks SET likes_count = likes_count + 1 WHERE id = ?').run(track.id);
    }
  } else {
    db.prepare('UPDATE tracks SET likes_count = likes_count + 1 WHERE id = ?').run(track.id);
  }

  const updated = db.prepare('SELECT likes_count FROM tracks WHERE id = ?').get(track.id);
  res.json({ likes: updated.likes_count });
});

// --- AUTH GUARD MIDDLEWARE (Security Lock for Creator, Studio & Admin Routes) ---
function requireAuth(req, res, next) {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  req.authUser = user;
  next();
}

function requireAdmin(req, res, next) {
  const user = getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  req.authUser = user;
  next();
}

// --- CONTENT MANAGER: EDIT & DELETE TRACK ---
app.patch('/api/tracks/:id', requireAuth, (req, res) => {
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const {
    title,
    description,
    hashtags,
    lyrics,
    visibility,
    scheduledAt,
    commentsEnabled,
    isMadeForKids,
    licensePriceUsd,
    identifaiAssetId
  } = req.body || {};

  const nextVisibility =
    visibility && ['public', 'unlisted', 'private', 'scheduled'].includes(visibility)
      ? visibility
      : track.visibility || 'public';
  const nextKids = isMadeForKids !== undefined ? (isMadeForKids ? 1 : 0) : (track.is_made_for_kids || 0);
  // U.S. COPPA enforcement: Made-for-Kids releases automatically disable comments
  const nextComments = nextKids ? 0 : (commentsEnabled !== undefined ? (commentsEnabled ? 1 : 0) : (track.comments_enabled ?? 1));

  db.prepare(`
    UPDATE tracks
    SET title = ?, description = ?, hashtags = ?, lyrics = ?, visibility = ?, scheduled_at = ?,
        comments_enabled = ?, is_made_for_kids = ?, license_price_usd = ?, identifai_asset_id = ?
    WHERE id = ?
  `).run(
    title !== undefined ? String(title).trim() || track.title : track.title,
    description !== undefined ? String(description).trim() : track.description || '',
    hashtags !== undefined ? String(hashtags).trim() : track.hashtags || '',
    lyrics !== undefined ? String(lyrics).trim() : track.lyrics || '',
    nextVisibility,
    nextVisibility === 'scheduled' ? (scheduledAt || track.scheduled_at || null) : null,
    nextComments,
    nextKids,
    licensePriceUsd !== undefined ? Math.max(5, Number(licensePriceUsd) || 29) : track.license_price_usd,
    identifaiAssetId !== undefined ? String(identifaiAssetId).trim() || null : track.identifai_asset_id || null,
    track.id
  );

  const updated = db.prepare('SELECT * FROM tracks WHERE id = ?').get(track.id);
  const splits = db.prepare('SELECT * FROM royalty_splits WHERE track_id = ?').all(track.id);
  res.json({ ok: true, track: mapTrackRow(updated, splits) });
});

app.delete('/api/tracks/:id', requireAuth, (req, res) => {
  const track = db.prepare('SELECT id FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });
  db.prepare('DELETE FROM comments WHERE track_id = ?').run(track.id);
  db.prepare('DELETE FROM royalty_splits WHERE track_id = ?').run(track.id);
  db.prepare('DELETE FROM tracks WHERE id = ?').run(track.id);
  res.json({ ok: true, id: track.id });
});

// --- COMMENTS (Threaded Community Comments on Both Audio & Video) ---
function mapCommentRow(c) {
  return {
    id: c.id,
    trackId: c.track_id,
    trackTitle: c.track_title || undefined,
    trackHasVideo: c.track_has_video !== undefined ? Boolean(c.track_has_video) : undefined,
    artistId: c.artist_id || undefined,
    parentId: c.parent_id || null,
    authorName: c.author_name,
    body: c.body,
    timestampSec: c.timestamp_sec || 0,
    isPinned: Boolean(c.is_pinned),
    isCreatorReply: Boolean(c.is_creator_reply),
    isHidden: Boolean(c.is_hidden),
    createdAt: c.created_at
  };
}

app.get('/api/tracks/:id/comments', (req, res) => {
  const track = db.prepare('SELECT id, comments_enabled FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });
  if (track.comments_enabled === 0) {
    return res.json({ commentsEnabled: false, comments: [] });
  }
  const rows = db
    .prepare('SELECT * FROM comments WHERE track_id = ? AND (is_hidden = 0 OR is_hidden IS NULL) ORDER BY is_pinned DESC, created_at DESC')
    .all(req.params.id);
  res.json({
    commentsEnabled: true,
    comments: rows.map(mapCommentRow)
  });
});

app.post('/api/tracks/:id/comments', async (req, res) => {
  const track = db.prepare('SELECT id, artist_id, comments_enabled FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });
  if (track.comments_enabled === 0) {
    return res.status(403).json({ error: 'Comments are disabled by the creator for this release.' });
  }

  const user = getAuthUser(req);
  const { body, authorName, timestampSec = 0, parentId = null } = req.body;
  if (!body || !String(body).trim()) return res.status(400).json({ error: 'Comment text is required.' });

  const verdict = await aiModerateSubmission({ text: String(body) });
  if (!verdict.approved) return res.status(422).json({ error: verdict.reason });

  const id = `cmt-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const finalAuthor = user?.display_name || authorName?.trim() || 'Listener';
  const isCreatorReply = user && (user.role === 'artist' || user.role === 'label') ? 1 : 0;

  db.prepare(`
    INSERT INTO comments (id, track_id, user_id, parent_id, author_name, body, timestamp_sec, is_pinned, is_creator_reply, is_hidden, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?)
  `).run(id, track.id, user?.id || null, parentId || null, finalAuthor, String(body).trim(), Math.max(0, Number(timestampSec) || 0), isCreatorReply, now);

  const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
  res.status(201).json({ comment: mapCommentRow(row) });
});

// --- CREATOR STUDIO COMMENTS MODERATION & REPLIES ---
app.get('/api/creator/comments', (req, res) => {
  const artistId = String(req.query.artistId || '').trim();
  const rows = artistId
    ? db.prepare(`
        SELECT c.*, t.title AS track_title, t.has_video AS track_has_video, t.artist_id AS artist_id
        FROM comments c
        JOIN tracks t ON t.id = c.track_id
        WHERE t.artist_id = ?
        ORDER BY c.is_pinned DESC, c.created_at DESC
        LIMIT 200
      `).all(artistId)
    : db.prepare(`
        SELECT c.*, t.title AS track_title, t.has_video AS track_has_video, t.artist_id AS artist_id
        FROM comments c
        JOIN tracks t ON t.id = c.track_id
        ORDER BY c.is_pinned DESC, c.created_at DESC
        LIMIT 200
      `).all();
  res.json({ ok: true, comments: rows.map(mapCommentRow) });
});

app.post('/api/creator/comments/:id/reply', (req, res) => {
  const parent = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);
  if (!parent) return res.status(404).json({ error: 'Parent comment not found' });
  const { body, authorName } = req.body || {};
  if (!body || !String(body).trim()) return res.status(400).json({ error: 'Reply text is required.' });

  const user = getAuthUser(req);
  const track = db.prepare('SELECT artist_name FROM tracks WHERE id = ?').get(parent.track_id);
  const replyAuthor = String(authorName || user?.display_name || track?.artist_name || 'Creator').trim();
  const id = `cmt-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO comments (id, track_id, user_id, parent_id, author_name, body, timestamp_sec, is_pinned, is_creator_reply, is_hidden, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, 1, 0, ?)
  `).run(id, parent.track_id, user?.id || null, parent.parent_id || parent.id, replyAuthor, String(body).trim(), now);

  const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
  res.status(201).json({ ok: true, reply: mapCommentRow(row) });
});

app.patch('/api/creator/comments/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Comment not found' });
  const { isPinned, isHidden } = req.body || {};
  db.prepare('UPDATE comments SET is_pinned = ?, is_hidden = ? WHERE id = ?').run(
    isPinned !== undefined ? (isPinned ? 1 : 0) : row.is_pinned || 0,
    isHidden !== undefined ? (isHidden ? 1 : 0) : row.is_hidden || 0,
    row.id
  );
  const updated = db.prepare('SELECT * FROM comments WHERE id = ?').get(row.id);
  res.json({ ok: true, comment: mapCommentRow(updated) });
});

app.delete('/api/creator/comments/:id', (req, res) => {
  db.prepare('DELETE FROM comments WHERE id = ? OR parent_id = ?').run(req.params.id, req.params.id);
  res.json({ ok: true });
});

// --- CREATOR EXTERNAL PUBLISHING & SOCIAL MANAGEMENT API (v1 — Global Publishing Partners Ready) ---
app.get('/api/creator/api-keys', (req, res) => {
  const artistId = String(req.query.artistId || '').trim();
  const rows = artistId
    ? db.prepare('SELECT * FROM creator_api_keys WHERE artist_id = ? ORDER BY created_at DESC').all(artistId)
    : db.prepare('SELECT * FROM creator_api_keys ORDER BY created_at DESC LIMIT 50').all();
  res.json({
    ok: true,
    keys: rows.map((k) => ({
      id: k.id,
      artistId: k.artist_id,
      label: k.label,
      apiKey: k.api_key,
      scopes: k.scopes.split(','),
      webhookUrl: k.webhook_url || null,
      lastUsedAt: k.last_used_at || null,
      createdAt: k.created_at
    }))
  });
});

app.post('/api/creator/api-keys', requireAuth, (req, res) => {
  const { artistId, label = 'Publishing Partner Key', webhookUrl = '' } = req.body || {};
  if (!artistId) return res.status(400).json({ error: 'artistId is required' });
  const id = `ckey-${uuidv4().slice(0, 8)}`;
  const apiKey = `dtk_live_${uuidv4().replace(/-/g, '')}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO creator_api_keys (id, artist_id, label, api_key, scopes, webhook_url, created_at)
    VALUES (?, ?, ?, ?, 'content:read,content:write,comments:read,comments:reply', ?, ?)
  `).run(id, artistId, String(label).trim(), apiKey, String(webhookUrl).trim() || null, now);
  res.status(201).json({
    ok: true,
    key: { id, artistId, label: String(label).trim(), apiKey, webhookUrl: String(webhookUrl).trim() || null, createdAt: now }
  });
});

app.delete('/api/creator/api-keys/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM creator_api_keys WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

function requireCreatorApiKey(req, res, next) {
  const rawKey = String(req.headers['x-domtak-api-key'] || '').trim();
  if (!rawKey) return res.status(401).json({ error: 'Missing X-DomTak-API-Key header.' });
  const keyRow = db.prepare('SELECT * FROM creator_api_keys WHERE api_key = ?').get(rawKey);
  if (!keyRow) return res.status(403).json({ error: 'Invalid DomTak Creator API key.' });
  db.prepare('UPDATE creator_api_keys SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), keyRow.id);
  req.creatorApiKey = keyRow;
  next();
}

app.get('/api/v1/creator/content', requireCreatorApiKey, (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.creatorApiKey.artist_id);
  const rows =
    artist?.account_type === 'ai_label'
      ? db.prepare(`
          SELECT * FROM tracks
          WHERE artist_id = ? OR artist_id IN (SELECT id FROM artists WHERE label_id = ?)
          ORDER BY created_at DESC
        `).all(artist.id, artist.id)
      : db.prepare('SELECT * FROM tracks WHERE artist_id = ? ORDER BY created_at DESC').all(req.creatorApiKey.artist_id);
  res.json({ ok: true, count: rows.length, content: rows.map((r) => mapTrackRow(r)) });
});

app.patch('/api/v1/creator/content/:id', requireCreatorApiKey, (req, res) => {
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Content not found' });
  const { title, description, hashtags, lyrics, visibility, scheduledAt, commentsEnabled } = req.body || {};
  db.prepare(`
    UPDATE tracks
    SET title = ?, description = ?, hashtags = ?, lyrics = ?, visibility = ?, scheduled_at = ?, comments_enabled = ?
    WHERE id = ?
  `).run(
    title !== undefined ? String(title).trim() : track.title,
    description !== undefined ? String(description).trim() : track.description || '',
    hashtags !== undefined ? String(hashtags).trim() : track.hashtags || '',
    lyrics !== undefined ? String(lyrics).trim() : track.lyrics || '',
    visibility || track.visibility || 'public',
    scheduledAt !== undefined ? scheduledAt : track.scheduled_at,
    commentsEnabled !== undefined ? (commentsEnabled ? 1 : 0) : (track.comments_enabled ?? 1),
    track.id
  );
  res.json({ ok: true, content: mapTrackRow(db.prepare('SELECT * FROM tracks WHERE id = ?').get(track.id)) });
});

app.delete('/api/v1/creator/content/:id', requireCreatorApiKey, (req, res) => {
  db.prepare('DELETE FROM comments WHERE track_id = ?').run(req.params.id);
  db.prepare('DELETE FROM tracks WHERE id = ?').run(req.params.id);
  res.json({ ok: true, deletedId: req.params.id });
});

app.get('/api/v1/creator/comments', requireCreatorApiKey, (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.creatorApiKey.artist_id);
  const rows =
    artist?.account_type === 'ai_label'
      ? db.prepare(`
          SELECT c.*, t.title AS track_title, t.has_video AS track_has_video, t.artist_id AS artist_id
          FROM comments c
          JOIN tracks t ON t.id = c.track_id
          WHERE t.artist_id = ? OR t.artist_id IN (SELECT id FROM artists WHERE label_id = ?)
          ORDER BY c.is_pinned DESC, c.created_at DESC
          LIMIT 200
        `).all(artist.id, artist.id)
      : db.prepare(`
          SELECT c.*, t.title AS track_title, t.has_video AS track_has_video, t.artist_id AS artist_id
          FROM comments c
          JOIN tracks t ON t.id = c.track_id
          WHERE t.artist_id = ?
          ORDER BY c.is_pinned DESC, c.created_at DESC
          LIMIT 200
        `).all(req.creatorApiKey.artist_id);
  res.json({ ok: true, count: rows.length, comments: rows.map(mapCommentRow) });
});

app.post('/api/v1/creator/comments/:id/reply', requireCreatorApiKey, (req, res) => {
  const parent = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);
  if (!parent) return res.status(404).json({ error: 'Comment not found' });
  const { body, authorName } = req.body || {};
  if (!body || !String(body).trim()) return res.status(400).json({ error: 'Reply body is required.' });
  const artist = db.prepare('SELECT name FROM artists WHERE id = ?').get(req.creatorApiKey.artist_id);
  const id = `cmt-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO comments (id, track_id, user_id, parent_id, author_name, body, timestamp_sec, is_pinned, is_creator_reply, is_hidden, created_at)
    VALUES (?, ?, NULL, ?, ?, ?, 0, 0, 1, 0, ?)
  `).run(id, parent.track_id, parent.parent_id || parent.id, String(authorName || artist?.name || 'Creator').trim(), String(body).trim(), now);
  res.status(201).json({ ok: true, reply: mapCommentRow(db.prepare('SELECT * FROM comments WHERE id = ?').get(id)) });
});

app.patch('/api/v1/creator/comments/:id', requireCreatorApiKey, (req, res) => {
  const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Comment not found' });
  const { isPinned, isHidden } = req.body || {};
  db.prepare('UPDATE comments SET is_pinned = ?, is_hidden = ? WHERE id = ?').run(
    isPinned !== undefined ? (isPinned ? 1 : 0) : row.is_pinned || 0,
    isHidden !== undefined ? (isHidden ? 1 : 0) : row.is_hidden || 0,
    row.id
  );
  res.json({ ok: true, comment: mapCommentRow(db.prepare('SELECT * FROM comments WHERE id = ?').get(row.id)) });
});

// --- CHANNEL CUSTOMIZATION (Bio, Genre, Social Links, Trailer) ---
app.patch('/api/artists/:id/profile', requireAuth, (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist or Studio not found' });

  const { name, bio, genre, creatorCategory, socialLinks, trailerUrl } = req.body || {};
  let nextLinks = artist.social_links_json || '{}';
  if (socialLinks && typeof socialLinks === 'object') {
    nextLinks = JSON.stringify(socialLinks);
  }

  db.prepare(`
    UPDATE artists
    SET name = ?, bio = ?, genre = ?, creator_category = ?, social_links_json = ?, trailer_url = ?
    WHERE id = ?
  `).run(
    name !== undefined ? String(name).trim() || artist.name : artist.name,
    bio !== undefined ? String(bio).trim() : artist.bio || '',
    genre !== undefined ? String(genre).trim() || artist.genre : artist.genre,
    creatorCategory && ['singer', 'comedian', 'influencer', 'studio'].includes(creatorCategory)
      ? creatorCategory
      : artist.creator_category || 'singer',
    nextLinks,
    trailerUrl !== undefined ? String(trailerUrl).trim() || null : artist.trailer_url || null,
    artist.id
  );

  const updated = db.prepare('SELECT * FROM artists WHERE id = ?').get(artist.id);
  res.json({ ok: true, artist: mapArtistRow(updated) });
});

// --- STUDIO TEAM & ROLES (Owner / Editor / Finance) ---
app.get('/api/studio/team', (req, res) => {
  const studioId = String(req.query.studioId || '').trim();
  const rows = studioId
    ? db.prepare('SELECT * FROM studio_team_members WHERE studio_id = ? ORDER BY created_at DESC').all(studioId)
    : db.prepare('SELECT * FROM studio_team_members ORDER BY created_at DESC LIMIT 50').all();
  res.json({
    ok: true,
    members: rows.map((m) => ({
      id: m.id,
      studioId: m.studio_id,
      memberName: m.member_name,
      memberEmail: m.member_email,
      role: m.role,
      status: m.status,
      createdAt: m.created_at
    }))
  });
});

app.post('/api/studio/team', requireAuth, (req, res) => {
  const { studioId, memberName, memberEmail, role = 'editor' } = req.body || {};
  if (!studioId || !memberName || !memberEmail) {
    return res.status(400).json({ error: 'studioId, memberName, and memberEmail are required.' });
  }
  const cleanRole = ['owner', 'editor', 'finance'].includes(role) ? role : 'editor';
  const id = `team-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO studio_team_members (id, studio_id, member_name, member_email, role, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?)
  `).run(id, studioId, String(memberName).trim(), String(memberEmail).trim().toLowerCase(), cleanRole, now);
  res.status(201).json({
    ok: true,
    member: {
      id,
      studioId,
      memberName: String(memberName).trim(),
      memberEmail: String(memberEmail).trim().toLowerCase(),
      role: cleanRole,
      status: 'active',
      createdAt: now
    }
  });
});

app.delete('/api/studio/team/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM studio_team_members WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// --- CREATOR EARNINGS STATEMENT EXPORT (CSV) ---
app.get('/api/creator/earnings/csv', (req, res) => {
  const tokenFromQuery = String(req.query.token || '').trim();
  const user = getAuthUser(req) || (tokenFromQuery ? getAuthUser({ headers: { authorization: `Bearer ${tokenFromQuery}` } }) : null);
  if (!user) return res.status(401).json({ error: 'Authentication required to export earnings statement.' });
  const rows = db.prepare(`
    SELECT id, type, track_title, buyer_name, amount_usd, creator_share_usd, created_at
    FROM transactions
    ORDER BY created_at DESC
    LIMIT 500
  `).all();
  const header = 'TransactionID,Type,ReleaseTitle,SupporterOrBuyer,GrossUSD,CreatorShareUSD,Date';
  const lines = rows.map((r) =>
    [
      r.id,
      r.type,
      `"${String(r.track_title || '').replace(/"/g, '""')}"`,
      `"${String(r.buyer_name || '').replace(/"/g, '""')}"`,
      Number(r.amount_usd || 0).toFixed(2),
      Number(r.creator_share_usd || 0).toFixed(2),
      r.created_at
    ].join(',')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="domtak-creator-earnings.csv"');
  res.send([header, ...lines].join('\n'));
});

// --- PRAYER MODE API (Real Prayer Times by Country / City / IP via AlAdhan API) ---
const prayerCache = new Map();
const COUNTRY_DEFAULT_CITY = {
  'Saudi Arabia': { city: 'Riyadh', country: 'Saudi Arabia', method: 4 },
  'السعودية': { city: 'Riyadh', country: 'Saudi Arabia', method: 4 },
  'United Arab Emirates': { city: 'Dubai', country: 'United Arab Emirates', method: 16 },
  'الإمارات': { city: 'Dubai', country: 'United Arab Emirates', method: 16 },
  'Jordan': { city: 'Amman', country: 'Jordan', method: 23 },
  'الأردن': { city: 'Amman', country: 'Jordan', method: 23 },
  'Egypt': { city: 'Cairo', country: 'Egypt', method: 5 },
  'مصر': { city: 'Cairo', country: 'Egypt', method: 5 },
  'Qatar': { city: 'Doha', country: 'Qatar', method: 10 },
  'قطر': { city: 'Doha', country: 'Qatar', method: 10 },
  'Kuwait': { city: 'Kuwait City', country: 'Kuwait', method: 9 },
  'الكويت': { city: 'Kuwait City', country: 'Kuwait', method: 9 },
  'Morocco': { city: 'Casablanca', country: 'Morocco', method: 3 },
  'United Kingdom': { city: 'London', country: 'United Kingdom', method: 3 },
  'United States': { city: 'New York', country: 'United States', method: 2 }
};

app.get('/api/prayer-times', async (req, res) => {
  try {
    let country = String(req.query.country || '').trim();
    let city = String(req.query.city || '').trim();

    if (!country && !city) {
      // Detect country/city from client IP (falls back cleanly on localhost)
      try {
        const ipResp = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(2500) });
        if (ipResp.ok) {
          const geo = await ipResp.json();
          if (geo?.country_name) country = geo.country_name;
          if (geo?.city) city = geo.city;
        }
      } catch { /* fallback below */ }
    }

    const mapped = COUNTRY_DEFAULT_CITY[country] || {
      city: city || 'Amman',
      country: country || 'Jordan',
      method: 4
    };
    const finalCity = city || mapped.city;
    const finalCountry = mapped.country;
    const todayKey = `${finalCountry}:${finalCity}:${new Date().toISOString().slice(0, 10)}`;

    if (prayerCache.has(todayKey)) {
      return res.json(prayerCache.get(todayKey));
    }

    const url = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(finalCity)}&country=${encodeURIComponent(finalCountry)}&method=${mapped.method}`;
    const apiRes = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!apiRes.ok) throw new Error(`AlAdhan ${apiRes.status}`);
    const data = await apiRes.json();
    const t = data?.data?.timings || {};

    const payload = {
      ok: true,
      city: finalCity,
      country: finalCountry,
      date: data?.data?.date?.readable || new Date().toISOString().slice(0, 10),
      source: 'aladhan.com',
      timings: {
        Fajr: String(t.Fajr || '05:00').slice(0, 5),
        Dhuhr: String(t.Dhuhr || '12:20').slice(0, 5),
        Asr: String(t.Asr || '15:35').slice(0, 5),
        Maghrib: String(t.Maghrib || '18:05').slice(0, 5),
        Isha: String(t.Isha || '19:30').slice(0, 5)
      }
    };
    prayerCache.set(todayKey, payload);
    res.json(payload);
  } catch {
    res.json({
      ok: true,
      city: String(req.query.city || 'Amman'),
      country: String(req.query.country || 'Jordan'),
      date: new Date().toISOString().slice(0, 10),
      source: 'fallback',
      timings: {
        Fajr: '05:05',
        Dhuhr: '12:20',
        Asr: '15:35',
        Maghrib: '18:05',
        Isha: '19:30'
      }
    });
  }
});

// --- RESEND EMAIL (DOMTAK-ONLY SEND, RECEIVE & REPLY) ---
app.post('/api/webhooks/resend/inbound', async (req, res) => {
  try {
    const result = await processResendInboundWebhook(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Inbound webhook error' });
  }
});

app.get('/api/admin/emails', requireAdmin, async (_req, res) => {
  await syncResendInbox();
  const cfg = getResendConfig();
  const rows = db.prepare('SELECT * FROM platform_emails ORDER BY created_at DESC LIMIT 200').all();
  res.json({
    ok: true,
    configured: cfg.configured,
    fromEmail: cfg.fromEmail,
    allowedEmails: cfg.allowedRaw,
    emails: rows.map((e) => ({
      id: e.id,
      direction: e.direction,
      fromEmail: e.from_email,
      toEmail: e.to_email,
      subject: e.subject,
      bodyText: e.body_text,
      bodyHtml: e.body_html,
      resendEmailId: e.resend_email_id,
      inReplyTo: e.in_reply_to,
      status: e.status,
      createdAt: e.created_at
    }))
  });
});

app.post('/api/admin/emails/send', requireAdmin, async (req, res) => {
  try {
    const { to, subject, text, html, from, inReplyTo } = req.body || {};
    if (!to || !subject) return res.status(400).json({ error: 'Recipient (to) and subject are required.' });
    const result = await sendDomTakEmail({ to, subject, text, html, from, inReplyTo });
    if (!result.ok) return res.status(400).json(result);
    res.status(201).json(result);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to send email via Resend' });
  }
});

// --- CUSTOM AI ARTIST REQUESTS ($50 Song / $100 Video Greeting / $200 Song + Music Video) ---
function mapCustomRequestRow(r) {
  return {
    id: r.id,
    artistId: r.artist_id,
    artistName: r.artist_name,
    buyerName: r.buyer_name,
    buyerEmail: r.buyer_email,
    tier: r.tier,
    amountUsd: r.amount_usd,
    recipientName: r.recipient_name,
    dedicationNotes: r.dedication_notes,
    status: r.status,
    deliveryUrl: r.delivery_url || null,
    revisionsUsed: r.revisions_used || 0,
    dueAt: r.due_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

app.get('/api/custom-requests', (req, res) => {
  const artistId = String(req.query.artistId || '').trim();
  const buyerEmail = String(req.query.buyerEmail || '').trim().toLowerCase();
  let rows = [];
  if (artistId) {
    rows = db.prepare('SELECT * FROM custom_requests WHERE artist_id = ? ORDER BY created_at DESC LIMIT 100').all(artistId);
  } else if (buyerEmail) {
    rows = db.prepare('SELECT * FROM custom_requests WHERE LOWER(buyer_email) = ? ORDER BY created_at DESC LIMIT 100').all(buyerEmail);
  } else {
    rows = db.prepare('SELECT * FROM custom_requests ORDER BY created_at DESC LIMIT 100').all();
  }
  res.json({ ok: true, requests: rows.map(mapCustomRequestRow) });
});

app.post('/api/custom-requests', async (req, res) => {
  const {
    artistId,
    buyerName,
    buyerEmail,
    tier = 'song_50',
    recipientName,
    dedicationNotes = ''
  } = req.body || {};

  if (!artistId || !buyerEmail || !recipientName) {
    return res.status(400).json({ error: 'Artist, buyer email, and recipient name are required.' });
  }
  const artist = db.prepare('SELECT id, name FROM artists WHERE id = ?').get(artistId);
  if (!artist) return res.status(404).json({ error: 'Artist not found.' });

  const verdict = await aiModerateSubmission({
    title: String(recipientName),
    text: String(dedicationNotes)
  });
  if (!verdict.approved) {
    return res.status(422).json({ error: verdict.reason });
  }

  const TIER_PRICES = { song_50: 50, video_100: 100, clip_200: 200 };
  const amountUsd = TIER_PRICES[tier] || 50;
  const id = `creq-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const dueAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO custom_requests (
      id, artist_id, artist_name, buyer_name, buyer_email, tier, amount_usd,
      recipient_name, dedication_notes, status, delivery_url, revisions_used, due_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'held', NULL, 0, ?, ?, ?)
  `).run(
    id,
    artist.id,
    artist.name,
    String(buyerName || buyerEmail.split('@')[0]).trim(),
    String(buyerEmail).trim().toLowerCase(),
    TIER_PRICES[tier] ? tier : 'song_50',
    amountUsd,
    String(recipientName).trim(),
    String(dedicationNotes).trim(),
    dueAt,
    now,
    now
  );

  const created = db.prepare('SELECT * FROM custom_requests WHERE id = ?').get(id);
  res.status(201).json({
    ok: true,
    request: mapCustomRequestRow(created),
    message: 'Payment hold placed under DomTak Payment Protection. Your card will only be charged upon delivery & approval.'
  });
});

app.patch('/api/custom-requests/:id/deliver', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM custom_requests WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Custom request not found.' });
  const deliveryUrl = String(req.body?.deliveryUrl || '').trim();
  if (!deliveryUrl) return res.status(400).json({ error: 'Delivery media URL is required.' });
  const now = new Date().toISOString();
  db.prepare("UPDATE custom_requests SET delivery_url = ?, status = 'delivered', updated_at = ? WHERE id = ?").run(
    deliveryUrl,
    now,
    row.id
  );
  res.json({ ok: true, request: mapCustomRequestRow(db.prepare('SELECT * FROM custom_requests WHERE id = ?').get(row.id)) });
});

app.patch('/api/custom-requests/:id/resolve', (req, res) => {
  const row = db.prepare('SELECT * FROM custom_requests WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Custom request not found.' });
  const action = String(req.body?.action || '').trim();
  const now = new Date().toISOString();

  if (action === 'approve') {
    if (row.status !== 'approved') {
      const creatorShare = Number((row.amount_usd * 0.6).toFixed(2));
      db.prepare("UPDATE custom_requests SET status = 'approved', updated_at = ? WHERE id = ?").run(now, row.id);
      db.prepare('UPDATE artists SET tips_balance_usd = tips_balance_usd + ? WHERE id = ?').run(creatorShare, row.artist_id);
      const txId = `tx-${uuidv4().slice(0, 8)}`;
      db.prepare(`
        INSERT INTO transactions (id, type, track_id, track_title, artist_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, created_at)
        VALUES (?, 'tip', NULL, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        txId,
        `Custom Request (${row.tier}) for ${row.recipient_name}`,
        row.artist_id,
        row.buyer_name,
        row.amount_usd,
        creatorShare,
        Number((row.amount_usd - creatorShare).toFixed(2)),
        now
      );
    }
    return res.json({ ok: true, request: mapCustomRequestRow(db.prepare('SELECT * FROM custom_requests WHERE id = ?').get(row.id)) });
  }

  if (action === 'request_revision') {
    if ((row.revisions_used || 0) >= 1) {
      return res.status(400).json({ error: 'The 1 free name/text revision has already been used for this order.' });
    }
    const notes = String(req.body?.notes || '').trim();
    const updatedNotes = notes ? `${row.dedication_notes}\n[Revision Note]: ${notes}` : row.dedication_notes;
    db.prepare(
      "UPDATE custom_requests SET status = 'revision_requested', revisions_used = revisions_used + 1, dedication_notes = ?, updated_at = ? WHERE id = ?"
    ).run(updatedNotes, now, row.id);
    return res.json({ ok: true, request: mapCustomRequestRow(db.prepare('SELECT * FROM custom_requests WHERE id = ?').get(row.id)) });
  }

  if (action === 'cancel_hold' && row.status === 'held') {
    db.prepare("UPDATE custom_requests SET status = 'expired_released', updated_at = ? WHERE id = ?").run(now, row.id);
    return res.json({ ok: true, request: mapCustomRequestRow(db.prepare('SELECT * FROM custom_requests WHERE id = ?').get(row.id)) });
  }

  res.status(400).json({ error: 'Invalid resolve action.' });
});

// --- VIRAL SHARE REACH & DEDICATION CARDS (Zero-DM Reach Booster) ---
app.post('/api/shares', (req, res) => {
  const user = getAuthUser(req);
  const {
    contentType = 'track',
    contentId,
    channel = 'whatsapp',
    dedicationFrom = '',
    dedicationMsg = ''
  } = req.body || {};
  if (!contentId) return res.status(400).json({ error: 'contentId is required.' });

  const id = `shr-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO share_events (id, content_type, content_id, sharer_user_id, channel, dedication_from, dedication_msg, clicks, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    String(contentType),
    String(contentId),
    user?.id || null,
    String(channel),
    String(dedicationFrom || '').trim().slice(0, 60),
    String(dedicationMsg || '').trim().slice(0, 180),
    now
  );

  const totalShares = db.prepare('SELECT COUNT(*) AS c FROM share_events WHERE content_id = ?').get(String(contentId))?.c || 1;
  res.status(201).json({ ok: true, shareId: id, totalShares });
});

app.get('/api/shares/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM share_events WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Share link not found.' });
  db.prepare('UPDATE share_events SET clicks = clicks + 1 WHERE id = ?').run(row.id);
  res.json({
    ok: true,
    share: {
      id: row.id,
      contentType: row.content_type,
      contentId: row.content_id,
      channel: row.channel,
      dedicationFrom: row.dedication_from,
      dedicationMsg: row.dedication_msg,
      clicks: (row.clicks || 0) + 1
    }
  });
});

// --- PLAYLISTS (For Listeners & Car Mode) ---
app.get('/api/playlists', (req, res) => {
  const user = getAuthUser(req);
  const rows = user
    ? db.prepare('SELECT * FROM playlists WHERE user_id = ? OR is_public = 1 ORDER BY created_at DESC').all(user.id)
    : db.prepare('SELECT * FROM playlists WHERE is_public = 1 ORDER BY created_at DESC').all();

  const tracksStmt = db.prepare(`
    SELECT t.* FROM playlist_tracks pt
    JOIN tracks t ON t.id = pt.track_id
    WHERE pt.playlist_id = ?
    ORDER BY pt.position ASC, pt.added_at DESC
  `);

  const playlists = rows.map((p) => ({
    id: p.id,
    userId: p.user_id,
    name: p.name,
    description: p.description,
    isPublic: Boolean(p.is_public),
    tracks: tracksStmt.all(p.id).map((t) => mapTrackRow(t)),
    createdAt: p.created_at
  }));
  res.json({ playlists });
});

app.post('/api/playlists', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in to create playlists.' });

  const { name, description = '' } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Playlist name is required.' });

  const id = `pl-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare('INSERT INTO playlists (id, user_id, name, description, is_public, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(
    id,
    user.id,
    String(name).trim(),
    String(description).trim(),
    now
  );

  res.status(201).json({ playlist: { id, userId: user.id, name: String(name).trim(), description, isPublic: true, tracks: [], createdAt: now } });
});

app.post('/api/playlists/:id/tracks', (req, res) => {
  const { trackId } = req.body;
  const pl = db.prepare('SELECT id FROM playlists WHERE id = ?').get(req.params.id);
  const tr = db.prepare('SELECT id FROM tracks WHERE id = ?').get(trackId);
  if (!pl || !tr) return res.status(404).json({ error: 'Playlist or track not found.' });

  const existing = db.prepare('SELECT 1 FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?').get(pl.id, tr.id);
  if (!existing) {
    const pos = db.prepare('SELECT COUNT(*) AS c FROM playlist_tracks WHERE playlist_id = ?').get(pl.id).c;
    db.prepare('INSERT INTO playlist_tracks (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)').run(
      pl.id,
      tr.id,
      pos,
      new Date().toISOString()
    );
  }
  res.status(201).json({ message: 'Added to playlist!' });
});

// --- ARTISTS, LABELS & FOLLOWS ---
app.get('/api/artists', (req, res) => {
  const user = getAuthUser(req);
  const rows = db.prepare('SELECT * FROM artists ORDER BY followers_count DESC').all();
  const followedSet = new Set(
    user ? db.prepare('SELECT artist_id FROM follows WHERE user_id = ?').all(user.id).map((f) => f.artist_id) : []
  );
  res.json({
    artists: rows.map((r) => ({ ...mapArtistRow(r), isFollowing: followedSet.has(r.id) }))
  });
});

app.post('/api/artists', (req, res) => {
  const user = getAuthUser(req);
  if (user && user.role === 'artist') {
    const owned = db.prepare('SELECT COUNT(*) AS cnt FROM artists WHERE owner_user_id = ?').get(user.id);
    if ((owned?.cnt || 0) >= 1) {
      return res.status(403).json({
        error: 'Standalone Creator accounts are limited to 1 Artist profile. Upgrade to a Studio account to manage multiple artists.'
      });
    }
  }
  const {
    name,
    handle,
    accountType = 'ai_persona',
    creatorCategory = 'singer',
    labelId = null,
    genre = 'Pop',
    bio = '',
    avatarUrl = null,
    bannerUrl = null,
    socialLinks = {},
    loraPath = null
  } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  const id = `${accountType === 'ai_label' ? 'label' : 'artist'}-${uuidv4().slice(0, 8)}`;
  const cleanHandle = handle?.trim() || `@${String(name).toLowerCase().replace(/[^a-z0-9]/g, '') || id.slice(-6)}`;
  const now = new Date().toISOString();
  const validCategory = ['singer', 'comedian', 'influencer', 'studio'].includes(creatorCategory)
    ? creatorCategory
    : accountType === 'ai_label' ? 'studio' : 'singer';

  // If a logged-in Label creates an artist, automatically link it to their Label Roster!
  const effectiveLabelId =
    labelId || (user?.role === 'label' && accountType !== 'ai_label' ? user.artist_id : null);

  db.prepare(`
    INSERT INTO artists (
      id, owner_user_id, name, handle, account_type, creator_category, label_id, bio,
      avatar_url, banner_url, social_links_json, lora_path, avatar_gradient,
      genre, followers_count, monthly_listeners, verification_status, external_identity_id,
      royalty_balance_usd, tips_balance_usd, licenses_balance_usd, paid_out_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'from-fuchsia-600 via-purple-600 to-indigo-600', ?, 1, 1, 'pending_link', NULL, 0, 0, 0, 0, ?)
  `).run(
    id,
    user?.id || null,
    String(name).trim(),
    cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`,
    accountType,
    validCategory,
    effectiveLabelId,
    bio.trim() || 'Original AI creator on DomTak.ai.',
    avatarUrl,
    bannerUrl,
    JSON.stringify(socialLinks || {}),
    loraPath,
    genre,
    now
  );

  const created = db.prepare('SELECT * FROM artists WHERE id = ?').get(id);
  res.status(201).json({ artist: mapArtistRow(created) });
});

app.post(
  '/api/artists/:id/branding',
  upload.fields([
    { name: 'avatar', maxCount: 1 },
    { name: 'banner', maxCount: 1 }
  ]),
  (req, res) => {
    const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
    if (!artist) return res.status(404).json({ error: 'Artist or Studio not found' });

    const avatarFile = req.files?.avatar?.[0];
    const bannerFile = req.files?.banner?.[0];
    const avatarUrl = avatarFile ? `/uploads/covers/${avatarFile.filename}` : (req.body.avatarUrl ?? artist.avatar_url);
    const bannerUrl = bannerFile ? `/uploads/covers/${bannerFile.filename}` : (req.body.bannerUrl ?? artist.banner_url);
    const name = req.body.name?.trim() || artist.name;
    const bio = req.body.bio !== undefined ? String(req.body.bio).trim() : artist.bio;
    const genre = req.body.genre?.trim() || artist.genre;
    const creatorCategory = ['singer', 'comedian', 'influencer', 'studio'].includes(req.body.creatorCategory)
      ? req.body.creatorCategory
      : artist.creator_category || 'singer';
    let socialLinksJson = artist.social_links_json || '{}';
    if (req.body.socialLinks) {
      try {
        const parsed = typeof req.body.socialLinks === 'string' ? JSON.parse(req.body.socialLinks) : req.body.socialLinks;
        socialLinksJson = JSON.stringify(parsed);
      } catch { /* keep existing */ }
    }

    db.prepare(`
      UPDATE artists
      SET name = ?, bio = ?, genre = ?, creator_category = ?, avatar_url = ?, banner_url = ?, social_links_json = ?
      WHERE id = ?
    `).run(name, bio, genre, creatorCategory, avatarUrl, bannerUrl, socialLinksJson, artist.id);

    const updated = db.prepare('SELECT * FROM artists WHERE id = ?').get(artist.id);
    res.json({ ok: true, artist: mapArtistRow(updated) });
  }
);

app.post('/api/artists/:id/follow', (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist not found' });

  const user = getAuthUser(req);
  let isFollowing = true;

  if (user) {
    const exists = db.prepare('SELECT 1 FROM follows WHERE user_id = ? AND artist_id = ?').get(user.id, artist.id);
    if (exists) {
      db.prepare('DELETE FROM follows WHERE user_id = ? AND artist_id = ?').run(user.id, artist.id);
      db.prepare('UPDATE artists SET followers_count = MAX(0, followers_count - 1) WHERE id = ?').run(artist.id);
      isFollowing = false;
    } else {
      db.prepare('INSERT INTO follows (user_id, artist_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        artist.id,
        new Date().toISOString()
      );
      db.prepare('UPDATE artists SET followers_count = followers_count + 1 WHERE id = ?').run(artist.id);
    }
  } else {
    db.prepare('UPDATE artists SET followers_count = followers_count + 1 WHERE id = ?').run(artist.id);
  }

  const updated = db.prepare('SELECT followers_count FROM artists WHERE id = ?').get(artist.id);
  res.json({ followers: updated.followers_count, isFollowing });
});

// --- MONETIZATION: TIPS, SYNC LICENSES, PAYOUTS & DASHBOARD ---
app.post('/api/monetization/tip', (req, res) => {
  const { trackId, amountUsd, supporterName } = req.body;
  const amount = Number(amountUsd);
  if (!trackId || !amount || amount < 1) {
    return res.status(400).json({ error: 'Valid trackId and amountUsd (>= 1) required' });
  }

  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  const creatorShare = Number((amount * 0.9).toFixed(2));
  const platformFee = Number((amount * 0.1).toFixed(2));
  const now = new Date().toISOString();
  const txId = `tx-${uuidv4().slice(0, 8)}`;

  db.prepare('UPDATE artists SET tips_balance_usd = tips_balance_usd + ? WHERE id = ?').run(creatorShare, track.artist_id);
  db.prepare(`
    INSERT INTO transactions (id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, created_at)
    VALUES (?, 'fan_tip', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    txId,
    track.id,
    track.title,
    track.artist_id,
    user?.id || null,
    supporterName?.trim() || user?.display_name || 'Web Fan',
    amount,
    creatorShare,
    platformFee,
    now
  );

  res.status(201).json({
    transaction: { id: txId, type: 'fan_tip', amountUsd: amount, creatorShareUsd: creatorShare },
    message: `Supported ${track.artist_name} with $${amount}!`
  });
});

app.post('/api/monetization/license', (req, res) => {
  const {
    trackId,
    buyerName,
    whitelistTiktok = '',
    whitelistInstagram = '',
    whitelistFacebook = ''
  } = req.body || {};
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  // Commercial Sync Licensing strictly requires an official ISRC code on the track
  const cleanIsrc = String(track.isrc || '').trim();
  if (!cleanIsrc || cleanIsrc.toUpperCase() === 'NONE' || cleanIsrc === '—') {
    return res.status(400).json({
      error: 'Commercial Sync Licensing requires an official ISRC code on this track.'
    });
  }

  const user = getAuthUser(req);
  const amount = track.license_price_usd || 29;
  const creatorShare = Number((amount * 0.85).toFixed(2));
  const platformFee = Number((amount * 0.15).toFixed(2));
  const now = new Date().toISOString();
  const txId = `tx-${uuidv4().slice(0, 8)}`;
  const certId = `DTK-SYNC-${new Date().getFullYear()}-${uuidv4().slice(0, 6).toUpperCase()}`;
  const cleanBuyer = String(buyerName || '').trim() || user?.display_name || 'Commercial Brand';
  const cleanTikTok = String(whitelistTiktok || '').trim();
  const cleanIG = String(whitelistInstagram || '').trim();
  const cleanFB = String(whitelistFacebook || '').trim();

  db.prepare('UPDATE artists SET licenses_balance_usd = licenses_balance_usd + ? WHERE id = ?').run(
    creatorShare,
    track.artist_id
  );
  db.prepare(`
    INSERT INTO transactions (
      id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name,
      amount_usd, creator_share_usd, platform_fee_usd, license_certificate_id,
      track_isrc, whitelist_tiktok, whitelist_instagram, whitelist_facebook, created_at
    )
    VALUES (?, 'sync_license', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    txId,
    track.id,
    track.title,
    track.artist_id,
    user?.id || null,
    cleanBuyer,
    amount,
    creatorShare,
    platformFee,
    certId,
    cleanIsrc,
    cleanTikTok,
    cleanIG,
    cleanFB,
    now
  );

  res.status(201).json({
    transaction: { id: txId, type: 'sync_license', licenseCertificateId: certId, amountUsd: amount, creatorShareUsd: creatorShare },
    certificate: {
      certificateId: certId,
      trackTitle: track.title,
      artistName: track.artist_name,
      isrc: cleanIsrc,
      buyerName: cleanBuyer,
      amountUsd: amount,
      issuedAt: now,
      whitelist: {
        tiktok: cleanTikTok,
        instagram: cleanIG,
        facebook: cleanFB
      }
    },
    message: 'Commercial Sync License issued!'
  });
});

app.get('/api/licenses/verify/:certId', (req, res) => {
  const row = db
    .prepare(
      `SELECT id, track_title, artist_id, buyer_name, amount_usd, license_certificate_id,
              track_isrc, whitelist_tiktok, whitelist_instagram, whitelist_facebook, created_at
       FROM transactions WHERE license_certificate_id = ?`
    )
    .get(String(req.params.certId || '').trim());
  if (!row) return res.status(404).json({ ok: false, error: 'License certificate not found.' });
  const artist = db.prepare('SELECT name FROM artists WHERE id = ?').get(row.artist_id);
  res.json({
    ok: true,
    valid: true,
    certificate: {
      certificateId: row.license_certificate_id,
      trackTitle: row.track_title,
      artistName: artist?.name || 'DomTak Artist',
      isrc: row.track_isrc,
      buyerName: row.buyer_name,
      issuedAt: row.created_at,
      whitelist: {
        tiktok: row.whitelist_tiktok || '',
        instagram: row.whitelist_instagram || '',
        facebook: row.whitelist_facebook || ''
      }
    }
  });
});

app.post('/api/monetization/payout', (req, res) => {
  const user = getAuthUser(req);
  const { artistId, amountUsd, method = 'Stripe Connect' } = req.body;
  const amount = Number(amountUsd);

  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId);
  if (!artist) return res.status(404).json({ error: 'Artist or Label not found.' });

  const available = artist.royalty_balance_usd + artist.tips_balance_usd + artist.licenses_balance_usd - artist.paid_out_usd;
  if (!amount || amount < 10 || amount > available) {
    return res.status(400).json({ error: `Enter a valid amount between $10 and $${available.toFixed(2)}.` });
  }

  const id = `pay-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare('UPDATE artists SET paid_out_usd = paid_out_usd + ? WHERE id = ?').run(amount, artist.id);
  db.prepare(`
    INSERT INTO payouts (id, artist_id, user_id, amount_usd, currency, method, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending_processing', ?)
  `).run(id, artist.id, user?.id || null, amount, user?.payout_currency || 'USD', method, now);

  res.status(201).json({
    payout: { id, artistId: artist.id, amountUsd: amount, status: 'pending_processing', method, createdAt: now },
    message: `Payout request of $${amount.toFixed(2)} submitted via ${method}!`
  });
});

app.get('/api/monetization/dashboard', (req, res) => {
  const artistRows = db.prepare('SELECT * FROM artists').all();
  const artists = artistRows.map(mapArtistRow);
  const totals = artists.reduce(
    (acc, a) => {
      if (a.accountType !== 'ai_label') {
        acc.fanPoweredRoyalties += a.earnings.fanPoweredRoyalties;
        acc.tips += a.earnings.tips;
        acc.syncLicenses += a.earnings.syncLicenses;
        acc.availableToWithdraw += a.earnings.availableToWithdraw;
      }
      return acc;
    },
    { fanPoweredRoyalties: 0, tips: 0, syncLicenses: 0, availableToWithdraw: 0 }
  );

  const txRows = db.prepare('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 15').all();
  const payoutRows = db.prepare('SELECT * FROM payouts ORDER BY created_at DESC LIMIT 10').all();

  res.json({
    totals: {
      fanPoweredRoyalties: Number(totals.fanPoweredRoyalties.toFixed(2)),
      tips: Number(totals.tips.toFixed(2)),
      syncLicenses: Number(totals.syncLicenses.toFixed(2)),
      availableToWithdraw: Number(totals.availableToWithdraw.toFixed(2)),
      grandTotal: Number((totals.fanPoweredRoyalties + totals.tips + totals.syncLicenses).toFixed(2))
    },
    artists,
    recentTransactions: txRows.map((t) => ({
      id: t.id,
      type: t.type,
      trackId: t.track_id,
      trackTitle: t.track_title,
      artistId: t.artist_id,
      buyerName: t.buyer_name,
      amountUsd: t.amount_usd,
      creatorShareUsd: t.creator_share_usd,
      platformFeeUsd: t.platform_fee_usd,
      licenseCertificateId: t.license_certificate_id,
      createdAt: t.created_at
    })),
    recentPayouts: payoutRows.map((p) => ({
      id: p.id,
      artistId: p.artist_id,
      amountUsd: p.amount_usd,
      currency: p.currency,
      method: p.method,
      status: p.status,
      createdAt: p.created_at
    }))
  });
});

// --- CREATOR STUDIO ANALYTICS (YouTube Studio / Spotify for Artists Standard) ---
app.get('/api/creator/analytics', (req, res) => {
  const { artistId } = req.query;
  const whereArtist = artistId ? 'WHERE t.artist_id = ?' : '';
  const params = artistId ? [String(artistId)] : [];

  const modeRows = db
    .prepare(
      `SELECT pe.mode, COUNT(*) AS cnt
       FROM play_events pe
       JOIN tracks t ON t.id = pe.track_id
       ${whereArtist}
       GROUP BY pe.mode`
    )
    .all(...params);

  const byMode = { audio: 0, video: 0, car_mode: 0 };
  for (const r of modeRows) {
    if (r.mode in byMode) byMode[r.mode] = r.cnt;
  }
  const totalEvents = byMode.audio + byMode.video + byMode.car_mode || 1;

  const countryRows = db
    .prepare(
      `SELECT pe.country,
              COUNT(*) AS total,
              SUM(CASE WHEN pe.mode = 'video' THEN 1 ELSE 0 END) AS video_views,
              SUM(CASE WHEN pe.mode IN ('audio', 'car_mode') THEN 1 ELSE 0 END) AS audio_plays
       FROM play_events pe
       JOIN tracks t ON t.id = pe.track_id
       ${whereArtist}
       GROUP BY pe.country
       ORDER BY total DESC`
    )
    .all(...params);

  const topCountries = countryRows.map((c) => ({
    country: c.country,
    total: c.total,
    videoViews: c.video_views,
    audioPlays: c.audio_plays,
    sharePercent: Math.round((c.total / totalEvents) * 100)
  }));

  const trackStats = db
    .prepare(
      `SELECT t.id, t.title, t.artist_name, t.isrc, t.plays_count, t.likes_count,
              COALESCE(SUM(CASE WHEN pe.mode = 'video' THEN 1 ELSE 0 END), 0) AS recent_video,
              COALESCE(SUM(CASE WHEN pe.mode IN ('audio', 'car_mode') THEN 1 ELSE 0 END), 0) AS recent_audio
       FROM tracks t
       LEFT JOIN play_events pe ON pe.track_id = t.id
       ${whereArtist}
       GROUP BY t.id
       ORDER BY t.plays_count DESC`
    )
    .all(...params);

  const recentAudience = db
    .prepare(
      `SELECT pe.id, pe.listener_name, pe.country, pe.mode, pe.created_at, t.title AS track_title, t.artist_name
       FROM play_events pe
       JOIN tracks t ON t.id = pe.track_id
       ${whereArtist}
       ORDER BY pe.created_at DESC
       LIMIT 15`
    )
    .all(...params);

  res.json({
    byMode,
    topCountries,
    trackStats: trackStats.map((t) => ({
      id: t.id,
      title: t.title,
      artistName: t.artist_name,
      isrc: t.isrc,
      plays: t.plays_count,
      likes: t.likes_count,
      recentVideo: t.recent_video,
      recentAudio: t.recent_audio
    })),
    recentAudience: recentAudience.map((a) => ({
      id: a.id,
      listenerName: a.listener_name,
      country: a.country,
      mode: a.mode,
      trackTitle: a.track_title,
      artistName: a.artist_name,
      createdAt: a.created_at
    }))
  });
});

// --- ADVERTISERS PORTAL & PROGRAMMATIC AD-SERVING API (/api/v1/ads/serve) ---
function getAuthAdvertiser(req) {
  const raw = String(req.headers['x-advertiser-token'] || req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!raw) return null;
  const payload = verifyJwt(raw);
  if (!payload?.advId) return null;
  return db.prepare('SELECT * FROM advertiser_accounts WHERE id = ?').get(payload.advId) || null;
}

function mapAdvertiser(a) {
  if (!a) return null;
  return {
    id: a.id,
    email: a.email,
    companyName: a.company_name,
    country: a.country,
    verified: Boolean(a.verified),
    card: a.card_last4
      ? { brand: a.card_brand || 'Visa', last4: a.card_last4, holder: a.card_holder || a.company_name, exp: a.card_exp || '12/29' }
      : null,
    totalSpentUsd: Number((a.total_spent_usd || 0).toFixed(2)),
    createdAt: a.created_at
  };
}

// --- TARGETED PRE-ROLL / AUDIO AD SERVING (Used by HybridPlayer 5s Skippable Ad) ---
app.get('/api/ads/targeted', (req, res) => {
  const placement = String(req.query.placement || 'video_preroll').trim();
  const genre = String(req.query.genre || 'All').trim();
  const row =
    db.prepare(`
      SELECT c.*, t.cta_label_ar, t.cta_label_en
      FROM ad_campaigns c
      LEFT JOIN ad_campaign_targeting t ON t.campaign_id = c.id
      WHERE c.status = 'active' AND (LOWER(c.target_genre) = LOWER(?) OR c.target_genre = 'All')
      ORDER BY CASE WHEN LOWER(c.target_genre) = LOWER(?) THEN 0 ELSE 1 END, RANDOM()
      LIMIT 1
    `).get(genre, genre) ||
    db.prepare(`
      SELECT c.*, t.cta_label_ar, t.cta_label_en
      FROM ad_campaigns c
      LEFT JOIN ad_campaign_targeting t ON t.campaign_id = c.id
      WHERE c.status = 'active'
      ORDER BY RANDOM()
      LIMIT 1
    `).get();

  if (!row) return res.json({ ok: true, ad: null });
  db.prepare('UPDATE ad_campaigns SET impressions = impressions + 1 WHERE id = ?').run(row.id);
  res.json({
    ok: true,
    placement,
    ad: {
      id: row.id,
      advertiserName: row.advertiser_name,
      campaignTitle: row.campaign_title,
      creativeHeadline: row.creative_headline,
      creativeMediaUrl: row.creative_media_url || '',
      clickUrl: row.click_url || 'https://domtak.ai',
      ctaLabelAr: row.cta_label_ar || 'اعرف المزيد',
      ctaLabelEn: row.cta_label_en || 'Learn More'
    }
  });
});

app.post('/api/ads/auth/send-pin', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const companyName = String(req.body?.companyName || '').trim();
  const country = String(req.body?.country || 'Saudi Arabia').trim();
  const lang = detectEmailLang(`${companyName} ${country}`, req.body?.lang || '');
  if (!email || !email.includes('@')) return res.status(400).json({ error: 'Valid business email is required.' });

  const now = new Date().toISOString();
  const otp = String(crypto.randomInt(100000, 999999));
  const exp = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  let acc = db.prepare('SELECT * FROM advertiser_accounts WHERE email = ?').get(email);
  if (!acc) {
    const id = `adv-${uuidv4().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO advertiser_accounts (id, email, company_name, country, verified, otp_code, otp_expires_at, total_spent_usd, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?, 0, ?)
    `).run(id, email, companyName || email.split('@')[0], country, otp, exp, now);
  } else {
    db.prepare(`
      UPDATE advertiser_accounts
      SET company_name = CASE WHEN ? != '' THEN ? ELSE company_name END,
          country = CASE WHEN ? != '' THEN ? ELSE country END,
          otp_code = ?, otp_expires_at = ?
      WHERE id = ?
    `).run(companyName, companyName, country, country, otp, exp, acc.id);
  }

  let sentViaResend = false;
  if (getResendConfig().configured) {
    try {
      const tpl = renderPinEmail({ code: otp, lang, purpose: 'advertiser' });
      const r = await sendDomTakEmail({ to: email, subject: tpl.subject, html: tpl.html, text: tpl.text, lang });
      sentViaResend = Boolean(r.ok);
    } catch { /* fallback to demoCode if Resend rejects */ }
  }

  res.json({
    ok: true,
    pendingPin: true,
    sentViaResend,
    email,
    demoCode: sentViaResend ? undefined : otp
  });
});

app.post('/api/ads/auth/verify-pin', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  if (!email || !code) return res.status(400).json({ error: 'Email and 6-digit PIN are required.' });
  const acc = db.prepare('SELECT * FROM advertiser_accounts WHERE email = ?').get(email);
  if (!acc || acc.otp_code !== code) return res.status(400).json({ error: 'Invalid 6-digit PIN code.' });
  if (acc.otp_expires_at && new Date(acc.otp_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'PIN code expired. Request a new one.' });
  }
  db.prepare('UPDATE advertiser_accounts SET verified = 1, otp_code = NULL WHERE id = ?').run(acc.id);
  const fresh = db.prepare('SELECT * FROM advertiser_accounts WHERE id = ?').get(acc.id);
  const token = signJwt({ advId: fresh.id, email: fresh.email });
  const charges = db.prepare('SELECT * FROM advertiser_charges WHERE advertiser_id = ? ORDER BY created_at DESC LIMIT 20').all(fresh.id);
  res.json({ ok: true, token, advertiser: mapAdvertiser(fresh), charges });
});

app.get('/api/ads/account', (req, res) => {
  const acc = getAuthAdvertiser(req);
  if (!acc) return res.status(401).json({ error: 'Advertiser sign-in required.' });
  const charges = db.prepare('SELECT * FROM advertiser_charges WHERE advertiser_id = ? ORDER BY created_at DESC LIMIT 20').all(acc.id);
  res.json({ ok: true, advertiser: mapAdvertiser(acc), charges });
});

app.post('/api/ads/billing/card', (req, res) => {
  const acc = getAuthAdvertiser(req);
  if (!acc) return res.status(401).json({ error: 'Advertiser sign-in required.' });
  const cardNumber = String(req.body?.cardNumber || '').replace(/\D/g, '');
  const cardHolder = String(req.body?.cardHolder || acc.company_name || '').trim();
  const cardExp = String(req.body?.cardExp || '').trim();
  const cardCvc = String(req.body?.cardCvc || '').replace(/\D/g, '');
  if (cardNumber.length < 12 || cardCvc.length < 3 || !cardExp) {
    return res.status(400).json({ error: 'Valid card number, expiry (MM/YY), and CVC are required.' });
  }
  const brand = cardNumber.startsWith('4') ? 'Visa' : cardNumber.startsWith('5') ? 'Mastercard' : cardNumber.startsWith('3') ? 'Amex' : 'Card';
  const last4 = cardNumber.slice(-4);
  db.prepare('UPDATE advertiser_accounts SET card_brand = ?, card_last4 = ?, card_holder = ?, card_exp = ? WHERE id = ?')
    .run(brand, last4, cardHolder, cardExp, acc.id);
  const updated = db.prepare('SELECT * FROM advertiser_accounts WHERE id = ?').get(acc.id);
  res.json({ ok: true, advertiser: mapAdvertiser(updated) });
});

app.patch('/api/ads/campaigns/:id/status', (req, res) => {
  const status = req.body?.status === 'paused' ? 'paused' : 'active';
  db.prepare('UPDATE ad_campaigns SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true, id: req.params.id, status });
});

app.get('/api/ads/campaigns', (req, res) => {
  const adv = getAuthAdvertiser(req);
  const rawCampaigns = adv
    ? db.prepare('SELECT * FROM ad_campaigns WHERE advertiser_id = ? OR advertiser_id IS NULL ORDER BY created_at DESC').all(adv.id)
    : db.prepare('SELECT * FROM ad_campaigns ORDER BY created_at DESC').all();

  const targetingRows = db.prepare('SELECT * FROM ad_campaign_targeting').all();
  const targetMap = new Map(targetingRows.map((t) => [t.campaign_id, t]));

  const campaigns = rawCampaigns.map((c) => {
    const tg = targetMap.get(c.id);
    const estReach = Math.max(Math.round((c.impressions || 0) * 0.78), c.impressions > 0 ? 1 : 0);
    const spendUsd = Number((((c.impressions || 0) / 1000) * (c.cpm_usd || 6)).toFixed(2));
    return {
      id: c.id,
      advertiserId: c.advertiser_id || null,
      advertiserName: c.advertiser_name,
      campaignTitle: c.campaign_title,
      adFormat: c.ad_format,
      targetGenre: c.target_genre,
      targetCountry: c.target_country,
      targetInterests: tg?.target_interests || 'All',
      targetAgeBands: tg?.target_age_bands || 'All',
      targetGender: tg?.target_gender || 'All',
      placement: tg?.placement || 'taks_vertical',
      budgetUsd: c.budget_usd,
      cpmUsd: c.cpm_usd,
      impressions: c.impressions,
      reach: estReach,
      spendUsd,
      clicks: c.clicks,
      clickUrl: c.click_url,
      creativeHeadline: c.creative_headline,
      creativeMediaUrl: c.creative_media_url || null,
      status: c.status,
      createdAt: c.created_at
    };
  });

  const apiKeys = db.prepare('SELECT * FROM ad_api_keys ORDER BY created_at DESC').all().map((k) => ({
    id: k.id,
    partnerName: k.partner_name,
    apiKey: k.api_key,
    requestsCount: k.requests_count,
    createdAt: k.created_at
  }));

  res.json({ campaigns, apiKeys });
});

app.post('/api/ads/campaigns', upload.single('creativeMedia'), (req, res) => {
  const {
    advertiserName,
    campaignTitle,
    adFormat = 'audio_car',
    targetGenre = 'All',
    targetCountry = 'Global',
    budgetUsd = 100,
    cpmUsd = 6.0,
    clickUrl = 'https://domtak.ai',
    creativeHeadline,
    targetAgeBands = 'All',
    targetGender = 'All',
    targetInterests = 'All',
    placement = 'taks_vertical',
    ctaLabelAr = 'اعرف المزيد',
    ctaLabelEn = 'Learn More',
    maxDailyPerUser = 2
  } = req.body;

  const adv = getAuthAdvertiser(req);
  if (adv && !adv.card_last4) {
    return res.status(402).json({ error: 'Please add a payment card in Billing before launching a campaign.' });
  }

  const effectiveAdvName = String(advertiserName || adv?.company_name || '').trim();
  if (!effectiveAdvName || !campaignTitle || !creativeHeadline) {
    return res.status(400).json({ error: 'Advertiser name, campaign title, and headline are required.' });
  }

  const creativeMediaUrl = req.file
    ? `/api/stream/ads/${req.file.filename}`
    : adFormat === 'video_preroll'
    ? '/api/stream/ads/demo-video-ad.mp4'
    : '/api/stream/ads/demo-audio-ad.mp3';

  const id = `camp-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const cleanBudget = Math.max(20, Number(budgetUsd) || 100);
  db.prepare(`
    INSERT INTO ad_campaigns (
      id, advertiser_id, advertiser_name, campaign_title, ad_format, target_genre, target_country,
      budget_usd, cpm_usd, impressions, clicks, click_url, creative_headline, creative_media_url, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, 'active', ?)
  `).run(
    id,
    adv?.id || null,
    effectiveAdvName,
    String(campaignTitle).trim(),
    adFormat,
    targetGenre,
    targetCountry,
    cleanBudget,
    Math.max(1, Number(cpmUsd) || 6),
    String(clickUrl).trim(),
    String(creativeHeadline).trim(),
    creativeMediaUrl,
    now
  );

  let chargeRecord = null;
  if (adv && adv.card_last4) {
    const chId = `chg-${uuidv4().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO advertiser_charges (id, advertiser_id, campaign_id, amount_usd, card_last4, description, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(chId, adv.id, id, cleanBudget, adv.card_last4, `Campaign Budget: ${String(campaignTitle).trim()}`, now);
    db.prepare('UPDATE advertiser_accounts SET total_spent_usd = total_spent_usd + ? WHERE id = ?').run(cleanBudget, adv.id);
    chargeRecord = { id: chId, amountUsd: cleanBudget, cardLast4: adv.card_last4 };
  }

  db.prepare(`
    INSERT INTO ad_campaign_targeting (
      campaign_id, target_age_bands, target_gender, target_interests, placement,
      cta_label_ar, cta_label_en, max_daily_per_user, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(targetAgeBands || 'All'),
    String(targetGender || 'All'),
    String(targetInterests || 'All'),
    String(placement || 'taks_vertical'),
    String(ctaLabelAr || 'اعرف المزيد'),
    String(ctaLabelEn || 'Learn More'),
    Math.max(1, Number(maxDailyPerUser || 2)),
    now
  );

  res.status(201).json({
    id,
    creativeMediaUrl,
    charge: chargeRecord,
    targeting: { targetAgeBands, targetGender, targetInterests, placement, maxDailyPerUser },
    message: chargeRecord
      ? `Campaign launched & $${chargeRecord.amountUsd} charged to card •••• ${chargeRecord.cardLast4}!`
      : 'Targeted Ad campaign launched on DomTak.ai Ad Brain!'
  });
});

// --- BEHAVIOR BRAIN & TARGETED NON-INTRUSIVE AD ENGINE ---
app.get('/api/behavior/taxonomy', (_req, res) => {
  res.json({ ok: true, interests: INTEREST_TAXONOMY, ageBands: AGE_BANDS });
});

app.get('/api/behavior/profile', (req, res) => {
  const user = getAuthUser(req);
  const userKey = user?.id || String(req.query.userKey || 'guest-default');
  res.json({ ok: true, profile: getAudienceProfile(userKey) });
});

app.post('/api/behavior/profile', (req, res) => {
  const user = getAuthUser(req);
  const userKey = user?.id || String(req.body?.userKey || 'guest-default');
  const profile = updateAudienceDemographics({
    userKey,
    ageBand: req.body?.ageBand,
    gender: req.body?.gender,
    country: req.body?.country,
    explicitInterests: req.body?.interests
  });
  res.json({ ok: true, profile });
});

app.post('/api/behavior/signal', (req, res) => {
  const user = getAuthUser(req);
  const userKey = user?.id || String(req.body?.userKey || 'guest-default');
  const result = recordBehaviorSignal({
    userKey,
    contentType: req.body?.contentType || 'short_video',
    contentId: req.body?.contentId || '',
    eventType: req.body?.eventType || 'watch',
    watchMs: Number(req.body?.watchMs || 0),
    durationMs: Number(req.body?.durationMs || 0),
    category: req.body?.category || '',
    mood: req.body?.mood || '',
    tags: req.body?.tags || '',
    creatorId: req.body?.creatorId || '',
    country: req.body?.country || user?.country || 'Global'
  });
  res.json(result);
});

app.post('/api/ads/targeted-decision', (req, res) => {
  const user = getAuthUser(req);
  const userKey = user?.id || String(req.body?.userKey || 'guest-default');
  const decision = selectTargetedAd({
    userKey,
    subscriptionTier: user?.subscription_tier || req.body?.subscriptionTier || 'free',
    sessionAgeSec: Number(req.body?.sessionAgeSec ?? 120),
    itemsSinceLastAd: Number(req.body?.itemsSinceLastAd ?? 6),
    placement: req.body?.placement || 'taks_vertical',
    country: req.body?.country || user?.country || 'Global',
    currentCategory: req.body?.currentCategory || ''
  });
  res.json({ ok: true, ...decision });
});

app.post('/api/ads/interaction', (req, res) => {
  const user = getAuthUser(req);
  const userKey = user?.id || String(req.body?.userKey || 'guest-default');
  const { campaignId, placement = 'taks_vertical', eventType = 'click' } = req.body || {};
  if (!campaignId) return res.status(400).json({ error: 'campaignId is required' });
  res.json(recordAdInteraction({ userKey, campaignId, placement, eventType }));
});

app.post('/api/behavior/ai-persona', async (req, res) => {
  try {
    const user = getAuthUser(req);
    const userKey = user?.id || String(req.body?.userKey || 'guest-default');
    const result = await evolveUserPersonaWithAI(userKey);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err?.message || 'AI persona evolution failed' });
  }
});

app.get('/api/behavior/insights', (_req, res) => {
  res.json({ ok: true, insights: getPlatformAudienceInsights() });
});

// Mount Portable Standalone Module: "CINA Director" (سينا دايركتور — المخرج سينا)
app.use(
  '/api/cina-director',
  createCinaDirectorRouter({
    express,
    multer,
    uploadsDir: UPLOADS_DIR,
    getAuthUser,
    getWalletSummary,
    getSettingsMap,
    chargeCredits,
    refundCredits
  })
);

app.post('/api/v1/ads/click/:campaignId', (req, res) => {
  db.prepare('UPDATE ad_campaigns SET clicks = clicks + 1 WHERE id = ?').run(req.params.campaignId);
  res.json({ ok: true });
});

app.post('/api/ads/api-keys', (req, res) => {
  const { partnerName } = req.body;
  if (!partnerName || !String(partnerName).trim()) {
    return res.status(400).json({ error: 'Partner / Agency name is required.' });
  }
  const id = `key-${uuidv4().slice(0, 8)}`;
  const apiKey = `dt_ad_live_${crypto.randomBytes(12).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare('INSERT INTO ad_api_keys (id, partner_name, api_key, requests_count, created_at) VALUES (?, ?, ?, 0, ?)').run(
    id,
    String(partnerName).trim(),
    apiKey,
    now
  );

  res.status(201).json({ id, partnerName: String(partnerName).trim(), apiKey, createdAt: now });
});

// Public Programmatic Ad Decision Endpoint (for DSPs, Ad Networks & Mobile/Car Clients)
app.get('/api/v1/ads/serve', (req, res) => {
  const apiKeyHeader = req.headers['x-domtak-ad-key'] || req.query.apiKey;
  if (apiKeyHeader) {
    db.prepare('UPDATE ad_api_keys SET requests_count = requests_count + 1 WHERE api_key = ?').run(String(apiKeyHeader));
  }

  const { format = 'audio_car', genre = 'All', country = 'Global' } = req.query;

  let ad = db
    .prepare(
      `SELECT * FROM ad_campaigns
       WHERE status = 'active'
         AND ad_format = ?
         AND (target_genre = 'All' OR LOWER(target_genre) = LOWER(?))
         AND (target_country = 'Global' OR LOWER(target_country) = LOWER(?))
       ORDER BY impressions ASC LIMIT 1`
    )
    .get(String(format), String(genre), String(country));

  if (!ad) {
    ad = db.prepare(`SELECT * FROM ad_campaigns WHERE status = 'active' ORDER BY impressions ASC LIMIT 1`).get();
  }
  if (!ad) {
    return res.status(204).end();
  }

  db.prepare('UPDATE ad_campaigns SET impressions = impressions + 1 WHERE id = ?').run(ad.id);

  res.json({
    adDecisionId: `imp-${uuidv4().slice(0, 8)}`,
    network: 'DomTak.ai Programmatic Audio/Video Ad API v1',
    campaignId: ad.id,
    advertiser: ad.advertiser_name,
    format: ad.ad_format,
    headline: ad.creative_headline,
    creativeMediaUrl: ad.creative_media_url || null,
    clickUrl: ad.click_url,
    cpmUsd: ad.cpm_usd,
    targetingMatched: { format, genre, country },
    tracking: {
      impressionLogged: true,
      totalImpressions: ad.impressions + 1
    }
  });
});

// --- COMPLIANCE: AUTONOMOUS AI 48-HOUR DMCA / TAKEDOWN TRIAGE ---
app.post('/api/compliance/takedown', (req, res) => {
  const { trackId, reporterEmail, reason, details = '' } = req.body;
  if (!trackId || !reporterEmail || !reason) {
    return res.status(400).json({ error: 'Track, reporter email, and reason are required.' });
  }
  const triage = aiTriageTakedown({ reason, details });
  const id = `rep-${uuidv4().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO takedown_reports (id, track_id, reporter_email, reason, details, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, trackId, String(reporterEmail).trim(), String(reason).trim(), String(details).trim(), triage.autoAction, new Date().toISOString());

  res.status(201).json({
    reportId: id,
    autoAction: triage.autoAction,
    slaHours: triage.slaHours,
    message: triage.note
  });
});

// --- TAKS (SHORT-FORM VERTICAL VIDEOS 9:16 + BEHAVIOR-BASED RECOMMENDATION ENGINE) ---
const BEHAVIOR_WEIGHTS = {
  quick_skip: -3,
  dwell_50: 2,
  complete_100: 4,
  replay_loop: 6,
  like: 5,
  save: 5,
  share: 8,
  follow: 8
};

app.get('/api/taks', (req, res) => {
  const user = getAuthUser(req);
  const sessionId = String(req.query.sessionId || 'anon-guest').trim();
  const userKey = user?.id ? `user:${user.id}` : `sess:${sessionId}`;
  const categoryFilter = req.query.category ? String(req.query.category) : '';

  let rows = db.prepare('SELECT * FROM short_videos ORDER BY created_at DESC').all();
  if (categoryFilter && categoryFilter !== 'All') {
    rows = rows.filter((r) => r.category === categoryFilter);
  }

  // Load user behavior affinity weights
  const weightRows = db
    .prepare('SELECT dimension_type, dimension_value, score FROM user_interest_weights WHERE user_key = ?')
    .all(userKey);
  const weightMap = new Map();
  for (const w of weightRows) {
    weightMap.set(`${w.dimension_type}:${w.dimension_value.toLowerCase()}`, w.score);
  }

  // Score each Tak by user's behavior profile (category + mood + tags + creator)
  const scored = rows.map((r) => {
    const tags = (r.tags || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    let affinity = 0;
    const catScore = weightMap.get(`category:${r.category.toLowerCase()}`) || 0;
    const moodScore = weightMap.get(`mood:${(r.mood || '').toLowerCase()}`) || 0;
    const creatorScore = weightMap.get(`creator:${r.creator_id.toLowerCase()}`) || 0;
    affinity += catScore * 2.0 + moodScore * 1.2 + creatorScore * 1.5;
    for (const tg of tags) {
      affinity += (weightMap.get(`tag:${tg}`) || 0) * 0.8;
    }

    return {
      id: r.id,
      creatorId: r.creator_id,
      creatorName: r.creator_name,
      title: r.title,
      titleAr: r.title_ar,
      caption: r.caption,
      captionAr: r.caption_ar,
      videoUrl: r.video_url,
      hlsUrl: r.hls_url,
      posterUrl: r.poster_url,
      category: r.category,
      mood: r.mood,
      language: r.language,
      tags,
      linkedTrackId: r.linked_track_id,
      linkedSeriesId: r.linked_series_id,
      durationSec: r.duration_sec,
      views: r.views_count,
      likes: r.likes_count,
      replays: r.replays_count,
      affinityScore: Number(affinity.toFixed(1)),
      createdAt: r.created_at
    };
  });

  // 70/20/10 Behavior Ranking with Diversity Spacing:
  // Keeps returning the user's top interest naturally without placing identical categories back-to-back.
  const hasProfile = weightRows.length > 0;
  let finalList = scored;
  if (hasProfile) {
    const sorted = [...scored].sort((a, b) => b.affinityScore - a.affinityScore || b.views - a.views);
    const spaced = [];
    const pool = [...sorted];
    while (pool.length > 0) {
      const lastCat = spaced.length > 0 ? spaced[spaced.length - 1].category : null;
      const diffIdx = pool.findIndex((item) => item.category !== lastCat);
      const pickIdx = diffIdx !== -1 ? diffIdx : 0;
      spaced.push(pool.splice(pickIdx, 1)[0]);
    }
    finalList = spaced;
  }

  const topInterests = weightRows
    .filter((w) => w.dimension_type === 'category' && w.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((w) => ({ category: w.dimension_value, score: Number(w.score.toFixed(1)) }));

  res.json({
    taks: finalList,
    personalization: {
      active: hasProfile,
      strategy: hasProfile ? '70% Taste / 20% Adjacent / 10% Explore (Smart Spacing)' : 'Cold Start Discovery',
      topInterests
    }
  });
});

// --- AI AD POLICY DECISION ENDPOINT (SCENE-AWARE + RESPECTFUL FREQUENCY CAP) ---
app.post('/api/ads/decide', (req, res) => {
  const user = getAuthUser(req);
  const {
    sessionAgeSec = 120,
    itemsSinceLastAd = 3,
    contentType = 'track',
    mode = 'audio',
    genre = 'All',
    country = 'Global',
    durationSec = 24
  } = req.body || {};

  const decision = decideAdForListener({
    db,
    subscriptionTier: user?.subscription_tier || 'free',
    sessionAgeSec,
    itemsSinceLastAd,
    contentType,
    mode,
    genre,
    country,
    durationSec
  });

  if (decision.showAd && decision.ad?.campaignId) {
    db.prepare('UPDATE ad_campaigns SET impressions = impressions + 1 WHERE id = ?').run(decision.ad.campaignId);
  }

  res.json(decision);
});

// --- SMART UP-NEXT ENGINE (YOUTUBE WATCH SIDEBAR STANDARD) ---
app.get('/api/tracks/:id/up-next', (req, res) => {
  const currentId = req.params.id;
  const current = db.prepare('SELECT * FROM tracks WHERE id = ?').get(currentId);
  const user = getAuthUser(req);
  const sessionId = String(req.query.sessionId || 'anon-guest').trim();
  const userKey = user?.id ? `user:${user.id}` : `sess:${sessionId}`;

  const weightRows = db
    .prepare('SELECT dimension_type, dimension_value, score FROM user_interest_weights WHERE user_key = ?')
    .all(userKey);
  const weightMap = new Map(weightRows.map((w) => [`${w.dimension_type}:${w.dimension_value.toLowerCase()}`, w.score]));

  const candidates = db.prepare('SELECT * FROM tracks WHERE id != ? ORDER BY plays_count DESC').all(currentId);
  const ranked = candidates
    .map((tr) => {
      let score = 0;
      if (current && tr.artist_id === current.artist_id) score += 12;
      if (current && tr.category === current.category) score += 10;
      if (current && tr.genre === current.genre) score += 6;
      score += (weightMap.get(`category:${(tr.category || '').toLowerCase()}`) || 0) * 2;
      score += Math.min(8, Math.log10((tr.plays_count || 1) + 1) * 2);
      return { tr, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ tr }) => mapTrackRow(tr));

  res.json({ upNext: ranked });
});

// --- DOMTAK VERTEX AI DIRECTOR BRAIN (LYRIA-002 MUSIC + GEMINI 2.5 MULTIMODAL + VOICE-TO-TEXT) ---
const brainUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }
});

app.get('/api/brain/status', (_req, res) => {
  res.json(getBrainStatus());
});

app.post('/api/brain/music/generate', async (req, res) => {
  try {
    const { prompt, negativePrompt, seed } = req.body || {};
    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: 'Music prompt is required' });
    }
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const billing = chargeCredits({ userId: uid, actionType: 'lyria_song', note: `Lyria song: ${String(prompt).slice(0, 60)}` });
    try {
      const result = await generateVertexMusic({
        prompt: String(prompt).trim(),
        negativePrompt: negativePrompt ? String(negativePrompt) : '',
        seed,
        uploadsDir: AUDIO_DIR
      });
      res.json({
        ...result,
        audioUrl: `/uploads/audio/${result.fileName}`,
        billing
      });
    } catch (genErr) {
      refundCredits({ userId: uid, credits: billing.chargedCredits, reason: 'Lyria generation failed' });
      throw genErr;
    }
  } catch (err) {
    res.status(err?.statusCode || 500).json({ error: err?.message || 'Vertex AI Lyria music generation failed' });
  }
});

app.post('/api/brain/transcribe', brainUpload.single('voice'), async (req, res) => {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Voice audio file is required (field: voice)' });
    }
    const result = await transcribeVoiceBrief({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype || 'audio/webm'
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Voice transcription failed' });
  }
});

app.post(
  '/api/brain/direct',
  brainUpload.fields([
    { name: 'songAudio', maxCount: 1 },
    { name: 'voiceBrief', maxCount: 1 },
    { name: 'referenceImage', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const files = req.files || {};
      const songFile = files.songAudio?.[0];
      const voiceFile = files.voiceBrief?.[0];
      const refFile = files.referenceImage?.[0];

      let conversationHistory = [];
      if (req.body?.conversationHistory) {
        try {
          conversationHistory = JSON.parse(req.body.conversationHistory);
        } catch {
          conversationHistory = [];
        }
      }

      const result = await runDirectorBrain({
        songBuffer: songFile?.buffer || null,
        songMime: songFile?.mimetype || 'audio/mpeg',
        voiceBuffer: voiceFile?.buffer || null,
        voiceMime: voiceFile?.mimetype || 'audio/webm',
        refImageBuffer: refFile?.buffer || null,
        refImageMime: refFile?.mimetype || 'image/jpeg',
        textBrief: req.body?.textBrief || '',
        artistName: req.body?.artistName || 'DomTak Artist',
        projectTitle: req.body?.projectTitle || '',
        seasonNumber: Number(req.body?.seasonNumber || 1),
        episodeNumber: Number(req.body?.episodeNumber || 1),
        charactersText: req.body?.charactersText || '',
        conversationHistory,
        format: req.body?.format || 'music_video',
        selectedConceptTitle: req.body?.selectedConceptTitle || ''
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Vertex AI Director Brain failed' });
    }
  }
);

// --- DOMTAK CREATOR STUDIO v3.0 (PERSISTENT DRAFT PROJECTS, EPISODES, COVER, PER-SCENE REGEN & ONE-CLICK PUBLISH) ---
function mapStudioProjectRow(r) {
  if (!r) return null;
  const safeParse = (s, fb) => {
    try {
      return JSON.parse(s || '');
    } catch {
      return fb;
    }
  };
  return {
    id: r.id,
    artistId: r.artist_id,
    creatorName: r.creator_name,
    format: r.format,
    title: r.title,
    titleAr: r.title_ar || r.title,
    description: r.description || '',
    coverUrl: r.cover_url || null,
    audioUrl: r.audio_url || null,
    videoUrl: r.video_url || null,
    status: r.status || 'draft',
    publishedRefType: r.published_ref_type || null,
    publishedRefId: r.published_ref_id || null,
    creditsSpent: Number(r.credits_spent || 0),
    effects: safeParse(r.effects_json, { lut: 'golden_stage', transition: 'cut', subtitles: true }),
    plan: safeParse(r.plan_json, {}),
    chatHistory: safeParse(r.chat_history_json, []),
    episodes: safeParse(r.episodes_json, []),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

app.get('/api/studio/projects', (_req, res) => {
  const rows = db.prepare('SELECT * FROM creator_projects ORDER BY updated_at DESC LIMIT 60').all();
  res.json({ projects: rows.map(mapStudioProjectRow) });
});

app.post('/api/studio/projects', (req, res) => {
  const d = req.body || {};
  const id = `proj-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const format = d.format || 'music_video';
  const title = (d.title || 'Untitled Project').trim();
  const initialEpisodes =
    format === 'ai_series'
      ? [
          {
            id: `ep-${uuidv4().slice(0, 6)}`,
            seasonNumber: 1,
            episodeNumber: 1,
            title: d.episodeTitle || 'الحلقة 1',
            status: 'draft',
            publishedEpisodeId: null,
            scenes: []
          }
        ]
      : [];

  db.prepare(
    `INSERT INTO creator_projects
     (id, artist_id, creator_name, format, title, title_ar, description, cover_url, audio_url, video_url, status, effects_json, plan_json, chat_history_json, episodes_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.artistId || null,
    d.creatorName || 'DomTak Creator',
    format,
    title,
    d.titleAr || title,
    d.description || '',
    d.coverUrl || null,
    d.audioUrl || null,
    d.videoUrl || null,
    JSON.stringify(d.effects || { lut: 'golden_stage', transition: 'cut', subtitles: true }),
    JSON.stringify(d.plan || {}),
    JSON.stringify(d.chatHistory || []),
    JSON.stringify(initialEpisodes),
    now,
    now
  );
  const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(id);
  res.status(201).json({ ok: true, project: mapStudioProjectRow(row) });
});

app.patch('/api/studio/projects/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Project not found' });
  const d = req.body || {};
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE creator_projects SET
      title = ?, title_ar = ?, description = ?, cover_url = ?, audio_url = ?, video_url = ?,
      effects_json = ?, plan_json = ?, chat_history_json = ?, episodes_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    d.title !== undefined ? d.title : existing.title,
    d.titleAr !== undefined ? d.titleAr : existing.title_ar,
    d.description !== undefined ? d.description : existing.description,
    d.coverUrl !== undefined ? d.coverUrl : existing.cover_url,
    d.audioUrl !== undefined ? d.audioUrl : existing.audio_url,
    d.videoUrl !== undefined ? d.videoUrl : existing.video_url,
    d.effects !== undefined ? JSON.stringify(d.effects) : existing.effects_json,
    d.plan !== undefined ? JSON.stringify(d.plan) : existing.plan_json,
    d.chatHistory !== undefined ? JSON.stringify(d.chatHistory) : existing.chat_history_json,
    d.episodes !== undefined ? JSON.stringify(d.episodes) : existing.episodes_json,
    now,
    req.params.id
  );
  const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
  res.json({ ok: true, project: mapStudioProjectRow(row) });
});

app.delete('/api/studio/projects/:id', (req, res) => {
  db.prepare('DELETE FROM creator_projects WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Upload custom cover OR audio directly onto a saved Studio Project
app.post('/api/studio/projects/:id/media', brainUpload.single('file'), (req, res) => {
  const existing = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Project not found' });
  if (!req.file?.buffer) return res.status(400).json({ error: 'File is required' });
  const kind = req.body?.kind === 'audio' ? 'audio' : 'cover';
  const ext = path.extname(req.file.originalname || '') || (kind === 'audio' ? '.mp3' : '.jpg');
  const fileName = `studio-${kind}-${uuidv4().slice(0, 8)}${ext}`;
  const targetDir = kind === 'audio' ? AUDIO_DIR : COVERS_DIR;
  fs.writeFileSync(path.join(targetDir, fileName), req.file.buffer);
  const publicUrl = kind === 'audio' ? `/uploads/audio/${fileName}` : `/uploads/covers/${fileName}`;
  const col = kind === 'audio' ? 'audio_url' : 'cover_url';
  db.prepare(`UPDATE creator_projects SET ${col} = ?, updated_at = ? WHERE id = ?`).run(
    publicUrl,
    new Date().toISOString(),
    req.params.id
  );
  const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
  res.json({ ok: true, url: publicUrl, project: mapStudioProjectRow(row) });
});

// AI Cover Art Generator via Gemini 3 Flash + Modal FLUX.1-dev
app.post('/api/studio/projects/:id/ai-cover', async (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Project not found' });
    const proj = mapStudioProjectRow(existing);
    const coverSpec = await generateCoverPrompt({
      title: proj.title,
      format: proj.format,
      description: req.body?.description || proj.description || proj.plan?.selectedConcept || ''
    });
    res.json({ ok: true, ...coverSpec });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'AI Cover generation failed' });
  }
});

// Per-Scene Regenerate (regenerate ONLY 1 scene without re-rendering the whole project!)
app.post('/api/studio/projects/:id/scenes/:sceneNum/regenerate', async (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Project not found' });
    const proj = mapStudioProjectRow(existing);
    const sceneNum = Number(req.params.sceneNum);
    const scenes = proj.plan?.scenes || [];
    const idx = scenes.findIndex((s) => Number(s.sceneNumber) === sceneNum);
    if (idx === -1) return res.status(404).json({ error: 'Scene not found' });

    const updatedScene = await regenerateSingleScene({
      projectTitle: proj.title,
      format: proj.format,
      scene: scenes[idx],
      instruction: req.body?.instruction || ''
    });
    scenes[idx] = { ...scenes[idx], ...updatedScene, sceneNumber: sceneNum };
    const nextPlan = { ...proj.plan, scenes };
    db.prepare('UPDATE creator_projects SET plan_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextPlan),
      new Date().toISOString(),
      req.params.id
    );
    const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
    res.json({ ok: true, scene: scenes[idx], project: mapStudioProjectRow(row) });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Scene regeneration failed' });
  }
});

// Live Modal GPU Engine Health & File Proxy (serves rendered FLUX PNGs & LTX 2.5 HD MP4s directly to Studio & Platform!)
app.get('/api/modal/health', async (_req, res) => {
  try {
    const health = await getModalHealth();
    res.json({ ok: true, engineUrl: MODAL_ENGINE_URL, ...health });
  } catch (err) {
    res.status(502).json({ ok: false, engineUrl: MODAL_ENGINE_URL, error: err?.message || 'Modal unreachable' });
  }
});

app.get(/^\/api\/modal\/files\/(.+)$/, async (req, res) => {
  try {
    const relPath = req.params[0] || '';
    if (!relPath || relPath.includes('..')) return res.status(400).json({ error: 'Invalid path' });
    const upstream = await fetch(`${MODAL_ENGINE_URL}/files/${relPath}`);
    if (!upstream.ok) return res.status(upstream.status).json({ error: 'File not found on Modal' });
    const ct = upstream.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch (err) {
    res.status(502).json({ error: err?.message || 'Modal file proxy error' });
  }
});

// Start Live Modal GPU Render for a Studio Scene (FLUX.1-Kontext + Gemini Auto-QC + LTX 2.5 H100)
app.post('/api/studio/projects/:id/scenes/:sceneNum/render', (req, res) => {
  const existing = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Project not found' });
  const proj = mapStudioProjectRow(existing);
  const sceneNum = Number(req.params.sceneNum);
  const scenes = Array.isArray(proj.plan?.scenes) ? [...proj.plan.scenes] : [];
  const idx = scenes.findIndex((s) => Number(s.sceneNumber) === sceneNum);
  if (idx === -1) return res.status(404).json({ error: 'Scene not found' });

  const scene = scenes[idx];
  const mode = req.body?.mode === 'keyframe' ? 'keyframe' : 'video';
  const durationSec = Math.max(4, Math.min(10, Number(scene.endSec || 8) - Number(scene.startSec || 0) || 8));

  const uid = getAuthUser(req)?.id || 'demo-creator';
  let billing;
  try {
    billing = chargeCredits({
      userId: uid,
      actionType: mode === 'keyframe' ? 'flux_keyframe' : 'ltx25_video',
      projectId: proj.id,
      note: `${proj.title} — Scene #${sceneNum} (${mode})`
    });
  } catch (billErr) {
    return res.status(billErr?.statusCode || 402).json({
      error: billErr?.message || 'Insufficient credits',
      requiredCredits: billErr?.requiredCredits,
      balanceCredits: billErr?.balanceCredits
    });
  }

  // Resolve local uploaded cover/reference portrait or audio if stored under /uploads/
  const resolveLocalUpload = (urlStr) => {
    if (!urlStr || typeof urlStr !== 'string' || !urlStr.startsWith('/uploads/')) return null;
    const abs = path.join(__dirname, '..', urlStr.replace(/^\//, ''));
    return fs.existsSync(abs) ? abs : null;
  };

  const refImageLocalPath = resolveLocalUpload(proj.coverUrl);
  const audioLocalPath = resolveLocalUpload(proj.audioUrl);

  const job = startSceneRenderJob({
    projectId: proj.id,
    sceneNum,
    mode,
    fluxPrompt: scene.fluxPrompt || proj.plan?.fluxMasterPrompt || scene.ltxPrompt,
    ltxPrompt: scene.ltxPrompt || scene.fluxPrompt,
    aspectRatio: proj.aspectRatio || (proj.format === 'taks_9_16' ? '9:16' : '16:9'),
    durationSeconds: durationSec,
    refImageLocalPath,
    refImageBase64: req.body?.refImageBase64 || null,
    existingModalImagePath: scene.modalImagePath || null,
    audioLocalPath,
    onComplete: async ({ imageUrl, videoUrl, modalImagePath, modalVideoPath, qc }) => {
      const freshRow = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(proj.id);
      if (!freshRow) return;
      const freshProj = mapStudioProjectRow(freshRow);
      const freshScenes = Array.isArray(freshProj.plan?.scenes) ? [...freshProj.plan.scenes] : [];
      const sIdx = freshScenes.findIndex((s) => Number(s.sceneNumber) === sceneNum);
      if (sIdx !== -1) {
        freshScenes[sIdx] = {
          ...freshScenes[sIdx],
          renderedImageUrl: imageUrl || freshScenes[sIdx].renderedImageUrl,
          renderedVideoUrl: videoUrl || freshScenes[sIdx].renderedVideoUrl,
          modalImagePath: modalImagePath || freshScenes[sIdx].modalImagePath,
          modalVideoPath: modalVideoPath || freshScenes[sIdx].modalVideoPath,
          qc: qc || freshScenes[sIdx].qc
        };
      }
      const nextPlan = { ...(freshProj.plan || {}), scenes: freshScenes };
      const nextCover = freshProj.coverUrl || imageUrl || '';
      const nextVideo = videoUrl || freshProj.videoUrl || '';
      db.prepare(
        'UPDATE creator_projects SET plan_json = ?, cover_url = ?, video_url = ?, updated_at = ? WHERE id = ?'
      ).run(JSON.stringify(nextPlan), nextCover, nextVideo, new Date().toISOString(), proj.id);
    }
  });

  res.json({ ok: true, job, billing });
});

// --- CREDITS WALLET & CREATOR KYC VERIFICATION ---
app.get('/api/credits/wallet', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  res.json({ ok: true, wallet: getWalletSummary(uid) });
});

app.post('/api/credits/topup', (req, res) => {
  try {
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const packId = req.body?.packId || 'pack_starter';
    const promoCode = req.body?.promoCode || '';
    const result = topupCredits({ userId: uid, packId, promoCode });
    res.json({ ok: true, ...result, wallet: getWalletSummary(uid) });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Top-up failed' });
  }
});

app.get('/api/credits/promo/:code', (req, res) => {
  const promo = validatePromoCode(req.params.code);
  if (!promo) return res.status(404).json({ ok: false, error: 'Promo code invalid or expired' });
  res.json({ ok: true, promo });
});

app.get('/api/credits/admin-margin', (_req, res) => {
  res.json({ ok: true, margin: getAdminMarginReport() });
});

// --- DYNAMIC ADMIN DASHBOARD CRUD (PACKS, SERVICE PRICING, DISCOUNTS, SECRETS, SETTINGS, KYC, BANK, TEAM RBAC) ---
app.get('/api/admin/config', (_req, res) => {
  const kycSubmissions = db.prepare('SELECT * FROM kyc_verifications ORDER BY submitted_at DESC LIMIT 50').all();
  const bankProfiles = db.prepare('SELECT * FROM creator_payout_profiles ORDER BY updated_at DESC LIMIT 50').all();
  const teamRoles = db
    .prepare('SELECT * FROM admin_team_roles ORDER BY updated_at DESC')
    .all()
    .map((r) => ({
      userId: r.user_id,
      email: r.email,
      displayName: r.display_name,
      adminRole: r.admin_role,
      permissions: JSON.parse(r.permissions_json || '[]'),
      active: Boolean(r.is_active),
      updatedAt: r.updated_at
    }));
  const usersList = db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.role, u.country, u.verification_status, u.created_at,
              COALESCE(w.balance_credits, 0) AS balance_credits
       FROM users u
       LEFT JOIN credit_wallets w ON w.user_id = u.id
       ORDER BY u.created_at DESC
       LIMIT 100`
    )
    .all();

  res.json({
    ok: true,
    packs: listAllPacks(false),
    services: listAllServices(false),
    discounts: listAllDiscounts(),
    secrets: listMaskedSecrets(),
    settings: listAdminSettings(),
    kycSubmissions,
    bankProfiles,
    teamRoles,
    usersList,
    margin: getAdminMarginReport()
  });
});

app.post('/api/admin/team', (req, res) => {
  const { email, displayName, adminRole = 'support', permissions = [], active = true } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return res.status(400).json({ error: 'Team member email is required.' });
  const existingUser = db.prepare('SELECT id, display_name FROM users WHERE email = ?').get(cleanEmail);
  const existingTeam = db.prepare('SELECT user_id FROM admin_team_roles WHERE email = ?').get(cleanEmail);
  const uid = existingTeam?.user_id || existingUser?.id || `adm-${uuidv4().slice(0, 8)}`;
  const name = String(displayName || existingUser?.display_name || cleanEmail.split('@')[0]).trim();
  const permsJson = JSON.stringify(Array.isArray(permissions) ? permissions : []);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO admin_team_roles (user_id, email, display_name, admin_role, permissions_json, is_active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET
       display_name = excluded.display_name,
       admin_role = excluded.admin_role,
       permissions_json = excluded.permissions_json,
       is_active = excluded.is_active,
       updated_at = excluded.updated_at`
  ).run(uid, cleanEmail, name, String(adminRole), permsJson, active ? 1 : 0, now);

  if (existingUser && adminRole === 'super_admin' && active) {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existingUser.id);
  }

  const teamRoles = db
    .prepare('SELECT * FROM admin_team_roles ORDER BY updated_at DESC')
    .all()
    .map((r) => ({
      userId: r.user_id,
      email: r.email,
      displayName: r.display_name,
      adminRole: r.admin_role,
      permissions: JSON.parse(r.permissions_json || '[]'),
      active: Boolean(r.is_active),
      updatedAt: r.updated_at
    }));
  res.json({ ok: true, teamRoles });
});

app.delete('/api/admin/team/:userId', (req, res) => {
  db.prepare('DELETE FROM admin_team_roles WHERE user_id = ?').run(req.params.userId);
  const teamRoles = db
    .prepare('SELECT * FROM admin_team_roles ORDER BY updated_at DESC')
    .all()
    .map((r) => ({
      userId: r.user_id,
      email: r.email,
      displayName: r.display_name,
      adminRole: r.admin_role,
      permissions: JSON.parse(r.permissions_json || '[]'),
      active: Boolean(r.is_active),
      updatedAt: r.updated_at
    }));
  res.json({ ok: true, teamRoles });
});

app.post('/api/admin/users/:userId/credits', (req, res) => {
  const uid = req.params.userId;
  const delta = Math.round(Number(req.body?.delta || 0));
  const note = String(req.body?.note || 'Admin manual credit adjustment').trim();
  if (!delta) return res.status(400).json({ error: 'Non-zero delta is required.' });

  const wallet = ensureWallet(uid, 0);
  const nextBalance = Math.max(0, wallet.balance_credits + delta);
  const now = new Date().toISOString();
  db.prepare('UPDATE credit_wallets SET balance_credits = ?, updated_at = ? WHERE user_id = ?').run(nextBalance, now, uid);
  db.prepare(
    `INSERT INTO credit_ledger (id, user_id, project_id, action_type, credits_delta, balance_after, estimated_api_cost_usd, provider, note, created_at)
     VALUES (?, ?, NULL, 'admin_adjust', ?, ?, 0, 'admin', ?, ?)`
  ).run(`led-${uuidv4().slice(0, 8)}`, uid, delta, nextBalance, note, now);

  res.json({ ok: true, userId: uid, balanceCredits: nextBalance });
});

app.post('/api/admin/secrets', (req, res) => {
  try {
    const secrets = saveAdminSecret(req.body || {});
    res.json({ ok: true, secrets });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Failed to save encrypted secret' });
  }
});

app.post('/api/admin/settings', (req, res) => {
  try {
    const settings = updateAdminSetting(req.body || {});
    res.json({ ok: true, settings });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Failed to update setting' });
  }
});

app.post('/api/admin/bank-profiles/:userId/review', (req, res) => {
  const status = req.body?.status === 'rejected' ? 'rejected' : 'verified';
  db.prepare('UPDATE creator_payout_profiles SET bank_status = ?, updated_at = ? WHERE user_id = ?').run(
    status,
    new Date().toISOString(),
    req.params.userId
  );
  const row = db.prepare('SELECT * FROM creator_payout_profiles WHERE user_id = ?').get(req.params.userId);
  res.json({ ok: true, profile: row });
});

// --- CREATOR MONTHLY EARNINGS, TOP COUNTRIES, TAX (W-8BEN/W-9) & BANK IBAN VERIFICATION ---
app.get('/api/creator/payout-summary', (req, res) => {
  const user = getAuthUser(req);
  const uid = user?.id || 'demo-creator';
  const artistId = user?.artist_id || null;

  const payoutProfile = db.prepare('SELECT * FROM creator_payout_profiles WHERE user_id = ?').get(uid) || null;
  const kyc = db.prepare('SELECT * FROM kyc_verifications WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 1').get(uid) || null;
  const sec = db.prepare('SELECT * FROM user_security_2fa WHERE user_id = ?').get(uid) || null;

  // Aggregate real streams/views & top countries from play_events + transactions
  const playStats = artistId
    ? db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN pe.mode IN ('audio', 'car_mode') THEN 1 ELSE 0 END), 0) AS audio_plays,
             COALESCE(SUM(CASE WHEN pe.mode = 'video' THEN 1 ELSE 0 END), 0) AS video_views
           FROM play_events pe
           JOIN tracks t ON t.id = pe.track_id
           WHERE t.artist_id = ?`
        )
        .get(artistId)
    : db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN mode IN ('audio', 'car_mode') THEN 1 ELSE 0 END), 0) AS audio_plays,
             COALESCE(SUM(CASE WHEN mode = 'video' THEN 1 ELSE 0 END), 0) AS video_views
           FROM play_events`
        )
        .get();

  const tipsRow = artistId
    ? db.prepare('SELECT COALESCE(SUM(amount_usd), 0) AS total FROM transactions WHERE artist_id = ?').get(artistId)
    : db.prepare('SELECT COALESCE(SUM(amount_usd), 0) AS total FROM transactions').get();

  const topCountries = artistId
    ? db
        .prepare(
          `SELECT pe.country, COUNT(*) AS views,
                  ROUND(SUM(CASE WHEN pe.mode = 'video' THEN 0.012 ELSE 0.004 END), 2) AS revenue_usd
           FROM play_events pe
           JOIN tracks t ON t.id = pe.track_id
           WHERE t.artist_id = ?
           GROUP BY pe.country
           ORDER BY views DESC
           LIMIT 8`
        )
        .all(artistId)
    : db
        .prepare(
          `SELECT country, COUNT(*) AS views,
                  ROUND(SUM(CASE WHEN mode = 'video' THEN 0.012 ELSE 0.004 END), 2) AS revenue_usd
           FROM play_events
           GROUP BY country
           ORDER BY views DESC
           LIMIT 8`
        )
        .all();

  const audioRev = Number(((playStats?.audio_plays || 0) * 0.004).toFixed(2));
  const videoRev = Number(((playStats?.video_views || 0) * 0.012).toFixed(2));
  const adShareRev = Number(((audioRev + videoRev) * 0.55).toFixed(2));
  const tipsRev = Number((tipsRow?.total || 0).toFixed(2));
  const grossUsd = Number((audioRev + videoRev + adShareRev + tipsRev).toFixed(2));

  const statement = computeCreatorMonthlyStatement({ grossUsd, payoutProfile });

  res.json({
    ok: true,
    userId: uid,
    kycStatus: kyc?.status || 'unverified',
    kycLegalName: kyc?.full_legal_name || '',
    twofaEnabled: Boolean(sec?.twofa_enabled),
    twofaMethod: sec?.twofa_method || 'whatsapp',
    payoutProfile,
    revenueSources: {
      audioStreams: { count: playStats?.audio_plays || 0, revenueUsd: audioRev },
      videoViews: { count: playStats?.video_views || 0, revenueUsd: videoRev },
      adRevenueShareUsd: adShareRev,
      tipsAndLicensesUsd: tipsRev
    },
    topCountries,
    statement
  });
});

app.post('/api/creator/tax-form', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const { taxResidency = 'non_us', taxFormType = 'W-8BEN', taxIdLast4 = '', signedName = '' } = req.body || {};
  if (!String(signedName).trim()) {
    return res.status(400).json({ error: 'Electronic signature (full legal name) is required.' });
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO creator_payout_profiles (user_id, tax_residency, tax_form_type, tax_form_signed, tax_id_last4, tax_signed_name, tax_signed_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       tax_residency = excluded.tax_residency,
       tax_form_type = excluded.tax_form_type,
       tax_form_signed = 1,
       tax_id_last4 = excluded.tax_id_last4,
       tax_signed_name = excluded.tax_signed_name,
       tax_signed_at = excluded.tax_signed_at,
       updated_at = excluded.updated_at`
  ).run(uid, taxResidency, taxFormType, String(taxIdLast4).slice(-4), String(signedName).trim(), now, now);

  const profile = db.prepare('SELECT * FROM creator_payout_profiles WHERE user_id = ?').get(uid);
  res.json({ ok: true, payoutProfile: profile });
});

app.post('/api/creator/bank-account', brainUpload.single('ibanCert'), async (req, res) => {
  try {
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const {
      payoutRail = 'swift_iban',
      bankName = '',
      accountHolderName = '',
      ibanOrAccount = '',
      swiftBic = '',
      bankCountry = ''
    } = req.body || {};

    if (!bankName.trim() || !accountHolderName.trim() || !ibanOrAccount.trim()) {
      return res.status(400).json({ error: 'Bank name, account holder name, and IBAN/Account are required.' });
    }

    let ibanCertUrl = '';
    let aiMatchStatus = 'pending_review';
    let aiMatchNote = 'Awaiting Admin review';

    if (req.file?.buffer) {
      const ext = (path.extname(req.file.originalname || '.png') || '.png').replace(/[^.a-zA-Z0-9]/g, '');
      const fname = `iban-${uuidv4().slice(0, 8)}${ext}`;
      fs.writeFileSync(path.join(IMAGES_DIR, fname), req.file.buffer);
      ibanCertUrl = `/uploads/images/${fname}`;

      // If image uploaded, run Gemini 3.8 Flash Vision check to cross-verify account holder name & IBAN!
      if ((req.file.mimetype || '').startsWith('image/')) {
        try {
          const qc = await verifyImageWithGeminiQC({
            imageBase64: req.file.buffer.toString('base64'),
            mimeType: req.file.mimetype,
            expectedText: `${accountHolderName.trim()} | ${ibanOrAccount.trim()}`
          });
          aiMatchStatus = qc?.passed ? 'ai_matched' : 'ai_flagged';
          aiMatchNote = qc?.reason || qc?.detectedText || 'AI inspected IBAN certificate';
        } catch {
          aiMatchStatus = 'pending_review';
        }
      }
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO creator_payout_profiles (
         user_id, payout_rail, bank_name, account_holder_name, iban_or_account, swift_bic,
         bank_country, iban_cert_url, ai_match_status, ai_match_note, bank_status, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?)
       ON CONFLICT(user_id) DO UPDATE SET
         payout_rail = excluded.payout_rail,
         bank_name = excluded.bank_name,
         account_holder_name = excluded.account_holder_name,
         iban_or_account = excluded.iban_or_account,
         swift_bic = excluded.swift_bic,
         bank_country = excluded.bank_country,
         iban_cert_url = CASE WHEN excluded.iban_cert_url != '' THEN excluded.iban_cert_url ELSE creator_payout_profiles.iban_cert_url END,
         ai_match_status = excluded.ai_match_status,
         ai_match_note = excluded.ai_match_note,
         bank_status = 'pending_review',
         updated_at = excluded.updated_at`
    ).run(
      uid,
      payoutRail,
      bankName.trim(),
      accountHolderName.trim(),
      ibanOrAccount.trim(),
      swiftBic.trim(),
      bankCountry.trim(),
      ibanCertUrl,
      aiMatchStatus,
      aiMatchNote,
      now
    );

    const profile = db.prepare('SELECT * FROM creator_payout_profiles WHERE user_id = ?').get(uid);
    res.json({ ok: true, payoutProfile: profile });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed to save bank account' });
  }
});

app.post('/api/admin/packs', (req, res) => {
  try {
    const pack = upsertPack(req.body || {});
    res.json({ ok: true, pack, packs: listAllPacks(false) });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Failed to save pack' });
  }
});

app.delete('/api/admin/packs/:id', (req, res) => {
  deletePack(req.params.id);
  res.json({ ok: true, packs: listAllPacks(false) });
});

app.post('/api/admin/services', (req, res) => {
  try {
    const service = upsertService(req.body || {});
    res.json({ ok: true, service, services: listAllServices(false) });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Failed to save service pricing' });
  }
});

app.delete('/api/admin/services/:actionType', (req, res) => {
  deleteService(req.params.actionType);
  res.json({ ok: true, services: listAllServices(false) });
});

app.post('/api/admin/discounts', (req, res) => {
  try {
    const discount = upsertDiscount(req.body || {});
    res.json({ ok: true, discount, discounts: listAllDiscounts() });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Failed to save discount' });
  }
});

app.delete('/api/admin/discounts/:id', (req, res) => {
  deleteDiscount(req.params.id);
  res.json({ ok: true, discounts: listAllDiscounts() });
});

app.get('/api/kyc/status', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const latest = db
    .prepare('SELECT * FROM kyc_verifications WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 1')
    .get(uid);
  const all = db
    .prepare('SELECT * FROM kyc_verifications ORDER BY submitted_at DESC LIMIT 20')
    .all();
  res.json({
    ok: true,
    userId: uid,
    status: latest?.status || 'unverified',
    kyc: latest || null,
    recentSubmissions: all
  });
});

// --- CREATOR EMAIL OTP + 2FA SECURITY (GOOGLE AUTHENTICATOR TOTP / PHONE SMS) ---
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function generateBase32Secret(bytes = 20) {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32ToBuffer(b32) {
  const clean = String(b32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotp(secretBase32, counter) {
  const key = base32ToBuffer(secretBase32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1000000).padStart(6, '0');
}

function verifyTotpCode(secretBase32, userCode) {
  const cleanCode = String(userCode || '').replace(/\D/g, '');
  if (cleanCode.length !== 6) return false;
  const step = Math.floor(Date.now() / 1000 / 30);
  for (const delta of [-1, 0, 1]) {
    if (computeTotp(secretBase32, step + delta) === cleanCode) return true;
  }
  return false;
}

const pendingEmailOtps = new Map();
const pending2faSessions = new Map();

app.post('/api/verify/email/send', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  const code = String(crypto.randomInt(100000, 999999));
  pendingEmailOtps.set(uid, { email, code, expiresAt: Date.now() + 10 * 60 * 1000, verified: false });
  res.json({
    ok: true,
    email,
    devCode: process.env.NODE_ENV === 'production' ? undefined : code,
    message: 'Verification code sent to your email.'
  });
});

app.post('/api/verify/email/confirm', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const code = String(req.body?.code || '').replace(/\D/g, '');
  const entry = pendingEmailOtps.get(uid);
  if (!entry || Date.now() > entry.expiresAt) {
    return res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
  }
  if (entry.code !== code) {
    return res.status(400).json({ error: 'Invalid 6-digit email verification code.' });
  }
  entry.verified = true;
  res.json({ ok: true, email: entry.email, verified: true });
});

async function sendWhatsAppOtp({ phone, code, lang = 'ar' }) {
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '');
  const customApiUrl = String(getDecryptedSecret('WHATSAPP_OTP_API_URL') || process.env.WHATSAPP_OTP_API_URL || '').trim();
  const customApiKey = String(getDecryptedSecret('WHATSAPP_OTP_API_KEY') || process.env.WHATSAPP_OTP_API_KEY || '').trim();
  const senderId = String(getDecryptedSecret('WHATSAPP_OTP_SENDER') || process.env.WHATSAPP_OTP_SENDER || '').trim();

  // 1) Parent Company Custom WhatsApp OTP Gateway API (configured live in /admin Secrets Vault)
  if (customApiUrl) {
    const resp = await fetch(customApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(customApiKey ? { Authorization: `Bearer ${customApiKey}`, 'X-API-Key': customApiKey } : {})
      },
      body: JSON.stringify({
        phone: cleanPhone,
        sender: senderId || undefined,
        code,
        lang,
        app: 'DomTak',
        message:
          lang === 'ar'
            ? `رمز التحقق الخاص بك في دُم تَك هو: ${code} (صالح لمدة 10 دقائق)`
            : `Your DomTak verification code is: ${code} (valid for 10 minutes)`
      })
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(`WhatsApp OTP API error (${resp.status}): ${txt.slice(0, 120)}`);
    }
    return { deliveredVia: 'company_whatsapp_api' };
  }

  // 2) Direct Meta WhatsApp Cloud API (if configured)
  const waPhoneId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const waToken = String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const waTemplate = String(process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'domtak_otp').trim();
  if (waPhoneId && waToken) {
    const resp = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${waToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: waTemplate,
          language: { code: lang === 'ar' ? 'ar' : 'en_US' },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: code }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
          ]
        }
      })
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(`Meta WhatsApp Cloud API error (${resp.status}): ${txt.slice(0, 120)}`);
    }
    return { deliveredVia: 'meta_whatsapp_cloud' };
  }

  // 3) Local dev preview mode until company WhatsApp API URL/key is attached
  return { deliveredVia: 'local_preview' };
}

app.post('/api/verify/2fa/setup', async (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const method = req.body?.method === 'whatsapp' ? 'whatsapp' : 'authenticator';
  if (method === 'authenticator') {
    const emailLabel = String(req.body?.email || getAuthUser(req)?.email || 'creator@domtak.ai').trim();
    const secret = generateBase32Secret(20);
    const otpauthUrl = `otpauth://totp/DomTak:${encodeURIComponent(emailLabel)}?secret=${secret}&issuer=DomTak&algorithm=SHA1&digits=6&period=30`;
    pending2faSessions.set(uid, { method: 'authenticator', secret, verified: false, expiresAt: Date.now() + 15 * 60 * 1000 });
    return res.json({ ok: true, method: 'authenticator', secret, otpauthUrl });
  }
  const phone = String(req.body?.phone || '').trim();
  const lang = req.body?.lang === 'en' ? 'en' : 'ar';
  if (!phone || phone.replace(/\D/g, '').length < 7) {
    return res.status(400).json({ error: 'Valid WhatsApp phone number with country code is required.' });
  }
  const code = String(crypto.randomInt(100000, 999999));
  try {
    const delivery = await sendWhatsAppOtp({ phone, code, lang });
    pending2faSessions.set(uid, { method: 'whatsapp', phone, code, verified: false, expiresAt: Date.now() + 10 * 60 * 1000 });
    return res.json({
      ok: true,
      method: 'whatsapp',
      phone,
      deliveredVia: delivery.deliveredVia,
      devCode: delivery.deliveredVia === 'local_preview' ? code : undefined,
      message:
        delivery.deliveredVia === 'local_preview'
          ? 'WhatsApp OTP ready (local preview mode until company WhatsApp API URL is configured).'
          : 'WhatsApp OTP verification code sent.'
    });
  } catch (err) {
    return res.status(502).json({ error: err?.message || 'Failed to send WhatsApp OTP.' });
  }
});

app.post('/api/verify/2fa/confirm', (req, res) => {
  const uid = getAuthUser(req)?.id || 'demo-creator';
  const code = String(req.body?.code || '').replace(/\D/g, '');
  const sess = pending2faSessions.get(uid);
  if (!sess || Date.now() > sess.expiresAt) {
    return res.status(400).json({ error: '2FA session expired. Please restart 2FA setup.' });
  }
  const ok = sess.method === 'authenticator' ? verifyTotpCode(sess.secret, code) : sess.code === code;
  if (!ok) {
    return res.status(400).json({ error: 'Invalid 6-digit 2FA code. Please try again.' });
  }
  sess.verified = true;
  res.json({ ok: true, method: sess.method, phone: sess.phone || '', verified: true });
});

app.post(
  '/api/kyc/submit',
  brainUpload.fields([
    { name: 'idFront', maxCount: 1 },
    { name: 'selfie', maxCount: 1 }
  ]),
  (req, res) => {
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const {
      entityType = 'creator',
      fullLegalName,
      country = 'Jordan',
      idDocumentType = 'national_id',
      idDocumentLast4 = '',
      companyLegalName = '',
      companyDomain = '',
      corporateEmail = '',
      commercialRegNumber = '',
      taxId = '',
      isrcPrefix = '',
      representativeRole = '',
      verifiedEmail = '',
      twoFaMethod = '',
      twoFaPhone = '',
      voiceConsentSigned = 'true',
      voiceConsentPhrase = 'I authorize DomTak.ai to verify my identity and protect my rights.'
    } = req.body || {};

    const cleanEntityType = entityType === 'studio' ? 'studio' : 'creator';

    if (!fullLegalName || !String(fullLegalName).trim()) {
      return res.status(400).json({
        error:
          cleanEntityType === 'studio'
            ? 'Authorized Representative full legal name is required.'
            : 'Full legal name is required for KYC verification.'
      });
    }

    const cleanDomain = String(companyDomain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];
    const cleanCorpEmail = String(corporateEmail || '').trim().toLowerCase();

    if (cleanEntityType === 'studio') {
      if (!String(companyLegalName).trim() || !cleanDomain || !cleanCorpEmail || !String(commercialRegNumber).trim()) {
        return res.status(400).json({
          error: 'Studio Label verification requires Company Legal Name, Official Domain, Corporate Email, and Commercial Registration Number.'
        });
      }
      const freeDomains = new Set(['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com', 'aol.com']);
      if (freeDomains.has(cleanDomain)) {
        return res.status(400).json({
          error: 'Studio Label verification requires an official company domain (free webmail domains like gmail.com are not accepted).'
        });
      }
      if (!cleanCorpEmail.endsWith(`@${cleanDomain}`)) {
        return res.status(400).json({
          error: `Corporate email (${cleanCorpEmail}) must match the official Studio domain (@${cleanDomain}).`
        });
      }
    }

    const files = req.files || {};
    const saveKycFile = (fileObj, prefix) => {
      if (!fileObj?.buffer) return '';
      const ext = (path.extname(fileObj.originalname || '.jpg') || '.jpg').replace(/[^.a-zA-Z0-9]/g, '');
      const fname = `${prefix}-${uuidv4().slice(0, 8)}${ext}`;
      const target = path.join(IMAGES_DIR, fname);
      fs.writeFileSync(target, fileObj.buffer);
      return `/uploads/images/${fname}`;
    };

    const idFrontUrl = saveKycFile(files.idFront?.[0], cleanEntityType === 'studio' ? 'kyb-reg' : 'kyc-id');
    const selfieUrl = saveKycFile(files.selfie?.[0], 'kyc-live-selfie');
    const kycId = `kyc-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const consentInt = String(voiceConsentSigned) === 'true' || voiceConsentSigned === true ? 1 : 0;

    db.prepare(
      `INSERT INTO kyc_verifications (
        id, user_id, entity_type, full_legal_name, country, id_document_type, id_document_last4,
        company_legal_name, company_domain, corporate_email, commercial_reg_number, tax_id, isrc_prefix, representative_role,
        verified_email, two_fa_method, two_fa_phone,
        id_front_url, selfie_url, voice_consent_signed, voice_consent_phrase,
        status, reviewer_note, submitted_at, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', '', ?, NULL)`
    ).run(
      kycId,
      uid,
      cleanEntityType,
      String(fullLegalName).trim(),
      String(country).trim(),
      cleanEntityType === 'studio' ? 'commercial_registry' : '2fa_liveness',
      String(idDocumentLast4).slice(-4),
      String(companyLegalName).trim(),
      cleanDomain,
      cleanCorpEmail,
      String(commercialRegNumber).trim(),
      String(taxId).trim(),
      String(isrcPrefix).trim().toUpperCase(),
      String(representativeRole).trim(),
      String(verifiedEmail).trim().toLowerCase(),
      String(twoFaMethod).trim(),
      String(twoFaPhone).trim(),
      idFrontUrl,
      selfieUrl,
      consentInt,
      String(voiceConsentPhrase).trim(),
      now
    );

    if (uid !== 'demo-creator') {
      db.prepare("UPDATE users SET verification_status = 'pending_review' WHERE id = ?").run(uid);
    }

    const row = db.prepare('SELECT * FROM kyc_verifications WHERE id = ?').get(kycId);
    res.status(201).json({ ok: true, kyc: row, wallet: getWalletSummary(uid) });
  }
);

app.post('/api/kyc/:id/review', (req, res) => {
  const existing = db.prepare('SELECT * FROM kyc_verifications WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'KYC submission not found' });
  const decision = req.body?.status === 'rejected' ? 'rejected' : 'approved';
  const note = String(req.body?.reviewerNote || (decision === 'approved' ? 'Identity & Voice Consent verified.' : 'Please resubmit clearer ID photo.'));
  const now = new Date().toISOString();

  // Zero-Retention Privacy Policy: immediately purge raw ID document & live selfie images upon verification decision
  for (const mediaUrl of [existing.id_front_url, existing.selfie_url]) {
    if (mediaUrl && String(mediaUrl).startsWith('/uploads/images/')) {
      const targetPath = path.join(IMAGES_DIR, path.basename(String(mediaUrl)));
      try {
        if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      } catch {
        // ignore fs cleanup error
      }
    }
  }

  db.prepare(
    `UPDATE kyc_verifications
     SET status = ?, reviewer_note = ?, reviewed_at = ?, id_front_url = '', selfie_url = ''
     WHERE id = ?`
  ).run(decision, note, now, existing.id);
  if (existing.user_id !== 'demo-creator') {
    db.prepare('UPDATE users SET verification_status = ? WHERE id = ?').run(
      decision === 'approved' ? 'verified' : 'rejected',
      existing.user_id
    );
  }
  const updated = db.prepare('SELECT * FROM kyc_verifications WHERE id = ?').get(existing.id);
  res.json({ ok: true, kyc: updated });
});

app.get('/api/studio/render-jobs/:jobId', (req, res) => {
  const job = getRenderJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Render job not found' });
  const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(job.projectId);
  res.json({ ok: true, job, project: row ? mapStudioProjectRow(row) : null });
});

app.get('/api/studio/projects/:id/render-jobs', (req, res) => {
  res.json({ ok: true, jobs: listProjectRenderJobs(req.params.id) });
});

// One-Click Publish Project (or Specific Episode of a Series!) to Live DomTak.ai Platform!
app.post('/api/studio/projects/:id/publish', (req, res) => {
  const existing = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Project not found' });
  const proj = mapStudioProjectRow(existing);
  const now = new Date().toISOString();
  const { episodeId } = req.body || {};

  // Ensure valid creator/artist ID
  const fallbackArtist = db.prepare('SELECT id, name FROM artists LIMIT 1').get();
  const artistId = proj.artistId || fallbackArtist?.id || 'artist-nova9';
  const creatorName = proj.creatorName || fallbackArtist?.name || 'DomTak Creator';

  // CASE A: Publish an AI Series (and optionally a specific Episode!)
  if (proj.format === 'ai_series') {
    let seriesId = proj.publishedRefId;
    if (!seriesId) {
      seriesId = `series-${uuidv4().slice(0, 8)}`;
      const maxSeason = Math.max(1, ...proj.episodes.map((ep) => Number(ep.seasonNumber || 1)));
      db.prepare(
        `INSERT INTO series (id, creator_id, creator_name, title, title_ar, description, description_ar, poster_url, banner_url, genre, genre_ar, language, release_year, total_seasons, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'AI Drama Series', 'مسلسل AI أصلي', 'Arabic', 2026, ?, ?)`
      ).run(
        seriesId,
        artistId,
        creatorName,
        proj.title,
        proj.titleAr || proj.title,
        proj.description || proj.plan?.selectedConcept || 'AI Original Series on DomTak.ai',
        proj.description || proj.plan?.selectedConcept || 'مسلسل AI أصلي على دُم تَك',
        proj.coverUrl || null,
        proj.coverUrl || null,
        maxSeason,
        now
      );
    }

    let episodes = [...proj.episodes];
    if (episodeId) {
      const epIdx = episodes.findIndex((e) => e.id === episodeId);
      if (epIdx !== -1) {
        const ep = episodes[epIdx];
        const liveEpId = ep.publishedEpisodeId || `ep-live-${uuidv4().slice(0, 8)}`;
        if (!ep.publishedEpisodeId) {
          db.prepare(
            `INSERT INTO series_episodes (id, series_id, season_number, episode_number, title, title_ar, synopsis, synopsis_ar, video_url, thumbnail_url, duration_sec, views_count, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
          ).run(
            liveEpId,
            seriesId,
            Number(ep.seasonNumber || 1),
            Number(ep.episodeNumber || 1),
            ep.title || `Episode ${ep.episodeNumber || 1}`,
            ep.title || `الحلقة ${ep.episodeNumber || 1}`,
            ep.synopsis || proj.description || '',
            ep.synopsis || proj.description || '',
            ep.videoUrl || proj.videoUrl || 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
            proj.coverUrl || null,
            300,
            now
          );
        }
        episodes[epIdx] = { ...ep, status: 'published', publishedEpisodeId: liveEpId };
      }
    }

    db.prepare(
      `UPDATE creator_projects SET status = 'published', published_ref_type = 'series', published_ref_id = ?, episodes_json = ?, updated_at = ? WHERE id = ?`
    ).run(seriesId, JSON.stringify(episodes), now, proj.id);

    const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(proj.id);
    return res.json({
      ok: true,
      publishedTo: episodeId ? 'series_episode' : 'series',
      publishedId: seriesId,
      project: mapStudioProjectRow(row)
    });
  }

  // CASE B: Publish a 9:16 Tak / Reel directly to TaksFeed!
  if (proj.format === 'taks_9_16') {
    const takId = proj.publishedRefId || `tak-${uuidv4().slice(0, 8)}`;
    if (!proj.publishedRefId) {
      db.prepare(
        `INSERT INTO taks (id, creator_id, creator_name, title, title_ar, caption, caption_ar, video_url, poster_url, category, mood, language, duration_sec, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Music Video', 'Trending', 'Arabic', 24, ?)`
      ).run(
        takId,
        artistId,
        creatorName,
        proj.title,
        proj.titleAr || proj.title,
        proj.description || proj.plan?.selectedConcept || '',
        proj.description || proj.plan?.selectedConcept || '',
        proj.videoUrl || 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        proj.coverUrl || null,
        now
      );
    }
    db.prepare(
      `UPDATE creator_projects SET status = 'published', published_ref_type = 'tak', published_ref_id = ?, updated_at = ? WHERE id = ?`
    ).run(takId, now, proj.id);
    const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(proj.id);
    return res.json({ ok: true, publishedTo: 'taks', publishedId: takId, project: mapStudioProjectRow(row) });
  }

  // CASE C: Publish Audio Song / Music Video / Live Concert / Short Film / Feature Film / Comedy Sketch / Documentary to Tracks!
  const categoryMap = {
    audio_song: 'Music Video',
    music_video: 'Music Video',
    live_concert: 'Music Video',
    short_film: 'AI Short Film',
    feature_film: 'AI Short Film',
    comedy_sketch: 'AI Comedy Sketches',
    documentary: 'AI Documentary'
  };
  const trackId = proj.publishedRefId || `track-${uuidv4().slice(0, 8)}`;
  const hasVideo = proj.format !== 'audio_song' ? 1 : 0;
  if (!proj.publishedRefId) {
    db.prepare(
      `INSERT INTO tracks (id, artist_id, title, genre, category, release_type, duration_sec, audio_url, video_url, has_video, cover_url, cover_gradient, is_ai_generated, ai_model_used, license_price_usd, plays_count, likes_count, created_at)
       VALUES (?, ?, ?, 'AI Pop', ?, 'Single', 180, ?, ?, ?, ?, 'from-violet-700 via-fuchsia-900 to-zinc-950', 1, 'DomTak Gemini + LTX 2.5', 49, 0, 0, ?)`
    ).run(
      trackId,
      artistId,
      proj.title,
      categoryMap[proj.format] || 'Music Video',
      proj.audioUrl || '/uploads/audio/demo.mp3',
      hasVideo ? proj.videoUrl || 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4' : null,
      hasVideo,
      proj.coverUrl || null,
      now
    );
  }
  db.prepare(
    `UPDATE creator_projects SET status = 'published', published_ref_type = 'track', published_ref_id = ?, updated_at = ? WHERE id = ?`
  ).run(trackId, now, proj.id);
  const row = db.prepare('SELECT * FROM creator_projects WHERE id = ?').get(proj.id);
  res.json({ ok: true, publishedTo: 'tracks', publishedId: trackId, project: mapStudioProjectRow(row) });
});

// --- DOMTAK INDEPENDENT MEDIA ENGINE (PROMPT DIRECTOR + MODAL JOBS) ---
app.get('/api/engine/status', (_req, res) => {
  res.json(getMediaEngineStatus());
});

app.post('/api/engine/prompt-preview', (req, res) => {
  const compiled = compileDomTakPrompts(req.body || {});
  res.json(compiled);
});

app.get('/api/engine/jobs', (_req, res) => {
  const rows = db.prepare('SELECT * FROM media_jobs ORDER BY created_at DESC LIMIT 30').all();
  res.json({
    jobs: rows.map((r) => ({
      id: r.id,
      creatorId: r.creator_id,
      jobType: r.job_type,
      targetType: r.target_type,
      targetId: r.target_id,
      promptRaw: r.prompt_raw,
      compiledFluxPrompt: r.compiled_flux_prompt,
      compiledLtxPrompt: r.compiled_ltx_prompt,
      stagePreset: r.stage_preset,
      outfit: r.outfit,
      status: r.status,
      modalCallId: r.modal_call_id,
      outputUrl: r.output_url,
      errorMessage: r.error_message,
      createdAt: r.created_at
    }))
  });
});

app.post('/api/engine/jobs', async (req, res) => {
  const {
    creatorId = 'artist-nova',
    jobType = 'video',
    targetType = 'general',
    targetId = null,
    idea = '',
    triggerWord = 'the artist',
    outfit = 'a tailored matte-black jacket with subtle silver accents',
    stagePreset = 'arena_neon',
    mode = 'singer_walk',
    instrumentRole = 'Arabic oud player',
    audioUrl = null,
    width = 768,
    height = 448,
    numFrames = 121
  } = req.body || {};

  const allowedTypes = new Set(['image', 'video', 'stems', 'train_lora', 'series_scene', 'live_stage_kit']);
  if (!allowedTypes.has(jobType)) {
    return res.status(400).json({ error: 'Invalid jobType' });
  }

  const compiled = compileDomTakPrompts({ idea, triggerWord, outfit, stagePreset, mode, instrumentRole });
  const id = `job-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();

  let dispatchResult = { dispatched: false, status: 'queued_awaiting_modal_deploy', modalCallId: null };
  try {
    if (jobType === 'stems' && audioUrl) {
      dispatchResult = await dispatchToModalEngine('/stems', { audioUrl, jobId: id });
    } else if (jobType === 'image') {
      dispatchResult = await dispatchToModalEngine('/image', {
        prompt: compiled.fluxSingerPrompt,
        width,
        height,
        jobId: id
      });
    } else if (jobType === 'video' || jobType === 'series_scene') {
      dispatchResult = await dispatchToModalEngine('/video', {
        prompt: compiled.ltxPrompt,
        width,
        height,
        numFrames,
        jobId: id
      });
    }
  } catch (err) {
    dispatchResult = {
      dispatched: false,
      status: 'failed',
      modalCallId: null,
      error: err instanceof Error ? err.message : String(err)
    };
  }

  db.prepare(`
    INSERT INTO media_jobs (
      id, creator_id, job_type, target_type, target_id, prompt_raw, compiled_flux_prompt, compiled_ltx_prompt,
      stage_preset, outfit, status, modal_call_id, output_url, result_json, error_message, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
  `).run(
    id,
    creatorId,
    jobType,
    targetType,
    targetId,
    String(idea || '').trim(),
    compiled.fluxSingerPrompt,
    compiled.ltxPrompt,
    stagePreset,
    outfit,
    dispatchResult.status,
    dispatchResult.modalCallId || null,
    dispatchResult.error || null,
    now,
    now
  );

  res.status(201).json({
    job: {
      id,
      jobType,
      status: dispatchResult.status,
      modalCallId: dispatchResult.modalCallId || null,
      compiledPrompts: compiled
    }
  });
});

app.post('/api/taks/event', (req, res) => {
  const { takId, eventType, watchMs = 0, durationMs = 24000, sessionId = 'anon-guest' } = req.body || {};
  if (!takId || !eventType || (eventType !== 'unlike' && !(eventType in BEHAVIOR_WEIGHTS))) {
    return res.status(400).json({ error: 'Valid takId and eventType required.' });
  }

  const tak = db.prepare('SELECT * FROM short_videos WHERE id = ?').get(takId);
  if (!tak) return res.status(404).json({ error: 'Tak not found.' });

  const user = getAuthUser(req);
  const userKey = user?.id ? `user:${user.id}` : `sess:${String(sessionId).trim()}`;
  const weight = eventType === 'unlike' ? -2 : BEHAVIOR_WEIGHTS[eventType];
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO user_behavior_events (id, user_key, content_type, content_id, event_type, watch_ms, duration_ms, weight, created_at)
    VALUES (?, ?, 'short_video', ?, ?, ?, ?, ?, ?)
  `).run(`ev-${uuidv4().slice(0, 10)}`, userKey, takId, eventType, Number(watchMs) || 0, Number(durationMs) || 24000, weight, now);

  // Increment/decrement counters on the Tak itself
  if (eventType === 'like') {
    db.prepare('UPDATE short_videos SET likes_count = likes_count + 1 WHERE id = ?').run(takId);
  } else if (eventType === 'unlike') {
    db.prepare('UPDATE short_videos SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(takId);
  } else if (eventType === 'replay_loop') {
    db.prepare('UPDATE short_videos SET replays_count = replays_count + 1, views_count = views_count + 1 WHERE id = ?').run(takId);
  } else if (eventType === 'dwell_50' || eventType === 'complete_100') {
    db.prepare('UPDATE short_videos SET views_count = views_count + 1 WHERE id = ?').run(takId);
  }

  // Upsert user affinity weights across category, mood, creator, and tags
  const upsertWeight = db.prepare(`
    INSERT INTO user_interest_weights (user_key, dimension_type, dimension_value, score, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_key, dimension_type, dimension_value)
    DO UPDATE SET score = score + excluded.score, updated_at = excluded.updated_at
  `);

  upsertWeight.run(userKey, 'category', tak.category, weight, now);
  if (tak.mood) upsertWeight.run(userKey, 'mood', tak.mood, weight * 0.7, now);
  upsertWeight.run(userKey, 'creator', tak.creator_id, weight * 0.8, now);
  for (const tag of (tak.tags || '').split(',').map((t) => t.trim()).filter(Boolean)) {
    upsertWeight.run(userKey, 'tag', tag, weight * 0.5, now);
  }

  const updatedTak = db.prepare('SELECT views_count, likes_count, replays_count FROM short_videos WHERE id = ?').get(takId);
  const topInterests = db
    .prepare(
      "SELECT dimension_value AS category, score FROM user_interest_weights WHERE user_key = ? AND dimension_type = 'category' AND score > 0 ORDER BY score DESC LIMIT 3"
    )
    .all(userKey);

  res.json({
    ok: true,
    eventType,
    weightApplied: weight,
    takStats: {
      views: updatedTak.views_count,
      likes: updatedTak.likes_count,
      replays: updatedTak.replays_count
    },
    topInterests
  });
});

// --- AI SERIES (SHOWS, SEASONS, EPISODES & CONTINUE WATCHING) ---
app.get('/api/series', (req, res) => {
  const user = getAuthUser(req);
  const sessionId = String(req.query.sessionId || 'anon-guest').trim();
  const userKey = user?.id ? `user:${user.id}` : `sess:${sessionId}`;

  const shows = db.prepare('SELECT * FROM series ORDER BY created_at DESC').all();
  const allEpisodes = db
    .prepare('SELECT * FROM series_episodes ORDER BY season_number ASC, episode_number ASC')
    .all();
  const progressRows = db
    .prepare('SELECT * FROM watch_progress WHERE user_key = ? ORDER BY updated_at DESC')
    .all(userKey);

  const progressMap = new Map(progressRows.map((p) => [p.episode_id, p]));

  const payload = shows.map((s) => {
    const eps = allEpisodes
      .filter((e) => e.series_id === s.id)
      .map((e) => {
        const prog = progressMap.get(e.id);
        return {
          id: e.id,
          seriesId: e.series_id,
          seasonNumber: e.season_number,
          episodeNumber: e.episode_number,
          title: e.title,
          titleAr: e.title_ar,
          description: e.description,
          descriptionAr: e.description_ar,
          videoUrl: e.video_url,
          hlsUrl: e.hls_url,
          thumbnailUrl: e.thumbnail_url,
          durationSec: e.duration_sec,
          plays: e.plays_count,
          progressSec: prog ? prog.progress_sec : 0,
          completed: prog ? Boolean(prog.completed) : false
        };
      });

    return {
      id: s.id,
      creatorId: s.creator_id,
      creatorName: s.creator_name,
      title: s.title,
      titleAr: s.title_ar,
      description: s.description,
      descriptionAr: s.description_ar,
      posterUrl: s.poster_url,
      bannerUrl: s.banner_url,
      coverGradient: s.cover_gradient,
      genre: s.genre,
      genreAr: s.genre_ar,
      language: s.language,
      releaseYear: s.release_year,
      totalSeasons: s.total_seasons,
      episodes: eps
    };
  });

  res.json({ series: payload });
});

app.post('/api/series/progress', (req, res) => {
  const { episodeId, seriesId, progressSec = 0, durationSec = 24, completed = false, sessionId = 'anon-guest' } = req.body || {};
  if (!episodeId || !seriesId) return res.status(400).json({ error: 'episodeId and seriesId required' });

  const user = getAuthUser(req);
  const userKey = user?.id ? `user:${user.id}` : `sess:${String(sessionId).trim()}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO watch_progress (user_key, episode_id, series_id, progress_sec, duration_sec, completed, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_key, episode_id)
    DO UPDATE SET progress_sec = excluded.progress_sec, completed = excluded.completed, updated_at = excluded.updated_at
  `).run(userKey, episodeId, seriesId, Math.floor(Number(progressSec) || 0), Math.floor(Number(durationSec) || 24), completed ? 1 : 0, now);

  db.prepare('UPDATE series_episodes SET plays_count = plays_count + 1 WHERE id = ?').run(episodeId);
  res.json({ ok: true });
});

// Create a new AI Series (Pro Creators & Labels)
app.post('/api/series', (req, res) => {
  const {
    creatorId = 'artist-nova',
    creatorName = 'DomTak Studio',
    title,
    titleAr,
    description = '',
    descriptionAr = '',
    genre = 'AI Sci-Fi Drama',
    genreAr = 'دراما AI',
    language = 'Arabic',
    releaseYear = 2026,
    posterUrl = '/images/nova-cover.jpg',
    bannerUrl = '/images/hero-stage.jpg'
  } = req.body || {};

  if (!title && !titleAr) {
    return res.status(400).json({ error: 'Series title is required.' });
  }

  const id = `series-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const finalTitle = String(title || titleAr).trim();
  const finalTitleAr = String(titleAr || title).trim();
  const finalDesc = String(description || descriptionAr || 'Original AI series on DomTak.ai.').trim();
  const finalDescAr = String(descriptionAr || description || 'مسلسل أصلي بالذكاء الاصطناعي على دُم تَك.').trim();

  db.prepare(`
    INSERT INTO series (
      id, creator_id, creator_name, title, title_ar, description, description_ar,
      poster_url, banner_url, cover_gradient, genre, genre_ar, language, release_year, total_seasons, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'from-violet-700 via-indigo-900 to-zinc-950', ?, ?, ?, ?, 1, ?)
  `).run(
    id,
    creatorId,
    creatorName,
    finalTitle,
    finalTitleAr,
    finalDesc,
    finalDescAr,
    posterUrl,
    bannerUrl,
    genre,
    genreAr,
    language,
    Number(releaseYear) || 2026,
    now
  );

  res.status(201).json({
    series: {
      id,
      creatorId,
      creatorName,
      title: finalTitle,
      titleAr: finalTitleAr,
      description: finalDesc,
      descriptionAr: finalDescAr,
      posterUrl,
      bannerUrl,
      genre,
      genreAr,
      language,
      releaseYear: Number(releaseYear) || 2026,
      totalSeasons: 1,
      episodes: []
    }
  });
});

// Add an Episode to any Season (Season 1, 2, 3...) of a Series
app.post('/api/series/:id/episodes', upload.single('media'), (req, res) => {
  const seriesId = req.params.id;
  const show = db.prepare('SELECT * FROM series WHERE id = ?').get(seriesId);
  if (!show) return res.status(404).json({ error: 'Series not found.' });

  const {
    seasonNumber = 1,
    episodeNumber = 1,
    title,
    titleAr,
    description = '',
    descriptionAr = '',
    durationSec = 24
  } = req.body || {};

  if (!title && !titleAr) {
    return res.status(400).json({ error: 'Episode title is required.' });
  }

  const seasonNum = Math.max(1, Number(seasonNumber) || 1);
  const epNum = Math.max(1, Number(episodeNumber) || 1);
  const id = `ep-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();

  let videoUrl = '/api/stream/video/neon-horizon.mp4';
  if (req.file) {
    videoUrl = `/api/stream/video/${path.basename(req.file.path)}`;
  }

  db.prepare(`
    INSERT INTO series_episodes (
      id, series_id, season_number, episode_number, title, title_ar, description, description_ar,
      video_url, hls_url, thumbnail_url, duration_sec, plays_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?)
  `).run(
    id,
    seriesId,
    seasonNum,
    epNum,
    String(title || titleAr).trim(),
    String(titleAr || title).trim(),
    String(description || descriptionAr || '').trim(),
    String(descriptionAr || description || '').trim(),
    videoUrl,
    show.poster_url || '/images/hero-stage.jpg',
    Number(durationSec) || 24,
    now
  );

  db.prepare('UPDATE series SET total_seasons = MAX(total_seasons, ?) WHERE id = ?').run(seasonNum, seriesId);

  res.status(201).json({
    episode: {
      id,
      seriesId,
      seasonNumber: seasonNum,
      episodeNumber: epNum,
      title: String(title || titleAr).trim(),
      titleAr: String(titleAr || title).trim(),
      description: String(description || descriptionAr || '').trim(),
      descriptionAr: String(descriptionAr || description || '').trim(),
      videoUrl,
      durationSec: Number(durationSec) || 24,
      plays: 0,
      progressSec: 0,
      completed: false
    }
  });
});

// Publish a new Tak (9:16 short video) from Pro Studio
app.post('/api/taks', upload.single('media'), (req, res) => {
  const {
    creatorId = 'artist-nova',
    creatorName = 'DomTak Creator',
    title,
    titleAr,
    caption = '',
    captionAr = '',
    category = 'AI Comedy Sketches',
    mood = 'Entertaining',
    language = 'Arabic',
    tags = '',
    linkedTrackId = null,
    linkedSeriesId = null
  } = req.body || {};

  if (!title && !titleAr) {
    return res.status(400).json({ error: 'Tak title is required.' });
  }

  const id = `tak-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  let videoUrl = '/api/stream/video/midnight-drive.mp4';
  if (req.file) {
    videoUrl = `/api/stream/video/${path.basename(req.file.path)}`;
  }

  db.prepare(`
    INSERT INTO short_videos (
      id, creator_id, creator_name, title, title_ar, caption, caption_ar, video_url, hls_url, poster_url,
      category, mood, language, tags, linked_track_id, linked_series_id, duration_sec, views_count, likes_count, replays_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, '/images/hero-stage.jpg', ?, ?, ?, ?, ?, ?, 24, 1, 0, 0, ?)
  `).run(
    id,
    creatorId,
    creatorName,
    String(title || titleAr).trim(),
    String(titleAr || title).trim(),
    String(caption || captionAr || '').trim(),
    String(captionAr || caption || '').trim(),
    videoUrl,
    category,
    mood,
    language,
    String(tags || '').trim(),
    linkedTrackId || null,
    linkedSeriesId || null,
    now
  );

  res.status(201).json({ ok: true, id });
});

// --- TAKS 9:16 THREADED COMMENTS & REPLIES ---
app.get('/api/taks/:id/comments', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM comments WHERE track_id = ? AND (is_hidden = 0 OR is_hidden IS NULL) ORDER BY is_pinned DESC, created_at DESC LIMIT 100')
    .all(req.params.id);
  res.json({ ok: true, comments: rows.map(mapCommentRow) });
});

app.post('/api/taks/:id/comments', async (req, res) => {
  const user = getAuthUser(req);
  const { body, authorName, parentId = null } = req.body || {};
  if (!body || !String(body).trim()) return res.status(400).json({ error: 'Comment text is required.' });

  const verdict = await aiModerateSubmission({ text: String(body) });
  if (!verdict.approved) return res.status(422).json({ error: verdict.reason });

  const id = `cmt-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const finalAuthor = user?.display_name || String(authorName || '').trim() || 'Listener';
  const isCreatorReply = user && (user.role === 'artist' || user.role === 'label') ? 1 : 0;

  db.prepare(`
    INSERT INTO comments (id, track_id, user_id, parent_id, author_name, body, timestamp_sec, is_pinned, is_creator_reply, is_hidden, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?)
  `).run(id, req.params.id, user?.id || null, parentId || null, finalAuthor, String(body).trim(), isCreatorReply, now);

  const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
  res.status(201).json({ ok: true, comment: mapCommentRow(row) });
});

// --- CHARACTER PASSPORT & LTX-2.5 LORA PIPELINE (3 ENTRY PATHS) ---
const LORA_DIR = path.join(UPLOADS_DIR, 'lora');
fs.mkdirSync(LORA_DIR, { recursive: true });

const loraStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, LORA_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    cb(null, `lora-${Date.now()}-${uuidv4().slice(0, 6)}${ext}`);
  }
});
const loraUpload = multer({
  storage: loraStorage,
  limits: { fileSize: 80 * 1024 * 1024 }
});

function mapLoraJobRow(r) {
  let sourcePhotos = [];
  let angleSheet = [];
  let motionClips = [];
  try { sourcePhotos = JSON.parse(r.source_photos_json || '[]'); } catch {}
  try { angleSheet = JSON.parse(r.angle_sheet_json || '[]'); } catch {}
  try { motionClips = JSON.parse(r.motion_clips_json || '[]'); } catch {}
  // Always serve via persistent `/api/modal/files/...` whenever `modalPath` exists so Cloud Run restarts NEVER cause 404 broken images/videos!
  const withPersistentUrl = (item) => {
    if (!item || typeof item !== 'object') return item;
    const mp = String(item.modalPath || '').trim();
    if (mp.startsWith('/domtak_out/')) {
      return { ...item, url: `/api/modal/files/${mp.replace(/^\/domtak_out\//, '')}` };
    }
    return item;
  };
  return {
    id: r.id,
    artistId: r.artist_id,
    triggerToken: r.trigger_token,
    mode: r.mode,
    status: r.status,
    prompt: r.prompt || '',
    sourcePhotos: Array.isArray(sourcePhotos) ? sourcePhotos.map(withPersistentUrl) : [],
    angleSheet: Array.isArray(angleSheet) ? angleSheet.map(withPersistentUrl) : [],
    motionClips: Array.isArray(motionClips) ? motionClips.map(withPersistentUrl) : [],
    loraPath: r.lora_path || null,
    identifaiAssetId: r.identifai_asset_id || null,
    trainCallId: r.train_call_id || null,
    rulesAccepted: Boolean(r.rules_accepted),
    errorMessage: r.error_message || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

// EXACT Zaid v3_master proven buckets: [768, 768, 1] for close-ups, [1024, 576, 1] for medium/full-body, [768, 448, 49] for motion clips!
const LORA_ANGLE_SPECS = [
  { id: 'front', label: 'Front Portrait', labelAr: 'واجهة أمامية (768×768)', width: 768, height: 768, prompt: 'Centered head-and-shoulders studio portrait facing directly forward, full head completely visible with generous headroom above the head, neutral confident expression, crisp soft natural studio lighting, clean neutral studio backdrop' },
  { id: 'three_quarter_l', label: '3/4 Left', labelAr: 'زاوية 3/4 يسار (768×768)', width: 768, height: 768, prompt: 'Centered head-and-shoulders studio portrait turned 35 degrees to the left, full head completely visible with generous headroom above the head, warm subtle smile, soft studio rim light, clean neutral studio backdrop' },
  { id: 'three_quarter_r', label: '3/4 Right', labelAr: 'زاوية 3/4 يمين (768×768)', width: 768, height: 768, prompt: 'Centered head-and-shoulders studio portrait turned 35 degrees to the right, full head completely visible with generous headroom above the head, natural candid look, warm studio key light, clean neutral studio backdrop' },
  { id: 'profile', label: 'Side Angle (60°)', labelAr: 'زاوية جانبية 60° (768×768)', width: 768, height: 768, prompt: 'Centered head-and-shoulders studio portrait turned 60 degrees to the side, full head completely visible with generous headroom above the head, sharp natural jawline, even studio lighting, clean neutral studio backdrop' },
  { id: 'speaking', label: 'Medium Speaking (16:9)', labelAr: 'لقطة متوسطة للحديث (1024×576)', width: 1024, height: 576, prompt: 'Cinematic 16:9 medium shot facing camera against a clean neutral studio backdrop, full head and shoulders centered with generous headroom above the head, expressive warm smile and natural speaking posture, soft even studio key light' },
  { id: 'full_body', label: 'Standing Portrait (3:4)', labelAr: 'لقطة واقف (768×1024)', width: 768, height: 1024, prompt: 'Vertical 3:4 three-quarter standing studio portrait from head to knees with generous headroom above the head, clear detailed face matching the reference photos, tall natural upright standing posture, sharp focus, clean neutral studio backdrop' }
];

const LORA_MOTION_SPECS = [
  { id: 'walk', anglePref: ['full_body', 'front'], label: 'Walking Forward (49f)', labelAr: 'مشي طبيعي للأمام', prompt: 'Medium tracking shot gliding smoothly backward. {TOKEN} walks calmly forward against a clean neutral studio backdrop, full head visible with headroom, natural relaxed posture and calm confident expression. Sound: soft footsteps and quiet studio room tone.' },
  { id: 'head_turn', anglePref: ['three_quarter_l', 'front'], label: 'Slow Head Turn (49f)', labelAr: 'التفاتة رأس يمين ويسار', prompt: 'Medium studio portrait. The camera holds completely steady. {TOKEN} blinks naturally and gently turns their head slightly to the left and back toward the camera with a calm confident smile. Sound: quiet studio room tone.' },
  { id: 'gesture', anglePref: ['speaking', 'front'], label: 'Hand Gesture & Nod (49f)', labelAr: 'إيماءة وحركة يد طبيعية', prompt: 'Medium studio portrait. The camera holds completely steady. {TOKEN} gives a natural warm nod and subtle relaxed smile while looking into the lens with natural blinking. Sound: quiet studio room tone.' },
  { id: 'profile_turn', anglePref: ['three_quarter_r', 'speaking'], label: '3/4 Turn Motion (49f)', labelAr: 'التفاف من زاوية جانبية', prompt: 'Waist-up medium studio shot. The camera holds completely steady. {TOKEN} shifts shoulders slightly and turns smoothly toward the camera with a natural blink and confident smile. Sound: quiet studio room tone.' }
];

function loraModalHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.DOMTAK_ENGINE_SECRET) {
    headers.Authorization = `Bearer ${process.env.DOMTAK_ENGINE_SECRET}`;
  }
  return headers;
}

async function pollModalJobDirect(callId, maxWaitMs = 420_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxWaitMs) {
    await new Promise((resolve) => setTimeout(resolve, 3500));
    const r = await fetch(`${MODAL_ENGINE_URL}/jobs/${encodeURIComponent(callId)}`, {
      method: 'GET',
      headers: loraModalHeaders()
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`Modal job poll ${r.status}: ${txt.slice(0, 160)}`);
    }
    const data = await r.json();
    if (data.status === 'completed') return data.result || {};
    if (data.status === 'failed') throw new Error(data.error || 'Modal GPU job failed');
  }
  throw new Error('Modal GPU job timed out');
}

async function downloadModalAssetToLoraDir(modalOutputPath, localFilename) {
  const relPath = String(modalOutputPath || '').replace(/^\/domtak_out\//, '').replace(/^\/+/, '');
  if (!relPath) throw new Error('Modal returned empty outputPath');
  const r = await fetch(`${MODAL_ENGINE_URL}/files/${relPath}`, {
    method: 'GET',
    headers: process.env.DOMTAK_ENGINE_SECRET
      ? { Authorization: `Bearer ${process.env.DOMTAK_ENGINE_SECRET}` }
      : {}
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw new Error(`Modal file download ${r.status}: ${txt.slice(0, 160)}`);
  }
  const buf = Buffer.from(await r.arrayBuffer());
  const destPath = path.join(LORA_DIR, localFilename);
  fs.writeFileSync(destPath, buf);
  return `/uploads/lora/${localFilename}`;
}

async function ensureModalPathForLoraUrl(localUrl) {
  const cleanRel = String(localUrl || '').replace(/^\/uploads\//, '').replace(/^\/+/, '');
  const localFilePath = path.join(UPLOADS_DIR, cleanRel);
  if (!fs.existsSync(localFilePath)) {
    throw new Error(`Local asset not found on disk: ${localUrl}`);
  }
  const up = await uploadAssetToModal({
    localFilePath,
    filename: path.basename(localFilePath)
  });
  return up.path;
}

function normalizeStyleNoteForImageModel(rawNote = '') {
  const txt = String(rawNote || '').trim();
  if (!txt) return '';
  const hints = [];
  if (/ثوب|دشداش|جلابي|كندور/i.test(txt)) hints.push('wearing a full-length traditional Gulf Arabic thobe from shoulders to ankles');
  if (/بنطلون|جينز|سروال/i.test(txt)) hints.push('dressed in a full-length traditional floor-length thobe covering the legs');
  if (/شماغ|غتر|عقال/i.test(txt)) hints.push('wearing the exact same neatly draped Arabic shemagh/ghutra with black agal seated properly on the head');
  if (/نظار/i.test(txt)) hints.push('wearing the exact same eyeglasses clearly visible on the face');
  if (/وجه|ملامح|أوضح|كامل/i.test(txt)) hints.push('full head and face completely visible with clear facial features and generous headroom');
  if (/إضاءة|اضاءة|نور/i.test(txt)) hints.push('clean bright even studio lighting');
  if (/بشت|عباء/i.test(txt)) hints.push('wearing a formal traditional bisht over the thobe');
  // Preserve any English text directly as well
  const englishPart = txt.replace(/[\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (englishPart.length >= 3) hints.push(englishPart);
  return hints.length ? hints.join(', ') : txt;
}

async function generateSingleAngleOnModal(job, spec, refModalPaths, customNote = '') {
  const seed = Math.floor(10000 + Math.random() * 890000);
  const paths = Array.isArray(refModalPaths) ? refModalPaths.filter(Boolean) : refModalPaths ? [refModalPaths] : [];
  const styleHint = normalizeStyleNoteForImageModel(job.prompt || '');
  const redoHint = normalizeStyleNoteForImageModel(customNote || '');
  const extra = [styleHint, redoHint].filter(Boolean).join('. ');
  const extraClause = extra ? ` IMPORTANT USER DIRECTION: ${extra}.` : '';
  const isNew = job.mode === 'generate_new';

  let endpoint = `${MODAL_ENGINE_URL}/image/qwen`;
  let payload;

  const w = Number(spec.width) || 768;
  const h = Number(spec.height) || 768;

  // 2+ reference photos -> FLUX.2-klein-4B Multi-Reference; 1 reference photo -> Qwen-Image-Edit-2511 (best single-photo face rotation!)
  // IMPORTANT: Keep prompts 100% neutral — NEVER mention glasses/hats/headwear/hair (negative words trigger hallucinations in diffusion models!)
  if (isNew) {
    endpoint = `${MODAL_ENGINE_URL}/image/qwen`;
    payload = {
      prompt: `${styleHint}, ${spec.prompt}${customNote ? `, ${customNote}` : ''}, photorealistic photography, crisp skin texture, 8k`,
      width: w,
      height: h,
      steps: 28,
      cfgScale: 4.0,
      seed,
      jobId: `${job.id}_${spec.id}_${seed}`
    };
  } else if (paths.length >= 2) {
    endpoint = `${MODAL_ENGINE_URL}/image/klein`;
    const refMentions = `image 1, image 2${paths.length >= 3 ? ', image 3' : ''}${paths.length >= 4 ? ', and image 4' : ''}`;
    payload = {
      prompt: `The exact same person shown across ${refMentions}, preserving their exact face, head, skin tone, and clothing verbatim from ${refMentions}.${extraClause} ${spec.prompt}, photorealistic studio photography, sharp focus`,
      imagePath: paths[0],
      imagePaths: paths.slice(0, 4),
      width: w,
      height: h,
      steps: 4,
      guidance: 1.0,
      seed,
      jobId: `${job.id}_${spec.id}_${seed}`
    };
  } else {
    // Single-photo expansion via Qwen-Image-Edit-2511 (28-step instruction editing — highest likeness when rotating 1 photo!)
    endpoint = `${MODAL_ENGINE_URL}/image/qwen-edit`;
    payload = {
      prompt: `Keep the exact same person from the reference image, preserving their exact face, head, skin tone, and clothing verbatim.${extraClause} ${spec.prompt}, photorealistic studio photography`,
      imagePath: paths[0],
      width: w,
      height: h,
      steps: 28,
      cfgScale: 4.0,
      seed,
      jobId: `${job.id}_${spec.id}_${seed}`
    };
  }

  const r = await fetch(endpoint, {
    method: 'POST',
    headers: loraModalHeaders(),
    body: JSON.stringify(payload)
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw new Error(`Modal ${r.status}: ${txt.slice(0, 180)}`);
  }
  const submit = await r.json();
  const result = submit.modalCallId ? await pollModalJobDirect(submit.modalCallId) : submit;
  const modalPath = result.outputPath || result.path || '';
  const localUrl = await downloadModalAssetToLoraDir(modalPath, `${job.id}_${spec.id}_${seed}.png`);
  return {
    id: spec.id,
    label: spec.label,
    labelAr: spec.labelAr,
    url: localUrl,
    modalPath,
    seed,
    prompt: spec.prompt,
    approved: true
  };
}

async function ensureReferenceModalPaths(job) {
  if (job.mode === 'generate_new') return [];
  if (!job.sourcePhotos.length) {
    throw new Error('لا توجد صور مرجعية مرفوعة لتوليد الزوايا منها.');
  }
  const updatedSources = [...job.sourcePhotos];
  const modalPaths = [];
  let changed = false;
  // Upload up to 4 reference photos to Modal for Multi-Reference consistency
  const limit = Math.min(4, updatedSources.length);
  for (let i = 0; i < limit; i += 1) {
    const p = updatedSources[i];
    if (!p?.url) continue;
    let mPath = p.modalPath;
    if (!mPath) {
      mPath = await ensureModalPathForLoraUrl(p.url);
      updatedSources[i] = { ...p, modalPath: mPath };
      changed = true;
    }
    modalPaths.push(mPath);
  }
  if (changed) {
    db.prepare('UPDATE character_lora_jobs SET source_photos_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(updatedSources),
      new Date().toISOString(),
      job.id
    );
  }
  return modalPaths;
}

app.get('/api/lora/jobs', (req, res) => {
  const artistId = String(req.query.artistId || '').trim();
  const rows = artistId
    ? db.prepare('SELECT * FROM character_lora_jobs WHERE artist_id = ? ORDER BY updated_at DESC').all(artistId)
    : db.prepare('SELECT * FROM character_lora_jobs ORDER BY updated_at DESC LIMIT 50').all();
  res.json({ ok: true, jobs: rows.map(mapLoraJobRow) });
});

app.post(
  '/api/lora/jobs',
  loraUpload.fields([
    { name: 'photos', maxCount: 24 },
    { name: 'clips', maxCount: 6 }
  ]),
  (req, res) => {
    const { artistId, mode = 'single_photo_expand', triggerToken, prompt = '', rulesAccepted, identifaiAssetId = '' } = req.body || {};
    if (!artistId) return res.status(400).json({ error: 'artistId is required' });
    const artist = db.prepare('SELECT id, name FROM artists WHERE id = ?').get(artistId);
    if (!artist) return res.status(404).json({ error: 'Artist not found' });

    const allowedModes = ['pro_multi_angle', 'single_photo_expand', 'generate_new'];
    if (!allowedModes.includes(mode)) {
      return res.status(400).json({ error: 'Invalid mode' });
    }

    const requiresResponsibilityGate = mode === 'pro_multi_angle' || mode === 'single_photo_expand';
    const accepted = rulesAccepted === 'true' || rulesAccepted === true || rulesAccepted === '1';
    if (requiresResponsibilityGate && !accepted) {
      return res.status(400).json({
        error: 'يرجى تأكيد المسؤولية القانونية والموافقة على فحص الشخصية عبر IDENTAY.com قبل الرفع.'
      });
    }

    const cleanIdentifaiId = String(identifaiAssetId || '').trim();

    const files = req.files || {};
    const photoFiles = Array.isArray(files.photos) ? files.photos : [];
    const clipFiles = Array.isArray(files.clips) ? files.clips : [];

    if (mode === 'pro_multi_angle' && photoFiles.length < 6) {
      return res.status(400).json({
        error: 'وضع الزوايا المتعددة يتطلب 6 صور على الأقل بزوايا مختلفة (يفضل 12–20 صورة).'
      });
    }
    if (mode === 'single_photo_expand' && photoFiles.length < 1) {
      return res.status(400).json({ error: 'يرجى رفع صورة وجه أمامية واضحة واحدة على الأقل.' });
    }
    if (mode === 'generate_new' && !String(prompt).trim()) {
      return res.status(400).json({ error: 'يرجى كتابة وصف الشخصية المراد ابتكارها.' });
    }

    const cleanToken =
      String(triggerToken || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '') || `dtk_${artist.id.replace(/[^a-z0-9]/gi, '').slice(0, 10).toLowerCase()}`;

    const sourcePhotos = photoFiles.map((f) => ({
      url: `/uploads/lora/${f.filename}`,
      filename: f.originalname
    }));
    const motionClips = clipFiles.map((f) => ({
      url: `/uploads/lora/${f.filename}`,
      label: f.originalname,
      source: 'uploaded'
    }));

    let initialStatus = 'draft';
    let initialAngleSheet = [];
    if (mode === 'pro_multi_angle') {
      initialAngleSheet = sourcePhotos.map((p, idx) => ({
        id: `ang-${idx + 1}`,
        label: `Angle #${idx + 1}`,
        labelAr: `زاوية #${idx + 1}`,
        url: p.url,
        approved: false
      }));
      initialStatus = 'angles_ready';
    }

    const id = `lorajob-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO character_lora_jobs (
        id, artist_id, trigger_token, mode, status, prompt,
        source_photos_json, angle_sheet_json, motion_clips_json,
        lora_path, identifai_asset_id, train_call_id, rules_accepted, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, NULL, ?, ?)
    `).run(
      id,
      artistId,
      cleanToken,
      mode,
      initialStatus,
      String(prompt).trim(),
      JSON.stringify(sourcePhotos),
      JSON.stringify(initialAngleSheet),
      JSON.stringify(motionClips),
      cleanIdentifaiId || null,
      requiresResponsibilityGate ? (accepted ? 1 : 0) : 1,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(id);
    res.status(201).json({ ok: true, job: mapLoraJobRow(created) });
  }
);

// Studio Cast Bank: Create an independent reusable Studio Character / Actor (e.g. "حكم", guest actor, host, or new artist)
app.post('/api/studio/characters', requireAuth, (req, res) => {
  try {
    const cleanName = String(req.body?.name || '').trim().slice(0, 80);
    if (!cleanName) {
      return res.status(400).json({ error: 'يرجى إدخال اسم الشخصية.' });
    }
    const roleCategory = ['actor', 'singer', 'host', 'narrator'].includes(String(req.body?.creatorCategory || ''))
      ? String(req.body.creatorCategory)
      : 'actor';
    const bio = String(req.body?.bio || '').trim().slice(0, 400);
    const labelId = req.body?.labelId ? String(req.body.labelId).trim() : (req.authUser?.artistId || null);
    const id = `char-${uuidv4().slice(0, 8)}`;
    const slugBase = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 14) || `cast${id.slice(-4)}`;
    const handle = `@${slugBase}_${id.slice(-4)}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO artists (
        id, owner_user_id, name, handle, account_type, label_id, bio, avatar_gradient, genre,
        followers_count, monthly_listeners, verification_status, creator_category, created_at
      ) VALUES (?, ?, ?, ?, 'ai_persona', ?, ?, 'from-violet-600 via-zinc-800 to-zinc-950', 'Studio Cast', 0, 0, 'verified', ?, ?)
    `).run(id, req.authUser?.id || null, cleanName, handle, labelId, bio, roleCategory, now);

    const created = db.prepare('SELECT * FROM artists WHERE id = ?').get(id);
    res.status(201).json({ ok: true, character: mapArtistRow(created) });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Failed to create studio character' });
  }
});

app.post('/api/lora/jobs/:id/generate-angles', async (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);

  // Immediately mark as generating_angles & respond so Cloudflare (100s limit) NEVER drops the request!
  db.prepare(`
    UPDATE character_lora_jobs
    SET status = 'generating_angles', error_message = NULL, updated_at = ?
    WHERE id = ?
  `).run(new Date().toISOString(), job.id);

  const initialUpdated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
  res.status(202).json({ ok: true, async: true, job: mapLoraJobRow(initialUpdated) });

  // Run 6-angle generation asynchronously in background, persisting each angle as soon as it lands
  (async () => {
    try {
      let workingJob = { ...job };
      // AI Prompt Enhancer for Arabic / freeform prompts when generating a character from scratch
      if (workingJob.mode === 'generate_new' && workingJob.prompt && /[\u0600-\u06FF]/.test(workingJob.prompt)) {
        try {
          const { enhanceCinemaPromptWithGemini } = await import('./vertexBrain.js');
          if (typeof enhanceCinemaPromptWithGemini === 'function') {
            const enhanced = await enhanceCinemaPromptWithGemini(
              `Create a clean photorealistic character portrait description in English (no text, no watermarks) for this actor/character: ${workingJob.prompt}`
            );
            if (enhanced && String(enhanced).trim().length > 20) {
              workingJob.prompt = String(enhanced).trim();
            }
          }
        } catch {}
      }

      const refModalPaths = await ensureReferenceModalPaths(workingJob);
      const collected = [];

      await Promise.allSettled(
        LORA_ANGLE_SPECS.map(async (spec) => {
          const angleObj = await generateSingleAngleOnModal(workingJob, spec, refModalPaths);
          collected.push(angleObj);
          // Preserve canonical order while streaming live progress to DB
          const ordered = LORA_ANGLE_SPECS.map((sp) => collected.find((c) => c.id === sp.id)).filter(Boolean);
          db.prepare(`
            UPDATE character_lora_jobs
            SET angle_sheet_json = ?, updated_at = ?
            WHERE id = ?
          `).run(JSON.stringify(ordered), new Date().toISOString(), job.id);
        })
      );

      if (collected.length === 0) {
        throw new Error('All angle generations failed');
      }

      const finalOrdered = LORA_ANGLE_SPECS.map((sp) => collected.find((c) => c.id === sp.id)).filter(Boolean);
      db.prepare(`
        UPDATE character_lora_jobs
        SET angle_sheet_json = ?, status = 'angles_approved', error_message = NULL, updated_at = ?
        WHERE id = ?
      `).run(JSON.stringify(finalOrdered), new Date().toISOString(), job.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Angle generation failed';
      console.warn('[LoRA Async Angles] Failed:', msg);
      db.prepare(`
        UPDATE character_lora_jobs
        SET status = 'draft', error_message = ?, updated_at = ?
        WHERE id = ?
      `).run(msg, new Date().toISOString(), job.id);
    }
  })();
});

app.post('/api/lora/jobs/:id/angles/:angleId/regenerate', async (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);
  const angleId = String(req.params.angleId || '').trim();
  const customNote = String(req.body?.note || '').trim();

  const existingIdx = job.angleSheet.findIndex((a) => a.id === angleId);
  const spec = LORA_ANGLE_SPECS.find((s) => s.id === angleId) || {
    id: angleId,
    label: job.angleSheet[existingIdx]?.label || angleId,
    labelAr: job.angleSheet[existingIdx]?.labelAr || angleId,
    prompt: job.angleSheet[existingIdx]?.prompt || 'Studio portrait angle, crisp natural lighting, neutral backdrop'
  };

  try {
    const refModalPaths = await ensureReferenceModalPaths(job);

    const regenerated = await generateSingleAngleOnModal(job, spec, refModalPaths, customNote);
    // Re-read fresh row right before UPDATE so parallel single-angle redos never overwrite each other!
    const freshRow = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
    const freshJob = freshRow ? mapLoraJobRow(freshRow) : job;
    const nextSheet = [...freshJob.angleSheet];
    const freshIdx = nextSheet.findIndex((a) => a.id === angleId);
    if (freshIdx >= 0) {
      nextSheet[freshIdx] = regenerated;
    } else {
      nextSheet.push(regenerated);
    }

    const remainingApproved = nextSheet.filter((a) => a.approved).length;
    const nextStatus =
      freshJob.status === 'motion_ready' || freshJob.status === 'training' || freshJob.status === 'completed'
        ? freshJob.status
        : remainingApproved >= 4
        ? 'angles_approved'
        : 'angles_ready';

    db.prepare(`
      UPDATE character_lora_jobs
      SET angle_sheet_json = ?, status = ?, error_message = NULL, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(nextSheet), nextStatus, new Date().toISOString(), job.id);

    const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
    res.json({ ok: true, angle: regenerated, job: mapLoraJobRow(updated) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Single angle regeneration failed';
    db.prepare('UPDATE character_lora_jobs SET error_message = ?, updated_at = ? WHERE id = ?').run(msg, new Date().toISOString(), job.id);
    res.status(502).json({ error: msg });
  }
});

app.patch('/api/lora/jobs/:id/angles/:angleId/approve', (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);
  const angleId = String(req.params.angleId || '').trim();
  const approved = req.body?.approved === undefined ? true : Boolean(req.body.approved);

  const nextSheet = job.angleSheet.map((a) => (a.id === angleId ? { ...a, approved } : a));
  const allApproved = nextSheet.length > 0 && nextSheet.every((a) => a.approved);
  const nextStatus =
    job.status === 'motion_ready' || job.status === 'training' || job.status === 'completed'
      ? job.status
      : allApproved
      ? 'angles_approved'
      : 'angles_ready';

  db.prepare(`
    UPDATE character_lora_jobs
    SET angle_sheet_json = ?, status = ?, updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify(nextSheet), nextStatus, new Date().toISOString(), job.id);

  const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
  res.json({ ok: true, job: mapLoraJobRow(updated) });
});

app.post('/api/lora/jobs/:id/approve-sheet', (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);
  if (!job.angleSheet.length) {
    return res.status(400).json({ error: 'لا توجد زوايا جاهزة للاعتماد بعد.' });
  }
  const nextSheet = job.angleSheet.map((a) => ({ ...a, approved: true }));
  const nextStatus =
    job.status === 'motion_ready' || job.status === 'training' || job.status === 'completed'
      ? job.status
      : 'angles_approved';

  db.prepare(`
    UPDATE character_lora_jobs
    SET angle_sheet_json = ?, status = ?, updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify(nextSheet), nextStatus, new Date().toISOString(), job.id);

  const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
  res.json({ ok: true, job: mapLoraJobRow(updated) });
});

app.post('/api/lora/jobs/:id/generate-motion', async (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);

  const approvedAngles = job.angleSheet.filter((a) => a.approved && a.url);
  if (approvedAngles.length < 4) {
    return res.status(400).json({
      error: 'يرجى اعتماد 4 زوايا على الأقل أولاً (اضغط موافق على الصور التي تعجبك) قبل توليد مقاطع الحركة.'
    });
  }

  const motionSpecs = LORA_MOTION_SPECS.map((m) => ({
    ...m,
    prompt: m.prompt.replace('{TOKEN}', job.triggerToken)
  }));

  try {
    // Ensure each reference angle has a valid Modal volume path
    const resolvedAngles = [];
    for (const ang of approvedAngles) {
      const mPath = ang.modalPath || (await ensureModalPathForLoraUrl(ang.url));
      resolvedAngles.push({ ...ang, modalPath: mPath });
    }

    const safePortraits = resolvedAngles.filter((a) => a.id !== 'profile');
    const pool = safePortraits.length ? safePortraits : resolvedAngles;

    // Persist any newly uploaded modalPaths back onto angleSheet
    const pathMap = new Map(resolvedAngles.map((a) => [a.id, a.modalPath]));
    const updatedAngleSheet = job.angleSheet.map((a) => (pathMap.has(a.id) ? { ...a, modalPath: pathMap.get(a.id) } : a));

    // Delete any ffmpeg boxblur/pillarbox hack! Instead, generate 4 clean NATIVE 1024x576 (16:9) frames via FLUX.2-klein/Qwen-Edit
    // directly from the character's reference photos -> 16:9 to 768x448 has ZERO blur bars, ZERO seams, ZERO head crop!
    const refModalPaths = await ensureReferenceModalPaths(job);

    // Fire 4 distinct 49-frame motion clips with imageStrength 0.65 + pureDistilled so motion is REAL (not a frozen zoom!)
    const generatedClips = await Promise.all(
      motionSpecs.map(async (spec, i) => {
        const seed = Math.floor(10000 + Math.random() * 890000);
        // Reuse existing native 16:9 speaking angle for gesture if available, otherwise generate clean native 1024x576 frame
        const native169 =
          spec.id === 'gesture' ? resolvedAngles.find((a) => a.id === 'speaking' && a.modalPath) : null;
        let videoAnchorModalPath = native169?.modalPath || null;

        if (!videoAnchorModalPath) {
          const anchorSpec = {
            id: `mot_anchor_${spec.id}`,
            label: spec.label,
            labelAr: spec.labelAr,
            width: 1024,
            height: 576,
            prompt:
              spec.id === 'walk'
                ? 'Cinematic 16:9 medium-wide studio shot of the person standing naturally in a clean modern studio, full head and upper body centered with generous headroom above the head, clean even neutral studio background edge to edge'
                : spec.id === 'head_turn'
                ? 'Cinematic 16:9 medium portrait turned slightly left in a clean modern studio, full head and shoulders centered with generous headroom above the head, clean even neutral studio background edge to edge'
                : spec.id === 'profile_turn'
                ? 'Cinematic 16:9 medium portrait turned 35 degrees to the right in a clean modern studio, full head and shoulders centered with generous headroom above the head, clean even neutral studio background edge to edge'
                : 'Cinematic 16:9 medium portrait facing camera warmly in a clean modern studio, full head and shoulders centered with generous headroom above the head, clean even neutral studio background edge to edge'
          };
          const generatedAnchor = await generateSingleAngleOnModal(job, anchorSpec, refModalPaths);
          videoAnchorModalPath = generatedAnchor.modalPath;
        }

        const artistRow = db.prepare('SELECT lora_path FROM artists WHERE id = ?').get(job.artistId);
        const existingLora = job.loraPath || artistRow?.lora_path || undefined;

        const r = await fetch(`${MODAL_ENGINE_URL}/video`, {
          method: 'POST',
          headers: loraModalHeaders(),
          body: JSON.stringify({
            prompt: spec.prompt,
            firstFramePath: videoAnchorModalPath,
            characterLoraPath: existingLora,
            loraStrength: existingLora ? 0.95 : undefined,
            imageStrength: 0.85,
            width: 768,
            height: 448,
            numFrames: 49,
            pureDistilled: true,
            seed,
            jobId: `${job.id}_mot_${spec.id}_${seed}`
          })
        });
        if (!r.ok) {
          const txt = await r.text().catch(() => '');
          throw new Error(`Modal video ${r.status}: ${txt.slice(0, 180)}`);
        }
        const submit = await r.json();
        const result = submit.modalCallId ? await pollModalJobDirect(submit.modalCallId, 480_000) : submit;
        const modalPath = result.outputPath || result.path || '';
        const localUrl = await downloadModalAssetToLoraDir(modalPath, `${job.id}_mot_${spec.id}_${seed}.mp4`);
        return {
          id: spec.id,
          label: spec.label,
          labelAr: spec.labelAr,
          url: localUrl,
          modalPath,
          caption: spec.prompt,
          source: 'generated_49f'
        };
      })
    );

    const uploadedClips = job.motionClips.filter((c) => c.source === 'uploaded');
    const finalClips = [...uploadedClips, ...generatedClips];

    db.prepare(`
      UPDATE character_lora_jobs
      SET angle_sheet_json = ?, motion_clips_json = ?, status = 'motion_ready', error_message = NULL, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(updatedAngleSheet), JSON.stringify(finalClips), new Date().toISOString(), job.id);

    const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
    res.json({ ok: true, job: mapLoraJobRow(updated) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Motion clip generation failed';
    db.prepare('UPDATE character_lora_jobs SET error_message = ?, updated_at = ? WHERE id = ?').run(msg, new Date().toISOString(), job.id);
    res.status(502).json({ error: msg });
  }
});

app.post('/api/lora/jobs/:id/motion/:clipId/regenerate', async (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);
  const clipId = String(req.params.clipId || '').trim();
  const customNote = normalizeStyleNoteForImageModel(req.body?.note || '');

  const existingIdx = job.motionClips.findIndex((c) => c.id === clipId);
  const existingClip = existingIdx >= 0 ? job.motionClips[existingIdx] : null;
  const approvedAngles = job.angleSheet.filter((a) => a.approved && a.url);
  const candidateAngles = approvedAngles.length ? approvedAngles : job.angleSheet.filter((a) => a.url);
  if (!candidateAngles.length) {
    return res.status(400).json({ error: 'لا توجد زوايا معتمدة لإعادة توليد المقطع.' });
  }

  try {
    const resolvedAngles = [];
    for (const ang of candidateAngles) {
      const mPath = ang.modalPath || (await ensureModalPathForLoraUrl(ang.url));
      resolvedAngles.push({ ...ang, modalPath: mPath });
    }
    const specMatch = LORA_MOTION_SPECS.find((m) => m.id === clipId) || LORA_MOTION_SPECS[Math.max(0, existingIdx) % LORA_MOTION_SPECS.length];
    const seed = Math.floor(10000 + Math.random() * 890000);
    const refModalPaths = await ensureReferenceModalPaths(job);

    // Generate clean NATIVE 1024x576 (16:9) anchor frame (ZERO boxblur, ZERO seams, ZERO head crop!)
    const anchorSpec = {
      id: `mot_anchor_${clipId}`,
      label: specMatch.label,
      labelAr: specMatch.labelAr,
      width: 1024,
      height: 576,
      prompt: 'Cinematic 16:9 medium studio portrait centered with full head and generous headroom above the head, clean even neutral studio background edge to edge, sharp focus'
    };
    const generatedAnchor = await generateSingleAngleOnModal(job, anchorSpec, refModalPaths, customNote);
    const videoAnchorModalPath = generatedAnchor.modalPath;

    const extra = customNote ? ` IMPORTANT: ${customNote}.` : '';
    const prompt = `${specMatch.prompt.replace('{TOKEN}', job.triggerToken)}.${extra}`;

    const r = await fetch(`${MODAL_ENGINE_URL}/video`, {
      method: 'POST',
      headers: loraModalHeaders(),
      body: JSON.stringify({
        prompt,
        firstFramePath: videoAnchorModalPath,
        imageStrength: 0.85,
        width: 768,
        height: 448,
        numFrames: 49,
        pureDistilled: true,
        seed,
        jobId: `${job.id}_mot_${clipId}_${seed}`
      })
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`Modal video ${r.status}: ${txt.slice(0, 180)}`);
    }
    const submit = await r.json();
    const result = submit.modalCallId ? await pollModalJobDirect(submit.modalCallId, 480_000) : submit;
    const modalPath = result.outputPath || result.path || '';
    const localUrl = await downloadModalAssetToLoraDir(modalPath, `${job.id}_mot_${clipId}_${seed}.mp4`);

    const regeneratedClip = {
      id: clipId,
      label: existingClip?.label || clipId,
      labelAr: existingClip?.labelAr || existingClip?.label || clipId,
      url: localUrl,
      modalPath,
      caption: prompt,
      source: 'generated_49f'
    };

    // Re-read fresh row right before UPDATE so parallel single-clip redos never overwrite each other!
    const freshRow = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
    const freshJob = freshRow ? mapLoraJobRow(freshRow) : job;
    const nextClips = [...freshJob.motionClips];
    const freshClipIdx = nextClips.findIndex((c) => c.id === clipId);
    if (freshClipIdx >= 0) nextClips[freshClipIdx] = regeneratedClip;
    else nextClips.push(regeneratedClip);

    db.prepare(`
      UPDATE character_lora_jobs
      SET motion_clips_json = ?, status = 'motion_ready', error_message = NULL, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(nextClips), new Date().toISOString(), job.id);

    const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
    res.json({ ok: true, clip: regeneratedClip, job: mapLoraJobRow(updated) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Single motion clip regeneration failed';
    db.prepare('UPDATE character_lora_jobs SET error_message = ?, updated_at = ? WHERE id = ?').run(msg, new Date().toISOString(), job.id);
    res.status(502).json({ error: msg });
  }
});

app.post('/api/lora/jobs/:id/train', async (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);
  const now = new Date().toISOString();

  const approvedAngles = job.angleSheet.filter((a) => a.approved && a.url);
  if (approvedAngles.length < 4) {
    return res.status(400).json({ error: 'يرجى اعتماد 4 زوايا على الأقل قبل بدء تثبيت الشخصية.' });
  }

  try {
    const datasetItems = [];
    const seenPaths = new Set();
    for (const ang of approvedAngles) {
      const mPath = ang.modalPath || (await ensureModalPathForLoraUrl(ang.url));
      if (seenPaths.has(mPath)) continue;
      seenPaths.add(mPath);
      datasetItems.push({
        mediaPath: mPath,
        imagePath: mPath,
        caption: `${job.triggerToken}, ${ang.prompt || ang.label || 'studio portrait, sharp focus, natural lighting'}`
      });
    }
    // Also include up to 10 uploaded reference photos in the dataset so real facial richness is preserved!
    for (const src of job.sourcePhotos.slice(0, 10)) {
      if (!src?.url) continue;
      const mPath = src.modalPath || (await ensureModalPathForLoraUrl(src.url));
      if (seenPaths.has(mPath)) continue;
      seenPaths.add(mPath);
      datasetItems.push({
        mediaPath: mPath,
        imagePath: mPath,
        caption: `${job.triggerToken}, natural portrait reference, sharp focus, authentic lighting`
      });
    }
    for (const clip of job.motionClips) {
      if (!clip.url && !clip.modalPath) continue;
      const mPath = clip.modalPath || (await ensureModalPathForLoraUrl(clip.url));
      if (seenPaths.has(mPath)) continue;
      seenPaths.add(mPath);
      datasetItems.push({
        mediaPath: mPath,
        imagePath: mPath,
        caption: clip.caption || `${job.triggerToken}, natural cinematic motion in studio lighting`
      });
    }

    const modalJobId = `${job.triggerToken}_${job.id.replace(/[^a-z0-9]/gi, '').slice(-6)}`;
    const r = await fetch(`${MODAL_ENGINE_URL}/train/lora`, {
      method: 'POST',
      headers: loraModalHeaders(),
      body: JSON.stringify({
        datasetItems,
        triggerWord: job.triggerToken,
        steps: 2000,
        rank: 64,
        learningRate: 1e-4,
        jobId: modalJobId
      })
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`Modal train ${r.status}: ${txt.slice(0, 180)}`);
    }
    const data = await r.json();
    const trainCallId = data.modalCallId || null;

    db.prepare(`
      UPDATE character_lora_jobs
      SET status = 'training', train_call_id = ?, error_message = NULL, updated_at = ?
      WHERE id = ?
    `).run(trainCallId, now, job.id);

    const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
    res.json({ ok: true, job: mapLoraJobRow(updated), modalCallId: trainCallId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Character training dispatch failed';
    db.prepare("UPDATE character_lora_jobs SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?").run(msg, new Date().toISOString(), job.id);
    res.status(502).json({ error: msg });
  }
});

app.get('/api/lora/jobs/:id/poll-train', async (req, res) => {
  const row = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Character job not found' });
  const job = mapLoraJobRow(row);

  if (job.status !== 'training' || !job.trainCallId) {
    return res.json({ ok: true, modalStatus: job.status, job });
  }

  try {
    const r = await fetch(`${MODAL_ENGINE_URL}/jobs/${encodeURIComponent(job.trainCallId)}`, {
      method: 'GET',
      headers: loraModalHeaders()
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`Modal poll ${r.status}: ${txt.slice(0, 160)}`);
    }
    const data = await r.json();
    if (data.status === 'completed') {
      const result = data.result || {};
      const loraPath = result.loraPath || result.outputPath || `/domtak_out/loras/${job.triggerToken}.safetensors`;
      const now = new Date().toISOString();
      db.prepare(`
        UPDATE character_lora_jobs
        SET status = 'completed', lora_path = ?, error_message = NULL, updated_at = ?
        WHERE id = ?
      `).run(loraPath, now, job.id);
      db.prepare('UPDATE artists SET lora_path = ? WHERE id = ?').run(loraPath, job.artistId);
      const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
      return res.json({ ok: true, modalStatus: 'completed', job: mapLoraJobRow(updated) });
    }
    if (data.status === 'failed') {
      const errMsg = data.error || 'Training job failed on GPU';
      db.prepare(`
        UPDATE character_lora_jobs
        SET status = 'failed', error_message = ?, updated_at = ?
        WHERE id = ?
      `).run(errMsg, new Date().toISOString(), job.id);
      const updated = db.prepare('SELECT * FROM character_lora_jobs WHERE id = ?').get(job.id);
      return res.json({ ok: true, modalStatus: 'failed', job: mapLoraJobRow(updated) });
    }
    return res.json({ ok: true, modalStatus: data.status || 'running', job });
  } catch (err) {
    return res.status(502).json({ error: err instanceof Error ? err.message : 'Poll failed' });
  }
});

app.delete('/api/lora/jobs/:id', (req, res) => {
  db.prepare('DELETE FROM character_lora_jobs WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// --- CHARACTER VOICE LOCKING & DIALECT SPEECH PIPELINE (LOCALHOST -> MODAL) ---
const execFileAsyncVoice = promisify(execFile);

app.post('/api/artists/:id/voice', loraUpload.single('voice'), async (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist not found' });

  const { dialect = 'خليجي', rulesAccepted } = req.body || {};
  const accepted = rulesAccepted === 'true' || rulesAccepted === true || rulesAccepted === '1';
  if (!accepted) {
    return res.status(400).json({
      error: 'يرجى تأكيد المسؤولية القانونية والموافقة على فحص الصوت عبر IDENTAY.com قبل تثبيت الصوت.'
    });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'يرجى رفع ملف صوتي واضح (WAV/MP3/M4A).' });
  }

  try {
    const rawPath = req.file.path;
    const cleanFilename = `voice_ref_${artist.id}_${Date.now()}.wav`;
    const cleanLocalPath = path.join(LORA_DIR, cleanFilename);

    // Normalize uploaded voice sample to clean mono 24kHz WAV (-14 LUFS) and extract up to 45s clean reference
    try {
      await execFileAsyncVoice('ffmpeg', [
        '-y',
        '-i',
        rawPath,
        '-t',
        '45',
        '-ac',
        '1',
        '-ar',
        '24000',
        '-af',
        'highpass=f=80,loudnorm=I=-14:TP=-1.5:LRA=11',
        cleanLocalPath
      ]);
    } catch {
      fs.copyFileSync(rawPath, cleanLocalPath);
    }

    const up = await uploadAssetToModal({
      localFilePath: cleanLocalPath,
      filename: cleanFilename
    });

    const voiceRefUrl = `/uploads/lora/${cleanFilename}`;
    db.prepare(`
      UPDATE artists
      SET voice_ref_url = ?, voice_ref_modal_path = ?, voice_dialect = ?, voice_engine = 'modal_chatterbox'
      WHERE id = ?
    `).run(voiceRefUrl, up.path, String(dialect || 'خليجي').trim(), artist.id);

    const updated = db.prepare('SELECT * FROM artists WHERE id = ?').get(artist.id);
    res.json({ ok: true, artist: mapArtistRow(updated), voiceRefUrl, voiceRefModalPath: up.path });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Voice upload failed' });
  }
});

app.post('/api/artists/:id/voice/speak', async (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist not found' });
  if (!artist.voice_ref_modal_path && !artist.voice_ref_url) {
    return res.status(400).json({ error: 'يرجى تثبيت صوت الشخصية أولاً قبل توليد الكلام.' });
  }

  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: 'يرجى كتابة النص المراد نطقه.' });
  const languageId = String(req.body?.languageId || (/[a-zA-Z]/.test(text) && !/[\u0600-\u06FF]/.test(text) ? 'en' : 'ar'));
  const emotion = String(req.body?.emotion || 'neutral');
  const emotionMap = {
    neutral: { exaggeration: 0.55, cfgWeight: 0.5 },
    calm: { exaggeration: 0.25, cfgWeight: 0.65 },
    slow: { exaggeration: 0.30, cfgWeight: 0.78 },
    sad: { exaggeration: 0.35, cfgWeight: 0.72 },
    excited: { exaggeration: 0.85, cfgWeight: 0.38 },
    angry: { exaggeration: 1.15, cfgWeight: 0.32 }
  };
  const { exaggeration, cfgWeight } = emotionMap[emotion] || emotionMap.neutral;

  try {
    let refModalPath = artist.voice_ref_modal_path;
    if (!refModalPath && artist.voice_ref_url) {
      refModalPath = await ensureModalPathForLoraUrl(artist.voice_ref_url);
      db.prepare('UPDATE artists SET voice_ref_modal_path = ? WHERE id = ?').run(refModalPath, artist.id);
    }

    const jobId = `tts_${artist.id.slice(-6)}_${Date.now()}`;
    const r = await fetch(`${MODAL_ENGINE_URL}/voice/clone`, {
      method: 'POST',
      headers: loraModalHeaders(),
      body: JSON.stringify({
        text,
        refAudioPath: refModalPath,
        languageId,
        addConcertReverb: false,
        exaggeration,
        cfgWeight,
        jobId
      })
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`Modal voice ${r.status}: ${txt.slice(0, 180)}`);
    }
    const submit = await r.json();
    const result = submit.modalCallId ? await pollModalJobDirect(submit.modalCallId, 240_000) : submit;
    const rawModalPath = result.outputPath || result.path || '';
    const rawLocalUrl = await downloadModalAssetToLoraDir(rawModalPath, `${jobId}_raw.wav`);

    // Apply CINA Rule #41 (agate + loudnorm -14 LUFS) so lip-sync audio is crystal-clean & high-contrast
    const rawLocalPath = path.join(LORA_DIR, `${jobId}_raw.wav`);
    const gatedFilename = `${jobId}.wav`;
    const gatedLocalPath = path.join(LORA_DIR, gatedFilename);
    let finalAudioUrl = rawLocalUrl;
    let finalAudioModalPath = rawModalPath;
    try {
      await execFileAsyncVoice('ffmpeg', [
        '-y',
        '-i',
        rawLocalPath,
        '-ac',
        '2',
        '-ar',
        '48000',
        '-af',
        'highpass=f=80,agate=threshold=0.015:ratio=4:attack=5:release=100,loudnorm=I=-14:TP=-1.5:LRA=11',
        gatedLocalPath
      ]);
      const upGated = await uploadAssetToModal({
        localFilePath: gatedLocalPath,
        filename: gatedFilename
      });
      finalAudioUrl = `/uploads/lora/${gatedFilename}`;
      finalAudioModalPath = upGated.path;
    } catch {
      // Fallback to raw WAV if ffmpeg fails
    }

    saveCharacterVaultItem({
      artistId: artist.id,
      kind: 'audio',
      url: finalAudioUrl,
      modalPath: finalAudioModalPath,
      source: 'tts'
    });

    res.json({
      ok: true,
      audioUrl: finalAudioUrl,
      audioModalPath: finalAudioModalPath,
      dialect: artist.voice_dialect || 'خليجي',
      engine: 'modal_chatterbox'
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Voice generation failed' });
  }
});

app.post('/api/artists/:id/voice/record', loraUpload.single('audio'), async (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist not found' });
  if (!req.file) return res.status(400).json({ error: 'يرجى تسجيل الصوت أولاً.' });

  try {
    const jobId = `mic_${artist.id.slice(-6)}_${Date.now()}`;
    const rawCleanFilename = `${jobId}_rawclean.wav`;
    const rawCleanPath = path.join(LORA_DIR, rawCleanFilename);

    // 1. Broadcast vocal pre-EQ on laptop mic (remove 300Hz room boxiness + crisp 3.2kHz vocal clarity + gentle air) -> 48kHz stereo WAV
    await execFileAsyncVoice('ffmpeg', [
      '-y',
      '-i',
      req.file.path,
      '-ac',
      '2',
      '-ar',
      '48000',
      '-af',
      'highpass=f=85,equalizer=f=300:t=q:w=1.4:g=-2.5,equalizer=f=3200:t=q:w=1.2:g=2.5,highshelf=f=8000:g=1.5,loudnorm=I=-16:TP=-1.5:LRA=11',
      rawCleanPath
    ]);

    const upRaw = await uploadAssetToModal({
      localFilePath: rawCleanPath,
      filename: rawCleanFilename
    });

    // 2. If character has a linked RVC-v2 48kHz Voice Capsule, convert the live performance through the capsule!
    let finalLocalUrl = `/uploads/lora/${rawCleanFilename}`;
    let finalModalPath = upRaw.path;
    let usedCapsule = false;

    if (artist.voice_capsule_path) {
      const rvcRes = await fetch(`${MODAL_ENGINE_URL}/voice/rvc-convert`, {
        method: 'POST',
        headers: loraModalHeaders(),
        body: JSON.stringify({
          inputAudioPath: upRaw.path,
          capsulePath: artist.voice_capsule_path,
          pitchShift: 0,
          indexRate: 0.15,
          autoPitchMatch: true,
          jobId: `${jobId}_rvc`
        })
      });
      if (!rvcRes.ok) {
        const txt = await rvcRes.text().catch(() => '');
        throw new Error(`Modal RVC ${rvcRes.status}: ${txt.slice(0, 180)}`);
      }
      const submit = await rvcRes.json();
      const result = submit.modalCallId ? await pollModalJobDirect(submit.modalCallId, 240_000) : submit;
      const rvcModalPath = result.outputPath || result.path || '';
      const rvcRawFile = `${jobId}_rvc48k.wav`;
      await downloadModalAssetToLoraDir(rvcModalPath, rvcRawFile);

      // Apply gentle CINA Rule #41 + 48kHz STEREO studio clarity (zero muffled gate clipping!)
      const gatedFilename = `${jobId}.wav`;
      const gatedLocalPath = path.join(LORA_DIR, gatedFilename);
      await execFileAsyncVoice('ffmpeg', [
        '-y',
        '-i',
        path.join(LORA_DIR, rvcRawFile),
        '-ac',
        '2',
        '-ar',
        '48000',
        '-af',
        'highpass=f=75,agate=threshold=0.008:ratio=2.5:attack=5:release=160,equalizer=f=3200:t=q:w=1.4:g=2.2,loudnorm=I=-14:TP=-1.5:LRA=11',
        gatedLocalPath
      ]);
      const upGated = await uploadAssetToModal({ localFilePath: gatedLocalPath, filename: gatedFilename });
      finalLocalUrl = `/uploads/lora/${gatedFilename}`;
      finalModalPath = upGated.path;
      usedCapsule = true;
    }

    saveCharacterVaultItem({
      artistId: artist.id,
      kind: 'audio',
      url: finalLocalUrl,
      modalPath: finalModalPath,
      source: usedCapsule ? 'rvc48k_capsule' : 'live_mic_direct'
    });

    res.json({
      ok: true,
      audioUrl: finalLocalUrl,
      audioModalPath: finalModalPath,
      usedCapsule,
      source: usedCapsule ? 'rvc48k_capsule' : 'live_mic_direct'
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Mic audio processing failed' });
  }
});

function saveCharacterVaultItem({ artistId, kind, url, modalPath = null, source = 'capsule', title = '' }) {
  const existing = db.prepare('SELECT id FROM character_media_vault WHERE artist_id = ? AND url = ?').get(artistId, url);
  if (existing) return existing.id;
  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM character_media_vault WHERE artist_id = ? AND kind = ?')
    .get(artistId, kind);
  const nextNum = Number(countRow?.cnt || 0) + 1;
  const defaultTitle = kind === 'video' ? `فيديو #${nextNum}` : `صوت #${nextNum}`;
  const id = `cmv-${uuidv4().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO character_media_vault (id, artist_id, kind, title, url, modal_path, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, artistId, kind, String(title || '').trim() || defaultTitle, url, modalPath || null, source, new Date().toISOString());

  // Non-blocking mirror to Cloudflare R2 / Edge Storage when configured (so Cloud Run restarts never lose media)
  if (String(url || '').startsWith('/uploads/lora/')) {
    const fname = path.basename(url);
    const localFp = path.join(LORA_DIR, fname);
    if (fs.existsSync(localFp)) {
      const mime = kind === 'video' ? 'video/mp4' : fname.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
      uploadToEdgeStorage(localFp, `character_vault/${artistId}/${fname}`, mime)
        .then((edgeUrl) => {
          if (edgeUrl) {
            db.prepare('UPDATE character_media_vault SET url = ? WHERE id = ?').run(edgeUrl, id);
          }
        })
        .catch(() => {});
    }
  }
  return id;
}

app.get('/api/artists/:id/voice/history', (req, res) => {
  const artist = db.prepare('SELECT id FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist not found' });
  const suffix = artist.id.slice(-6);
  // One-time sync of any existing on-disk takes into SQLite character_media_vault
  try {
    const existingCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM character_media_vault WHERE artist_id = ?')
      .get(artist.id);
    if (Number(existingCount?.cnt || 0) === 0) {
      const files = fs
        .readdirSync(LORA_DIR)
        .filter((f) => (f.startsWith(`mic_${suffix}_`) || f.startsWith(`tts_${suffix}_`) || f.startsWith(`talk_${suffix}_`)) && !f.includes('_raw') && !f.includes('_rvc48k'))
        .sort();
      for (const f of files) {
        saveCharacterVaultItem({
          artistId: artist.id,
          kind: f.endsWith('.mp4') ? 'video' : 'audio',
          url: `/uploads/lora/${f}`,
          source: f.startsWith('talk_') ? 'talking_video' : f.startsWith('mic_') ? 'rvc48k_capsule' : 'tts'
        });
      }
    }
  } catch {
    // ignore
  }
  const promotedOnly = req.query.promotedOnly === '1' || req.query.promotedOnly === 'true';
  const rows = promotedOnly
    ? db
        .prepare('SELECT * FROM character_media_vault WHERE artist_id = ? AND promoted_to_cina = 1 ORDER BY created_at DESC LIMIT 40')
        .all(artist.id)
    : db
        .prepare('SELECT * FROM character_media_vault WHERE artist_id = ? ORDER BY created_at DESC LIMIT 40')
        .all(artist.id);
  res.json({
    ok: true,
    items: rows.map((r) => ({
      id: r.id,
      artistId: r.artist_id,
      kind: r.kind,
      title: r.title,
      url: r.url,
      modalPath: r.modal_path || null,
      source: r.source,
      promotedToCina: Boolean(r.promoted_to_cina),
      createdAt: r.created_at
    }))
  });
});

app.patch('/api/artists/:id/voice/history/:itemId', (req, res) => {
  const row = db
    .prepare('SELECT * FROM character_media_vault WHERE id = ? AND artist_id = ?')
    .get(req.params.itemId, req.params.id);
  if (!row) return res.status(404).json({ error: 'Media item not found' });

  const hasTitle = typeof req.body?.title === 'string' && req.body.title.trim().length > 0;
  const hasPromoted = typeof req.body?.promotedToCina === 'boolean';
  if (!hasTitle && !hasPromoted) {
    return res.status(400).json({ error: 'Provide title or promotedToCina' });
  }
  const nextTitle = hasTitle ? req.body.title.trim().slice(0, 80) : row.title;
  const nextPromoted = hasPromoted ? (req.body.promotedToCina ? 1 : 0) : Number(row.promoted_to_cina || 0);
  db.prepare('UPDATE character_media_vault SET title = ?, promoted_to_cina = ? WHERE id = ?').run(
    nextTitle,
    nextPromoted,
    row.id
  );
  res.json({ ok: true, id: row.id, title: nextTitle, promotedToCina: Boolean(nextPromoted) });
});

// ---------------------------------------------------------------------------
// CINA DIRECTOR HIERARCHICAL PROJECTS & EPISODES (Series / Music Video / Film)
// ---------------------------------------------------------------------------
function mapCinaProjectRow(r) {
  let blueprint = null;
  try {
    blueprint = r.blueprint_json ? JSON.parse(r.blueprint_json) : null;
  } catch {
    blueprint = null;
  }
  return {
    id: r.id,
    ownerArtistId: r.owner_artist_id || null,
    projectType: r.project_type || 'music_video',
    title: r.title,
    seasonNum: Number(r.season_num || 1),
    episodeNum: Number(r.episode_num || 1),
    episodeTitle: r.episode_title || '',
    characterArtistId: r.character_artist_id || null,
    status: r.status || 'draft',
    blueprint,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

app.get('/api/cina/projects', (req, res) => {
  const ownerArtistId = String(req.query.ownerArtistId || '').trim();
  const rows = ownerArtistId
    ? db
        .prepare('SELECT * FROM cina_projects WHERE owner_artist_id = ? OR owner_artist_id IS NULL ORDER BY updated_at DESC LIMIT 80')
        .all(ownerArtistId)
    : db.prepare('SELECT * FROM cina_projects ORDER BY updated_at DESC LIMIT 80').all();
  res.json({ ok: true, projects: rows.map(mapCinaProjectRow) });
});

app.post('/api/cina/projects', (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Project title is required' });
  const allowedTypes = new Set(['series', 'music_video', 'short_film', 'commercial', 'taks_9_16']);
  const projectType = allowedTypes.has(String(req.body?.projectType || ''))
    ? String(req.body.projectType)
    : 'music_video';
  const id = `cproj-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const ownerArtistId = req.body?.ownerArtistId ? String(req.body.ownerArtistId).trim() : null;
  const seasonNum = Math.max(1, Number(req.body?.seasonNum || 1));
  const episodeNum = Math.max(1, Number(req.body?.episodeNum || 1));
  const episodeTitle = String(req.body?.episodeTitle || '').trim().slice(0, 120);
  const characterArtistId = req.body?.characterArtistId ? String(req.body.characterArtistId).trim() : null;

  db.prepare(`
    INSERT INTO cina_projects (
      id, owner_artist_id, project_type, title, season_num, episode_num, episode_title,
      character_artist_id, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
  `).run(
    id,
    ownerArtistId,
    projectType,
    title.slice(0, 120),
    seasonNum,
    episodeNum,
    episodeTitle,
    characterArtistId,
    now,
    now
  );
  const created = db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(id);
  res.status(201).json({ ok: true, project: mapCinaProjectRow(created) });
});

app.patch('/api/cina/projects/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found' });
  const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 120) : row.title;
  const seasonNum = req.body?.seasonNum !== undefined ? Math.max(1, Number(req.body.seasonNum) || 1) : row.season_num;
  const episodeNum = req.body?.episodeNum !== undefined ? Math.max(1, Number(req.body.episodeNum) || 1) : row.episode_num;
  const episodeTitle = typeof req.body?.episodeTitle === 'string' ? req.body.episodeTitle.trim().slice(0, 120) : row.episode_title;
  const characterArtistId = req.body?.characterArtistId !== undefined ? (req.body.characterArtistId || null) : row.character_artist_id;
  const status = typeof req.body?.status === 'string' && req.body.status.trim() ? req.body.status.trim() : row.status;
  const blueprintJson =
    req.body?.blueprint !== undefined
      ? req.body.blueprint
        ? JSON.stringify(req.body.blueprint)
        : null
      : row.blueprint_json;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE cina_projects
    SET title = ?, season_num = ?, episode_num = ?, episode_title = ?, character_artist_id = ?, status = ?, blueprint_json = ?, updated_at = ?
    WHERE id = ?
  `).run(title, seasonNum, episodeNum, episodeTitle, characterArtistId, status, blueprintJson, now, row.id);

  const updated = db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(row.id);
  res.json({ ok: true, project: mapCinaProjectRow(updated) });
});

app.delete('/api/cina/projects/:id', (req, res) => {
  const row = db.prepare('SELECT id, title FROM cina_projects WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found' });
  db.prepare('DELETE FROM cina_projects WHERE id = ?').run(row.id);
  try {
    db.prepare('DELETE FROM cina_batches WHERE title_ar = ? OR title_en = ?').run(row.title, row.title);
    db.prepare('DELETE FROM studio_audio_assets WHERE project_id = ?').run(row.id);
    db.prepare('DELETE FROM cina_chat_messages WHERE project_id = ?').run(row.id);
  } catch {
    // non-fatal cleanup
  }
  res.json({ ok: true, deletedId: row.id });
});

app.delete('/api/artists/:id/voice/history/:itemId', (req, res) => {
  const row = db
    .prepare('SELECT * FROM character_media_vault WHERE id = ? AND artist_id = ?')
    .get(req.params.itemId, req.params.id);
  if (!row) return res.status(404).json({ error: 'Media item not found' });
  db.prepare('DELETE FROM character_media_vault WHERE id = ?').run(row.id);
  try {
    const cleanRel = String(row.url || '').replace(/^\/uploads\//, '').replace(/^\/+/, '');
    const fp = path.join(UPLOADS_DIR, cleanRel);
    if (cleanRel.startsWith('lora/') && fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {
    // non-fatal
  }
  res.json({ ok: true, deletedId: row.id });
});

app.post('/api/artists/:id/voice/talking-video', async (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist not found' });

  const audioModalPath = String(req.body?.audioModalPath || '').trim();
  const scenePrompt = String(req.body?.scenePrompt || '').trim();
  if (!audioModalPath) {
    return res.status(400).json({ error: 'يرجى توليد الصوت أولاً قبل إنشاء الفيديو الناطق.' });
  }

  try {
    // Pick character's locked LoRA (if any) and latest approved portrait for visual anchor
    const latestJob = db
      .prepare('SELECT * FROM character_lora_jobs WHERE artist_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(artist.id);
    const mappedJob = latestJob ? mapLoraJobRow(latestJob) : null;
    const loraPath = artist.lora_path || mappedJob?.loraPath || null;
    const triggerToken = mappedJob?.triggerToken || artist.name;
    // Generate a TRUE NATIVE 1024x576 (16:9) waist-up Frame 0 with generous headroom (Zaid Rule #35/#36!)
    // NEVER pass a 768x768 square close-up into a 1024x576 16:9 video or LTX-2.5 will slice off the top of the head/agal!
    let firstFramePath = null;
    if (mappedJob && (mappedJob.sourcePhotos.length > 0 || mappedJob.angleSheet.length > 0)) {
      try {
        const refModalPaths = await ensureReferenceModalPaths(mappedJob);
        if (refModalPaths.length > 0) {
          const sceneBg = scenePrompt
            ? scenePrompt
            : 'clean neutral light-grey modern broadcast studio background, balanced soft natural studio lighting';
          const frame0Spec = {
            id: `talk_ff_${Date.now()}`,
            label: '16:9 Studio Frame 0',
            labelAr: 'فريم استوديو 16:9',
            width: 1024,
            height: 576,
            prompt:
              `Cinematic 16:9 medium waist-up portrait, person seated comfortably facing the camera with relaxed closed lips, full head and headwear completely visible with generous open headroom above the head, ${sceneBg}`
          };
          const generatedFf = await generateSingleAngleOnModal(mappedJob, frame0Spec, refModalPaths);
          firstFramePath = generatedFf.modalPath;
        }
      } catch {
        const refAngle = mappedJob?.angleSheet?.find((a) => a.approved && a.modalPath) || mappedJob?.angleSheet?.[0] || null;
        firstFramePath = refAngle?.modalPath || null;
      }
    }

    // CINA Lip-Sync Rules (#35-#41): positive-only prompt, medium waist-up framing with full headroom, neutral clean lighting
    const prompt =
      scenePrompt
        ? `${triggerToken}, medium waist-up shot with full head and generous headroom visible, ${scenePrompt}, camera holds steady at constant distance, speaking clearly with natural expressive mouth and jaw articulation, gentle blinking`
        : `${triggerToken}, medium waist-up shot in a clean neutral light-grey modern studio with full head and generous headroom visible, camera holds steady at constant distance, speaking clearly with natural expressive mouth and jaw articulation, relaxed shoulders, subtle natural head nods and gentle blinking, crisp balanced daylight studio lighting`;

    // Compute exact 8k+1 frame count AND pad WAV to exact (numFrames / 24.0) duration (Rule #36!)
    // Prevents LTX-2.5 a2vid_two_stage orange/color flash on trailing frames after audio ends!
    let numFrames = 121;
    let driverAudioModalPath = audioModalPath;
    try {
      const baseName = path.basename(audioModalPath).replace(/^[a-f0-9]{8}_/, '');
      const localMatch = path.join(LORA_DIR, baseName);
      if (fs.existsSync(localMatch)) {
        const { stdout } = await execFileAsyncVoice('ffprobe', [
          '-v', 'error',
          '-show_entries', 'format=duration',
          '-of', 'default=noprint_wrappers=1:nokey=1',
          localMatch
        ]);
        const dur = Math.max(2, Math.min(10, parseFloat(String(stdout || '').trim()) || 5));
        const rawF = Math.ceil((dur + 0.35) * 24) + 1;
        numFrames = Math.max(49, Math.min(241, Math.ceil((rawF - 1) / 8) * 8 + 1));
        const exactSec = (numFrames / 24.0).toFixed(3);
        const paddedName = `pad_${artist.id.slice(-6)}_${Date.now()}.wav`;
        const paddedPath = path.join(LORA_DIR, paddedName);
        await execFileAsyncVoice('ffmpeg', [
          '-y',
          '-i', localMatch,
          '-ac', '2',
          '-ar', '48000',
          '-af', `apad=pad_dur=1.0,atrim=0:${exactSec},afade=t=out:st=${Math.max(0.2, Number(exactSec) - 0.15).toFixed(3)}:d=0.15`,
          paddedPath
        ]);
        const upPad = await uploadAssetToModal({ localFilePath: paddedPath, filename: paddedName });
        driverAudioModalPath = upPad.path;
      }
    } catch {
      numFrames = 121;
    }

    const jobId = `talk_${artist.id.slice(-6)}_${Date.now()}`;
    const r = await fetch(`${MODAL_ENGINE_URL}/video`, {
      method: 'POST',
      headers: loraModalHeaders(),
      body: JSON.stringify({
        prompt,
        firstFramePath: firstFramePath || undefined,
        characterLoraPath: loraPath || undefined,
        vocalStemPath: driverAudioModalPath,
        mixAudioPath: driverAudioModalPath,
        autoAudioDuration: false,
        numFrames,
        width: 1024,
        height: 576,
        useDistilledLora: true,
        pureDistilled: false,
        steps: 30,
        a2vGuidanceScale: 3.5,
        videoCfgScale: 3.0,
        loraStrength: 0.65,
        imageStrength: firstFramePath ? 0.75 : undefined,
        jobId
      })
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`Modal video ${r.status}: ${txt.slice(0, 180)}`);
    }
    const submit = await r.json();
    const result = submit.modalCallId ? await pollModalJobDirect(submit.modalCallId, 480_000) : submit;
    const videoModalPath = result.outputPath || result.path || '';
    const videoUrl = await downloadModalAssetToLoraDir(videoModalPath, `${jobId}.mp4`);

    saveCharacterVaultItem({
      artistId: artist.id,
      kind: 'video',
      url: videoUrl,
      modalPath: videoModalPath,
      source: 'talking_video'
    });

    res.json({ ok: true, videoUrl, videoModalPath });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Talking video generation failed' });
  }
});

// --- GLOBAL AI & MCP DISCOVERY STANDARD (/llms.txt & /.well-known/mcp.json) ---
app.get('/llms.txt', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(`# DomTak.ai — AI Entertainment & Autonomous Creation Platform

> Official AI Agent & MCP Discovery Guide for DomTak.ai (https://domtak.ai)

## MCP Server (Model Context Protocol)
- Discovery JSON: ${origin}/.well-known/mcp.json
- Transport: stdio JSON-RPC 2.0 (mcp/domtak-mcp-server.js)
- Authentication: X-DomTak-API-Key (generate inside DomTak Pro Studio -> Content, Comments & API)
- Available Creator & Studio Tools:
  - domtak_list_content
  - domtak_edit_content
  - domtak_delete_content
  - domtak_list_comments
  - domtak_reply_comment
  - domtak_moderate_comment
  - domtak_list_custom_requests
  - domtak_list_characters
  - domtak_get_analytics

## REST APIs (External Publishing & Advertising Partners)
- Creator Publishing & Replies API v1 (Header: X-DomTak-API-Key):
  - GET /api/v1/creator/content
  - PATCH /api/v1/creator/content/:id
  - DELETE /api/v1/creator/content/:id
  - GET /api/v1/creator/comments
  - POST /api/v1/creator/comments/:id/reply
  - PATCH /api/v1/creator/comments/:id
- Advertisers & Campaigns API:
  - POST /api/ads/auth/send-pin
  - POST /api/ads/auth/verify-pin
  - POST /api/ads/campaigns
  - GET /api/ads/targeted

## Identity & IP Referee
- All Creators, Studios, Characters, Voices & Releases are certified via https://identay.com
`);
});

app.get('/.well-known/mcp.json', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.json({
    name: 'domtak-mcp-server',
    version: '1.0.0',
    description: 'Official DomTak.ai MCP Server for Creators, Production Studios & Autonomous Publishing Agents.',
    homepage: 'https://domtak.ai',
    docs: `${origin}/llms.txt`,
    authentication: {
      type: 'api_key',
      header: 'X-DomTak-API-Key',
      obtainAt: `${origin} (Pro Studio -> Content, Comments & API)`
    },
    tools: [
      'domtak_list_content',
      'domtak_edit_content',
      'domtak_delete_content',
      'domtak_list_comments',
      'domtak_reply_comment',
      'domtak_moderate_comment',
      'domtak_list_custom_requests',
      'domtak_list_characters',
      'domtak_get_analytics'
    ]
  });
});

// Serve built frontend in production (GCP Cloud Run) — disable HTML caching so updates show immediately
const CLIENT_DIST = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(
    express.static(CLIENT_DIST, {
      dotfiles: 'allow',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`) || /\.(png|jpe?g|webp|svg|woff2|mp4|mp3)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('CDN-Cache-Control', 'public, max-age=31536000, immutable');
        }
      }
    })
  );
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/uploads/') || req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.sendFile(path.join(CLIENT_DIST, 'index.html'), { dotfiles: 'allow' });
  });
}

async function startServer() {
  await bootstrapPostgresSchema(rawDb);
  const server = app.listen(PORT, () => {
    console.log(`🚀 DomTak.ai Streaming Platform API running on http://localhost:${PORT}`);
  });

  const gracefulShutdown = async () => {
    console.log('⏳ Flushing pending PostgreSQL writes before shutdown...');
    await flushPostgresWrites();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

startServer();
