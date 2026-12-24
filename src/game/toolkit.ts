import type { GameToolkit } from '@/core/game/GameToolkit';
import { SB_CONFIG } from './config';
import levelsJson from './levels/levels.json';
import { shadowBridgeLogic } from './logic/ShadowBridgeLogic';
import type { SbAction, SbEvent, SbLevel, SbState } from './logic/types';

/** Node/editor-safe description of the game (no Three.js). */
export const shadowBridgeToolkit: GameToolkit<SbLevel, SbState, SbAction, SbEvent> = {
  id: SB_CONFIG.id,
  title: SB_CONFIG.title,
  idPrefix: SB_CONFIG.idPrefix,
  levelsPath: 'src/game/levels/levels.json',
  levels: levelsJson as SbLevel[],
  logic: shadowBridgeLogic,
  isTokenAllowed: (t) => /^(S|F|V|G|W|X|P[1-9])$/.test(t),
  requiredSingle: [
    { token: 'S', label: 'start' },
    { token: 'G', label: 'goal' },
  ],
  palette: [
    { token: 'F', label: 'Floor', color: '#5c4a66' },
    { token: 'V', label: 'Void', color: '#14102a' },
    { token: 'P1', label: 'Pillar 1', color: '#e8cfa0' },
    { token: 'P2', label: 'Pillar 2', color: '#d9b27c' },
    { token: 'P3', label: 'Pillar 3', color: '#c49a5e' },
    { token: 'P4', label: 'Pillar 4', color: '#a97f45' },
    { token: 'W', label: 'Wall', color: '#2b2238' },
    { token: 'S', label: 'Start', color: '#6f5b7d' },
    { token: 'G', label: 'Goal', color: '#fbbf24' },
    { token: 'X', label: 'Outside', color: '#000000' },
  ],
  emptyToken: 'X',
  actionLabels: { U: 'Up', D: 'Down', L: 'Left', R: 'Right', Q: 'Sun counter-clockwise', E: 'Sun clockwise' },
  levelDefaults: { sun: 'east' },
};
