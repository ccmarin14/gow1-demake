import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HarpoonUpMotion, type HarpoonUpView } from '../src/scene/harpoonUp';
import { kratosFrameKey } from '../src/sim/kratosPose';
import { archerAt } from '../src/sim/scenarios';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

/** Circle from the deck: the chain goes up only for whoever Kratos has put in the air (D-72). */

const FLOOR = 262;

function deck(ahead = 38, facing: 1 | -1 = 1, over: Partial<EntityState> = {}) {
  const world = new World();
  world.loadScenario('deck');
  const k = world.peekEntity(PLAYER_ID) as EntityState;
  const v = world.peekEntity('legionnaire-deck-1') as EntityState;
  for (const other of world.peekTargets()) if (other.id !== v.id) Object.assign(other, { x: 5000 });
  // (with nothing but the deck under them, to either side)
  const x = facing === 1 ? 300 : 700;
  Object.assign(k, { x, y: FLOOR, facing });
  Object.assign(v, { x: x + facing * ahead, y: FLOOR, hp: 200, maxHp: 200, facing: -facing, aiState: 'idle' }, over);
  /** Steps until `done`, and says whether the chain was ever thrown. */
  const run = (ticks: number, actions: GameAction[] = [], done = (): boolean => false): boolean => {
    let thrown = false;
    for (let i = 0; i < ticks && !done(); i += 1) {
      world.step(actions);
      thrown ||= world.peekStrike()?.id === 'harpoon';
    }
    return thrown;
  };
  return { world, k, v, run };
}

/** Each thing that leaves an enemy in the air without Kratos. */
const ON_HIS_OWN: Record<string, Partial<EntityState>> = {
  'jumping on board': { aiState: 'spawning', y: FLOOR - 20, vy: -160, grounded: false },
  'falling off a ledge': { aiState: 'approach', y: FLOOR - 70, vy: 0, grounded: false },
  'pushed by somebody else': { aiState: 'hitstun', hitstunTicks: 40, y: FLOOR - 40, vx: 90, vy: -120, grounded: false },
};

describe('Circle from the deck with an enemy in the air', () => {
  for (const facing of [1, -1] as const) {
    it(`spears whoever the launcher threw up, all along his flight (facing ${facing})`, () => {
      for (const wait of [0, 6, 14, 24, 34, 42]) {
        const { k, v, run } = deck(38, facing);
        run(60, ['heavy-attack'], () => v.aiState === 'juggle');
        run(wait);
        const hp = v.hp;
        assert.ok(run(1, ['grab']) || run(14), `${wait} ticks after`);
        run(30, [], () => v.hp < hp);
        assert.ok(v.hp < hp, `speared ${wait} ticks after`);
        assert.equal(k.grounded, true, 'he stays on the deck');
        let slammed = false;
        for (let i = 0; i < 40 && !slammed; i += 1) { run(1); slammed = v.vy < 0 && v.y > FLOOR - 12; }
        assert.ok(slammed, 'and he is yanked down, and bounces');
      }
    });
  }

  it('works on the archers', () => {
    const { world, v, run } = deck();
    Object.assign(v, archerAt(v.id, 338, FLOOR), { post: undefined, hp: 200 });
    run(60, ['heavy-attack'], () => v.aiState === 'juggle');
    run(12);
    const hp = v.hp;
    run(1, ['grab']);
    run(30, [], () => v.hp < hp);
    assert.ok(v.hp < hp && world.peekStrike()?.id === 'harpoon');
  });

  for (const [cause, state] of Object.entries(ON_HIS_OWN)) {
    it(`does not go up for one ${cause}`, () => {
      const { k, v, run } = deck(38, 1, state);
      const thrown = run(1, ['grab']) || run(40);
      assert.equal(thrown, false, 'no chain');
      assert.equal(v.hp, 200);
      assert.notEqual(v.aiState, 'juggle');
      assert.notEqual(k.grabTargetId, v.id);
    });
  }

  it('with one falling over him, Circle still grabs the soldier who stands there', () => {
    const { world, k, v, run } = deck(38, 1, ON_HIS_OWN['falling off a ledge']);
    const standing = world.spawnEnemy('legionnaire', 330);
    run(1, ['grab']);
    run(12);
    assert.equal(k.grabTargetId, standing.id);
    assert.notEqual(v.aiState, 'grabbed');
  });

  it('a launcher that raises nobody leaves the plain grab, not the chain thrown at the sky', () => {
    const { world, k, v, run } = deck(300);
    run(60, ['heavy-attack'], () => world.peekStrike()?.id === 'launcher');
    run(8);
    const thrown = run(1, ['grab']) || run(40, [], () => k.grabPhase !== 'none');
    assert.equal(thrown, false);
    assert.notEqual(k.grabPhase, 'none', 'the press is not lost');
    assert.equal(v.hp, 200);
  });

  it('the blade is seen going up into his chest, coming down with him and back to the hand, to either side', () => {
    for (const facing of [1, -1] as const) for (const wait of [6, 20, 34]) {
      const { world, k, v, run } = deck(38, facing);
      const motion = new HarpoonUpMotion();
      run(60, ['heavy-attack'], () => v.aiState === 'juggle');
      run(wait);
      const seen: (HarpoonUpView & { hit: boolean; landed: boolean; chest: readonly [number, number] })[] = [];
      const { hp } = v;
      for (let i = 0; i < 60; i += 1) {
        world.step(i === 0 ? ['grab'] : []);
        const strike = world.peekStrike();
        const view = motion.update(k, strike, world.peekTargets(), kratosFrameKey(k, { strike, openingChest: false }) ?? '');
        if (strike?.id !== 'harpoon' && seen.length > 0) break;
        if (view) seen.push({ ...view, hit: v.hp < hp, landed: v.vy <= 0 && v.hp < hp, chest: [v.x, v.y - 24] });
      }
      const far = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const flying = seen.filter((s) => !s.hit);
      assert.ok(flying.length >= 2 && flying.every((s, i) => i === 0 || far(s.blade, s.chest) < far(flying[i - 1].blade, flying[i - 1].chest)), 'closer to him every tick');
      assert.ok(flying.every((s) => s.hand[1] - s.chest[1] < 0 || s.blade[1] <= s.hand[1]), 'upwards');
      const stuck = seen.filter((s) => s.hit && !s.landed);
      assert.ok(stuck.length >= 3 && stuck.every((s) => far(s.blade, s.chest) < 1), 'stuck in him all the way down');
      const back = seen.at(-1)!;
      assert.ok(far(back.blade, back.hand) < 20, 'and back');
    }
  });

  it('one thrown in the air keeps its own track, also if Kratos lands with it', () => {
    const { world, k, v, run } = deck(80);
    Object.assign(k, { y: FLOOR - 12, vy: 60, grounded: false });
    Object.assign(v, { y: FLOOR - 40, grounded: false, aiState: 'juggle' });
    run(1, ['grab']);
    assert.equal(world.peekStrike()?.id, 'harpoon');
    run(8);
    assert.equal(world.peekStrike()?.fromDeck, undefined);
    assert.equal(new HarpoonUpMotion().update(k, world.peekStrike(), world.peekTargets(), ''), null);
  });
});
