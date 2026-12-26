import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config';
import { STRIKES, strikeActiveTicks, strikeCancellable, strikeLength, type StrikeId } from '../src/sim/strike';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

const L: GameAction = 'light-attack';
const H: GameAction = 'heavy-attack';
const J: GameAction = 'jump';
const G: GameAction = 'grab';

interface Scene { world: World; kratos: EntityState; enemy: EntityState }

function arena(dx = 230): Scene {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== enemy.id) other.x = -500;
  Object.assign(kratos, { x: 200, facing: 1, mp: 100 });
  Object.assign(enemy, { x: 200 + dx, y: kratos.y, hp: 9999 });
  return { world, kratos, enemy };
}

/** Steps until `id` is on its tick `tick`, tapping `presses` as the combo takes them. */
function reach({ world }: Scene, id: StrikeId, presses: readonly GameAction[], tick: number): void {
  let next = 0;
  for (let n = 0; n < 400; n += 1) {
    const strike = world.peekStrike();
    if (strike?.id === id && strike.tick >= tick) return;
    const press = next < presses.length && (n === 0 || (strike && !strike.queued && n % 2 === 0));
    world.step(press ? [presses[next++]] : []);
  }
  assert.fail(`never reached ${id} ${tick}`);
}

/** What Kratos does next after leaving the blow he is in. */
function nextMove({ world, kratos }: Scene, limit = 90): string {
  const before = world.peekStrike();
  for (let n = 0; n < limit; n += 1) {
    world.step([]);
    const now = world.peekStrike();
    if (kratos.rollPhase !== 'none') return 'roll';
    if (kratos.magicPhase !== 'none') return 'magic';
    if (kratos.grabPhase !== 'none') return 'grab';
    if (now && (now.id !== before?.id || now.tick < before.tick)) return now.id;
    if (!now && !kratos.grounded && kratos.vy < 0) return 'jump';
  }
  return 'none';
}

const CLOSERS: [StrikeId, GameAction[]][] = [
  ['square6', [L, L, L, L, L, L]],
  ['triangle', [H]],
  ['plume', [L, L, H]],
  ['spirit', [L, L, L, L, L, H]],
];
const FINISHERS = CLOSERS.filter(([id]) => id === 'plume' || id === 'spirit');

describe('a blow that closes a combo keeps the last button pressed since it landed', () => {
  for (const [id, presses] of CLOSERS) {
    for (const [button, blow] of [[L, 'square1'], [H, 'triangle']] as const) {
      it(`${id}: ${button} on its first cut comes out as soon as it lets go`, () => {
        const scene = arena();
        reach(scene, id, presses, strikeActiveTicks(STRIKES[id]).first);
        scene.world.step([button]);
        assert.equal(nextMove(scene), blow);
      });
    }

    it(`${id}: the button cuts the end of the gesture instead of waiting for all of it`, () => {
      const def = STRIKES[id];
      const opens = Array.from({ length: strikeLength(def) }, (_, t) => t).find((t) => strikeCancellable(def, t));
      assert.ok(opens !== undefined && opens < strikeLength(def) - 2, `opens on ${opens}`);
      assert.ok(opens > strikeActiveTicks(def).last, 'never before the last cut');
      const scene = arena();
      reach(scene, id, presses, opens - 1);
      scene.world.step([L]);
      scene.world.step([]);
      assert.equal(scene.world.peekStrike()?.id, 'square1');
    });
  }

  for (const [id, presses] of FINISHERS) {
    for (const [button, move] of [['dodge', 'roll'], ['magic', 'magic'], [J, 'jump'], [G, 'grab']] as const) {
      it(`${id}: ${button} pressed at any moment of it is not lost`, () => {
        for (const at of [1, 12, 24]) {
          const scene = arena();
          reach(scene, id, presses, at);
          scene.world.step([button]);
          assert.equal(nextMove(scene, 120), move, `pressed on ${at}`);
        }
      });
    }

    it(`${id}: only the last one counts`, () => {
      for (const [first, last, move] of [[L, 'dodge', 'roll'], ['dodge', L, 'square1'], [J, G, 'grab'], [G, 'magic', 'magic'], [J, 'dodge', 'roll']] as const) {
        const scene = arena();
        reach(scene, id, presses, strikeActiveTicks(STRIKES[id]).first);
        scene.world.step([first]);
        scene.world.step([]);
        scene.world.step([last]);
        assert.equal(nextMove(scene, 120), move, `${first} then ${last}`);
        for (let n = 0; n < 30; n += 1) scene.world.step([]);
        assert.notEqual(scene.kratos.rollPhase !== 'none' && move !== 'roll', true);
      }
    });
  }

  it('three triangles in a row are three blows, however fast', () => {
    for (const pace of [13, 18, 30, 40]) {
      const { world } = arena();
      let blows = 0;
      let last = 99;
      for (let n = 0; n < 200; n += 1) {
        world.step(n % pace === 0 && n < pace * 3 ? [H] : []);
        const strike = world.peekStrike();
        if (strike?.id === 'triangle' && strike.tick < last) blows += 1;
        last = strike?.id === 'triangle' ? strike.tick : 99;
      }
      assert.ok(blows >= 2, `${blows} blows, one every ${pace} ticks`);
      if (pace >= 30) assert.equal(blows, 3);
    }
  });

  it('nothing pressed, nothing changes: the blow takes the ticks it had', () => {
    for (const [id, presses] of CLOSERS) {
      const scene = arena();
      reach(scene, id, presses, 0);
      let ticks = 0;
      while (scene.world.peekStrike()?.id === id) { scene.world.step([]); ticks += 1; }
      assert.ok(ticks >= strikeLength(STRIKES[id]) - 3, `${id}: ${ticks}`);
    }
  });
});

describe('after the launcher', () => {
  it('jump and then square: he jumps and lashes in the air', () => {
    for (const [jump, square] of [[18, 22], [20, 30], [22, 36]]) {
      const { world, kratos } = arena(45);
      const floor = kratos.y;
      const seen: string[] = [];
      for (let n = 0; n < 130; n += 1) {
        assert.ok(floor - kratos.y < CONFIG.combat.feel.ascensionCarryPx, 'he does not fly over the soldier');
        const pressed: GameAction[] = [];
        if (n < 14) pressed.push(H);
        if (n === jump) pressed.push(J);
        if (n === square) pressed.push(L);
        world.step(pressed);
        const id = world.peekStrike()?.id;
        if (id && seen.at(-1) !== id) seen.push(id);
      }
      assert.deepEqual(seen, ['triangle', 'launcher', 'air1'], `jump ${jump}, square ${square}`);
      assert.ok(kratos.grounded);
    }
  });
});

describe('the first air square after the launcher', () => {
  it('goes up to the soldier: all three land on him, from the earliest jump', () => {
    for (const facing of [1, -1] as const) {
      for (const jump of [20, 28, 34, 40]) {
        for (const [dx, lead] of [[35, 0], [50, 6], [70, 3], [50, 1]]) {
          const { world, kratos, enemy } = arena(dx);
          Object.assign(kratos, { facing });
          enemy.x = kratos.x + dx * facing;
          const hits = new Set<string>();
          for (let n = 0; n < 110; n += 1) {
            const { hp } = enemy;
            const pressed: GameAction[] = [];
            if (n < 14) pressed.push(H);
            if (n === jump) pressed.push(J);
            if (n > jump && (n - jump) % 8 === lead) pressed.push(L);
            world.step(pressed);
            if (enemy.hp < hp) hits.add(world.peekStrike()?.id ?? '-');
          }
          for (const id of ['launcher', 'air1', 'air2', 'air3']) assert.ok(hits.has(id), `jump ${jump}, ${dx} px: ${[...hits]}`);
        }
      }
    }
  });
});

describe('an air blow about to land', () => {
  it('circle grabs on the deck whenever it is pressed on the way down, also while the hit freezes the world', () => {
    const missed: number[] = [];
    for (let at = 50; at <= 80; at += 1) {
      const { world, kratos, enemy } = arena(62);
      let grabbed = false;
      for (let n = 0; n < 110; n += 1) {
        if (n < 60) Object.assign(enemy, { aiState: 'hitstun', hitstunTicks: 20 });
        const pressed: GameAction[] = [];
        if (n >= 20 && n < 24) pressed.push(J);
        if (n >= 34 && n < 38) pressed.push(H);
        if (n >= at && n < at + 4) pressed.push(G);
        world.step(pressed);
        grabbed ||= kratos.grabPhase !== undefined && kratos.grabPhase !== 'none';
      }
      if (!grabbed) missed.push(at);
    }
    assert.deepEqual(missed, []);
  });

  it('circle on its landing grabs at once', () => {
    const scene = arena();
    scene.world.step([J]);
    for (let n = 0; n < 14; n += 1) scene.world.step([]);
    scene.world.step([H]);
    for (let n = 0; n < 60 && !scene.kratos.grounded; n += 1) scene.world.step([]);
    assert.equal(scene.world.peekStrike()?.id, 'airTriangle');
    scene.world.step([G]);
    assert.notEqual(scene.kratos.grabPhase, 'none');
  });

  /** Jumps, throws `blow` and returns the scene when Kratos is within `px` of the deck, still in the blow. */
  function falling(blow: GameAction, px: number): Scene | null {
    for (let press = 14; press < 34; press += 1) {
      const scene = arena();
      const floor = scene.kratos.y;
      for (let n = 0; n < 80; n += 1) {
        scene.world.step(n === 0 ? [J] : n === press ? [blow] : []);
        const { kratos, world } = scene;
        if (n > press && !kratos.grounded && kratos.vy > 0 && floor - kratos.y < px && STRIKES[world.peekStrike()?.id ?? 'square1'].air) return scene;
      }
    }
    return null;
  }

  for (const blow of [L, H]) {
    for (const [button, move] of [[J, 'jump'], [G, 'grab'], ['dodge', 'roll']] as const) {
      it(`${blow}: ${button} pressed just before the deck comes out on it`, () => {
        const scene = falling(blow, 14);
        assert.ok(scene, 'found the moment');
        scene.world.step([button]);
        assert.equal(nextMove(scene, 40), move);
      });
    }
  }
});

describe('a button pressed while he cannot answer comes out when he can', () => {
  const hurt = (): Scene => {
    const scene = arena();
    scene.kratos.hitstunTicks = CONFIG.player.damage.hurtHitstunTicks;
    return scene;
  };
  for (const [button, move] of [['dodge', 'roll'], [J, 'jump'], [L, 'square1'], [H, 'triangle'], [G, 'grab'], ['magic', 'magic']] as const) {
    it(`${button} pressed as he reels from a blow`, () => {
      const scene = hurt();
      for (let n = 0; n < 4; n += 1) scene.world.step([]);
      scene.world.step([button]);
      assert.equal(scene.world.peekStrike(), null, 'the blow still holds him');
      assert.equal(nextMove(scene, 20), move);
    });

    it(`${button} pressed while a missed R1 holds him`, () => {
      const scene = arena();
      scene.world.step(['counter']);
      for (let n = 0; n < CONFIG.player.guard.counter.windowTicks + 3; n += 1) scene.world.step([]);
      scene.world.step([button]);
      let waited = 0;
      while (scene.kratos.guardPhase !== 'none') {
        assert.equal(scene.world.peekStrike(), null);
        assert.equal(scene.kratos.rollPhase, 'none');
        scene.world.step([]);
        waited += 1;
      }
      assert.ok(waited > 10, 'the price is still paid');
      scene.world.step([]);
      const now = scene.world.peekStrike()?.id;
      assert.equal(now ?? (scene.kratos.rollPhase !== 'none' ? 'roll' : scene.kratos.magicPhase !== 'none' ? 'magic' : scene.kratos.grabPhase !== 'none' ? 'grab' : !scene.kratos.grounded ? 'jump' : 'none'), move);
    });
  }

  it('the last button wins, and a second blow makes him forget it', () => {
    const scene = hurt();
    scene.world.step([]);
    scene.world.step([L]);
    scene.world.step([]);
    scene.world.step(['dodge']);
    assert.equal(nextMove(scene, 20), 'roll');
    for (let n = 0; n < 40; n += 1) scene.world.step([]);
    assert.equal(scene.world.peekStrike(), null);
  });
});

describe('a short tap of L1 turns the blow away', () => {
  it('whatever the tap lasts, the whole parry window opens, and then the guard comes down', () => {
    const { startupTicks, parryWindowTicks, recoveryTicks } = CONFIG.player.guard;
    for (const tap of [1, 2, 3, 5]) {
      const { world, kratos } = arena();
      let parries = 0;
      let up = 0;
      for (let n = 0; n < 40; n += 1) {
        world.step(n < tap ? ['guard'] : []);
        if (kratos.parryActive) parries += 1;
        if (kratos.guardPhase !== 'none') up += 1;
      }
      assert.equal(parries, parryWindowTicks, `a tap of ${tap}`);
      assert.ok(up <= startupTicks + parryWindowTicks + recoveryTicks + 1, `${up} ticks up`);
    }
  });

  it('a blow or a roll does not wait for the window to close', () => {
    for (const [button, check] of [[L, (s: Scene) => s.world.peekStrike()?.id === 'square1'], ['dodge', (s: Scene) => s.kratos.rollPhase !== 'none']] as const) {
      const scene = arena();
      scene.world.step(['guard']);
      scene.world.step([]);
      scene.world.step([]);
      scene.world.step([button]);
      assert.ok(check(scene), button);
    }
  });
});
