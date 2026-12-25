class VoiceNavigator {
  private lastSpokenAt = new Map<string, number>();
  private enabled = true;
  private rate = 1.05;

  setConfig(enabled: boolean, rate = 1.05) {
    this.enabled = enabled;
    this.rate = Math.max(0.8, Math.min(1.4, rate));
    if (!enabled) {
      this.stop();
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

  speak(text: string, dedupeKey?: string, minIntervalMs = 20000, priority = false): boolean {
    if (!this.enabled) return false;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;

    const now = Date.now();
    if (dedupeKey) {
      const prev = this.lastSpokenAt.get(dedupeKey) ?? 0;
      if (now - prev < minIntervalMs) {
        return false;
      }
      this.lastSpokenAt.set(dedupeKey, now);
    }

    try {
      if (priority) {
        window.speechSynthesis.cancel();
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = this.rate;
      utterance.pitch = 1.0;
      const voice = this.pickPortugueseVoice();
      if (voice) {
        utterance.voice = voice;
      }
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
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
