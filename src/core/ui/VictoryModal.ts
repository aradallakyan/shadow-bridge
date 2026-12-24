import gsap from 'gsap';
import { button, el, ICONS } from './dom';
import { Modal } from './Modal';

export interface VictoryData {
  levelName: string;
  moves: number;
  bestMoves: number;
  targetMoves: number | null;
  stars: 1 | 2 | 3;
  isNewBest: boolean;
  hasNext: boolean;
}

export interface VictoryActions {
  onNext(): void;
  onReplay(): void;
  onLevels(): void;
  onStar?(index: number): void;
}

/** Level complete dialog with animated star reveal. */
export class VictoryModal extends Modal {
  private starsEl: HTMLElement;
  private statsEl: HTMLElement;
  private titleEl: HTMLElement;
  private nextBtn: HTMLButtonElement;

  constructor(
    parent: HTMLElement,
    private readonly actions: VictoryActions,
  ) {
    super(parent, 'pd-victory', 'Level complete');
    this.titleEl = el('h2', { class: 'pd-modal__title', text: 'Level complete!' });
    this.starsEl = el('div', { class: 'pd-victory__stars', 'aria-live': 'polite' });
    this.statsEl = el('div', { class: 'pd-victory__stats' });
    this.nextBtn = button('Next level', { icon: ICONS.play, class: 'pd-btn--primary', onClick: actions.onNext });
    this.panel.append(
      this.titleEl,
      this.starsEl,
      this.statsEl,
      el('div', { class: 'pd-modal__actions pd-modal__actions--row' }, [
        button('Replay', { icon: ICONS.restart, onClick: actions.onReplay }),
        button('Levels', { onClick: actions.onLevels }),
        this.nextBtn,
      ]),
    );
  }

  present(data: VictoryData, reducedMotion: boolean): void {
    this.titleEl.textContent = data.stars === 3 ? 'Perfect!' : data.isNewBest ? 'New best!' : 'Level complete!';
    this.starsEl.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const s = el('span', { class: `pd-victory__star ${i < data.stars ? 'is-on' : ''}`, html: i < data.stars ? ICONS.starFilled : ICONS.star });
      this.starsEl.appendChild(s);
    }
    const target = data.targetMoves !== null ? `<div><span>Target</span><strong>${data.targetMoves}</strong></div>` : '';
    this.statsEl.innerHTML = `<div><span>Moves</span><strong>${data.moves}</strong></div><div><span>Best</span><strong>${data.bestMoves}</strong></div>${target}`;
    this.nextBtn.style.display = data.hasNext ? '' : 'none';
    this.onEnter = data.hasNext ? this.actions.onNext : this.actions.onLevels;
    this.onEscape = this.actions.onLevels;
    this.show();
    const stars = Array.from(this.starsEl.children) as HTMLElement[];
    gsap.killTweensOf(stars);
    if (reducedMotion) {
      gsap.set(stars, { scale: 1, opacity: 1 });
      return;
    }
    gsap.set(stars, { scale: 0.2, opacity: 0, rotate: -40 });
    stars.forEach((s, i) => {
      gsap.to(s, {
        scale: 1,
        opacity: 1,
        rotate: 0,
        duration: 0.5,
        delay: 0.25 + i * 0.22,
        ease: 'back.out(2.2)',
        onStart: () => {
          if (i < data.stars) this.actions.onStar?.(i);
        },
      });
    });
  }
}
