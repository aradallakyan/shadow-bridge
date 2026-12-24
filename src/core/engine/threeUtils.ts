import * as THREE from 'three';
import type { Mat3 } from '../puzzle/CubeOrientation';

/** Exact conversion of an integer orientation matrix (body -> world) into a quaternion. */
export function quaternionFromMat3(m: Mat3): THREE.Quaternion {
  const m4 = new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
  return new THREE.Quaternion().setFromRotationMatrix(m4);
}

/** Converts screen coordinates to a point on the y=0 plane using the given camera. Returns null if the ray misses. */
export function screenToBoard(x: number, y: number, canvas: HTMLCanvasElement, camera: THREE.Camera, planeY = 0): THREE.Vector3 | null {
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
  const hit = new THREE.Vector3();
  return ray.ray.intersectPlane(plane, hit) ? hit : null;
}

/** Rounds a board-plane point to the nearest grid cell. */
export function pointToCell(p: THREE.Vector3): { x: number; z: number } {
  return { x: Math.round(p.x), z: Math.round(p.z) };
}
