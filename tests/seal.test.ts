import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  blockBySeal, breakSeal, createSeal, raiseSeal, SEAL_TICKS, SEAL_WIDTH, sealBlocks, stepSeal, strikeSeal,
  type SealState,
} from '../src/sim/seal';

const after = (seal: SealState, ticks: number): SealState => {
  let next = seal;
  for (let i = 0; i < ticks; i += 1) next = stepSeal(next);
  return next;
};
const active = (): SealState => raiseSeal(createSeal(400, 1, 'dormant'));

describe('the seal of a horde block', () => {
  it('stands dormant and blocks, or starts open and does not', () => {
    const dormant = after(createSeal(400, 1, 'dormant'), 500);
    assert.equal(dormant.phase, 'dormant');
    assert.equal(sealBlocks(dormant), true);
    const open = after(createSeal(400, 1, 'open'), 500);
    assert.equal(open.phase, 'open');
    assert.equal(sealBlocks(open), false);
  });

  it('appears in 24 ticks and blocks from the first one', () => {
    const raised = raiseSeal(createSeal(504, -1, 'open'));
    assert.deepEqual([raised.phase, raised.ticks, sealBlocks(raised)], ['appearing', 0, true]);
    assert.equal(SEAL_TICKS.appearing, 24);
    for (let t = 1; t < 24; t += 1) {
      const seal = after(raised, t);
      assert.deepEqual([seal.phase, seal.ticks, sealBlocks(seal)], ['appearing', t, true]);
    }
    assert.deepEqual([after(raised, 24).phase, sealBlocks(after(raised, 24))], ['active', true]);
  });

  it('wakes up at once when it was already standing dormant', () => {
    const woken = active();
    assert.equal(woken.phase, 'active');
    assert.equal(woken.awakeTicks, 0);
    assert.equal(after(woken, 9).awakeTicks, 9);
  });

  it('is struck for 14 ticks at the height of the blow, without opening nor falling asleep', () => {
    const struck = strikeSeal(after(active(), 50), 212);
    assert.deepEqual([struck.phase, struck.ticks, struck.hitY], ['struck', 0, 212]);
    assert.equal(SEAL_TICKS.struck, 14);
    for (let t = 1; t < 14; t += 1) assert.deepEqual([after(struck, t).phase, sealBlocks(after(struck, t))], ['struck', true]);
    const back = after(struck, 14);
    assert.deepEqual([back.phase, back.awakeTicks, sealBlocks(back)], ['active', 64, true]);
  });

  it('takes a second blow from its first tick again', () => {
    const again = strikeSeal(after(strikeSeal(active(), 212), 9), 150);
    assert.deepEqual([again.phase, again.ticks, again.hitY], ['struck', 0, 150]);
  });

  it('ignores blows while it is not awake', () => {
    const appearing = raiseSeal(createSeal(400, 1, 'open'));
    for (const seal of [createSeal(400, 1, 'dormant'), createSeal(400, 1, 'open'), appearing, breakSeal(active())]) {
      assert.equal(strikeSeal(seal, 200), seal, seal.phase);
    }
  });

  it('breaks in 36 ticks and lets nobody through before the last', () => {
    assert.equal(SEAL_TICKS.breaking, 36);
    for (const from of [active(), strikeSeal(active(), 200), raiseSeal(createSeal(400, 1, 'open'))]) {
      const broken = breakSeal(from);
      for (let t = 0; t < 36; t += 1) {
        assert.deepEqual([after(broken, t).phase, sealBlocks(after(broken, t))], ['breaking', true], `${from.phase} ${t}`);
      }
      assert.deepEqual([after(broken, 36).phase, sealBlocks(after(broken, 36))], ['open', false]);
    }
  });

  it('does not break when no fight woke it, nor twice', () => {
    for (const seal of [createSeal(400, 1, 'dormant'), createSeal(400, 1, 'open'), after(breakSeal(active()), 10)]) {
      assert.equal(breakSeal(seal), seal, seal.phase);
    }
  });

  it('stops a body on both sides: at the limit from the arena, at the far face from outside', () => {
    for (const side of [1, -1] as const) {
      const seal = createSeal(400, side, 'dormant');
      const inside = 400 - side * 60;
      const outside = 400 + side * (SEAL_WIDTH + 60);
      assert.equal(blockBySeal(seal, inside, 400 + side * 10, 16), 400 - side * 16);
      assert.equal(blockBySeal(seal, inside, outside, 16), 400 - side * 16, 'a fast body does not tunnel through');
      assert.equal(blockBySeal(seal, outside, 400 + side * 20, 16), 400 + side * (SEAL_WIDTH + 16));
      assert.equal(blockBySeal(seal, outside, inside, 16), 400 + side * (SEAL_WIDTH + 16));
      assert.equal(blockBySeal(seal, inside, inside + side * 5, 16), inside + side * 5, 'away from it nothing changes');
      assert.equal(blockBySeal(seal, 400 + side * 20, 400 + side * 21, 16), 400 - side * 16, 'caught inside: to the arena');
    }
  });

  it('stops nobody once open', () => {
    assert.equal(blockBySeal(after(breakSeal(active()), 36), 300, 500, 16), 500);
  });

  it('never changes the state it is given', () => {
    const seal = Object.freeze(active());
    const before = JSON.stringify(seal);
    stepSeal(seal); raiseSeal(seal); strikeSeal(seal, 100); breakSeal(seal);
    assert.equal(JSON.stringify(seal), before);
  });
});
