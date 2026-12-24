import type { GameToolkit } from '../../src/core/game/GameToolkit';

/**
 * Toolkits are loaded dynamically so the validator keeps working while a
 * game is still under construction. Paths are relative to this file.
 */
export const TOOLKIT_PATHS: Record<string, string> = {
  'shadow-bridge': '../../src/game/toolkit.ts',
};

export async function loadToolkits(filter?: string): Promise<GameToolkit[]> {
  const out: GameToolkit[] = [];
  for (const [id, path] of Object.entries(TOOLKIT_PATHS)) {
    if (filter && filter !== id) continue;
    try {
      const mod = (await import(path)) as Record<string, unknown>;
      const kit = Object.values(mod).find((v) => v && typeof v === 'object' && (v as GameToolkit).logic && (v as GameToolkit).levels) as GameToolkit | undefined;
      if (kit) out.push(kit);
      else console.warn(`[registry] ${id}: toolkit module has no toolkit export`);
    } catch (err) {
      console.warn(`[registry] ${id}: toolkit not available (${(err as Error).message.split('\n')[0]})`);
    }
  }
  return out;
}
