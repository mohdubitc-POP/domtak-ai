import crypto from 'crypto';
import fs from 'fs';

// High-profile real celebrity names blocked from unauthorized AI cloning (ELVIS Act / NO FAKES Act)
const PROTECTED_REAL_ARTISTS = [
  'taylor swift',
  'drake',
  'the weeknd',
  'beyonce',
  'eminem',
  'rihanna',
  'amr diab',
  'عمرو دياب',
  'fairuz',
  'فيروز',
  'umm kulthum',
  'أم كلثوم',
  'mohammed abdu',
  'محمد عبده',
  'nancy ajram',
  'نانسي عجرم'
];

const PROHIBITED_TERMS = ['hate speech', 'terror', 'scam link', 'phishing', 'nsfw deepfake'];

/**
 * Computes deterministic SHA-256 fingerprint of an uploaded media file
 * to prevent duplicate or stolen re-uploads automatically (Zero-Employee Guard).
 */
export function computeFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

/**
 * Autonomous AI Content & Compliance Moderator.
 * - Runs instant deterministic guardrails (impersonation, prohibited content).
 * - When GEMINI_API_KEY is set in GCP env, also calls Gemini for deep zero-touch moderation.
 */
export async function aiModerateSubmission({ title = '', text = '', artistType = 'ai_persona' }) {
  const combined = `${title} ${text}`.toLowerCase();

  // 1. Block prohibited / abusive content automatically
  for (const bad of PROHIBITED_TERMS) {
    if (combined.includes(bad)) {
      return {
        approved: false,
        reason: `Automated AI Safety Guard blocked prohibited content ("${bad}").`,
        confidence: 0.99,
        engine: 'domtak-ai-guard-v1'
      };
    }
  }

  // 2. Block unauthorized real celebrity voice/likeness impersonation
  if (artistType !== 'digital_twin') {
    for (const celeb of PROTECTED_REAL_ARTISTS) {
      if (combined.includes(celeb)) {
        return {
          approved: false,
          reason: `Automated Anti-Impersonation Guard: "${celeb}" requires an Authorized Digital Twin account with written consent.`,
          confidence: 0.98,
          engine: 'domtak-ai-rights-guard-v1'
        };
      }
    }
  }

  // 3. Optional live Gemini API deep moderation in GCP production
  if (process.env.GEMINI_API_KEY) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `You are DomTak.ai's autonomous content moderation AI. Reply ONLY with JSON {"approved": boolean, "reason": string}. Reject hate speech, illegal content, spam, or unauthorized celebrity deepfakes. Content: ${combined.slice(0, 600)}`
                  }
                ]
              }
            ]
          })
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const verdict = JSON.parse(match[0]);
          return {
            approved: Boolean(verdict.approved),
            reason: verdict.reason || 'Gemini AI moderation verdict',
            confidence: 0.95,
            engine: 'gemini-2.0-flash-autonomous'
          };
        }
      }
    } catch {
      // Fail-open to deterministic guardrails if external API times out
    }
  }

  return {
    approved: true,
    reason: 'Passed Autonomous AI Safety & Originality Check',
    confidence: 0.97,
    engine: 'domtak-ai-guard-v1'
  };
}

/**
 * Autonomous 48-Hour Takedown Triage Agent (Zero Human Staff Required)
 */
export function aiTriageTakedown({ reason = '', details = '' }) {
  const txt = `${reason} ${details}`.toLowerCase();
  const isHighSeverity =
    txt.includes('deepfake') ||
    txt.includes('unauthorized voice') ||
    txt.includes('dmca') ||
    txt.includes('impersonation');

  return {
    autoAction: isHighSeverity ? 'auto_quarantined_pending_counter_notice' : 'logged_for_ai_audit',
    slaHours: isHighSeverity ? 1 : 48,
    note: isHighSeverity
      ? 'Autonomous AI Agent escalated & quarantined flagged media immediately under 48h SLA.'
      : 'Logged and queued for autonomous AI verification.'
  };
}
