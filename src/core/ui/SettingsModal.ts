import type { SettingsStore, Settings } from '../storage/SettingsStore';
import { button, el, ICONS } from './dom';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

export interface SettingsModalOptions {
  onResetProgress?: () => void;
  onClose?: () => void;
  showDpadOption?: boolean;
}

/** Shared settings dialog (sound, music, accessibility, reset). */
export class SettingsModal extends Modal {
  private offSettings: () => void;
  private confirm: ConfirmDialog;

  constructor(
    parent: HTMLElement,
    private readonly settings: SettingsStore,
    private readonly options: SettingsModalOptions = {},
  ) {
    super(parent, 'pd-settings', 'Settings');
    this.onEscape = () => this.close();
    this.confirm = new ConfirmDialog(parent);
    this.panel.append(
      el('div', { class: 'pd-modal__header' }, [
        el('h2', { class: 'pd-modal__title', text: 'Settings' }),
        button('', { icon: ICONS.close, title: 'Close', class: 'pd-btn--icon', onClick: () => this.close() }),
      ]),
    );
    this.render();
    this.offSettings = settings.on('change', () => this.render());
  }

  close(): void {
    this.hide();
    this.options.onClose?.();
  }

  private render(): void {
    const s = this.settings.current;
    let body = this.panel.querySelector('.pd-settings__body');
    if (!body) {
      body = el('div', { class: 'pd-settings__body' });
      this.panel.appendChild(body);
    }
    body.innerHTML = '';
    const toggle = (label: string, key: keyof Settings, value: boolean): HTMLElement => {
      const row = el('label', { class: 'pd-toggle' }, [
        el('span', { class: 'pd-toggle__label', text: label }),
        el('span', { class: `pd-toggle__switch ${value ? 'is-on' : ''}`, role: 'switch', 'aria-checked': String(value), tabindex: '0' }),
      ]);
      const flip = (): void => this.settings.set(key, !value as never);
      row.addEventListener('click', (e) => {
        e.preventDefault();
        flip();
      });
      row.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          flip();
        }
      });
      return row;
    };
    const slider = (label: string, key: 'sfxVolume' | 'musicVolume', value: number): HTMLElement => {
      const input = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(value), 'aria-label': label });
      input.addEventListener('input', () => this.settings.set(key, Number(input.value)));
      return el('label', { class: 'pd-slider' }, [el('span', { class: 'pd-toggle__label', text: label }), input]);
    };
    body.append(
      toggle('Sound effects', 'sfxEnabled', s.sfxEnabled),
      slider('Effects volume', 'sfxVolume', s.sfxVolume),
      toggle('Music', 'musicEnabled', s.musicEnabled),
      slider('Music volume', 'musicVolume', s.musicVolume),
      toggle('Reduced motion', 'reducedMotion', s.reducedMotion),
      toggle('High contrast', 'highContrast', s.highContrast),
    );
    if (this.options.showDpadOption !== false) body.append(toggle('On-screen controls', 'showDpad', s.showDpad));
    if (this.options.onResetProgress) {
      body.append(
        button('Reset progress', {
          class: 'pd-btn--danger',
          onClick: () =>
            this.confirm.ask('Reset progress?', 'All completed levels, stars and best scores for this game will be erased.', 'Reset', () => {
              this.options.onResetProgress?.();
              this.close();
            }),
        }),
      );
    }
  }

  override dispose(): void {
    this.offSettings();
    this.confirm.dispose();
    super.dispose();
  }
}
