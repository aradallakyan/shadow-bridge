import { button, el, ICONS } from './dom';
import { Modal } from './Modal';

export interface PauseActions {
  onResume(): void;
  onRestart(): void;
  onLevels(): void;
  onSettings(): void;
  onTutorial(): void;
  /** Present only where rewarded ads exist: skip the level for a watched ad. */
  onSkip?: () => void;
  onHome?: () => void;
}

export class PauseMenu extends Modal {
  constructor(parent: HTMLElement, actions: PauseActions) {
    super(parent, 'pd-pause', 'Paused');
    this.onEscape = actions.onResume;
    this.panel.append(
      el('h2', { class: 'pd-modal__title', text: 'Paused' }),
      el('div', { class: 'pd-modal__actions' }, [
        button('Resume', { icon: ICONS.play, class: 'pd-btn--primary', onClick: actions.onResume }),
        button('Restart level', { icon: ICONS.restart, onClick: actions.onRestart }),
        actions.onSkip ? button('Skip level (watch ad)', { icon: ICONS.play, class: 'pd-pause__skip', onClick: actions.onSkip }) : null,
        button('Level select', { onClick: actions.onLevels }),
        button('How to play', { icon: ICONS.hint, onClick: actions.onTutorial }),
        button('Settings', { icon: ICONS.settings, onClick: actions.onSettings }),
        actions.onHome ? button('Main menu', { icon: ICONS.home, onClick: actions.onHome }) : null,
      ]),
    );
  }
}
