import { magicWaveHalfHeightPx } from '../sim/magic';
import type { PixelSink } from './pixelBuffer';
import { line } from './strikeArt';

/**
 * Poseidon's Rage in whole opaque pixels (no alpha, no smooth circles). Every shape comes from a seed, so it can be
 * redrawn on any frame, and nothing here allocates: the spell is on screen for more than a second at a time.
 */
const CORE = 0xf4fbff;
const LIGHT = 0x9adcff;
const MID = 0x38a8f0;
const DEEP = 0x1a5fb4;
const DARK = 0x123a72;

/** Ticks a bolt or an arc keeps its shape before it jumps to another. */
const JUMP_TICKS = 3;

/** Small integer hash (reproducible crackle): 0..n-1. */
function pick(seed: number, i: number, n: number): number {
  let h = Math.imul(seed + 0x9e37, 0x85ebca6b) ^ Math.imul(i + 0x79b9, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  return ((h ^ (h >>> 15)) >>> 0) % n;
}

/** Seed of a shape that changes every `JUMP_TICKS`. */
export function crackleSeed(tick: number, salt: number): number {
  return Math.floor(tick / JUMP_TICKS) * 31 + salt * 1009;
}

/** Points of the last jagged path, reused by every call. */
const MAX_POINTS = 14;
const px = new Int16Array(MAX_POINTS);
const py = new Int16Array(MAX_POINTS);

/** Fills `px`, `py` with a jagged path of `n` legs whose joints stray `sway` px to the sides of the straight line. */
function jag(x0: number, y0: number, x1: number, y1: number, n: number, sway: number, seed: number): void {
  const length = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
  const nx = -(y1 - y0) / length;
  const ny = (x1 - x0) / length;
  let side = pick(seed, 90, 2) === 0 ? 1 : -1;
  for (let i = 0; i <= n; i += 1) {
    const end = i === 0 || i === n;
    // legs of uneven length that mostly change side: lightning, not a spring
    const t = end ? i / n : (i + (pick(seed, 70 + i, 100) - 50) / 130) / n;
    if (pick(seed, 80 + i, 4) !== 0) side = -side;
    const off = end ? 0 : side * sway * (0.2 + (pick(seed, i, 100) / 100) * 0.8);
    px[i] = Math.round(x0 + (x1 - x0) * t + nx * off);
    py[i] = Math.round(y0 + (y1 - y0) * t + ny * off);
  }
}

/** Strokes the last path from joint `from` to `to`, moved `dx`, `dy`. */
function stroke(g: PixelSink, from: number, to: number, color: number, dx = 0, dy = 0): void {
  g.fillStyle(color);
  for (let i = from; i < to; i += 1) line(g, px[i] + dx, py[i] + dy, px[i + 1] + dx, py[i + 1] + dy);
}

/** A thin arc: a bright thread over one blue pixel of glow. */
export function drawArc(g: PixelSink, x0: number, y0: number, x1: number, y1: number, sway: number, seed: number, hot: boolean): void {
  const n = Math.max(2, Math.min(MAX_POINTS - 1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6)));
  jag(x0, y0, x1, y1, n, sway, seed);
  stroke(g, 0, n, hot ? MID : DEEP, 0, 1);
  stroke(g, 0, n, hot ? CORE : LIGHT);
}

const BOLT_LEGS = 7;
const BOLT_SWAY = 9;

/**
 * The bolt, from (x, top) down to where it grips Kratos at (x, bottom): nothing is drawn under `bottom`. `power` 2 is
 * the strike and its re-strikes, 1 what holds him in between. It tapers upwards and forks as it falls.
 */
export function drawBolt(g: PixelSink, x: number, top: number, bottom: number, power: 1 | 2, seed: number): void {
  // the forks first, under the trunk
  for (let f = 0; f < 3; f += 1) {
    // all of them over his head, so the pose is not lost under them
    const at = 1 + f;
    jag(x, top, x, bottom, BOLT_LEGS, BOLT_SWAY, seed);
    const fx = px[at];
    const fy = py[at];
    const side = (f + pick(seed, 40, 2)) % 2 === 0 ? 1 : -1;
    const reach = 8 + pick(seed, 50 + f, 14);
    drawArc(g, fx, fy, fx + side * reach, Math.min(bottom - 2, fy + 10 + pick(seed, 60 + f, 6)), 3, seed + f, false);
  }
  jag(x, top, x, bottom, BOLT_LEGS, BOLT_SWAY, seed);
  const wide = power === 2 ? 1 : 3;
  stroke(g, wide, BOLT_LEGS, DEEP, -2);
  stroke(g, wide, BOLT_LEGS, DEEP, 2);
  stroke(g, 1, BOLT_LEGS, MID, -1);
  stroke(g, 1, BOLT_LEGS, MID, 1);
  stroke(g, 0, BOLT_LEGS, LIGHT);
  if (power === 2) stroke(g, 1, BOLT_LEGS, CORE, 1);
  stroke(g, 2, BOLT_LEGS, CORE);
}

/** The thread that feels its way down during the wind-up; `reach` 0..1 is how far it has come. */
export function drawLeader(g: PixelSink, x: number, top: number, bottom: number, reach: number, seed: number): void {
  jag(x, top, x, bottom, BOLT_LEGS, BOLT_SWAY, seed);
  const legs = Math.round(BOLT_LEGS * reach);
  stroke(g, 0, legs, MID);
  if (legs > 0) {
    g.fillStyle(CORE);
    g.fillRect(px[legs] - 1, py[legs] - 1, 2, 2);
  }
}

/** A star of light that opens on (x, y): `age` ticks after the contact, `size` px at its widest. False once it is out. */
export function drawBurst(g: PixelSink, x: number, y: number, age: number, size: number): boolean {
  if (age < 0 || age >= 6) return false;
  const cx = Math.round(x);
  const cy = Math.round(y);
  if (age < 2) {
    const r = Math.max(2, Math.round(size * (age === 0 ? 0.35 : 0.5)));
    for (const [color, half] of BURST_BANDS) {
      const h = Math.round(r * half);
      g.fillStyle(color);
      for (let row = -h; row <= h; row += 1) {
        const w = h - Math.abs(row);
        g.fillRect(cx - w, cy + row, w * 2 + 1, 1);
      }
    }
  }
  // eight rays that let go of the centre and thin out
  const from = Math.round(size * RAY_FROM[age]);
  const to = age === 0 ? Math.round(size * 0.7) : size;
  g.fillStyle(age < 2 ? CORE : age < 4 ? LIGHT : MID);
  for (let i = 0; i < 8; i += 1) {
    const ux = RAY_X[i];
    const uy = RAY_X[(i + 6) % 8];
    const k = i % 2 === 0 ? 1 : 0.7;
    line(g, cx + Math.round(ux * from * k), cy + Math.round(uy * from * k), cx + Math.round(ux * to * k), cy + Math.round(uy * to * k));
  }
  return true;
}
/** Where the rays of a burst begin at each age, in shares of its size, and the cosine of each one. */
const RAY_FROM = [0.2, 0.35, 0.55, 0.7, 0.85, 0.95] as const;
const RAY_X = [1, 0.7, 0, -0.7, -1, -0.7, 0, 0.7] as const;
const BURST_BANDS: readonly (readonly [number, number])[] = [[MID, 1], [LIGHT, 0.75], [CORE, 0.5]];

/** Ordered 4x4 dither: how early each pixel of the cell lights up. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** The light around Kratos while the bolt holds him: a dithered pool behind him, dense at the centre. */
export function drawGlow(g: PixelSink, x: number, y: number, radius: number): void {
  const cx = Math.round(x);
  const cy = Math.round(y);
  const r = Math.round(radius);
  for (const [color, from, to] of GLOW_BANDS) {
    g.fillStyle(color);
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const d = (dx * dx + dy * dy) / (r * r);
        if (d < from || d >= to) continue;
        // the pattern is fixed to the world grid, so it does not crawl as he moves
        if (BAYER[((cy + dy) & 3) * 4 + ((cx + dx) & 3)] < (1 - d) * 9) g.fillRect(cx + dx, cy + dy, 1, 1);
      }
    }
  }
}
/** Colour of the pool between two shares of its radius, squared. */
const GLOW_BANDS: readonly (readonly [number, number, number])[] = [[MID, 0, 0.16], [DEEP, 0.16, 0.55], [DARK, 0.55, 1]];

/** One half of the ring of the wave: the far one (up, behind the fighters) or the near one (down, before them). */
function drawRing(g: PixelSink, x: number, y: number, radius: number, near: boolean, color: number, gapSeed: number | null): void {
  const r = Math.round(radius);
  if (r < 2) return;
  const h = magicWaveHalfHeightPx(radius);
  const dir = near ? 1 : -1;
  g.fillStyle(color);
  let last = 0;
  for (let dx = -r; dx <= r; dx += 1) {
    const dy = Math.round(h * Math.sqrt(1 - (dx * dx) / (r * r)));
    if (gapSeed === null || pick(gapSeed, dx >> 2, 3) !== 0) {
      const from = Math.min(dy, last);
      g.fillRect(x + dx, dir === 1 ? y + from : y - Math.max(dy, last), 1, Math.max(1, Math.abs(dy - last)));
    }
    last = dy;
  }
}

/**
 * The wave on the deck: the same ellipse that deals the damage, a broken wake behind it and a crest of sparks standing
 * at both ends, where it bites. Called once for the far half and once for the near one.
 */
export function drawWave(g: PixelSink, x: number, y: number, radius: number, near: boolean, seed: number): void {
  const cx = Math.round(x);
  const cy = Math.round(y);
  drawRing(g, cx, cy, radius - 12, near, DARK, seed + 2);
  drawRing(g, cx, cy, radius - 7, near, DEEP, seed + 1);
  drawRing(g, cx, cy, radius - 2, near, MID, null);
  drawRing(g, cx, cy, radius, near, CORE, null);
  if (!near) return;
  for (const side of SIDES) {
    // the crest leans forward: tallest spike at the front, the rest falling away behind it
    for (let i = 0; i < 5; i += 1) {
      const sx = cx + side * (Math.round(radius) - i * 3);
      if ((sx - cx) * side < 2) break;
      const h = Math.max(2, 13 - i * 3 + pick(seed, 10 + i + side, 5) - 2);
      const lean = side * (1 + pick(seed, 20 + i, 3));
      g.fillStyle(i < 2 ? MID : DEEP);
      line(g, sx - side, cy, sx + lean - side, cy - h);
      g.fillStyle(i === 0 ? CORE : i < 3 ? LIGHT : MID);
      line(g, sx, cy, sx + lean, cy - h);
    }
    // loose sparks thrown ahead of it
    g.fillStyle(LIGHT);
    for (let i = 0; i < 3; i += 1) {
      g.fillRect(cx + side * (Math.round(radius) + 2 + pick(seed, 30 + i, 6)), cy - 2 - pick(seed, 33 + i, 12), 1, 1 + (i & 1));
    }
  }
}
const SIDES = [-1, 1] as const;

/**
 * Current crawling over a body `height` px tall standing at (x, y). `sinceShock` ticks after a shock: the first two are
 * the bright ones, then it dims until the next.
 */
export function drawElectrocuted(g: PixelSink, x: number, y: number, height: number, sinceShock: number, seed: number): void {
  const hot = sinceShock < 2;
  const wide = Math.max(5, Math.round(height / 6));
  for (let i = 0; i < (hot ? 3 : 2); i += 1) {
    // one for each third of him, so the current takes the whole body
    const third = Math.round(height / 3);
    const top = y - height + ((i + seed) % 3) * third + pick(seed, i, Math.max(1, third - 4));
    const side = (i + seed) % 2 === 0 ? 1 : -1;
    drawArc(g, x - side * (2 + pick(seed, 5 + i, wide)), top, x + side * (2 + pick(seed, 9 + i, wide)), Math.min(y - 1, top + 8 + pick(seed, 13 + i, 10)), 3, seed + i, hot);
  }
  // and it leaves through his feet
  g.fillStyle(hot ? CORE : LIGHT);
  for (const side of SIDES) g.fillRect(x + side * (3 + pick(seed, 20 + side, wide)), y - 1 - pick(seed, 24 + side, 3), 2, 1);
}

/** Sparks along the deck within `reach` px of x: Kratos charging (they close in) or what is left when it is over. */
export function drawFloorSparks(g: PixelSink, x: number, y: number, reach: number, count: number, seed: number): void {
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const sx = Math.round(x) + side * (3 + pick(seed, i, Math.max(1, Math.round(reach) - 3)));
    drawArc(g, sx, y - 1, sx + side * (3 + pick(seed, 8 + i, 4)), y - 3 - pick(seed, 16 + i, 5), 1, seed + i, i % 3 === 0);
  }
}
