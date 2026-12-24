import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

const L: GameAction = 'light-attack';
const H: GameAction = 'heavy-attack';
const G: GameAction = 'grab';

function duel(dx: number, facing: -1 | 1): { world: World; kratos: EntityState; enemy: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== enemy.id) other.x = -500;
  kratos.x = 240;
  kratos.facing = facing;
  Object.assign(enemy, { x: 240 + dx * facing, y: kratos.y, hp: 9999 });
  return { world, kratos, enemy };
}

/** Holds triangle until Kratos leaves the ground after the soldier he launched. */
function ascend(dx: number, facing: -1 | 1) {
  const game = duel(dx, facing);
  for (let n = 0; n < 90 && game.kratos.grounded; n += 1) game.world.step([H]);
  assert.equal(game.kratos.grounded, false, 'Kratos leapt');
  assert.equal(game.enemy.aiState, 'juggle', 'after the launched soldier');
  return game;
}

/** Blows that land on the soldier while square is tapped from tick `from` of the flight on. */
function airCombo(dx: number, facing: -1 | 1, from: number): string[] {
  const { world, kratos, enemy } = ascend(dx, facing);
  const landed: string[] = [];
  let left = 3;
  for (let n = 1; n < 160 && !kratos.grounded; n += 1) {
    const strike = world.peekStrike();
    const press = left > 0 && n >= from && !strike?.queued && n % 2 === 0;
    if (press) left -= 1;
    const { hp } = enemy;
    world.step(press ? [L] : []);
    if (enemy.hp < hp) landed.push(world.peekStrike()?.id ?? 'none');
  }
  return landed;
}

describe('Ascension takes the launched soldier up with Kratos', () => {
  for (const facing of [1, -1] as const) {
    const side = facing > 0 ? 'right' : 'left';
    for (const dx of [30, 45, 60]) {
      it(`the three air squares land on him, launched ${dx} px to the ${side}`, () => {
        assert.deepEqual(airCombo(dx, facing, 12), ['air1', 'air2', 'air3']);
      });
    }
    // Square tapped again during the first lash cuts it before the blade gets this far.
    for (const dx of [75, 90]) {
      it(`the last two land on him, launched ${dx} px to the ${side}`, () => {
        assert.deepEqual(airCombo(dx, facing, 12), ['air2', 'air3']);
      });
    }
  }

  it('and the player has time: the combo still lands started half a second into the flight', () => {
    for (const dx of [30, 45, 60]) assert.equal(airCombo(dx, 1, 30).length, 3, `from ${dx} px`);
  });

  it('an air square holds a soldier at Kratos\' height instead of pushing him over the blades', () => {
    const { world, kratos, enemy } = ascend(45, 1);
    let left = 3;
    for (let n = 1; n < 160 && !kratos.grounded; n += 1) {
      const press = left > 0 && n >= 12 && !world.peekStrike()?.queued && n % 2 === 0;
      if (press) left -= 1;
      const { hp } = enemy;
      world.step(press ? [L] : []);
      if (enemy.hp < hp) assert.ok(kratos.y - enemy.y < 32, `${kratos.y - enemy.y} px over his feet when hit`);
    }
  });

  it('Orion\'s Harpoon still finds him in the air half a second into the flight', () => {
    for (const dx of [30, 60, 90]) {
      const { world, enemy } = ascend(dx, 1);
      for (let n = 0; n < 30; n += 1) world.step([]);
      const { hp } = enemy;
      for (let n = 0; n < 40; n += 1) world.step(n < 3 ? [G] : []);
      assert.ok(hp - enemy.hp >= 25, `caught and slammed from ${dx} px (lost ${hp - enemy.hp})`);
    }
  });

  it('the launcher alone sends him as high as ever', () => {
    const { world, kratos, enemy } = duel(45, 1);
    let top = 0;
    for (let n = 0; n < 90; n += 1) {
      world.step(n < 14 ? [H] : []);
      top = Math.max(top, kratos.y - enemy.y);
    }
    assert.ok(top > 66 && top < 74, `${top} px`);
  });
});
