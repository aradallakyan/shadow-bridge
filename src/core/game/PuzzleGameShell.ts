import * as THREE from 'three';
import { AnimationManager } from '../animation/AnimationManager';
import { IsoCamera } from '../engine/Camera';
import type { GameContext, LevelSummary, PuzzleGame } from '../engine/GameInterface';
import { GameLoop } from '../engine/GameLoop';
import { Renderer, isWebGLAvailable } from '../engine/Renderer';
import { ResourceManager } from '../engine/ResourceManager';
import { SceneManager, type SceneLighting } from '../engine/SceneManager';
import { InputManager } from '../input/InputManager';
import type { KeyAction } from '../input/KeyboardManager';
import { HistoryManager } from '../puzzle/HistoryManager';
import type { BaseLevelDefinition } from '../puzzle/LevelValidator';
import { ProgressManager } from '../storage/ProgressManager';
import { DPad, type DPadExtraButton } from '../ui/DPad';
import { GameHUD } from '../ui/GameHUD';
import { LevelSelector } from '../ui/LevelSelector';
import { TIER_LABEL, tierEntryIds, tierOf } from '../puzzle/Tiers';
import { PauseMenu } from '../ui/PauseMenu';
import { SettingsModal } from '../ui/SettingsModal';
import { Toast } from '../ui/Toast';
import { Tutorial, type TutorialStep } from '../ui/Tutorial';
import { VictoryModal } from '../ui/VictoryModal';
import { WelcomeScreen } from '../ui/WelcomeScreen';
import { el } from '../ui/dom';
import type { Direction } from '../utils/Types';
import { encodeSolution, solveLevel, tokenizeSolution, type GameLogic, type SolverRequest, type SolverResponse } from './GameLogic';
import type { GameView, ViewContext } from './GameView';
import { computeStars } from './Rules';

export interface ShellConfig<L extends BaseLevelDefinition, S, A, E> {
  id: string;
  title: string;
  tagline: string;
  accent: string;
  /** Inline SVG logo for the welcome screen. */
  logo: string;
  levels: readonly L[];
  logic: GameLogic<L, S, A, E>;
  lighting: SceneLighting;
  tutorialSteps: TutorialStep[];
  createView(ctx: ViewContext<A>): GameView<L, S, A, E>;
  /** Maps a directional input to a game action for the current state (null = ignore). */
  directionToAction(dir: Direction, state: S, level: L): A | null;
  /** Optional human readable description of an action for hint toasts (defaults to letter names). */
  describeAction?(action: A): string;
  /**
   * Optional game-specific key handling, consulted before the shell's defaults.
   * Return an action to apply it, 'consumed' to swallow the key, or null for default handling.
   */
  keyToAction?(key: KeyAction, state: S): A | null | 'consumed';
  /** Extra on-screen buttons next to the d-pad (e.g. rotate sun, wait). */
  dpadExtras?(apply: (action: A) => void): DPadExtraButton[];
  /** Factory for the solver web worker (hint generation off the main thread). */
  createSolverWorker?(): Worker | null;
  /** Hint budget / monetization. */
  freeHintsPerLevel?: number;
}

type Screen = 'welcome' | 'levels' | 'playing';

/**
 * Shared playable shell. Owns rendering infrastructure, UI, input, history,
 * progress and platform hooks; a game plugs in its pure rules and its view.
 */
export class PuzzleGameShell<L extends BaseLevelDefinition, S, A, E> implements PuzzleGame {
  readonly id: string;
  private ctx!: GameContext;
  private root!: HTMLElement;
  private boardEl!: HTMLElement;
  private overlayEl!: HTMLElement;
  private renderer: Renderer | null = null;
  private sceneManager!: SceneManager;
  private camera!: IsoCamera;
  private resources!: ResourceManager;
  private anim!: AnimationManager;
  private loop!: GameLoop;
  private input!: InputManager;
  private view!: GameView<L, S, A, E>;
  private progress!: ProgressManager;
  private hud!: GameHUD;
  private welcome!: WelcomeScreen;
  private levelSelector!: LevelSelector;
  private pauseMenu!: PauseMenu;
  private victory!: VictoryModal;
  private settingsModal!: SettingsModal;
  private tutorial!: Tutorial;
  private dpad!: DPad;
  private toast!: Toast;
  private resizeObserver: ResizeObserver | null = null;
  private offSettings: (() => void) | null = null;
  private solverWorker: Worker | null = null;
  private solverRequestId = 0;
  private pendingHint: { id: number; resolve: (r: SolverResponse) => void } | null = null;

  private screen: Screen = 'welcome';
  private level: L | null = null;
  private history: HistoryManager<S> | null = null;
  /** Encoded actions applied in the current attempt (for hint requests). */
  private applied: string[] = [];
  private busy = false;
  private paused = false;
  private completed = false;
  private hintsThisLevel = 0;
  private disposed = false;
  /** An ad / platform pause currently freezes the game (see PauseManager.blocked). */
  private platformBlocked = false;
  private inputBeforeBlock = false;
  private offPause: (() => void) | null = null;
  private readonly onVisibility = (): void => {
    if (document.hidden && this.screen === 'playing' && !this.completed) this.pause();
  };

  constructor(private readonly config: ShellConfig<L, S, A, E>) {
    this.id = config.id;
  }

  get levelOrder(): string[] {
    return this.config.levels.map((l) => l.id);
  }

  // ------------------------------------------------------------------ lifecycle

  async initialize(context: GameContext): Promise<void> {
    this.ctx = context;
    const c = this.config;
    this.progress = new ProgressManager(context.storage, c.id, this.levelOrder, tierEntryIds(c.levels));

    this.root = el('div', { class: 'pd-game-root', 'data-game': c.id });
    this.root.style.setProperty('--accent', c.accent);
    this.boardEl = el('div', { class: 'pd-board' });
    this.overlayEl = el('div', { class: 'pd-overlay' });
    this.root.append(this.boardEl, this.overlayEl);
    context.container.appendChild(this.root);

    if (!isWebGLAvailable()) {
      this.root.appendChild(
        el('div', { class: 'pd-fallback' }, [
          el('div', {}, [
            el('h2', { text: 'WebGL is not available' }),
            el('p', { text: 'This game needs WebGL to draw its 3D board. Please enable hardware acceleration or try another browser.' }),
          ]),
        ]),
      );
      return;
    }

    this.renderer = new Renderer(this.boardEl, { quality: context.settings.current.quality });
    this.sceneManager = new SceneManager(c.lighting);
    this.camera = new IsoCamera();
    this.resources = new ResourceManager();
    this.anim = new AnimationManager();
    this.anim.reducedMotion = context.settings.current.reducedMotion;
    this.view = c.createView({
      requestAction: (action) => void this.performAction(action),
      scene: this.sceneManager.scene,
      sceneManager: this.sceneManager,
      camera: this.camera,
      renderer: this.renderer,
      resources: this.resources,
      anim: this.anim,
      audio: context.audio,
      settings: context.settings,
      overlay: this.overlayEl,
    });

    this.input = new InputManager(this.boardEl);
    this.input.on('move', (dir) => this.handleDirection(dir));
    this.input.on('action', (a) => this.handleKeyAction(a));
    this.input.on('tap', (p) => {
      if (this.screen === 'playing' && !this.busy && this.history) this.view.onPointer?.(p.x, p.y, this.history.current);
    });

    this.buildUi();
    this.applySettingsClasses();
    this.offSettings = context.settings.on('change', () => {
      this.anim.reducedMotion = context.settings.current.reducedMotion;
      this.applySettingsClasses();
      this.refreshHud();
    });

    this.loop = new GameLoop((dt) => this.update(dt));
    this.resizeObserver = new ResizeObserver(() => this.resize(this.boardEl.clientWidth, this.boardEl.clientHeight));
    this.resizeObserver.observe(this.boardEl);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.offPause = context.platform.pause.onChange(() => this.applyPlatformPause());
    this.solverWorker = c.createSolverWorker?.() ?? null;
    if (this.solverWorker) {
      this.solverWorker.onmessage = (e: MessageEvent<SolverResponse>) => {
        if (this.pendingHint && e.data.id === this.pendingHint.id) {
          this.pendingHint.resolve(e.data);
          this.pendingHint = null;
        }
      };
      this.solverWorker.onerror = () => {
        this.pendingHint?.resolve({ id: this.pendingHint.id, status: 'error', solution: '', expanded: 0, durationMs: 0 });
        this.pendingHint = null;
      };
    }
    this.showScreen('welcome');
    this.loop.start();
  }

  private buildUi(): void {
    const c = this.config;
    const home = this.ctx.onExit ? () => this.exitToHub() : undefined;
    this.welcome = new WelcomeScreen(this.root, { title: c.title, tagline: c.tagline, accent: c.accent, logo: c.logo }, this.progress, {
      onPlay: () => this.beginPlay(this.levelOrder[0]),
      onContinue: () => this.beginPlay(this.progress.continueLevelId),
      onLevels: () => this.showScreen('levels'),
      onTutorial: () => this.showTutorialSteps(),
      onSettings: () => this.settingsModal.show(),
      onHome: home,
    });
    this.levelSelector = new LevelSelector(this.root, this.levelSummaries(), this.progress, (id) => this.beginPlay(id), () => this.showScreen('welcome'), c.title);
    this.hud = new GameHUD(
      this.root,
      {
        onUndo: () => this.undo(),
        onRestart: () => this.requestRestart(),
        onHint: () => void this.hint(),
        onPause: () => this.pause(),
        onToggleSound: () => this.ctx.settings.toggle('sfxEnabled'),
        onHome: () => (home ? this.exitToHub() : this.showScreen('welcome')),
      },
      true,
    );
    this.pauseMenu = new PauseMenu(this.root, {
      onResume: () => this.resume(),
      onRestart: () => {
        this.resume();
        this.requestRestart();
      },
      onSkip: this.ctx.platform.ads.rewardedAvailable ? () => void this.skipLevel() : undefined,
      onLevels: () => {
        this.pauseMenu.hide();
        this.paused = false;
        this.showScreen('levels');
      },
      onSettings: () => this.settingsModal.show(),
      onTutorial: () => {
        this.pauseMenu.hide();
        this.paused = false;
        this.showTutorialSteps(() => this.resumeAfterTutorial());
      },
      onHome: home,
    });
    this.victory = new VictoryModal(this.root, {
      onNext: () => void this.nextLevel(),
      onReplay: () => {
        this.victory.hide();
        this.requestRestart();
      },
      onLevels: () => {
        this.victory.hide();
        this.showScreen('levels');
      },
      onStar: () => this.ctx.audio.play('star'),
    });
    this.settingsModal = new SettingsModal(this.root, this.ctx.settings, {
      onResetProgress: () => {
        this.progress.reset();
        this.welcome.refresh();
        this.levelSelector.refresh();
        this.toast.show('Progress reset');
      },
    });
    this.tutorial = new Tutorial(this.root);
    this.dpad = new DPad(this.root, (d) => this.input.pressDirection(d));
    if (c.dpadExtras) this.dpad.setExtras(c.dpadExtras((a) => void this.performAction(a)));
    this.toast = new Toast(this.root);
  }

  private levelSummaries(): LevelSummary[] {
    return this.config.levels.map((l, index) => ({ id: l.id, index, name: l.name, difficulty: l.difficulty }));
  }

  private applySettingsClasses(): void {
    const s = this.ctx.settings.current;
    this.root.classList.toggle('pd-reduced-motion', s.reducedMotion);
    this.root.classList.toggle('pd-high-contrast', s.highContrast);
    this.dpad.setVisible(s.showDpad && this.screen === 'playing');
  }

  // ------------------------------------------------------------------ screens

  private showScreen(screen: Screen): void {
    this.screen = screen;
    this.welcome.setVisible(screen === 'welcome');
    this.levelSelector.setVisible(screen === 'levels');
    this.hud.setVisible(screen === 'playing');
    this.dpad.setVisible(screen === 'playing' && this.ctx.settings.current.showDpad);
    this.boardEl.classList.toggle('is-hidden', screen !== 'playing');
    this.input.enabled = screen === 'playing';
    if (screen !== 'playing') this.tutorial.hide();
    this.syncPlaying();
    this.renderer?.requestRender();
  }

  /**
   * Reports "in active play" to the platform (LifecycleService sends gameplayStart /
   * gameplayStop only on real changes) and mirrors the pause menu as USER_PAUSE.
   */
  private syncPlaying(): void {
    const { pause, lifecycle } = this.ctx.platform;
    if (this.paused && this.screen === 'playing') pause.add('USER_PAUSE');
    else pause.remove('USER_PAUSE');
    lifecycle.setPlaying(this.screen === 'playing' && !this.paused && !this.completed);
  }

  /** Freezes input, animations and music while an ad or the platform pauses the game; restores afterwards. */
  private applyPlatformPause(): void {
    const blocked = this.ctx.platform.pause.blocked;
    if (blocked === this.platformBlocked || !this.renderer) return;
    this.platformBlocked = blocked;
    if (blocked) {
      this.inputBeforeBlock = this.input.enabled;
      this.input.enabled = false;
      this.anim.pauseAll();
      this.ctx.audio.setPaused(true);
    } else {
      this.input.enabled = this.inputBeforeBlock && this.screen === 'playing' && !this.paused && !this.completed;
      if (!this.paused) {
        this.anim.resumeAll();
        this.ctx.audio.setPaused(false);
      }
      this.renderer.requestRender();
    }
  }

  private beginPlay(levelId: string): void {
    if (!this.progress.isUnlocked(levelId)) return;
    void this.ctx.audio.unlock();
    this.ctx.audio.play('click');
    const first = !this.progress.tutorialCompleted;
    this.startLevel(levelId);
    if (first) {
      this.input.enabled = false;
      this.showTutorialSteps(() => {
        this.progress.setTutorialCompleted(true);
        this.resumeAfterTutorial();
      });
    }
  }

  private showTutorialSteps(onDone?: () => void): void {
    this.input.enabled = false;
    this.tutorial.showSteps(this.config.tutorialSteps, () => {
      if (onDone) onDone();
      else this.input.enabled = this.screen === 'playing';
    });
  }

  private resumeAfterTutorial(): void {
    this.input.enabled = this.screen === 'playing';
    if (this.level?.tutorial?.enabled && this.screen === 'playing') this.tutorial.showMessage(this.level.tutorial.message);
  }

  private exitToHub(): void {
    this.ctx.platform.lifecycle.setPlaying(false);
    this.ctx.onExit?.();
  }

  // ------------------------------------------------------------------ PuzzleGame API

  startLevel(levelId: string): void {
    const level = this.config.levels.find((l) => l.id === levelId);
    if (!level || !this.renderer) return;
    this.anim.killAll();
    this.level = level;
    this.completed = false;
    this.paused = false;
    this.busy = false;
    this.hintsThisLevel = 0;
    this.applied = [];
    const state = this.config.logic.createInitialState(level);
    this.history = new HistoryManager<S>(state);
    this.progress.setLastLevel(levelId);
    this.view.build(level, state);
    this.sceneManager.focusShadows(this.camera.target, Math.max(level.grid[0].length, level.grid.length) * 0.9 + 2);
    this.victory.hide();
    this.pauseMenu.hide();
    this.showScreen('playing');
    this.input.setBusy(false);
    this.input.clearBuffer();
    this.refreshHud();
    this.renderer.requestRender();
    this.ctx.platform.ads.noteLevelStarted();
    this.syncPlaying();
    this.ctx.platform.analytics.track('level_started', { level: level.id });
    if (level.tutorial?.enabled && this.progress.tutorialCompleted) this.tutorial.showMessage(level.tutorial.message);
    else this.tutorial.hide();
    // CSS-driven fade in (restart the animation by re-adding the class).
    this.boardEl.classList.remove('is-entering');
    void this.boardEl.offsetWidth;
    this.boardEl.classList.add('is-entering');
  }

  restartLevel(): void {
    if (!this.level || !this.history) return;
    this.ctx.audio.play('restart');
    this.ctx.platform.analytics.track('level_restarted', { level: this.level.id });
    const state = this.config.logic.createInitialState(this.level);
    this.history.reset(state);
    this.applied = [];
    this.completed = false;
    this.busy = false;
    this.anim.killAll();
    this.view.snap(state);
    this.input.setBusy(false);
    this.input.clearBuffer();
    this.victory.hide();
    this.refreshHud();
    this.renderer?.requestRender();
  }

  /**
   * Restart asked for from a button. A restart after the player already moved is a break, so a
   * midgame ad may run first (AdService decides; most of the time it does not).
   */
  private requestRestart(): void {
    if (!this.level || !this.history) return;
    if (this.history.length <= 1 && !this.completed) {
      this.restartLevel();
      return;
    }
    void this.ctx.platform.ads.showMidgameAd(() => {
      if (!this.disposed && this.screen === 'playing') this.restartLevel();
    });
  }

  /** Skips the current level for a rewarded ad. The skip is granted only for a fully watched ad. */
  private async skipLevel(): Promise<void> {
    const level = this.level;
    const ads = this.ctx.platform.ads;
    if (!level || this.completed || ads.busy) return;
    this.resume();
    await ads.showRewardedAd(
      () => {
        if (this.disposed) return;
        this.progress.recordSkip(level.id);
        this.ctx.platform.analytics.track('reward_granted', { reward: 'skip', level: level.id });
        const next = this.progress.nextLevelId(level.id);
        if (next) this.startLevel(next);
        else this.showScreen('levels');
      },
      (result) => {
        if (this.disposed || result === 'rewarded') return;
        const why: Record<string, string> = {
          cancelled: 'Ad closed early - level not skipped',
          unavailable: 'No ad available right now - try a hint instead',
          error: 'The ad could not be shown - level not skipped',
        };
        this.toast.show(why[result] ?? why.error);
      },
    );
  }

  undo(): void {
    if (!this.history || this.busy || this.completed || this.paused) return;
    const prev = this.history.undo();
    if (!prev) return;
    this.applied.pop();
    this.ctx.audio.play('undo');
    if (this.level) {
      this.progress.recordUndo(this.level.id);
      this.ctx.platform.analytics.track('undo_used', { level: this.level.id });
    }
    this.anim.killAll();
    this.view.snap(prev);
    this.input.setBusy(false);
    this.refreshHud();
    this.renderer?.requestRender();
  }

  pause(): void {
    if (this.screen !== 'playing' || this.paused || this.completed) return;
    this.paused = true;
    this.input.enabled = false;
    this.anim.pauseAll();
    this.ctx.audio.setPaused(true);
    this.syncPlaying();
    this.pauseMenu.show();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.pauseMenu.hide();
    const blocked = this.ctx.platform.pause.blocked;
    this.input.enabled = this.screen === 'playing' && !blocked;
    if (blocked) this.inputBeforeBlock = this.screen === 'playing';
    else {
      this.anim.resumeAll();
      this.ctx.audio.setPaused(false);
    }
    this.syncPlaying();
    this.renderer?.requestRender();
  }

  update(dt: number): void {
    if (!this.renderer || this.screen !== 'playing') return;
    const time = performance.now() / 1000;
    const needs = this.view.update(dt, time);
    if (needs || this.busy) this.renderer.requestRender();
    this.renderer.render(this.sceneManager.scene, this.camera.camera);
  }

  resize(width: number, height: number): void {
    if (!this.renderer || width === 0 || height === 0) return;
    this.renderer.resize();
    this.camera.setAspect(width, height);
    if (this.level) this.camera.fitBoard(this.level.grid[0].length, this.level.grid.length);
    this.renderer.requestRender();
    this.renderer.render(this.sceneManager.scene, this.camera.camera, true);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.offPause?.();
    this.resizeObserver?.disconnect();
    this.offSettings?.();
    this.loop?.stop();
    this.input?.dispose();
    this.anim?.dispose();
    this.solverWorker?.terminate();
    this.pendingHint = null;
    this.view?.dispose();
    this.resources?.dispose();
    this.sceneManager?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    for (const ui of [this.hud, this.welcome, this.levelSelector, this.pauseMenu, this.victory, this.settingsModal, this.tutorial, this.dpad, this.toast]) {
      ui?.dispose();
    }
    this.progress?.removeAll();
    this.root?.remove();
  }

  // ------------------------------------------------------------------ gameplay

  private handleDirection(dir: Direction): void {
    if (!this.history || this.screen !== 'playing' || this.paused || this.completed) {
      this.input.setBusy(false);
      return;
    }
    const action = this.config.directionToAction(dir, this.history.current, this.level!);
    if (action === null) {
      this.input.setBusy(false);
      return;
    }
    void this.performAction(action);
  }

  private handleKeyAction(key: KeyAction): void {
    if (this.screen !== 'playing') return;
    if (this.config.keyToAction && this.history && !this.paused && !this.completed && !this.busy) {
      const custom = this.config.keyToAction(key, this.history.current);
      if (custom === 'consumed') return;
      if (custom !== null) {
        void this.performAction(custom);
        return;
      }
    }
    switch (key) {
      case 'undo':
        this.undo();
        return;
      case 'restart':
        if (!this.paused) this.restartLevel();
        return;
      case 'hint':
        void this.hint();
        return;
      case 'pause':
        if (this.paused) this.resume();
        else this.pause();
        return;
      case 'confirm':
        return;
      default:
        return;
    }
  }

  /** Applies a logical action, animates it and commits it to history. */
  async performAction(action: A): Promise<void> {
    if (!this.level || !this.history || this.busy || this.paused || this.completed || this.screen !== 'playing') {
      this.input.setBusy(false);
      return;
    }
    this.tutorial.hide();
    const prev = this.history.current;
    const outcome = this.config.logic.applyAction(this.level, prev, action);
    if (outcome.kind === 'blocked') {
      this.input.setBusy(false);
      return;
    }
    this.busy = true;
    this.input.setBusy(true);
    if (outcome.kind === 'failed') {
      await this.view.animateFailure(prev, action, outcome.events);
      if (this.disposed) return;
      this.view.snap(prev);
      this.busy = false;
      this.input.clearBuffer();
      this.input.setBusy(false);
      this.renderer?.requestRender();
      return;
    }
    this.history.push(outcome.state);
    this.applied.push(this.config.logic.encodeAction(action));
    this.refreshHud();
    await this.view.animate(prev, outcome.state, action, outcome.events);
    if (this.disposed) return;
    this.busy = false;
    if (this.config.logic.isVictory(this.level, outcome.state)) {
      this.input.clearBuffer();
      await this.onVictory(outcome.state);
    } else {
      this.input.setBusy(false);
    }
    this.renderer?.requestRender();
  }

  private async onVictory(state: S): Promise<void> {
    if (!this.level) return;
    this.completed = true;
    this.input.enabled = false;
    this.ctx.audio.play('victory');
    this.syncPlaying();
    this.ctx.platform.lifecycle.happyMoment();
    const moves = this.history!.length - 1;
    const target = this.level.optimalMoves ?? this.level.targetMoves ?? moves;
    const stars = computeStars(moves, target);
    const before = this.progress.getLevel(this.level.id);
    const after = this.progress.recordCompletion(this.level.id, moves, stars);
    this.ctx.platform.lifecycle.reportProgress((this.progress.completedCount / this.progress.totalLevels) * 100);
    this.ctx.platform.ads.noteLevelCompleted();
    this.ctx.platform.analytics.track('level_completed', { level: this.level.id, moves, stars });
    if (this.view.animateVictory) await this.view.animateVictory(state);
    if (this.disposed) return;
    this.victory.present(
      {
        levelName: this.level.name,
        moves,
        bestMoves: after.bestMoves ?? moves,
        targetMoves: target,
        stars,
        isNewBest: before.bestMoves === null || moves < before.bestMoves,
        hasNext: this.progress.nextLevelId(this.level.id) !== null,
      },
      this.ctx.settings.current.reducedMotion,
    );
  }

  private async nextLevel(): Promise<void> {
    if (!this.level) return;
    const next = this.progress.nextLevelId(this.level.id);
    this.victory.hide();
    if (!next) {
      this.showScreen('levels');
      return;
    }
    // Natural break: AdService decides whether an interstitial may run here (never mid-puzzle,
    // never in the first levels or the tutorial, cooldown and level spacing enforced).
    const completedLevelIndex = this.progress.completedCount - 1;
    await this.ctx.platform.ads.maybeShowInterstitial({ completedLevelIndex, tutorialActive: !this.progress.tutorialCompleted });
    if (this.disposed) return;
    this.startLevel(next);
  }

  private async hint(): Promise<void> {
    if (!this.level || !this.history || this.busy || this.paused || this.completed) return;
    const free = this.config.freeHintsPerLevel ?? 2;
    // Extra hints beyond the free ones cost a rewarded ad where the platform offers them.
    // The hint is granted ONLY when the SDK confirmed a completed ad. Undo / restart stay free.
    const ads = this.ctx.platform.ads;
    if (this.hintsThisLevel >= free && ads.rewardedAvailable) {
      if (ads.busy) return;
      const result = await ads.showRewarded();
      if (this.disposed) return;
      if (result !== 'rewarded') {
        const why: Record<string, string> = {
          cancelled: 'Ad closed early - no hint this time',
          unavailable: 'No ad available right now - try undo or restart',
          error: 'The ad could not be shown - no hint this time',
        };
        this.toast.show(why[result] ?? why.error);
        return;
      }
      this.ctx.platform.analytics.track('reward_granted', { reward: 'hint', level: this.level?.id ?? '' });
      if (this.completed || !this.history) return;
    }
    this.hud.setHintBusy(true);
    const response = await this.requestSolution();
    this.hud.setHintBusy(false);
    if (this.disposed || this.completed || !this.history) return;
    if (response.status === 'solved') {
      const code = tokenizeSolution(response.solution)[0];
      if (!code) return;
      const action = this.config.logic.decodeAction(code);
      this.hintsThisLevel++;
      this.progress.recordHint(this.level.id);
      this.ctx.platform.analytics.track('hint_used', { level: this.level.id });
      this.view.showHint?.(this.history.current, action);
      this.renderer?.requestRender();
      this.toast.show(`Hint: ${this.describeAction(action)} (${tokenizeSolution(response.solution).length} moves to go)`);
    } else if (response.status === 'unsolvable') {
      this.toast.show('No way out from here - try undo or restart');
    } else {
      this.toast.show('This one is too deep for a quick hint. Try undo or restart.');
    }
  }

  private describeAction(action: A): string {
    if (this.config.describeAction) return this.config.describeAction(action);
    const code = this.config.logic.encodeAction(action);
    const names: Record<string, string> = { U: 'move up', D: 'move down', L: 'move left', R: 'move right', W: 'wait', Q: 'rotate sun left', E: 'rotate sun right' };
    return names[code] ?? code;
  }

  private requestSolution(): Promise<SolverResponse> {
    const id = ++this.solverRequestId;
    const req: SolverRequest<L> = { id, level: this.level!, applied: encodeSolution(this.applied, (c) => c as string) };
    if (this.solverWorker) {
      return new Promise<SolverResponse>((resolve) => {
        this.pendingHint = { id, resolve };
        this.solverWorker!.postMessage(req);
        window.setTimeout(() => {
          if (this.pendingHint?.id === id) {
            this.pendingHint = null;
            resolve({ id, status: 'budget', solution: '', expanded: 0, durationMs: 0 });
          }
        }, 8000);
      });
    }
    // Fallback: synchronous solve on the main thread with a small budget.
    const res = solveLevel(this.config.logic, this.level!, this.history!.current, { maxNodes: 60_000 });
    return Promise.resolve({
      id,
      status: res.status,
      solution: encodeSolution(res.path, this.config.logic.encodeAction),
      expanded: res.stats.expanded,
      durationMs: res.stats.durationMs,
    });
  }

  private refreshHud(): void {
    if (!this.level || !this.history) return;
    const index = this.levelOrder.indexOf(this.level.id);
    const tier = tierOf(this.level.difficulty);
    const inTier = this.config.levels.filter((l) => tierOf(l.difficulty) === tier).findIndex((l) => l.id === this.level!.id);
    const lp = this.progress.getLevel(this.level.id);
    this.hud.update({
      levelIndex: index,
      levelLabel: `${TIER_LABEL[tier]} ${inTier + 1}`,
      levelName: this.level.name,
      moves: this.history.length - 1,
      bestMoves: lp.bestMoves,
      targetMoves: this.level.optimalMoves ?? this.level.targetMoves ?? null,
      canUndo: this.history.canUndo && !this.completed,
      soundOn: this.ctx.settings.current.sfxEnabled,
    });
  }

  /** Exposed for tests / editor playtest. */
  get currentState(): S | null {
    return this.history?.current ?? null;
  }
  get currentLevel(): L | null {
    return this.level;
  }
  get moveCount(): number {
    return this.history ? this.history.length - 1 : 0;
  }
  get isCompleted(): boolean {
    return this.completed;
  }
  get three(): { scene: THREE.Scene; camera: THREE.Camera } | null {
    return this.renderer ? { scene: this.sceneManager.scene, camera: this.camera.camera } : null;
  }
}
