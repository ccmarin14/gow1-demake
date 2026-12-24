import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

/** Kratos looks one way, a soldier stands 40 px behind him; the direction and the button arrive on the same tick. */
function turnAndPress(button: GameAction, facing: -1 | 1, jumping = false) {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== enemy.id) other.x = -500;
  kratos.x = 240;
  kratos.facing = facing;
  Object.assign(enemy, { x: 240 - 40 * facing, y: kratos.y, hp: 9999, aiState: 'hitstun', hitstunTicks: 99 });
  if (jumping) for (let n = 0; n < 10; n += 1) world.step(n === 0 ? ['jump'] : []);
  world.step([facing > 0 ? 'move-left' : 'move-right', button]);
  return { world, kratos, enemy };
}

describe('a direction pressed with the button aims the blow', () => {
  for (const facing of [1, -1] as const) {
    const name = facing > 0 ? 'left' : 'right';
    it(`square turns ${name} and hits the soldier who was behind`, () => {
      const { world, kratos, enemy } = turnAndPress('light-attack', facing);
      assert.equal(kratos.facing, -facing);
      for (let n = 0; n < 20; n += 1) world.step([]);
      assert.equal(enemy.hp, 9999 - 10);
    });

    it(`circle turns ${name} and grabs him instead of the air`, () => {
      const { kratos } = turnAndPress('grab', facing);
      assert.equal(kratos.facing, -facing);
      assert.notEqual(kratos.grabPhase, 'whiff');
      assert.equal(kratos.grabTargetId, 'legionnaire-1');
    });

    for (const button of ['light-attack', 'heavy-attack'] as const) {
      it(`${button} in the air turns ${name} too`, () => {
        assert.equal(turnAndPress(button, facing, true).world.peekStrike()?.facing, -facing);
      });
    }
  }
});
