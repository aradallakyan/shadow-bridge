import type { SettingsStore } from '../storage/SettingsStore';
import { SOUND_RECIPES, type SoundName } from './SoundEffects';

/**
 * Web Audio based sound manager. The AudioContext is created lazily on the
 * first user gesture (no autoplay). Music is a gentle generative pad so no
 * licensed assets are required.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private music: { nodes: AudioNode[]; timer: number } | null = null;
  private unlocked = false;
  private suspendedByAd = false;
  private disposed = false;
  private offSettings: (() => void) | null = null;
  private readonly onVisibility = (): void => this.applyVisibility();
  private readonly unlockHandler = (): void => void this.unlock();

  constructor(private readonly settings: SettingsStore) {
    this.offSettings = settings.on('change', () => this.applySettings());
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
      for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
        document.addEventListener(ev, this.unlockHandler, { passive: true });
      }
    }
  }

  /** Creates / resumes the context. Safe to call repeatedly. */
  async unlock(): Promise<void> {
    if (this.disposed) return;
    if (!this.ctx) {
      const Ctor = (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as
        | typeof AudioContext
        | undefined;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.master);
      this.musicGain.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applySettings();
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        /* ignore */
      }
    }
    this.unlocked = true;
    if (this.settings.current.musicEnabled) this.startMusic();
    if (typeof document !== 'undefined') {
      for (const ev of ['pointerdown', 'keydown', 'touchstart']) document.removeEventListener(ev, this.unlockHandler);
    }
  }

  play(name: SoundName): void {
    if (!this.unlocked || !this.ctx || !this.sfxGain || this.suspendedByAd) return;
    if (!this.settings.current.sfxEnabled) return;
    const recipe = SOUND_RECIPES[name];
    const t0 = this.ctx.currentTime;
    for (const tone of recipe.tones ?? []) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = tone.wave ?? 'sine';
      const start = t0 + (tone.start ?? 0);
      osc.frequency.setValueAtTime(tone.freq, start);
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, start + tone.duration);
      const gain = tone.gain ?? 0.2;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(gain, start + (tone.attack ?? 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);
      osc.connect(g).connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + tone.duration + 0.02);
    }
    for (const n of recipe.noise ?? []) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = n.lowpass ?? 1000;
      const g = this.ctx.createGain();
      const start = t0 + (n.start ?? 0);
      g.gain.setValueAtTime(n.gain ?? 0.1, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + n.duration);
      src.connect(filter).connect(g).connect(this.sfxGain);
      src.start(start);
      src.stop(start + n.duration + 0.02);
    }
  }

  /** Mutes everything (used during advertisements). */
  setAdMute(muted: boolean): void {
    this.suspendedByAd = muted;
    this.applySettings();
  }

  /** Pause music when the game is paused; sfx remain available for menus. */
  setPaused(paused: boolean): void {
    if (!this.musicGain || !this.ctx) return;
    const target = paused || !this.settings.current.musicEnabled ? 0 : this.settings.current.musicVolume;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
  }

  dispose(): void {
    this.disposed = true;
    this.offSettings?.();
    this.stopMusic();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
      for (const ev of ['pointerdown', 'keydown', 'touchstart']) document.removeEventListener(ev, this.unlockHandler);
    }
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private applySettings(): void {
    if (!this.ctx || !this.master || !this.sfxGain || !this.musicGain) return;
    const s = this.settings.current;
    const hidden = typeof document !== 'undefined' && document.hidden;
    this.master.gain.value = this.suspendedByAd || hidden ? 0 : 1;
    this.sfxGain.gain.value = s.sfxEnabled ? s.sfxVolume : 0;
    this.musicGain.gain.value = s.musicEnabled ? s.musicVolume : 0;
    if (s.musicEnabled && this.unlocked) this.startMusic();
    else if (!s.musicEnabled) this.stopMusic();
  }

  private applyVisibility(): void {
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend().catch(() => undefined);
    else if (this.unlocked) void this.ctx.resume().catch(() => undefined);
    this.applySettings();
  }

  private getNoiseBuffer(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    return buffer;
  }

  /** Slow evolving pad: two detuned sines through a lowpass, chord changes every 8 seconds. */
  private startMusic(): void {
    if (this.music || !this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(this.musicGain);
    const chords = [
      [130.81, 196.0, 246.94],
      [146.83, 220.0, 261.63],
      [110.0, 164.81, 196.0],
      [123.47, 174.61, 220.0],
    ];
    const oscs: OscillatorNode[] = [];
    const gains: GainNode[] = [];
    for (let i = 0; i < 3; i++) {
      for (const detune of [-4, 4]) {
        const o = ctx.createOscillator();
        o.type = i === 0 ? 'triangle' : 'sine';
        o.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = 0.06;
        o.connect(g).connect(filter);
        o.start();
        oscs.push(o);
        gains.push(g);
      }
    }
    let step = 0;
    const apply = (): void => {
      const chord = chords[step % chords.length];
      const t = ctx.currentTime;
      oscs.forEach((o, i) => o.frequency.setTargetAtTime(chord[Math.floor(i / 2)], t, 1.5));
      step++;
    };
    apply();
    const timer = window.setInterval(apply, 8000);
    this.music = { nodes: [...oscs, ...gains, filter], timer };
  }

  private stopMusic(): void {
    if (!this.music) return;
    window.clearInterval(this.music.timer);
    for (const n of this.music.nodes) {
      if (n instanceof OscillatorNode) {
        try {
          n.stop();
        } catch {
          /* already stopped */
        }
      }
      n.disconnect();
    }
    this.music = null;
  }
}
