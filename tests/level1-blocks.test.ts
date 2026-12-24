import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { SEAL_TICKS, SEAL_WIDTH } from '../src/sim/seal';
import type { GameAction } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { clearBlock, fighting, killAll, living, load, steps, until } from './helpers/blocks';

const phases = (world: World) => world.peekSeals().map((seal) => seal.phase);
const START = 100;

describe('block 1 of level1', () => {
  it('waits with its exit asleep and nobody on the deck until Kratos goes in', () => {
    const { world, kratos } = load();
    until(world, () => kratos().x >= 150, ['move-right']);
    steps(world, 60);
    assert.deepEqual(world.peekSeals().map(({ x, outward, phase }) => ({ x, outward, phase })), [{ x: 400, outward: 1, phase: 'dormant' }]);
    assert.equal(world.peekTargets().length, 0);
    assert.equal(world.peekWave(), null);
    assert.equal(world.peekArena()?.active, false);
  });

  it('closes when Kratos crosses x 170: the exit wakes up and he cannot leave', () => {
    const { world, kratos } = load();
    until(world, () => kratos().x >= 170, ['move-right']);
    world.step([]);
    assert.deepEqual(phases(world), ['active']);
    assert.deepEqual([world.peekArena()?.active, world.peekArena()?.minX, world.peekArena()?.maxX], [true, 0, 400]);
    let furthest = 0;
    steps(world, 400, ['move-right', 'dodge-right'], () => { killOnFirstWave(world); furthest = Math.max(furthest, kratos().x); });
    assert.ok(furthest <= 400, `${furthest}`);
  });

  it('sends its five soldiers in two waves: two ahead, then one behind and two ahead', () => {
    const { world } = load();
    until(world, () => fighting(world), ['move-right']);
    const born: [string, number, number, number][] = [];
    const known = new Set<string>();
    let start = world.frame;
    const watch = () => {
      for (const enemy of world.peekTargets()) {
        if (known.has(enemy.id)) continue;
        known.add(enemy.id);
        if (world.peekWave()!.waveIndex === 1 && born.length === 2) start = world.frame;
        born.push([enemy.kind, Math.round(enemy.x), enemy.hp, world.frame - start]);
      }
    };
    watch();
    steps(world, 60, [], watch);
    assert.equal(born.length, 2);
    assert.equal(world.peekWave()!.totalWaves, 2);
    killAll(world);
    steps(world, 60 + 200, [], watch);
    assert.deepEqual(born, [
      ['legionnaire', 250, 60, 0], ['legionnaire', 310, 60, 40],
      ['legionnaire', 40, 60, 0], ['legionnaire', 300, 60, 20], ['legionnaire', 340, 60, 150],
    ]);
  });

  it('burns the seal when the last one falls, and lets him walk to the end of the ship and back', () => {
    const { world, kratos } = load();
    until(world, () => fighting(world), ['move-right']);
    clearBlock(world);
    assert.deepEqual(phases(world), ['breaking']);
    const burning = until(world, () => phases(world)[0] === 'open', ['move-right'], () => {
      if (phases(world)[0] !== 'open') assert.ok(kratos().x <= 400);
    });
    assert.equal(burning, SEAL_TICKS.breaking);
    until(world, () => kratos().x >= 1420, ['move-right']);
    until(world, () => kratos().x <= 30, ['move-left']);
    steps(world, 120, ['move-right']);
    assert.deepEqual(phases(world), ['open'], 'it does not close again');
    assert.equal(living(world).length, 0);
    assert.equal(world.peekWave(), null);
    assert.equal(world.peekArena(), null);
    assert.equal(world.getFlowState(), 'playing');
  });

  it('can be won with the controls alone: nobody waits where Kratos cannot reach him', () => {
    const { world, kratos } = load();
    const fight = (tick: number): GameAction[] => {
      const me = kratos();
      const near = living(world).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
      const to = near ? near.x - me.x : 1;
      const walk: GameAction = to > 0 ? 'move-right' : 'move-left';
      if (!near || Math.abs(to) > 45 || Math.sign(to) !== me.facing) return [walk];
      return tick % 8 < 2 ? ['light-attack'] : [];
    };
    let tick = 0;
    while (kratos().x < 500 && tick < 60 * 60) world.step(fight(tick += 1));
    assert.ok(kratos().x >= 500, `stuck at ${kratos().x} after ${tick} ticks`);
    assert.equal(world.getCombatStats().totalKills, 5);
  });
});

function killOnFirstWave(world: World): void {
  if (world.peekWave()?.waveIndex === 0) killAll(world);
}

describe('a seal asleep', () => {
  it('does not slow down whoever walks away from it', () => {
    const [asleep, deck] = ['asleep', 'deck'].map((scenario) => {
      const { world, kratos } = load(scenario);
      steps(world, 40, ['move-right']);
      return [kratos().x, kratos().vx];
    });
    assert.deepEqual(asleep, deck);
  });

  it('stops Kratos before the fight has closed the block', () => {
    const { world, kratos } = load('asleep');
    let furthest = 0;
    steps(world, 300, ['move-right', 'dodge-right'], () => { furthest = Math.max(furthest, kratos().x); });
    assert.equal(furthest, 400 - CONFIG.player.bounds.marginX);
    assert.deepEqual(phases(world), ['dormant']);
  });

  it('stops an enemy that comes from the other side', () => {
    const { world, kratos } = load('asleep');
    const enemy = world.spawnEnemy('legionnaire', 480, -1);
    kratos().x = 370;
    let nearest = Infinity;
    steps(world, 400, [], () => { nearest = Math.min(nearest, enemy.x); });
    assert.equal(nearest, 400 + SEAL_WIDTH + 16);
  });
});

describe('two blocks in a row', () => {
  it('closes the second on both sides and leaves the first one open', () => {
    const { world, kratos } = load('two-blocks');
    until(world, () => fighting(world), ['move-right']);
    clearBlock(world);
    until(world, () => fighting(world), ['move-right']);
    assert.ok(kratos().x >= 560);
    assert.deepEqual(phases(world), ['open', 'appearing', 'active']);
    assert.deepEqual(living(world).map((enemy) => enemy.x), [804]);
    let nearest = Infinity;
    steps(world, 200, ['move-left'], () => { nearest = Math.min(nearest, kratos().x); });
    assert.equal(nearest, 504 + CONFIG.player.bounds.marginX);
  });
});

describe('the camera of the blocks', () => {
  it('never moves more than its cap in a tick nor loses Kratos, however the block closes and opens', () => {
    const cap = CONFIG.map.level1.camera.maxStepPx;
    assert.ok(cap <= 5);
    for (const scenario of ['level1', 'two-blocks']) {
      const { world, kratos } = load(scenario);
      let last = world.cameraScrollX;
      let most = 0;
      const watch = () => {
        most = Math.max(most, Math.abs(world.cameraScrollX - last));
        last = world.cameraScrollX;
        const onScreen = kratos().x - last;
        assert.ok(onScreen >= CONFIG.player.bounds.marginX && onScreen <= CONFIG.internal.width - CONFIG.player.bounds.marginX, `Kratos at ${onScreen}`);
      };
      for (const { scrollX } of scenario === 'level1' ? [{ scrollX: 0 }] : [{ scrollX: 0 }, { scrollX: 448 }]) {
        until(world, () => fighting(world), ['move-right'], watch);
        steps(world, 100, ['move-right', 'dodge-right'], watch);
        assert.equal(world.cameraScrollX, scrollX, 'the fight has its own frame');
        clearBlock(world, watch);
      }
      until(world, () => kratos().x >= 1400, ['move-right'], watch);
      until(world, () => kratos().x <= START, ['move-left', 'dodge-left'], watch);
      assert.equal(most, cap, scenario);
    }
  });
});

describe('a level played twice', () => {
  it('is the same to the last digit, so a recording can be replayed', () => {
    const { world } = load();
    const play = () => {
      steps(world, 200, ['move-right']);
      return world.snapshot().checksum;
    };
    const first = play();
    world.reset();
    assert.equal(play(), first);
  });
});

describe('the seals in the snapshot', () => {
  it('are there only in a level with blocks', () => {
    assert.equal(load('level1').world.snapshot().seals?.length, 1);
    for (const scenario of ['deck', 'arena', 'waves', 'checkpoint', 'hydra', 'legionnaire']) {
      assert.equal('seals' in load(scenario).world.snapshot(), false, scenario);
    }
  });
});
