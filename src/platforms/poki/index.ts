import type { IPlatformAdapter } from '../core/IPlatformAdapter';
import type { PlatformConfig } from '../core/PlatformConfig';
import { PokiAdapter } from './PokiAdapter';

export function createPlatformAdapter(config: PlatformConfig): IPlatformAdapter {
  return new PokiAdapter(config);
}
