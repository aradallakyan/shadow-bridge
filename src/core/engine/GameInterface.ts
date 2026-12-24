import type { AudioManager } from '../audio/AudioManager';
import type { PlatformManager } from '@/platforms/core/PlatformManager';
import type { SettingsStore } from '../storage/SettingsStore';
import type { StorageManager } from '../storage/StorageManager';
import type { BaseLevelDefinition } from '../puzzle/LevelValidator';
import type { Difficulty } from '../utils/Types';

/** Services injected into a game by the hub or by the standalone bootstrap. */
export interface GameContext {
  /** Element the game renders into (canvas + DOM overlays). */
  container: HTMLElement;
  audio: AudioManager;
  settings: SettingsStore;
  storage: StorageManager;
  /** Platform services (lifecycle, ads, pause, analytics); the game never talks to an SDK directly. */
  platform: PlatformManager;
  /** True when the game runs as a standalone build (no hub menu). */
  standalone: boolean;
  /** Invoked when the player asks to leave the game. Undefined in standalone builds. */
  onExit?: () => void;
}

/** Shared contract implemented by every game. */
export interface PuzzleGame {
  readonly id: string;
  initialize(context: GameContext): Promise<void>;
  startLevel(levelId: string): void;
  restartLevel(): void;
  undo(): void;
  pause(): void;
  resume(): void;
  update(deltaTime: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

/** Static description a game module exports for the hub, editor and tools. */
export interface GameDefinition<L extends BaseLevelDefinition = BaseLevelDefinition> {
  id: string;
  title: string;
  tagline: string;
  accent: string;
  levels: readonly L[];
  /** Factory for the playable game instance. */
  create(): PuzzleGame;
}

export interface LevelSummary {
  id: string;
  index: number;
  name: string;
  difficulty: Difficulty;
}
