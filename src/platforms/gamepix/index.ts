import type { IPlatformAdapter } from '../core/IPlatformAdapter';
import type { PlatformConfig } from '../core/PlatformConfig';
import { GamePixAdapter } from './GamePixAdapter';

export function createPlatformAdapter(config: PlatformConfig): IPlatformAdapter {
  return new GamePixAdapter(config);
}
