import * as THREE from 'three';

export interface SceneLighting {
  skyColor: number;
  groundColor: number;
  sunColor: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  fillColor: number;
  shadows: boolean;
}

/** Owns a THREE.Scene with the shared lighting rig and disposes everything in it. */
export class SceneManager {
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fill: THREE.DirectionalLight;

  constructor(lighting: SceneLighting) {
    this.hemi = new THREE.HemisphereLight(lighting.skyColor, lighting.groundColor, 0.9);
    this.sun = new THREE.DirectionalLight(lighting.sunColor, lighting.sunIntensity);
    this.sun.position.set(...lighting.sunPosition);
    this.sun.castShadow = lighting.shadows;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -14;
    cam.right = cam.top = 14;
    cam.near = 1;
    cam.far = 80;
    this.fill = new THREE.DirectionalLight(lighting.fillColor, 0.45);
    this.fill.position.set(-6, 4, -8);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill);
  }

  /** Re-centres the shadow camera so the board stays inside the shadow frustum. */
  focusShadows(center: THREE.Vector3, radius: number): void {
    const dir = this.sun.position.clone().sub(this.sun.target.position).normalize();
    if (dir.lengthSq() === 0) dir.set(0.4, 0.8, 0.45);
    this.sun.target.position.copy(center);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -radius;
    cam.right = cam.top = radius;
    cam.updateProjectionMatrix();
    this.sun.position.copy(center).addScaledVector(dir, 30);
  }

  dispose(): void {
    disposeObject3D(this.scene);
    this.scene.clear();
  }
}

/** Recursively disposes geometries, materials and textures of an object tree. */
export function disposeObject3D(root: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
    else if (mat) materials.add(mat);
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => {
    for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
    m.dispose();
  });
}
