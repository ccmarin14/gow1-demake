import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config';
import { Simulation } from '../src/sim/engine';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

const R1: GameAction = 'counter';
const { windowTicks, missTicks } = CONFIG.player.guard.counter;

function duel(facing: -1 | 1 = 1, dx = 28): { world: World; kratos: EntityState; enemy: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== enemy.id) other.x = -500;
  kratos.x = 240;
  kratos.facing = facing;
  Object.assign(enemy, { x: 240 + dx * facing, y: kratos.y, facing: -facing, attackFacing: -facing, hp: 9999, aiState: 'hitstun', hitstunTicks: 999 });
  return { world, kratos, enemy };
}

/** The soldier's blade falls now: on this tick, or `delay` ticks later. */
function strikeAt(enemy: EntityState): void {
  Object.assign(enemy, { aiState: 'slash', aiTicks: 0, hitstunTicks: 0, attackHits: [] });
}

/** Presses R1 and lets the blade fall `later` ticks after it. */
function answer(later: number, facing: -1 | 1 = 1): { world: World; kratos: EntityState; enemy: EntityState } {
  const scene = duel(facing);
  const { world, enemy } = scene;
  // On which tick of the slash the blade reaches him.
  const probe = duel(facing);
  strikeAt(probe.enemy);
  let reach = 0;
  while (probe.kratos.hp === 100 && reach < 30) {
    probe.world.step([]);
    reach += 1;
  }
  assert.ok(reach < 30, 'the slash reaches him');
  const press = Math.max(0, reach - 1 - later);
  const start = Math.max(0, later - (reach - 1));
  for (let n = 0; n < 60; n += 1) {
    if (n === start) strikeAt(enemy);
    world.step(n === press ? [R1] : []);
    if (scene.kratos.parryContacts || scene.kratos.hp < 100) break;
  }
  return scene;
}

describe('R1 pressed just before the blow turns it away', () => {
  for (const facing of [1, -1] as const) {
    it(`deflects it from the press to the end of its window, facing ${facing > 0 ? 'right' : 'left'}`, () => {
      for (let later = 0; later < windowTicks; later += 1) {
        const { kratos, enemy } = answer(later, facing);
        assert.equal(kratos.parryContacts, 1, `${later} ticks before the blow`);
        assert.equal(kratos.hp, 100);
        assert.equal(enemy.aiState, 'hitstun');
      }
    });
  }

  it('is too early past its window: the blow lands in full', () => {
    const { kratos } = answer(windowTicks + 1);
    assert.equal(kratos.parryContacts ?? 0, 0);
    assert.ok(kratos.hp < 100);
  });

  it('turns Kratos to the direction pressed with it', () => {
    const { world, kratos } = duel();
    world.step(['move-left', R1]);
    assert.equal(kratos.facing, -1);
  });

  it('cuts a square short like any other defence', () => {
    const { world, kratos } = duel(1, 200);
    world.step(['light-attack']);
    for (let n = 0; n < 4; n += 1) world.step([]);
    world.step([R1]);
    assert.equal(world.peekStrike(), null);
    assert.equal(kratos.parryActive, true);
  });

  it('does nothing in the air nor in a roll', () => {
    for (const before of ['jump', 'dodge'] as const) {
      const { world, kratos } = duel(1, 200);
      world.step([before]);
      for (let n = 0; n < 4; n += 1) world.step([]);
      world.step([R1]);
      assert.equal(kratos.guardPhase, 'none', before);
    }
  });

  it('slows time for a moment, as the guard tapped in time does', () => {
    const sim = new Simulation();
    sim.world.loadScenario('legionnaire');
    const kratos = sim.world.peekEntity(PLAYER_ID) as EntityState;
    sim.fixedStep([]);
    sim.world.spawnArrow(kratos.x, kratos.y - 26, 0);
    sim.fixedStep([R1]);
    assert.equal(kratos.parryContacts, 1);
    assert.ok(sim.advance(100, []) <= 3);
  });

  it('has no blow of its own: square after it is square 1', () => {
    const { world, enemy } = answer(2);
    const { hp } = enemy;
    for (let n = 0; n < 40; n += 1) world.step([]);
    assert.equal(enemy.hp, hp);
    world.step(['light-attack']);
    assert.equal(world.peekStrike()?.id, 'square1');
  });

  it('leaves Kratos free as soon as the blow is turned away', () => {
    for (const [button, done] of [
      ['light-attack', (w: World) => w.peekStrike()?.id === 'square1'],
      ['dodge', (_: World, k: EntityState) => k.rollPhase !== 'none'],
      ['jump', (_: World, k: EntityState) => !k.grounded],
    ] as [GameAction, (w: World, k: EntityState) => boolean][]) {
      const { world, kratos } = answer(2);
      world.step([]);
      world.step([button]);
      for (let n = 0; n < windowTicks && !done(world, kratos); n += 1) world.step([]);
      assert.ok(done(world, kratos), button);
    }
  });

  it('pressed while a blow freezes the world, it comes out as it thaws', () => {
    const { world, kratos, enemy } = duel(1, 40);
    enemy.hitstunTicks = 0;
    world.step(['light-attack']);
    for (let n = 0; n < 20 && enemy.hp === 9999; n += 1) world.step([]);
    world.step([R1]);
    for (let n = 0; n < CONFIG.combat.feel.heavyExtraHitstop + 6 && !kratos.parryActive; n += 1) world.step([]);
    assert.equal(kratos.parryActive, true);
  });

  it('turns away two soldiers in the same window', () => {
    const { world, kratos, enemy } = duel();
    const second = { ...enemy, id: 'second', x: enemy.x + 6, attackHits: [] } as EntityState;
    (world.peekTargets() as EntityState[]).push(second);
    strikeAt(enemy);
    strikeAt(second);
    for (let n = 0; n < 12; n += 1) world.step(n === 0 ? [R1] : []);
    assert.equal(kratos.hp, 100);
    assert.equal(kratos.parryContacts, 2);
  });
});

describe('R1 with no blow to turn away has a price', () => {
  it('leaves him open and stuck for a while: no blow, roll, jump, guard or second R1', () => {
    for (const button of ['light-attack', 'heavy-attack', 'grab', 'dodge', 'jump', 'guard', R1] as GameAction[]) {
      const { world, kratos } = duel(1, 200);
      const { x, y } = kratos;
      world.step([R1]);
      for (let n = 1; n < windowTicks + missTicks - 1; n += 1) {
        world.step(n % 3 === 0 ? [button] : []);
        assert.equal(world.peekStrike(), null, `${button} on tick ${n}`);
        assert.equal(kratos.grabPhase, 'none');
        assert.equal(kratos.rollPhase, 'none');
        assert.deepEqual([kratos.x, kratos.y], [x, y]);
        if (n > windowTicks) assert.equal(kratos.parryActive, false, `${button} on tick ${n}`);
        if (n > windowTicks) assert.equal(kratos.guardPhase, 'recovery');
      }
    }
  });

  it('mashed, it turns away less than half of the ticks', () => {
    const { world, kratos } = duel(1, 200);
    let safe = 0;
    for (let n = 0; n < 300; n += 1) {
      world.step(n % 2 ? [] : [R1]);
      if (kratos.parryActive) safe += 1;
    }
    assert.ok(safe < 120, `${safe} of 300`);
  });

  it('a square pressed as it ends comes out when he is free', () => {
    const { world } = duel(1, 200);
    world.step([R1]);
    for (let n = 1; n < windowTicks + missTicks - 4; n += 1) world.step([]);
    world.step(['light-attack']);
    for (let n = 0; n < 6 && !world.peekStrike(); n += 1) world.step([]);
    assert.equal(world.peekStrike()?.id, 'square1');
  });

  it('a hit taken in it is not stretched by it', () => {
    const { world, kratos, enemy } = duel();
    world.step([R1]);
    for (let n = 0; n < windowTicks; n += 1) world.step([]);
    strikeAt(enemy);
    for (let n = 0; n < 30 && kratos.hp === 100; n += 1) world.step([]);
    assert.ok(kratos.hp < 100);
    world.step([]);
    assert.equal(kratos.guardPhase, 'none');
  });
});

describe('L1 keeps its two uses', () => {
  it('tapped in time still turns the blow away, and held it blocks', () => {
    for (const held of [3, 14]) {
      const { world, kratos, enemy } = duel();
      for (let n = 0; n < held; n += 1) world.step(['guard']);
      strikeAt(enemy);
      Object.assign(enemy, { aiTicks: 0 });
      for (let n = 0; n < 10; n += 1) world.step(['guard']);
      assert.equal(kratos.hp, 100);
      if (held > 10) assert.equal(kratos.parryContacts ?? 0, 0);
    }
  });
});
