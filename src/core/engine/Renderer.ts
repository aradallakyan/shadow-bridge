import * as THREE from 'three';
import { MAX_PIXEL_RATIO } from '../utils/Constants';

export interface RendererOptions {
  antialias?: boolean;
  quality?: 'auto' | 'low' | 'high';
  shadows?: boolean;
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}

/**
 * Thin wrapper around THREE.WebGLRenderer with pixel-ratio limiting and
 * render-on-demand support. A single instance is created per mounted game.
 */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private needsRender = true;
  width = 1;
  height = 1;

  constructor(
    private readonly container: HTMLElement,
    options: RendererOptions = {},
  ) {
    const quality = options.quality ?? 'auto';
    const lowEnd = quality === 'low' || (quality === 'auto' && (navigator.hardwareConcurrency ?? 4) <= 2);
    this.gl = new THREE.WebGLRenderer({
      antialias: options.antialias ?? !lowEnd,
      alpha: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowEnd ? 1.25 : MAX_PIXEL_RATIO));
    this.gl.shadowMap.enabled = options.shadows ?? !lowEnd;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.canvas = this.gl.domElement;
    this.canvas.className = 'pd-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(this.canvas);
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.width = w;
    this.height = h;
    this.gl.setSize(w, h, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.requestRender();
  }

  requestRender(): void {
    this.needsRender = true;
  }

  /** Renders only when something changed (or `force`). Returns true if a frame was drawn. */
  render(scene: THREE.Scene, camera: THREE.Camera, force = false): boolean {
    if (!this.needsRender && !force) return false;
    this.needsRender = false;
    this.gl.render(scene, camera);
    return true;
  }

  dispose(): void {
    this.gl.dispose();
    this.gl.forceContextLoss();
    this.canvas.remove();
  }
}
