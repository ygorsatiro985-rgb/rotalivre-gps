export type AlertToneKind = 'radar' | 'overspeed' | 'hazard' | 'city' | 'risk' | 'info';

class OfflineAlertAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastPlayed = new Map<string, number>();

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak = 0.08,
    type: OscillatorType = 'sine'
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.02);
  }

  play(kind: AlertToneKind, dedupeKey?: string, minIntervalMs = 8000) {
    if (!this.enabled) return;
    const now = Date.now();
    if (dedupeKey) {
      const prev = this.lastPlayed.get(dedupeKey) ?? 0;
      if (now - prev < minIntervalMs) return;
      this.lastPlayed.set(dedupeKey, now);
    }
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      switch (kind) {
        case 'radar':
          this.tone(ctx, 880, 0, 0.11, 0.09, 'sine');
          this.tone(ctx, 1175, 0.14, 0.14, 0.09, 'sine');
          break;
        case 'overspeed':
          this.tone(ctx, 1046, 0, 0.09, 0.1, 'triangle');
          this.tone(ctx, 1046, 0.13, 0.09, 0.1, 'triangle');
          this.tone(ctx, 1318, 0.26, 0.16, 0.1, 'triangle');
          break;
        case 'hazard':
          this.tone(ctx, 660, 0, 0.14, 0.09, 'triangle');
          this.tone(ctx, 523, 0.16, 0.18, 0.08, 'triangle');
          break;
        case 'city':
          this.tone(ctx, 523, 0, 0.12, 0.07, 'sine');
          this.tone(ctx, 659, 0.13, 0.12, 0.07, 'sine');
          this.tone(ctx, 784, 0.26, 0.2, 0.08, 'sine');
          break;
        case 'risk':
          this.tone(ctx, 440, 0, 0.18, 0.09, 'triangle');
          this.tone(ctx, 392, 0.22, 0.24, 0.09, 'triangle');
          break;
        default:
          this.tone(ctx, 740, 0, 0.1, 0.06, 'sine');
      }
    } catch {
      // Non-fatal in restricted autoplay contexts
    }
  }
}

export const alertAudio = new OfflineAlertAudio();

export async function requestLocalNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showLocalNotification(title: string, body: string, tag: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return; // Avoid duplicate alerts while app is foregrounded
  try {
    new Notification(title, {
      body,
      tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
    });
  } catch {
    // Ignore on mobile contexts requiring SW showNotification
  }
}
