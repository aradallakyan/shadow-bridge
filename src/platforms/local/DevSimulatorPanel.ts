import type { PlatformManager } from '../core/PlatformManager';
import type { LocalAdapter, SimulatedInterstitialOutcome, SimulatedRewardedOutcome } from './LocalAdapter';

/**
 * DEVELOPMENT ONLY panel for the local SDK simulator. Toggle with F9.
 * Loaded through a dynamic import guarded by import.meta.env.DEV, so it is
 * never part of a production bundle.
 */
export function mountDevSimulatorPanel(manager: PlatformManager, adapter: LocalAdapter): () => void {
  const panel = document.createElement('div');
  panel.className = 'sb-dev-sim';
  panel.hidden = true;
  panel.style.cssText =
    'position:fixed;right:8px;bottom:8px;z-index:100000;width:290px;max-height:70vh;overflow:auto;padding:10px;border-radius:10px;background:#120f1d;color:#eee;font:12px/1.4 system-ui;box-shadow:0 6px 30px #0008;border:1px solid #fbbf24';
  const title = document.createElement('div');
  title.textContent = 'Local SDK simulator (dev only, F9)';
  title.style.cssText = 'font-weight:700;color:#fbbf24;margin-bottom:6px';

  const select = <T extends string>(label: string, options: T[], get: () => T, set: (v: T) => void): HTMLElement => {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;justify-content:space-between;gap:6px;margin:3px 0';
    row.textContent = label;
    const s = document.createElement('select');
    for (const o of options) s.add(new Option(o, o, false, o === get()));
    s.addEventListener('change', () => set(s.value as T));
    row.appendChild(s);
    return row;
  };
  const button = (label: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'margin:2px;padding:3px 6px;font:inherit;cursor:pointer';
    b.addEventListener('click', fn);
    return b;
  };

  const status = document.createElement('div');
  status.style.cssText = 'margin:6px 0;color:#9ca3af';
  const log = document.createElement('pre');
  log.style.cssText = 'margin:0;white-space:pre-wrap;max-height:180px;overflow:auto;color:#c4b5fd';
  const refresh = (): void => {
    const reasons = [...manager.pause.active].join(', ') || 'none';
    status.textContent = `pause reasons: ${reasons} | ad busy: ${manager.ads.busy} | forced mute: ${manager.forcedMute}`;
    log.textContent = adapter.events.slice(-14).join('\n');
  };

  panel.append(
    title,
    select<SimulatedRewardedOutcome>('Rewarded result', ['rewarded', 'cancelled', 'unavailable', 'error', 'hang'], () => adapter.sim.rewarded, (v) => (adapter.sim.rewarded = v)),
    select<SimulatedInterstitialOutcome>('Interstitial result', ['completed', 'unavailable', 'error', 'hang'], () => adapter.sim.interstitial, (v) => (adapter.sim.interstitial = v)),
    button('Platform pause', () => adapter.simulatePause()),
    button('Platform resume', () => adapter.simulateResume()),
    button('Toggle platform mute', () => adapter.setPlatformMuted(!adapter.platformMuted)),
    button('Test rewarded ad', () => void manager.ads.showRewarded().then((r) => console.info('[sim] rewarded ->', r))),
    status,
    log,
  );
  document.body.appendChild(panel);

  const offs = [adapter.onLog(refresh), manager.pause.onChange(refresh)];
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'F9') return;
    e.preventDefault();
    panel.hidden = !panel.hidden;
    refresh();
  };
  window.addEventListener('keydown', onKey);
  const timer = window.setInterval(() => {
    if (!panel.hidden) refresh();
  }, 250);
  refresh();
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('keydown', onKey);
    for (const off of offs) off();
    panel.remove();
  };
}
