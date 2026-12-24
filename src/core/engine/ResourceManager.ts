import * as THREE from 'three';

/**
 * Tracks shared geometries / materials / textures created by a game so they
 * can be disposed in one call when the game is unmounted.
 */
export class ResourceManager {
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materials = new Map<string, THREE.Material>();
  private textures: THREE.Texture[] = [];

  geometry<T extends THREE.BufferGeometry>(key: string, create: () => T): T {
    let g = this.geometries.get(key) as T | undefined;
    if (!g) {
      g = create();
      this.geometries.set(key, g);
    }
    return g;
  }

  material<T extends THREE.Material>(key: string, create: () => T): T {
    let m = this.materials.get(key) as T | undefined;
    if (!m) {
      m = create();
      this.materials.set(key, m);
    }
    return m;
  }

  track<T extends THREE.Texture>(texture: T): T {
    this.textures.push(texture);
    return texture;
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.geometries.clear();
    this.materials.clear();
    this.textures = [];
  }
}

/** Rounded box geometry built from a standard box with bevelled look via subdivided edges. */
export function createBeveledBox(width: number, height: number, depth: number, radius: number, segments = 2): THREE.BufferGeometry {
  // Procedural rounded box: scale a subdivided sphere-like box.
  const geo = new THREE.BoxGeometry(width, height, depth, segments, segments, segments);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = width / 2 - radius;
  const hh = height / 2 - radius;
  const hd = depth / 2 - radius;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.set(THREE.MathUtils.clamp(v.x, -hw, hw), THREE.MathUtils.clamp(v.y, -hh, hh), THREE.MathUtils.clamp(v.z, -hd, hd));
    v.sub(c).normalize().multiplyScalar(radius).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
