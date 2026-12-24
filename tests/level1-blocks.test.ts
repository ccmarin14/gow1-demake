import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { SEAL_TICKS, SEAL_WIDTH } from '../src/sim/seal';
import type { EntityState, GameAction } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { clearBlock, enterBlockTwo, fighting, killAll, living, load, steps, until } from './helpers/blocks';

const phases = (world: World) => world.peekSeals().map((seal) => seal.phase);
const START = 100;

describe('block 1 of level1', () => {
  it('waits with its exit asleep and nobody on the deck until Kratos goes in', () => {
    const { world, kratos } = load();
    until(world, () => kratos().x >= 150, ['move-right']);
    steps(world, 60);
    assert.deepEqual(world.peekSeals().map(({ x, outward, phase }) => [x, outward, phase]), [[400, 1, 'dormant'], [504, -1, 'open'], [872, 1, 'dormant']]);
    assert.equal(world.peekTargets().length, 0);
    assert.equal(world.peekWave(), null);
    assert.equal(world.peekArena()?.active, false);
  });

  it('closes when Kratos crosses x 170: the exit wakes up and he cannot leave', () => {
    const { world, kratos } = load();
    until(world, () => kratos().x >= 170, ['move-right']);
    world.step([]);
    assert.deepEqual(phases(world), ['active', 'open', 'dormant']);
    assert.deepEqual([world.peekArena()?.active, world.peekArena()?.minX, world.peekArena()?.maxX], [true, 0, 400]);
    let furthest = 0;
    steps(world, 400, ['move-right', 'dodge-right'], () => { killOnFirstWave(world); furthest = Math.max(furthest, kratos().x); });
    assert.ok(furthest <= 400, `${furthest}`);
  });

  it('sends its five soldiers in two waves: two ahead, then one behind and two ahead', () => {
    const { world } = load();
    until(world, () => fighting(world), ['move-right']);
    assert.deepEqual(births(world), [
      ['0 legionnaire', 250, 60, 0], ['0 legionnaire', 310, 60, 40],
      ['1 legionnaire', 40, 60, 0], ['1 legionnaire', 300, 60, 20], ['1 legionnaire', 340, 60, 150],
    ]);
  });

  it('burns the seal when the last one falls, and only then lets him through', () => {
    const { world, kratos } = load();
    until(world, () => fighting(world), ['move-right']);
    clearBlock(world);
    assert.deepEqual(phases(world), ['breaking', 'open', 'dormant']);
    const burning = until(world, () => phases(world)[0] === 'open', ['move-right'], () => {
      if (phases(world)[0] !== 'open') assert.ok(kratos().x <= 400);
    });
    assert.equal(burning, SEAL_TICKS.breaking);
    until(world, () => kratos().x >= 480, ['move-right']);
    until(world, () => kratos().x <= 30, ['move-left']);
    steps(world, 120, ['move-right']);
    assert.equal(phases(world)[0], 'open', 'it does not close again');
    assert.equal(living(world).length, 0);
    assert.equal(world.peekWave(), null);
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
    while (kratos().x < 900 && tick < 120 * 60) {
      world.step(fight(tick += 1));
      kratos().hp = 100;
    }
    assert.ok(kratos().x >= 900, `stuck at ${kratos().x} after ${tick} ticks`);
    assert.equal(world.getCombatStats().totalKills, 5 + 7);
  });
});

/** Who the block sends, killing each wave a while after it is out: wave and kind, x, life, and ticks since the wave began. */
function births(world: World): [string, number, number, number][] {
  const born: [string, number, number, number][] = [];
  const known = new Set(world.peekTargets().filter((t) => t.isDead).map((t) => t.id)); // the fallen of the block before
  let wave = -1;
  let start = 0;
  const watch = () => {
    const now = world.peekWave()!;
    for (const enemy of world.peekTargets()) {
      if (known.has(enemy.id)) continue;
      known.add(enemy.id);
      if (now.waveIndex !== wave) [wave, start] = [now.waveIndex, world.frame];
      born.push([`${wave} ${enemy.kind}`, Math.round(enemy.x), enemy.hp, world.frame - start]);
    }
    if (now.phase === 'combat' && now.phaseTicks > 30) killAll(world);
  };
  watch();
  until(world, () => !fighting(world), [], watch);
  return born;
}

describe('block 2 of level1', () => {
  it('closes on both sides when Kratos crosses x 560, leaving the first one open', () => {
    const { world, kratos } = enterBlockTwo();
    assert.ok(kratos().x >= 560 && kratos().x < 565, `${kratos().x}`);
    assert.deepEqual(phases(world), ['open', 'appearing', 'active']);
    assert.deepEqual([world.peekArena()?.minX, world.peekArena()?.maxX], [504, 872]);
    let nearest = Infinity;
    steps(world, 200, ['move-left'], () => { nearest = Math.min(nearest, kratos().x); });
    assert.equal(nearest, 504 + CONFIG.player.bounds.marginX);
  });

  it('sends its seven soldiers in two waves: two in a row and one behind, then a pair on both sides twice', () => {
    const { world } = enterBlockTwo();
    assert.deepEqual(births(world), [
      ['0 legionnaire', 804, 60, 0], ['0 legionnaire', 844, 60, 0], ['0 legionnaire', 544, 60, 90],
      ['1 legionnaire', 544, 60, 0], ['1 legionnaire', 834, 60, 0], ['1 legionnaire', 564, 60, 120], ['1 legionnaire', 804, 60, 120],
    ]);
  });

  it('leaves the rest of the deck open and empty once it is won, back to the start of the ship', () => {
    const { world, kratos } = enterBlockTwo();
    clearBlock(world);
    until(world, () => kratos().x >= 1420, ['move-right']);
    until(world, () => kratos().x <= 30, ['move-left']);
    steps(world, 120, ['move-right']);
    assert.deepEqual(phases(world), ['open', 'open', 'open']);
    assert.equal(living(world).length, 0);
    assert.equal(world.peekWave(), null);
    assert.equal(world.peekArena(), null);
    assert.equal(world.getFlowState(), 'playing');
  });
});

describe('the alert of a closed block', () => {
  /** The closest to Kratos, who stands at the entrance of block 2, that an enemy who appears at its far end gets in 10 s. */
  function closest(kind: 'legionnaire' | 'archer'): number {
    const { world, kratos } = enterBlockTwo();
    kratos().x = 524;
    const enemy = world.spawnEnemy(kind, 856, -1, false);
    let nearest = Infinity;
    steps(world, 600, [], () => {
      for (const other of living(world)) if (other !== enemy) other.x = kratos().x; // nobody else strikes him, nor stands before him in the queue
      kratos().hp = 100;
      nearest = Math.min(nearest, enemy.x - kratos().x);
    });
    return nearest;
  }

  it('brings the farthest enemy to Kratos, soldier or archer', () => {
    const { legionnaire, archer } = CONFIG.enemy;
    assert.ok(856 - 524 > Math.max(legionnaire.aggroRange, archer.aggroRange));
    assert.ok(closest('legionnaire') <= legionnaire.standoffRange);
    assert.ok(closest('archer') <= archer.preferredDistanceMax);
  });

  it('is only there while the block is closed: on the open deck an enemy does not notice Kratos from afar', () => {
    const { world, kratos } = load('deck');
    kratos().x = 100;
    const enemy = world.spawnEnemy('legionnaire', 460, -1);
    assert.equal(enemy.alertRange, undefined);
    let nearest = Infinity;
    steps(world, 600, [], () => { nearest = Math.min(nearest, enemy.x); });
    assert.ok(nearest > 100 + CONFIG.enemy.legionnaire.aggroRange, `${nearest}`);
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

describe('the camera of the blocks', () => {
  it('never moves more than its cap in a tick nor loses Kratos, however the block closes and opens', () => {
    const cap = CONFIG.map.level1.camera.maxStepPx;
    assert.ok(cap <= 5);
    const { world, kratos } = load();
    let last = world.cameraScrollX;
    let most = 0;
    const watch = () => {
      most = Math.max(most, Math.abs(world.cameraScrollX - last));
      last = world.cameraScrollX;
      const onScreen = kratos().x - last;
      assert.ok(onScreen >= CONFIG.player.bounds.marginX && onScreen <= CONFIG.internal.width - CONFIG.player.bounds.marginX, `Kratos at ${onScreen}`);
    };
    for (const scrollX of [0, 448]) {
      until(world, () => fighting(world), ['move-right'], watch);
      steps(world, 100, ['move-right', 'dodge-right'], watch);
      assert.equal(world.cameraScrollX, scrollX, 'the fight has its own frame');
      clearBlock(world, watch);
    }
    until(world, () => kratos().x >= 1400, ['move-right'], watch);
    until(world, () => kratos().x <= START, ['move-left', 'dodge-left'], watch);
    assert.equal(most, cap);
  });
});

describe('restarting a block', () => {
  /** Kratos in the second wave of the second block. */
  function deepInBlockTwo() {
    const game = enterBlockTwo();
    const { world } = game;
    until(world, () => world.peekWave()!.waveIndex === 1, [], () => { if (world.peekWave()?.waveIndex === 0) killAll(world); });
    steps(world, 60);
    return game;
  }
  const ways = {
    'after dying, with the button held': (world: World, kratos: EntityState, last: () => void = () => {}) => {
      Object.assign(kratos, { hp: 0, isDead: true });
      steps(world, 30);
      assert.equal(world.getFlowState(), 'gameover');
      last();
      steps(world, 10, ['restart']);
    },
    'from the pause': (world: World, _kratos: EntityState, last: () => void = () => {}) => {
      last();
      world.step(['pause']);
      world.respawnAtCheckpoint();
      world.setFlowState('playing');
      world.step([]);
    },
  };

  for (const [way, goBack] of Object.entries(ways)) {
    it(`${way}: the same block from its first wave, the earlier ones open, the red orbs kept`, () => {
      const { world, kratos } = deepInBlockTwo();
      kratos().redOrbs = 85;
      goBack(world, kratos());
      assert.equal(world.getFlowState(), 'playing');
      const { x, y, hp, mp, redOrbs } = kratos();
      assert.deepEqual({ x, y, hp, mp, redOrbs }, { x: 520, y: 262, hp: 100, mp: 100, redOrbs: 85 });
      assert.deepEqual(phases(world), ['open', 'open', 'dormant']);
      assert.equal(world.peekTargets().length, 0);
      assert.equal(world.peekWave(), null);
      const camera = world.cameraScrollX;
      assert.ok(x - camera >= 208 && x - camera <= 272, `Kratos at ${x - camera} of the picture`);
      steps(world, 30);
      assert.equal(world.cameraScrollX, camera, 'the camera is already there');

      until(world, () => fighting(world), ['move-right']);
      assert.equal(world.peekWave()!.waveIndex, 0);
      assert.deepEqual(living(world).map((enemy) => enemy.x), [804, 844]);
      clearBlock(world);
      until(world, () => kratos().x >= 1000, ['move-right']);
    });

    it(`${way}: the red orbs still on their way are his, and the green and blue ones change nothing`, () => {
      const { world, kratos } = deepInBlockTwo();
      kratos().magicUnlocked = true;
      const { redOrbs } = kratos();
      let worth = 0;
      goBack(world, kratos(), () => {
        // the last tick of the fight: they have not left the body yet
        Object.assign(kratos(), { hp: 0, mp: 10 });
        world.spawnOrbs(740, 200, 5, 2, 3);
        worth = world.peekOrbs().filter(({ type, absorbed }) => type === 'red' && !absorbed).reduce((sum, { value }) => sum + value, 0);
      });
      assert.ok(worth >= 5);
      const got = kratos();
      assert.deepEqual([got.redOrbs, got.hp, got.mp], [redOrbs + worth, 100, 100]);
      assert.equal(world.peekOrbs().length, 0);
    });

    it(`${way}: nothing of the fight follows him`, () => {
      const { world, kratos } = load();
      until(world, () => fighting(world), ['move-right']);
      steps(world, 60);
      const enemy = living(world)[0];
      enemy.x = kratos().x + 24;
      kratos().facing = 1;
      world.spawnEnemy('archer', 380, -1);
      until(world, () => world.peekArrows().length > 0);
      Object.assign(enemy, { x: kratos().x + 24, aiState: 'approach', hitstunTicks: 0, hp: 60 });
      Object.assign(kratos(), { hitstunTicks: 0, magicPhase: 'active', magicTicks: 5, rollPhase: 'active', rollTicks: 4, grabTargetId: enemy.id, grabPhase: 'hold', hp: 40 });
      enemy.aiState = 'grabbed';
      const inside = world as unknown as { dropOrbs(x: number, y: number, drop: object): void; groundFires: unknown[]; strike: unknown; hitstopTicks: number };
      inside.dropOrbs(200, 200, { red: 3, green: 1, blue: 1 });
      inside.groundFires.push({ x0: 90, x1: 130, y: 262, heightPx: 20, ticks: 200, age: 0, damage: 1, hitstunTicks: 1, liftVy: 0, hits: [] });
      goBack(world, kratos());

      const fresh = load().kratos();
      const { x, input: _input, ...now } = { ...kratos(), input: null };
      const { x: _x, ...expected } = fresh;
      assert.equal(x, START);
      steps(world, 1);
      assert.deepEqual({ ...now, coyoteTicks: 0, redOrbs: 0 }, { ...expected, coyoteTicks: 0 });
      const { orbs, arrows, groundFires, strike, hitstopTicks, entities, wave, stats } = world.snapshot();
      assert.deepEqual({ orbs, arrows, groundFires, strike, hitstopTicks, wave, chain: stats!.impactCount },
        { orbs: [], arrows: [], groundFires: undefined, strike: undefined, hitstopTicks: 0, wave: undefined, chain: 0 });
      assert.equal(entities.length, 1);
      steps(world, 120);
      assert.deepEqual([kratos().x, kratos().hp], [START, 100]);
    });
  }

  it('repeats the last block he entered even once it is over', () => {
    const { world, kratos } = load();
    until(world, () => fighting(world), ['move-right']);
    clearBlock(world);
    until(world, () => kratos().x >= 500, ['move-right']);
    assert.equal(world.respawnAtCheckpoint(), true);
    assert.equal(kratos().x, START);
    assert.deepEqual(phases(world), ['dormant', 'open', 'dormant']);
    until(world, () => fighting(world), ['move-right']);
    assert.equal(living(world).length, 1);
  });

  it('tells the view to start clean, as when the level restarts', () => {
    const { world } = deepInBlockTwo();
    world.consumeResetNotice();
    world.respawnAtCheckpoint();
    assert.equal(world.consumeResetNotice(), true);
  });

  it('is there from the moment the block closes, under its name; restarting the level takes it away', () => {
    const { world } = load();
    assert.equal(world.getActiveCheckpoint(), undefined);
    assert.equal(world.respawnAtCheckpoint(), false);
    until(world, () => fighting(world), ['move-right']);
    assert.equal(world.getActiveCheckpoint()?.name, 'Popa de la Nave');
    world.reset();
    assert.equal(world.getActiveCheckpoint(), undefined);
    assert.deepEqual(phases(world), ['dormant', 'open', 'dormant']);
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
    assert.equal(load('level1').world.snapshot().seals?.length, 3);
    for (const scenario of ['deck', 'arena', 'waves', 'checkpoint', 'hydra', 'legionnaire']) {
      assert.equal('seals' in load(scenario).world.snapshot(), false, scenario);
    }
  });
});
