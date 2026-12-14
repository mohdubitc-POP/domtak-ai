import React, { useState } from 'react';
import { FileText, HeartHandshake, Lock, Scale, ShieldCheck, X } from 'lucide-react';
import type { Lang } from '../i18n';

export type LegalTab = 'terms' | 'privacy' | 'ip';

interface LegalPolicyModalProps {
  lang: Lang;
  initialTab: LegalTab;
  onClose: () => void;
}

export const LegalPolicyModal: React.FC<LegalPolicyModalProps> = ({ lang, initialTab, onClose }) => {
  const ar = lang === 'ar';
  const [tab, setTab] = useState<LegalTab>(initialTab);

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-900/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Scale className="w-5 h-5 text-violet-400" />
            <div>
              <h2 className="text-base md:text-lg font-extrabold text-white">
                {ar ? 'المركز القانوني، الخصوصية، وميثاق الأخلاق — دُم تَك.ai' : 'DomTak.ai Legal, Privacy & Ethics Center'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {ar
                  ? 'خاضعة للقانون الفيدرالي الأمريكي ومحاكم الولايات المتحدة الأمريكية • آخر تحديث 2026'
                  : 'Governed by United States Federal Law & U.S. Courts • Effective 2026'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-6 py-3 border-b border-zinc-800 bg-zinc-950 flex items-center gap-2 overflow-x-auto">
          {[
            { id: 'terms' as LegalTab, icon: FileText, ar: 'الشروط والأحكام وميثاق الأخلاق', en: 'Terms & Conditions' },
            { id: 'privacy' as LegalTab, icon: Lock, ar: 'سياسة الخصوصية', en: 'Privacy Policy' },
            { id: 'ip' as LegalTab, icon: ShieldCheck, ar: 'حقوق الملكية وحكم IDENTAY.com', en: 'IP & IDENTAY.com' }
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  tab === t.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {ar ? t.ar : t.en}
              </button>
            );
          })}
        </div>

        {/* Scrollable Legal Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs md:text-sm text-zinc-300 leading-relaxed">
          {/* TAB 1: TERMS & CONDITIONS */}
          {tab === 'terms' && (
            <div className="space-y-4">
              <h3 className="text-base font-extrabold text-white">
                {ar ? '1. الشروط والأحكام، إخلاء المسؤولية، والاختصاص القضائي الأمريكي' : '1. Terms & Conditions, Zero-Liability Shield & U.S. Jurisdiction'}
              </h3>

              <div className="rounded-2xl bg-violet-950/30 border border-violet-500/30 p-4 space-y-2">
                <div className="font-bold text-violet-300">
                  {ar ? 'إخلاء المسؤولية الكامل وحماية المادة 230 الأمريكية (47 U.S.C. § 230)' : 'Full Disclaimer of Liability & U.S. Section 230 Safe Harbor (47 U.S.C. § 230)'}
                </div>
                <p>
                  {ar
                    ? 'تعمل منصة دُم تَك.ai (شركة أمريكية) بصفتها مزود خدمة حاسوبية تفاعلية تحت القانون الفيدرالي الأمريكي. رغم تشغيلنا لأنظمة كشف ومراقبة آلية متقدمة، لا تتحمل دُم تَك.ai أو إدارتها أو شركاؤها أي مسؤولية قانونية أو مدنية أو مالية على الإطلاق عن أي محتوى يرفعه أو يولّده المستخدمون في حال تجاوز أنظمة الفحص أو خالف القوانين أو قلّد شخصيات مشهورة دون تصريح.'
                    : 'DomTak.ai (a U.S. corporate entity) operates strictly as an interactive computer service provider under U.S. Federal Law (47 U.S.C. § 230). While we deploy automated safety and anti-impersonation detectors, DomTak.ai, its officers, and affiliates assume ZERO legal, civil, criminal, or financial liability for any user-uploaded or AI-generated content that bypasses automated screening, violates applicable law, or impersonates any public figure without authorization.'}
                </p>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-white">
                  {ar ? 'المسؤولية القانونية الحصرية لصاحب الحساب والتعويض (Indemnification)' : 'Sole Account-Holder Responsibility & Indemnification'}
                </div>
                <p>
                  {ar
                    ? 'يتحمل صاحب الحساب (المبدع أو الاستوديو) المسؤولية القانونية والمالية الكاملة والمنفردة عن كافة المواد والأصوات والشخصيات والكلمات والألحان التي يرفعها أو يدرّبها على المنصة، بما في ذلك أي تقليد غير مصرّح به لشخصيات عامة أو مشهورة لا تتمكن الأنظمة الآلية من رصده. ويلتزم صاحب الحساب بتعويض دُم تَك.ai وإبراء ذمتها بالكامل من أي مطالبات أو دعاوى أو أضرار أو أتعاب محاماة ناتجة عن محتواه.'
                    : 'The account holder (Creator or Studio) bears 100% sole legal, civil, and financial responsibility for all media, voices, characters, lyrics, melodies, and metadata uploaded or trained through their account—including any unauthorized imitation of celebrities or public figures that automated filters cannot detect. The account holder agrees to fully indemnify, defend, and hold DomTak.ai harmless from any third-party claims, damages, penalties, or legal fees arising from their content.'}
                </p>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-white">
                  {ar ? 'الحق المطلق في الإزالة الفورية والإيقاف دون إشعار مسبق' : 'Unrestricted Right of Immediate Removal & Suspension'}
                </div>
                <p>
                  {ar
                    ? 'تحتفظ دُم تَك.ai بحقها المطلق والمنفرد في إزالة أو حجب أو تعليق أي محتوى أو إغلاق أي حساب فوراً، ودون الحاجة لإشعار مسبق أو تعويض، متى تبيّن وجود مخالفة لميثاق الأخلاق أو القانون أو حقوق الملكية أو ورود إشعار من IDENTAY.com.'
                    : 'DomTak.ai reserves the absolute, unilateral right to immediately remove, hide, suspend, or terminate any content or account at its sole discretion, with or without prior notice and without liability, whenever a violation of our Ethics Charter, applicable law, or an IDENTAY.com notice is detected.'}
                </p>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-white">
                  {ar ? 'سلّم الأرباح (40% ← 50% ← 60%) والقانون الحاكم' : 'Revenue Share (40% → 50% → 60%) & U.S. Governing Law'}
                </div>
                <p>
                  {ar
                    ? 'تتم جميع الاشتراكات وعوائد المبدعين على الويب مباشرة (0% عمولة متاجر) وفق سلّم الأرباح الشفاف (40% للموثّق، 50% للصاعد، 60% للشركاء والاستوديوهات). تخضع هذه الشروط وأي نزاع ينشأ عنها حصرياً لقوانين الولايات المتحدة الأمريكية واختصاص المحاكم الفيدرالية ومحاكم الولاية الأمريكية.'
                    : 'All monetization operates via direct web billing (0% app store tax) under our tiered Creator Revenue Share (40% Verified, 50% Rising, 60% Partner/Studio). These Terms and any dispute arising hereunder are governed exclusively by United States Federal Law and the laws of our U.S. State of incorporation, with exclusive venue in U.S. Federal and State courts.'}
                </p>
              </div>

              <div className="pt-3 border-t border-zinc-800 space-y-3">
                <div className="font-bold text-white flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-violet-400" />
                  {ar ? 'معايير المحتوى المحترم، الأخلاق، وسلامة الأسرة' : 'Content Standards, Platform Ethics & Family Safety'}
                </div>
                <p>
                  {ar
                    ? 'دُم تَك.ai منصة إبداع وترفيه محترمة تضع القيم الأخلاقية وسلامة الأسرة والأطفال فوق كل اعتبار. ويقوم كاشف الأمان والأخلاق الآلي لدينا بحجب وإزالة المحظورات التالية فوراً:'
                    : 'DomTak.ai is a dignified entertainment platform committed to human ethics and family safety. Our automated Ethics & Safety Detector screens for and immediately removes:'}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-rose-950/30 border border-rose-500/30 p-3.5 space-y-1">
                    <div className="font-bold text-rose-300">
                      {ar ? 'حظر قاطع للعنف الدموي وعنف الأطفال والعنف الأسري' : 'Zero Tolerance: Blood, Violence, Child & Domestic Abuse'}
                    </div>
                    <p className="text-xs text-zinc-300">
                      {ar
                        ? 'يُمنع تماماً أي محتوى دموي أو مشاهد عنف أو عنف ضد الأطفال أو عنف أسري. أي إساءة للأطفال تُزال فوراً ويُبلَّغ عنها للجهات الفيدرالية الأمريكية (NCMEC) وفق القانون الأمريكي.'
                        : 'Strictly bans graphic gore, violence, domestic abuse, and any harm to children (immediate removal + mandatory U.S. federal NCMEC reporting under 18 U.S.C. § 2258A).'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-950/30 border border-amber-500/30 p-3.5 space-y-1">
                    <div className="font-bold text-amber-300">
                      {ar ? 'حظر المحتوى المخالف للأخلاق وغير الملائم للعائلة' : 'No Immoral, Indecent, or Unsafe Content'}
                    </div>
                    <p className="text-xs text-zinc-300">
                      {ar
                        ? 'يُمنع المحتوى الإباحي أو المخل بالآداب أو أي مادة مخيفة أو غير لائقة بالعائلات والأطفال.'
                        : 'Prohibits sexually explicit, indecent, or deceptive material unsuitable for families and children.'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-cyan-950/30 border border-cyan-500/30 p-3.5 space-y-1">
                    <div className="font-bold text-cyan-300">
                      {ar ? 'حظر المحتوى السياسي البحت والدعاية الانتخابية' : 'No Purely Political Propaganda or Election Manipulation'}
                    </div>
                    <p className="text-xs text-zinc-300">
                      {ar
                        ? 'دُم تَك منصة فن وترفيه وإبداع — يُمنع استخدامها للحملات السياسية البحتة أو التزييف الانتخابي.'
                        : 'DomTak.ai is an art and entertainment platform—purely political propaganda and election deepfakes are prohibited.'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-violet-950/30 border border-violet-500/30 p-3.5 space-y-1">
                    <div className="font-bold text-violet-300">
                      {ar ? 'منع تقليد الشخصيات المشهورة بدون تصريح' : 'No Unauthorized Celebrity / Public Figure Impersonation'}
                    </div>
                    <p className="text-xs text-zinc-300">
                      {ar
                        ? 'يُمنع تقليد صوت أو صورة أي شخصية مشهورة دون توثيق رسمي على IDENTAY.com، ويتحمل صاحب الحساب المسؤولية القانونية المنفردة.'
                        : 'Unauthorized voice or likeness cloning of real celebrities is prohibited; the account holder bears sole legal responsibility.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRIVACY POLICY */}
          {tab === 'privacy' && (
            <div className="space-y-4">
              <h3 className="text-base font-extrabold text-white">
                {ar ? '2. سياسة الخصوصية واحترام بيانات المستخدمين' : '2. Privacy Policy & Respect for User Data'}
              </h3>
              <p>
                {ar
                  ? 'نلتزم في دُم تَك.ai باحترام خصوصية جميع المستخدمين والمبدعين والعائلات وفق أعلى المعايير الأمريكية والدولية (CCPA/CPRA وGDPR وCOPPA).'
                  : 'DomTak.ai is built on deep respect for personal and family privacy in full alignment with U.S. CCPA/CPRA, GDPR, and COPPA standards.'}
              </p>
              <ul className="list-disc ps-5 space-y-2">
                <li>
                  <strong className="text-white">{ar ? 'عدم بيع البيانات الشخصية:' : 'Zero Sale of Personal Data:'}</strong>{' '}
                  {ar
                    ? 'لا نبيع بياناتك الشخصية لأي طرف ثالث أو وسطاء بيانات أبداً.'
                    : 'We never sell your personal information to third-party data brokers.'}
                </li>
                <li>
                  <strong className="text-white">{ar ? 'خصوصية وضع الصلاة والموقع:' : 'Prayer Mode Geolocation Privacy:'}</strong>{' '}
                  {ar
                    ? 'يُستخدم تحديد المدينة/الدولة التقريبي عبر الـ IP حصرياً لعرض مواعيد الصلاة المحلية، ولا يُخزَّن لتتبع المستخدمين أو مشاركته مع معلنين.'
                    : 'Approximate city/country lookup is used solely to display local prayer times and is never stored for tracking or shared with advertisers.'}
                </li>
                <li>
                  <strong className="text-white">{ar ? 'حماية خصوصية الأطفال (COPPA):' : 'Children’s Privacy (U.S. COPPA):'}</strong>{' '}
                  {ar
                    ? 'يُمنع منعاً باتاً جمع البيانات السلوكية أو عرض الإعلانات المخصّصة على محتوى الأطفال دون 13 عاماً (إعلانات عائلية سياقية فقط، وتعليقات مغلقة تلقائياً).'
                    : 'We strictly prohibit behavioral data collection or personalized advertising on content directed at children under 13 (contextual family-safe ads only, comments disabled by default).'}
                </li>
                <li>
                  <strong className="text-white">{ar ? 'عدم الاحتفاظ بصور الهويات والسيلفي (Zero-Retention KYC/KYB):' : 'Zero-Retention Identity & Biometric Policy (KYC/KYB):'}</strong>{' '}
                  {ar
                    ? 'لا تحتفظ منصة دُم تَك.ai بأي نسخ دائمة من صور الهويات الشخصية أو صور السيلفي الحيوية للمبدعين أو مفوّضي الاستوديوهات. تُستخدم الوثائق والسيلفي حصرياً للحظة التحقق (عبر مزودي توثيق معتمدين ومشفّرين أو الحذف الفوري التلقائي فور صدور قرار التوثيق)، ونحتفظ فقط بحالة التوثيق (موثّق/غير موثّق) والرقم المرجعي المشفّر امتثالاً لقوانين GDPR وCCPA.'
                    : 'DomTak.ai does NOT permanently store copies of government IDs or biometric selfies for Creators or Studio representatives. Verification media is processed solely for real-time verification (via certified encrypted KYC/KYB providers or immediate automatic deletion upon decision); we retain only the verified status flag and encrypted reference ID in full compliance with GDPR & CCPA.'}
                </li>
                <li>
                  <strong className="text-white">{ar ? 'حقوقك الكاملة:' : 'Your Full Rights:'}</strong>{' '}
                  {ar
                    ? 'لك الحق الكامل في الاطلاع على بياناتك، تصديرها، إلغاء التخصيص الإعلاني، أو حذف حسابك نهائياً في أي وقت.'
                    : 'You retain the right to access, export, opt out of ad personalization, or permanently delete your account and personal data at any time.'}
                </li>
              </ul>
            </div>
          )}

          {/* TAB 3: IP & IDENTAY.COM */}
          {tab === 'ip' && (
            <div className="space-y-4">
              <h3 className="text-base font-extrabold text-white">
                {ar ? '4. حماية الملكية الفكرية، قانون DMCA الأمريكي، وحكم IDENTAY.com' : '4. Intellectual Property, U.S. DMCA Safe Harbor & IDENTAY.com'}
              </h3>
              <p>
                {ar
                  ? 'تعتمد دُم تَك.ai منصة IDENTAY.com كمرجعية وحكم تقني لتوثيق هوية المبدعين والاستوديوهات والأصول الإبداعية (الشخصيات، الأصوات، الألحان، والكلمات) قبل النشر، وذلك بالتكامل مع حماية الملاذ الآمن لقانون الألفية الأمريكية (DMCA — 17 U.S.C. § 512).'
                  : 'DomTak.ai integrates with IDENTAY.com as the technical referee for Creator, Studio, and Asset IP certification (characters, voices, melodies, and lyrics) prior to publication, in full compliance with U.S. DMCA Safe Harbor (17 U.S.C. § 512).'}
              </p>
              <ul className="list-disc ps-5 space-y-2">
                <li>
                  <strong className="text-emerald-300">{ar ? 'معتمد من IDENTAY:' : 'Certified by IDENTAY:'}</strong>{' '}
                  {ar ? 'عمل موثّق ومؤهل للعرض وتحقيق الأرباح فوراً.' : 'Verified asset approved for publication and monetization.'}
                </li>
                <li>
                  <strong className="text-amber-300">{ar ? 'معلّق بقرار IDENTAY:' : 'Paused by IDENTAY:'}</strong>{' '}
                  {ar
                    ? 'يُعلَّق عرض العمل تلقائياً فور رصد تعارض حقوق عبر IDENTAY.com حتى تسوية الملكية هناك.'
                    : 'Visibility is automatically paused upon an IDENTAY.com IP conflict notice pending resolution directly on IDENTAY.com.'}
                </li>
                <li>
                  <strong className="text-cyan-300">{ar ? 'شراكة عوائد ذكية (Smart Split):' : 'Smart Split Revenue Share:'}</strong>{' '}
                  {ar
                    ? 'في حال موافقة صاحب الحقوق الموثّق على مشاركة العوائد، يقوم نظامنا بتوزيع الأرباح تلقائياً وفق النسبة المعتمدة.'
                    : 'Where authorized by the verified rights holder on IDENTAY.com, revenue is routed automatically via our Smart Split engine.'}
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-between text-[11px] text-zinc-400">
          <span>{ar ? 'دُم تَك.ai — شركة أمريكية • القانون والمحاكم الأمريكية' : 'DomTak.ai — U.S. Entity • U.S. Federal & State Jurisdiction'}</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
          >
            {ar ? 'موافق وإغلاق' : 'Understood & Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
