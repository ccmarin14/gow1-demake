import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import { STRIKES, type StrikeId, type StrikeState } from '../src/sim/strike';

const L: GameAction = 'light-attack';
const H: GameAction = 'heavy-attack';

function arena(dx = 200): { world: World; kratos: EntityState; enemy: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) {
    if (other.id !== enemy.id) other.x = 460;
  }
  kratos.x = 200;
  kratos.facing = 1;
  enemy.x = 200 + dx;
  enemy.y = kratos.y;
  enemy.hp = 9999;
  return { world, kratos, enemy };
}

const strikeOf = (world: World): StrikeState | undefined => world.snapshot().strike as StrikeState | undefined;

/** Taps each button as soon as the strike in progress takes it, until `id` is under way. */
function reach(world: World, id: StrikeId, presses: readonly GameAction[]): void {
  let next = 0;
  for (let n = 0; n < 300; n += 1) {
    const strike = strikeOf(world);
    if (strike?.id === id) return;
    const press = next < presses.length && (n === 0 || (strike !== undefined && !strike.queued && n % 2 === 0));
    world.step(press ? [presses[next++]] : []);
  }
  assert.fail(`never reached ${id}`);
}

const BASICS: [StrikeId, GameAction[]][] = [
  ['square1', [L]],
  ['square2', [L, L]],
  ['square3', [L, L, L]],
  ['square4', [L, L, L, L]],
  ['square5', [L, L, L, L, L]],
  ['square6', [L, L, L, L, L, L]],
  ['triangle', [H]],
];

const EXITS: [string, GameAction, (kratos: EntityState) => boolean][] = [
  ['a roll', 'dodge', (k) => k.rollPhase !== 'none'],
  ['a jump', 'jump', (k) => !k.grounded],
  ['a guard', 'guard', (k) => k.guardPhase !== 'none'],
  ['magic', 'magic', (k) => k.magicPhase !== 'none'],
];

describe('a basic blow never traps Kratos (evade, jump, guard and magic cut it at once)', () => {
  for (const [id, presses] of BASICS) {
    for (const [name, action, happened] of EXITS) {
      it(`${name} cuts ${id} before it hits`, () => {
        const { world, kratos } = arena();
        reach(world, id, presses);
        world.step([]);
        world.step([action]);
        assert.ok(happened(kratos), `${name} starts on the press`);
        assert.equal(strikeOf(world), undefined);
      });
    }
  }

  it('a guard raised mid-combo parries the blow that was coming', () => {
    const { world, kratos } = arena();
    reach(world, 'square1', [L]);
    world.step([]);
    for (let i = 0; i <= CONFIG.player.guard.startupTicks + 1; i += 1) world.step(['guard']);
    assert.equal(kratos.parryActive, true);
  });

  it('a roll goes the way that is held', () => {
    const { world, kratos } = arena();
    reach(world, 'square2', [L, L]);
    world.step(['move-left']);
    const x = kratos.x;
    for (let i = 0; i < 12; i += 1) world.step(['move-left', 'dodge']);
    assert.ok(kratos.x < x - 20, `rolled back from ${x} to ${kratos.x}`);
  });

  it('a roll pressed while the world is frozen by a hit comes out when it thaws', () => {
    const { world, kratos, enemy } = arena(40);
    world.step([L]);
    const hp = enemy.hp;
    for (let i = 0; i < 20 && enemy.hp === hp; i += 1) world.step([]);
    assert.ok(enemy.hp < hp);
    world.step(['dodge']);
    assert.equal(kratos.rollPhase, 'none', 'still frozen');
    for (let i = 0; i < STRIKES.square1.hitstopTicks + 1; i += 1) world.step([]);
    assert.notEqual(kratos.rollPhase, 'none');
  });

  it('magic without mana does not cut the blow', () => {
    const { world, kratos } = arena();
    kratos.mp = 0;
    world.step([L]);
    world.step([]);
    world.step(['magic']);
    assert.equal(strikeOf(world)?.id, 'square1');
  });

  it('a finisher commits: the roll waits for its closing window', () => {
    const { world, kratos } = arena();
    reach(world, 'plume', [L, L, H]);
    for (let i = 0; i < 5; i += 1) world.step([]);
    world.step(['dodge']);
    assert.equal(strikeOf(world)?.id, 'plume');
    assert.equal(kratos.rollPhase, 'none');
    let pressed = false;
    for (let i = 0; i < 60 && kratos.rollPhase === 'none'; i += 1) {
      const tick = strikeOf(world)?.tick ?? 0;
      pressed = tick >= 30 && !pressed;
      world.step(pressed ? ['dodge'] : []);
    }
    assert.notEqual(kratos.rollPhase, 'none', 'and comes out once it opens');
  });

  it('circle still waits for the chain window', () => {
    const { world, kratos } = arena(30);
    world.step([L]);
    world.step([]);
    world.step(['grab']);
    assert.equal(kratos.grabPhase, 'none');
    assert.equal(strikeOf(world)?.id, 'square1');
  });
});
