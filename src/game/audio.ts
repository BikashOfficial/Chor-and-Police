import type { UserSettings } from './types';

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private settings: UserSettings = {
    musicVolume: 0.45,
    sfxVolume: 0.75,
    muted: false,
    graphicsQuality: 'high',
    joystickMode: 'auto',
    showControlsHint: true,
  };
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmActive = false;
  private lastFootstepAt = 0;
  private lastHeartbeatAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain.connect(this.ctx.destination);
        this.sfxGain.connect(this.ctx.destination);
        this.applyVolumes();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public updateSettings(next: UserSettings) {
    this.settings = { ...next };
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const mVol = this.settings.muted ? 0 : this.settings.musicVolume * 0.28;
    const sVol = this.settings.muted ? 0 : this.settings.sfxVolume * 0.55;
    this.musicGain.gain.setTargetAtTime(mVol, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(sVol, now, 0.04);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    freqEnd?: number,
    target: 'sfx' | 'music' = 'sfx',
    delay = 0,
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.musicGain) return;
    if (this.settings.muted) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(target === 'music' ? this.musicGain : this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick() {
    this.tone(540, 0.055, 'triangle', 0.28, 720);
  }

  public playFootstep(role: 'police' | 'thief', volumeScale = 1) {
    const now = performance.now();
    const minInterval = role === 'police' ? 245 : 220;
    if (now - this.lastFootstepAt < minInterval) return;
    this.lastFootstepAt = now;
    const jitter = 0.92 + Math.random() * 0.16;
    if (role === 'police') {
      // Slightly heavier boot tap
      this.tone(125 * jitter, 0.055, 'triangle', 0.18 * volumeScale, 70);
    } else {
      // Light sneaker tap
      this.tone(210 * jitter, 0.04, 'sine', 0.12 * volumeScale, 120);
    }
  }

  public playCashCollect(value: number) {
    const pitchBoost = value >= 2500 ? 1.38 : value >= 1000 ? 1.22 : value >= 500 ? 1.1 : 1.0;
    this.tone(587 * pitchBoost, 0.09, 'triangle', 0.35, 880 * pitchBoost, 'sfx', 0);
    this.tone(880 * pitchBoost, 0.12, 'sine', 0.32, 1175 * pitchBoost, 'sfx', 0.065);
    if (value >= 1000) {
      this.tone(1318 * pitchBoost, 0.22, 'sine', 0.28, 1760, 'sfx', 0.13);
    }
  }

  public playSprint() {
    this.tone(220, 0.16, 'sawtooth', 0.2, 620);
    this.tone(420, 0.14, 'triangle', 0.18, 760, 'sfx', 0.04);
  }

  public playScan() {
    this.tone(330, 0.24, 'sine', 0.26, 980);
    this.tone(660, 0.28, 'triangle', 0.2, 1320, 'sfx', 0.08);
  }

  public playDecoy() {
    this.tone(760, 0.09, 'square', 0.22, 460);
    this.tone(920, 0.11, 'square', 0.18, 520, 'sfx', 0.11);
  }

  public playCapture() {
    // Metallic handcuff clink + dramatic arrest sting
    this.tone(1480, 0.07, 'square', 0.26, 980);
    this.tone(1820, 0.08, 'triangle', 0.28, 1120, 'sfx', 0.055);
    this.tone(240, 0.32, 'sawtooth', 0.3, 95, 'sfx', 0.06);
  }

  public playCountdownTick(isGo: boolean) {
    if (isGo) {
      this.tone(660, 0.12, 'triangle', 0.35, 880);
      this.tone(880, 0.25, 'triangle', 0.38, 1046, 'sfx', 0.09);
    } else {
      this.tone(440, 0.1, 'triangle', 0.28, 390);
    }
  }

  public playHeartbeat(intensity: number) {
    const now = performance.now();
    const interval = Math.max(360, 920 - intensity * 520);
    if (now - this.lastHeartbeatAt < interval) return;
    this.lastHeartbeatAt = now;
    const vol = Math.min(0.42, 0.12 + intensity * 0.3);
    this.tone(68, 0.11, 'sine', vol, 42);
    this.tone(58, 0.13, 'sine', vol * 0.78, 36, 'sfx', 0.14);
  }

  public playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.24, 'triangle', 0.34, n * 1.01, 'sfx', i * 0.11);
    });
  }

  public playDefeat() {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => {
      this.tone(n, 0.28, 'sawtooth', 0.2, n * 0.96, 'sfx', i * 0.14);
    });
  }

  public startMusic() {
    if (this.bgmActive) return;
    this.bgmActive = true;
    // Suspenseful sneaky pizzicato bassline (A minor heist groove)
    const bassLine = [110, 0, 130.81, 146.83, 110, 0, 164.81, 146.83, 98, 0, 110, 130.81, 146.83, 0, 130.81, 123.47];
    this.bgmStep = 0;
    this.bgmTimer = window.setInterval(() => {
      if (!this.bgmActive || this.settings.muted || this.settings.musicVolume <= 0.01) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      const note = bassLine[this.bgmStep % bassLine.length];
      if (note > 0) {
        this.tone(note, 0.19, 'triangle', 0.34, note * 0.98, 'music');
      }
      if (this.bgmStep % 4 === 2) {
        // Subtle stealth hi-hat tick
        this.tone(920, 0.025, 'square', 0.05, 640, 'music');
      }
      this.bgmStep++;
    }, 240);
  }

  public stopMusic() {
    this.bgmActive = false;
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const gameAudio = new GameAudioEngine();
