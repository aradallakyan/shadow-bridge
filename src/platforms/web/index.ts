import { BaseAdapter } from '../core/BaseAdapter';
import type { IPlatformAdapter } from '../core/IPlatformAdapter';
import { capabilities } from '../core/PlatformCapabilities';
import type { PlatformConfig } from '../core/PlatformConfig';

/** Self-hosted web build: no SDK, no ads, progress in localStorage. */
export class WebAdapter extends BaseAdapter {
  readonly name = 'web' as const;
  constructor(config: PlatformConfig) {
    super(config);
    this.capabilities = capabilities({ fullscreen: true });
  }
}

export function createPlatformAdapter(config: PlatformConfig): IPlatformAdapter {
  return new WebAdapter(config);
}
