export type Direction = 'north' | 'south' | 'east' | 'west';
export type Difficulty = 'tutorial' | 'easy' | 'medium' | 'hard' | 'expert';

export interface Vec2 {
  x: number;
  y: number;
}

/** Grid cell coordinate. x grows east (right), z grows south (down the screen). */
export interface Cell {
  x: number;
  z: number;
}

export type Listener<T> = (payload: T) => void;
export type Unsubscribe = () => void;

export interface Disposable {
  dispose(): void;
}
