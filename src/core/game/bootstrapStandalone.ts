import { createPlatformAdapter } from '@platform';
import type { GameDefinition } from '../engine/GameInterface';
import { AudioManager } from '../audio/AudioManager';
import { PlatformManager } from '@/platforms/core/PlatformManager';
import { currentPlatformConfig } from '@/platforms/core/PlatformConfig';
import { progressKey } from '../storage/ProgressManager';
import { SettingsStore, settingsKey } from '../storage/SettingsStore';
import { StorageManager } from '../storage/StorageManager';
import '../../styles/base.css';

/**
 * Boots a single game as a standalone application. The platform adapter is
 * chosen at build time ('@platform'), so no other platform's code is in the bundle.
 * The SDK is initialised before any save is read; the existing save keys are kept,
 * so players keep their progress.
 */
export async function bootstrapStandalone(definition: GameDefinition): Promise<void> {
  const container = document.getElementById('app') ?? document.body;
  const config = currentPlatformConfig();
  const platform = new PlatformManager(createPlatformAdapter(config), config);
  // SDKs are unusable until initialised, so loading is reported from here on
  await platform.initialize();
  platform.loadingProgress(10);

  const storage = new StorageManager(platform.createStorage([progressKey(definition.id), settingsKey(definition.id)]));
  const settings = new SettingsStore(storage, definition.id);
  const audio = new AudioManager(settings);
  platform.attachAudio(audio);
  platform.loadingProgress(60);

  const game = definition.create();
  await game.initialize({ container, audio, settings, storage, platform, standalone: true });
  platform.loadingProgress(100);
  await platform.loadingFinished();

  if (import.meta.env.DEV && platform.adapter.name === 'local') {
    const [{ mountDevSimulatorPanel }, { LocalAdapter }] = await Promise.all([
      import('@/platforms/local/DevSimulatorPanel'),
      import('@/platforms/local/LocalAdapter'),
    ]);
    if (platform.adapter instanceof LocalAdapter) mountDevSimulatorPanel(platform, platform.adapter);
  }
  window.addEventListener('beforeunload', () => {
    game.dispose();
    platform.dispose();
  });
}
