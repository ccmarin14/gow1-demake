/**
 * Which of his drawings the archer shows, and what stands in for the ones he does not have yet: his arrow, the draw of his
 * bow for a shot at an angle and his fall, in whole pixels. Without Phaser, so node can test it.
 */
import { ARCHER_AIM_KEY, ARCHER_KEY } from '../assets/manifest';
import { CONFIG } from '../config';
import { isOnPost, shotAt } from '../sim/archer';
import type { ArrowState, EntityState } from '../sim/types';

/** From his feet to his hand on the bow in `archer-idle-00`, looking right. */
export const BOW_HAND = { x: 12, y: -24 } as const;
/** From his feet to the burning head of the arrow in `archer-aim-00`, looking right. */
export const AIM_TIP = { x: 26, y: -36 } as const;
/** Height over his feet at which the simulation lets the arrow go, and ticks it takes to come down to it from the drawing. */
const RELEASE_Y = -24;
const SETTLE_TICKS = 16;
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

/** He draws his bow level on the deck; up on his platform he shoots at an angle, which has no drawing yet. */
export function archerFrame(archer: Readonly<EntityState>): string {
  return archer.aiState === 'aim' && !isOnPost(archer) ? ARCHER_AIM_KEY : ARCHER_KEY;
}

/** How far over its real place a level arrow is drawn, so that it leaves the bow of the drawing; it hits where it really is. */
export function arrowRise({ vy, ageTicks }: Readonly<Pick<ArrowState, 'vy' | 'ageTicks'>>): number {
  if (vy !== 0) return 0;
  return (RELEASE_Y - AIM_TIP.y) * Math.max(0, 1 - ageTicks / SETTLE_TICKS);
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
