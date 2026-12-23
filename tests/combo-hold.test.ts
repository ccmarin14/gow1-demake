import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import type { StrikeState } from '../src/sim/strike';

const L: GameAction = 'light-attack';
const H: GameAction = 'heavy-attack';

function duel(dx: number): { world: World; kratos: EntityState; enemy: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) {
    if (other.id !== enemy.id) other.x = 460;
  }
  kratos.x = 200;
  kratos.facing = 1;
  enemy.x = 200 + dx;
  enemy.y = kratos.y;
  enemy.hp = 9999;
  return { world, kratos, enemy };
}

const strikeOf = (world: World): StrikeState | undefined => world.snapshot().strike as StrikeState | undefined;

interface Fight { hits: { tick: number; strike: string }[]; states: string[] }

/** Plays the combo tapping each button as soon as it is taken; the enemy is free to act. */
function fight(dx: number, presses: readonly GameAction[]): Fight {
  const { world, enemy } = duel(dx);
  const out: Fight = { hits: [], states: [] };
  let next = 0;
  for (let n = 0; n < 320; n += 1) {
    const strike = strikeOf(world);
    const hp = enemy.hp;
    const press = next < presses.length && (n === 0 || (strike !== undefined && !strike.queued && n % 2 === 0));
    world.step(press ? [presses[next++]] : []);
    if (enemy.hp < hp) out.hits.push({ tick: n, strike: strikeOf(world)?.id ?? 'fire' });
    out.states.push(enemy.aiState);
    if (next >= presses.length && !strikeOf(world)) break;
  }
  return out;
}

const COMBOS: [string, GameAction[], string[]][] = [
  ['six squares', [L, L, L, L, L, L], ['square1', 'square2', 'square3', 'square4', 'square5', 'square6']],
  ['Plume after two', [L, L, H], ['square1', 'square2', 'plume']],
  ['Plume after four', [L, L, L, L, H], ['square1', 'square2', 'square3', 'square4', 'plume']],
  ['Spirit after five', [L, L, L, L, L, H], ['square1', 'square2', 'square3', 'square4', 'square5', 'spirit']],
];

describe('a combo holds the enemy it is hitting', () => {
  for (const [name, presses, strikes] of COMBOS) {
    for (const dx of [30, 45, 60]) {
      it(`${name} from ${dx} px: every blow lands and he never recovers in between`, () => {
        const { hits, states } = fight(dx, presses);
        for (const id of strikes) assert.ok(hits.some((h) => h.strike === id), `${id} lands`);
        const between = states.slice(hits[0].tick, hits[hits.length - 1].tick + 1);
        assert.deepEqual([...new Set(between)].filter((s) => s !== 'hitstun' && s !== 'juggle'), []);
      });
    }
  }

  it('stopping the combo lets him go', () => {
    const { world, enemy } = duel(40);
    world.step([L]);
    let freeAt = -1;
    for (let n = 1; n < 60 && freeAt < 0; n += 1) {
      world.step([]);
      if (n > 15 && enemy.aiState !== 'hitstun') freeAt = n;
    }
    assert.ok(freeAt > 0 && freeAt < 40, `free on tick ${freeAt}`);
  });

  it('the first slash of triangle keeps him within reach of the second, from any distance it hits at', () => {
    for (const dx of [30, 45, 60, 70]) {
      const { hits } = fight(dx, [H]);
      assert.equal(hits.length, 2, `two slashes land from ${dx} px`);
    }
  });

  it('a blow that hits behind Kratos throws the enemy away from him, not through him', () => {
    const { world, kratos, enemy } = duel(-60);
    let next = 0;
    for (let n = 0; n < 200 && enemy.vx === 0; n += 1) {
      const strike = strikeOf(world);
      const press = next < 6 && (n === 0 || (strike !== undefined && !strike.queued && n % 2 === 0));
      if (press) next += 1;
      enemy.x = kratos.x - 60;
      enemy.aiState = 'hitstun';
      enemy.hitstunTicks = 9;
      enemy.vx = 0;
      world.step(press ? [L] : []);
    }
    assert.ok(enemy.vx < 0, `thrown back at ${enemy.vx}`);
  });
});
