import { ICONS, el } from '@/core/ui/dom';
import type { Direction } from '@/core/utils/Types';
import type { SbRotation } from '../logic/types';

const ANGLE: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 };
const LABEL: Record<Direction, string> = { north: 'Sun from the north', east: 'Sun from the east', south: 'Sun from the south', west: 'Sun from the west' };

/**
 * Small DOM compass in the overlay: four cardinal marks, a sun disc that
 * glides to the current light direction and two rotate buttons (Q / E).
 */
export class SunCompass {
  readonly root: HTMLElement;
  private dial: HTMLElement;
  private sunEl: HTMLElement;
  private label: HTMLElement;
  private buttons: Record<SbRotation, HTMLButtonElement>;
  private turns = ANGLE.east;
  private current: Direction = 'east';

  constructor(parent: HTMLElement, accent: string, onRotate: (r: SbRotation) => void) {
    const marks = (['north', 'east', 'south', 'west'] as Direction[]).map((d) => el('span', { class: `sb-compass__mark sb-compass__mark--${d}`, text: d.charAt(0).toUpperCase() }));
    this.sunEl = el('span', { class: 'sb-compass__sun' });
    const orbit = el('span', { class: 'sb-compass__orbit' }, [this.sunEl]);
    this.dial = el('div', { class: 'sb-compass__dial' }, [...marks, orbit]);
    const mk = (r: SbRotation, icon: string, title: string): HTMLButtonElement => {
      const b = el('button', { class: 'sb-compass__btn', type: 'button', title, 'aria-label': title, html: icon });
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onRotate(r);
      });
      return b;
    };
    this.buttons = {
      ccw: mk('ccw', ICONS.rotateLeft, 'Turn sun counter-clockwise (Q)'),
      cw: mk('cw', ICONS.rotateRight, 'Turn sun clockwise (E)'),
    };
    this.label = el('div', { class: 'sb-compass__label', text: LABEL.east });
    this.root = el('div', { class: 'sb-compass', role: 'status', 'aria-live': 'polite' }, [
      el('div', { class: 'sb-compass__row' }, [this.buttons.ccw, this.dial, this.buttons.cw]),
      this.label,
    ]);
    this.root.style.setProperty('--accent', accent);
    parent.appendChild(this.root);
    injectStyles();
  }

  /** Moves the sun disc; consecutive updates take the short way round the dial. */
  update(sun: Direction, animate = true): void {
    if (sun !== this.current) {
      let delta = ANGLE[sun] - ANGLE[this.current];
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      this.turns += delta;
      this.current = sun;
    }
    this.dial.classList.toggle('is-instant', !animate);
    const orbit = this.sunEl.parentElement!;
    orbit.style.transform = `rotate(${this.turns}deg)`;
    this.label.textContent = LABEL[sun];
    this.root.setAttribute('aria-label', LABEL[sun]);
  }

  /** Briefly highlights a rotate button (hint). */
  flash(rotation: SbRotation): void {
    const b = this.buttons[rotation];
    b.classList.remove('is-hint');
    void b.offsetWidth;
    b.classList.add('is-hint');
  }

  dispose(): void {
    this.root.remove();
  }
}

let injected = false;
function injectStyles(): void {
  if (injected) return;
  injected = true;
  const style = document.createElement('style');
  style.textContent = `
  .sb-compass{position:absolute;left:12px;bottom:calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 10px;border-radius:16px;background:rgba(32,22,48,.82);border:1px solid rgba(255,255,255,.08);backdrop-filter:blur(8px);z-index:6;pointer-events:none}
  .sb-compass__row{display:flex;align-items:center;gap:8px}
  .sb-compass__dial{position:relative;width:56px;height:56px;border-radius:50%;border:1px dashed rgba(255,255,255,.28);background:radial-gradient(circle at 50% 50%,rgba(129,140,248,.18),rgba(49,46,129,.25) 60%,transparent 70%)}
  .sb-compass__mark{position:absolute;font-size:.6rem;font-weight:700;letter-spacing:.05em;color:#d8cfe6;transform:translate(-50%,-50%)}
  .sb-compass__mark--north{left:50%;top:14%}
  .sb-compass__mark--south{left:50%;top:86%}
  .sb-compass__mark--east{left:86%;top:50%}
  .sb-compass__mark--west{left:14%;top:50%}
  .sb-compass__orbit{position:absolute;inset:0;transform:rotate(90deg);transition:transform .55s cubic-bezier(.4,0,.2,1)}
  .sb-compass__dial.is-instant .sb-compass__orbit{transition:none}
  .sb-compass__sun{position:absolute;left:50%;top:-5px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--accent);box-shadow:0 0 10px var(--accent),0 0 22px rgba(251,191,36,.6)}
  .sb-compass__btn{pointer-events:auto;width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:#f8fafc;display:grid;place-items:center;cursor:pointer;transition:background .12s,transform .12s;touch-action:manipulation}
  .sb-compass__btn svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .sb-compass__btn:hover{background:rgba(255,255,255,.16)}
  .sb-compass__btn:active{background:var(--accent);color:#2a1b06;transform:scale(.94)}
  .sb-compass__btn.is-hint{animation:sb-hint 1.6s ease-in-out}
  @keyframes sb-hint{0%,100%{box-shadow:0 0 0 0 rgba(251,191,36,0)}20%,60%{box-shadow:0 0 0 6px rgba(251,191,36,.55);background:rgba(251,191,36,.35)}}
  .sb-compass__label{font-size:.68rem;letter-spacing:.08em;text-transform:uppercase;color:#cdbfe0}
  @media (max-width:600px){.sb-compass{bottom:auto;top:calc(96px + env(safe-area-inset-top,0px))}}
  `;
  document.head.appendChild(style);
}
