import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, Search } from 'lucide-react';

export interface DomTakOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
}

interface DomTakSelectProps {
  value: string;
  options: DomTakOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  className?: string;
  dir?: 'rtl' | 'ltr';
}

export const DomTakSelect: React.FC<DomTakSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  searchPlaceholder,
  searchable,
  className = '',
  dir = 'rtl'
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const showSearch = searchable ?? options.length > 8;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (open && showSearch) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open, showSearch]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.sublabel || ''} ${o.keywords || ''} ${o.value}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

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
        <div className="domtak-select-menu absolute z-50 mt-1.5 w-full min-w-[210px] rounded-2xl bg-zinc-950 backdrop-blur-xl border border-violet-500/35 shadow-2xl shadow-black/40 overflow-hidden">
          {showSearch && (
            <div className="p-2 border-b border-zinc-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder || (dir === 'rtl' ? 'ابحث بالعربي أو الإنجليزي...' : 'Search...')}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 ps-8 pe-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>
          )}
          <div className="py-1.5 max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-zinc-400 text-center">
                {dir === 'rtl' ? 'لا توجد نتائج مطابقة' : 'No matching results'}
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setQuery('');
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
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
