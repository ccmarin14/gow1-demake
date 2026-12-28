import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import type { EntityState } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { births, clearBlock, closed, enterBlockFour, enterBlockThree, killAll, living, load, steps, until } from './helpers/blocks';

const { arrowSpeed, aimTicks } = CONFIG.enemy.archer;
const { blocks, platforms, endDelayTicks } = CONFIG.map.level1;

describe('block 4 of level1', () => {
  it('closes at the bow: its seal behind him and the edge of the ship ahead', () => {
    const { world, kratos } = enterBlockFour();
    assert.ok(kratos().x >= 1300 && kratos().x < 1305, `${kratos().x}`);
    assert.deepEqual([world.peekArena()?.minX, world.peekArena()?.maxX], [1072, 1440]);
    assert.equal(world.getActiveCheckpoint()?.name, blocks[3].name);
    assert.ok(blocks[3].entryX < blocks[3].triggerX && blocks[3].entryX >= 1240);
  });

  it('sends its twelve in three waves, each with an archer up on a platform', () => {
    const { world } = enterBlockFour();
    const born = births(world);
    const count = (who: string) => born.filter(([name]) => name === who).length;
    assert.deepEqual(
      ['0 legionnaire', '0 archer', '1 legionnaire', '1 archer', '2 legionnaire', '2 archer'].map(count),
      [3, 1, 3, 1, 3, 1],
    );
    for (const { spawns } of blocks.flatMap(({ encounters }) => encounters as readonly { spawns: readonly { kind: string; offsetX: number; y?: number }[] }[])) {
      for (const spawn of spawns) assert.equal(spawn.kind === 'archer', spawn.y !== undefined);
    }
    for (const block of blocks) {
      for (const { spawns } of block.encounters) {
        for (const spawn of spawns) {
          if (!('y' in spawn)) continue;
          const x = block.minX + spawn.offsetX;
          assert.ok(platforms.some((p) => p.yTop === spawn.y && x > p.x1 && x < p.x2), `a platform under ${x}`);
        }
      }
    }
  });

  it('ends the level a moment after its last enemy falls, and only then', () => {
    const { world } = enterBlockFour();
    clearBlock(world, () => assert.equal(world.getFlowState(), 'playing'));
    until(world, () => !closed(world));
    assert.equal(world.getFlowState(), 'playing');
    const waited = until(world, () => world.getFlowState() === 'victory');
    assert.ok(Math.abs(waited - endDelayTicks) <= 1, `${waited}`);
    assert.equal(world.getCombatStats().totalKills, 33);
    world.step(['restart']);
    assert.equal(world.getFlowState(), 'playing');
    assert.equal(world.getActiveCheckpoint(), undefined, 'from the start of the ship');
  });

  it('does not end the level behind his back if he goes back to the block from the pause', () => {
    const { world } = enterBlockFour();
    clearBlock(world);
    until(world, () => !closed(world));
    assert.equal(world.respawnAtCheckpoint(), true);
    steps(world, endDelayTicks * 2);
    assert.equal(world.getFlowState(), 'playing');
  });

  it('is not won by a Kratos whom the last arrow in the air kills', () => {
    const { world, kratos } = enterBlockFour();
    clearBlock(world);
    until(world, () => !closed(world));
    Object.assign(kratos(), { hp: 5, hurtInvulTicks: 0 });
    world.spawnArrow(kratos().x + 30, kratos().y - 24, -arrowSpeed);
    until(world, () => kratos().isDead);
    steps(world, endDelayTicks * 2);
    assert.notEqual(world.getFlowState(), 'victory');
    world.step(['restart']);
    assert.deepEqual([world.getFlowState(), kratos().isDead, world.getActiveCheckpoint()?.name], ['playing', false, blocks[3].name]);
  });

  it('does not end the level that way where there are no blocks', () => {
    for (const scenario of ['deck', 'arena', 'legionnaire']) {
      const { world } = load(scenario);
      killAll(world);
      steps(world, endDelayTicks * 3);
      assert.equal(world.getFlowState(), 'playing', scenario);
    }
  });
});

/** The archer of block 3, landed on the platform, and Kratos on the deck `away` from him; nobody else is left. */
function archerUp(away: number): { world: World; kratos: () => EntityState; archer: EntityState } {
  const game = enterBlockThree();
  const { world, kratos } = game;
  until(world, () => living(world).some(({ kind }) => kind === 'archer'), [], () => {
    if (world.peekWave()?.waveIndex === 0) killAll(world);
    kratos().hp = 100;
  });
  const archer = living(world).find(({ kind }) => kind === 'archer')!;
  for (const enemy of living(world)) if (enemy !== archer) Object.assign(enemy, { hp: 0, isDead: true, aiState: 'death', aiTicks: 1 });
  Object.assign(kratos(), { x: archer.x + away, hp: 100, hitstunTicks: 0, facing: away > 0 ? -1 : 1, vx: 0 });
  until(world, () => archer.grounded);
  return { ...game, archer };
}

describe('an archer on high ground', () => {
  it('keeps his place, however near Kratos comes', () => {
    for (const away of [-150, -40, 30, 100]) {
      const { world, archer } = archerUp(away);
      const { x, y } = archer;
      steps(world, 300);
      assert.deepEqual([archer.x, archer.y, y], [x, y, 224], `${away}`);
    }
  });

  it('shoots down at Kratos and hits him if he stands still', () => {
    for (const away of [-150, -80, 100]) {
      const { world, kratos } = archerUp(away);
      kratos().hurtInvulTicks = 0;
      const before = kratos().hp;
      let steep = 0;
      until(world, () => kratos().hp < before, [], () => {
        for (const { vx, vy } of world.peekArrows()) {
          steep = Math.max(steep, vy / Math.abs(vx));
          assert.ok(Math.abs(Math.hypot(vx, vy) - arrowSpeed) < 1, 'as fast as any');
        }
      });
      assert.ok(steep > 0 && steep <= 1, `${steep}`);
    }
  });

  it('leaves the arrow that misses in the deck', () => {
    const { world, kratos } = archerUp(-150);
    until(world, () => world.peekArrows().length > 0);
    kratos().x = 880;
    until(world, () => world.peekArrows().length === 0, [], () => {
      for (const arrow of world.peekArrows()) if (arrow.active) assert.ok(arrow.y <= CONFIG.map.level1.groundY + arrowSpeed / 60);
    });
  });

  it('gets his arrow back along the way it came when Kratos parries it', () => {
    const { world, kratos, archer } = archerUp(-100);
    const life = archer.hp;
    // he raises his guard as many ticks before the arrow lands (its middle some 20 px from him) whatever its speed
    const near = 20 + (arrowSpeed / 60) * 2.6;
    kratos().facing = 1;
    until(world, () => world.peekArrows().some(({ x }) => Math.abs(x - kratos().x) < near));
    until(world, () => world.peekArrows().some(({ reflected }) => reflected), ['guard']);
    until(world, () => archer.hp < life);
    archer.hp = 5;
    kratos().hp = 100;
    until(world, () => world.peekArrows().some(({ x, reflected }) => !reflected && Math.abs(x - kratos().x) < near));
    until(world, () => world.peekArrows().some(({ reflected }) => reflected), ['guard']);
    until(world, () => archer.aiState === 'death');
    assert.equal(archer.isDead, true, 'dead for everybody, not only for the drawing');
  });

  it('shoots straight again if he is brought down to the deck', () => {
    const { world, kratos, archer } = archerUp(-150);
    Object.assign(archer, { y: 262, x: 1100, aiState: 'reposition' });
    world.consumeSealStrikes();
    until(world, () => world.peekArrows().length > 0, [], () => { kratos().hp = 100; });
    assert.equal(world.peekArrows()[0].vy, 0);
  });

  it('waits for the other to shoot: only one archer aims at a time', () => {
    const { world, kratos } = enterBlockFour();
    until(world, () => living(world).some(({ kind, grounded }) => kind === 'archer' && grounded), [], () => { kratos().hp = 100; });
    const first = living(world).find(({ kind }) => kind === 'archer')!;
    const second = world.spawnEnemy('archer', 1390, -1);
    Object.assign(second, { y: 218, post: 218, grounded: true });
    const shots = { [first.id]: 0, [second.id]: 0 };
    steps(world, aimTicks * 40, [], () => {
      kratos().hp = 100;
      const aiming = [first, second].filter(({ aiState }) => aiState === 'aim');
      assert.ok(aiming.length <= 1);
      for (const archer of [first, second]) if (archer.aiState === 'shoot' && archer.aiTicks === 0) shots[archer.id] += 1;
    });
    assert.ok(Object.values(shots).every((count) => count >= 2), JSON.stringify(shots));
  });
});
