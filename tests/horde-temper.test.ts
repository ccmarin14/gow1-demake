import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { temperOf } from '../src/sim/temper';
import { PLAYER_ID, type EntityState } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { enterBlockFour, enterBlockThree, enterBlockTwo, fighting, living, load, until } from './helpers/blocks';

const { hordes } = CONFIG.enemy.legionnaire;

/** One soldier of `horde` on the open deck, alone with a Kratos who does nothing and cannot die. */
function duel(horde: number | undefined, x: number): { world: World; kratos: EntityState; foe: EntityState } {
  const { world, kratos } = load('deck');
  kratos().x = 300;
  const [foe] = living(world); // the only one of that scenario
  Object.assign(foe, { x, alertRange: 400 });
  if (horde !== undefined) foe.horde = horde;
  return { world, kratos: kratos(), foe };
}

/** Ticks on which he raises his sword in `ticks`, and how long each warning lasts. */
function blows(horde: number | undefined, ticks: number): { raised: number[]; warnings: Set<string> } {
  const { world, kratos, foe } = duel(horde, 340);
  const raised: number[] = [];
  const warnings = new Set<string>();
  let before = foe.aiState;
  let since = 0;
  for (let tick = 0; tick < ticks; tick += 1) {
    kratos.hp = kratos.maxHp;
    world.step([]);
    if (foe.aiState !== before) {
      if (before === 'windup' || before === 'heavy_windup') warnings.add(`${before} ${tick - since}`);
      if (foe.aiState === 'windup' || foe.aiState === 'heavy_windup') raised.push(tick);
      since = tick;
      before = foe.aiState;
    }
  }
  return { raised, warnings };
}

describe('each horde presses harder than the one before', () => {
  it('there is one entry for each block, and every number goes up a little from one to the next', () => {
    assert.equal(hordes.length, CONFIG.map.level1.blocks.length);
    for (let i = 1; i < hordes.length; i += 1) {
      const [before, now] = [hordes[i - 1], hordes[i]];
      assert.ok(now.speed > before.speed && now.speed <= before.speed * 1.12, `speed ${i}`);
      assert.ok(now.holdTicksMin < before.holdTicksMin && now.holdTicksSpan < before.holdTicksSpan, `hold ${i}`);
      assert.ok(now.cooldownTicks < before.cooldownTicks && now.cooldownTicks > 0, `wait ${i}`);
    }
  });

  it('the last one is the cap, and a soldier outside the level is as in the first', () => {
    assert.equal(temperOf({ horde: 9 }), hordes.at(-1));
    assert.equal(temperOf({}), hordes[0]);
  });

  it('the soldiers of a block come with its horde; the archers have none', () => {
    const first = load();
    until(first.world, () => fighting(first.world) && living(first.world).length > 0, ['move-right']);
    [first, enterBlockTwo(), enterBlockThree(), enterBlockFour()].forEach(({ world }, i) => {
      until(world, () => living(world).length > 0);
      for (const enemy of living(world)) assert.equal(enemy.horde, enemy.kind === 'legionnaire' ? i : undefined, `block ${i + 1}`);
    });
  });

  it('they walk to Kratos faster', () => {
    const arrivals = hordes.map((_, horde) => {
      const { world, foe } = duel(horde, 460);
      const ticks = until(world, () => foe.x - 300 <= CONFIG.enemy.legionnaire.standoffRange + 1);
      assert.ok(Math.abs(foe.vx) <= hordes[horde].speed);
      return ticks;
    });
    for (let i = 1; i < arrivals.length; i += 1) assert.ok(arrivals[i] < arrivals[i - 1], arrivals.join());
  });

  it('they strike more often and wait less, with the same warning', () => {
    const all = hordes.map((_, horde) => blows(horde, 3600));
    for (let i = 1; i < all.length; i += 1) {
      assert.ok(all[i].raised.length > all[i - 1].raised.length, all.map(({ raised }) => raised.length).join());
      assert.deepEqual(all[i].warnings, all[0].warnings);
    }
    assert.deepEqual(blows(undefined, 1200), blows(0, 1200));
  });

  it('starting a block over brings the same ones', () => {
    const { world } = enterBlockTwo();
    const kratos = world.peekEntity(PLAYER_ID) as EntityState;
    Object.assign(kratos, { hp: 0, isDead: true });
    for (let i = 0; i < 5; i += 1) world.step([]);
    world.step(['restart']);
    until(world, () => fighting(world) && living(world).length > 0, ['move-right']);
    assert.deepEqual([...new Set(living(world).map(({ horde }) => horde))], [1]);
  });
});
