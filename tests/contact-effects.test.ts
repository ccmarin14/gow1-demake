import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

const L: GameAction = 'light-attack';
const H: GameAction = 'heavy-attack';

/** Soldiers standing at `distances` px in front of Kratos, who looks to `facing`. */
function facingSoldiers(distances: readonly number[], facing: -1 | 1): { world: World; enemies: EntityState[] } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  kratos.x = 240;
  kratos.facing = facing;
  const model = world.peekEntity('legionnaire-1') as EntityState;
  const targets = world.peekTargets() as EntityState[];
  targets.splice(0, targets.length, ...distances.map((d, n) => ({ ...model, id: `soldier-${n}`, x: 240 + d * facing, y: kratos.y, hp: 9999 })));
  return { world, enemies: targets };
}

type Notice = NonNullable<ReturnType<World['consumeStrikeHitNotice']>>;

function noticesOf(world: World, presses: Readonly<Record<number, GameAction>>, ticks: number, each: (notice: Notice, stood: Map<string, number>) => void): number {
  let seen = 0;
  for (let n = 0; n < ticks; n += 1) {
    // Where each one stood as the blade reached him: the blow throws him back on that same tick.
    const stood = new Map(world.peekTargets().map((target) => [target.id, target.x]));
    world.step(presses[n] ? [presses[n]] : []);
    const notice = world.consumeStrikeHitNotice();
    if (!notice) continue;
    seen += 1;
    each(notice, stood);
  }
  return seen;
}

const BLOWS: [string, Record<number, GameAction>, number][] = [
  ['the six squares', { 0: L, 14: L, 32: L, 48: L, 68: L, 94: L }, 170],
  ['triangle', { 0: H }, 60],
  ['the air triangle', { 0: 'jump', 14: H }, 70],
];

describe('a blow shows where it lands', () => {
  for (const [name, presses, ticks] of BLOWS) {
    for (const facing of [1, -1] as const) {
      it(`${name}, facing ${facing > 0 ? 'right' : 'left'}: the sparks jump from the body, not from the tip beyond it`, () => {
        for (const distance of [30, 45, 60, 80]) {
          const { world, enemies: [enemy] } = facingSoldiers([distance], facing);
          const seen = noticesOf(world, presses, ticks, ({ bodies }, stood) => {
            assert.equal(bodies.length, 1);
            const [{ x, y }] = bodies;
            const off = Math.abs(x - (stood.get(enemy.id) ?? NaN));
            assert.ok(off <= CONFIG.combat.target.halfWidth, `${distance} px: ${off.toFixed(0)} px off him`);
            assert.ok(y <= enemy.y + 1 && y >= enemy.y - CONFIG.combat.target.halfHeight * 2 - 1);
          });
          assert.ok(seen > 0, `${distance} px: it hits`);
        }
      });
    }
  }

  it('every soldier caught by the same cut sparks', () => {
    const { world } = facingSoldiers([35, 50, 65], 1);
    let most = 0;
    noticesOf(world, { 0: H }, 50, ({ bodies }, stood) => {
      most = Math.max(most, bodies.length);
      for (const { x } of bodies) assert.ok([...stood.values()].some((at) => Math.abs(at - x) <= CONFIG.combat.target.halfWidth));
    });
    assert.equal(most, 3);
  });
});

describe('a blow weighs what it deals', () => {
  const kinds = (presses: Record<number, GameAction>, y = 0): Set<string> => {
    const { world, enemies: [enemy] } = facingSoldiers([45], 1);
    enemy.y -= y;
    const seen = new Set<string>();
    noticesOf(world, presses, 70, ({ kind }) => seen.add(kind));
    return seen;
  };

  it('the air triangle lands as heavily as the ground one', () => {
    assert.deepEqual(kinds({ 0: 'jump', 14: H }), new Set(['heavy']));
    assert.deepEqual(kinds({ 0: H }), new Set(['heavy']));
  });

  it('the first square stays light and the air square stays an air blow', () => {
    assert.deepEqual(kinds({ 0: L }), new Set(['light']));
    assert.deepEqual(kinds({ 0: 'jump', 28: L }), new Set(['air']));
  });
});

describe('each blow can be told from the one before', () => {
  it('triangle after triangle is another blow, and one blow stays the same from its start to its end', () => {
    const { world } = facingSoldiers([200], 1);
    world.step([H]);
    const first = world.peekStrike();
    for (let n = 0; n < 34; n += 1) {
      world.step([]);
      assert.equal(world.peekStrike(), first);
    }
    world.step([H]);
    for (let n = 0; n < 10; n += 1) world.step([]);
    assert.equal(world.peekStrike()?.id, 'triangle');
    assert.notEqual(world.peekStrike(), first);
  });
});
