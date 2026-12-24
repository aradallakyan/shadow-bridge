/**
 * '@platform' is resolved at build time (vite.config.ts) to exactly one of
 * src/platforms/<platform>/index.ts, so a bundle only ever contains one adapter.
 */
declare module '@platform' {
  import type { IPlatformAdapter } from '@/platforms/core/IPlatformAdapter';
  import type { PlatformConfig } from '@/platforms/core/PlatformConfig';
  export function createPlatformAdapter(config: PlatformConfig): IPlatformAdapter;
}
