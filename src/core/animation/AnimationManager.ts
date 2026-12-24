import gsap from 'gsap';

/**
 * Owns every GSAP tween/timeline created by a game so they can be killed on
 * dispose, and applies the reduced-motion preference (shorter durations).
 */
export class AnimationManager {
  private active = new Set<gsap.core.Animation>();
  reducedMotion = false;
  /** Global speed multiplier (1 = normal). */
  speed = 1;

  duration(seconds: number): number {
    if (this.reducedMotion) return Math.min(seconds, 0.08);
    return seconds / this.speed;
  }

  timeline(vars: gsap.TimelineVars = {}): gsap.core.Timeline {
    const tl = gsap.timeline(vars);
    this.track(tl);
    return tl;
  }

  to(target: gsap.TweenTarget, vars: gsap.TweenVars): gsap.core.Tween {
    const tween = gsap.to(target, vars);
    this.track(tween);
    return tween;
  }

  fromTo(target: gsap.TweenTarget, from: gsap.TweenVars, to: gsap.TweenVars): gsap.core.Tween {
    const tween = gsap.fromTo(target, from, to);
    this.track(tween);
    return tween;
  }

  /** Promise helper around a timeline. */
  run(build: (tl: gsap.core.Timeline) => void): Promise<void> {
    return new Promise((resolve) => {
      const tl = this.timeline({ onComplete: () => resolve() });
      build(tl);
      if (tl.duration() === 0) resolve();
    });
  }

  killAll(): void {
    for (const a of this.active) a.kill();
    this.active.clear();
  }

  pauseAll(): void {
    for (const a of this.active) a.pause();
  }

  resumeAll(): void {
    for (const a of this.active) a.resume();
  }

  dispose(): void {
    this.killAll();
  }

  private track(anim: gsap.core.Animation): void {
    this.active.add(anim);
    const prev = anim.eventCallback('onComplete');
    anim.eventCallback('onComplete', () => {
      this.active.delete(anim);
      if (typeof prev === 'function') (prev as () => void)();
    });
  }
}
