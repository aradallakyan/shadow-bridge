/**
 * Original procedural sound effects synthesised with the Web Audio API.
 * Every effect is a tiny recipe (oscillators + envelopes + optional noise)
 * so no audio files are shipped.
 */
export type SoundName =
  | 'hover'
  | 'click'
  | 'roll'
  | 'pickup'
  | 'place'
  | 'button'
  | 'door'
  | 'rotate'
  | 'gravity'
  | 'transfer'
  | 'fall'
  | 'undo'
  | 'restart'
  | 'victory'
  | 'star'
  | 'error'
  | 'ghost';

export type Wave = OscillatorType;

export interface Tone {
  freq: number;
  /** Optional glide target frequency. */
  to?: number;
  wave?: Wave;
  start?: number;
  duration: number;
  gain?: number;
  attack?: number;
}

export interface Noise {
  start?: number;
  duration: number;
  gain?: number;
  lowpass?: number;
}

export interface SoundRecipe {
  tones?: Tone[];
  noise?: Noise[];
}

export const SOUND_RECIPES: Record<SoundName, SoundRecipe> = {
  hover: { tones: [{ freq: 880, wave: 'sine', duration: 0.05, gain: 0.08 }] },
  click: { tones: [{ freq: 620, to: 920, wave: 'triangle', duration: 0.08, gain: 0.25 }] },
  roll: {
    tones: [{ freq: 180, to: 120, wave: 'triangle', duration: 0.12, gain: 0.35 }],
    noise: [{ duration: 0.08, gain: 0.08, lowpass: 900 }],
  },
  pickup: {
    tones: [
      { freq: 660, wave: 'sine', duration: 0.1, gain: 0.25 },
      { freq: 990, wave: 'sine', start: 0.07, duration: 0.14, gain: 0.25 },
    ],
  },
  place: {
    tones: [
      { freq: 330, to: 260, wave: 'triangle', duration: 0.16, gain: 0.4 },
      { freq: 520, wave: 'sine', start: 0.05, duration: 0.1, gain: 0.15 },
    ],
    noise: [{ duration: 0.06, gain: 0.12, lowpass: 1200 }],
  },
  button: { tones: [{ freq: 440, to: 330, wave: 'square', duration: 0.1, gain: 0.15 }] },
  door: {
    tones: [{ freq: 220, to: 440, wave: 'sawtooth', duration: 0.35, gain: 0.12 }],
    noise: [{ duration: 0.3, gain: 0.06, lowpass: 600 }],
  },
  rotate: {
    tones: [
      { freq: 523, wave: 'sine', duration: 0.12, gain: 0.2 },
      { freq: 784, wave: 'sine', start: 0.1, duration: 0.2, gain: 0.18 },
    ],
  },
  gravity: {
    tones: [{ freq: 90, to: 60, wave: 'sawtooth', duration: 0.4, gain: 0.2 }],
    noise: [{ duration: 0.35, gain: 0.1, lowpass: 400 }],
  },
  transfer: {
    tones: [
      { freq: 440, to: 880, wave: 'sine', duration: 0.25, gain: 0.2 },
      { freq: 1320, wave: 'sine', start: 0.2, duration: 0.12, gain: 0.12 },
    ],
  },
  fall: { tones: [{ freq: 500, to: 60, wave: 'sawtooth', duration: 0.55, gain: 0.2 }] },
  undo: { tones: [{ freq: 700, to: 420, wave: 'triangle', duration: 0.14, gain: 0.2 }] },
  restart: {
    tones: [
      { freq: 420, wave: 'triangle', duration: 0.08, gain: 0.2 },
      { freq: 560, wave: 'triangle', start: 0.08, duration: 0.1, gain: 0.2 },
    ],
  },
  victory: {
    tones: [
      { freq: 523.25, wave: 'triangle', duration: 0.18, gain: 0.25 },
      { freq: 659.25, wave: 'triangle', start: 0.15, duration: 0.18, gain: 0.25 },
      { freq: 783.99, wave: 'triangle', start: 0.3, duration: 0.18, gain: 0.25 },
      { freq: 1046.5, wave: 'triangle', start: 0.45, duration: 0.5, gain: 0.3 },
    ],
  },
  star: {
    tones: [
      { freq: 1318.5, wave: 'sine', duration: 0.12, gain: 0.2 },
      { freq: 1760, wave: 'sine', start: 0.06, duration: 0.25, gain: 0.18 },
    ],
  },
  error: { tones: [{ freq: 200, to: 150, wave: 'square', duration: 0.15, gain: 0.12 }] },
  ghost: { tones: [{ freq: 300, to: 360, wave: 'sine', duration: 0.18, gain: 0.1 }] },
};
