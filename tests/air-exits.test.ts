import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

const L: GameAction = 'light-attack';
const H: GameAction = 'heavy-attack';

function jump(blow: GameAction | null, at = 10): { world: World; kratos: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  for (const other of world.peekTargets() as EntityState[]) other.x = -500;
  kratos.x = 240;
  kratos.mp = 100;
  world.step(['jump']);
  for (let n = 1; n < at; n += 1) world.step([]);
  if (blow) {
    world.step([blow]);
    assert.ok(world.peekStrike()?.id.startsWith('air'));
  }
  return { world, kratos };
}

/** Ticks a jump with this blow takes to land, untouched. */
function flight(blow: GameAction | null, at?: number): number {
  const { world, kratos } = jump(blow, at);
  let ticks = 0;
  for (; !kratos.grounded; ticks += 1) world.step([]);
  return ticks;
}

describe('an air blow never swallows a defence', () => {
  for (const blow of [L, H]) {
    it(`magic cuts ${blow} in the air on the spot, and holds him there`, () => {
      const { world, kratos } = jump(blow);
      for (let n = 0; n < 4; n += 1) world.step([]);
      world.step(['magic']);
      assert.notEqual(kratos.magicPhase, 'none');
      assert.equal(world.peekStrike(), null);
      const { y } = kratos;
      for (let n = 0; n < 20; n += 1) world.step([]);
      assert.equal(kratos.y, y);
    });
  }

  it('magic also comes out of the flight of Ascension', () => {
    const { world, kratos } = jump(null, 0);
    while (!kratos.grounded) world.step([]);
    for (let n = 0; n < 90 && world.peekStrike()?.id !== 'ascension'; n += 1) world.step([H]);
    for (let n = 0; n < 12; n += 1) world.step([]);
    world.step(['magic']);
    assert.notEqual(kratos.magicPhase, 'none');
  });

  it('without mana the blow goes on', () => {
    const { world, kratos } = jump(L);
    kratos.mp = 0;
    world.step([]);
    world.step(['magic']);
    assert.equal(world.peekStrike()?.id, 'air1');
  });

  for (const [name, blow, at] of [['a plain jump', null, 10], ['an air square', L, 26], ['an air triangle', H, 14]] as const) {
    it(`a roll pressed just before landing from ${name} rolls on the deck at once`, () => {
      const total = flight(blow, at);
      for (const early of [2, 5, 8]) {
        const { world, kratos } = jump(blow, at);
        for (let n = 0; n < total - early; n += 1) world.step([]);
        assert.equal(kratos.grounded, false);
        world.step(['dodge']);
        for (let n = 0; n < early; n += 1) world.step([]);
        assert.notEqual(kratos.rollPhase, 'none', `${early} ticks before`);
      }
    });
  }

  it('a guard held on the way down is up as soon as he lands from an air triangle', () => {
    const { world, kratos } = jump(H, 14);
    while (!kratos.grounded) world.step(['guard']);
    for (let n = 0; n < 1; n += 1) world.step(['guard']);
    assert.notEqual(kratos.guardPhase, 'none');
  });

  it('a jump asked for high up, already spent by the blow, does not come back on the deck', () => {
    const { world, kratos } = jump(H, 10);
    world.step([]);
    world.step(['jump']);
    while (!kratos.grounded) world.step([]);
    for (let n = 0; n < 12; n += 1) {
      world.step([]);
      assert.equal(kratos.grounded, true, `${n} ticks after landing`);
    }
  });
});
