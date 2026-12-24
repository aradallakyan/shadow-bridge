export const STORAGE_PREFIX = 'puzzle-dimensions';
export const STORAGE_VERSION = 'v1';

export const COLORS = {
  bgDark: '#0B1020',
  bgSecondary: '#151D35',
  textPrimary: '#F8FAFC',
  textSecondary: '#A6B1CC',
} as const;

/** Animation durations in seconds (spec: rolling 180-260ms, etc.). */
export const DURATIONS = {
  roll: 0.22,
  button: 0.15,
  levelTransition: 0.5,
  fall: 0.55,
  victory: 1.1,
} as const;

export const MAX_PIXEL_RATIO = 2;
export const INPUT_BUFFER_SIZE = 1;
export const TILE_SIZE = 1;
