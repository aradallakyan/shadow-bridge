import type { Direction } from '../utils/Types';
import { el, ICONS } from './dom';

export interface DPadExtraButton {
  id: string;
  icon: string;
  label: string;
  onPress(): void;
}

/** On-screen directional controls for touch devices. */
export class DPad {
  readonly root: HTMLElement;
  private extras: HTMLElement;

  constructor(parent: HTMLElement, onDirection: (d: Direction) => void) {
    const mk = (d: Direction, icon: string, cls: string): HTMLButtonElement => {
      const b = el('button', { class: `pd-dpad__btn ${cls}`, type: 'button', 'aria-label': `Move ${d}`, html: icon });
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        onDirection(d);
      });
      return b;
    };
    this.extras = el('div', { class: 'pd-dpad__extras' });
    this.root = el('div', { class: 'pd-dpad', 'aria-label': 'Directional controls' }, [
      el('div', { class: 'pd-dpad__pad' }, [
        mk('north', ICONS.arrowUp, 'pd-dpad__btn--n'),
        mk('west', ICONS.arrowLeft, 'pd-dpad__btn--w'),
        mk('east', ICONS.arrowRight, 'pd-dpad__btn--e'),
        mk('south', ICONS.arrowDown, 'pd-dpad__btn--s'),
      ]),
      this.extras,
    ]);
    parent.appendChild(this.root);
  }

  /** Replaces the extra buttons and returns the created elements (e.g. to reflect toggle state). */
  setExtras(buttons: DPadExtraButton[]): HTMLButtonElement[] {
    this.extras.innerHTML = '';
    const created: HTMLButtonElement[] = [];
    for (const b of buttons) {
      const btn = el('button', { class: 'pd-dpad__btn pd-dpad__btn--extra', type: 'button', 'aria-label': b.label, title: b.label, html: b.icon, 'data-id': b.id });
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.onPress();
      });
      this.extras.appendChild(btn);
      created.push(btn);
    }
    return created;
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('is-hidden', !v);
  }

  dispose(): void {
    this.root.remove();
  }
}
