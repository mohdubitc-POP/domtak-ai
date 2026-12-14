import React, { useState } from 'react';
import { X, AlertCircle, MailCheck, RefreshCw, Eye, EyeOff } from 'lucide-react';
import type { AuthUser } from '../types';
import type { Lang } from '../i18n';
import { loginAccount } from '../api';
import { DomTakLogo } from './DomTakLogo';
import { DomTakSelect } from './DomTakSelect';

interface ConsumerAuthModalProps {
  lang: Lang;
  onClose: () => void;
  onAuthenticated: (user: AuthUser, token: string) => void;
}

const COUNTRIES = [
  { value: 'Jordan', label: 'Jordan — الأردن' },
  { value: 'Saudi Arabia', label: 'Saudi Arabia — السعودية' },
  { value: 'United Arab Emirates', label: 'UAE — الإمارات' },
  { value: 'Qatar', label: 'Qatar — قطر' },
  { value: 'Egypt', label: 'Egypt — مصر' },
  { value: 'United States', label: 'United States' },
  { value: 'United Kingdom', label: 'United Kingdom' },
  { value: 'Germany', label: 'Germany' }
];

export const ConsumerAuthModal: React.FC<ConsumerAuthModalProps> = ({
  lang,
  onClose,
  onAuthenticated
}) => {
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<'register' | 'login' | 'verify_otp'>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [country, setCountry] = useState(isAr ? 'Jordan' : 'United States');
  const [otpCode, setOtpCode] = useState('');
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && password !== confirmPassword) {
      setError(isAr ? 'كلمتا المرور غير متطابقتين!' : 'Passwords do not match!');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await loginAccount(email, password);
        onAuthenticated(res.user, res.token);
        onClose();
      } else if (mode === 'register') {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: 'listener',
            displayName,
            email,
            password,
            confirmPassword,
            requireEmailCode: true,
            country,
            acceptedTerms: true,
            acceptedRightsPolicy: true
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Registration failed');
        if (data.pendingVerification) {
          setDemoOtpHint(data.demoCode || null);
          setMode('verify_otp');
        } else if (data.token && data.user) {
          onAuthenticated(data.user, data.token);
          onClose();
        }
      } else if (mode === 'verify_otp') {
        const res = await fetch('/api/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, code: otpCode.trim() })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Invalid verification code');
        // Auto-login immediately without re-entering email/password!
        onAuthenticated(data.user, data.token);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    setError(null);
    const res = await fetch('/api/auth/resend-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (res.ok) {
      setDemoOtpHint(data.demoCode || null);
    } else {
      setError(data.error || 'Could not resend code');
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-zinc-900/95 border border-white/10 p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <DomTakLogo size="sm" showSubtitle={false} lang={lang} />
          <button onClick={onClose} className="text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            {mode === 'verify_otp' && <MailCheck className="w-5 h-5 text-emerald-400" />}
            {mode === 'register'
              ? isAr
                ? 'إنشاء حساب جديد مجاناً'
                : 'Create Free Account'
              : mode === 'verify_otp'
              ? isAr
                ? 'تأكيد البريد الإلكتروني'
                : 'Verify Your Email'
              : isAr
              ? 'تسجيل الدخول'
              : 'Welcome Back'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            {mode === 'verify_otp'
              ? isAr
                ? `أدخل الكود المكوّن من 6 أرقام المرسل إلى ${email} — رح تدخل تلقائياً بدون ما تعيد كلمة المرور.`
                : `Enter the 6-digit code sent to ${email} — you'll be signed in automatically.`
              : isAr
              ? 'شاهد المسلسلات والأفلام وتابع المبدعين الافتراضيين، مع 200 كريديت هدية عند التسجيل.'
              : 'Stream AI series, films & music, follow virtual creators, and get 200 starter credits.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'verify_otp' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {isAr ? 'كود التأكيد (6 أرقام) *' : '6-Digit Verification Code *'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full text-center tracking-[0.5em] font-mono text-lg font-extrabold rounded-xl bg-zinc-950 border border-violet-500/60 px-3.5 py-3 text-white focus:outline-none focus:border-fuchsia-500"
                />
              </div>

              {demoOtpHint && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 flex items-center justify-between">
                  <span>{isAr ? 'كود التحقق التجريبي (Sandbox):' : 'Sandbox Verification Code:'}</span>
                  <button
                    type="button"
                    onClick={() => setOtpCode(demoOtpHint)}
                    className="font-mono font-black text-sm underline cursor-pointer"
                  >
                    {demoOtpHint}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleResendCode}
                className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {isAr ? 'إعادة إرسال الكود' : 'Resend Code'}
              </button>
            </div>
          ) : (
            <>
              {mode === 'register' && (
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    {isAr ? 'الاسم *' : 'Your Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isAr ? 'مثال: أحمد' : 'e.g. Alex M.'}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {isAr ? 'البريد الإلكتروني *' : 'Email *'}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {isAr ? 'كلمة المرور *' : 'Password *'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 pe-10 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 end-0 px-3 flex items-center text-zinc-400 hover:text-white cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      {isAr ? 'تأكيد كلمة المرور *' : 'Confirm Password *'}
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 pe-10 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute inset-y-0 end-0 px-3 flex items-center text-zinc-400 hover:text-white cursor-pointer"
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      {isAr ? 'الدولة' : 'Country'}
                    </label>
                    <DomTakSelect
                      dir={isAr ? 'rtl' : 'ltr'}
                      value={country}
                      onChange={setCountry}
                      options={COUNTRIES}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold text-sm cursor-pointer"
          >
            {loading
              ? '...'
              : mode === 'verify_otp'
              ? isAr
                ? 'تأكيد الكود والدخول فوراً ✓'
                : 'Verify & Sign In Automatically ✓'
              : mode === 'register'
              ? isAr
                ? 'إرسال كود التأكيد على الإيميل'
                : 'Continue & Verify Email'
              : isAr
              ? 'دخول'
              : 'Sign In'}
          </button>
        </form>

        {mode !== 'verify_otp' && (
          <div className="text-center text-xs pt-1">
            {mode === 'register' ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('login');
                }}
                className="text-violet-500 hover:text-fuchsia-500 font-bold underline cursor-pointer transition"
              >
                {isAr ? 'عندك حساب؟ سجل دخول' : 'Already have an account? Sign In'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('register');
                }}
                className="text-violet-500 hover:text-fuchsia-500 font-bold underline cursor-pointer transition"
              >
                {isAr ? 'مستخدم جديد؟ أنشئ حساب مجاني' : 'New to DomTak.ai? Create free account'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
