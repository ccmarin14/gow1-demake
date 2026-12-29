import { CONFIG } from '../../src/config';
import { getScenario, registerScenario } from '../../src/sim/scenarios';
import { PLAYER_ID, type EntityState, type GameAction } from '../../src/sim/types';
import { World } from '../../src/sim/world';

/** A block that nothing closes: what a sleeping seal does by itself. */
registerScenario({ ...getScenario('level1'), name: 'asleep', blocks: [{ ...CONFIG.map.level1.blocks[0], triggerX: Infinity }] });

export function load(scenario = 'level1'): { world: World; kratos: () => EntityState } {
  const world = new World();
  world.loadScenario(scenario);
  return { world, kratos: () => world.peekEntity(PLAYER_ID) as EntityState };
}

export function steps(world: World, ticks: number, actions: GameAction[] = [], seen: () => void = () => {}): void {
  for (let i = 0; i < ticks; i += 1) {
    world.step(actions);
    seen();
  }
}

/** Steps with `actions` until `done`; fails if it takes more than `limit` ticks. */
export function until(world: World, done: () => boolean, actions: GameAction[] = [], seen: () => void = () => {}, limit = 900): number {
  for (let i = 0; i < limit; i += 1) {
    if (done()) return i;
    world.step(actions);
    seen();
  }
  throw new Error(`not in ${limit} ticks`);
}

export const living = (world: World): EntityState[] =>
  world.peekTargets().filter((t) => t.aiState !== 'death') as EntityState[];

export function killAll(world: World): void {
  for (const enemy of living(world)) Object.assign(enemy, { hp: 0, isDead: true, aiState: 'death', aiTicks: 0 });
}

/** A block is closed: its seals hold Kratos. */
export const closed = (world: World): boolean => world.peekArena()?.active === true;

/** A block has closed and still has enemies to send. */
export const fighting = (world: World): boolean => (world.peekWave()?.phase ?? 'complete') !== 'complete';

/** Kills whatever comes out until the fight of the block is over. */
export function clearBlock(world: World, seen: () => void = () => {}): void {
  until(world, () => world.peekWave()?.phase === 'complete', [], () => { killAll(world); seen(); });
}

/** The same in the last block, where the Hydra comes after the waves: she falls too, and the block opens. */
export function clearLastBlock(world: World, seen: () => void = () => {}): void {
  clearBlock(world, seen);
  until(world, () => world.getHydra() !== undefined, [], seen);
  killAll(world);
  until(world, () => !closed(world), [], seen);
}

/** Who the block sends, killing each wave a while after it is out: wave and kind, x, life, and ticks since the wave began. */
export function births(world: World): [string, number, number, number][] {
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

/** Kratos has won the second block, has taken the magic and the third block has just closed on him. */
export function enterBlockThree(scenario = 'level1') {
  const game = enterBlockTwo(scenario);
  clearBlock(game.world);
  until(game.world, () => fighting(game.world), ['move-right']);
  return game;
}

/** Kratos has won the third block and has just closed the last one. */
export function enterBlockFour() {
  const game = enterBlockThree();
  clearBlock(game.world);
  until(game.world, () => fighting(game.world), ['move-right']);
  return game;
}

/** Kratos has just closed the second block. */
export function enterBlockTwo(scenario = 'level1') {
  const game = load(scenario);
  until(game.world, () => fighting(game.world), ['move-right']);
  clearBlock(game.world);
  until(game.world, () => fighting(game.world), ['move-right']);
  return game;
}
