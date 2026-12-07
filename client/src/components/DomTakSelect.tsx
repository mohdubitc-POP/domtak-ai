import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export interface DomTakOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface DomTakSelectProps {
  value: string;
  options: DomTakOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  dir?: 'rtl' | 'ltr';
}

export const DomTakSelect: React.FC<DomTakSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  className = '',
  dir = 'rtl'
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={rootRef} className={`relative ${className}`} dir={dir}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="domtak-select-trigger w-full rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-700 hover:border-violet-500/70 px-3.5 py-2.5 text-xs font-bold text-white flex items-center justify-between gap-2 transition shadow-sm cursor-pointer"
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown
          className={`w-4 h-4 text-violet-500 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="domtak-select-menu absolute z-50 mt-1.5 w-full min-w-[180px] rounded-2xl bg-zinc-950 backdrop-blur-xl border border-violet-500/35 shadow-2xl shadow-black/40 py-1.5 max-h-64 overflow-y-auto">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`domtak-select-item w-full px-3.5 py-2 text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                  isSelected
                    ? 'domtak-select-item-active bg-gradient-to-r from-violet-600/30 to-fuchsia-600/20 text-white font-extrabold'
                    : 'text-zinc-300 hover:bg-zinc-900 hover:text-white font-semibold'
                }`}
              >
                <div className="flex flex-col items-start min-w-0">
                  <span className="truncate">{opt.label}</span>
                  {opt.sublabel && <span className="text-[10px] text-zinc-400 truncate">{opt.sublabel}</span>}
                </div>
                {isSelected && <Check className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
