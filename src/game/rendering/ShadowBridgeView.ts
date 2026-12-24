import * as THREE from 'three';
import type { GameView, ViewContext } from '@/core/game/GameView';
import { createBeveledBox } from '@/core/engine/ResourceManager';
import { ParticleBurst } from '@/core/engine/ParticleBurst';
import { disposeObject3D } from '@/core/engine/SceneManager';
import { pointToCell, quaternionFromMat3, screenToBoard } from '@/core/engine/threeUtils';
import { CubeOrientation } from '@/core/puzzle/CubeOrientation';
import { DIRECTION_DELTA, directionFromDelta } from '@/core/puzzle/Directions';
import { DURATIONS } from '@/core/utils/Constants';
import type { Cell, Direction } from '@/core/utils/Types';
import { SB_CONFIG } from '../config';
import { isRotation, rotateSun } from '../logic/ShadowBridgeLogic';
import { isShadowed, parseSbLevel, type ParsedSbLevel } from '../logic/parseLevel';
import type { SbAction, SbEvent, SbLevel, SbRotation, SbState } from '../logic/types';
import { SunCompass } from './SunCompass';

const C = SB_CONFIG.colors;
/** Visual height of one pillar block. One block = one shadowed cell. */
const BLOCK = 0.5;
/** Sun elevation chosen so the real cast shadow of an n-block pillar is roughly n cells long. */
const SUN_ELEVATION = Math.atan(0.56);
const SUN_DISTANCE = 30;
/** Azimuth of the light for each logical direction the sun shines FROM (x = cos, z = sin). */
const SUN_THETA: Record<Direction, number> = { east: 0, south: Math.PI / 2, west: Math.PI, north: -Math.PI / 2 };
const CUBE_Y = 0.46;

interface ShadowTile {
  cell: Cell;
  group: THREE.Group;
}

interface FloaterData {
  phase: number;
  r: number;
  h: number;
  speed: number;
  spin: number;
}

/**
 * Three.js presentation of Shadow Bridge. Purely presentational: it draws the
 * logical shadow grid as explicit indigo tiles, moves the real directional
 * light with the logical sun and rolls the cube; it never decides outcomes.
 */
export class ShadowBridgeView implements GameView<SbLevel, SbState, SbAction, SbEvent> {
  private board = new THREE.Group();
  private cube = new THREE.Group();
  private cubeBody: THREE.Mesh;
  private cubeMaterial: THREE.MeshStandardMaterial;
  private orient = CubeOrientation.identity();
  private parsed: ParsedSbLevel | null = null;
  private shadowTiles: ShadowTile[] = [];
  private goalMaterial: THREE.MeshStandardMaterial;
  private goalRing: THREE.Mesh | null = null;
  private hintArrow: THREE.Mesh;
  private particles: ParticleBurst;
  private compass: SunCompass;
  private floaters: THREE.Mesh[] = [];

  // Sun rig (the visible sun disc + halo); the light itself belongs to the scene manager.
  private sunGroup = new THREE.Group();
  private sunHalo: THREE.Sprite;
  private sunDisc: THREE.Mesh;
  /** Continuous azimuth of the light; tweened by GSAP on rotation. */
  private sunTheta = SUN_THETA.east;
  private readonly flare = { v: 0 };
  private readonly sunBaseColor: THREE.Color;
  private readonly sunFlareColor = new THREE.Color(0xff8c42);
  private readonly sunBaseIntensity: number;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpVec = new THREE.Vector3();
  private readonly lightTarget = new THREE.Vector3();
  private orbitRadius = 4;
  /** Soft warm fill from the camera side so faces never go black when the sun is behind the board. */
  private readonly cameraFill = new THREE.DirectionalLight(0xffd9b8, 0.75);

  constructor(private readonly ctx: ViewContext<SbAction>) {
    const r = ctx.resources;
    const bodyGeo = r.geometry('sb-cube', () => createBeveledBox(0.92, 0.92, 0.92, 0.1, 3));
    this.cubeMaterial = r.material('sb-cube', () => new THREE.MeshStandardMaterial({ color: C.cube, roughness: 0.42, metalness: 0.04 }));
    this.cubeBody = new THREE.Mesh(bodyGeo, this.cubeMaterial);
    this.cubeBody.castShadow = true;
    this.cubeBody.receiveShadow = true;
    this.cube.add(this.cubeBody);

    this.goalMaterial = new THREE.MeshStandardMaterial({ color: C.goal, emissive: C.goal, emissiveIntensity: 0.6, roughness: 0.35 });

    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.35);
    arrowShape.lineTo(0.3, -0.1);
    arrowShape.lineTo(0.12, -0.1);
    arrowShape.lineTo(0.12, -0.35);
    arrowShape.lineTo(-0.12, -0.35);
    arrowShape.lineTo(-0.12, -0.1);
    arrowShape.lineTo(-0.3, -0.1);
    arrowShape.closePath();
    this.hintArrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    this.hintArrow.rotation.x = -Math.PI / 2;
    this.hintArrow.position.y = 0.04;
    this.hintArrow.visible = false;

    this.particles = new ParticleBurst(ctx.scene, C.goal);
    this.compass = new SunCompass(ctx.overlay, SB_CONFIG.accent, (rot) => ctx.requestAction(rot));

    // Visible sun: a bright disc with an additive halo sprite.
    this.sunDisc = new THREE.Mesh(
      r.geometry('sb-sun', () => new THREE.SphereGeometry(0.36, 24, 18)),
      r.material('sb-sun', () => new THREE.MeshBasicMaterial({ color: C.sun })),
    );
    this.sunHalo = new THREE.Sprite(
      r.material('sb-halo', () => new THREE.SpriteMaterial({ map: this.haloTexture(), color: C.sunHalo, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })),
    );
    this.sunHalo.scale.setScalar(2.6);
    this.sunGroup.add(this.sunHalo, this.sunDisc);

    const light = ctx.sceneManager.sun;
    this.sunBaseColor = light.color.clone();
    this.sunBaseIntensity = light.intensity;

    this.cameraFill.position.set(2, 7, 10);
    ctx.scene.add(this.board, this.cube, this.hintArrow, this.sunGroup, this.cameraFill, this.cameraFill.target);
    this.buildFloaters();
  }

  // ------------------------------------------------------------------ build

  build(level: SbLevel, state: SbState): void {
    this.parsed = parseSbLevel(level);
    this.clearBoard();
    const r = this.ctx.resources;
    const p = this.parsed;
    const tileGeo = r.geometry('sb-tile', () => createBeveledBox(0.96, 0.5, 0.96, 0.07, 2));
    const wallGeo = r.geometry('sb-wall', () => createBeveledBox(0.9, 0.72, 0.9, 0.08, 2));
    const frameGeo = r.geometry('sb-frame', () => new THREE.RingGeometry(0.34, 0.42, 4));
    const ringGeo = r.geometry('sb-goal-ring', () => new THREE.TorusGeometry(0.34, 0.045, 10, 36));
    const mats = {
      floor: r.material('sb-floor', () => new THREE.MeshStandardMaterial({ color: C.floor, roughness: 0.82 })),
      start: r.material('sb-start', () => new THREE.MeshStandardMaterial({ color: C.start, roughness: 0.78 })),
      wall: r.material('sb-wall', () => new THREE.MeshStandardMaterial({ color: C.wall, roughness: 0.95 })),
      frame: r.material('sb-frame', () => new THREE.MeshBasicMaterial({ color: C.voidFrame, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })),
      ring: r.material('sb-goal-ring', () => new THREE.MeshStandardMaterial({ color: C.goalRing, emissive: C.goal, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.3 })),
    };

    for (const { cell, value } of p.grid.entries()) {
      let mesh: THREE.Mesh;
      switch (value.type) {
        case 'S':
          mesh = new THREE.Mesh(tileGeo, mats.start);
          break;
        case 'F':
          mesh = new THREE.Mesh(tileGeo, mats.floor);
          break;
        case 'G': {
          mesh = new THREE.Mesh(tileGeo, this.goalMaterial);
          const ring = new THREE.Mesh(ringGeo, mats.ring);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(cell.x, 0.5, cell.z);
          ring.castShadow = true;
          this.goalRing = ring;
          this.board.add(ring);
          break;
        }
        case 'W': {
          mesh = new THREE.Mesh(tileGeo, mats.floor);
          const wall = new THREE.Mesh(wallGeo, mats.wall);
          wall.position.set(cell.x, 0.36, cell.z);
          // Walls block movement but cast no logical shadow, so they cast none here either.
          wall.castShadow = false;
          wall.receiveShadow = true;
          this.board.add(wall);
          break;
        }
        case 'P':
          mesh = new THREE.Mesh(tileGeo, mats.floor);
          this.board.add(this.buildPillar(cell, value.height));
          break;
        case 'V': {
          const frame = new THREE.Mesh(frameGeo, mats.frame);
          frame.rotation.x = -Math.PI / 2;
          frame.rotation.z = Math.PI / 4;
          frame.position.set(cell.x, -0.03, cell.z);
          this.board.add(frame);
          const tile = this.buildShadowTile();
          tile.position.set(cell.x, 0, cell.z);
          this.board.add(tile);
          this.shadowTiles.push({ cell, group: tile });
          continue;
        }
        default:
          continue;
      }
      mesh.position.set(cell.x, -0.25, cell.z);
      mesh.receiveShadow = true;
      this.board.add(mesh);
    }

    // Floating island silhouette: two stacked stone slabs under the board.
    const base = new THREE.Mesh(
      r.geometry(`sb-base-${p.width}x${p.height}`, () => createBeveledBox(p.width + 0.4, 0.5, p.height + 0.4, 0.2, 1)),
      r.material('sb-base', () => new THREE.MeshStandardMaterial({ color: C.base, roughness: 1, transparent: true, opacity: 0.8 })),
    );
    base.position.set((p.width - 1) / 2, -0.85, (p.height - 1) / 2);
    const under = new THREE.Mesh(
      r.geometry(`sb-under-${p.width}x${p.height}`, () => createBeveledBox(Math.max(1, p.width - 0.8), 0.6, Math.max(1, p.height - 0.8), 0.25, 1)),
      r.material('sb-under', () => new THREE.MeshStandardMaterial({ color: C.base, roughness: 1, transparent: true, opacity: 0.45 })),
    );
    under.position.set((p.width - 1) / 2, -1.5, (p.height - 1) / 2);
    this.board.add(base, under);

    this.orbitRadius = Math.max(p.width, p.height) / 2 + 1.3;
    this.lightTarget.set((p.width - 1) / 2, 0, (p.height - 1) / 2);
    this.cameraFill.target.position.copy(this.lightTarget);
    this.cameraFill.position.set(this.lightTarget.x + 2, 7, this.lightTarget.z + 10);
    this.ctx.camera.fitBoard(p.width, p.height);
    this.orient = CubeOrientation.identity();
    this.sunTheta = SUN_THETA[state.sun];
    this.compass.update(state.sun, false);
    this.snap(state);
  }

  private buildPillar(cell: Cell, height: number): THREE.Group {
    const r = this.ctx.resources;
    const group = new THREE.Group();
    const stone = r.material('sb-pillar', () => new THREE.MeshStandardMaterial({ color: C.pillar, roughness: 0.85 }));
    const trim = r.material('sb-pillar-trim', () => new THREE.MeshStandardMaterial({ color: C.pillarTrim, roughness: 0.9 }));
    const plinth = new THREE.Mesh(r.geometry('sb-plinth', () => createBeveledBox(0.78, 0.12, 0.78, 0.04, 1)), trim);
    plinth.position.y = 0.06;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);
    const wide = r.geometry('sb-drum-a', () => createBeveledBox(0.62, BLOCK, 0.62, 0.06, 2));
    const narrow = r.geometry('sb-drum-b', () => createBeveledBox(0.56, BLOCK, 0.56, 0.06, 2));
    for (let i = 0; i < height; i++) {
      const drum = new THREE.Mesh(i % 2 === 0 ? wide : narrow, stone);
      drum.position.y = 0.12 + BLOCK * (i + 0.5);
      drum.castShadow = true;
      drum.receiveShadow = true;
      group.add(drum);
    }
    const capital = new THREE.Mesh(r.geometry('sb-capital', () => createBeveledBox(0.7, 0.08, 0.7, 0.03, 1)), trim);
    capital.position.y = 0.12 + BLOCK * height + 0.04;
    capital.castShadow = true;
    group.add(capital);
    group.position.set(cell.x, 0, cell.z);
    return group;
  }

  /** Explicit, colour independent marker for a walkable shadow: an indigo slab with a bright rim and hatch. */
  private buildShadowTile(): THREE.Group {
    const r = this.ctx.resources;
    const group = new THREE.Group();
    const slab = new THREE.Mesh(
      r.geometry('sb-shadow-slab', () => createBeveledBox(0.9, 0.1, 0.9, 0.03, 1)),
      r.material('sb-shadow-slab', () => new THREE.MeshStandardMaterial({ color: C.shadow, emissive: C.shadowGlow, emissiveIntensity: 0.3, roughness: 0.6, transparent: true, opacity: 0.92 })),
    );
    slab.position.y = -0.06;
    slab.receiveShadow = true;
    const top = new THREE.Mesh(
      r.geometry('sb-shadow-top', () => new THREE.PlaneGeometry(0.9, 0.9)),
      r.material('sb-shadow-top', () => new THREE.MeshBasicMaterial({ map: this.rimTexture(), transparent: true, depthWrite: false })),
    );
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.002;
    top.renderOrder = 1;
    group.add(slab, top);
    return group;
  }

  private rimTexture(): THREE.Texture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    const inset = 5;
    const rr = (x: number, y: number, w: number, h: number, rad: number): void => {
      g.beginPath();
      g.moveTo(x + rad, y);
      g.arcTo(x + w, y, x + w, y + h, rad);
      g.arcTo(x + w, y + h, x, y + h, rad);
      g.arcTo(x, y + h, x, y, rad);
      g.arcTo(x, y, x + w, y, rad);
      g.closePath();
    };
    g.clearRect(0, 0, size, size);
    rr(inset, inset, size - inset * 2, size - inset * 2, 14);
    g.fillStyle = 'rgba(55, 48, 163, 0.55)';
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(165, 180, 252, 0.22)';
    g.lineWidth = 2;
    for (let i = -size; i < size * 2; i += 14) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + size, size);
      g.stroke();
    }
    g.restore();
    rr(inset, inset, size - inset * 2, size - inset * 2, 14);
    g.strokeStyle = 'rgba(129, 140, 248, 0.95)';
    g.lineWidth = 5;
    g.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return this.ctx.resources.track(tex);
  }

  private haloTexture(): THREE.Texture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    const grad = g.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,220,150,0.55)');
    grad.addColorStop(1, 'rgba(255,160,60,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.ctx.resources.track(tex);
  }

  private buildFloaters(): void {
    const r = this.ctx.resources;
    const geos = [
      r.geometry('sb-floater-a', () => createBeveledBox(0.34, 0.26, 0.3, 0.05, 1)),
      r.geometry('sb-floater-b', () => createBeveledBox(0.22, 0.4, 0.22, 0.04, 1)),
      r.geometry('sb-floater-c', () => createBeveledBox(0.5, 0.18, 0.36, 0.05, 1)),
    ];
    const mat = r.material('sb-floater', () => new THREE.MeshStandardMaterial({ color: C.floater, transparent: true, opacity: 0.5, roughness: 0.9 }));
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(geos[i % geos.length], mat);
      const data: FloaterData = { phase: Math.random() * Math.PI * 2, r: 4.5 + Math.random() * 5, h: -1.8 - Math.random() * 3, speed: 0.06 + Math.random() * 0.1, spin: 0.1 + Math.random() * 0.25 };
      m.userData = data;
      this.floaters.push(m);
      this.ctx.scene.add(m);
    }
  }

  private clearBoard(): void {
    this.shadowTiles = [];
    this.goalRing = null;
    this.board.clear();
  }

  // ------------------------------------------------------------------ sun

  /** Places the directional light, the sun disc and the halo from `sunTheta`. */
  private applySun(): void {
    const light = this.ctx.sceneManager.sun;
    const cosE = Math.cos(SUN_ELEVATION);
    const dx = Math.cos(this.sunTheta) * cosE;
    const dz = Math.sin(this.sunTheta) * cosE;
    const dy = Math.sin(SUN_ELEVATION);
    const target = light.target.position;
    light.position.set(target.x + dx * SUN_DISTANCE, target.y + dy * SUN_DISTANCE, target.z + dz * SUN_DISTANCE);
    this.sunGroup.position.set(this.lightTarget.x + Math.cos(this.sunTheta) * this.orbitRadius, 1.0 + this.orbitRadius * 0.1, this.lightTarget.z + Math.sin(this.sunTheta) * this.orbitRadius);
  }

  /** Warm flare of the light while the sun swings (0 = resting colour). */
  private applyFlare(): void {
    const light = this.ctx.sceneManager.sun;
    this.tmpColor.copy(this.sunBaseColor).lerp(this.sunFlareColor, this.flare.v);
    light.color.copy(this.tmpColor);
    light.intensity = this.sunBaseIntensity * (1 - 0.35 * this.flare.v);
    const halo = this.sunHalo.material as THREE.SpriteMaterial;
    halo.opacity = 0.8 + this.flare.v * 0.2;
    this.sunHalo.scale.setScalar(2.6 + this.flare.v * 1.2);
  }

  private setTileShown(tile: ShadowTile, shown: boolean): void {
    tile.group.visible = shown;
    tile.group.scale.setScalar(shown ? 1 : 0.01);
  }

  // ------------------------------------------------------------------ state display

  snap(state: SbState): void {
    if (!this.parsed) return;
    // Jump to the canonical angle closest to the current one so later tweens stay short.
    const base = SUN_THETA[state.sun];
    const k = Math.round((this.sunTheta - base) / (Math.PI * 2));
    this.sunTheta = base + k * Math.PI * 2;
    this.flare.v = 0;
    this.applyFlare();
    this.applySun();
    for (const tile of this.shadowTiles) this.setTileShown(tile, isShadowed(this.parsed, state.sun, tile.cell));
    this.cube.position.set(state.pos.x, CUBE_Y, state.pos.z);
    this.cube.rotation.set(0, 0, 0);
    this.cube.quaternion.copy(quaternionFromMat3(this.orient.matrix));
    this.cube.scale.setScalar(1);
    this.cubeBody.material = this.cubeMaterial;
    this.hintArrow.visible = false;
    this.compass.update(state.sun);
    this.ctx.renderer.requestRender();
  }

  // ------------------------------------------------------------------ animation

  async animate(prev: SbState, next: SbState, action: SbAction, _events: SbEvent[]): Promise<void> {
    if (isRotation(action)) {
      await this.animateSun(prev.sun, next.sun, action);
      return;
    }
    await this.roll(prev, action);
    this.cube.position.set(next.pos.x, CUBE_Y, next.pos.z);
    this.cube.quaternion.copy(quaternionFromMat3(this.orient.matrix));
  }

  async animateFailure(prev: SbState, action: SbAction, _events: SbEvent[]): Promise<void> {
    if (isRotation(action)) {
      // The sun turns, the shadow under the cube dissolves, then the cube drops in place.
      const after = rotateSun(prev.sun, action);
      await this.animateSun(prev.sun, after, action);
      await this.fall();
      return;
    }
    await this.roll(prev, action);
    await this.fall();
  }

  /** Swings the light a quarter turn and grows / dissolves the affected shadow tiles. */
  private animateSun(from: Direction, to: Direction, rotation: SbRotation): Promise<void> {
    this.ctx.audio.play('rotate');
    const parsed = this.parsed!;
    const target = this.sunTheta + (rotation === 'cw' ? Math.PI / 2 : -Math.PI / 2);
    const d = this.ctx.anim.duration(0.55);
    this.compass.update(to);
    return this.ctx.anim.run((tl) => {
      tl.to(this, { sunTheta: target, duration: d, ease: 'power2.inOut', onUpdate: () => this.applySun() }, 0);
      tl.to(this.flare, { v: 1, duration: d * 0.5, ease: 'sine.inOut', yoyo: true, repeat: 1, onUpdate: () => this.applyFlare() }, 0);
      for (const tile of this.shadowTiles) {
        const was = isShadowed(parsed, from, tile.cell);
        const now = isShadowed(parsed, to, tile.cell);
        if (was && !now) {
          tl.to(tile.group.scale, { x: 0.01, y: 0.01, z: 0.01, duration: d * 0.45, ease: 'power2.in', onComplete: () => (tile.group.visible = false) }, d * 0.1);
        } else if (!was && now) {
          tile.group.visible = true;
          tile.group.scale.setScalar(0.01);
          tl.to(tile.group.scale, { x: 1, y: 1, z: 1, duration: d * 0.5, ease: 'back.out(1.6)' }, d * 0.45);
        }
      }
    });
  }

  /** Physically rolls the cube over its lower edge in `dir` (exact 90 degrees). */
  private roll(prev: SbState, dir: Direction): Promise<void> {
    this.ctx.audio.play('roll');
    const delta = DIRECTION_DELTA[dir];
    const pivot = new THREE.Object3D();
    pivot.position.set(prev.pos.x + delta.x * 0.5, 0, prev.pos.z + delta.z * 0.5);
    this.ctx.scene.add(pivot);
    pivot.attach(this.cube);
    const d = this.ctx.anim.duration(DURATIONS.roll);
    const target: Partial<Record<'x' | 'z', number>> = {};
    if (dir === 'north') target.x = -Math.PI / 2;
    if (dir === 'south') target.x = Math.PI / 2;
    if (dir === 'east') target.z = -Math.PI / 2;
    if (dir === 'west') target.z = Math.PI / 2;
    return this.ctx.anim
      .run((tl) => {
        tl.to(pivot.rotation, { ...target, duration: d, ease: 'power1.inOut' });
      })
      .then(() => {
        this.ctx.scene.attach(this.cube);
        this.ctx.scene.remove(pivot);
        this.orient = this.orient.roll(dir);
      });
  }

  /** Drops the cube into the void and fades it out (shell restores the previous state afterwards). */
  private fall(): Promise<void> {
    this.ctx.audio.play('fall');
    this.particles.burst(this.tmpVec.set(this.cube.position.x, 0.1, this.cube.position.z), 14, C.shadowRim);
    const d = this.ctx.anim.duration(DURATIONS.fall);
    const mat = this.cubeMaterial.clone();
    mat.transparent = true;
    this.cubeBody.material = mat;
    return this.ctx.anim
      .run((tl) => {
        tl.to(this.cube.position, { y: -6, duration: d, ease: 'power2.in' }, 0);
        tl.to(this.cube.rotation, { x: this.cube.rotation.x + 1.1, z: this.cube.rotation.z - 0.6, duration: d, ease: 'power1.in' }, 0);
        tl.to(mat, { opacity: 0, duration: d * 0.6, ease: 'power1.in' }, d * 0.4);
      })
      .then(() => {
        this.cubeBody.material = this.cubeMaterial;
        mat.dispose();
      });
  }

  showHint(state: SbState, action: SbAction): void {
    if (isRotation(action)) {
      this.compass.flash(action);
      this.ctx.anim.to(this.sunDisc.scale, { x: 1.6, y: 1.6, z: 1.6, duration: 0.3, yoyo: true, repeat: 3, ease: 'sine.inOut' });
      return;
    }
    const delta = DIRECTION_DELTA[action];
    this.hintArrow.position.set(state.pos.x + delta.x, 0.04, state.pos.z + delta.z);
    this.hintArrow.rotation.z = action === 'north' ? 0 : action === 'south' ? Math.PI : action === 'east' ? -Math.PI / 2 : Math.PI / 2;
    this.hintArrow.visible = true;
    const mat = this.hintArrow.material as THREE.MeshBasicMaterial;
    mat.opacity = 0;
    this.ctx.anim.to(mat, { opacity: 0.9, duration: 0.25, yoyo: true, repeat: 5, onComplete: () => (this.hintArrow.visible = false) });
  }

  animateVictory(state: SbState): Promise<void> {
    this.particles.burst(this.tmpVec.set(state.pos.x, 0.8, state.pos.z), 40, C.goal);
    const d = this.ctx.anim.duration(DURATIONS.victory);
    return this.ctx.anim.run((tl) => {
      tl.to(this.cube.position, { y: 1.7, duration: d * 0.45, ease: 'power2.out' }, 0);
      tl.to(this.cube.position, { y: CUBE_Y, duration: d * 0.45, ease: 'bounce.out' }, d * 0.45);
      tl.to(this.cube.rotation, { y: this.cube.rotation.y + Math.PI * 2, duration: d * 0.9, ease: 'power2.inOut' }, 0);
      if (this.goalRing) {
        tl.to(this.goalRing.scale, { x: 2.2, y: 2.2, z: 2.2, duration: d * 0.5, ease: 'power2.out' }, 0);
        tl.to(this.goalRing.scale, { x: 1, y: 1, z: 1, duration: d * 0.4, ease: 'power2.inOut' }, d * 0.5);
      }
    });
  }

  onPointer(x: number, y: number, state: SbState): void {
    const hit = screenToBoard(x, y, this.ctx.renderer.canvas, this.ctx.camera.camera);
    if (!hit) return;
    const cell = pointToCell(hit);
    const dir = directionFromDelta(cell.x - state.pos.x, cell.z - state.pos.z);
    if (dir) this.ctx.requestAction(dir);
  }

  update(dt: number, time: number): boolean {
    this.goalMaterial.emissiveIntensity = 0.5 + Math.sin(time * 2.4) * 0.22;
    if (this.goalRing) {
      this.goalRing.rotation.z = time * 0.8;
      this.goalRing.position.y = 0.5 + Math.sin(time * 1.6) * 0.06;
    }
    // The shell re-centres the light when a level starts; keep it on our azimuth.
    const light = this.ctx.sceneManager.sun;
    const cosE = Math.cos(SUN_ELEVATION);
    this.tmpVec.set(
      light.target.position.x + Math.cos(this.sunTheta) * cosE * SUN_DISTANCE,
      light.target.position.y + Math.sin(SUN_ELEVATION) * SUN_DISTANCE,
      light.target.position.z + Math.sin(this.sunTheta) * cosE * SUN_DISTANCE,
    );
    if (light.position.distanceToSquared(this.tmpVec) > 1e-4) this.applySun();
    if (!this.ctx.settings.current.reducedMotion) {
      this.sunDisc.position.y = Math.sin(time * 1.1) * 0.06;
      if (this.flare.v === 0) this.sunHalo.scale.setScalar(2.6 + Math.sin(time * 1.7) * 0.12);
      const cx = this.lightTarget.x;
      const cz = this.lightTarget.z;
      for (const f of this.floaters) {
        const u = f.userData as FloaterData;
        const a = time * u.speed + u.phase;
        f.position.set(cx + Math.cos(a) * u.r, u.h + Math.sin(time * 0.6 + u.phase) * 0.35, cz + Math.sin(a) * u.r * 0.6);
        f.rotation.x += dt * u.spin;
        f.rotation.y += dt * u.spin * 0.7;
      }
    }
    this.particles.update(dt);
    return true;
  }

  dispose(): void {
    this.clearBoard();
    const light = this.ctx.sceneManager.sun;
    light.color.copy(this.sunBaseColor);
    light.intensity = this.sunBaseIntensity;
    this.goalMaterial.dispose();
    disposeObject3D(this.hintArrow);
    this.particles.dispose();
    this.compass.dispose();
    for (const f of this.floaters) this.ctx.scene.remove(f);
    this.floaters = [];
    this.cameraFill.dispose();
    this.ctx.scene.remove(this.board, this.cube, this.hintArrow, this.sunGroup, this.cameraFill, this.cameraFill.target);
  }
}
