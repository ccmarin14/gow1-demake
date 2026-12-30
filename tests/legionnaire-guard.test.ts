import { strict as assert } from 'node:assert';
import { it } from 'node:test';
import { CONFIG } from '../src/config';
import { stepLegionnaire } from '../src/sim/legionnaire';
import { legionnaireAt } from '../src/sim/scenarios';
import { World } from '../src/sim/world';
import { createHydraState, stepHydra } from '../src/sim/hydra';
import { stepArrows } from '../src/sim/archer';
import type { ArrowState } from '../src/sim/types';

for (const facing of [-1, 1] as const) {
  for (const attack of ['slash', 'heavy_slash'] as const) {
    for (const front of [true, false]) {
      it(`${attack} ${front ? 'in front of' : 'behind'} guard facing ${facing}`, () => {
        const world = new World();
        world.loadScenario('legionnaire');
        const player = world.snapshot().entities.find((entity) => entity.kind === 'player')!;
        player.x = 200;
        player.facing = facing;
        player.guardPhase = 'active';
        player.parryActive = false;
        const enemy = legionnaireAt('guard-test', player.x + (front ? facing : -facing) * 20, player.y, front ? -facing as -1 | 1 : facing);
        enemy.aiState = attack;
        enemy.aiTicks = 1;
        const hp = player.hp;
        stepLegionnaire(enemy, player, [], 1 / 60);
        assert.equal(player.hp, front ? hp : hp - (attack === 'slash' ? CONFIG.enemy.legionnaire.slashDamage : CONFIG.enemy.legionnaire.heavyDamage));
        assert.equal(enemy.aiState, front ? 'recover' : attack);
      });
    }
  }
}

for (const attack of ['hydra_slam', 'hydra_bite'] as const) {
  it(`blocks the hydra ${attack} without losing health`, () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.snapshot().entities.find((entity) => entity.kind === 'player')!;
    const hydra = createHydraState('hydra', 360, player.y);
    player.x = attack === 'hydra_slam' ? 225 : 240;
    player.facing = 1;
    player.grounded = true;
    player.vy = 0;
    player.guardPhase = 'active';
    player.parryActive = false;
    hydra.aiState = attack;
    hydra.aiTicks = attack === 'hydra_slam' ? 8 : 9;
    const hp = player.hp;
    const result = stepHydra(hydra, player, 1 / 60);
    assert.equal(player.hp, hp);
    assert.equal(result.damageDealt, 0);
  });

  it(`does not block the hydra ${attack} from behind`, () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.snapshot().entities.find((entity) => entity.kind === 'player')!;
    const hydra = createHydraState('hydra', 360, player.y);
    player.x = attack === 'hydra_slam' ? 225 : 240;
    player.facing = -1;
    player.grounded = true;
    player.vy = 0;
    player.guardPhase = 'active';
    hydra.aiState = attack;
    hydra.aiTicks = attack === 'hydra_slam' ? 8 : 9;
    const hp = player.hp;
    const result = stepHydra(hydra, player, 1 / 60);
    assert.ok(player.hp < hp);
    assert.ok(result.damageDealt > 0);
  });
}

it('blocks a frontal arrow without losing health', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.snapshot().entities.find((entity) => entity.kind === 'player')!;
  player.facing = 1;
  player.guardPhase = 'active';
  player.parryActive = false;
  const arrow: ArrowState = { id: 'guard-arrow', x: player.x, y: player.y - 26, vx: -10, vy: 0, reflected: false, ageTicks: 0, active: true };
  const hp = player.hp;
  stepArrows([arrow], player, [], 0);
  assert.equal(player.hp, hp);
  assert.equal(arrow.active, false);
});

it('does not block an arrow approaching from behind', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.snapshot().entities.find((entity) => entity.kind === 'player')!;
  player.facing = 1;
  player.guardPhase = 'active';
  player.parryActive = true;
  const arrow: ArrowState = { id: 'rear-arrow', x: player.x, y: player.y - 26, vx: 10, vy: 0, reflected: false, ageTicks: 0, active: true };
  const hp = player.hp;
  stepArrows([arrow], player, [], 0);
  assert.ok(player.hp < hp);
  assert.equal(arrow.reflected, false);
});
