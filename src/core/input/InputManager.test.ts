// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { InputManager } from './InputManager';

function key(code: string): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
}

describe('InputManager', () => {
  it('dispatches one move at a time and buffers a single extra move while busy', () => {
    const board = document.createElement('div');
    document.body.appendChild(board);
    const input = new InputManager(board, 1);
    const moves: string[] = [];
    input.on('move', (d) => moves.push(d));
    key('ArrowRight'); // dispatched immediately, manager becomes busy
    key('ArrowUp'); // buffered
    key('ArrowDown'); // dropped (buffer full) -> prevents accidental double moves
    expect(moves).toEqual(['east']);
    input.setBusy(false); // move resolved -> flush one buffered move
    expect(moves).toEqual(['east', 'north']);
    input.setBusy(false);
    expect(moves).toEqual(['east', 'north']);
    input.dispose();
    key('ArrowLeft');
    expect(moves).toEqual(['east', 'north']);
  });

  it('maps WASD and action keys, ignores input while disabled', () => {
    const board = document.createElement('div');
    const input = new InputManager(board);
    const moves: string[] = [];
    const actions: string[] = [];
    input.on('move', (d) => moves.push(d));
    input.on('action', (a) => actions.push(a));
    key('KeyW');
    input.setBusy(false);
    key('KeyZ');
    key('KeyR');
    key('Escape');
    expect(moves).toEqual(['north']);
    expect(actions).toEqual(['undo', 'restart', 'pause']);
    input.enabled = false;
    key('KeyA');
    key('KeyH');
    expect(moves).toEqual(['north']);
    expect(actions).toEqual(['undo', 'restart', 'pause']);
    input.dispose();
  });
});
