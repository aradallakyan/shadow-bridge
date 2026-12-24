import type { PuzzleGame } from '@/core/engine/GameInterface';
import { PuzzleGameShell } from '@/core/game/PuzzleGameShell';
import type { TutorialStep } from '@/core/ui/Tutorial';
import { ICONS } from '@/core/ui/dom';
import { SB_CONFIG } from './config';
import levelsJson from './levels/levels.json';
import { shadowBridgeLogic } from './logic/ShadowBridgeLogic';
import type { SbAction, SbEvent, SbLevel, SbState } from './logic/types';
import { ShadowBridgeView } from './rendering/ShadowBridgeView';

export const SB_LEVELS = levelsJson as SbLevel[];

const TUTORIAL: TutorialStep[] = [
  {
    title: 'Walk on shadows',
    text: 'The void is deadly, but the shadow of a pillar is solid ground. Roll the cube with the arrow keys, WASD or a swipe.',
    illustration:
      '<svg viewBox="0 0 120 90"><rect x="8" y="60" width="28" height="12" rx="3" fill="#5c4a66"/><rect x="84" y="60" width="28" height="12" rx="3" fill="#fbbf24"/><rect x="40" y="62" width="40" height="8" rx="2" fill="#312e81" stroke="#818cf8" stroke-width="1.5"/><rect x="16" y="20" width="12" height="40" rx="2" fill="#d9b27c"/><rect x="48" y="34" width="24" height="24" rx="4" fill="#fdf4e7"/><circle cx="12" cy="12" r="7" fill="#fbbf24"/></svg>',
  },
  {
    title: 'Turn the sun',
    text: 'Press Q or E (or the sun buttons) to turn the light a quarter turn. Shadows swing to the opposite side and every turn counts as one move.',
    illustration:
      '<svg viewBox="0 0 120 90"><circle cx="60" cy="46" r="26" fill="none" stroke="rgba(255,255,255,.25)" stroke-dasharray="3 4"/><circle cx="86" cy="46" r="7" fill="#fbbf24"/><path d="M60 14a32 32 0 0 1 32 32" fill="none" stroke="#fbbf24" stroke-width="2"/><path d="M88 40l5 7-8 1z" fill="#fbbf24"/><rect x="54" y="36" width="12" height="20" rx="2" fill="#d9b27c"/><rect x="26" y="52" width="28" height="6" rx="2" fill="#312e81" stroke="#818cf8"/></svg>',
  },
  {
    title: 'Mind your footing',
    text: 'Turning the sun while you stand on a shadow that disappears means a long fall. Rest on solid floor, or on a spot covered by two pillars at once.',
    illustration:
      '<svg viewBox="0 0 120 90"><rect x="8" y="62" width="30" height="10" rx="3" fill="#5c4a66"/><rect x="44" y="64" width="34" height="6" rx="2" fill="#312e81" stroke="#818cf8" stroke-dasharray="3 3" opacity=".6"/><rect x="50" y="36" width="22" height="22" rx="4" fill="#fdf4e7"/><path d="M61 60v18M55 72l6 7 6-7" stroke="#f87171" stroke-width="2" fill="none"/></svg>',
  },
  {
    title: 'Tall pillars reach far',
    text: 'A pillar of height 3 throws a shadow three cells long. Shadows pass over walls and other pillars, so paths can overlap.',
    illustration:
      '<svg viewBox="0 0 120 90"><rect x="10" y="26" width="12" height="40" rx="2" fill="#d9b27c"/><rect x="26" y="62" width="60" height="7" rx="2" fill="#312e81" stroke="#818cf8"/><rect x="92" y="48" width="10" height="18" rx="2" fill="#d9b27c"/><rect x="66" y="52" width="20" height="4" rx="1" fill="#312e81" opacity=".7"/><rect x="28" y="69" width="18" height="2" fill="#818cf8"/><rect x="48" y="69" width="18" height="2" fill="#818cf8"/><rect x="68" y="69" width="18" height="2" fill="#818cf8"/></svg>',
  },
];

export function createShadowBridgeGame(): PuzzleGame {
  return new PuzzleGameShell<SbLevel, SbState, SbAction, SbEvent>({
    id: SB_CONFIG.id,
    title: SB_CONFIG.title,
    tagline: SB_CONFIG.tagline,
    accent: SB_CONFIG.accent,
    logo: SB_CONFIG.logo,
    levels: SB_LEVELS,
    logic: shadowBridgeLogic,
    lighting: SB_CONFIG.lighting,
    tutorialSteps: TUTORIAL,
    createView: (ctx) => new ShadowBridgeView(ctx),
    directionToAction: (dir) => dir,
    keyToAction: (key) => {
      if (key === 'secondaryLeft') return 'ccw';
      if (key === 'secondaryRight') return 'cw';
      return null;
    },
    dpadExtras: (apply) => [
      { id: 'sun-ccw', icon: ICONS.rotateLeft, label: 'Turn sun counter-clockwise (Q)', onPress: () => apply('ccw') },
      { id: 'sun-cw', icon: ICONS.rotateRight, label: 'Turn sun clockwise (E)', onPress: () => apply('cw') },
    ],
    createSolverWorker: () => {
      try {
        return new Worker(new URL('./solver/solver.worker.ts', import.meta.url), { type: 'module' });
      } catch {
        return null;
      }
    },
  });
}
