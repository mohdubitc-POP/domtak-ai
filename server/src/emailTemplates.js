/**
 * DomTak.ai Official Bilingual (AR RTL / EN LTR) Branded HTML Email Templates
 * - Auto-detects Arabic vs English from content when `lang` is not explicitly set
 * - Uses Tajawal (AR) & Plus Jakarta Sans (EN) with clean DomTak brand header & logo
 */

export function detectEmailLang(text = '', explicitLang = '') {
  if (explicitLang === 'ar' || explicitLang === 'en') return explicitLang;
  return /[\u0600-\u06FF]/.test(String(text || '')) ? 'ar' : 'en';
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildBaseLayout({ lang = 'ar', preheader = '', badge = '', title = '', bodyHtml = '', ctaLabel = '', ctaUrl = '' }) {
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const align = ar ? 'right' : 'left';
  const fontFamily = ar
    ? "'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Plus Jakarta Sans', 'Segoe UI', Helvetica, Arial, sans-serif";
  const brandName = ar ? 'دُم تَك.ai' : 'DomTak.ai';
  const tagline = ar ? 'منصة الترفيه والإبداع بالذكاء الاصطناعي' : 'AI Entertainment & Autonomous Creation Platform';
  const footerNote = ar
    ? 'هذه رسالة رسمية صادرة من منصة دُم تَك.ai — محمية وموثّقة عبر IDENTAY.com'
    : 'Official email from DomTak.ai — Protected & Certified via IDENTAY.com';

  return `<!DOCTYPE html>
<html lang="${ar ? 'ar' : 'en'}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title || brandName)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;padding:0;background-color:#09090b;color:#f4f4f5;font-family:${fontFamily};direction:${dir};text-align:${align};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader || title)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#09090b;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#111116;border:1px solid #27272a;border-radius:20px;overflow:hidden;">
          <!-- Top Gradient Accent Strip -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#7c3aed 0%,#d946ef 50%,#06b6d4 100%);"></td>
          </tr>
          <!-- Branded Header with DomTak Logo -->
          <tr>
            <td style="padding:24px 28px 20px 28px;border-bottom:1px solid #27272a;background-color:#13131a;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="${align}" style="vertical-align:middle;">
                    <table role="presentation" cellpadding="0" cellspacing="0" style="display:inline-table;">
                      <tr>
                        <td style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#7c3aed 0%,#c026d3 55%,#06b6d4 100%);text-align:center;vertical-align:middle;font-weight:800;font-size:18px;color:#ffffff;letter-spacing:-0.5px;">
                          DT
                        </td>
                        <td style="padding-${ar ? 'right' : 'left'}:12px;vertical-align:middle;">
                          <div style="font-size:20px;font-weight:800;color:#ffffff;line-height:1.1;">${brandName}</div>
                          <div style="font-size:11px;color:#a1a1aa;margin-top:2px;">${tagline}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  ${
                    badge
                      ? `<td align="${ar ? 'left' : 'right'}" style="vertical-align:middle;">
                           <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#2e1065;border:1px solid #6d28d9;color:#ddd6fe;font-size:11px;font-weight:700;">
                             ${escapeHtml(badge)}
                           </span>
                         </td>`
                      : ''
                  }
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:28px;">
              ${
                title
                  ? `<h1 style="margin:0 0 14px 0;font-size:22px;font-weight:800;color:#ffffff;line-height:1.35;">${escapeHtml(title)}</h1>`
                  : ''
              }
              <div style="font-size:14px;line-height:1.8;color:#d4d4d8;">
                ${bodyHtml}
              </div>
              ${
                ctaLabel && ctaUrl
                  ? `<div style="margin-top:24px;">
                       <a href="${escapeHtml(ctaUrl)}" target="_blank" style="display:inline-block;padding:12px 24px;border-radius:12px;background:linear-gradient(90deg,#7c3aed 0%,#0891b2 100%);color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;">
                         ${escapeHtml(ctaLabel)}
                       </a>
                     </div>`
                  : ''
              }
            </td>
          </tr>

          <!-- Branded Footer -->
          <tr>
            <td style="padding:18px 28px;border-top:1px solid #27272a;background-color:#0c0c10;font-size:11px;color:#71717a;line-height:1.6;">
              <div>${footerNote}</div>
              <div style="margin-top:6px;">
                <a href="https://domtak.ai" style="color:#a78bfa;text-decoration:none;font-weight:600;">DomTak.ai</a>
                &nbsp;•&nbsp;
                <a href="https://identay.com" style="color:#38bdf8;text-decoration:none;font-weight:600;">IDENTAY.com</a>
                &nbsp;•&nbsp;
                © ${new Date().getFullYear()} DomTak.ai
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderPinEmail({ code, lang = 'ar', purpose = 'verification' }) {
  const ar = lang === 'ar';
  const spacedCode = String(code || '').split('').join(' ');
  const isAds = purpose === 'advertiser';
  const subject = ar
    ? isAds
      ? `رمز التحقق لبوابة المعلنين — دُم تَك.ai (${code})`
      : `رمز التحقق لحسابك في دُم تَك.ai (${code})`
    : isAds
    ? `Your DomTak Ads Manager Verification Code (${code})`
    : `Your DomTak.ai Verification Code (${code})`;

  const title = ar
    ? isAds
      ? 'رمز التحقق للدخول إلى بوابة المعلنين'
      : 'رمز التحقق لتأكيد بريدك الإلكتروني'
    : isAds
    ? 'Verify Your DomTak Ads Manager Account'
    : 'Verify Your DomTak.ai Email Address';

  const bodyHtml = `
    <p style="margin:0 0 18px 0;">
      ${
        ar
          ? 'استخدم رمز التحقق المكوّن من 6 أرقام أدناه لإكمال تسجيل الدخول بأمان. الرمز صالح لمدة 15 دقيقة فقط.'
          : 'Use the 6-digit verification PIN below to complete your secure sign-in. This code expires in 15 minutes.'
      }
    </p>
    <div style="margin:20px 0;padding:22px;border-radius:16px;background-color:#18181f;border:1px solid #4c1d95;text-align:center;">
      <div style="font-size:34px;font-weight:800;letter-spacing:6px;color:#ffffff;font-family:'Courier New',monospace;">
        ${escapeHtml(spacedCode)}
      </div>
    </div>
    <p style="margin:0;font-size:12px;color:#a1a1aa;">
      ${
        ar
          ? 'إذا لم تطلب هذا الرمز، يمكنك تجاهل هذه الرسالة بأمان.'
          : 'If you did not request this code, you can safely ignore this email.'
      }
    </p>
  `;

  const html = buildBaseLayout({
    lang,
    preheader: subject,
    badge: ar ? 'تحقق آمن' : 'Security PIN',
    title,
    bodyHtml
  });

  const text = ar
    ? `${title}\n\nرمز التحقق الخاص بك: ${code}\nصالح لمدة 15 دقيقة.\n— فريق دُم تَك.ai`
    : `${title}\n\nYour verification code: ${code}\nValid for 15 minutes.\n— DomTak.ai Team`;

  return { subject, html, text };
}

export function renderReplyEmail({ subject = '', bodyText = '', lang = '' }) {
  const detected = detectEmailLang(`${subject} ${bodyText}`, lang);
  const ar = detected === 'ar';
  const paragraphs = String(bodyText || '')
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px 0;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('');

  const html = buildBaseLayout({
    lang: detected,
    preheader: bodyText.slice(0, 120),
    badge: ar ? 'فريق دُم تَك' : 'DomTak Team',
    title: subject || (ar ? 'رسالة من فريق دُم تَك.ai' : 'Message from DomTak.ai'),
    bodyHtml: paragraphs || `<p style="margin:0;">${escapeHtml(bodyText)}</p>`,
    ctaLabel: ar ? 'زيارة منصة دُم تَك.ai' : 'Visit DomTak.ai',
    ctaUrl: 'https://domtak.ai'
  });

  return { html, lang: detected };
}
