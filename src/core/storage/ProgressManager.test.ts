import { beforeEach, describe, expect, it } from 'vitest';
import { computeStars } from '../game/Rules';
import { ProgressManager, progressKey } from './ProgressManager';
import { MemoryStorageAdapter, StorageManager } from './StorageManager';

const order = ['l1', 'l2', 'l3'];

describe('ProgressManager', () => {
  let adapter: MemoryStorageAdapter;
  let storage: StorageManager;
  beforeEach(() => {
    adapter = new MemoryStorageAdapter();
    storage = new StorageManager(adapter);
  });

  it('uses an independent versioned key per game', () => {
    expect(progressKey('cube-architect')).toBe('puzzle-dimensions:cube-architect:v1');
    expect(progressKey('echo-cube')).not.toBe(progressKey('cube-architect'));
  });

  it('unlocks levels sequentially and persists completions', () => {
    const p = new ProgressManager(storage, 'g', order);
    expect(p.isUnlocked('l1')).toBe(true);
    expect(p.isUnlocked('l2')).toBe(false);
    p.recordCompletion('l1', 10, 2);
    expect(p.isUnlocked('l2')).toBe(true);
    const reloaded = new ProgressManager(storage, 'g', order);
    expect(reloaded.getLevel('l1')).toMatchObject({ completed: true, bestMoves: 10, stars: 2 });
    expect(reloaded.continueLevelId).toBe('l2');
  });

  it('opens the first level of every tier and continues where the player last was', () => {
    const p = new ProgressManager(storage, 'g', ['e1', 'e2', 'm1', 'm2', 'h1'], ['e1', 'm1', 'h1']);
    expect(p.isUnlocked('m1')).toBe(true);
    expect(p.isUnlocked('h1')).toBe(true);
    expect(p.isUnlocked('e2')).toBe(false);
    expect(p.isUnlocked('m2')).toBe(false);
    p.setLastLevel('m1');
    p.recordCompletion('m1', 5, 3);
    expect(p.isUnlocked('m2')).toBe(true);
    expect(p.continueLevelId).toBe('m2');
  });

  it('a skipped level unlocks the next one without counting as completed', () => {
    const p = new ProgressManager(storage, 'g', order);
    p.recordSkip('l1');
    expect(p.isUnlocked('l2')).toBe(true);
    expect(p.isCompleted('l1')).toBe(false);
    expect(p.completedCount).toBe(0);
    expect(new ProgressManager(storage, 'g', order).isUnlocked('l2')).toBe(true);
  });

  it('keeps the best rating and lowest move count', () => {
    const p = new ProgressManager(storage, 'g', order);
    p.recordCompletion('l1', 8, 3);
    p.recordCompletion('l1', 20, 1);
    expect(p.getLevel('l1')).toMatchObject({ bestMoves: 8, stars: 3 });
    expect(p.totalStars).toBe(3);
  });

  it('survives corrupted storage', () => {
    adapter.setItem(progressKey('g'), '{not json');
    const p = new ProgressManager(storage, 'g', order);
    expect(p.completedCount).toBe(0);
    adapter.setItem(progressKey('g'), JSON.stringify({ version: 1, levels: { l1: { stars: 99, bestMoves: -4, completed: 'yes' } } }));
    const q = new ProgressManager(storage, 'g', order);
    expect(q.getLevel('l1')).toMatchObject({ completed: true, stars: 3, bestMoves: null });
  });

  it('tracks hints and undos separately from rating', () => {
    const p = new ProgressManager(storage, 'g', order);
    p.recordHint('l1');
    p.recordUndo('l1');
    p.recordUndo('l1');
    expect(p.getLevel('l1')).toMatchObject({ hintsUsed: 1, undosUsed: 2, stars: 0 });
  });

  it('reset clears everything', () => {
    const p = new ProgressManager(storage, 'g', order);
    p.recordCompletion('l1', 1, 3);
    p.reset();
    expect(p.completedCount).toBe(0);
    expect(adapter.getItem(progressKey('g'))).toBeNull();
  });
});

describe('star rating', () => {
  it('awards 3/2/1 stars by move count', () => {
    expect(computeStars(6, 6)).toBe(3);
    expect(computeStars(9, 6)).toBe(2);
    expect(computeStars(10, 6)).toBe(1);
    expect(computeStars(5, 6)).toBe(3);
  });
});
