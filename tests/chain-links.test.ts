import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { drawStrikeChain, type LinkColors } from '../src/entities/chainLinks';
import { PixelBuffer } from '../src/entities/pixelBuffer';
import type { Vec2 } from '../src/sim/strike';

// The chains of □, △ and the Harpoon have the iron links of the Toss (user: "me gusta"), lighter.

const { iron, hot } = CONFIG.presentation.tossChain;
const hex = (buffer: PixelBuffer, x: number, y: number): number => {
  const at = ((y - buffer.originY) * buffer.width + (x - buffer.originX)) * 4;
  return buffer.bytes[at + 3] === 0 ? -1 : (buffer.bytes[at] << 16) | (buffer.bytes[at + 1] << 8) | buffer.bytes[at + 2];
};
const isOf = (colors: LinkColors, color: number): boolean => Object.values(colors).includes(color);
const draw = (a: Vec2, b: Vec2, sag = 0): PixelBuffer => {
  const buffer = new PixelBuffer(288, 160);
  buffer.setOrigin(0, 0);
  drawStrikeChain(buffer, a, b, sag);
  return buffer;
};

describe('the chain of a strike', () => {
  it('runs from the hand to the blade without gaps, in iron, red-hot next to the blade', () => {
    const buffer = draw([20, 80], [100, 80]);
    const { hotPx } = CONFIG.presentation.strikeArt.chain;
    // the first link may start up to 2 px off the hand, which covers it
    for (let x = 22; x <= 100; x += 1) {
      const color = hex(buffer, x, 80);
      assert.notEqual(color, -1, `gap at ${x}`);
      if (x >= 100 - hotPx + 5) assert.ok(isOf(hot, color), `x ${x} is hot`);
      if (x <= 100 - hotPx - 3) assert.ok(isOf(iron, color), `x ${x} is iron`);
    }
  });

  it('is made of links: rings lit from above with a dark hole, and bars between them', () => {
    const buffer = draw([20, 80], [100, 80]);
    const above = [...Array(60).keys()].filter((i) => hex(buffer, 22 + i, 79) !== -1).map((i) => 22 + i);
    assert.ok(above.length >= 9, `${above.length} rings`);
    for (const x of above) {
      assert.equal(hex(buffer, x, 79), iron.light);
      assert.equal(hex(buffer, x, 80), iron.hole);
      assert.equal(hex(buffer, x, 81), iron.dark);
    }
    for (let i = 1; i < above.length; i += 1) assert.equal(above[i] - above[i - 1], 2 * CONFIG.presentation.tossChain.pitchPx);
  });

  it('stays thin: never more than 3 px across, so it hides neither Kratos nor the enemy', () => {
    const bounds = draw([20, 80], [100, 80]).drawnBounds();
    assert.equal(bounds?.h, 3);
  });

  it('hangs `sag` px at the middle and draws nothing when the blade is in the hand', () => {
    const buffer = draw([20, 80], [100, 80], 5);
    const drawn = [...Array(12).keys()].map((i) => 78 + i).filter((y) => hex(buffer, 60, y) !== -1);
    assert.ok(drawn.includes(85), `${drawn}`);
    assert.equal(draw([20, 80], [20, 80]).drawnBounds(), null);
  });
});
