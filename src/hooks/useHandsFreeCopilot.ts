import { useCallback, useEffect, useRef, useState } from 'react';
import { voiceNav } from '../lib/voice';
import { backgroundAudio } from '../lib/backgroundAudio';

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

function normalizePt(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Short commands that interrupt the AI while it is speaking (barge-in without touching the screen)
const BARGE_IN_STOP_REGEX =
  /^(para|parar|para ai|para agora|para de falar|parar de falar|espera|pausa|chega|chega de falar|silencio|silenciar|fica quieto|fica quieta|quieto|quieta|cala|cala a boca|pode parar|para ia|calar ia|parar voz|para a voz)$/;

const BARGE_IN_WAKE_PREFIX_REGEX =
  /^(?:ei ia|oi ia|ola ia|ok ia|rota livre|rotalivre|para de falar|para|parar|espera|ei|escuta|fala comigo)(?:\s+(.+))?$/;

interface UseHandsFreeOptions {
  isNavigating: boolean;
  isThinking: boolean;
  copilotActive: boolean;
  voiceEnabled: boolean;
  autoStart?: boolean;
  allowOutsideNavigation?: boolean;
  keepScreenAwake?: boolean;
  onTranscript: (text: string) => void;
  onVoiceInterrupt?: () => void;
}

/**
 * Zero-touch hands-free two-way voice conversation hook for safe driving.
 * - Auto-starts listening in pt-BR without requiring the driver to touch a mic button.
 * - If the browser blocks autoplay/mic prior to a gesture, arms automatically on the very first touch/key anywhere.
 * - Supports voice barge-in: even while the AI is speaking, saying "para", "silêncio", "espera" or "ei IA ..."
 *   silences the AI immediately without touching the screen, while filtering out the AI's own echoed words.
 * - Maintains background audio session (Media Session + silent keep-alive) for screen-off guidance.
 */
export function useHandsFreeCopilot({
  isNavigating,
  isThinking,
  copilotActive,
  voiceEnabled,
  autoStart = true,
  allowOutsideNavigation = true,
  keepScreenAwake = true,
  onTranscript,
  onVoiceInterrupt,
}: UseHandsFreeOptions) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [enabled, setEnabled] = useState<boolean>(
    () => Boolean(getSpeechRecognitionCtor()) && autoStart && copilotActive
  );
  const [state, setState] = useState<VoiceConversationState>(() =>
    getSpeechRecognitionCtor() ? (autoStart && copilotActive ? 'listening' : 'idle') : 'unsupported'
  );
  const [heardTranscript, setHeardTranscript] = useState<string>('');
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(() => voiceNav.isSpeaking());

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const clearTranscriptTimerRef = useRef<number | null>(null);
  const enabledRef = useRef<boolean>(enabled);
  const autoStartRef = useRef<boolean>(autoStart);
  const userPausedRef = useRef<boolean>(false);
  const isNavigatingRef = useRef<boolean>(isNavigating);
  const allowOutsideRef = useRef<boolean>(allowOutsideNavigation);
  const isThinkingRef = useRef<boolean>(isThinking);
  const isSpeakingRef = useRef<boolean>(voiceNav.isSpeaking());
  const copilotActiveRef = useRef<boolean>(copilotActive);
  const voiceEnabledRef = useRef<boolean>(voiceEnabled);
  const onTranscriptRef = useRef(onTranscript);
  const onVoiceInterruptRef = useRef(onVoiceInterrupt);
  const startingRef = useRef<boolean>(false);
  const needsGestureRef = useRef<boolean>(false);
  const deniedAttemptsRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  enabledRef.current = enabled;
  autoStartRef.current = autoStart;
  isNavigatingRef.current = isNavigating;
  allowOutsideRef.current = allowOutsideNavigation;
  isThinkingRef.current = isThinking;
  copilotActiveRef.current = copilotActive;
  voiceEnabledRef.current = voiceEnabled;
  onTranscriptRef.current = onTranscript;
  onVoiceInterruptRef.current = onVoiceInterrupt;

  const canListenNow = useCallback(() => {
    return (
      enabledRef.current &&
      copilotActiveRef.current &&
      (isNavigatingRef.current || allowOutsideRef.current)
    );
  }, []);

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

  const scheduleTranscriptClear = useCallback((ms = 4500) => {
    if (clearTranscriptTimerRef.current !== null) {
      window.clearTimeout(clearTranscriptTimerRef.current);
    }
    clearTranscriptTimerRef.current = window.setTimeout(() => {
      setHeardTranscript('');
    }, ms);
  }, []);

  const startRecognitionLoop = useCallback(() => {
    if (!canListenNow() || isThinkingRef.current) {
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
      rec.continuous = false; // Reliable restart loop across Android Chrome & WebViews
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

        const candidateRaw = (finalText || interimText).trim();
        if (!candidateRaw) return;
        const norm = normalizePt(candidateRaw);
        if (!norm) return;

        // While AI is speaking: allow ONLY explicit barge-in stop/wake commands
        // and filter out any echo matching what the AI is currently saying.
        if (isSpeakingRef.current) {
          const spokenNow = voiceNav.getCurrentText();
          if (spokenNow && norm.length >= 6 && spokenNow.includes(norm)) {
            return; // Ignore echoed AI speech
          }

          if (BARGE_IN_STOP_REGEX.test(norm)) {
            setHeardTranscript(candidateRaw);
            scheduleTranscriptClear(3000);
            voiceNav.stop();
            isSpeakingRef.current = false;
            setIsAiSpeaking(false);
            onVoiceInterruptRef.current?.();
            stopRecognition();
            setState('listening');
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              startRecognitionLoop();
            }, 220);
            return;
          }

          const wakeMatch = norm.match(BARGE_IN_WAKE_PREFIX_REGEX);
          if (wakeMatch && finalText) {
            const remainder = (wakeMatch[1] || '').trim();
            setHeardTranscript(candidateRaw);
            scheduleTranscriptClear(4000);
            voiceNav.stop();
            isSpeakingRef.current = false;
            setIsAiSpeaking(false);
            onVoiceInterruptRef.current?.();
            stopRecognition();
            if (remainder.length >= 3) {
              onTranscriptRef.current(remainder);
            } else {
              setState('listening');
              clearRestartTimer();
              restartTimerRef.current = window.setTimeout(() => {
                startRecognitionLoop();
              }, 220);
            }
          }
          return;
        }

        if (interimText) {
          setHeardTranscript(interimText);
        }

        if (finalText) {
          setHeardTranscript(finalText);
          scheduleTranscriptClear(4500);
          stopRecognition();
          onTranscriptRef.current(finalText);
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || '';
        startingRef.current = false;
        recognitionRef.current = null;
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
          needsGestureRef.current = true;
          deniedAttemptsRef.current += 1;
          if (autoStartRef.current && !userPausedRef.current && deniedAttemptsRef.current <= 2) {
            setState('denied');
            return;
          }
          setEnabled(false);
          enabledRef.current = false;
          setState('denied');
          return;
        }
        // Transient errors (no-speech, aborted, network): keep listening seamlessly
        if (canListenNow() && !isThinkingRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            startRecognitionLoop();
          }, code === 'no-speech' ? 350 : 900);
        }
      };

      rec.onend = () => {
        startingRef.current = false;
        recognitionRef.current = null;
        if (canListenNow() && !isThinkingRef.current && !needsGestureRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            startRecognitionLoop();
          }, 260);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      needsGestureRef.current = false;
      deniedAttemptsRef.current = 0;
      startingRef.current = false;
      setState(isSpeakingRef.current ? 'speaking' : 'listening');
    } catch {
      startingRef.current = false;
      recognitionRef.current = null;
      needsGestureRef.current = true;
      if (canListenNow()) {
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 1200);
      }
    }
  }, [canListenNow, clearRestartTimer, scheduleTranscriptClear, stopRecognition]);

  // Keep barge-in command listener alive when AI starts/stops speaking
  useEffect(() => {
    const unsub = voiceNav.subscribeSpeaking((speaking) => {
      isSpeakingRef.current = speaking;
      setIsAiSpeaking(speaking);
      if (speaking) {
        if (enabledRef.current) {
          setState('speaking');
          // Keep recognizer active in barge-in command-only mode if not already running
          if (canListenNow() && !isThinkingRef.current && !recognitionRef.current) {
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              startRecognitionLoop();
            }, 250);
          }
        }
      } else if (canListenNow() && !isThinkingRef.current) {
        setState('listening');
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 250);
      } else if (!enabledRef.current) {
        setState(supported ? 'idle' : 'unsupported');
      }
    });
    return unsub;
  }, [canListenNow, clearRestartTimer, startRecognitionLoop, supported]);

  // Reflect thinking state & resume listening immediately once answer arrives
  useEffect(() => {
    if (!enabled || !copilotActive) return;
    if (!isNavigating && !allowOutsideNavigation) return;
    if (isThinking) {
      stopRecognition();
      setState('thinking');
    } else if (!isAiSpeaking) {
      clearRestartTimer();
      restartTimerRef.current = window.setTimeout(() => {
        startRecognitionLoop();
      }, 240);
    }
  }, [
    isThinking,
    isAiSpeaking,
    enabled,
    isNavigating,
    allowOutsideNavigation,
    copilotActive,
    stopRecognition,
    clearRestartTimer,
    startRecognitionLoop,
  ]);

  // Zero-touch auto-start: immediately listen whenever copilotActive + autoStart are on
  useEffect(() => {
    if (!supported) return;
    if (autoStart && copilotActive && !userPausedRef.current && (isNavigating || allowOutsideNavigation)) {
      if (!enabledRef.current) {
        setEnabled(true);
        enabledRef.current = true;
      }
      if (!isThinkingRef.current && !recognitionRef.current) {
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 350);
      }
    } else if (!autoStart) {
      userPausedRef.current = true;
      stopRecognition();
      setEnabled(false);
      enabledRef.current = false;
      setHeardTranscript('');
      setState('idle');
    }
  }, [
    autoStart,
    copilotActive,
    isNavigating,
    allowOutsideNavigation,
    supported,
    clearRestartTimer,
    startRecognitionLoop,
    stopRecognition,
  ]);

  // Automatically clear userPaused when autoStart turns back ON
  useEffect(() => {
    if (autoStart) {
      userPausedRef.current = false;
    }
  }, [autoStart]);

  // Auto-arm audio keep-alive & speech recognition on the VERY first user gesture if browser blocked initial autoplay
  useEffect(() => {
    if (!supported) return;
    const onFirstInteraction = () => {
      if (!autoStartRef.current || userPausedRef.current || !copilotActiveRef.current) return;
      if (deniedAttemptsRef.current >= 2) return;
      void backgroundAudio.start();
      if (!enabledRef.current) {
        setEnabled(true);
        enabledRef.current = true;
      }
      if (needsGestureRef.current || (!recognitionRef.current && !isThinkingRef.current)) {
        needsGestureRef.current = false;
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 120);
      }
    };
    window.addEventListener('pointerdown', onFirstInteraction, { passive: true, capture: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstInteraction, { capture: true });
      window.removeEventListener('keydown', onFirstInteraction, { capture: true });
    };
  }, [supported, clearRestartTimer, startRecognitionLoop]);

  // Resume listening automatically when returning to the app / waking screen
  useEffect(() => {
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        autoStartRef.current &&
        !userPausedRef.current &&
        copilotActiveRef.current &&
        !isThinkingRef.current &&
        !recognitionRef.current
      ) {
        deniedAttemptsRef.current = 0;
        void backgroundAudio.start();
        if (!enabledRef.current) {
          setEnabled(true);
          enabledRef.current = true;
        }
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 250);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [clearRestartTimer, startRecognitionLoop]);

  // Stop listening when copilot is paused (or navigation ends if outside listening disabled)
  useEffect(() => {
    if (!copilotActive || (!isNavigating && !allowOutsideNavigation)) {
      stopRecognition();
      setEnabled(false);
      enabledRef.current = false;
      setHeardTranscript('');
      setState(supported ? 'idle' : 'unsupported');
    }
  }, [isNavigating, allowOutsideNavigation, copilotActive, supported, stopRecognition]);

  // Keep audio session alive for screen-off navigation & voice replies
  useEffect(() => {
    if (isNavigating || enabled) {
      void backgroundAudio.start();
    } else {
      backgroundAudio.stop();
    }
  }, [isNavigating, enabled]);

  // Optional Screen Wake Lock while navigating
  useEffect(() => {
    if (!isNavigating || !keepScreenAwake) {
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
      if (document.visibilityState === 'visible' && isNavigatingRef.current && keepScreenAwake) {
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
  }, [isNavigating, keepScreenAwake]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRecognition();
      backgroundAudio.stop();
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
    userPausedRef.current = false;
    needsGestureRef.current = false;
    deniedAttemptsRef.current = 0;
    void backgroundAudio.start();
    setEnabled(true);
    enabledRef.current = true;
    if (isSpeakingRef.current) {
      setState('speaking');
      startRecognitionLoop();
    } else if (isThinkingRef.current) {
      setState('thinking');
    } else {
      startRecognitionLoop();
    }
    return true;
  }, [supported, startRecognitionLoop]);

  const stop = useCallback(() => {
    userPausedRef.current = true;
    setEnabled(false);
    enabledRef.current = false;
    stopRecognition();
    setHeardTranscript('');
    setState(supported ? 'idle' : 'unsupported');
    if (!isNavigatingRef.current) {
      backgroundAudio.stop();
    }
  }, [supported, stopRecognition]);

  /** Immediately silences the AI and keeps the mic open so the driver can interrupt anytime. */
  const interruptSpeech = useCallback(
    (resumeListening = true) => {
      voiceNav.stop();
      isSpeakingRef.current = false;
      setIsAiSpeaking(false);
      if (resumeListening && supported && copilotActiveRef.current) {
        userPausedRef.current = false;
        setEnabled(true);
        enabledRef.current = true;
        void backgroundAudio.start();
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 180);
      } else {
        setState(supported ? 'idle' : 'unsupported');
      }
    },
    [supported, clearRestartTimer, startRecognitionLoop]
  );

  const toggle = useCallback(() => {
    if (isSpeakingRef.current) {
      interruptSpeech(true);
      return true;
    }
    if (enabledRef.current) {
      stop();
      return false;
    }
    return start();
  }, [start, stop, interruptSpeech]);

  return {
    supported,
    enabled,
    state,
    isAiSpeaking,
    heardTranscript,
    start,
    stop,
    toggle,
    interruptSpeech,
  };
}
