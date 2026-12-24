/**
 * The fire round a furious soldier (block 3 of the level), in whole pixels: a red line round his drawing with tongues that
 * climb from it. Pure drawing on RGBA bytes, without Phaser, so node can test it.
 */
import type { EntityState } from '../sim/types';

export const FURY_COLORS = { red: 0xd8261c, orange: 0xff7430, ember: 0xffb04a } as const;
/** Pixels the fire needs round the frame of the soldier: none under his feet. */
export const FURY_MARGIN = { side: 4, top: 9 } as const;
/** Drawings of its loop and how many ticks each one lasts. */
export const FURY_STEPS = 6;
export const FURY_STEP_TICKS = 5;
/** Highest tongue (px). */
const TONGUE = 6;

const OUT: readonly EntityState['aiState'][] = ['hitstun', 'grabbed', 'juggle', 'knockdown', 'death', 'weakened'];

/** Whether his fire is lit: what stops him puts it out, so the player sees what works. */
export function burns(enemy: Readonly<EntityState>): boolean {
  return enemy.furious === true && !OUT.includes(enemy.aiState);
}

function pick(x: number, step: number): number {
  let h = Math.imul(x + 0x9e37, 0x85ebca6b) ^ Math.imul(step + 0x79b9, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  return (h ^ (h >>> 15)) >>> 0;
}

/** The fire of one frame (`w` x `h` RGBA) as a picture with `FURY_MARGIN` round it. */
export function paintFury(frame: Uint8ClampedArray, w: number, h: number, step: number): Uint8ClampedArray {
  const { side, top } = FURY_MARGIN;
  const wide = w + side * 2;
  const tall = h + top;
  const out = new Uint8ClampedArray(wide * tall * 4);
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && frame[(y * w + x) * 4 + 3] > 0;
  const paint = (x: number, y: number, color: number): void => {
    if (solid(x, y) || x < -side || x >= w + side || y < -top || y >= h) return;
    out.set([color >> 16, (color >> 8) & 0xff, color & 0xff, 255], ((y + top) * wide + x + side) * 4);
  };

  for (let x = -1; x <= w; x += 1) {
    let highest = true;
    for (let y = -1; y < h; y += 1) {
      if (solid(x, y)) {
        // the tongues leave from the top of each column: tall ones beside short ones, never still
        if (highest) {
          const height = 1 + (pick(x, step) % (TONGUE - 1)) + (pick(x >> 1, step + 31) % 3 === 0 ? 2 : 0);
          for (let up = 2; up <= Math.min(TONGUE, height); up += 1) paint(x, y - up, up * 2 > height ? FURY_COLORS.ember : FURY_COLORS.orange);
        }
        highest = false;
        continue;
      }
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) paint(x, y, FURY_COLORS.red);
    }
  }
  // sparks that let go of him
  for (let i = 0; i < 3; i += 1) {
    const x = Math.floor(w / 2) + (pick(i, 5) % 17) - 8;
    let y = 0;
    while (y < h && !solid(x, y)) y += 1;
    if (y < h) paint(x, y - 4 - ((step + i * 2) % FURY_STEPS), FURY_COLORS.ember);
  }
  return out;
}
