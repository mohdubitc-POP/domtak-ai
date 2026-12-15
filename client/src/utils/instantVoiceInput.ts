/**
 * Instant Zero-Cost Live Voice-to-Text helper (`$0.00`, `0.0s` latency).
 * Uses native browser/OS SpeechRecognition (Chrome, Safari, Edge, iOS, Android)
 * so dictating never hits Vertex AI or incurs any API cost.
 */
export interface LiveSpeechController {
  stop: () => void;
}

export function isNativeSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as any;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startInstantVoiceDictation({
  lang = 'ar',
  onInterim,
  onFinal,
  onEnd,
  onError
}: {
  lang?: 'ar' | 'en';
  onInterim?: (text: string) => void;
  onFinal?: (fullText: string) => void;
  onEnd?: (fullText: string) => void;
  onError?: (errMsg: string) => void;
}): LiveSpeechController | null {
  const w = window as any;
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  const rec = new SpeechRec();
  rec.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
  rec.continuous = !isMobile;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let finalized = '';
  let latestFull = '';
  let stoppedManually = false;

  rec.onresult = (event: any) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const chunk = String(event.results[i][0]?.transcript || '');
      if (event.results[i].isFinal) {
        finalized = finalized ? `${finalized} ${chunk.trim()}` : chunk.trim();
      } else {
        interim += chunk;
      }
    }
    latestFull = [finalized, interim.trim()].filter(Boolean).join(' ').trim();
    if (onInterim) onInterim(latestFull);
  };

  rec.onerror = (ev: any) => {
    const code = String(ev?.error || '');
    if (code === 'no-speech' || code === 'aborted') return;
    stoppedManually = true;
    if (onError) {
      onError(
        code === 'not-allowed'
          ? lang === 'ar'
            ? 'يرجى السماح بصلاحية الميكروفون في المتصفح.'
            : 'Please allow microphone permission in your browser.'
          : lang === 'ar'
            ? 'تعذّر التقاط الصوت، جرّب التحدث مرة أخرى.'
            : 'Voice capture interrupted, please try again.'
      );
    }
  };

  rec.onend = () => {
    // On mobile (iOS/Android), SpeechRecognition auto-ends after brief pauses;
    // keep listening smoothly until the user explicitly taps Stop!
    if (isMobile && !stoppedManually) {
      try {
        rec.start();
        return;
      } catch {
        // fall through and finish
      }
    }
    const finalOut = (latestFull || finalized).trim();
    if (finalOut && onFinal) onFinal(finalOut);
    if (onEnd) onEnd(finalOut);
  };

  rec.start();

  return {
    stop: () => {
      if (stoppedManually) return;
      stoppedManually = true;
      try {
        rec.stop();
      } catch {}
    }
  };
}
