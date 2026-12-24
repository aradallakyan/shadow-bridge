import type { ProgressManager } from '../storage/ProgressManager';
import type { LevelSummary } from '../engine/GameInterface';
import { TIER_LABEL, TIERS, tierOf, type Tier } from '../puzzle/Tiers';
import { button, el, ICONS, starsMarkup } from './dom';

/** Level grid with lock state, stars and best moves, split into Easy / Medium / Hard tabs. */
export class LevelSelector {
  readonly root: HTMLElement;
  private grid: HTMLElement;
  private tabs: HTMLElement;
  private tier: Tier = 'easy';

  constructor(
    parent: HTMLElement,
    private readonly levels: LevelSummary[],
    private readonly progress: ProgressManager,
    private readonly onSelect: (levelId: string) => void,
    onBack: () => void,
    title: string,
  ) {
    this.grid = el('div', { class: 'pd-levels__grid', role: 'list' });
    this.tabs = el('div', { class: 'pd-levels__tabs', role: 'tablist', 'aria-label': 'Difficulty' });
    for (const tier of TIERS) {
      const tab = el('button', { class: `pd-levels__tab pd-levels__tab--${tier}`, type: 'button', role: 'tab', 'data-tier': tier });
      tab.addEventListener('click', () => {
        this.tier = tier;
        this.refresh();
      });
      this.tabs.appendChild(tab);
    }
    this.root = el('section', { class: 'pd-screen pd-levels', 'aria-label': 'Level selection' }, [
      el('div', { class: 'pd-screen__header' }, [
        button('', { icon: ICONS.back, title: 'Back', class: 'pd-btn--icon', onClick: onBack }),
        el('h2', { class: 'pd-screen__title', text: `${title} - Levels` }),
        el('div', { class: 'pd-levels__summary' }),
      ]),
      el('div', { class: 'pd-screen__body' }, [this.tabs, this.grid]),
    ]);
    parent.appendChild(this.root);
    this.refresh();
  }

  refresh(): void {
    this.grid.innerHTML = '';
    const summary = this.root.querySelector('.pd-levels__summary')!;
    summary.innerHTML = `${this.progress.completedCount}/${this.progress.totalLevels} · ${starsMarkup(1, 1)} ${this.progress.totalStars}/${this.progress.totalLevels * 3}`;
    for (const tab of Array.from(this.tabs.children) as HTMLElement[]) {
      const tier = tab.dataset.tier as Tier;
      const inTier = this.levels.filter((l) => tierOf(l.difficulty) === tier);
      const done = inTier.filter((l) => this.progress.isCompleted(l.id)).length;
      const active = tier === this.tier;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.innerHTML = `<span class="pd-levels__tab-name">${TIER_LABEL[tier]}</span><span class="pd-levels__tab-count">${done}/${inTier.length}</span>`;
    }
    const shown = this.levels.filter((l) => tierOf(l.difficulty) === this.tier);
    shown.forEach((level, n) => {
      const unlocked = this.progress.isUnlocked(level.id);
      const lp = this.progress.getLevel(level.id);
      const card = el('button', {
        class: `pd-level-card ${unlocked ? '' : 'is-locked'} ${lp.completed ? 'is-complete' : ''}`.trim(),
        type: 'button',
        role: 'listitem',
        'data-level': level.id,
        'aria-label': `${TIER_LABEL[this.tier]} level ${n + 1}: ${level.name}${unlocked ? '' : ' (locked)'}`,
      });
      card.disabled = !unlocked;
      card.innerHTML = unlocked
        ? `<span class="pd-level-card__num">${n + 1}</span>
           <span class="pd-level-card__name">${level.name}</span>
           ${starsMarkup(lp.stars)}
           <span class="pd-level-card__best">${lp.bestMoves !== null ? `Best ${lp.bestMoves}` : ''}</span>`
        : `<span class="pd-level-card__num">${n + 1}</span><span class="pd-level-card__lock">${ICONS.lock}</span>`;
      card.addEventListener('click', () => this.onSelect(level.id));
      this.grid.appendChild(card);
    });
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('is-hidden', !v);
    if (!v) return;
    // Open on the tier the player was last in.
    const last = this.levels.find((l) => l.id === this.progress.lastLevelId);
    if (last) this.tier = tierOf(last.difficulty);
    this.refresh();
  }

  dispose(): void {
    this.root.remove();
  }
}
