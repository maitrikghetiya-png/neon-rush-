import { PowerUpKind } from '../types/game';

/**
 * 100% procedural Web Audio API music & SFX engine.
 * - Zero external audio file downloads (works offline)
 * - Never autoplays before explicit user interaction
 * - Respects CrazyGames SDK force-mute override
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private musicEnabled = true;
  private sfxEnabled = true;
  private sdkForceMuted = false;
  private unlocked = false;

  private musicTimerId: number | null = null;
  private musicPlaying = false;
  private musicPaused = false;
  private stepIndex = 0;
  private nextNoteTime = 0;

  // Original D-minor cyberpunk bass & arp progression (MIDI note numbers)
  private readonly bassPattern = [
    38, 38, 50, 38, 38, 38, 45, 48,
    34, 34, 46, 34, 36, 36, 48, 43,
  ];
  private readonly arpPattern = [
    62, 65, 69, 74, 69, 65, 62, 69,
    58, 62, 65, 70, 60, 64, 67, 72,
  ];

  private midiToFreq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.syncGains();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this.unlocked = true;
    if (this.musicEnabled && !this.sdkForceMuted && this.musicPlaying && this.musicTimerId === null) {
      this.startSequencer();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public setSettings(musicEnabled: boolean, sfxEnabled: boolean): void {
    this.musicEnabled = musicEnabled;
    this.sfxEnabled = sfxEnabled;
    this.syncGains();
  }

  public setSdkForceMuted(muted: boolean): void {
    this.sdkForceMuted = muted;
    this.syncGains();
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const effectiveMaster = this.sdkForceMuted ? 0 : 1;
    this.masterGain.gain.setTargetAtTime(effectiveMaster, now, 0.02);
    this.musicGain.gain.setTargetAtTime(this.musicEnabled && !this.sdkForceMuted ? 0.24 : 0, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.sfxEnabled && !this.sdkForceMuted ? 0.48 : 0, now, 0.02);
  }

  public startMusic(): void {
    this.musicPlaying = true;
    this.musicPaused = false;
    if (!this.unlocked || !this.ctx) return;
    if (this.musicTimerId === null) {
      this.startSequencer();
    }
  }

  public pauseMusic(): void {
    if (!this.musicPlaying) return;
    this.musicPaused = true;
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  public resumeMusic(): void {
    if (!this.musicPlaying) return;
    this.musicPaused = false;
    if (!this.unlocked || !this.ctx) return;
    if (this.musicTimerId === null) {
      this.startSequencer();
    }
  }

  public stopMusic(): void {
    this.musicPlaying = false;
    this.musicPaused = false;
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  private startSequencer(): void {
    if (!this.ctx || this.musicTimerId !== null) return;
    this.stepIndex = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;

    const stepDuration = 60 / 128 / 2; // 128 BPM eighth notes (~0.234s)

    this.musicTimerId = window.setInterval(() => {
      if (!this.ctx || !this.musicPlaying || this.musicPaused || !this.musicEnabled || this.sdkForceMuted) {
        if (this.ctx) {
          this.nextNoteTime = this.ctx.currentTime + 0.05;
        }
        return;
      }
      if (this.ctx.state === 'suspended') return;

      if (this.nextNoteTime < this.ctx.currentTime - 0.1) {
        this.nextNoteTime = this.ctx.currentTime + 0.04;
      }

      while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
        this.scheduleMusicStep(this.stepIndex, this.nextNoteTime, stepDuration);
        this.nextNoteTime += stepDuration;
        this.stepIndex = (this.stepIndex + 1) % 16;
      }
    }, 45);
  }

  private scheduleMusicStep(step: number, time: number, dur: number): void {
    if (!this.ctx || !this.musicGain) return;

    // 1. Driving synthwave sawtooth bass
    const bassFreq = this.midiToFreq(this.bassPattern[step]);
    const bassOsc = this.ctx.createOscillator();
    const bassFilter = this.ctx.createBiquadFilter();
    const bassEnv = this.ctx.createGain();

    bassOsc.type = 'sawtooth';
    bassOsc.frequency.setValueAtTime(bassFreq, time);

    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(520, time);
    bassFilter.frequency.exponentialRampToValueAtTime(160, time + dur * 0.9);
    bassFilter.Q.value = 3.5;

    bassEnv.gain.setValueAtTime(0.001, time);
    bassEnv.gain.linearRampToValueAtTime(0.42, time + 0.015);
    bassEnv.gain.exponentialRampToValueAtTime(0.001, time + dur * 0.92);

    bassOsc.connect(bassFilter);
    bassFilter.connect(bassEnv);
    bassEnv.connect(this.musicGain);

    bassOsc.start(time);
    bassOsc.stop(time + dur);

    // 2. Crisp cyber arpeggio pulse
    const arpFreq = this.midiToFreq(this.arpPattern[step]);
    const arpOsc = this.ctx.createOscillator();
    const arpEnv = this.ctx.createGain();

    arpOsc.type = 'triangle';
    arpOsc.frequency.setValueAtTime(arpFreq, time);

    arpEnv.gain.setValueAtTime(0.001, time);
    arpEnv.gain.linearRampToValueAtTime(step % 2 === 0 ? 0.16 : 0.1, time + 0.01);
    arpEnv.gain.exponentialRampToValueAtTime(0.001, time + dur * 0.75);

    arpOsc.connect(arpEnv);
    arpEnv.connect(this.musicGain);

    arpOsc.start(time);
    arpOsc.stop(time + dur * 0.8);

    // 3. Four-on-the-floor kick on beats 0, 2, 4, 6...
    if (step % 2 === 0) {
      const kickOsc = this.ctx.createOscillator();
      const kickEnv = this.ctx.createGain();
      kickOsc.type = 'sine';
      kickOsc.frequency.setValueAtTime(125, time);
      kickOsc.frequency.exponentialRampToValueAtTime(38, time + 0.12);

      kickEnv.gain.setValueAtTime(0.55, time);
      kickEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

      kickOsc.connect(kickEnv);
      kickEnv.connect(this.musicGain);
      kickOsc.start(time);
      kickOsc.stop(time + 0.17);
    }

    // 4. Snappy offbeat noise hat
    if (step % 2 === 1 && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const hatEnv = this.ctx.createGain();
      hatEnv.gain.setValueAtTime(0.09, time);
      hatEnv.gain.exponentialRampToValueAtTime(0.001, time + 0.06);

      src.connect(hp);
      hp.connect(hatEnv);
      hatEnv.connect(this.musicGain);
      src.start(time);
      src.stop(time + 0.07);
    }
  }

  private canPlaySfx(): boolean {
    return Boolean(this.unlocked && this.ctx && this.sfxGain && this.sfxEnabled && !this.sdkForceMuted);
  }

  public playButton(): void {
    this.unlock();
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.06);
    env.gain.setValueAtTime(0.22, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playLaneSwitch(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.055);
    env.gain.setValueAtTime(0.16, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playJump(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.16);
    env.gain.setValueAtTime(0.28, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playSlide(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    bp.Q.value = 1.8;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.28, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    src.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playCollectOrb(streak: number): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const pitchBoost = Math.min(12, streak % 12) * 35;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740 + pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(1180 + pitchBoost, now + 0.08);
    env.gain.setValueAtTime(0.22, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playPowerUp(kind: PowerUpKind): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes =
      kind === 'shield'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'magnet'
        ? [440, 554.37, 659.25, 880]
        : [587.33, 739.99, 880, 1174.66];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.22, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playMilestone(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.18, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  public playShieldBreak(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.25);
    env.gain.setValueAtTime(0.32, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playCollision(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);
    env.gain.setValueAtTime(0.45, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.38);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1200, now);
      lp.frequency.exponentialRampToValueAtTime(120, now + 0.28);
      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(0.35, now);
      nEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      src.connect(lp);
      lp.connect(nEnv);
      nEnv.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.32);
    }
  }

  public dispose(): void {
    this.stopMusic();
    this.unlocked = false;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
