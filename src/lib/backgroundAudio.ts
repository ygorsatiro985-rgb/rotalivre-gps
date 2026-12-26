/**
 * Keeps mobile browser / PWA audio sessions alive when the screen is turned off
 * or the app is minimized during navigation, and integrates lock-screen / Bluetooth
 * steering wheel controls via the Media Session API.
 */

function createSilentWavBlobUrl(): string {
  // 1-second mono 8-bit PCM silent WAV (8000 Hz) generated in-memory — zero network requests.
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);

  // Unsigned 8-bit silence = 128
  for (let i = 0; i < numSamples; i += 1) {
    view.setUint8(44 + i, 128);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

export interface MediaSessionCallbacks {
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onNextTrack?: () => void;
}

class BackgroundAudioManager {
  private audioEl: HTMLAudioElement | null = null;
  private blobUrl: string | null = null;
  private active = false;
  private callbacks: MediaSessionCallbacks = {};

  private ensureAudioEl(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.audioEl) {
      this.blobUrl = createSilentWavBlobUrl();
      const el = new Audio(this.blobUrl);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.01; // Virtually silent keep-alive so Android/Chrome maintains audio focus
      el.setAttribute('playsinline', 'true');
      this.audioEl = el;
    }
    return this.audioEl;
  }

  setCallbacks(callbacks: MediaSessionCallbacks) {
    this.callbacks = callbacks;
    this.bindMediaSessionHandlers();
  }

  private bindMediaSessionHandlers() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      ms.setActionHandler('play', () => {
        this.callbacks.onPlay?.();
      });
      ms.setActionHandler('pause', () => {
        this.callbacks.onPause?.();
      });
      ms.setActionHandler('stop', () => {
        this.callbacks.onStop?.();
      });
      ms.setActionHandler('nexttrack', () => {
        this.callbacks.onNextTrack?.();
      });
    } catch {
      // Some browsers reject unsupported action handlers
    }
  }

  async start(): Promise<boolean> {
    this.active = true;
    this.bindMediaSessionHandlers();
    const el = this.ensureAudioEl();
    if (!el) return false;
    try {
      await el.play();
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
      return true;
    } catch {
      // Autoplay might wait until the next user tap — safe to ignore
      return false;
    }
  }

  stop() {
    this.active = false;
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // Ignore
      }
    }
  }

  isActive(): boolean {
    return this.active;
  }

  updateMetadata(title: string, artist: string, album = 'RotaLivre GPS') {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title,
          artist,
          album,
          artwork: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }
      navigator.mediaSession.playbackState = this.active ? 'playing' : 'paused';
    } catch {
      // Ignore unsupported metadata errors
    }
  }

  dispose() {
    this.stop();
    if (this.blobUrl) {
      try {
        URL.revokeObjectURL(this.blobUrl);
      } catch {
        // Ignore
      }
      this.blobUrl = null;
    }
    this.audioEl = null;
  }
}

export const backgroundAudio = new BackgroundAudioManager();
