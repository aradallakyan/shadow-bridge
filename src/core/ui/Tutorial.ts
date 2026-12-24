import { button, el } from './dom';

export interface TutorialStep {
  title: string;
  text: string;
  /** Optional inline SVG / HTML illustration. */
  illustration?: string;
}

/**
 * Interactive tutorial: a dismissible card. Steps can be shown one at a time
 * (`showSteps`) for the "How to play" walkthrough, or as a single contextual
 * hint message attached to a level (`showMessage`).
 */
export class Tutorial {
  readonly root: HTMLElement;
  private steps: TutorialStep[] = [];
  private index = 0;
  private onDone: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'pd-tutorial is-hidden', role: 'note', 'aria-live': 'polite' });
    parent.appendChild(this.root);
  }

  showMessage(text: string, onDismiss?: () => void): void {
    this.steps = [];
    this.root.innerHTML = '';
    this.root.append(
      el('p', { class: 'pd-tutorial__text', text }),
      button('Got it', { class: 'pd-btn--small pd-btn--primary', onClick: () => this.dismiss(onDismiss) }),
    );
    this.root.classList.remove('is-hidden', 'pd-tutorial--steps');
    this.root.parentElement?.classList.add('pd-has-tutorial');
  }

  showSteps(steps: TutorialStep[], onDone?: () => void): void {
    this.steps = steps;
    this.index = 0;
    this.onDone = onDone ?? null;
    this.root.classList.add('pd-tutorial--steps');
    this.renderStep();
    this.root.classList.remove('is-hidden');
  }

  hide(): void {
    this.root.classList.add('is-hidden');
    this.root.parentElement?.classList.remove('pd-has-tutorial');
  }

  get isVisible(): boolean {
    return !this.root.classList.contains('is-hidden');
  }

  private renderStep(): void {
    const step = this.steps[this.index];
    const last = this.index === this.steps.length - 1;
    this.root.innerHTML = '';
    this.root.append(
      el('div', { class: 'pd-tutorial__progress', text: `${this.index + 1} / ${this.steps.length}` }),
      step.illustration ? el('div', { class: 'pd-tutorial__illustration', html: step.illustration }) : el('div'),
      el('h3', { class: 'pd-tutorial__title', text: step.title }),
      el('p', { class: 'pd-tutorial__text', text: step.text }),
      el('div', { class: 'pd-tutorial__nav' }, [
        this.index > 0
          ? button('Back', {
              class: 'pd-btn--small',
              onClick: () => {
                this.index--;
                this.renderStep();
              },
            })
          : button('Skip', { class: 'pd-btn--small', onClick: () => this.dismiss(this.onDone ?? undefined) }),
        button(last ? 'Play' : 'Next', {
          class: 'pd-btn--small pd-btn--primary',
          onClick: () => {
            if (last) this.dismiss(this.onDone ?? undefined);
            else {
              this.index++;
              this.renderStep();
            }
          },
        }),
      ]),
    );
  }

  private dismiss(cb?: () => void): void {
    this.hide();
    cb?.();
  }

  dispose(): void {
    this.root.remove();
  }
}
