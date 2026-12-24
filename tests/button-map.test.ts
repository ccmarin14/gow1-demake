import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PAD_ACTIONS, KEY_NAMES } from '../src/input/buttonMap';
import { DOMAIN_ACTIONS } from '../src/sim/types';
import type { GameAction } from '../src/sim/types';
import { moveGroups } from '../src/ui/menu/menuModel';
import { buttonLabel } from '../src/ui/menu/menuScreens';
import { World } from '../src/sim/world';

/** The buttons of the first game: action, key, standard gamepad button and the name each device shows. */
const BUTTONS: [GameAction, string, number, string][] = [
  ['jump', 'K', 0, '✕'],
  ['grab', 'L', 1, '○'],
  ['light-attack', 'J', 2, '□'],
  ['heavy-attack', 'I', 3, '△'],
  ['guard', 'Q', 4, 'L1'],
  ['counter', 'U', 5, 'R1'],
  ['magic', 'E', 6, 'L2'],
  ['context-action', 'O', 7, 'R2'],
];

describe('every button does what it did on PlayStation 2', () => {
  for (const [action, key, pad, name] of BUTTONS) {
    it(`${name} is ${action}, on the keyboard and on the gamepad`, () => {
      assert.deepEqual(KEY_NAMES[action], [key]);
      assert.deepEqual(PAD_ACTIONS.filter(([index]) => index === pad), [[pad, action]]);
      assert.equal(PAD_ACTIONS.filter(([, other]) => other === action).length, 1);
    });
  }

  it('no key does two things', () => {
    const keys = DOMAIN_ACTIONS.flatMap((action) => KEY_NAMES[action].map(String));
    assert.equal(new Set(keys).size, keys.length);
  });

  it('the menus and the prompts name R1 and R2 by the key or button in hand', () => {
    assert.deepEqual((['keyboard', 'pad', 'touch'] as const).map((device) => buttonLabel('r1', device)), ['U', 'R1', 'R1']);
    assert.deepEqual((['keyboard', 'pad', 'touch'] as const).map((device) => buttonLabel('r2', device)), ['O', 'R2', 'R2']);
  });
});

describe('the list of moves', () => {
  const moves = moveGroups(true).flatMap((group) => group.moves);

  it('teaches the counter with R1', () => {
    assert.deepEqual(moves.find((move) => move.name === 'Desvío')?.combo, [{ button: 'r1' }]);
  });

  it('asks for L1 only to guard: no move is L1 and another button', () => {
    for (const { name, combo } of moves) {
      if (combo.some(({ button }) => button === 'l1')) assert.equal(combo.length, 1, name);
    }
  });
});

describe('triangle with the guard up', () => {
  it('launches nobody: the launcher is triangle held, and nothing else', () => {
    const world = new World();
    world.loadScenario('legionnaire');
    for (let n = 0; n < 12; n += 1) world.step(['guard']);
    for (let n = 0; n < 60; n += 1) {
      world.step(['guard', 'heavy-attack']);
      assert.equal(world.peekStrike(), null);
    }
  });
});

describe('chests', () => {
  it('open with R2, not with R1', () => {
    for (const [action, state] of [['counter', 'closed'], ['context-action', 'opening']] as const) {
      const world = new World();
      world.loadScenario('chest');
      const kratos = world.peekEntity('player')!;
      const [chest] = world.peekChests();
      kratos.x = chest.x;
      kratos.y = chest.y;
      world.step([action]);
      assert.equal(world.peekChests()[0].state, state, action);
    }
  });
});
