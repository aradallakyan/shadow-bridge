import type { GameDefinition } from '@/core/engine/GameInterface';
import { SB_CONFIG } from './config';
import { SB_LEVELS, createShadowBridgeGame } from './ShadowBridgeGame';

export const definition: GameDefinition = {
  id: SB_CONFIG.id,
  title: SB_CONFIG.title,
  tagline: SB_CONFIG.tagline,
  accent: SB_CONFIG.accent,
  levels: SB_LEVELS,
  create: createShadowBridgeGame,
};

export { shadowBridgeLogic } from './logic/ShadowBridgeLogic';
export type { SbLevel, SbState, SbAction, SbEvent } from './logic/types';
