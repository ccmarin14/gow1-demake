import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config';
import { STRIKES } from '../src/sim/strike';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState } from '../src/sim/types';

/** Jumps (twice when `secondJump` is given), presses triangle on tick `press`; hits on a soldier standing `dx` px ahead. */
function slam(press: number, dx: number, facing: -1 | 1, secondJump?: number): { hits: number; top: number; landed: number } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== enemy.id) other.x = -500;
  kratos.x = 240;
  kratos.facing = facing;
  Object.assign(enemy, { x: 240 + dx * facing, y: kratos.y, hp: 9999 });
  let hits = 0;
  const floor = kratos.y;
  let top = 0;
  let landed = 0;
  world.step(['jump']);
  for (let n = 1; n < 160; n += 1) {
    // He stands still, reeling, for as long as it takes.
    Object.assign(enemy, { aiState: 'hitstun', hitstunTicks: 99, vx: 0 });
    const { hp } = enemy;
    world.step(n === press ? ['heavy-attack'] : n === secondJump ? ['jump'] : []);
    if (n >= press) top = Math.max(top, floor - kratos.y);
    if (enemy.hp < hp) hits += 1;
    if (n > press && kratos.grounded && landed === 0) landed = world.peekStrike()?.tick ?? 0;
    if (n > press && !world.peekStrike()) break;
  }
  return { hits, top, landed };
}

describe('the air triangle hangs where it starts and comes down on whoever is below', () => {
  for (const facing of [1, -1] as const) {
    it(`hits a soldier ahead from any moment of a jump, facing ${facing > 0 ? 'right' : 'left'}`, () => {
      for (const dx of [20, 35, 50, 65]) {
        for (const press of [6, 10, 14, 18, 22]) {
          assert.ok(slam(press, dx, facing).hits > 0, `single jump, tick ${press}, ${dx} px ahead`);
        }
      }
    });
  }

  it('hits from any moment of the double jump too', () => {
    for (const dx of [20, 35, 50]) {
      for (const press of [18, 22, 26, 30, 34, 38, 42]) {
        assert.ok(slam(press, dx, 1, 16).hits > 0, `double jump, tick ${press}, ${dx} px ahead`);
      }
    }
  });

  it('hangs at the height it starts from (GoW 1), or rises to the least height it is allowed at', () => {
    const { minAirHeavyAltitudePx } = CONFIG.combat.feel;
    for (const press of [2, 4, 6, 10, 14]) {
      const { top } = slam(press, 300, 1);
      assert.ok(top <= Math.max(minAirHeavyAltitudePx, 40) + 3, `pressed on tick ${press} he climbs to ${top} px`);
    }
    assert.ok(slam(18, 300, 1, 16).top < 60, 'also right after the second jump');
  });

  it('never goes round the blades standing on the deck: he lands once they have come down', () => {
    const loopEnds = STRIKES.airTriangle.phases.findIndex((p) => p.id === 'dive');
    const down = STRIKES.airTriangle.phases.slice(0, loopEnds).reduce((sum, p) => sum + p.ticks, 0);
    for (let press = 2; press <= 20; press += 1) {
      const { landed } = slam(press, 300, 1);
      assert.ok(landed >= down, `pressed on tick ${press} he lands on tick ${landed}`);
    }
  });

  it('the air squares keep their float', () => {
    assert.equal(CONFIG.combat.feel.hoverVyMin, -140);
    assert.equal(CONFIG.combat.feel.hoverVyMax, 40);
  });
});
