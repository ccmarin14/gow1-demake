import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EndScreen, endPrompts } from '../src/input/endScreen';

describe('the death and victory screens on a touch screen', () => {
  it('say what a finger does, and to the keyboard and the gamepad what they said', () => {
    for (const device of ['keyboard', 'pad'] as const) {
      assert.deepEqual(endPrompts(device, true), {
        respawn: '[R] REAPARECER EN CHECKPOINT',
        respawnNotice: 'HAS MUERTO - PULSA R PARA REAPARECER',
        victory: '[R] VOLVER A JUGAR  ·  [ESC] MENÚ PRINCIPAL',
      });
      assert.deepEqual([endPrompts(device, false).respawn, endPrompts(device, false).respawnNotice], ['[R] REINTENTAR', 'DERROTA - PULSA R PARA REINTENTAR']);
    }
    for (const checkpoint of [true, false]) {
      for (const text of Object.values(endPrompts('touch', checkpoint))) {
        assert.match(text, /TOCA/);
        assert.doesNotMatch(text, /\[|PULSA R/);
      }
    }
  });

  it('answer once to each finger that comes down while they are shown', () => {
    const screen = new EndScreen();
    assert.equal(screen.restarts(true, false), false);
    assert.equal(screen.restarts(true, true), true);
    assert.equal(screen.restarts(false, false), false, 'he is back');
    assert.equal(screen.restarts(true, false), false, 'another death, no finger');
    assert.equal(screen.restarts(true, true), true);
  });

  it('do not answer to the finger that was already down when he died', () => {
    const screen = new EndScreen();
    assert.equal(screen.restarts(false, true), false, 'down in the fight');
    assert.equal(screen.restarts(true, false), false, 'still down');
    // down on the very frame in which the screen comes up: it was not looking at it
    const other = new EndScreen();
    assert.equal(other.restarts(false, false), false);
    assert.equal(other.restarts(true, true), false);
    assert.equal(other.restarts(true, true), true);
  });
});
