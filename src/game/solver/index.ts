import { solveLevel, type SolveOptions } from '@/core/game/GameLogic';
import { shadowBridgeLogic } from '../logic/ShadowBridgeLogic';
import type { SbLevel, SbState } from '../logic/types';

/** Deterministic A* solver over the real game rules. */
export function solveShadowBridge(level: SbLevel, from?: SbState, options?: SolveOptions) {
  return solveLevel(shadowBridgeLogic, level, from, options);
}
