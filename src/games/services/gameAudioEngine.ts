const SOUND_MUTE_STORAGE_KEY = 'marketbd_games_muted_v1';

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage?.getItem(SOUND_MUTE_STORAGE_KEY) === '1';
      } catch {
        this.muted = false;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage?.setItem(SOUND_MUTE_STORAGE_KEY, nextMuted ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio hardware restrictions
    }
  }

  public playButtonClick(): void {
    this.playTone(520, 660, 0.055, 'triangle', 0.05);
  }

  public playTurnTick(): void {
    this.playTone(280, 320, 0.035, 'sine', 0.025);
  }

  public playEatFruit(level = 1): void {
    const base = 440 + Math.min(level, 8) * 28;
    this.playTone(base, base * 1.45, 0.11, 'triangle', 0.08);
  }

  public playBonusCollect(): void {
    this.playTone(587.33, 587.33, 0.09, 'triangle', 0.08, 0);
    this.playTone(739.99, 739.99, 0.09, 'triangle', 0.08, 0.07);
    this.playTone(987.77, 1174.66, 0.16, 'sine', 0.09, 0.14);
  }

  public playLevelUp(): void {
    this.playTone(523.25, 523.25, 0.08, 'triangle', 0.07, 0);
    this.playTone(659.25, 659.25, 0.08, 'triangle', 0.07, 0.08);
    this.playTone(783.99, 1046.5, 0.18, 'triangle', 0.08, 0.16);
  }

  public playGameOver(): void {
    this.playTone(340, 210, 0.18, 'sawtooth', 0.06, 0);
    this.playTone(210, 120, 0.28, 'triangle', 0.07, 0.14);
  }

  public playDiceRoll(): void {
    this.playTone(260, 420, 0.05, 'triangle', 0.05, 0);
    this.playTone(360, 520, 0.05, 'triangle', 0.05, 0.06);
    this.playTone(460, 620, 0.06, 'sine', 0.06, 0.12);
  }

  public playStepHop(): void {
    this.playTone(420, 560, 0.045, 'sine', 0.04);
  }

  public playTileSlide(): void {
    this.playTone(340, 460, 0.045, 'triangle', 0.045);
  }

  public playCapture(): void {
    this.playTone(580, 280, 0.12, 'triangle', 0.07, 0);
    this.playTone(720, 960, 0.11, 'sine', 0.07, 0.08);
  }

  public playVictory(): void {
    this.playTone(523.25, 523.25, 0.09, 'triangle', 0.08, 0);
    this.playTone(659.25, 659.25, 0.09, 'triangle', 0.08, 0.09);
    this.playTone(783.99, 783.99, 0.09, 'triangle', 0.08, 0.18);
    this.playTone(1046.5, 1174.66, 0.24, 'sine', 0.09, 0.27);
  }
}

export const gameAudioEngine = new GameAudioEngine();
