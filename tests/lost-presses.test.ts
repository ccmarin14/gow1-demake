import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, ROLL_TICKS } from '../src/config';
import { STRIKES, strikeLength, type StrikeId } from '../src/sim/strike';
import { World } from '../src/sim/world';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';

const L: GameAction = 'light-attack';
const H: GameAction = 'heavy-attack';
const G: GameAction = 'grab';
const Q: GameAction = 'guard';

function arena(dx = 230): { world: World; kratos: EntityState; enemy: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== enemy.id) other.x = -500;
  kratos.x = 200;
  kratos.facing = 1;
  Object.assign(enemy, { x: 200 + dx, y: kratos.y, hp: 9999 });
  return { world, kratos, enemy };
}

/** Taps each button as soon as the blow in progress takes it, until `id` is under way. */
function reach(world: World, id: StrikeId, presses: readonly GameAction[]): void {
  let next = 0;
  for (let n = 0; n < 300; n += 1) {
    const strike = world.peekStrike();
    if (strike?.id === id) return;
    const press = next < presses.length && (n === 0 || (strike && !strike.queued && n % 2 === 0));
    world.step(press ? [presses[next++]] : []);
  }
  assert.fail(`never reached ${id}`);
}

/** Taps `button` once and returns the blow (or grab) it brings within `limit` ticks, and how long it took. */
function tap(world: World, kratos: EntityState, button: GameAction, limit = 40): { blow: string; after: number } {
  const before = world.peekStrike()?.id;
  for (let n = 0; n < limit; n += 1) {
    world.step(n === 0 ? [button] : []);
    const now = world.peekStrike()?.id;
    if (now && now !== before) return { blow: now, after: n };
    if (kratos.grabPhase !== 'none') return { blow: 'grab', after: n };
  }
  return { blow: 'none', after: limit };
}

const FINISHERS: [StrikeId, GameAction[]][] = [
  ['square6', [L, L, L, L, L, L]],
  ['triangle', [H]],
  ['plume', [L, L, H]],
  ['spirit', [L, L, L, L, L, H]],
];

describe('a blow pressed as another one ends is not lost', () => {
  for (const [id, presses] of FINISHERS) {
    for (const [button, blow] of [[L, 'square1'], [H, 'triangle']] as const) {
      it(`${button} in the closing ticks of ${id} brings the next blow as soon as it ends`, () => {
        for (const early of [2, 6, 10]) {
          const { world, kratos } = arena();
          reach(world, id, presses);
          while ((world.peekStrike()?.tick ?? 0) < strikeLength(STRIKES[id]) - early) world.step([]);
          if (id === 'triangle' && button === H) {
            // The same blow again: it is the tick that starts over.
            world.step([H]);
            for (let n = 0; n < early; n += 1) world.step([]);
            assert.equal(world.peekStrike()?.id, 'triangle', `${early} ticks before the end`);
            assert.ok((world.peekStrike()?.tick ?? 99) < 5);
            continue;
          }
          const next = tap(world, kratos, button);
          assert.equal(next.blow, blow, `${early} ticks before the end`);
          assert.ok(next.after <= early, `after ${next.after} ticks`);
        }
      });
    }
  }

  it('a press long before the end is mashing, not an order', () => {
    const { world, kratos } = arena();
    reach(world, 'triangle', [H]);
    for (let n = 0; n < 5; n += 1) world.step([]);
    assert.equal(tap(world, kratos, L, 60).blow, 'none');
  });

  it('a roll or a guard asked for after it wins', () => {
    const { world, kratos } = arena();
    reach(world, 'plume', [L, L, H]);
    while ((world.peekStrike()?.tick ?? 0) < strikeLength(STRIKES.plume) - 8) world.step([]);
    world.step([L]);
    world.step(['dodge']);
    for (let n = 0; n < 6; n += 1) world.step([]);
    assert.notEqual(kratos.rollPhase, 'none');
    assert.equal(world.peekStrike(), null);
    for (let n = 0; n < ROLL_TICKS + 6; n += 1) world.step([]);
    assert.equal(world.peekStrike(), null, 'and the old square does not come out behind it');
  });
});

describe('the way from the launcher to Ascension takes the next blow, it is not cut by it', () => {
  for (const from of ['launcher', 'ascension'] as const) {
    it(`square pressed in the ${from === 'launcher' ? 'end of the launcher' : 'crouch'} waits for the air`, () => {
      const { world, kratos } = arena(40);
      for (let n = 0; n < 60; n += 1) {
        const strike = world.peekStrike();
        if (from === 'launcher' ? strike?.id === 'launcher' && strike.tick >= 16 : strike?.id === 'ascension') break;
        world.step([H]);
      }
      world.step([H, L]);
      const seen = new Set<string>();
      for (let n = 0; n < 40; n += 1) {
        world.step(n < 14 ? [H] : []);
        seen.add(world.peekStrike()?.id ?? 'none');
      }
      assert.ok(seen.has('ascension'), 'he leaps');
      assert.ok(seen.has('air1'), 'and lashes in the air');
      assert.ok(!seen.has('square1'));
      assert.equal(kratos.grounded, false);
    });
  }

  it('square tapped while the Harpoon flies from the deck does not call the chain back', () => {
    const { world, enemy } = arena(40);
    for (let n = 0; n < 60 && enemy.aiState !== 'juggle'; n += 1) world.step(n < 14 ? [H] : []);
    for (let n = 0; n < 40 && world.peekStrike()?.id !== 'harpoon'; n += 1) world.step(n % 2 ? [] : [G]);
    const { hp } = enemy;
    world.step([L]);
    for (let n = 0; n < 12; n += 1) world.step([]);
    assert.ok(enemy.hp < hp, 'the chain still catches him');
  });
});

describe('a blow pressed on the way down comes out on the deck', () => {
  it('square just before the air triangle lands starts square 1', () => {
    const { world, kratos } = arena();
    world.step(['jump']);
    for (let n = 0; n < 16; n += 1) world.step([]);
    world.step([H]);
    while ((world.peekStrike()?.tick ?? 99) < 24) world.step([]);
    assert.equal(kratos.grounded, false);
    assert.equal(tap(world, kratos, L).blow, 'square1');
  });

  it('triangle too low for the air one always becomes the ground triangle, however slowly he falls', () => {
    for (const afterCombo of [false, true]) {
      let tried = 0;
      for (let press = 10; press < 90; press += 1) {
        const { world, kratos } = arena();
        const floor = kratos.y;
        world.step(['jump']);
        let left = afterCombo ? 3 : 0;
        for (let n = 1; n < press; n += 1) {
          const strike = world.peekStrike();
          const blow = left > 0 && n > 12 && !strike?.queued && n % 2 === 0;
          if (blow) left -= 1;
          world.step(blow ? [L] : []);
        }
        const altitude = floor - kratos.y;
        if (kratos.grounded || world.peekStrike() || kratos.vy < 0 || altitude >= CONFIG.combat.feel.minAirHeavyAltitudePx) continue;
        tried += 1;
        assert.equal(tap(world, kratos, H).blow, 'triangle', `from ${Math.round(altitude)} px${afterCombo ? ' after an air combo' : ''}`);
      }
      assert.ok(tried > 0, `${tried} heights tried`);
    }
  });
});

describe('a blow pressed with the guard up comes out as it drops', () => {
  for (const [button, blow] of [[L, 'square1'], [H, 'triangle'], [G, 'grab']] as const) {
    it(`${button} pressed while guarding waits for the guard to be let go, and not a tick more`, () => {
      const { world, kratos } = arena(40);
      for (let n = 0; n < 12; n += 1) world.step([Q]);
      world.step([Q, button]);
      for (let n = 0; n < 5; n += 1) world.step([Q]);
      assert.equal(world.peekStrike(), null, 'the guard holds');
      assert.equal(kratos.guardPhase, 'active');
      world.step([]);
      assert.equal(world.peekStrike()?.id ?? (kratos.grabPhase === 'none' ? 'none' : 'grab'), blow);
      assert.equal(kratos.guardPhase, 'none');
    });

    it(`${button} pressed while the guard comes down is taken at once`, () => {
      const { world, kratos } = arena(40);
      for (let n = 0; n < 12; n += 1) world.step([Q]);
      world.step([]);
      assert.equal(kratos.guardPhase, 'recovery');
      const next = tap(world, kratos, button);
      assert.deepEqual(next, { blow, after: 0 });
    });
  }

  it('after a parry the answer lands while the soldier still reels', () => {
    const { world, kratos, enemy } = arena(28);
    Object.assign(enemy, { aiState: 'slash', aiTicks: 0, facing: -1, attackFacing: -1, attackHits: [] });
    kratos.guardPhase = 'active';
    kratos.guardTicks = 1;
    kratos.parryActive = true;
    for (let n = 0; n < 10 && !kratos.parryContacts; n += 1) world.step([Q]);
    assert.equal(kratos.parryContacts, 1);
    world.step([Q, L]);
    for (let n = 0; n < 6; n += 1) world.step([Q]);
    const { hp } = enemy;
    for (let n = 0; n < 24 && enemy.hp === hp; n += 1) {
      assert.equal(enemy.aiState, 'hitstun');
      world.step([]);
    }
    assert.ok(enemy.hp < hp);
  });

  it('a hit forgets the triangle that was waiting for the deck', () => {
    for (let press = 15; press < 45; press += 1) {
      const { world, kratos } = arena();
      let hit = false;
      for (let n = 0; n < 110; n += 1) {
        if (n === press && !kratos.grounded) world.spawnArrow(kratos.x + 16, kratos.y - 24, -CONFIG.enemy.archer.arrowSpeed);
        world.step(n < 4 ? ['jump'] : n === press ? [H] : []);
        hit ||= kratos.hp < 100;
        if (hit && kratos.hitstunTicks === 0) assert.equal(world.peekStrike(), null, `pressed on tick ${press}`);
      }
    }
  });

  it('an old press is forgotten', () => {
    const { world } = arena(40);
    for (let n = 0; n < 12; n += 1) world.step([Q]);
    world.step([Q, L]);
    for (let n = 0; n < 40; n += 1) world.step([Q]);
    for (let n = 0; n < 10; n += 1) world.step([]);
    assert.equal(world.peekStrike(), null);
  });
});

describe('circle is remembered like square and triangle', () => {
  it('pressed in a roll it grabs as the roll ends', () => {
    for (const at of [3, 10, 17]) {
      const { world, kratos } = arena(140);
      world.step(['dodge']);
      for (let n = 1; n < at; n += 1) world.step([]);
      assert.equal(tap(world, kratos, G, ROLL_TICKS + 3).blow, 'grab', `pressed on roll tick ${at}`);
    }
  });

  it('pressed right after square it still grabs once square lets it', () => {
    for (const at of [1, 3, 4]) {
      const { world, kratos } = arena(40);
      world.step([L]);
      for (let n = 1; n < at; n += 1) world.step([]);
      world.step([G]);
      for (let n = 0; n < 40 && kratos.grabPhase === 'none'; n += 1) world.step([]);
      assert.notEqual(kratos.grabPhase, 'none', `pressed on tick ${at}`);
    }
  });

  it('the last button pressed decides: square after circle carries the combo on', () => {
    const { world, kratos } = arena(40);
    world.step([L]);
    for (let n = 1; n < 6; n += 1) world.step([]);
    world.step([G]);
    world.step([]);
    world.step([L]);
    for (let n = 0; n < 30 && world.peekStrike()?.id !== 'square2'; n += 1) world.step([]);
    assert.equal(world.peekStrike()?.id, 'square2');
    assert.equal(kratos.grabPhase, 'none');
  });
});
