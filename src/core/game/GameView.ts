import type * as THREE from 'three';
import type { AudioManager } from '../audio/AudioManager';
import type { AnimationManager } from '../animation/AnimationManager';
import type { IsoCamera } from '../engine/Camera';
import type { Renderer } from '../engine/Renderer';
import type { ResourceManager } from '../engine/ResourceManager';
import type { SceneManager } from '../engine/SceneManager';
import type { SettingsStore } from '../storage/SettingsStore';

/** Everything a game's Three.js view needs from the shell. */
export interface ViewContext<A = unknown> {
  /** Asks the shell to perform a logical action (used by pointer-driven interactions). */
  requestAction(action: A): void;
  scene: THREE.Scene;
  sceneManager: SceneManager;
  camera: IsoCamera;
  renderer: Renderer;
  resources: ResourceManager;
  anim: AnimationManager;
  audio: AudioManager;
  settings: SettingsStore;
  /** Element overlaying the canvas, for game-specific DOM widgets. */
  overlay: HTMLElement;
}

/**
 * Rendering side of a game. Views are purely presentational: they receive
 * immutable logical states and the events produced by the rules, and animate
 * between them. They never decide game outcomes.
 */
export interface GameView<L, S, A, E> {
  /** (Re)builds the whole scene for a level. */
  build(level: L, state: S): void;
  /** Animates a successful action. Resolves when the board is settled. */
  animate(prev: S, next: S, action: A, events: E[]): Promise<void>;
  /** Animates a failed action (e.g. falling); the shell restores `prev` afterwards. */
  animateFailure(prev: S, action: A, events: E[]): Promise<void>;
  /** Shows a state immediately (undo / restart). */
  snap(state: S): void;
  /** Optional hint visualisation for the suggested action. */
  showHint?(state: S, action: A): void;
  /** Optional victory flourish; resolves when done. */
  animateVictory?(state: S): Promise<void>;
  /** Called every frame while playing. Return true to request a render (idle motion). */
  update(dt: number, time: number): boolean;
  /** Handles a tap/click on the board (screen coordinates). */
  onPointer?(x: number, y: number, state: S): void;
  dispose(): void;
}
