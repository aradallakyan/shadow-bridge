import { el } from './dom';

/** Base modal with backdrop, focus handling and keyboard dismissal. */
export class Modal {
  readonly root: HTMLElement;
  readonly panel: HTMLElement;
  private visible = false;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.visible) return;
    if (e.key === 'Escape' && this.onEscape) {
      e.stopPropagation();
      this.onEscape();
    }
    if (e.key === 'Enter' && this.onEnter) {
      e.stopPropagation();
      this.onEnter();
    }
  };

  onEscape: (() => void) | null = null;
  onEnter: (() => void) | null = null;

  constructor(parent: HTMLElement, className: string, label: string) {
    this.panel = el('div', { class: 'pd-modal__panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
    this.root = el('div', { class: `pd-modal is-hidden ${className}` }, [el('div', { class: 'pd-modal__backdrop' }), this.panel]);
    parent.appendChild(this.root);
    // Capture phase so the modal wins over game key handling.
    window.addEventListener('keydown', this.onKey, true);
  }

  get isVisible(): boolean {
    return this.visible;
  }

  show(): void {
    this.visible = true;
    this.root.classList.remove('is-hidden');
    requestAnimationFrame(() => this.root.classList.add('is-open'));
    const focusable = this.panel.querySelector<HTMLElement>('button, [tabindex]');
    focusable?.focus({ preventScroll: true });
  }

  hide(): void {
    this.visible = false;
    this.root.classList.remove('is-open');
    this.root.classList.add('is-hidden');
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey, true);
    this.root.remove();
  }
}
