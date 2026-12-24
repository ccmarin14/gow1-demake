import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { getScenario, registerScenario } from '../src/sim/scenarios';
import type { EntityState, GameAction } from '../src/sim/types';
import type { World } from '../src/sim/world';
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
    assert.deepEqual(six.map(({ furious, grounded, aiState }) => [furious, grounded, aiState]), six.map(() => [true, true, 'get_up']));
    assert.equal(six.filter(({ x }) => x < ALTAR_X).length, 3);
    const born = births(world);
    assert.equal(born.length, 9);
    assert.deepEqual(born.map(([who]) => who), [...Array(6).fill('0 legionnaire'), '1 legionnaire', '1 legionnaire', '1 archer']);
    assert.ok(living(world).every((enemy) => !enemy.furious));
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

/** Kratos and one soldier 40 px ahead who has just raised his sword, on the open deck. */
function facing(furious: boolean, over: Partial<EntityState> = {}): { world: World; kratos: () => EntityState; foe: EntityState } {
  const game = load('deck');
  game.kratos().x = 300;
  const foe = game.world.spawnEnemy('legionnaire', 340, -1);
  Object.assign(foe, { aiState: 'windup', aiTicks: 0, attackFacing: -1, hp: 60, ...(furious ? { furious: true } : {}), ...over });
  return { ...game, foe };
}

/** Plays with Kratos safe from harm and keeps every state the soldier goes through. */
function statesOf({ world, kratos, foe }: ReturnType<typeof facing>, ticks: number, actions: (tick: number) => GameAction[]): Set<string> {
  const states = new Set<string>();
  for (let i = 0; i < ticks; i += 1) {
    world.step(actions(i));
    kratos().hurtInvulTicks = 5;
    states.add(foe.aiState);
  }
  return states;
}

describe('a furious soldier', () => {
  const tap = (button: GameAction) => (tick: number): GameAction[] => (tick < 2 ? [button] : []);
  const hold = (button: GameAction, ticks: number) => (tick: number): GameAction[] => (tick < ticks ? [button] : []);

  it('is hurt by the blade like the others, but goes on with his blow and is not pushed back', () => {
    const ordinary = facing(false);
    const before = statesOf(ordinary, 45, tap('light-attack'));
    assert.ok(before.has('hitstun') && !before.has('slash'));
    const furious = facing(true);
    const after = statesOf(furious, 45, tap('light-attack'));
    assert.ok(!after.has('hitstun') && after.has('slash'));
    assert.equal(furious.foe.hp, ordinary.foe.hp);
    assert.ok(furious.foe.hp < 60);
    assert.ok(furious.foe.x <= 340);
  });

  it('is not lifted by holding triangle, which hurts him', () => {
    const lifted = statesOf(facing(false, { hp: 200 }), 60, hold('heavy-attack', 60));
    assert.ok(lifted.has('juggle'));
    const furious = facing(true, { hp: 200 });
    let highest = 262;
    const states = statesOf(furious, 60, (tick) => { highest = Math.min(highest, furious.foe.y); return hold('heavy-attack', 60)(tick); });
    assert.ok(!states.has('juggle') && !states.has('hitstun'));
    assert.equal(highest, 262);
    assert.ok(furious.foe.hp < 200);
  });

  it('dies under the blade when his life runs out', () => {
    const game = facing(true, { hp: 5 });
    assert.ok(statesOf(game, 30, tap('light-attack')).has('death'));
    assert.equal(game.world.getCombatStats().totalKills, 1);
  });

  it('is grabbed by Circle and thrown like any other', () => {
    const game = facing(true, { x: 326 });
    assert.ok(statesOf(game, 20, tap('grab')).has('grabbed'));
    assert.ok(statesOf(game, 160, tap('light-attack')).has('juggle'));
  });

  it('is stopped by the Ira, and the blade does not make that stop longer or shorter', () => {
    assert.ok(statesOf(facing(true, { hp: 500 }), 60, tap('magic')).has('hitstun'));
    const game = facing(true, { hp: 500, aiState: 'hitstun', hitstunTicks: 20 });
    const { hp } = game.foe;
    game.world.step(['light-attack']);
    let left = game.foe.hitstunTicks;
    until(game.world, () => game.foe.aiState !== 'hitstun', [], () => {
      assert.ok(left - game.foe.hitstunTicks === 0 || left - game.foe.hitstunTicks === 1, `${left} to ${game.foe.hitstunTicks}`);
      left = game.foe.hitstunTicks;
    });
    assert.equal(left, 0);
    assert.ok(game.foe.hp < hp);
  });

  it('is stopped by a parry', () => {
    const game = facing(true);
    until(game.world, () => game.foe.aiState === 'windup' && game.foe.aiTicks >= CONFIG.enemy.legionnaire.windupTicks - 1);
    until(game.world, () => game.foe.aiState !== 'windup' && game.foe.aiState !== 'slash', ['guard']);
    assert.equal(game.foe.aiState, 'hitstun');
  });

  it('is only the flag of its place in the wave: without it, nine ordinary soldiers in the same places at the same time', () => {
    const level = getScenario('level1');
    const calm = level.blocks!.map((block) => ({
      ...block,
      encounters: block.encounters.map(({ spawns }) => ({ spawns: spawns.map(({ furious: _furious, ...spawn }) => spawn) })),
    }));
    registerScenario({ ...level, name: 'calm', blocks: calm });
    const { world } = enterBlockThree('calm');
    assert.ok(living(world).every((enemy) => !('furious' in enemy)));
    assert.deepEqual(births(world), births(enterBlockThree().world));
  });
});
