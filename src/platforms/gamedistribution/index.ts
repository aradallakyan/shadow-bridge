import type { IPlatformAdapter } from '../core/IPlatformAdapter';
import type { PlatformConfig } from '../core/PlatformConfig';
import { GameDistributionAdapter } from './GameDistributionAdapter';

export function createPlatformAdapter(config: PlatformConfig): IPlatformAdapter {
  return new GameDistributionAdapter(config);
}
