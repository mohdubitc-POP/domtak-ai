import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { getDecryptedSecret } from './secretsSettings.js';
import { renderReplyEmail } from './emailTemplates.js';

export function getResendConfig() {
  const apiKey = String(getDecryptedSecret('RESEND_API_KEY') || process.env.RESEND_API_KEY || '').trim();
  const fromEmail =
    String(getDecryptedSecret('RESEND_FROM_EMAIL') || process.env.RESEND_FROM_EMAIL || '').trim() ||
    'DomTak.ai <support@domtak.ai>';
  const allowedRaw =
    String(getDecryptedSecret('RESEND_ALLOWED_EMAILS') || process.env.RESEND_ALLOWED_EMAILS || '').trim() ||
    '@domtak.ai';
  const allowedPatterns = allowedRaw
    .split(/[,;\s]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  return { apiKey, fromEmail, allowedRaw, allowedPatterns, configured: Boolean(apiKey) };
}

/**
 * Strictly ensures we only process inbound emails addressed to DomTak's own emails/domains,
 * ignoring emails belonging to other projects sharing the same Resend account.
 */
export function isDomTakEmailAddress(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return false;
  // Extract address if formatted as "Name <user@domain.com>"
  const match = clean.match(/<([^>]+)>/);
  const addr = match ? match[1].trim() : clean;
  const { allowedPatterns } = getResendConfig();
  return allowedPatterns.some((pat) => (pat.startsWith('@') ? addr.endsWith(pat) : addr === pat));
}

export async function sendDomTakEmail({ to, subject, text = '', html = '', from, replyTo, inReplyTo = null, lang = '' }) {
  const cfg = getResendConfig();
  const recipients = Array.isArray(to) ? to : [to];
  const sender = from || cfg.fromEmail;
  const id = `mail-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();

  if (!cfg.apiKey) {
    return { ok: false, skipped: true, error: 'RESEND_API_KEY is not configured yet in Admin Keys.' };
  }

  // Always wrap outgoing emails in DomTak's branded AR/EN HTML template (auto-detects Arabic vs English)
  const finalHtml = html || renderReplyEmail({ subject, bodyText: text, lang }).html;

  const payload = {
    from: sender,
    to: recipients,
    subject: String(subject || '(No Subject)'),
    html: finalHtml,
    text: text || String(finalHtml || '').replace(/<[^>]+>/g, ' ').trim(),
    ...(replyTo ? { reply_to: replyTo } : {})
  };

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || data?.error || `Resend API error ${res.status}`);
  }

  db.prepare(`
    INSERT INTO platform_emails (
      id, direction, from_email, to_email, subject, body_text, body_html, resend_email_id, in_reply_to, status, created_at
    ) VALUES (?, 'outbound', ?, ?, ?, ?, ?, ?, ?, 'sent', ?)
  `).run(
    id,
    sender,
    recipients.join(', '),
    payload.subject,
    payload.text || '',
    payload.html || '',
    data?.id || null,
    inReplyTo || null,
    now
  );

  return { ok: true, id, resendEmailId: data?.id || null };
}

export async function processResendInboundWebhook(body) {
  const eventType = body?.type || 'email.received';
  const data = body?.data || body || {};

  const toList = Array.isArray(data.to) ? data.to : [data.to || data.recipient || ''];
  const matchedTo = toList.find((addr) => isDomTakEmailAddress(addr));

  if (!matchedTo) {
    return {
      ok: true,
      ignored: true,
      reason: 'Recipient does not match DomTak allowed emails filter.'
    };
  }

  let textBody = data.text || data.plain_text || '';
  let htmlBody = data.html || '';

  // If Resend webhook only sent email_id metadata, fetch full content via Resend Receiving API
  const resendEmailId = data.email_id || data.id || null;
  if (!textBody && !htmlBody && resendEmailId) {
    const { apiKey } = getResendConfig();
    if (apiKey) {
      try {
        const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(resendEmailId)}`, {
          headers: { Authorization: `Bearer ${apiKey}` }
        });
        if (r.ok) {
          const full = await r.json();
          textBody = full?.text || '';
          htmlBody = full?.html || '';
        }
      } catch { /* keep metadata */ }
    }
  }

  const id = `mail-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const fromEmail = String(data.from || data.sender || 'unknown@sender').trim();
  const subject = String(data.subject || '(No Subject)').trim();

  db.prepare(`
    INSERT INTO platform_emails (
      id, direction, from_email, to_email, subject, body_text, body_html, resend_email_id, in_reply_to, status, created_at
    ) VALUES (?, 'inbound', ?, ?, ?, ?, ?, ?, NULL, 'received', ?)
  `).run(id, fromEmail, matchedTo, subject, textBody, htmlBody, resendEmailId, now);

  return { ok: true, ignored: false, id, fromEmail, toEmail: matchedTo, subject };
}

/**
 * Pulls recent inbound emails directly from Resend Receiving API (works even on localhost without public webhooks!),
 * strictly filtering to DomTak allowed addresses (@domtak.ai) and deduplicating by resend_email_id.
 */
export async function syncResendInbox() {
  const { apiKey } = getResendConfig();
  if (!apiKey) return { synced: 0 };
  try {
    const res = await fetch('https://api.resend.com/emails/receiving', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return { synced: 0 };
    const list = await res.json();
    let synced = 0;
    for (const item of list.data || []) {
      const toList = Array.isArray(item.to) ? item.to : [item.to || ''];
      const matchedTo = toList.find((addr) => isDomTakEmailAddress(addr));
      if (!matchedTo) continue; // strictly ignore non-DomTak emails!
      const exists = db.prepare('SELECT id FROM platform_emails WHERE resend_email_id = ?').get(item.id);
      if (exists) continue;

      let textBody = '';
      let htmlBody = '';
      try {
        const fullRes = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(item.id)}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(5000)
        });
        if (fullRes.ok) {
          const full = await fullRes.json();
          textBody = full?.text || '';
          htmlBody = full?.html || '';
        }
      } catch { /* metadata only */ }

      const id = `mail-${uuidv4().slice(0, 8)}`;
      db.prepare(`
        INSERT INTO platform_emails (
          id, direction, from_email, to_email, subject, body_text, body_html, resend_email_id, in_reply_to, status, created_at
        ) VALUES (?, 'inbound', ?, ?, ?, ?, ?, ?, NULL, 'received', ?)
      `).run(
        id,
        String(item.from || 'unknown').trim(),
        matchedTo,
        String(item.subject || '(No Subject)').trim(),
        textBody,
        htmlBody,
        item.id,
        item.created_at || new Date().toISOString()
      );
      synced += 1;
    }
    return { synced };
  } catch {
    return { synced: 0 };
  }
}
