import { useCallback, useEffect, useRef, useState } from 'react';
import { voiceNav } from '../lib/voice';

export type VoiceConversationState =
  | 'idle'
  | 'listening'
  | 'speaking'
  | 'thinking'
  | 'denied'
  | 'unsupported';

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [idx: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

interface UseHandsFreeOptions {
  isNavigating: boolean;
  isThinking: boolean;
  copilotActive: boolean;
  voiceEnabled: boolean;
  onTranscript: (text: string) => void;
}

/**
 * Hands-free two-way voice conversation hook for safe driving.
 * - Continuously listens in pt-BR while enabled during navigation.
 * - Automatically pauses listening while TTS is speaking so the AI never hears itself.
 * - Acquires Screen Wake Lock during navigation so the driver never has to tap/unlock.
 */
export function useHandsFreeCopilot({
  isNavigating,
  isThinking,
  copilotActive,
  voiceEnabled,
  onTranscript,
}: UseHandsFreeOptions) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [enabled, setEnabled] = useState<boolean>(false);
  const [state, setState] = useState<VoiceConversationState>(() =>
    getSpeechRecognitionCtor() ? 'idle' : 'unsupported'
  );
  const [heardTranscript, setHeardTranscript] = useState<string>('');
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(() => voiceNav.isSpeaking());

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const clearTranscriptTimerRef = useRef<number | null>(null);
  const enabledRef = useRef<boolean>(false);
  const isNavigatingRef = useRef<boolean>(isNavigating);
  const isThinkingRef = useRef<boolean>(isThinking);
  const isSpeakingRef = useRef<boolean>(voiceNav.isSpeaking());
  const copilotActiveRef = useRef<boolean>(copilotActive);
  const voiceEnabledRef = useRef<boolean>(voiceEnabled);
  const onTranscriptRef = useRef(onTranscript);
  const startingRef = useRef<boolean>(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  enabledRef.current = enabled;
  isNavigatingRef.current = isNavigating;
  isThinkingRef.current = isThinking;
  copilotActiveRef.current = copilotActive;
  voiceEnabledRef.current = voiceEnabled;
  onTranscriptRef.current = onTranscript;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopRecognition = useCallback(() => {
    clearRestartTimer();
    startingRef.current = false;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore
      }
    }
  }, [clearRestartTimer]);

  const startRecognitionLoop = useCallback(() => {
    if (!enabledRef.current || !isNavigatingRef.current || !copilotActiveRef.current) {
      return;
    }
    if (isSpeakingRef.current || isThinkingRef.current) {
      return;
    }
    const Rec = getSpeechRecognitionCtor();
    if (!Rec) {
      setState('unsupported');
      setEnabled(false);
      return;
    }
    if (recognitionRef.current || startingRef.current) {
      return;
    }

    startingRef.current = true;
    try {
      const rec = new Rec();
      rec.lang = 'pt-BR';
      rec.continuous = false; // Safer restart loop across mobile Chrome & Android WebView
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (ev) => {
        const resCount = ev.results?.length ?? 0;
        if (resCount === 0) return;
        const startIdx = ev.resultIndex ?? 0;
        let finalText = '';
        let interimText = '';
        for (let i = startIdx; i < resCount; i++) {
          const item = ev.results[i];
          const text = item?.[0]?.transcript?.trim() ?? '';
          if (!text) continue;
          if (item.isFinal) {
            finalText += (finalText ? ' ' : '') + text;
          } else {
            interimText += (interimText ? ' ' : '') + text;
          }
        }

        if (interimText) {
          setHeardTranscript(interimText);
        }

        if (finalText) {
          setHeardTranscript(finalText);
          if (clearTranscriptTimerRef.current !== null) {
            window.clearTimeout(clearTranscriptTimerRef.current);
          }
          clearTranscriptTimerRef.current = window.setTimeout(() => {
            setHeardTranscript('');
          }, 4500);

          // Pause recognizer while processing & replying
          stopRecognition();
          onTranscriptRef.current(finalText);
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || '';
        startingRef.current = false;
        recognitionRef.current = null;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setEnabled(false);
          enabledRef.current = false;
          setState('denied');
          return;
        }
        if (code === 'audio-capture') {
          setEnabled(false);
          enabledRef.current = false;
          setState('denied');
          return;
        }
        // Transient errors (no-speech, aborted, network): retry gently
        if (enabledRef.current && isNavigatingRef.current && !isSpeakingRef.current && !isThinkingRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            startRecognitionLoop();
          }, code === 'no-speech' ? 450 : 900);
        }
      };

      rec.onend = () => {
        startingRef.current = false;
        recognitionRef.current = null;
        if (enabledRef.current && isNavigatingRef.current && !isSpeakingRef.current && !isThinkingRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            startRecognitionLoop();
          }, 350);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      startingRef.current = false;
      setState('listening');
    } catch {
      startingRef.current = false;
      recognitionRef.current = null;
      if (enabledRef.current && isNavigatingRef.current) {
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 1200);
      }
    }
  }, [clearRestartTimer, stopRecognition]);

  // Keep mic completely paused whenever AI is speaking (echo prevention!)
  useEffect(() => {
    const unsub = voiceNav.subscribeSpeaking((speaking) => {
      isSpeakingRef.current = speaking;
      setIsAiSpeaking(speaking);
      if (speaking) {
        stopRecognition();
        if (enabledRef.current && isNavigatingRef.current) {
          setState('speaking');
        }
      } else if (enabledRef.current && isNavigatingRef.current && copilotActiveRef.current && !isThinkingRef.current) {
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 380);
      }
    });
    return unsub;
  }, [stopRecognition, clearRestartTimer, startRecognitionLoop]);

  // Reflect thinking state & resume listening once answer arrives
  useEffect(() => {
    if (!enabled || !isNavigating || !copilotActive) return;
    if (isThinking) {
      stopRecognition();
      setState('thinking');
    } else if (!isAiSpeaking) {
      clearRestartTimer();
      restartTimerRef.current = window.setTimeout(() => {
        startRecognitionLoop();
      }, 320);
    }
  }, [isThinking, isAiSpeaking, enabled, isNavigating, copilotActive, stopRecognition, clearRestartTimer, startRecognitionLoop]);

  // Stop listening when navigation ends or copilot is paused
  useEffect(() => {
    if (!isNavigating || !copilotActive) {
      stopRecognition();
      setEnabled(false);
      enabledRef.current = false;
      setHeardTranscript('');
      setState(supported ? 'idle' : 'unsupported');
    }
  }, [isNavigating, copilotActive, supported, stopRecognition]);

  // Keep phone screen awake while navigating (Screen Wake Lock API)
  useEffect(() => {
    if (!isNavigating) {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const acquire = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && !cancelled && document.visibilityState === 'visible') {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // Ignore if unsupported / denied
      }
    };
    acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isNavigatingRef.current) {
        acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [isNavigating]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRecognition();
      if (clearTranscriptTimerRef.current !== null) {
        window.clearTimeout(clearTranscriptTimerRef.current);
      }
    };
  }, [stopRecognition]);

  const start = useCallback(() => {
    if (!supported) {
      setState('unsupported');
      return false;
    }
    setEnabled(true);
    enabledRef.current = true;
    if (isSpeakingRef.current) {
      setState('speaking');
    } else if (isThinkingRef.current) {
      setState('thinking');
    } else {
      startRecognitionLoop();
    }
    return true;
  }, [supported, startRecognitionLoop]);

  const stop = useCallback(() => {
    setEnabled(false);
    enabledRef.current = false;
    stopRecognition();
    setHeardTranscript('');
    setState(supported ? 'idle' : 'unsupported');
  }, [supported, stopRecognition]);

  const toggle = useCallback(() => {
    if (enabledRef.current) {
      stop();
      return false;
    }
    return start();
  }, [start, stop]);

  return {
    supported,
    enabled,
    state,
    isAiSpeaking,
    heardTranscript,
    start,
    stop,
    toggle,
  };
}
