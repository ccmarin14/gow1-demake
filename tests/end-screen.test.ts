import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EndScreen, endPrompts, victoryWords } from '../src/input/endScreen';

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

describe('the victory screen', () => {
  const stats = { totalKills: 33, redOrbs: 480, points: 0, chestsOpened: 0, totalChests: 0, rank: 'HÉROE DEL OLIMPO', impactCount: 0, orbMultiplier: 1 };

  it('of the hordes tells what happened there: no Hydra, and no chests where there are none', () => {
    const { title, count } = victoryWords(stats, true);
    assert.equal(title, 'TODAS LAS HORDAS HAN CAÍDO');
    assert.equal(count, 'ENEMIGOS ABATIDOS: 33\nORBES ROJOS RECOLECTADOS: 480\n\nRANGO DE COMBATE: ★ HÉROE DEL OLIMPO ★');
  });

  it('of the Hydra says what it said', () => {
    const { title, count } = victoryWords({ ...stats, chestsOpened: 1, totalChests: 4 }, false);
    assert.equal(title, 'LA HIDRA DE CORAL HA SIDO DERROTADA EN LA PROA');
    assert.equal(victoryWords(stats, true, true).title, 'LAS HORDAS Y LA HIDRA HAN CAÍDO');
    assert.equal(count, 'ENEMIGOS ABATIDOS: 33\nORBES ROJOS RECOLECTADOS: 480\nCOFRES DESCUBIERTOS: 1 / 4\n\nRANGO DE COMBATE: ★ HÉROE DEL OLIMPO ★');
  });
});
