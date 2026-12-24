import * as THREE from 'three';

/** Small pooled particle burst (Points) for pickups and victory. */
export class ParticleBurst {
  private points: THREE.Points;
  private geometry: THREE.BufferGeometry;
  private material: THREE.PointsMaterial;
  private velocities: Float32Array;
  private life: Float32Array;
  private readonly max = 64;

  constructor(
    private readonly scene: THREE.Scene,
    color: number,
  ) {
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.max * 3), 3));
    this.velocities = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.material = new THREE.PointsMaterial({ color, size: 0.12, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  burst(origin: THREE.Vector3, count = 18, color?: number): void {
    if (color !== undefined) this.material.color.setHex(color);
    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
    let spawned = 0;
    for (let i = 0; i < this.max && spawned < count; i++) {
      if (this.life[i] > 0) continue;
      pos.setXYZ(i, origin.x, origin.y, origin.z);
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 2;
      this.velocities[i * 3] = Math.cos(a) * s;
      this.velocities[i * 3 + 1] = 2 + Math.random() * 2.5;
      this.velocities[i * 3 + 2] = Math.sin(a) * s;
      this.life[i] = 0.6 + Math.random() * 0.4;
      spawned++;
    }
    pos.needsUpdate = true;
    this.points.visible = true;
  }

  update(dt: number): void {
    if (!this.points.visible) return;
    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        pos.setXYZ(i, 0, -100, 0);
        continue;
      }
      this.life[i] -= dt;
      this.velocities[i * 3 + 1] -= 9 * dt;
      pos.setXYZ(i, pos.getX(i) + this.velocities[i * 3] * dt, pos.getY(i) + this.velocities[i * 3 + 1] * dt, pos.getZ(i) + this.velocities[i * 3 + 2] * dt);
      alive++;
    }
    pos.needsUpdate = true;
    if (alive === 0) this.points.visible = false;
  }

  dispose(): void {
    this.scene.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();
  }
}
