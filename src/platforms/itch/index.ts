import { BaseAdapter } from '../core/BaseAdapter';
import type { IPlatformAdapter } from '../core/IPlatformAdapter';
import { capabilities } from '../core/PlatformCapabilities';
import type { PlatformConfig } from '../core/PlatformConfig';

/**
 * itch.io HTML5 upload (https://itch.io/docs/creators/html5): no SDK and no ads.
 * The page offers its own fullscreen button and click-to-play; the game must use
 * relative, case-correct paths, which the build validation checks.
 */
export class ItchAdapter extends BaseAdapter {
  readonly name = 'itch' as const;
  constructor(config: PlatformConfig) {
    super(config);
    this.capabilities = capabilities({ fullscreen: true });
  }
}

export function createPlatformAdapter(config: PlatformConfig): IPlatformAdapter {
  return new ItchAdapter(config);
}
