import React, { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import type { AuthUser } from '../types';
import type { Lang } from '../i18n';
import { loginAccount, registerAccount } from '../api';
import { DomTakLogo } from './DomTakLogo';

interface ConsumerAuthModalProps {
  lang: Lang;
  onClose: () => void;
  onAuthenticated: (user: AuthUser, token: string) => void;
}

export const ConsumerAuthModal: React.FC<ConsumerAuthModalProps> = ({
  lang,
  onClose,
  onAuthenticated
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState(lang === 'ar' ? 'Saudi Arabia' : 'United States');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await loginAccount(email, password);
        onAuthenticated(res.user, res.token);
      } else {
        const res = await registerAccount({
          role: 'listener',
          displayName,
          email,
          password,
          country,
          acceptedTerms: true,
          acceptedRightsPolicy: true
        });
        onAuthenticated(res.user, res.token);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-zinc-900/95 border border-white/10 p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <DomTakLogo size="sm" showSubtitle={false} lang={lang} />
          <button onClick={onClose} className="text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <h3 className="text-xl font-bold text-white">
            {mode === 'register'
              ? lang === 'ar'
                ? 'حساب مستمع مجاني'
                : 'Create Free Listener Account'
              : lang === 'ar'
              ? 'تسجيل الدخول'
              : 'Welcome Back'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            {lang === 'ar'
              ? 'احفظ قوائم التشغيل، تابع فنانيك، واشترك بباقات دُم تَك+.'
              : 'Save playlists for Car Mode, follow artists, and activate affordable plans.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'ar' ? 'الاسم *' : 'Your Name *'}
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: أحمد' : 'e.g. Alex M.'}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              {lang === 'ar' ? 'البريد الإلكتروني *' : 'Email *'}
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
              {lang === 'ar' ? 'كلمة المرور *' : 'Password *'}
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                {lang === 'ar' ? 'الدولة' : 'Country'}
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-white"
              >
                <option>Saudi Arabia</option>
                <option>United Arab Emirates</option>
                <option>Qatar</option>
                <option>Jordan</option>
                <option>Egypt</option>
                <option>United States</option>
                <option>United Kingdom</option>
                <option>Germany</option>
              </select>
            </div>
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
              : mode === 'register'
              ? lang === 'ar'
                ? 'إنشاء الحساب والبدء'
                : 'Sign Up Free'
              : lang === 'ar'
              ? 'دخول'
              : 'Sign In'}
          </button>
        </form>

        <div className="text-center text-xs text-zinc-400">
          {mode === 'register' ? (
            <button onClick={() => setMode('login')} className="hover:text-white underline cursor-pointer">
              {lang === 'ar' ? 'عندك حساب؟ سجل دخول' : 'Already have an account? Sign In'}
            </button>
          ) : (
            <button onClick={() => setMode('register')} className="hover:text-white underline cursor-pointer">
              {lang === 'ar' ? 'مستخدم جديد؟ أنشئ حساب مجاني' : 'New to DomTak.ai? Create free account'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
