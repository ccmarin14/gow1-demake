/**
 * What stands in for the drawings the archer does not have yet: he is shown with his only approved frame, and these tell
 * his arrow, the draw of his bow and his fall, in whole pixels. Without Phaser, so node can test it.
 */
import { CONFIG } from '../config';
import { shotAt } from '../sim/archer';
import type { EntityState } from '../sim/types';

/** From his feet to his hand on the bow in `archer-idle-00`, looking right. */
export const BOW_HAND = { x: 12, y: -24 } as const;
/** How far he pulls the arrow back (px) and for how long it glints before he lets go. */
const PULL = 8;
const GLINT_TICKS = 9;
const SINK_ROW_TICKS = 1;

/** The pixels of an arrow that flies along `vx`, `vy`, two high, from its middle. */
export function arrowPixels(vx: number, vy: number): [number, number][] {
  const { width, height } = CONFIG.presentation.enemyPlaceholder.arrow;
  const length = Math.hypot(vx, vy) || 1;
  const columns = Math.max(1, Math.round((width * Math.abs(vx)) / length / 2)) * 2;
  const slope = vx === 0 ? 0 : vy / vx;
  const pixels: [number, number][] = [];
  for (let x = -columns / 2; x < columns / 2; x += 1) {
    const y = Math.round((x + 0.5) * slope) - height / 2;
    for (let row = 0; row < height; row += 1) pixels.push([x, y + row]);
  }
  return pixels;
}

/** The arrow on his bow while he aims at Kratos, or `null`. */
export function drawnBow(
  archer: Readonly<EntityState>,
  player: Readonly<EntityState> | null | undefined,
): { vx: number; vy: number; pull: number; glint: boolean } | null {
  if (archer.aiState !== 'aim' || !player) return null;
  const { aimTicks } = CONFIG.enemy.archer;
  return {
    ...shotAt(archer, player),
    pull: Math.round(PULL * Math.min(1, (archer.aiTicks * 1.5) / aimTicks)),
    glint: archer.aiTicks >= aimTicks - GLINT_TICKS,
  };
}

/** Rows of a body `height` tall already under the deck so many ticks after his death. */
export function sunkRows(ticks: number, height: number): number {
  return Math.min(height, Math.floor(Math.max(0, ticks - 6) / SINK_ROW_TICKS));
}
