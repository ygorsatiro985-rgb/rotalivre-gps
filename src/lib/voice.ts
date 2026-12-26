type SpeechStateListener = (speaking: boolean) => void;

class VoiceNavigator {
  private lastSpokenAt = new Map<string, number>();
  private enabled = true;
  private rate = 1.02;
  private speaking = false;
  private listeners = new Set<SpeechStateListener>();
  private fallbackTimer: number | null = null;

  setConfig(enabled: boolean, rate = 1.02) {
    this.enabled = enabled;
    this.rate = Math.max(0.8, Math.min(1.35, rate));
    if (!enabled) {
      this.stop();
    }
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  subscribeSpeaking(listener: SpeechStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setSpeaking(next: boolean) {
    if (this.speaking === next) return;
    this.speaking = next;
    for (const fn of this.listeners) {
      try {
        fn(next);
      } catch {
        // Ignore listener errors
      }
    }
  }

  private clearFallbackTimer() {
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private pickPortugueseVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    const br = voices.find((v) => v.lang.toLowerCase() === 'pt-br');
    if (br) return br;
    const anyPt = voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
    return anyPt ?? null;
  }

  /**
   * Cleans markdown/URLs so spoken responses sound natural while driving.
   */
  private sanitizeForSpeech(text: string): string {
    return text
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/[*_`#>•]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  speak(
    text: string,
    dedupeKey?: string,
    minIntervalMs = 20000,
    priority = false,
    onEnd?: () => void
  ): boolean {
    if (!this.enabled) {
      onEnd?.();
      return false;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onEnd?.();
      return false;
    }

    const spokenText = this.sanitizeForSpeech(text);
    if (!spokenText) {
      onEnd?.();
      return false;
    }

    const now = Date.now();
    if (dedupeKey) {
      const prev = this.lastSpokenAt.get(dedupeKey) ?? 0;
      if (now - prev < minIntervalMs) {
        onEnd?.();
        return false;
      }
      this.lastSpokenAt.set(dedupeKey, now);
    }

    try {
      if (priority) {
        this.clearFallbackTimer();
        window.speechSynthesis.cancel();
      }
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.lang = 'pt-BR';
      utterance.rate = this.rate;
      utterance.pitch = 1.0;
      const voice = this.pickPortugueseVoice();
      if (voice) {
        utterance.voice = voice;
      }

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        this.clearFallbackTimer();
        this.setSpeaking(false);
        onEnd?.();
      };

      utterance.onstart = () => {
        this.setSpeaking(true);
      };
      utterance.onend = finish;
      utterance.onerror = finish;

      // Safety fallback in case a mobile WebView drops utterance.onend
      const estMs = Math.max(2500, Math.min(24000, spokenText.length * 90 + 2500));
      this.clearFallbackTimer();
      this.fallbackTimer = window.setTimeout(finish, estMs);

      this.setSpeaking(true);
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      this.setSpeaking(false);
      onEnd?.();
      return false;
    }
  }

  testVoice() {
    this.speak(
      'Voz em português ativada. Atenção: radar de sessenta quilômetros por hora à frente.',
      undefined,
      0,
      true
    );
  }

  clearHistory() {
    this.lastSpokenAt.clear();
  }

  stop() {
    this.clearFallbackTimer();
    this.setSpeaking(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }
}

export const voiceNav = new VoiceNavigator();
