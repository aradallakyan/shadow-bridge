import { STORAGE_PREFIX, STORAGE_VERSION } from '../utils/Constants';
import { EventEmitter } from '../utils/EventEmitter';
import type { StorageManager } from './StorageManager';

export interface LevelProgress {
  completed: boolean;
  bestMoves: number | null;
  stars: 0 | 1 | 2 | 3;
  /** Analytics counters (never affect rating). */
  hintsUsed: number;
  undosUsed: number;
  /** Passed with a rewarded skip: the next level opens, but it does not count as completed. */
  skipped?: boolean;
}

export interface GameProgressData {
  version: 1;
  levels: Record<string, LevelProgress>;
  lastLevelId: string | null;
  tutorialCompleted: boolean;
}

const emptyProgress = (): GameProgressData => ({ version: 1, levels: {}, lastLevelId: null, tutorialCompleted: false });

function sanitize(raw: unknown): GameProgressData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GameProgressData>;
  if (r.version !== 1 || !r.levels || typeof r.levels !== 'object') return null;
  const data = emptyProgress();
  for (const [id, lp] of Object.entries(r.levels as Record<string, Partial<LevelProgress>>)) {
    if (!lp || typeof lp !== 'object') continue;
    const stars = typeof lp.stars === 'number' ? (Math.max(0, Math.min(3, Math.floor(lp.stars))) as 0 | 1 | 2 | 3) : 0;
    data.levels[id] = {
      completed: Boolean(lp.completed),
      bestMoves: typeof lp.bestMoves === 'number' && lp.bestMoves > 0 ? lp.bestMoves : null,
      stars,
      hintsUsed: typeof lp.hintsUsed === 'number' ? lp.hintsUsed : 0,
      undosUsed: typeof lp.undosUsed === 'number' ? lp.undosUsed : 0,
      ...(lp.skipped ? { skipped: true } : {}),
    };
  }
  data.lastLevelId = typeof r.lastLevelId === 'string' ? r.lastLevelId : null;
  data.tutorialCompleted = Boolean(r.tutorialCompleted);
  return data;
}

export function progressKey(gameId: string): string {
  return `${STORAGE_PREFIX}:${gameId}:${STORAGE_VERSION}`;
}

/**
 * Per-game progress. Each game owns an independent, versioned storage key.
 */
export class ProgressManager extends EventEmitter<{ change: GameProgressData }> {
  private data: GameProgressData;
  readonly key: string;
  private readonly open: Set<string>;

  constructor(
    private readonly storage: StorageManager,
    readonly gameId: string,
    private readonly levelOrder: readonly string[],
    /** Levels that never need unlocking (the first level of each difficulty tier). */
    alwaysUnlocked: readonly string[] = [],
  ) {
    super();
    this.open = new Set(alwaysUnlocked);
    this.key = progressKey(gameId);
    this.data = storage.read(this.key, sanitize) ?? emptyProgress();
  }

  get snapshot(): GameProgressData {
    return this.data;
  }

  getLevel(levelId: string): LevelProgress {
    return this.data.levels[levelId] ?? { completed: false, bestMoves: null, stars: 0, hintsUsed: 0, undosUsed: 0 };
  }

  isCompleted(levelId: string): boolean {
    return this.getLevel(levelId).completed;
  }

  /** A level is unlocked when it opens a tier, was already beaten, or the previous level is completed. */
  isUnlocked(levelId: string): boolean {
    const i = this.levelOrder.indexOf(levelId);
    if (i <= 0 || this.open.has(levelId) || this.isCompleted(levelId)) return true;
    const prev = this.getLevel(this.levelOrder[i - 1]);
    return prev.completed || Boolean(prev.skipped);
  }

  get completedCount(): number {
    return this.levelOrder.filter((id) => this.isCompleted(id)).length;
  }

  get totalStars(): number {
    return this.levelOrder.reduce((n, id) => n + this.getLevel(id).stars, 0);
  }

  get totalLevels(): number {
    return this.levelOrder.length;
  }

  get lastLevelId(): string | null {
    return this.data.lastLevelId;
  }

  /**
   * Level to continue with: the next incomplete level from where the player last was
   * (so someone working through the hard tier stays there), or the last level played.
   */
  get continueLevelId(): string {
    const n = this.levelOrder.length;
    const from = Math.max(0, this.data.lastLevelId ? this.levelOrder.indexOf(this.data.lastLevelId) : 0);
    for (let k = 0; k < n; k++) {
      const id = this.levelOrder[(from + k) % n];
      if (!this.isCompleted(id) && !this.getLevel(id).skipped && this.isUnlocked(id)) return id;
    }
    return this.data.lastLevelId ?? this.levelOrder[0];
  }

  nextLevelId(levelId: string): string | null {
    const i = this.levelOrder.indexOf(levelId);
    return i >= 0 && i < this.levelOrder.length - 1 ? this.levelOrder[i + 1] : null;
  }

  get tutorialCompleted(): boolean {
    return this.data.tutorialCompleted;
  }

  setLastLevel(levelId: string): void {
    if (this.data.lastLevelId === levelId) return;
    this.data = { ...this.data, lastLevelId: levelId };
    this.persist();
  }

  setTutorialCompleted(done: boolean): void {
    this.data = { ...this.data, tutorialCompleted: done };
    this.persist();
  }

  recordHint(levelId: string): void {
    this.update(levelId, (lp) => ({ ...lp, hintsUsed: lp.hintsUsed + 1 }));
  }

  recordUndo(levelId: string): void {
    this.update(levelId, (lp) => ({ ...lp, undosUsed: lp.undosUsed + 1 }));
  }

  /** Marks a level as skipped so the next one unlocks. */
  recordSkip(levelId: string): void {
    this.update(levelId, (lp) => ({ ...lp, skipped: true }));
  }

  /** Records a completion. The best rating and best move count are always preserved. */
  recordCompletion(levelId: string, moves: number, stars: 1 | 2 | 3): LevelProgress {
    return this.update(levelId, (lp) => ({
      ...lp,
      completed: true,
      bestMoves: lp.bestMoves === null ? moves : Math.min(lp.bestMoves, moves),
      stars: Math.max(lp.stars, stars) as 0 | 1 | 2 | 3,
    }));
  }

  reset(): void {
    this.data = emptyProgress();
    this.storage.remove(this.key);
    this.emit('change', this.data);
  }

  private update(levelId: string, fn: (lp: LevelProgress) => LevelProgress): LevelProgress {
    const next = fn(this.getLevel(levelId));
    this.data = { ...this.data, levels: { ...this.data.levels, [levelId]: next } };
    this.persist();
    return next;
  }

  private persist(): void {
    this.storage.write(this.key, this.data);
    this.emit('change', this.data);
  }
}
