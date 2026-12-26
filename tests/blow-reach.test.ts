import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STRIKES, strikeHitSegments, strikeLength } from '../src/sim/strike';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

const KEY: Record<string, GameAction> = { L: 'light-attack', H: 'heavy-attack' };

function arena(dx: number, facing: -1 | 1): { world: World; kratos: EntityState; enemy: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== enemy.id) other.x = -500;
  Object.assign(kratos, { x: 240, facing, mp: 100, hp: 9999 });
  Object.assign(enemy, { x: 240 + dx * facing, y: kratos.y, hp: 9999 });
  return { world, kratos, enemy };
}

/** The blows that hurt the soldier when `combo` is pressed every `pace` ticks. */
function landed(combo: string, pace: number, dx: number, facing: -1 | 1): string[] {
  const { world, enemy } = arena(dx, facing);
  const out: string[] = [];
  for (let n = 0; n < pace * combo.length + 150; n += 1) {
    const { hp } = enemy;
    world.step(n % pace === 0 && n / pace < combo.length ? [KEY[combo[n / pace]]] : []);
    if (enemy.hp < hp) out.push(world.peekStrike()?.id ?? 'fire');
  }
  return out;
}

describe('a combo that starts on a soldier does not run short of him', () => {
  for (const facing of [1, -1] as const) {
    it(`every square lands from arm's length to the end of the first one (facing ${facing})`, () => {
      for (const dx of [28, 40, 55, 70, 85, 100]) {
        assert.deepEqual([...new Set(landed('LLLLLL', 18, dx, facing))], ['square1', 'square2', 'square3', 'square4', 'square5', 'square6'], `at ${dx} px`);
      }
    });

    it(`Plume lands both cuts from the same distances (facing ${facing})`, () => {
      for (const dx of [28, 40, 55, 70, 85, 100]) {
        assert.ok(landed('LLH', 18, dx, facing).filter((id) => id === 'plume').length >= 2, `at ${dx} px`);
      }
    });
  }
});

describe('the third air square comes down to the deck line, as in the original', () => {
  it('its last cut passes at the height of his feet', () => {
    const def = STRIKES.air3;
    let lowest = -99;
    for (let tick = 0; tick < strikeLength(def); tick += 1) for (const segment of strikeHitSegments(def, tick)) for (const [, y] of segment) lowest = Math.max(lowest, y);
    assert.ok(lowest >= -10 && lowest <= 4, `${lowest}`);
  });

  it('it reaches a standing soldier from a single jump, whenever the combo starts', () => {
    for (const facing of [1, -1] as const) {
      for (const first of [4, 8, 12, 16, 20]) {
        for (const dx of [45, 60, 75, 90]) {
          // (started at that moment, he hangs over the top of the jump: a soldier right under him is still too low)
          if (first === 8 && dx === 45) continue;
          const { world, enemy } = arena(dx, facing);
          const hits: string[] = [];
          for (let n = 0; n < 75; n += 1) {
            enemy.x = 240 + dx * facing;
            const { hp } = enemy;
            const since = n - first;
            world.step(n === 0 ? ['jump'] : since >= 0 && since % 8 === 0 && since <= 16 ? ['light-attack'] : []);
            if (enemy.hp < hp) hits.push(world.peekStrike()?.id ?? '-');
          }
          assert.ok(hits.includes('air3'), `first on ${first}, ${dx} px: ${hits}`);
        }
      }
    }
  });
});

describe('the wave of the Ira cast in the air', () => {
  const shocks = (altitude: number, dx: number, up = 0): number => {
    const { world, kratos, enemy } = arena(dx, 1);
    const floor = kratos.y;
    if (altitude > 0) Object.assign(kratos, { y: floor - altitude, grounded: false });
    if (up) Object.assign(enemy, { y: floor - up });
    let n = 0;
    for (let t = 0; t < 84; t += 1) {
      const { hp } = enemy;
      if (up) Object.assign(enemy, { y: floor - up, vy: 0 });
      world.step(t === 0 ? ['magic'] : []);
      if (enemy.hp < hp) n += 1;
    }
    return n;
  };

  it('shocks the soldier it is drawn across, from the height of a jump', () => {
    for (const altitude of [12, 24, 36]) assert.ok(shocks(altitude, 40) >= shocks(0, 40) - 1, `${altitude} px up: ${shocks(altitude, 40)}`);
  });

  it('passes over a soldier who is wholly below it', () => {
    assert.equal(shocks(75, 40), 0);
  });

  it('is the same as ever on the deck', () => {
    assert.equal(shocks(0, 0), 14);
  });
});
