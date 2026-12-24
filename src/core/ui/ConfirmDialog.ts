import { button, el } from './dom';
import { Modal } from './Modal';

export class ConfirmDialog extends Modal {
  private titleEl: HTMLElement;
  private textEl: HTMLElement;
  private okBtn: HTMLButtonElement;
  private pending: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    super(parent, 'pd-confirm', 'Confirm');
    this.titleEl = el('h2', { class: 'pd-modal__title' });
    this.textEl = el('p', { class: 'pd-modal__text' });
    this.okBtn = button('Confirm', {
      class: 'pd-btn--danger',
      onClick: () => {
        this.hide();
        this.pending?.();
        this.pending = null;
      },
    });
    this.onEscape = () => this.hide();
    this.panel.append(
      this.titleEl,
      this.textEl,
      el('div', { class: 'pd-modal__actions pd-modal__actions--row' }, [button('Cancel', { onClick: () => this.hide() }), this.okBtn]),
    );
  }

  ask(title: string, text: string, okLabel: string, onConfirm: () => void): void {
    this.titleEl.textContent = title;
    this.textEl.textContent = text;
    this.okBtn.querySelector('.pd-btn__label')!.textContent = okLabel;
    this.pending = onConfirm;
    this.show();
  }
}
