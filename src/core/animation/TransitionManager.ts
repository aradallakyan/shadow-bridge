import gsap from 'gsap';
import { DURATIONS } from '../utils/Constants';

/**
 * Full-screen fade used between the menu and games and between levels.
 */
export class TransitionManager {
  private overlay: HTMLDivElement;

  constructor(root: HTMLElement) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'pd-transition';
    this.overlay.setAttribute('aria-hidden', 'true');
    root.appendChild(this.overlay);
  }

  /** Fades to opaque, runs `swap`, then fades out. */
  async run(swap: () => void | Promise<void>, reducedMotion = false): Promise<void> {
    const d = reducedMotion ? 0.05 : DURATIONS.levelTransition / 2;
    this.overlay.style.pointerEvents = 'auto';
    await gsap.to(this.overlay, { opacity: 1, duration: d, ease: 'power2.in' });
    await swap();
    await gsap.to(this.overlay, { opacity: 0, duration: d, ease: 'power2.out' });
    this.overlay.style.pointerEvents = 'none';
  }

  dispose(): void {
    gsap.killTweensOf(this.overlay);
    this.overlay.remove();
  }
}
