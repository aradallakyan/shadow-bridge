import { el } from './dom';

/** Brief non-blocking messages (hints, errors). */
export class Toast {
  readonly root: HTMLElement;
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'pd-toast is-hidden', role: 'status', 'aria-live': 'polite' });
    parent.appendChild(this.root);
  }

  show(text: string, ms = 2200): void {
    this.root.textContent = text;
    this.root.classList.remove('is-hidden');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.root.classList.add('is-hidden'), ms);
  }

  dispose(): void {
    window.clearTimeout(this.timer);
    this.root.remove();
  }
}
