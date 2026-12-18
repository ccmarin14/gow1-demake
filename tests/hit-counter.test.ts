import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import type { EntityState } from '../src/sim/types';
import { World, orbMultiplierForImpactCount } from '../src/sim/world';

describe('impact and orb multiplier chain', () => {
  it('adds points for connected impacts and resets them with a new world', () => {
    const world = new World();
    world.loadScenario('legionnaire');
    world.step(['light-attack']);
    for (let i = 0; i < 30 && world.getCombatStats().impactCount === 0; i += 1) {
      world.step([]);
    }
    assert.ok(world.getCombatStats().impactCount > 0);
    assert.ok(world.getCombatStats().points >= 10);

    world.reset();
    assert.equal(world.getCombatStats().points, 0);
  });

  it('uses 1, 2, 3 and 4 at 0, 10, 25 and 50 impacts', () => {
    assert.equal(orbMultiplierForImpactCount(0), 1);
    assert.equal(orbMultiplierForImpactCount(9), 1);
    assert.equal(orbMultiplierForImpactCount(10), 2);
    assert.equal(orbMultiplierForImpactCount(24), 2);
    assert.equal(orbMultiplierForImpactCount(25), 3);
    assert.equal(orbMultiplierForImpactCount(49), 3);
    assert.equal(orbMultiplierForImpactCount(50), 4);
  });

  for (const { previousHits, multiplier } of [
    { previousHits: 0, multiplier: 1 },
    { previousHits: 9, multiplier: 2 },
    { previousHits: 24, multiplier: 3 },
    { previousHits: 49, multiplier: 4 },
  ]) {
    it(`drops and credits ×${multiplier} red orbs when the killing blow reaches that tier`, () => {
      const world = new World();
      world.loadScenario('legionnaire');
      const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire') as EntityState;
      assert.ok(enemy, 'fixture contains the starting legionnaire');
      enemy.hp = 1;
      // Seed only the earlier combo; the last impact, death and collection run through World.step.
      world['registerImpacts'](previousHits);

      const { dropPerLegionnaire, redOrbValue } = CONFIG.economy.orbs;
      world.step(['light-attack']);
      for (let i = 0; i < 30 && world.snapshot().orbs.length === 0; i += 1) {
        world.step([]);
      }

      assert.equal(world.getCombatStats().impactCount, previousHits + 1);
      assert.equal(world.getCombatStats().orbMultiplier, multiplier);
      const orbs = world.snapshot().orbs;
      assert.equal(orbs.filter((orb) => orb.type === 'red').length, dropPerLegionnaire.red * multiplier);
      assert.equal(orbs.filter((orb) => orb.type === 'green').length, dropPerLegionnaire.green);
      assert.equal(orbs.filter((orb) => orb.type === 'blue').length, dropPerLegionnaire.blue);
      assert.equal(new Set(orbs.map((orb) => orb.id)).size, orbs.length);

      for (let i = 0; i < 60; i += 1) world.step([]);
      assert.equal(world.getCombatStats().redOrbs, dropPerLegionnaire.red * multiplier * redOrbValue);
      assert.equal(world.getCombatStats().totalKills, 1, 'death is awarded only once');
    });
  }

  it('resets the chain after two seconds without another impact', () => {
    const world = new World();
    world.loadScenario('legionnaire');
    world.step(['light-attack']);
    for (let i = 0; i < 30 && world.getCombatStats().impactCount === 0; i += 1) {
      world.step([]);
    }
    assert.ok(world.getCombatStats().impactCount > 0, 'a connected strike starts the chain');

    for (let i = 0; i < CONFIG.combat.impactChain.resetTicks + 1; i += 1) {
      world.step([]);
    }
    assert.equal(world.getCombatStats().impactCount, 0);
  });

  it('resets the chain when the player receives damage', () => {
    const world = new World();
    world.loadScenario('legionnaire');
    world.step(['light-attack']);
    for (let i = 0; i < 30 && world.getCombatStats().impactCount === 0; i += 1) {
      world.step([]);
    }
    assert.ok(world.getCombatStats().impactCount > 0);
    for (let i = 0; i < 80 && world.snapshot().strike; i += 1) {
      world.step([]);
    }
    const hpBefore = world.snapshot().entities.find((entity) => entity.kind === 'player')?.hp;
    assert.notEqual(hpBefore, undefined);
    let tookDamage = false;
    for (let i = 0; i < 300; i += 1) {
      world.step([]);
      const hpNow = world.snapshot().entities.find((entity) => entity.kind === 'player')?.hp;
      if (hpNow !== undefined && hpNow < (hpBefore ?? hpNow)) {
        tookDamage = true;
        break;
      }
    }
    assert.ok(tookDamage, 'the legionnaire reaches Kratos and deals damage');
    assert.equal(world.getCombatStats().impactCount, 0);
  });
});
