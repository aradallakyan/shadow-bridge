import type { Direction } from '../utils/Types';

/**
 * Exact integer representation of a cube's orientation.
 *
 * The cube has six permanent local faces identified by their local normal:
 *   0: +X   1: -X   2: +Y (top at rest)   3: -Y (bottom at rest)   4: +Z   5: -Z
 *
 * The orientation is a 3x3 integer rotation matrix (body -> world) stored as
 * a flat row-major array. Rolling multiplies by an exact 90 degree rotation,
 * so there is no floating point drift and states can be compared exactly.
 *
 * World axes: +X east, +Y up, +Z south (toward the camera).
 */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];
export type Vec3i = readonly [number, number, number];
export type FaceSlot = 'top' | 'bottom' | 'north' | 'south' | 'east' | 'west';

export const FACE_COUNT = 6;
export const FACE_NORMALS: readonly Vec3i[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export const SLOT_NORMALS: Record<FaceSlot, Vec3i> = {
  east: [1, 0, 0],
  west: [-1, 0, 0],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
  south: [0, 0, 1],
  north: [0, 0, -1],
};

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// Rolling north tips the cube over its north bottom edge: top face -> north.
// That is a rotation of -90deg about world X. Rolling east is -90deg about Z.
const ROLL_MATRICES: Record<Direction, Mat3> = {
  north: [1, 0, 0, 0, 0, 1, 0, -1, 0],
  south: [1, 0, 0, 0, 0, -1, 0, 1, 0],
  east: [0, 1, 0, -1, 0, 0, 0, 0, 1],
  west: [0, -1, 0, 1, 0, 0, 0, 0, 1],
};

export function mat3Multiply(a: Mat3, b: Mat3): Mat3 {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return out as unknown as Mat3;
}

export function mat3Apply(m: Mat3, v: Vec3i): Vec3i {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function mat3Transpose(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

const vecEq = (a: Vec3i, b: Vec3i): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

export class CubeOrientation {
  constructor(readonly matrix: Mat3 = IDENTITY) {}

  static identity(): CubeOrientation {
    return new CubeOrientation(IDENTITY);
  }

  /** Orientation after rolling one cell in `dir`. */
  roll(dir: Direction): CubeOrientation {
    return new CubeOrientation(mat3Multiply(ROLL_MATRICES[dir], this.matrix));
  }

  /** Local face index currently occupying a world slot. */
  faceAt(slot: FaceSlot): number {
    const local = mat3Apply(mat3Transpose(this.matrix), SLOT_NORMALS[slot]);
    for (let i = 0; i < FACE_COUNT; i++) if (vecEq(FACE_NORMALS[i], local)) return i;
    throw new Error('Invalid orientation matrix');
  }

  /** World slot in which a local face currently sits. */
  slotOf(face: number): FaceSlot {
    const world = mat3Apply(this.matrix, FACE_NORMALS[face]);
    for (const slot of Object.keys(SLOT_NORMALS) as FaceSlot[]) if (vecEq(SLOT_NORMALS[slot], world)) return slot;
    throw new Error('Invalid orientation matrix');
  }

  /** Transforms a local integer vector to world space. */
  toWorld(v: Vec3i): Vec3i {
    return mat3Apply(this.matrix, v);
  }

  equals(other: CubeOrientation): boolean {
    for (let i = 0; i < 9; i++) if (this.matrix[i] !== other.matrix[i]) return false;
    return true;
  }

  /** Compact canonical key (9 chars). */
  key(): string {
    return this.matrix.map((n) => (n === -1 ? 'n' : String(n))).join('');
  }

  static fromKey(key: string): CubeOrientation {
    return new CubeOrientation(key.split('').map((c) => (c === 'n' ? -1 : Number(c))) as unknown as Mat3);
  }
}

/** Converts a horizontal world vector into a grid direction (or null if vertical). */
export function worldVectorToDirection(v: Vec3i): Direction | null {
  if (v[0] === 1 && v[2] === 0) return 'east';
  if (v[0] === -1 && v[2] === 0) return 'west';
  if (v[2] === 1 && v[0] === 0) return 'south';
  if (v[2] === -1 && v[0] === 0) return 'north';
  return null;
}
