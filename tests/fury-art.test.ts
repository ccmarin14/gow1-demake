import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FURY_COLORS, FURY_MARGIN, FURY_STEPS, burns, paintFury } from '../src/entities/furyArt';
import type { EntityState } from '../src/sim/types';

/** A soldier of 6 x 20 in the middle of a frame of 24 x 30, feet on its last row. */
const [W, H] = [24, 30];
const body = new Uint8ClampedArray(W * H * 4);
for (let y = 10; y < 30; y += 1) for (let x = 9; x < 15; x += 1) body.set([90, 90, 80, 255], (y * W + x) * 4);
const wide = W + FURY_MARGIN.side * 2;
const tall = H + FURY_MARGIN.top;
const at = (px: Uint8ClampedArray, x: number, y: number) => {
  const i = ((y + FURY_MARGIN.top) * wide + x + FURY_MARGIN.side) * 4;
  return px[i + 3] === 0 ? null : (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
};

describe('the fire of a furious soldier', () => {
  it('goes round him and never over him nor under the deck', () => {
    for (let step = 0; step < FURY_STEPS; step += 1) {
      const fire = paintFury(body, W, H, step);
      assert.equal(fire.length, wide * tall * 4);
      for (let y = 10; y < 30; y += 1) {
        for (let x = 9; x < 15; x += 1) assert.equal(at(fire, x, y), null, 'the drawing of the soldier is left alone');
        assert.equal(at(fire, 8, y), FURY_COLORS.red);
        assert.equal(at(fire, 15, y), FURY_COLORS.red);
      }
      for (let x = 9; x < 15; x += 1) assert.notEqual(at(fire, x, 9), null);
    }
  });

  it('burns: it rises over his head and every step is another', () => {
    const steps = Array.from({ length: FURY_STEPS }, (_, step) => paintFury(body, W, H, step));
    assert.equal(new Set(steps.map((px) => px.join())).size, FURY_STEPS);
    for (const px of steps) {
      let over = 0;
      for (let y = -FURY_MARGIN.top; y < 8; y += 1) for (let x = 0; x < W; x += 1) if (at(px, x, y) !== null) over += 1;
      assert.ok(over >= 3, `${over} pixels over his head`);
    }
  });

  it('is whole pixels of its three colours, far brighter than the deck and the soldier', () => {
    const colors = new Set<number>(Object.values(FURY_COLORS));
    for (const px of [paintFury(body, W, H, 0), paintFury(body, W, H, 3)]) {
      for (let i = 0; i < px.length; i += 4) {
        assert.ok(px[i + 3] === 0 || px[i + 3] === 255);
        if (px[i + 3]) assert.ok(colors.has((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]));
      }
    }
    // the planks go from 0x2a1c17 to 0x7a4a2c: none has such a red
    for (const color of colors) assert.ok((color >> 16) - (color & 0xff) >= 150, color.toString(16));
  });
});

describe('when he burns', () => {
  const soldier = (over: Partial<EntityState>) => ({ kind: 'legionnaire', furious: true, aiState: 'guard', grounded: true, ...over }) as EntityState;

  it('while nothing but the Ira or Circle can stop him, and it goes out when one of them does', () => {
    for (const aiState of ['get_up', 'approach', 'guard', 'windup', 'heavy_windup', 'slash', 'heavy_slash', 'recover'] as const) assert.ok(burns(soldier({ aiState })), aiState);
    for (const aiState of ['hitstun', 'grabbed', 'juggle', 'knockdown', 'death'] as const) assert.ok(!burns(soldier({ aiState })), aiState);
    assert.ok(!burns(soldier({ furious: undefined })));
  });
});
