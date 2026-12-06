import React, { useState } from 'react';
import {
  Building2,
  Mic2,
  ShieldCheck,
  Globe2,
  Car,
  DollarSign,
  ArrowLeft,
  AlertCircle
} from 'lucide-react';
import type { AuthUser } from '../types';
import { loginAccount, registerAccount } from '../api';
import { DomTakLogo } from './DomTakLogo';
import type { Lang } from '../i18n';

interface AuthOnboardingPageProps {
  lang?: Lang;
  onToggleLang?: () => void;
  onAuthenticated: (user: AuthUser, token: string) => void;
  onContinueAsGuest: () => void;
}

const COUNTRIES_EN = [
  'Saudi Arabia',
  'United Arab Emirates',
  'Qatar',
  'Jordan',
  'Egypt',
  'United States',
  'United Kingdom',
  'Germany',
  'France',
  'Canada',
  'Global / Other'
];

const COUNTRIES_AR = [
  'السعودية',
  'الإمارات',
  'قطر',
  'الأردن',
  'مصر',
  'الولايات المتحدة',
  'المملكة المتحدة',
  'ألمانيا',
  'فرنسا',
  'كندا',
  'دولي / أخرى'
];

export const AuthOnboardingPage: React.FC<AuthOnboardingPageProps> = ({
  lang = 'ar',
  onToggleLang,
  onAuthenticated,
  onContinueAsGuest
}) => {
  const ar = lang === 'ar';
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [role, setRole] = useState<'artist' | 'label'>('artist');

  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState(ar ? 'السعودية' : 'United States');
  const [genre, setGenre] = useState('Pop');
  const [payoutCurrency, setPayoutCurrency] = useState('USD');

  const [legalEntityName, setLegalEntityName] = useState('');
  const [rosterSize, setRosterSize] = useState('1-5');
  const [personaCategory, setPersonaCategory] = useState<'ai_persona' | 'human_artist' | 'digital_twin'>('ai_persona');

  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [acceptedRightsPolicy, setAcceptedRightsPolicy] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (authMode === 'login') {
        const res = await loginAccount(email, password);
        onAuthenticated(res.user, res.token);
      } else {
        const res = await registerAccount({
          role,
          displayName,
          handle,
          email,
          password,
          country,
          genre,
          payoutCurrency,
          legalEntityName,
          rosterSize,
          personaCategory,
          acceptedTerms,
          acceptedRightsPolicy
        });
        onAuthenticated(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : ar ? 'حدث خطأ أثناء التسجيل' : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const countries = ar ? COUNTRIES_AR : COUNTRIES_EN;

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col lg:flex-row">
      {/* Side Brand Panel */}
      <div className="lg:w-5/12 bg-gradient-to-br from-violet-950/80 via-zinc-950 to-cyan-950/60 border-b lg:border-b-0 lg:border-e border-zinc-800/80 p-8 md:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-3">
            <DomTakLogo size="lg" lang={lang} />
            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                className="px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Globe2 className="w-3.5 h-3.5 text-cyan-400" />
                {ar ? 'English' : 'العربية'}
              </button>
            )}
          </div>

          <h1 className="text-3xl md:text-4xl font-extrabold text-white mt-10 tracking-tight leading-tight">
            {ar
              ? 'بوابة الفنانين وشركات الإنتاج العالمية'
              : 'Global Portal for Pro Artists & Record Labels.'}
          </h1>
          <p className="text-sm text-zinc-300 mt-4 leading-relaxed">
            {ar
              ? 'مبنية وفق المعايير العالمية لصناعة الموسيقى: صور كفر مربعة 1:1، توزيع حصص الأرباح، إفصاح الذكاء الاصطناعي، وسحب أرباح مباشر.'
              : 'Built to global music industry standards: 1:1 cover specs, multi-party royalty splits, AI transparency, and direct web payouts.'}
          </p>

          <div className="mt-8 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 shrink-0">
                <Car className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm text-white">
                  {ar ? 'صوت للسيارة + فيديو كليب كامل' : 'Car Mode Audio + Full HD Video'}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {ar
                    ? 'ارفع الفيديو الكامل ونظامنا يستخرج نسخة صوتية خفيفة تلقائياً للقيادة.'
                    : 'Upload full music videos; our pipeline extracts lightweight audio streams for driving.'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm text-white">
                  {ar ? 'أرباح مباشرة على الويب (0% عمولة متاجر)' : 'Direct Web Monetization (0% App Store Tax)'}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {ar
                    ? 'عوائد استماع عادلة، دعم مباشر من المعجبين (90%)، وتراخيص تجارية (85%).'
                    : 'Earn via Fan-Powered Royalties, Direct Fan Tips (90%), and Commercial Sync Licenses (85%).'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-xl bg-violet-500/15 text-violet-400 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm text-white">
                  {ar ? 'جاهز للربط مع منصة التوثيق والهوية' : 'Identity Verification & Copyright-Clean Catalog'}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {ar
                    ? 'يدعم الفنان الفردي، الشخصيات الافتراضية، وشركات الإنتاج التي تدير عدة فنانين.'
                    : 'Supports independent AI Personas, Human Artists, and multi-artist Record Labels.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
          <span className="flex items-center gap-1.5">
            <Globe2 className="w-4 h-4 text-cyan-400" />
            {ar ? 'توزيع عالمي (الخليج • أوروبا • أمريكا)' : 'Global Edge (MENA • EU • US)'}
          </span>
          <button
            type="button"
            onClick={onContinueAsGuest}
            className="text-violet-300 hover:text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {ar ? 'العودة لتطبيق المستمعين' : 'Back to Consumer App'}
          </button>
        </div>
      </div>

      {/* Registration / Login Form */}
      <div className="flex-1 p-6 md:p-12 flex items-center justify-center overflow-y-auto">
        <div className="w-full max-w-xl space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">
                {authMode === 'register'
                  ? ar
                    ? 'إنشاء حساب فنان أو شركة إنتاج'
                    : 'Create Pro Artist or Record Label Account'
                  : ar
                  ? 'تسجيل الدخول لبوابة المحترفين'
                  : 'Sign In to Pro Portal'}
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                {authMode === 'register'
                  ? ar
                    ? 'اختر نوع حسابك للبدء برفع الإصدارات وتحقيق الأرباح.'
                    : 'Choose your global account track to start publishing & earning.'
                  : ar
                  ? 'أهلاً بعودتك — أدر إصداراتك وفنانيك وأرباحك.'
                  : 'Welcome back — manage your releases, roster, and earnings.'}
              </p>
            </div>
            <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-xl p-1 text-xs shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setError(null);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  authMode === 'register' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {ar ? 'تسجيل جديد' : 'Register'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setError(null);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  authMode === 'login' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {ar ? 'دخول' : 'Sign In'}
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {authMode === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole('artist')}
                    className={`p-4 rounded-2xl border text-start transition cursor-pointer ${
                      role === 'artist'
                        ? 'bg-violet-600/15 border-violet-500 shadow-lg shadow-violet-600/10'
                        : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Mic2 className={`w-5 h-5 ${role === 'artist' ? 'text-violet-400' : 'text-zinc-400'}`} />
                      <span className="font-bold text-sm text-white">
                        {ar ? 'فنان محترف / شخصية AI' : 'Pro Artist / AI Persona'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1.5">
                      {ar
                        ? 'فنان فردي أو صانع شخصية غنائية افتراضية ينشر أغانيه وألبوماته.'
                        : 'Individual musician or virtual vocalist releasing under one artist profile.'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('label')}
                    className={`p-4 rounded-2xl border text-start transition cursor-pointer ${
                      role === 'label'
                        ? 'bg-cyan-600/15 border-cyan-500 shadow-lg shadow-cyan-600/10'
                        : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Building2 className={`w-5 h-5 ${role === 'label' ? 'text-cyan-400' : 'text-zinc-400'}`} />
                      <span className="font-bold text-sm text-white">
                        {ar ? 'شركة إنتاج / ليبل' : 'Record Label / Agency'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1.5">
                      {ar
                        ? 'شركة إنتاج تدير قائمة متعددة من الفنانين والشخصيات الافتراضية.'
                        : 'Company or collective managing a roster of multiple AI personas or artists.'}
                    </p>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      {role === 'label'
                        ? ar
                          ? 'اسم شركة الإنتاج / الليبل *'
                          : 'Label / Brand Name *'
                        : ar
                        ? 'الاسم الفني / اسم الشخصية *'
                        : 'Artist / Persona Stage Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder={
                        role === 'label'
                          ? ar
                            ? 'مثال: سراب للإنتاج الفني'
                            : 'e.g. Mirage AI Records'
                          : ar
                          ? 'مثال: ليلى النور'
                          : 'e.g. NOVA-9'
                      }
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      {ar ? 'المعرّف العام (@)' : 'Public Handle'}
                    </label>
                    <input
                      type="text"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      placeholder="@name"
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  {role === 'label' ? (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                          {ar ? 'الاسم القانوني للشركة (للعقود والأرباح) *' : 'Legal Company Name (for Payouts) *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={legalEntityName}
                          onChange={(e) => setLegalEntityName(e.target.value)}
                          placeholder={ar ? 'مثال: شركة سراب ميديا ذ.م.م' : 'e.g. Mirage Media LLC'}
                          className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                          {ar ? 'عدد الفنانين تحت الشركة' : 'Roster Size'}
                        </label>
                        <select
                          value={rosterSize}
                          onChange={(e) => setRosterSize(e.target.value)}
                          className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                        >
                          <option value="1-5">{ar ? '1 – 5 فنانين / شخصيات' : '1 – 5 Artists / Personas'}</option>
                          <option value="6-20">{ar ? '6 – 20 فنان / شخصية' : '6 – 20 Artists / Personas'}</option>
                          <option value="20+">{ar ? 'أكثر من 20 فنان (شركة كبرى)' : '20+ Enterprise Roster'}</option>
                        </select>
                      </div>
                    </>
                  ) : (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                        {ar ? 'تصنيف هوية الفنان (وفق المعيار العالمي)' : 'Artist Identity Classification (Global Standard)'}
                      </label>
                      <select
                        value={personaCategory}
                        onChange={(e) =>
                          setPersonaCategory(e.target.value as 'ai_persona' | 'human_artist' | 'digital_twin')
                        }
                        className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                      >
                        <option value="ai_persona">
                          {ar ? 'شخصية افتراضية أصلية (100% ذكاء اصطناعي)' : 'Original AI Persona (100% Fictional Synthetic Voice)'}
                        </option>
                        <option value="human_artist">
                          {ar ? 'فنان / مطرب بشري' : 'Human Artist / Vocalist'}
                        </option>
                        <option value="digital_twin">
                          {ar ? 'توأم رقمي مرخّص (يتطلب موافقة خطية)' : 'Authorized Digital Twin (Requires Written Consent)'}
                        </option>
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      {ar ? 'الدولة / الإقليم *' : 'Country / Territory *'}
                    </label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                    >
                      {countries.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      {ar ? 'النوع الموسيقي وعملة الأرباح' : 'Primary Genre & Payout Currency'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={genre}
                        onChange={(e) => setGenre(e.target.value)}
                        className="rounded-xl bg-zinc-900 border border-zinc-800 px-2.5 py-2.5 text-xs text-white"
                      >
                        <option value="Pop">{ar ? 'بوب حديث' : 'Pop'}</option>
                        <option value="Arabic Electronic">{ar ? 'إلكتروني عربي' : 'Arabic Electronic'}</option>
                        <option value="Pop / Vocal AI">{ar ? 'بوب / غناء' : 'Pop / Vocal'}</option>
                        <option value="Lo-Fi / Chill">{ar ? 'لو-فاي / هادئ' : 'Lo-Fi / Chill'}</option>
                      </select>
                      <select
                        value={payoutCurrency}
                        onChange={(e) => setPayoutCurrency(e.target.value)}
                        className="rounded-xl bg-zinc-900 border border-zinc-800 px-2.5 py-2.5 text-xs text-white"
                      >
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="SAR">SAR</option>
                        <option value="AED">AED</option>
                      </select>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  {ar ? 'البريد الإلكتروني الرسمي *' : 'Official Email *'}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@studio.com"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  {ar ? 'كلمة المرور *' : 'Password *'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={ar ? '6 أحرف على الأقل' : 'Min. 6 characters'}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {authMode === 'register' && (
              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedRightsPolicy}
                    onChange={(e) => setAcceptedRightsPolicy(e.target.checked)}
                    className="mt-0.5 accent-violet-500"
                  />
                  <span>
                    {ar
                      ? 'أُقر بامتلاكي الحقوق التجارية الكاملة للإصدارات، والإفصاح عن استخدام الذكاء الاصطناعي، وعدم انتحال صوت أو صورة أي شخص حقيقي بدون موافقة خطية.'
                      : 'I confirm I hold commercial rights for all uploaded releases, will disclose AI usage (EU AI Act Art. 50), and will not impersonate any real person without written consent.'}
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 accent-violet-500"
                  />
                  <span>
                    {ar
                      ? 'أوافق على شروط الاستخدام، سياسة الخصوصية، وسياسة الإزالة السريعة خلال 48 ساعة.'
                      : 'I accept the DomTak.ai Terms of Service, Privacy Policy (GDPR), and 48-Hour DMCA/Takedown Policy.'}
                  </span>
                </label>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-50 text-white font-bold text-sm shadow-xl shadow-violet-600/20 transition cursor-pointer"
            >
              {loading
                ? ar
                  ? 'جاري تجهيز حسابك...'
                  : 'Setting up your account...'
                : authMode === 'register'
                ? role === 'label'
                  ? ar
                    ? 'تسجيل شركة الإنتاج والدخول للاستوديو'
                    : 'Register Record Label & Enter Studio'
                  : ar
                  ? 'تسجيل الفنان والدخول للاستوديو'
                  : 'Register Artist & Enter Studio'
                : ar
                ? 'دخول لبوابة المحترفين'
                : 'Sign In to Pro Portal'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
