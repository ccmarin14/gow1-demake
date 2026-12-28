import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import type { EntityState, GameAction } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { enterBlockTwo, living, load, steps, until } from './helpers/blocks';

const MIN_X = 504;
const MAX_X = 872;
/** As far as Kratos and an enemy can go inside the block. */
const KRATOS = { left: MIN_X + 20, right: MAX_X - 20 };
const ENEMY = { left: MIN_X + 16, right: MAX_X - 16 };
type Side = 'left' | 'right';
const SIDES: readonly Side[] = ['left', 'right'];
const inward = { left: 1, right: -1 } as const;
const sealOf = (world: World, side: Side) => world.peekSeals()[side === 'left' ? 1 : 2];

/** Block 2 closed, both seals awake, and Kratos on the floor at `x`; the enemies of the wave are kept `away`. */
function ready(x: number, facing: -1 | 1, away = 700) {
  const game = enterBlockTwo();
  const { world, kratos } = game;
  steps(world, 60);
  const [first] = living(world);
  Object.assign(kratos(), { x, facing, vx: 0, invulTicks: 0 });
  const foe = (): EntityState => first;
  for (const enemy of living(world)) Object.assign(enemy, { x: away, vx: 0, aiState: 'hitstun', hitstunTicks: 9999 });
  world.consumeSealStrikes();
  return { ...game, foe };
}

/** Steps and tells every time the seal of `side` goes back to the start of a blow: the height of each one. */
function blows(world: World, side: Side, ticks: number, actions: (tick: number) => GameAction[] = () => []): number[] {
  const heights: number[] = [];
  for (let i = 0; i < ticks; i += 1) {
    world.step(actions(i));
    for (const hit of world.consumeSealStrikes()) if (hit.side === side) heights.push(hit.y);
  }
  return heights;
}

describe('a blade against a closed seal', () => {
  for (const side of SIDES) {
    it(`${side}: strikes it once per attack, where the blade reaches it, and leaves it closed`, () => {
      const { world, kratos } = ready(KRATOS[side], side === 'left' ? -1 : 1);
      const heights = blows(world, side, 40, (i) => (i === 0 ? ['light-attack'] : []));
      assert.equal(heights.length, 1);
      assert.ok(heights[0] < kratos().y && heights[0] > kratos().y - 60, `${heights[0]}`);
      assert.equal(sealOf(world, side).hitY, heights[0]);
      steps(world, 20);
      assert.equal(sealOf(world, side).phase, 'active');
      assert.equal(blows(world, side, 40, (i) => (i === 0 ? ['light-attack'] : [])).length, 1, 'and again with the next one');
    });
  }

  it('does not when it falls short, nor when the seal sleeps', () => {
    const { world } = ready(690, 1);
    assert.deepEqual(blows(world, 'right', 40, (i) => (i === 0 ? ['light-attack'] : [])), []);
    const asleep = load('asleep');
    until(asleep.world, () => asleep.kratos().x >= 380, ['move-right']);
    asleep.world.step(['light-attack']);
    steps(asleep.world, 40);
    assert.deepEqual(asleep.world.consumeSealStrikes(), []);
    assert.equal(asleep.world.peekSeals()[0].phase, 'dormant');
  });
});

describe('a body thrown against a closed seal', () => {
  /** The Toss of a soldier who stands `gap` px from Kratos towards the seal. */
  function toss(side: Side, x: number, hp: number) {
    const facing = side === 'left' ? -1 : 1;
    const game = ready(x, facing, 690);
    const { world, foe, kratos } = game;
    Object.assign(foe(), { x: x + facing * 28, y: kratos().y, hp });
    world.step(['grab']);
    until(world, () => kratos().grabPhase === 'hold' && kratos().grabTicks >= 4);
    world.step(['light-attack']);
    until(world, () => kratos().grabPhase === 'throw' && kratos().grabTicks > CONFIG.player.grab.toss.releaseTick);
    return game;
  }

  for (const side of SIDES) {
    it(`${side}: strikes it once at the height of the body, takes 10 of life from him and drops him at its foot`, () => {
      const { world, foe } = toss(side, side === 'left' ? 580 : 790, 300);
      const thrown = foe().hp;
      const from = foe().y;
      const heights = blows(world, side, 60);
      assert.equal(heights.length, 1);
      assert.ok(heights[0] < from && heights[0] > 150, `${heights[0]}`);
      assert.equal(foe().hp, thrown - 10);
      assert.equal(Math.round(foe().x), ENEMY[side]);
      assert.deepEqual([foe().y, foe().grounded], [262, true]);
    });
  }

  it('strikes it just the same when the throw has already killed him', () => {
    const { world, foe } = toss('right', 790, 5);
    assert.equal(foe().isDead, true);
    assert.equal(blows(world, 'right', 90).length, 1);
    assert.equal(Math.round(foe().x), ENEMY.right);
  });

  it('kills him if it was all the life he had left, once', () => {
    const { world, foe } = toss('right', 790, 300);
    foe().hp = 7;
    const before = world.getCombatStats().totalKills;
    blows(world, 'right', 90);
    assert.deepEqual([foe().isDead, foe().aiState, foe().grounded], [true, 'death', true]);
    assert.equal(world.getCombatStats().totalKills, before + 1);
  });

  it('is not a throw when he only walks into it', () => {
    const { world, foe } = ready(690, 1, 840);
    const { hp } = foe();
    Object.assign(foe(), { vx: 170 });
    assert.deepEqual(blows(world, 'right', 60), []);
    assert.equal(foe().hp, hp);
  });
});

describe('a soldier in the hands of Kratos next to a seal', () => {
  const choices: Record<string, GameAction> = { 'thrown (□)': 'light-attack', 'torn (△)': 'heavy-attack', 'beaten (○)': 'grab' };
  for (const side of SIDES) {
    for (const [name, action] of Object.entries(choices)) {
      it(`${side}, ${name}: never ends up beyond it, and the hand reaches him`, () => {
        const facing = side === 'left' ? -1 : 1;
        const { world, kratos, foe } = ready(KRATOS[side], facing, 690);
        Object.assign(foe(), { x: ENEMY[side], y: kratos().y, hp: 200 });
        world.step(['grab']);
        let held = 0;
        for (let i = 0; i < 260; i += 1) {
          const press = i > 20 && i % 12 === 0;
          world.step(press ? [action] : []);
          assert.ok((foe().x - ENEMY[side]) * inward[side] >= 0, `at ${foe().x} on tick ${i}`);
          assert.ok((kratos().x - KRATOS[side]) * inward[side] >= 0);
          if (kratos().grabPhase === 'hold' && i > 12) {
            held += 1;
            assert.equal(Math.abs(foe().x - kratos().x), CONFIG.player.grab.holdDistancePx);
          }
        }
        assert.ok(held > 0);
      });
    }
  }

  it('Kratos makes that room step by step, never in one jump', () => {
    const { world, kratos, foe } = ready(KRATOS.right, 1, 690);
    Object.assign(foe(), { x: ENEMY.right, y: kratos().y, hp: 200 });
    let last = kratos().x;
    for (let i = 0; i < 20; i += 1) {
      world.step(i === 0 ? ['grab'] : []);
      assert.ok(Math.abs(kratos().x - last) <= CONFIG.player.grab.lungeStepPx, `${last} to ${kratos().x}`);
      last = kratos().x;
    }
  });
});

describe('an arrow against a closed seal', () => {
  for (const side of SIDES) {
    for (const reflected of [false, true]) {
      it(`${side}, ${reflected ? 'sent back by Kratos' : 'from an archer'}: strikes it once at its height and dies there`, () => {
        const { world, kratos } = ready(690, 1);
        kratos().invulTicks = 0;
        const speed = CONFIG.enemy.archer.arrowSpeed * (reflected ? CONFIG.enemy.archer.parryReflectSpeedMult : 1);
        const arrow = world.spawnArrow(side === 'left' ? 560 : 820, 200, side === 'left' ? -speed : speed);
        arrow.reflected = reflected;
        let furthest = 0;
        const heights: number[] = [];
        steps(world, 40, [], () => {
          heights.push(...world.consumeSealStrikes().filter((hit) => hit.side === side).map((hit) => hit.y));
          for (const { x } of world.peekArrows()) furthest = Math.max(furthest, side === 'left' ? MIN_X - x : x - MAX_X);
        });
        assert.deepEqual(heights, [200]);
        assert.ok(furthest <= 0, `${furthest} px beyond`);
        assert.equal(world.peekArrows().length, 0);
      });
    }
  }

  it('flies over the whole ship, and in the short scenarios dies where it did', () => {
    const reach = (scenario: string, x: number): number => {
      const { world, kratos } = load(scenario);
      kratos().x = 30;
      const arrow = world.spawnArrow(x, 100, CONFIG.enemy.archer.arrowSpeed);
      while (arrow.active) world.step([]);
      return arrow.x;
    };
    assert.ok(reach('deck', 600) > 880, 'past x 500 it lasts its whole life');
    assert.ok(reach('deck', 1300) > 1440 && reach('deck', 1300) < 1470);
    assert.ok(reach('archer', 400) > 500 && reach('archer', 400) < 506);
  });
});

describe('what happens to a seal, told once', () => {
  it('names what struck it, for the sparks and the sound', () => {
    const { world } = ready(KRATOS.right, 1);
    const seen: string[] = [];
    world.step(['light-attack']);
    steps(world, 40, [], () => seen.push(...world.consumeSealStrikes().map(({ kind, x }) => `${kind} ${x}`)));
    world.spawnArrow(820, 200, 280);
    steps(world, 40, [], () => seen.push(...world.consumeSealStrikes().map(({ kind, x }) => `${kind} ${x}`)));
    assert.deepEqual(seen, [`blade ${MAX_X}`, `arrow ${MAX_X}`]);
    assert.deepEqual(world.consumeSealStrikes(), []);
  });

  it('is forgotten when the block starts over', () => {
    const { world } = ready(690, 1);
    world.spawnArrow(870, 200, 280);
    world.step([]);
    world.respawnAtCheckpoint();
    assert.deepEqual(world.consumeSealStrikes(), []);
  });
});
