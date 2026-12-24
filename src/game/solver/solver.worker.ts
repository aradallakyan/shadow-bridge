import { handleSolverRequest, type SolverRequest } from '@/core/game/GameLogic';
import { shadowBridgeLogic } from '../logic/ShadowBridgeLogic';
import type { SbLevel } from '../logic/types';

self.onmessage = (e: MessageEvent<SolverRequest<SbLevel>>) => {
  (self as unknown as Worker).postMessage(handleSolverRequest(shadowBridgeLogic, e.data));
};
