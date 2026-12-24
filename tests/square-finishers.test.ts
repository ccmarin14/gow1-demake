import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { PLAYER_ID, type EntityState, type GameAction } from '../src/sim/types';

const SQUARE: GameAction = 'light-attack';
const TRIANGLE: GameAction = 'heavy-attack';

/** From 7 presses a second to one every half a second. */
const TEMPOS = [8, 10, 12, 14, 16, 18, 22, 28, 34];

interface Played { strikes: string[]; leapPx: number; slams: number }

/** Taps `buttons`, `gap` ticks from one to the next, `extra` being what is pressed on given ticks after the last one. */
function play(buttons: readonly GameAction[], gap: number, soldierAt: number | null, extra: Record<number, GameAction> = {}): Played {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  Object.assign(kratos, { x: 200, facing: 1 });
  for (const foe of world.peekTargets() as EntityState[]) {
    if (foe.id === 'legionnaire-1' && soldierAt !== null) Object.assign(foe, { x: 200 + soldierAt, y: kratos.y, hp: 9999 });
    else Object.assign(foe, { isDead: true, aiState: 'death', hp: 0 });
  }
  const deck = kratos.y;
  const out: Played = { strikes: [], leapPx: 0, slams: 0 };
  let last = '';
  for (let tick = 0; tick < buttons.length * gap + 240; tick += 1) {
    const i = Math.floor(tick / gap);
    const pressed = i < buttons.length && tick % gap < 3 ? buttons[i] : extra[tick - (buttons.length - 1) * gap];
    world.step(pressed ? [pressed] : []);
    const id = world.peekStrike()?.id ?? '';
    if (id && id !== last) out.strikes.push(id);
    last = id;
    out.leapPx = Math.max(out.leapPx, deck - kratos.y);
    if (world.consumeStrikeImpactNotice() && kratos.grounded && (id === 'plume' || id === 'spirit')) out.slams += 1;
  }
  return out;
}

const combo = (squares: number): GameAction[] => [...Array<GameAction>(squares).fill(SQUARE), TRIANGLE];
const squaresTo = (count: number): string[] => Array.from({ length: count }, (_, i) => `square${i + 1}`);

describe('squares and then triangle: the squares pressed decide the blow, at any tempo', () => {
  for (const soldierAt of [null, 40]) {
    const where = soldierAt === null ? 'alone' : `with a soldier at ${soldierAt} px`;
    for (const [squares, finisher] of [[2, 'plume'], [3, 'plume'], [4, 'plume'], [5, 'spirit']] as const) {
      it(`${squares} and triangle, ${where}: every square and ${finisher}`, () => {
        for (const gap of TEMPOS) {
          assert.deepEqual(play(combo(squares), gap, soldierAt).strikes, [...squaresTo(squares), finisher], `${gap} ticks apart`);
        }
      });
    }
    it(`one and triangle, ${where}: the plain triangle`, () => {
      for (const gap of TEMPOS) assert.deepEqual(play(combo(1), gap, soldierAt).strikes, ['square1', 'triangle'], `${gap} ticks apart`);
    });
  }

  it('more than five in a hurry, before the sixth is out, give the strongest blow too', () => {
    for (const squares of [6, 7, 8]) assert.deepEqual(play(combo(squares), 8, null).strikes, [...squaresTo(5), 'spirit']);
  });

  it('the strongest blow is a leap that is seen, and the plain one stays on the deck', () => {
    const { leapPx, slams } = play(combo(5), 12, null);
    assert.equal(slams, 1, 'he is on the deck when the blades hit it');
    assert.ok(leapPx >= 20 && leapPx <= 32, `leaps ${leapPx} px`);
    assert.equal(play(combo(4), 12, null).leapPx, 0);
  });
});

describe('what the count of squares does not change', () => {
  it('without the triangle, squares pressed in a hurry do not go on by themselves after the last press', () => {
    const { strikes } = play(Array<GameAction>(5).fill(SQUARE), 8, null);
    assert.deepEqual(strikes, squaresTo(strikes.length));
    assert.ok(strikes.length <= 3, strikes.join());
  });

  it('a square after the triangle takes it back: the last button counts', () => {
    const { strikes } = play([SQUARE, SQUARE, SQUARE, TRIANGLE, SQUARE], 6, null);
    assert.ok(!strikes.includes('plume') && !strikes.includes('triangle'), strikes.join());
  });

  it('a roll, a jump or the guard leaves the squares and the triangle that were waiting', () => {
    for (const escape of ['dodge-back', 'jump', 'guard'] as GameAction[]) {
      const { strikes } = play(combo(5), 8, null, { 10: escape, 11: escape, 12: escape });
      assert.ok(!strikes.includes('spirit') && !strikes.includes('plume') && strikes.length < 5, `${escape}: ${strikes.join()}`);
    }
  });

  it('a new combo starts its own count', () => {
    const quick = Array<GameAction>(4).fill(SQUARE);
    const world = new World();
    world.loadScenario('legionnaire');
    for (const foe of world.peekTargets() as EntityState[]) Object.assign(foe, { isDead: true, aiState: 'death', hp: 0 });
    const seen: string[] = [];
    const tap = (button: GameAction, ticks: number): void => {
      for (let i = 0; i < ticks; i += 1) {
        world.step(i < 3 ? [button] : []);
        const id = world.peekStrike()?.id ?? '';
        if (id && id !== seen.at(-1)) seen.push(id);
      }
    };
    quick.forEach((button) => tap(button, 6));
    for (let i = 0; i < 120; i += 1) world.step([]);
    seen.length = 0;
    tap(SQUARE, 12);
    tap(TRIANGLE, 60);
    assert.deepEqual(seen, ['square1', 'triangle']);
  });
});
