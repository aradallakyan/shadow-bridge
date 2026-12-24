import type { IPlatformAdapter } from '../core/IPlatformAdapter';
import type { PlatformConfig } from '../core/PlatformConfig';
import { CrazyGamesAdapter } from './CrazyGamesAdapter';

export function createPlatformAdapter(config: PlatformConfig): IPlatformAdapter {
  return new CrazyGamesAdapter(config);
}
