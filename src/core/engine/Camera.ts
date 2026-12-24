import * as THREE from 'three';

/**
 * Orthographic 3/4 view camera that frames a grid board.
 * The default yaw of 0 keeps world north pointing straight up the screen so
 * arrow keys / swipes map 1:1 to visible board directions.
 */
export class IsoCamera {
  readonly camera: THREE.OrthographicCamera;
  private viewSize = 8;
  private aspect = 1;
  readonly target = new THREE.Vector3();
  /** Yaw in radians around Y. 0 = looking north; a small yaw adds depth while keeping "up" ≈ north. */
  yaw = 0.42;
  /** Pitch in radians above the horizon. */
  pitch = 0.82;
  distance = 40;
  private boardSize = { width: 1, depth: 1 };
  private padding = 0.9;

  constructor() {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    this.updateProjection();
    this.updatePosition();
  }

  setAspect(width: number, height: number): void {
    this.aspect = width / Math.max(1, height);
    this.fitBoard(this.boardSize.width, this.boardSize.depth, this.padding);
  }

  /** Fits a board of width x depth cells (1 unit each) in both landscape and portrait. */
  fitBoard(width: number, depth: number, padding = 0.9): void {
    this.boardSize = { width, depth };
    this.padding = padding;
    this.target.set((width - 1) / 2, 0, (depth - 1) / 2);
    this.updatePosition();
    // Project the board's bounding box into camera space to get exact extents.
    const corners: THREE.Vector3[] = [];
    for (const x of [-0.6, width - 0.4]) for (const y of [-0.8, 1.6]) for (const z of [-0.6, depth - 0.4]) corners.push(new THREE.Vector3(x, y, z));
    const view = this.camera.matrixWorldInverse;
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const c of corners) {
      c.applyMatrix4(view);
      minX = Math.min(minX, c.x);
      maxX = Math.max(maxX, c.x);
      minY = Math.min(minY, c.y);
      maxY = Math.max(maxY, c.y);
    }
    const halfW = (maxX - minX) / 2 + padding;
    const halfH = (maxY - minY) / 2 + padding;
    // Leave room for the HUD at the top and controls at the bottom.
    // Portrait screens need extra vertical room for the HUD and on-screen controls.
    const uiFactor = this.aspect < 1 ? 1.45 : 1.22;
    this.viewSize = Math.max(halfH * uiFactor, halfW / this.aspect);
    this.updateProjection();
  }

  private updateProjection(): void {
    const c = this.camera;
    c.left = -this.viewSize * this.aspect;
    c.right = this.viewSize * this.aspect;
    c.top = this.viewSize;
    c.bottom = -this.viewSize;
    c.updateProjectionMatrix();
  }

  private updatePosition(): void {
    const x = Math.sin(this.yaw) * Math.cos(this.pitch);
    const z = Math.cos(this.yaw) * Math.cos(this.pitch);
    const y = Math.sin(this.pitch);
    this.camera.position.set(this.target.x + x * this.distance, this.target.y + y * this.distance, this.target.z + z * this.distance);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
  }
}
