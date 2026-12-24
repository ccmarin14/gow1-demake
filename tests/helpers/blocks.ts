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

/** A block has closed and still has enemies to send. */
export const fighting = (world: World): boolean => (world.peekWave()?.phase ?? 'complete') !== 'complete';

/** Kills whatever comes out until the fight of the block is over. */
export function clearBlock(world: World, seen: () => void = () => {}): void {
  until(world, () => world.peekWave()?.phase === 'complete', [], () => { killAll(world); seen(); });
}

/** Kratos has just closed the second block. */
export function enterBlockTwo() {
  const game = load();
  until(game.world, () => fighting(game.world), ['move-right']);
  clearBlock(game.world);
  until(game.world, () => fighting(game.world), ['move-right']);
  return game;
}
