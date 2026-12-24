import type { ProgressManager } from '../storage/ProgressManager';
import { button, el, ICONS, starsMarkup } from './dom';

export interface WelcomeActions {
  onPlay(): void;
  onContinue(): void;
  onLevels(): void;
  onTutorial(): void;
  onSettings(): void;
  onHome?: () => void;
}

/** Per-game title screen shown before play (and first screen of standalone builds). */
export class WelcomeScreen {
  readonly root: HTMLElement;
  private continueBtn: HTMLButtonElement;
  private progressEl: HTMLElement;

  constructor(
    parent: HTMLElement,
    opts: { title: string; tagline: string; accent: string; logo: string },
    private readonly progress: ProgressManager,
    actions: WelcomeActions,
  ) {
    this.continueBtn = button('Continue', { icon: ICONS.play, class: 'pd-btn--primary pd-btn--large', onClick: actions.onContinue });
    this.progressEl = el('div', { class: 'pd-welcome__progress' });
    this.root = el('section', { class: 'pd-screen pd-welcome', 'aria-label': `${opts.title} welcome` }, [
      actions.onHome
        ? el('div', { class: 'pd-welcome__top' }, [button('', { icon: ICONS.home, title: 'Main menu', class: 'pd-btn--icon', onClick: actions.onHome })])
        : null,
      el('div', { class: 'pd-welcome__logo', html: opts.logo, 'aria-hidden': 'true' }),
      el('h1', { class: 'pd-welcome__title', text: opts.title }),
      el('p', { class: 'pd-welcome__tagline', text: opts.tagline }),
      this.progressEl,
      el('div', { class: 'pd-welcome__actions' }, [
        this.continueBtn,
        button('New game', { icon: ICONS.play, class: 'pd-btn--large', onClick: actions.onPlay }),
        el('div', { class: 'pd-welcome__row' }, [
          button('Levels', { onClick: actions.onLevels }),
          button('How to play', { icon: ICONS.hint, onClick: actions.onTutorial }),
          button('', { icon: ICONS.settings, title: 'Settings', class: 'pd-btn--icon', onClick: actions.onSettings }),
        ]),
      ]),
    ]);
    this.root.style.setProperty('--accent', opts.accent);
    parent.appendChild(this.root);
    this.refresh();
  }

  refresh(): void {
    const started = this.progress.completedCount > 0 || this.progress.lastLevelId !== null;
    this.continueBtn.style.display = started ? '' : 'none';
    this.progressEl.innerHTML = `${this.progress.completedCount} / ${this.progress.totalLevels} levels · ${starsMarkup(1, 1)} ${this.progress.totalStars}`;
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('is-hidden', !v);
    if (v) this.refresh();
  }

  dispose(): void {
    this.root.remove();
  }
}
