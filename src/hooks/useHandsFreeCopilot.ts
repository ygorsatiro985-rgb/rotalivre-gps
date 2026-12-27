import { useCallback, useEffect, useRef, useState } from 'react';
import { voiceNav } from '../lib/voice';
import { backgroundAudio } from '../lib/backgroundAudio';

export type VoiceConversationState =
  | 'idle'
  | 'standby'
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

// Wake phrases (like Gemini / ChatGPT / "Ok Google"): AI only responds after being called!
const WAKE_WORD_REGEX =
  /^(?:(?:ei|oi|ola|ok|hey|fala|e)\s+(?:ia|i a|gemini|rota|rota livre|rotalivre|copiloto|assistente)|(?:rota livre|rotalivre))(?:\s+(.+))?$/;

// Wake phrase appearing anywhere after a brief filler word (e.g. "ah ei ia qual o radar")
const WAKE_WORD_INNER_REGEX =
  /(?:^|\s)((?:ei|oi|ola|ok|hey|fala)\s+(?:ia|i a|gemini|rota|rota livre|rotalivre|copiloto|assistente)|rota livre|rotalivre)(?:\s+(.*))?$/;

// Short commands that interrupt the AI while speaking (barge-in) and return to standby
const BARGE_IN_STOP_REGEX =
  /^(para|parar|para ai|para agora|para de falar|parar de falar|espera|pausa|chega|chega de falar|silencio|silenciar|fica quieto|fica quieta|quieto|quieta|cala|cala a boca|pode parar|para ia|calar ia|parar voz|para a voz|obrigado|obrigada|valeu|tchau|encerrar|pode encerrar)$/;

const BARGE_IN_WAKE_PREFIX_REGEX =
  /^(?:(?:ei|oi|ola|ok|hey|fala)\s+(?:ia|i a|gemini|rota|rota livre|rotalivre|copiloto|assistente)|rota livre|rotalivre|para de falar|para|parar|espera)(?:\s+(.+))?$/;

const ACTIVE_WINDOW_AFTER_WAKE_MS = 12000;
const FOLLOWUP_WINDOW_AFTER_REPLY_MS = 9000;

/**
 * Extracts a wake-word match from normalized pt-BR speech.
 * Returns null if the phrase did not call the assistant.
 */
function matchWakePhrase(rawText: string, normText: string): { remainder: string } | null {
  const direct = normText.match(WAKE_WORD_REGEX);
  if (direct) {
    return { remainder: (direct[1] || '').trim() };
  }
  const inner = normText.match(WAKE_WORD_INNER_REGEX);
  if (inner) {
    return { remainder: (inner[2] || '').trim() };
  }
  // Handle punctuation edge case like "Oi, IA!" -> raw stripped check already covers it via normalizePt
  void rawText;
  return null;
}

interface UseHandsFreeOptions {
  isNavigating: boolean;
  isThinking: boolean;
  copilotActive: boolean;
  voiceEnabled: boolean;
  autoStart?: boolean;
  requireWakeWord?: boolean;
  allowOutsideNavigation?: boolean;
  keepScreenAwake?: boolean;
  onTranscript: (text: string) => void;
  onWakeDetected?: () => void;
  onVoiceInterrupt?: () => void;
}

/**
 * Wake-word hands-free voice assistant (Gemini / ChatGPT style) for safe driving.
 * - Stays in silent 'standby' mode ignoring background speech, radio, and passengers.
 * - Only activates and replies when called ("Ei IA", "Oi IA", "Ok IA", "Rota Livre", "Ei copiloto").
 * - Opens a short follow-up conversation window after replying, then returns silently to standby.
 * - Supports voice barge-in while speaking: saying "para", "silêncio", "obrigado", or "ei IA ..."
 *   silences the AI immediately without touching the screen.
 */
export function useHandsFreeCopilot({
  isNavigating,
  isThinking,
  copilotActive,
  voiceEnabled,
  autoStart = true,
  requireWakeWord = true,
  allowOutsideNavigation = true,
  keepScreenAwake = true,
  onTranscript,
  onWakeDetected,
  onVoiceInterrupt,
}: UseHandsFreeOptions) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [enabled, setEnabled] = useState<boolean>(
    () => Boolean(getSpeechRecognitionCtor()) && autoStart && copilotActive
  );
  const [state, setState] = useState<VoiceConversationState>(() =>
    getSpeechRecognitionCtor()
      ? autoStart && copilotActive
        ? requireWakeWord
          ? 'standby'
          : 'listening'
        : 'idle'
      : 'unsupported'
  );
  const [heardTranscript, setHeardTranscript] = useState<string>('');
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(() => voiceNav.isSpeaking());

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const windowTimerRef = useRef<number | null>(null);
  const clearTranscriptTimerRef = useRef<number | null>(null);
  const conversationActiveUntilRef = useRef<number>(0);
  const awaitFollowUpAfterReplyRef = useRef<boolean>(false);
  const enabledRef = useRef<boolean>(enabled);
  const autoStartRef = useRef<boolean>(autoStart);
  const requireWakeWordRef = useRef<boolean>(requireWakeWord);
  const userPausedRef = useRef<boolean>(false);
  const isNavigatingRef = useRef<boolean>(isNavigating);
  const allowOutsideRef = useRef<boolean>(allowOutsideNavigation);
  const isThinkingRef = useRef<boolean>(isThinking);
  const isSpeakingRef = useRef<boolean>(voiceNav.isSpeaking());
  const copilotActiveRef = useRef<boolean>(copilotActive);
  const voiceEnabledRef = useRef<boolean>(voiceEnabled);
  const onTranscriptRef = useRef(onTranscript);
  const onWakeDetectedRef = useRef(onWakeDetected);
  const onVoiceInterruptRef = useRef(onVoiceInterrupt);
  const startingRef = useRef<boolean>(false);
  const needsGestureRef = useRef<boolean>(false);
  const deniedAttemptsRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  enabledRef.current = enabled;
  autoStartRef.current = autoStart;
  requireWakeWordRef.current = requireWakeWord;
  isNavigatingRef.current = isNavigating;
  allowOutsideRef.current = allowOutsideNavigation;
  isThinkingRef.current = isThinking;
  copilotActiveRef.current = copilotActive;
  voiceEnabledRef.current = voiceEnabled;
  onTranscriptRef.current = onTranscript;
  onWakeDetectedRef.current = onWakeDetected;
  onVoiceInterruptRef.current = onVoiceInterrupt;

  const isConversationOpen = useCallback(() => {
    if (!requireWakeWordRef.current) return true;
    return Date.now() < conversationActiveUntilRef.current;
  }, []);

  const getIdleListeningState = useCallback((): VoiceConversationState => {
    if (!enabledRef.current) return supported ? 'idle' : 'unsupported';
    return isConversationOpen() ? 'listening' : 'standby';
  }, [isConversationOpen, supported]);

  const clearWindowTimer = useCallback(() => {
    if (windowTimerRef.current !== null) {
      window.clearTimeout(windowTimerRef.current);
      windowTimerRef.current = null;
    }
  }, []);

  const closeConversationWindow = useCallback(() => {
    clearWindowTimer();
    conversationActiveUntilRef.current = 0;
    awaitFollowUpAfterReplyRef.current = false;
    setHeardTranscript('');
    if (enabledRef.current && !isSpeakingRef.current && !isThinkingRef.current) {
      setState(requireWakeWordRef.current ? 'standby' : 'listening');
    }
  }, [clearWindowTimer]);

  const openConversationWindow = useCallback(
    (durationMs = ACTIVE_WINDOW_AFTER_WAKE_MS) => {
      clearWindowTimer();
      conversationActiveUntilRef.current = Date.now() + durationMs;
      if (enabledRef.current && !isSpeakingRef.current && !isThinkingRef.current) {
        setState('listening');
      }
      windowTimerRef.current = window.setTimeout(() => {
        if (!isSpeakingRef.current && !isThinkingRef.current) {
          conversationActiveUntilRef.current = 0;
          awaitFollowUpAfterReplyRef.current = false;
          setHeardTranscript('');
          if (enabledRef.current) {
            setState(requireWakeWordRef.current ? 'standby' : 'listening');
          }
        }
      }, durationMs + 50);
    },
    [clearWindowTimer]
  );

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

  const scheduleTranscriptClear = useCallback((ms = 4000) => {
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
            return;
          }

          if (BARGE_IN_STOP_REGEX.test(norm)) {
            setHeardTranscript(candidateRaw);
            scheduleTranscriptClear(2500);
            voiceNav.stop();
            isSpeakingRef.current = false;
            setIsAiSpeaking(false);
            closeConversationWindow();
            onVoiceInterruptRef.current?.();
            stopRecognition();
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              startRecognitionLoop();
            }, 250);
            return;
          }

          const wakeMatch = norm.match(BARGE_IN_WAKE_PREFIX_REGEX);
          if (wakeMatch && finalText) {
            const remainder = (wakeMatch[1] || '').trim();
            setHeardTranscript(candidateRaw);
            scheduleTranscriptClear(3500);
            voiceNav.stop();
            isSpeakingRef.current = false;
            setIsAiSpeaking(false);
            onVoiceInterruptRef.current?.();
            stopRecognition();
            if (remainder.length >= 3) {
              awaitFollowUpAfterReplyRef.current = true;
              openConversationWindow(ACTIVE_WINDOW_AFTER_WAKE_MS);
              onTranscriptRef.current(remainder);
            } else {
              openConversationWindow(ACTIVE_WINDOW_AFTER_WAKE_MS);
              clearRestartTimer();
              restartTimerRef.current = window.setTimeout(() => {
                startRecognitionLoop();
              }, 220);
            }
          }
          return;
        }

        // STANDBY MODE (like Gemini / ChatGPT): silently ignore EVERYTHING unless wake word is spoken!
        if (requireWakeWordRef.current && !isConversationOpen()) {
          if (!finalText) return; // Wait for complete phrase before evaluating wake word
          const wake = matchWakePhrase(finalText, norm);
          if (!wake) {
            return; // Ignore ambient speech / radio / passengers completely
          }

          if (wake.remainder.length >= 3) {
            // Wake word + question in the same breath: "Ei IA, onde tem blitz?"
            setHeardTranscript(wake.remainder);
            scheduleTranscriptClear(4500);
            awaitFollowUpAfterReplyRef.current = true;
            openConversationWindow(ACTIVE_WINDOW_AFTER_WAKE_MS);
            stopRecognition();
            onTranscriptRef.current(wake.remainder);
          } else {
            // Wake word alone: "Ei IA" -> acknowledge briefly and listen for the question!
            setHeardTranscript('Pode falar...');
            scheduleTranscriptClear(4500);
            openConversationWindow(ACTIVE_WINDOW_AFTER_WAKE_MS);
            onWakeDetectedRef.current?.();
          }
          return;
        }

        // ACTIVE CONVERSATION WINDOW: driver already called the AI
        if (interimText) {
          setHeardTranscript(interimText);
        }

        if (finalText) {
          // If driver explicitly ends conversation / thanks AI -> return cleanly to standby
          if (BARGE_IN_STOP_REGEX.test(norm)) {
            setHeardTranscript(finalText);
            scheduleTranscriptClear(2500);
            voiceNav.stop();
            closeConversationWindow();
            return;
          }

          // Strip repeated wake word if driver said it again during active window
          const maybeWake = matchWakePhrase(finalText, norm);
          const cleanText =
            maybeWake && maybeWake.remainder.length >= 2 ? maybeWake.remainder : finalText;

          setHeardTranscript(cleanText);
          scheduleTranscriptClear(4500);
          awaitFollowUpAfterReplyRef.current = true;
          stopRecognition();
          onTranscriptRef.current(cleanText);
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
        // Transient errors (no-speech, aborted, network): keep listening silently
        if (canListenNow() && !isThinkingRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            startRecognitionLoop();
          }, code === 'no-speech' ? 380 : 900);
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
      setState(isSpeakingRef.current ? 'speaking' : getIdleListeningState());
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
  }, [
    canListenNow,
    clearRestartTimer,
    closeConversationWindow,
    getIdleListeningState,
    isConversationOpen,
    openConversationWindow,
    scheduleTranscriptClear,
    stopRecognition,
  ]);

  // Keep barge-in command listener alive when AI starts/stops speaking
  useEffect(() => {
    const unsub = voiceNav.subscribeSpeaking((speaking) => {
      isSpeakingRef.current = speaking;
      setIsAiSpeaking(speaking);
      if (speaking) {
        clearWindowTimer();
        if (enabledRef.current) {
          setState('speaking');
          if (canListenNow() && !isThinkingRef.current && !recognitionRef.current) {
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              startRecognitionLoop();
            }, 250);
          }
        }
      } else if (canListenNow() && !isThinkingRef.current) {
        // After AI finishes answering a wake-word question, briefly keep follow-up window open!
        if (awaitFollowUpAfterReplyRef.current) {
          awaitFollowUpAfterReplyRef.current = false;
          openConversationWindow(FOLLOWUP_WINDOW_AFTER_REPLY_MS);
        } else {
          setState(getIdleListeningState());
        }
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 250);
      } else if (!enabledRef.current) {
        setState(supported ? 'idle' : 'unsupported');
      }
    });
    return unsub;
  }, [
    canListenNow,
    clearRestartTimer,
    clearWindowTimer,
    getIdleListeningState,
    openConversationWindow,
    startRecognitionLoop,
    supported,
  ]);

  // Reflect thinking state & resume listening once answer arrives
  useEffect(() => {
    if (!enabled || !copilotActive) return;
    if (!isNavigating && !allowOutsideNavigation) return;
    if (isThinking) {
      clearWindowTimer();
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
    clearWindowTimer,
    stopRecognition,
    clearRestartTimer,
    startRecognitionLoop,
  ]);

  // Zero-touch auto-start in silent STANDBY waiting for wake word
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
      closeConversationWindow();
      stopRecognition();
      setEnabled(false);
      enabledRef.current = false;
      setState('idle');
    }
  }, [
    autoStart,
    copilotActive,
    isNavigating,
    allowOutsideNavigation,
    supported,
    clearRestartTimer,
    closeConversationWindow,
    startRecognitionLoop,
    stopRecognition,
  ]);

  useEffect(() => {
    if (autoStart) {
      userPausedRef.current = false;
    }
  }, [autoStart]);

  // Auto-arm audio keep-alive & wake-word standby on the very first user gesture if browser blocked initial start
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

  // Resume silent standby when returning to the app / waking screen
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
      closeConversationWindow();
      stopRecognition();
      setEnabled(false);
      enabledRef.current = false;
      setState(supported ? 'idle' : 'unsupported');
    }
  }, [isNavigating, allowOutsideNavigation, copilotActive, supported, closeConversationWindow, stopRecognition]);

  // Keep audio session alive for screen-off standby & voice replies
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
      clearWindowTimer();
      stopRecognition();
      backgroundAudio.stop();
      if (clearTranscriptTimerRef.current !== null) {
        window.clearTimeout(clearTranscriptTimerRef.current);
      }
    };
  }, [clearWindowTimer, stopRecognition]);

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
      setState(getIdleListeningState());
      startRecognitionLoop();
    }
    return true;
  }, [supported, getIdleListeningState, startRecognitionLoop]);

  const stop = useCallback(() => {
    userPausedRef.current = true;
    closeConversationWindow();
    setEnabled(false);
    enabledRef.current = false;
    stopRecognition();
    setState(supported ? 'idle' : 'unsupported');
    if (!isNavigatingRef.current) {
      backgroundAudio.stop();
    }
  }, [supported, closeConversationWindow, stopRecognition]);

  /** Explicitly open the active conversation window (e.g. when tapping the mic button). */
  const activateConversation = useCallback(() => {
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
    openConversationWindow(ACTIVE_WINDOW_AFTER_WAKE_MS);
    if (!recognitionRef.current && !isThinkingRef.current) {
      startRecognitionLoop();
    }
    return true;
  }, [supported, openConversationWindow, startRecognitionLoop]);

  /** Immediately silences the AI and returns to silent wake-word standby (or active listening if requested). */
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
        openConversationWindow(ACTIVE_WINDOW_AFTER_WAKE_MS);
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          startRecognitionLoop();
        }, 180);
      } else {
        closeConversationWindow();
      }
    },
    [supported, openConversationWindow, closeConversationWindow, clearRestartTimer, startRecognitionLoop]
  );

  const toggle = useCallback(() => {
    if (isSpeakingRef.current) {
      interruptSpeech(false);
      return false;
    }
    if (!enabledRef.current) {
      return activateConversation();
    }
    if (isConversationOpen() && requireWakeWordRef.current) {
      closeConversationWindow();
      return false;
    }
    return activateConversation();
  }, [activateConversation, closeConversationWindow, interruptSpeech, isConversationOpen]);

  return {
    supported,
    enabled,
    state,
    isAiSpeaking,
    isConversationActive: state === 'listening',
    heardTranscript,
    start,
    stop,
    activateConversation,
    endConversation: closeConversationWindow,
    toggle,
    interruptSpeech,
  };
}
