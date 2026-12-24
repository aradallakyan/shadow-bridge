import type { Cell } from '../utils/Types';

export const cellKey = (c: Cell): string => `${c.x},${c.z}`;
export const cellEquals = (a: Cell, b: Cell): boolean => a.x === b.x && a.z === b.z;
export const manhattan = (a: Cell, b: Cell): number => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
export const isAdjacent = (a: Cell, b: Cell): boolean => manhattan(a, b) === 1;
export const parseCellKey = (key: string): Cell => {
  const [x, z] = key.split(',').map(Number);
  return { x, z };
};
