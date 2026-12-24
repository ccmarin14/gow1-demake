import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PLAYER_ID, type EntityState, type GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

const FLOOR = 262;

/** Kratos at the checkpoint of its scenario, already reached. */
function atCheckpoint(): { world: World; kratos: EntityState; steps: (ticks: number, actions?: GameAction[]) => void } {
  const world = new World();
  world.loadScenario('checkpoint');
  world.activateCheckpoint('chk-test');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  kratos.x = 180;
  const steps = (ticks: number, actions: GameAction[] = []) => { for (let i = 0; i < ticks; i += 1) world.step(actions); };
  return { world, kratos, steps };
}

/** The two ways back: alive from the pause menu, and with the restart button after dying. */
const WAYS = {
  'from the pause': (world: World) => { world.respawnAtCheckpoint(); },
  'after dying': (world: World) => {
    Object.assign(world.peekEntity(PLAYER_ID)!, { hp: 0, isDead: true });
    world.step([]);
    world.step(['restart']);
  },
};

for (const [way, goBack] of Object.entries(WAYS)) {
  describe(`going back to the checkpoint ${way}`, () => {
    for (const kind of ['legionnaire', 'archer'] as const) {
      it(`lets go of the ${kind} Kratos was swinging, back on the floor and free to fight`, () => {
        const { world, kratos, steps } = atCheckpoint();
        const enemy = world.spawnEnemy(kind, 204, -1);
        world.step(['grab']);
        steps(10);
        world.step(['light-attack']);
        steps(8);
        assert.deepEqual([enemy.aiState, enemy.y], ['grabbed', FLOOR - 12], 'in the air, on the blades');
        goBack(world);
        steps(20);
        assert.notEqual(enemy.aiState, 'grabbed');
        assert.deepEqual([enemy.y, enemy.grounded], [FLOOR, true]);
        Object.assign(enemy, { x: kratos.x + 24, hitstunTicks: 0 });
        kratos.facing = 1;
        world.step(['grab']);
        assert.equal(kratos.grabTargetId, enemy.id, 'he can be grabbed again');
      });
    }

    it('does not go on with the roll', () => {
      const { world, kratos, steps } = atCheckpoint();
      world.step(['dodge-right']);
      steps(3);
      assert.notEqual(kratos.rollPhase, 'none');
      goBack(world);
      assert.equal(kratos.rollPhase, 'none');
      steps(3, ['move-right']);
      assert.ok(kratos.x > 180, 'he obeys at once');
    });

    it('is not waited for by the arrow that was on its way', () => {
      const { world, kratos, steps } = atCheckpoint();
      const archer = world.spawnEnemy('archer', 330, -1);
      for (let i = 0; i < 300 && !world.peekArrows().some((arrow) => arrow.active && arrow.x < 260); i += 1) world.step([]);
      assert.ok(world.peekArrows().length > 0);
      archer.x = 470;
      goBack(world);
      assert.equal(world.peekArrows().length, 0);
      steps(20);
      assert.equal(kratos.hp, kratos.maxHp);
    });

    it('does not carry the blow he was taking', () => {
      const { world, kratos, steps } = atCheckpoint();
      Object.assign(kratos, { hitstunTicks: 20, hurtInvulTicks: 40, vx: -160, hp: 30 });
      steps(2);
      goBack(world);
      assert.deepEqual([kratos.x, kratos.vx, kratos.hitstunTicks, kratos.hurtInvulTicks, kratos.hp], [180, 0, 0, 0, kratos.maxHp]);
      steps(3, ['move-right']);
      assert.ok(kratos.x > 180, 'he obeys at once');
    });
  });
}

it('a restart button held down goes back to the checkpoint once, and not on to the start of the level', () => {
  const { world, kratos, steps } = atCheckpoint();
  Object.assign(kratos, { hp: 0, isDead: true });
  world.step([]);
  steps(12, ['restart']);
  assert.equal(world.peekEntity(PLAYER_ID), kratos);
  assert.equal(world.getActiveCheckpoint()?.id, 'chk-test');
  steps(1);
  world.step(['restart']);
  assert.equal(world.getActiveCheckpoint(), undefined, 'a new press, alive, still restarts the level');
});
