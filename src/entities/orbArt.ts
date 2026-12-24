import type { OrbState } from '../sim/types';
import type { PixelSink } from './pixelBuffer';

/**
 * The orbs of GoW 1 as whole pixels: red ones are round (they pay), green a cross (health) and blue a tall diamond
 * (mana), so they are told apart by shape as well as by colour. Letters: `o` outline, `d` shade, `m` body, `l` light,
 * `w` glint.
 */
const SHAPES: Readonly<Record<OrbState['type'], readonly string[]>> = {
  red: [
    '..ooo..',
    '.olmmo.',
    'olwlmmo',
    'omlmmmo',
    'ommmmdo',
    '.omddo.',
    '..ooo..',
  ],
  green: [
    '..ooooo..',
    '..ollmo..',
    'ooolwmooo',
    'ollwwmmmo',
    'olwwwmmdo',
    'ommmmmddo',
    'ooommdooo',
    '..omddo..',
    '..ooooo..',
  ],
  blue: [
    '...o...',
    '..olo..',
    '..olo..',
    '.olwmo.',
    'olwwmmo',
    '.olwmo.',
    '..omo..',
    '..odo..',
    '...o...',
  ],
};

const COLORS: Readonly<Record<OrbState['type'], Readonly<Record<string, number>>>> = {
  red: { o: 0x3c0508, d: 0x96101a, m: 0xe0202a, l: 0xff6a5c, w: 0xffe6dc },
  green: { o: 0x04280f, d: 0x127a2c, m: 0x26c04a, l: 0x74ec84, w: 0xeaffe0 },
  blue: { o: 0x061c4a, d: 0x1450b4, m: 0x2c88f4, l: 0x7cc4ff, w: 0xeef8ff },
};

/** Horizontal runs of one colour: a shape is drawn with a couple of dozen rects and no allocation. */
interface Run {
  dx: number;
  dy: number;
  width: number;
  color: number;
}

function toRuns(rows: readonly string[], colors: Readonly<Record<string, number>>): Run[] {
  const runs: Run[] = [];
  const cy = rows.length >> 1;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const letter = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === letter) end += 1;
      if (letter !== '.') runs.push({ dx: x - (row.length >> 1), dy: y - cy, width: end - x, color: colors[letter] });
      x = end;
    }
  });
  return runs;
}

const RUNS: Readonly<Record<OrbState['type'], readonly Run[]>> = {
  red: toRuns(SHAPES.red, COLORS.red),
  green: toRuns(SHAPES.green, COLORS.green),
  blue: toRuns(SHAPES.blue, COLORS.blue),
};

/** An orb of `type` centred on (x, y). */
export function drawOrb(sink: PixelSink, type: OrbState['type'], x: number, y: number): void {
  const px = Math.round(x);
  const py = Math.round(y);
  for (const run of RUNS[type]) {
    sink.fillStyle(run.color);
    sink.fillRect(px + run.dx, py + run.dy, run.width, 1);
  }
}

/** Speed (px/s) from which an orb leaves a tail. */
const TAIL_SPEED = 110;

/** The tail of an orb in flight: it stretches behind it as it speeds up. Drawn before the orbs, under them. */
export function drawOrbTail(sink: PixelSink, orb: Readonly<OrbState>): void {
  const speed = Math.hypot(orb.vx, orb.vy);
  if (speed < TAIL_SPEED) return;
  const { d, m, l } = COLORS[orb.type];
  const length = Math.min(18, Math.round(speed / 28));
  const ux = orb.vx / speed;
  const uy = orb.vy / speed;
  for (let i = length; i >= 2; i -= 1) {
    const near = i / length;
    const size = near < 0.45 ? 3 : near < 0.75 ? 2 : 1;
    sink.fillStyle(near < 0.35 ? l : near < 0.7 ? m : d);
    sink.fillRect(Math.round(orb.x - ux * i) - (size >> 1), Math.round(orb.y - uy * i) - (size >> 1), size, size);
  }
}

/** Ticks the glint on Kratos lasts when an orb gets to him. */
export const ORB_GLINT_TICKS = 6;

/** Four rays that open from Kratos' chest, `age` ticks after an orb of `type` got to him. */
export function drawOrbGlint(sink: PixelSink, type: OrbState['type'], x: number, y: number, age: number): void {
  if (age < 0 || age >= ORB_GLINT_TICKS) return;
  const { m, l, w } = COLORS[type];
  const px = Math.round(x);
  const py = Math.round(y);
  const step = age >> 1;
  if (step === 0) {
    sink.fillStyle(l);
    sink.fillRect(px - 1, py - 3, 3, 7);
    sink.fillRect(px - 3, py - 1, 7, 3);
    sink.fillStyle(w);
    sink.fillRect(px - 1, py - 1, 3, 3);
    return;
  }
  const from = step === 1 ? 4 : 8;
  const length = step === 1 ? 4 : 2;
  sink.fillStyle(step === 1 ? l : m);
  sink.fillRect(px - from - length + 1, py, length, 1);
  sink.fillRect(px + from, py, length, 1);
  sink.fillRect(px, py - from - length + 1, 1, length);
  sink.fillRect(px, py + from, 1, length);
}
