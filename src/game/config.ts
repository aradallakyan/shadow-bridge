import type { SceneLighting } from '@/core/engine/SceneManager';

export const SB_CONFIG = {
  id: 'shadow-bridge',
  title: 'Shadow Bridge',
  tagline: 'Walk where the light cannot reach.',
  accent: '#FBBF24',
  idPrefix: 'sb-',
  lighting: {
    skyColor: 0xffc9a0,
    groundColor: 0x2a1b3d,
    sunColor: 0xffd27a,
    sunIntensity: 2.6,
    sunPosition: [12, 7.5, 0],
    fillColor: 0x7c6cf0,
    shadows: true,
  } as SceneLighting,
  colors: {
    floor: 0x74607f,
    floorSide: 0x4a3a5c,
    start: 0x87728f,
    goal: 0xfbbf24,
    goalRing: 0xffe08a,
    wall: 0x3a2f48,
    pillar: 0xd9b27c,
    pillarTrim: 0xc49a5e,
    shadow: 0x312e81,
    shadowRim: 0x818cf8,
    shadowGlow: 0x4f46e5,
    voidFrame: 0xfbbf24,
    cube: 0xfdf4e7,
    sun: 0xffc247,
    sunHalo: 0xff9a4a,
    base: 0x4a3a5c,
    floater: 0xb08d63,
  },
  logo: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="sbSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbbf24"/><stop offset="1" stop-color="#f97316"/></linearGradient>
      <linearGradient id="sbShade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4338ca"/><stop offset="1" stop-color="#312e81"/></linearGradient>
    </defs>
    <circle cx="92" cy="26" r="14" fill="url(#sbSky)"/>
    <path d="M20 84 60 104l40-20V72L60 92 20 72z" fill="#3b2f4a"/>
    <path d="M20 72 60 92l40-20-40-20z" fill="#6f5b7d"/>
    <path d="M30 67 60 82l24-12-30-15z" fill="url(#sbShade)" opacity=".9"/>
    <path d="M78 30h14v34l-7 3-7-3z" fill="#d9b27c"/>
    <path d="M85 30 92 27l7 3-7 3z" fill="#efd9a8"/>
    <path d="M40 46h14v14H40z" fill="#fdf4e7"/>
    <path d="M40 46 47 42l7 4-7 4z" fill="#fff9ef"/>
  </svg>`,
} as const;
