import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { births, clearBlock, closed, enterBlockThree, fighting, living, load, steps, until } from './helpers/blocks';

const ALTAR_X = CONFIG.map.level1.altar.x;

describe('block 3 of level1', () => {
  it('closes around Kratos as soon as the altar has given him the magic, and not before', () => {
    const { world, kratos } = enterBlockThree();
    assert.equal(world.peekAltar()?.phase, 'spent');
    assert.ok(Math.abs(kratos().x - ALTAR_X) < 1, `${kratos().x}`);
    assert.deepEqual([world.peekArena()?.minX, world.peekArena()?.maxX], [872, 1240]);
    assert.equal(world.getActiveCheckpoint()?.name, CONFIG.map.level1.blocks[2].name);
  });

  it('lets him go no further than its last seal without the magic, even if he jumps over the altar', () => {
    const { world, kratos } = enterBlockThree();
    world.reset();
    const inside = world as unknown as { blockIndex: number; arenaManager: unknown; blockArenas: unknown[] };
    inside.blockIndex = 2;
    inside.arenaManager = inside.blockArenas[2];
    kratos().x = 1000;
    let farthest = 0;
    steps(world, 300, ['move-right'], () => { farthest = Math.max(farthest, kratos().x); });
    assert.ok(farthest < 1240, `${farthest}`);
    assert.equal(world.peekTargets().length, 0, 'nobody comes out');
  });

  it('sends its nine: six at once around the altar, then two and an archer up on a platform', () => {
    const { world } = enterBlockThree();
    const six = living(world);
    assert.deepEqual(six.map(({ grounded, aiState }) => [grounded, aiState]), six.map(() => [true, 'get_up']));
    assert.equal(six.filter(({ x }) => x < ALTAR_X).length, 3);
    const born = births(world);
    assert.equal(born.length, 9);
    assert.deepEqual(born.map(([who]) => who), [...Array(6).fill('0 legionnaire'), '1 legionnaire', '1 legionnaire', '1 archer']);
  });

  it('gives him 45 ticks before the six are on their feet', () => {
    const { world } = enterBlockThree();
    const rising = () => living(world).filter(({ aiState }) => aiState === 'get_up').length;
    assert.equal(until(world, () => rising() < 6), 44);
    assert.equal(rising(), 0);
  });

  it('starts over with the magic, all its mana and the six again when he dies in it', () => {
    const { world, kratos } = enterBlockThree();
    kratos().mp = 0;
    Object.assign(kratos(), { hp: 0, isDead: true });
    steps(world, 5);
    world.step(['restart']);
    assert.deepEqual([kratos().x, kratos().mp, kratos().magicUnlocked], [CONFIG.map.level1.blocks[2].entryX, kratos().maxMp, true]);
    assert.equal(fighting(world), false, 'he has a moment');
    until(world, () => fighting(world), ['move-right']);
    assert.equal(living(world).length, 6);
    clearBlock(world);
    until(world, () => !closed(world));
  });
});
