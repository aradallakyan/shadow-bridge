import { button, el, ICONS } from './dom';

export interface HudActions {
  onUndo(): void;
  onRestart(): void;
  onHint(): void;
  onPause(): void;
  onToggleSound(): boolean;
  onHome(): void;
}

export interface HudState {
  levelIndex: number;
  /** Shown instead of the global number, e.g. "Hard 12". */
  levelLabel?: string;
  levelName: string;
  moves: number;
  bestMoves: number | null;
  targetMoves: number | null;
  canUndo: boolean;
  soundOn: boolean;
}

/** In-game heads-up display: level info, counters and primary actions. */
export class GameHUD {
  readonly root: HTMLElement;
  private levelEl: HTMLElement;
  private nameEl: HTMLElement;
  private movesEl: HTMLElement;
  private bestEl: HTMLElement;
  private undoBtn: HTMLButtonElement;
  private soundBtn: HTMLButtonElement;
  private hintBtn: HTMLButtonElement;
  /** Slot for game specific widgets (e.g. inventory, sun controls). */
  readonly extraSlot: HTMLElement;

  constructor(parent: HTMLElement, actions: HudActions, showHome: boolean) {
    this.levelEl = el('div', { class: 'pd-hud__level', text: 'Level 1' });
    this.nameEl = el('div', { class: 'pd-hud__name', text: '' });
    this.movesEl = el('div', { class: 'pd-hud__value', text: '0' });
    this.bestEl = el('div', { class: 'pd-hud__value', text: '-' });
    this.undoBtn = button('', { icon: ICONS.undo, title: 'Undo (Z)', class: 'pd-btn--icon', onClick: actions.onUndo });
    this.hintBtn = button('', { icon: ICONS.hint, title: 'Hint (H)', class: 'pd-btn--icon', onClick: actions.onHint });
    this.soundBtn = button('', {
      icon: ICONS.sound,
      title: 'Toggle sound',
      class: 'pd-btn--icon',
      onClick: () => this.setSound(actions.onToggleSound()),
    });
    this.extraSlot = el('div', { class: 'pd-hud__extra' });

    const left = el('div', { class: 'pd-hud__group pd-hud__group--left' }, [
      showHome ? button('', { icon: ICONS.home, title: 'Main menu', class: 'pd-btn--icon', onClick: actions.onHome }) : null,
      el('div', { class: 'pd-hud__title' }, [this.levelEl, this.nameEl]),
    ]);
    const center = el('div', { class: 'pd-hud__group pd-hud__group--center' }, [
      el('div', { class: 'pd-hud__stat' }, [el('div', { class: 'pd-hud__label', text: 'Moves' }), this.movesEl]),
      el('div', { class: 'pd-hud__stat' }, [el('div', { class: 'pd-hud__label', text: 'Best' }), this.bestEl]),
    ]);
    const right = el('div', { class: 'pd-hud__group pd-hud__group--right' }, [
      this.undoBtn,
      button('', { icon: ICONS.restart, title: 'Restart (R)', class: 'pd-btn--icon', onClick: actions.onRestart }),
      this.hintBtn,
      this.soundBtn,
      button('', { icon: ICONS.pause, title: 'Pause (Esc)', class: 'pd-btn--icon', onClick: actions.onPause }),
    ]);
    this.root = el('div', { class: 'pd-hud', role: 'toolbar', 'aria-label': 'Game controls' }, [left, center, right, this.extraSlot]);
    parent.appendChild(this.root);
  }

  update(state: HudState): void {
    this.levelEl.textContent = state.levelLabel ?? `Level ${state.levelIndex + 1}`;
    this.nameEl.textContent = state.levelName;
    this.movesEl.textContent = String(state.moves);
    const best = state.bestMoves !== null ? String(state.bestMoves) : '-';
    this.bestEl.textContent = state.targetMoves !== null ? `${best} / ${state.targetMoves}` : best;
    this.undoBtn.disabled = !state.canUndo;
    this.setSound(state.soundOn);
  }

  setSound(on: boolean): void {
    this.soundBtn.querySelector('.pd-btn__icon')!.innerHTML = on ? ICONS.sound : ICONS.soundOff;
    this.soundBtn.setAttribute('aria-pressed', String(on));
  }

  setHintBusy(busy: boolean): void {
    this.hintBtn.disabled = busy;
    this.hintBtn.classList.toggle('is-busy', busy);
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('is-hidden', !v);
  }

  dispose(): void {
    this.root.remove();
  }
}
