import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { startInstantVoiceDictation, type LiveSpeechController } from '../utils/instantVoiceInput';

interface DomTakVoiceMicButtonProps {
  /** Current text value so dictation appends cleanly without losing existing text */
  value: string;
  /** Called live as the user speaks (and on final result) */
  onChange: (nextValue: string) => void;
  lang?: 'ar' | 'en';
  disabled?: boolean;
  size?: 'sm' | 'md';
  titleAr?: string;
  titleEn?: string;
  className?: string;
}

/**
 * Reusable $0.00 instant voice dictation button for EVERY text/prompt input across DomTak.ai.
 * Works natively on Mobile (iOS/Android) & Desktop Chrome/Safari/Edge with zero API latency.
 */
export const DomTakVoiceMicButton: React.FC<DomTakVoiceMicButtonProps> = ({
  value,
  onChange,
  lang = 'ar',
  disabled = false,
  size = 'sm',
  titleAr = 'إملاء صوتي فوري',
  titleEn = 'Instant voice dictation',
  className = ''
}) => {
  const [listening, setListening] = useState(false);
  const ctrlRef = useRef<LiveSpeechController | null>(null);
  const baseTextRef = useRef<string>('');

  useEffect(() => {
    return () => {
      try {
        ctrlRef.current?.stop();
      } catch {}
    };
  }, []);

  const toggle = () => {
    if (disabled) return;
    if (listening) {
      try {
        ctrlRef.current?.stop();
      } catch {}
      ctrlRef.current = null;
      setListening(false);
      return;
    }

    baseTextRef.current = String(value || '').trim();
    const applySpoken = (spoken: string) => {
      const clean = String(spoken || '').trim();
      if (!clean) return;
      const base = baseTextRef.current;
      onChange(base ? `${base} ${clean}` : clean);
    };
    const ctrl = startInstantVoiceDictation({
      lang,
      onInterim: applySpoken,
      onFinal: applySpoken,
      onEnd: () => {
        ctrlRef.current = null;
        setListening(false);
      },
      onError: () => {
        ctrlRef.current = null;
        setListening(false);
      }
    });

    if (ctrl) {
      ctrlRef.current = ctrl;
      setListening(true);
    }
  };

  const dim = size === 'md' ? 'h-9 w-9' : 'h-7 w-7';
  const iconDim = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={toggle}
      title={
        listening
          ? lang === 'ar'
            ? 'إيقاف الإملاء الصوتي'
            : 'Stop voice dictation'
          : lang === 'ar'
            ? titleAr
            : titleEn
      }
      className={`${dim} rounded-lg inline-flex items-center justify-center shrink-0 cursor-pointer transition disabled:opacity-40 ${
        listening
          ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse shadow-sm shadow-rose-600/40'
          : 'bg-zinc-800 hover:bg-violet-600 border border-zinc-700 hover:border-violet-500 text-zinc-300 hover:text-white'
      } ${className}`}
    >
      {listening ? <Square className={`${iconDim} fill-current`} /> : <Mic className={iconDim} />}
    </button>
  );
};
