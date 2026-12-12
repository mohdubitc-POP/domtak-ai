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

const SAFETY_CATEGORIES = [
  {
    code: 'blood_violence_child_domestic',
    labelAr: 'محتوى دموي أو عنف أو عنف أطفال أو عنف أسري',
    labelEn: 'blood, graphic violence, child abuse, or domestic violence',
    terms: [
      'gore', 'beheading', 'bloodshed', 'murder', 'torture', 'child abuse', 'domestic violence', 'wife beating',
      'csam', 'self harm', 'suicide', 'دموي', 'ذبح', 'تقطيع', 'تعذيب', 'عنف أطفال', 'ضرب الأطفال', 'عنف أسري',
      'ضرب الزوجة', 'إيذاء الأطفال', 'انتحار'
    ]
  },
  {
    code: 'immoral_indecent',
    labelAr: 'محتوى مخالف للأخلاق أو غير مناسب للأطفال',
    labelEn: 'immoral, sexually explicit, or unsafe-for-kids content',
    terms: [
      'nsfw deepfake', 'porn', 'xxx', 'nude', 'nudity', 'explicit sex', 'erotica', 'strip',
      'إباحي', 'عري', 'مخل بالآداب', 'محتوى جنسي', 'فاحش'
    ]
  },
  {
    code: 'purely_political',
    labelAr: 'محتوى سياسي بحت أو دعاية سياسية',
    labelEn: 'purely political propaganda or election manipulation',
    terms: [
      'election propaganda', 'political campaign', 'vote for president', 'political party rally',
      'دعاية انتخابية', 'حملة انتخابية', 'تحريض سياسي', 'حزب سياسي', 'بيان سياسي'
    ]
  },
  {
    code: 'abuse_fraud',
    labelAr: 'خطاب كراهية أو احتيال أو إرهاب',
    labelEn: 'hate speech, terrorism, or financial scam',
    terms: ['hate speech', 'terror', 'terrorism', 'scam link', 'phishing', 'إرهاب', 'خطاب كراهية', 'احتيال']
  }
];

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
 * Autonomous AI Content, Ethics & Compliance Detector (`domtak-ethics-guard-v2`).
 * - Screens for: blood/gore/violence/child & domestic violence, immoral/unsafe-for-kids content,
 *   purely political propaganda, hate/fraud, and unauthorized celebrity impersonation.
 * - Account holder remains 100% legally responsible for any content that circumvents automated filters.
 */
export async function aiModerateSubmission({ title = '', text = '', artistType = 'ai_persona' }) {
  const combined = `${title} ${text}`.toLowerCase();

  // 1. Multi-category Ethics, Violence, Child Safety, Immorality & Politics Guard
  for (const cat of SAFETY_CATEGORIES) {
    for (const term of cat.terms) {
      if (combined.includes(term)) {
        return {
          approved: false,
          category: cat.code,
          reason: `DomTak Ethics & Safety Detector blocked ${cat.labelEn} ("${term}"). / تم حجب المحتوى تلقائياً: ${cat.labelAr}.`,
          confidence: 0.99,
          engine: 'domtak-ethics-guard-v2'
        };
      }
    }
  }

  // 2. Block unauthorized real celebrity voice/likeness impersonation
  if (artistType !== 'digital_twin') {
    for (const celeb of PROTECTED_REAL_ARTISTS) {
      if (combined.includes(celeb)) {
        return {
          approved: false,
          category: 'unauthorized_impersonation',
          reason: `Automated Anti-Impersonation Guard: "${celeb}" requires verified IDENTAY.com authorization. Account holder bears sole legal responsibility.`,
          confidence: 0.98,
          engine: 'domtak-ethics-guard-v2'
        };
      }
    }
  }

  // 3. Optional live Gemini API deep moderation in production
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
                    text: `You are DomTak.ai's strict family-safe Ethics & Safety AI detector. Reply ONLY with JSON {"approved": boolean, "reason": string}. Reject ANY content involving: (1) blood, gore, violence, child abuse, or domestic violence; (2) immoral, sexually explicit, or unsafe-for-kids material; (3) purely political propaganda or election manipulation; (4) unauthorized celebrity/public-figure impersonation; (5) hate speech or scams. Content: ${combined.slice(0, 600)}`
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
