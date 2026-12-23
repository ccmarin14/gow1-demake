import { CONFIG } from '../config';
import type { Vec2 } from '../sim/strike';
import type { PixelSink } from './pixelBuffer';

/**
 * The iron chain of the Blades of Chaos, shared by the Toss (`scene/tossChain.ts`) and the strikes (`WeaponLayer`):
 * every other link is seen face-on (a ring) and edge-on (a bar), lit from above, like a real chain.
 */

/** Iron of a link: lit edge, body, shaded edge and the dark inside it. */
export interface LinkColors {
  light: number;
  mid: number;
  dark: number;
  hole: number;
}

/**
 * Half length (px) of the sides of the ring. The Toss' rings are 5x3 px with 3 px sides; those of the strikes have
 * 1 px sides (7 px instead of 11): the blows are fast, and two heavy chains side by side merged into a solid bar.
 */
const TOSS_LINK = 1.5;
const STRIKE_LINK = 0.5;

/** One link centred on whole px (`cx`, `cy`) and turned to (`cos`, `sin`). `lit` paints all of it in one color. */
function drawLink(g: PixelSink, cx: number, cy: number, cos: number, sin: number, face: boolean, sides: number, colors: LinkColors, lit: number | null): void {
  for (let dy = -3; dy <= 3; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const u = Math.abs(dx * cos + dy * sin);
      const v = -dx * sin + dy * cos;
      const inside = face ? u <= sides + 1 && Math.abs(v) <= (u > sides ? 0.5 : 1.5) : u <= 1.6 && Math.abs(v) <= 0.5;
      if (!inside) continue;
      const hole = face && u <= sides && Math.abs(v) <= 0.5;
      // the light comes from above whatever side the chain leaves to
      const up = v * (cos < 0 ? -1 : 1);
      const color = hole ? colors.hole : lit !== null ? lit : !face ? colors.mid : up < -0.5 ? colors.light : up > 0.5 ? colors.dark : colors.mid;
      g.fillStyle(color, 1);
      g.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }
}

/**
 * Links along the polyline `points`. The last px before the blade glow with its heat, and `glint` (0..1 along the
 * chain) lights the links it runs over.
 */
export function drawLinks(g: PixelSink, points: readonly Vec2[], iron: LinkColors, hot: LinkColors, glint: number | null): void {
  const { pitchPx, hotPx, glintColor } = CONFIG.presentation.tossChain;
  const along: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = along[along.length - 1];
  let k = 1;
  // counted from the blade, so the links do not crawl along the chain while it pays out
  const count = Math.floor(total / pitchPx);
  for (let link = count; link >= 0; link -= 1) {
    const s = total - link * pitchPx;
    while (k < along.length - 1 && along[k] < s) k += 1;
    const [a, b] = [points[k - 1], points[k]];
    const f = Math.min(1, Math.max(0, (s - along[k - 1]) / Math.max(1e-6, along[k] - along[k - 1])));
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const lit = glint !== null && Math.abs(s / Math.max(1, total) - glint) < 0.12;
    drawLink(
      g,
      Math.round(a[0] + (b[0] - a[0]) * f),
      Math.round(a[1] + (b[1] - a[1]) * f),
      (b[0] - a[0]) / length,
      (b[1] - a[1]) / length,
      link % 2 === 0,
      TOSS_LINK,
      total - s < hotPx ? hot : iron,
      lit ? glintColor : null,
    );
  }
}

/**
 * The chain of a strike from the hand `a` to its blade `b` (world px), sagging `sag` px at the middle. Unlike
 * `drawLinks` it needs no list of points: it runs every frame of every strike and must not allocate.
 */
export function drawStrikeChain(g: PixelSink, a: Vec2, b: Vec2, sag: number): void {
  const { pitchPx, iron, hot } = CONFIG.presentation.tossChain;
  const { hotPx } = CONFIG.presentation.strikeArt.chain;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  for (let link = Math.floor(length / pitchPx); link >= 0; link -= 1) {
    const fromBlade = link * pitchPx;
    const u = 1 - fromBlade / length;
    // the links follow the curve of the sag
    const slope = dy + sag * 4 * (1 - 2 * u);
    const tangent = Math.hypot(dx, slope) || 1;
    drawLink(
      g,
      Math.round(a[0] + dx * u),
      Math.round(a[1] + dy * u + sag * 4 * u * (1 - u)),
      dx / tangent,
      slope / tangent,
      link % 2 === 0,
      STRIKE_LINK,
      fromBlade < hotPx ? hot : iron,
      null,
    );
  }
}
