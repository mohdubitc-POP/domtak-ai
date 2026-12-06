import React from 'react';
import type { Lang } from '../i18n';

interface DomTakLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  lang?: Lang;
}

export const DomTakLogo: React.FC<DomTakLogoProps> = ({
  size = 'md',
  showSubtitle = true,
  lang = 'en'
}) => {
  const iconDim = size === 'lg' ? 'w-11 h-11' : size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const titleCls = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0 drop-shadow-lg`}
        aria-label="DomTak.ai Logo"
      >
        <defs>
          <linearGradient id="domtak-mark-grad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="52%" stopColor="#EC4899" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill="url(#domtak-mark-grad)" />
        {/* "Dom" deep pulse + "Tak" crisp rhythm bars */}
        <rect x="15" y="16" width="7" height="32" rx="3.5" fill="#FFFFFF" />
        <rect x="26" y="12" width="7" height="40" rx="3.5" fill="#FFFFFF" fillOpacity="0.96" />
        <rect x="37" y="19" width="7" height="26" rx="3.5" fill="#FFFFFF" fillOpacity="0.88" />
        <circle cx="50" cy="32" r="4" fill="#FFFFFF" />
      </svg>

      <div className="leading-none">
        {lang === 'ar' ? (
          <div className={`${titleCls} font-extrabold tracking-tight text-white`}>
            دُم تَك<span className="bg-gradient-to-r from-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">.ai</span>
          </div>
        ) : (
          <div className={`${titleCls} font-extrabold tracking-tight text-white`}>
            DomTak<span className="bg-gradient-to-r from-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">.ai</span>
          </div>
        )}
        {showSubtitle && (
          <div className="text-[10px] text-zinc-400 tracking-wide mt-1">
            {lang === 'ar' ? 'صوت وفيديو بالذكاء الاصطناعي' : 'AI AUDIO & VIDEO'}
          </div>
        )}
      </div>
    </div>
  );
};
