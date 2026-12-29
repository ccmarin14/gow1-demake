import { drawLinks } from '../entities/chainLinks';
import type { PixelSink } from '../entities/pixelBuffer';
import { CONFIG } from '../config';
import type { EntityState, StrikeSnapshot } from '../sim/types';
import { kratosAnchorWorld } from './grabPose';
import { drawFlame } from './tossChain';

/**
 * Orion's Harpoon from the deck as it is seen (D-72): Kratos throws a blade up at the enemy he has put in the air, it
 * sticks in his chest, comes down with him as he is yanked onto the deck and flies back to the hand. The strike decides
 * whom it catches and when; this only places the blade and its chain. No Phaser: tests run it directly. In the air the
 * same strike keeps its own track.
 */

type Point = readonly [number, number];

export interface HarpoonUpView {
  hand: Point;
  /** Middle of the blade, and its angle as if Kratos faced right (degrees). */
  blade: Point;
  deg: number;
  sagPx: number;
  /** Length of the fire behind the blade (px). */
  flamePx: number;
}

/** Ticks the blade takes to reach him; it is there before if the strike has already caught him. */
const FLIGHT_TICKS = 4;
const RETURN_TICKS = 6;
/** Chest over the feet (px). */
const CHEST_PX = 24;

export class HarpoonUpMotion {
  private victimId: string | null = null;
  /** Where the blade was let go of him, and the tick of the strike on which that was. */
  private left: { at: Point; tick: number } | null = null;
  private lastTick = Infinity;

  update(
    player: Readonly<EntityState> | null,
    strike: Readonly<StrikeSnapshot> | null,
    targets: readonly Readonly<EntityState>[],
    frameKey: string,
  ): HarpoonUpView | null {
    if (!player || !strike?.fromDeck) {
      this.lastTick = Infinity;
      return null;
    }
    if (strike.tick < this.lastTick) {
      this.victimId = null;
      this.left = null;
    }
    this.lastTick = strike.tick;
    const hand = kratosAnchorWorld(player, frameKey, 'hand') ?? [player.x, player.y - 30];
    const hit = strike.hits[0]?.split('@')[0];
    this.victimId = hit ?? this.victimId ?? nearestAhead(player, targets);
    const victim = targets.find(({ id }) => id === this.victimId);
    const chest: Point = victim ? [victim.x, victim.y - CHEST_PX] : [player.x + strike.facing * 40, player.y - 70];
    if (hit && !this.left && (!victim || victim.grounded || victim.isDead || victim.vy <= 0)) this.left = { at: chest, tick: strike.tick };
    let blade = chest;
    let sagPx = 0;
    let flamePx = 6;
    if (this.left) {
      const k = (strike.tick - this.left.tick) / RETURN_TICKS;
      if (k >= 1) return null;
      blade = between(this.left.at, hand, k ** 1.5);
      sagPx = 5 * Math.sin(Math.PI * k);
    } else if (!hit) {
      blade = between(hand, chest, Math.min(0.9, (strike.tick + 1) / FLIGHT_TICKS));
      flamePx = 16;
    }
    const deg = (Math.atan2(chest[1] - hand[1], (chest[0] - hand[0]) * strike.facing) * 180) / Math.PI;
    return { hand, blade, deg, sagPx, flamePx: this.left ? 0 : flamePx };
  }
}

function nearestAhead(player: Readonly<EntityState>, targets: readonly Readonly<EntityState>[]): string | null {
  let nearest: string | null = null;
  let least = Infinity;
  for (const { id, x, aiState, isDead } of targets) {
    const ahead = (x - player.x) * player.facing;
    if (isDead || aiState !== 'juggle' || ahead < -12 || ahead >= least) continue;
    least = ahead;
    nearest = id;
  }
  return nearest;
}

const between = (a: Point, b: Point, k: number): Point => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** The fire and the chain; the blade itself is an image, placed by the weapon layer over them. */
export function drawHarpoonUp(g: PixelSink, { hand, blade, sagPx, flamePx }: HarpoonUpView): void {
  const { iron, hot } = CONFIG.presentation.tossChain;
  const [dx, dy] = [hand[0] - blade[0], hand[1] - blade[1]];
  const length = Math.hypot(dx, dy) || 1;
  if (flamePx > 0) drawFlame(g, blade, [dx / length, dy / length], Math.min(flamePx, length));
  const steps = Math.max(2, Math.ceil(length));
  drawLinks(g, Array.from({ length: steps + 1 }, (_, i): Point => {
    const [x, y] = between(hand, blade, i / steps);
    return [x, y + sagPx * Math.sin((Math.PI * i) / steps)];
  }), iron, hot, null);
}
