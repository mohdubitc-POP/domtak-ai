import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { getDecryptedSecret } from './secretsSettings.js';
import { topupCredits } from './creditsKyc.js';

function readStripeConfig() {
  const publishableKey = String(process.env.STRIPE_PUBLISHABLE_KEY || getDecryptedSecret('STRIPE_PUBLISHABLE_KEY') || '').trim();
  const secretKey = String(process.env.STRIPE_SECRET_KEY || getDecryptedSecret('STRIPE_SECRET_KEY') || '').trim();
  const webhookSecret = String(process.env.STRIPE_WEBHOOK_SECRET || getDecryptedSecret('STRIPE_WEBHOOK_SECRET') || '').trim();
  const mode = String(process.env.STRIPE_MODE || getDecryptedSecret('STRIPE_MODE') || (secretKey.startsWith('sk_live_') ? 'live' : 'sandbox')).trim();
  return {
    configured: Boolean(publishableKey && secretKey),
    webhookConfigured: Boolean(webhookSecret),
    mode,
    publishableKey,
    secretKey,
    webhookSecret
  };
}

export function getPublicStripeConfig() {
  const cfg = readStripeConfig();
  return {
    configured: cfg.configured,
    webhookConfigured: cfg.webhookConfigured,
    mode: cfg.mode,
    publishableKey: cfg.publishableKey || null
  };
}

async function stripeRequest(endpoint, { method = 'GET', formBody = null, secretKey }) {
  const headers = {
    Authorization: `Bearer ${secretKey}`
  };
  let body;
  if (formBody) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(formBody).toString();
  }
  const resp = await fetch(`https://api.stripe.com/v1${endpoint}`, {
    method,
    headers,
    body
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Stripe API error (${resp.status})`);
  }
  return data;
}

/**
 * Computes dynamic final USD price & credits from DB `admin_credit_packs` + optional `admin_discounts`.
 */
export function resolvePackPricing(packId, promoCode = '') {
  const pack = db.prepare('SELECT * FROM admin_credit_packs WHERE id = ? AND is_active = 1').get(packId);
  if (!pack) {
    const err = new Error('Selected credit pack not found or inactive.');
    err.statusCode = 404;
    throw err;
  }

  let finalPriceUsd = Number(pack.price_usd);
  let bonusCredits = 0;
  let appliedPromo = null;

  const cleanCode = String(promoCode || '').trim().toUpperCase();
  if (cleanCode) {
    const disc = db.prepare('SELECT * FROM admin_discounts WHERE UPPER(code) = ? AND is_active = 1').get(cleanCode);
    if (disc && Number(disc.used_count || 0) < Number(disc.max_uses || 1000)) {
      const pct = Math.max(0, Math.min(90, Number(disc.discount_percent || 0)));
      finalPriceUsd = Math.max(0.5, Number((finalPriceUsd * (1 - pct / 100)).toFixed(2)));
      bonusCredits = Math.max(0, Number(disc.bonus_credits || 0));
      appliedPromo = disc.code;
    }
  }

  return {
    pack,
    amountCents: Math.max(50, Math.round(finalPriceUsd * 100)),
    finalPriceUsd,
    baseCredits: Number(pack.credits),
    bonusCredits,
    totalCredits: Number(pack.credits) + bonusCredits,
    appliedPromo
  };
}

/**
 * Step 1: Creates an Embedded Stripe PaymentIntent (works inside DomTak's own UI theme + 3DS pop-up).
 */
export async function createStripePaymentIntent({ userId, userEmail = '', packId, promoCode = '', autoRenew = false }) {
  const cfg = readStripeConfig();
  if (!cfg.configured) {
    const err = new Error('Stripe Publishable & Secret keys are not configured yet in /admin.');
    err.statusCode = 400;
    throw err;
  }

  const pricing = resolvePackPricing(packId, promoCode);
  const form = {
    amount: String(pricing.amountCents),
    currency: 'usd',
    'automatic_payment_methods[enabled]': 'true',
    description: `DomTak.ai — ${pricing.pack.name_en} (${pricing.totalCredits} Credits)`,
    'metadata[userId]': String(userId),
    'metadata[packId]': String(packId),
    'metadata[promoCode]': String(pricing.appliedPromo || ''),
    'metadata[autoRenew]': autoRenew ? '1' : '0',
    'metadata[totalCredits]': String(pricing.totalCredits)
  };
  if (userEmail) form.receipt_email = userEmail;
  if (autoRenew) form.setup_future_usage = 'off_session';

  const pi = await stripeRequest('/payment_intents', {
    method: 'POST',
    formBody: form,
    secretKey: cfg.secretKey
  });

  return {
    clientSecret: pi.client_secret,
    paymentIntentId: pi.id,
    publishableKey: cfg.publishableKey,
    mode: cfg.mode,
    amountUsd: pricing.finalPriceUsd,
    totalCredits: pricing.totalCredits,
    packNameEn: pricing.pack.name_en,
    packNameAr: pricing.pack.name_ar,
    appliedPromo: pricing.appliedPromo,
    autoRenew: Boolean(autoRenew)
  };
}

/**
 * Idempotently fulfills a succeeded Stripe PaymentIntent (called by confirm-payment OR webhook).
 */
export function fulfillSucceededPaymentIntent(pi) {
  const piId = pi?.id;
  if (!piId || pi.status !== 'succeeded') {
    const err = new Error(`PaymentIntent is not succeeded (status=${pi?.status || 'unknown'}).`);
    err.statusCode = 400;
    throw err;
  }

  const idempotencyMarker = `stripe_pi:${piId}`;
  const alreadyCredited = db
    .prepare('SELECT id FROM credit_ledger WHERE note LIKE ? LIMIT 1')
    .get(`%${idempotencyMarker}%`);

  const userId = pi.metadata?.userId || 'demo-creator';
  const packId = pi.metadata?.packId || 'pack-creator';
  const promoCode = pi.metadata?.promoCode || '';

  if (alreadyCredited) {
    return { alreadyFulfilled: true, paymentIntentId: piId, userId };
  }

  const result = topupCredits({
    userId,
    packId,
    promoCode,
    paymentRef: idempotencyMarker
  });

  // Also log USD revenue in `transactions` table
  try {
    const amountUsd = Number((Number(pi.amount_received || pi.amount || 0) / 100).toFixed(2));
    db.prepare(
      `INSERT OR IGNORE INTO transactions
       (id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, license_certificate_id, created_at)
       VALUES (?, 'subscription', NULL, ?, NULL, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      `tx-${uuidv4().slice(0, 10)}`,
      pi.description || `Credits Pack (${packId})`,
      userId,
      pi.receipt_email || userId,
      amountUsd,
      amountUsd,
      piId,
      new Date().toISOString()
    );
  } catch {
    // non-fatal ledger log
  }

  return { alreadyFulfilled: false, paymentIntentId: piId, userId, ...result };
}

/**
 * Step 2 (No Webhook Required!): Verifies PaymentIntent directly with Stripe API and credits wallet.
 */
export async function verifyAndConfirmStripePayment(paymentIntentId) {
  const cfg = readStripeConfig();
  if (!cfg.configured) {
    const err = new Error('Stripe is not configured in /admin.');
    err.statusCode = 400;
    throw err;
  }
  const pi = await stripeRequest(`/payment_intents/${encodeURIComponent(paymentIntentId)}`, {
    method: 'GET',
    secretKey: cfg.secretKey
  });
  return fulfillSucceededPaymentIntent(pi);
}

/**
 * Verifies Stripe-Signature header (t=...,v1=...) using HMAC-SHA256.
 */
export function verifyStripeWebhookSignature(rawBodyBuffer, sigHeader, webhookSecret) {
  if (!sigHeader || !webhookSecret) return false;
  const parts = String(sigHeader).split(',');
  let timestamp = '';
  const signatures = [];
  for (const p of parts) {
    const [k, v] = p.split('=');
    if (k === 't') timestamp = v;
    if (k === 'v1') signatures.push(v);
  }
  if (!timestamp || !signatures.length) return false;
  const payload = `${timestamp}.${rawBodyBuffer.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', webhookSecret).update(payload).digest('hex');
  return signatures.some((sig) => {
    try {
      return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
    } catch {
      return false;
    }
  });
}

/**
 * Optional Auto-Renew & Failsafe Webhook Handler (`POST /api/stripe/webhook`).
 */
export function handleStripeWebhookEvent(rawBodyBuffer, sigHeader) {
  const cfg = readStripeConfig();
  if (!cfg.webhookSecret) {
    const err = new Error('STRIPE_WEBHOOK_SECRET is not configured in /admin.');
    err.statusCode = 400;
    throw err;
  }
  const valid = verifyStripeWebhookSignature(rawBodyBuffer, sigHeader, cfg.webhookSecret);
  if (!valid) {
    const err = new Error('Invalid Stripe webhook signature.');
    err.statusCode = 400;
    throw err;
  }

  const event = JSON.parse(rawBodyBuffer.toString('utf8'));
  if (event.type === 'payment_intent.succeeded') {
    const fulfilled = fulfillSucceededPaymentIntent(event.data?.object);
    return { received: true, type: event.type, fulfilled };
  }
  if (event.type === 'invoice.paid') {
    const inv = event.data?.object;
    const subMeta = inv?.subscription_details?.metadata || inv?.metadata || {};
    if (subMeta.userId && subMeta.packId) {
      const marker = `stripe_inv:${inv.id}`;
      const exists = db.prepare('SELECT id FROM credit_ledger WHERE note LIKE ? LIMIT 1').get(`%${marker}%`);
      if (!exists) {
        topupCredits({
          userId: subMeta.userId,
          packId: subMeta.packId,
          paymentRef: marker
        });
      }
    }
    return { received: true, type: event.type };
  }

  return { received: true, type: event.type, ignored: true };
}
