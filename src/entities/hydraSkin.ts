import SKIN from './hydra-skin.json' with { type: 'json' };

/**
 * Bends the approved drawing of the Hydra along the curve of her neck, live and in flat pixels (D-74).
 *
 * There is no model: the only source is the drawing, in the pieces of `scripts/hydra_anim/`. The neck is one strip laid
 * along a single curve, so it cannot come apart; the head turns whole at the end of it, with the jaw stretching as skin
 * does; each fin turns with the neck where it grows. Colours are never mixed: a pixel takes the letter most of its area
 * falls on, and the 1 px outline and the lines of the belly are drawn again on top. At rest it gives the drawing back.
 *
 * Pixels of the drawing: X to the right, Y down. Angles in degrees, clockwise.
 */

/** Pixels between two samples of the neck, along and across. */
export const NECK_STEP = 0.5;
const REST_X = SKIN.rest.filter((_, i) => i % 2 === 0);
const REST_Y = SKIN.rest.filter((_, i) => i % 2 === 1);
/** Samples of the neck in the drawing; further down the same scales are drawn over and over. */
export const NECK_DRAWN = REST_X.length - 1;
/** Where the head joins the neck, in the drawing. */
export const JOINT: readonly [number, number] = [REST_X[0], REST_Y[0]];
/** Samples of the neck down to the end of the drawing. */
const VISIBLE = 560;
/** The mouth of the drawing: its roof, how far it opens, and from where to where the cheek stretches with the jaw. */
const ROOF = 98;
const GAPE = 28;
const CHEEK = [352, 319] as const;
/** The head and the fins turn in steps, so that they do not boil as they turn. */
const PITCH_STEP = 1.5;
const GAPE_STEP = 0.05;
const FIN_STEP = 3;

/** One neck, from the head down: samples `NECK_STEP` apart. */
export interface NeckLine { x: Float64Array; y: Float64Array; count: number }
export interface SkinPose {
  neck: NeckLine;
  pitch: number;
  /** 1 as in the drawing, 0 shut. */
  gape: number;
  /** How much each fin is turned, besides the turn of the neck. */
  fins: readonly number[];
  shut?: boolean;
}

/** Letters by index, 0 is nothing; the ones of the neck first, in the order that settles a tie. */
const LETTERS = '.DMSabeocfghtrRyY';
const ID: Record<string, number> = Object.fromEntries([...LETTERS].map((c, i) => [c, i]));
const { D, S, a: DARK, e: LIGHT, o: EDGE, c: LINE, y: EYE, Y: EYE_DIM, b: LID, t: TOOTH } = ID;
const SKIN_LETTERS = LIGHT + 1;
const isBelly = (letter: number): boolean => letter >= D && letter <= S;
/** 0xAABBGGRR of each letter, for an `ImageData`. */
export const SKIN_COLORS = Uint32Array.from([...LETTERS].map((c) => {
  const hex = (SKIN.palette as Record<string, string>)[c];
  if (!hex) return 0;
  const v = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((v & 0xff) << 16) | (v & 0xff00) | (v >> 16)) >>> 0;
}));

/** A piece of the drawing, and one already turned: letters by row from its corner. */
interface Piece { x: number; y: number; w: number; h: number; art: Uint8Array }
interface Turned extends Piece { /** Its dark edge: 1 only off the body, 2 always. */ edge: Uint8Array }

function piece({ x, y, rows }: { x: number; y: number; rows: string[] }): Piece {
  const [w, h] = [rows[0].length, rows.length];
  const art = new Uint8Array(w * h);
  rows.forEach((row, j) => { for (let i = 0; i < w; i += 1) art[j * w + i] = row[i] === '.' ? 0 : ID[row[i]] ?? 1; });
  return { x, y, w, h, art };
}

const letterAt = ({ x, y, w, h, art }: Piece, px: number, py: number): number =>
  (px < x || py < y || px >= x + w || py >= y + h ? 0 : art[(py - y) * w + px - x]);

/** Scale2x, twice: slanted edges stay clean when the piece is turned. */
function upscaled(from: Piece): Piece {
  let now: Piece = { ...from, x: from.x - 1, y: from.y - 1, w: from.w + 2, h: from.h + 2, art: new Uint8Array((from.w + 2) * (from.h + 2)) };
  for (let j = 0; j < from.h; j += 1) now.art.set(from.art.subarray(j * from.w, (j + 1) * from.w), (j + 1) * now.w + 1);
  for (let k = 0; k < 2; k += 1) {
    const { x, y, w, h } = now;
    const art = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) {
        const at = (dx: number, dy: number): number => letterAt(now, x + i + dx, y + j + dy);
        const [c, up, down, left, right] = [at(0, 0), at(0, -1), at(0, 1), at(-1, 0), at(1, 0)];
        const cut = up !== down && left !== right;
        const base = j * 2 * w * 2 + i * 2;
        art[base] = cut && up === left ? up : c;
        art[base + 1] = cut && up === right ? up : c;
        art[base + w * 2] = cut && down === left ? down : c;
        art[base + w * 2 + 1] = cut && down === right ? down : c;
      }
    }
    now = { x: x * 2, y: y * 2, w: w * 2, h: h * 2, art };
  }
  return now;
}

const HEAD = upscaled(piece(SKIN.head));
const UPPER = upscaled(piece(SKIN.upper));
const LOWER = upscaled(piece(SKIN.lower));
const EDGED = piece(SKIN.edged);
const FINS = SKIN.fins.map((fin) => ({ big: upscaled(piece(fin)), root: fin.root, onSkull: fin.onSkull }));

/** Directions across a line of samples, towards the back. */
function normals(x: ArrayLike<number>, y: ArrayLike<number>, count: number, nx: Float64Array, ny: Float64Array): void {
  for (let i = 0; i < count; i += 1) {
    const [a, b] = [Math.max(0, i - 2), Math.min(count - 1, i + 2)];
    const [dx, dy] = [x[b] - x[a], y[b] - y[a]];
    const size = Math.hypot(dx, dy) || 1;
    nx[i] = dy / size;
    ny[i] = -dx / size;
  }
}

const REST_NX = new Float64Array(NECK_DRAWN + 1);
const REST_NY = new Float64Array(NECK_DRAWN + 1);
normals(REST_X, REST_Y, NECK_DRAWN + 1, REST_NX, REST_NY);
/** Direction of the neck of the drawing at each sample (radians), without jumps of a whole turn. */
export const REST_TURNS = Array.from(REST_NX, (nx, i) => Math.atan2(nx, -REST_NY[i])).reduce<number[]>((out, angle) => {
  const last = out[out.length - 1] ?? angle;
  out.push(angle + 2 * Math.PI * Math.round((last - angle) / (2 * Math.PI)));
  return out;
}, []);
const FIN_ROOTS = FINS.map(({ root }) => [REST_X[root] + REST_NX[root] * SKIN.toBack[root], REST_Y[root] + REST_NY[root] * SKIN.toBack[root]] as const);

const { loop: LOOP, loopEnd: LOOP_END } = SKIN;
/** The sample of the drawing for one of the neck, however far down. */
const sampleOf = (i: number): number => (i < LOOP_END ? i : LOOP_END - LOOP + ((i - LOOP_END) % LOOP));
const STRIPS = SKIN.strips.map(({ first, row }) => ({ first, row: Uint8Array.from(row, (c) => ID[c] ?? 0) }));
const LINES = SKIN.lines as unknown as readonly (readonly (readonly [number, number])[])[];

const stretch = (x: number): number => {
  const f = Math.max(0, Math.min(1, (CHEEK[0] - x) / (CHEEK[0] - CHEEK[1])));
  return f * f * (3 - 2 * f);
};

/** Where a point of the head of the drawing is. `gape`: for those of the jaw. */
export function onHead(point: readonly [number, number], joint: readonly [number, number], pitch: number, gape?: number): [number, number] {
  let [x, y] = point;
  if (gape !== undefined && y > ROOF) y += (gape - 1) * stretch(x) * Math.min(GAPE, y - ROOF);
  const rad = (pitch * Math.PI) / 180;
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
  x -= JOINT[0];
  y -= JOINT[1];
  return [joint[0] + x * cos - y * sin, joint[1] + x * sin + y * cos];
}

const SUBS = [-0.34, 0, 0.34];
const FOUR = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** A piece turned around `pivot`, which lands on `at`; with `jaw`, the mouth opened that much. */
function turned(big: Piece, pivot: readonly [number, number], at: readonly [number, number], degrees: number, jaw?: number): Turned {
  const rad = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
  const [x0, y0, x1, y1] = [big.x / 4, big.y / 4, (big.x + big.w) / 4, (big.y + big.h) / 4 + (jaw === undefined ? 0 : 14)];
  const spots = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [at[0] + (x - pivot[0]) * cos - (y - pivot[1]) * sin, at[1] + (x - pivot[0]) * sin + (y - pivot[1]) * cos]);
  const left = Math.floor(Math.min(...spots.map((p) => p[0]))) - 2;
  const top = Math.floor(Math.min(...spots.map((p) => p[1]))) - 2;
  const w = Math.ceil(Math.max(...spots.map((p) => p[0]))) + 3 - left;
  const h = Math.ceil(Math.max(...spots.map((p) => p[1]))) + 3 - top;
  const art = new Uint8Array(w * h);
  const votes = new Uint8Array(LETTERS.length);
  const [ox, oy] = [SUBS.flatMap((u) => SUBS.map((v) => u * cos + v * sin)), SUBS.flatMap((u) => SUBS.map((v) => v * cos - u * sin))];
  for (let j = 1; j < h - 1; j += 1) {
    const dy = top + j + 0.5 - at[1];
    for (let i = 1; i < w - 1; i += 1) {
      const dx = left + i + 0.5 - at[0];
      const mx = pivot[0] + dx * cos + dy * sin;
      const my = pivot[1] - dx * sin + dy * cos;
      let total = 0;
      for (let q = 0; q < 9; q += 1) {
        const x = mx + ox[q];
        let y = my + oy[q];
        if (jaw !== undefined && y > ROOF) y = unbent(x, y, jaw);
        const column = Math.floor(x * 4) - big.x;
        const row = Math.floor(y * 4) - big.y;
        if (column < 0 || row < 0 || column >= big.w || row >= big.h) continue;
        const c = big.art[row * big.w + column];
        if (c !== 0) { votes[c] += 1; total += 1; }
      }
      if (total === 0) continue;
      let best = 0;
      let most = 0;
      for (let c = 1; c < votes.length; c += 1) {
        if (votes[c] > most) { best = c; most = votes[c]; }
        votes[c] = 0;
      }
      if (total >= 5) art[j * w + i] = best;
    }
  }
  const edge = new Uint8Array(w * h);
  for (let j = 1; j < h - 1; j += 1) {
    for (let i = 1; i < w - 1; i += 1) {
      const k = j * w + i;
      if (!art[k] && (art[k - 1] || art[k + 1] || art[k - w] || art[k + w])) edge[k] = 1;
    }
  }
  return { x: left, y: top, w, h, art, edge };
}

/** The height in the drawing of a point of the open jaw. */
function unbent(x: number, y: number, gape: number): number {
  if (y <= ROOF) return y;
  const k = Math.max(0.04, 1 + (gape - 1) * stretch(x));
  return y <= ROOF + k * GAPE ? ROOF + (y - ROOF) / k : y - (k - 1) * GAPE;
}

/** An island of one letter smaller than `least` takes the letter around it. `keep`: letters that may be alone. */
class Specks {
  private seen = new Uint8Array(0);
  private readonly queue: number[] = [];

  clean(art: Uint8Array, w: number, from: number, to: number, least: number, keep: number, inside: Uint8Array | null): void {
    if (this.seen.length < art.length) this.seen = new Uint8Array(art.length);
    this.seen.fill(0, from, to);
    const { seen, queue } = this;
    for (let k = from; k < to; k += 1) {
      const letter = art[k];
      if (letter === 0 || seen[k] !== 0 || (keep >> letter) & 1 || (inside && inside[k] === 0)) continue;
      queue.length = 0;
      queue.push(k);
      seen[k] = 1;
      // as soon as it is large enough, or touches one that was, the rest of it does not matter
      let large = false;
      for (let i = 0; i < queue.length && !large; i += 1) {
        for (let q = 0; q < 4; q += 1) {
          const n = queue[i] + (q === 0 ? 1 : q === 1 ? -1 : q === 2 ? w : -w);
          if (n < from || n >= to || art[n] !== letter || (inside && inside[n] === 0)) continue;
          if (seen[n] === 2) { large = true; break; }
          if (seen[n] === 0) { seen[n] = 1; queue.push(n); }
        }
        if (queue.length >= least) large = true;
      }
      if (large) { for (let i = 0; i < queue.length; i += 1) seen[queue[i]] = 2; continue; }
      const near = new Uint8Array(LETTERS.length);
      for (const q of queue) for (const n of [q + 1, q - 1, q + w, q - w]) if (art[n] !== letter && !((keep >> art[n]) & 1) && (!inside || inside[n] !== 0)) near[art[n]] += 1;
      let best = 0;
      for (let c = 1; c < near.length; c += 1) if (near[c] > (best ? near[best] : 0)) best = c;
      if (best) for (const q of queue) art[q] = best;
    }
  }
}

const specks = new Specks();

/** The head as it is with this pitch and gape, with its joint where it is in the drawing. */
function headArt(pitch: number, gape: number, shut: boolean): Turned {
  const head = turned(HEAD, JOINT, JOINT, pitch, gape);
  const { x: left, y: top, w, h, art, edge } = head;
  specks.clean(art, w, w, w * (h - 1), 3, (1 << EYE) | (1 << EYE_DIM) | (1 << EDGE) | (1 << DARK), null);
  const rad = (pitch * Math.PI) / 180;
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
  // over the neck only the horns and the jaw have an edge: the skull goes on into it
  const edged = (i: number, j: number): boolean => {
    if (!art[j * w + i]) return false;
    const [dx, dy] = [left + i + 0.5 - JOINT[0], top + j + 0.5 - JOINT[1]];
    const x = JOINT[0] + dx * cos + dy * sin;
    return letterAt(EDGED, Math.floor(x), Math.floor(unbent(x, JOINT[1] - dx * sin + dy * cos, gape))) > 0;
  };
  for (let j = 1; j < h - 1; j += 1) for (let i = 1; i < w - 1; i += 1) if (edge[j * w + i] && FOUR.some(([a, b]) => edged(i + a, j + b))) edge[j * w + i] = 2;
  const shift = (gape - 1) * GAPE;
  for (const [big, at] of [[UPPER, JOINT], [LOWER, [JOINT[0] - sin * shift, JOINT[1] + cos * shift]]] as const) {
    const teeth = turned(big, JOINT, at, pitch);
    for (let j = 0; j < teeth.h; j += 1) {
      for (let i = 0; i < teeth.w; i += 1) {
        const k = (teeth.y + j - top) * w + teeth.x + i - left;
        if (teeth.x + i < left || teeth.x + i >= left + w || k < 0 || k >= art.length) continue;
        if (teeth.art[j * teeth.w + i]) { art[k] = TOOTH; edge[k] = 0; }
        else if (teeth.edge[j * teeth.w + i] && !art[k]) edge[k] = 2;
      }
    }
  }
  // the lid over the eye, and the line where it ends
  if (shut) {
    const eye = art.map((c) => (c === EYE || c === EYE_DIM ? 1 : 0));
    eye.forEach((is, k) => { if (is) art[k] = eye[k + w] ? LID : EDGE; });
  }
  return head;
}

/** What was drawn: the window of `HydraSkin.letters` that has something in it. */
export interface Bounds { x: number; y: number; w: number; h: number }

export class HydraSkin {
  /** Letter of each pixel of the window, whose corner is (`left`, `top`) of whatever the neck is measured in. */
  readonly letters: Uint8Array;
  readonly bounds: Bounds = { x: 0, y: 0, w: 0, h: 0 };
  private readonly body: Uint8Array;
  private readonly votes: Uint8Array;
  private readonly heads = new Map<string, Turned>();
  private readonly fins = new Map<string, Turned>();
  private nx = new Float64Array(1200);
  private ny = new Float64Array(1200);
  private patch: { x: number; y: number; letter: number }[] | null = null;
  private readonly crossings: number[][] = [];
  /** First and last columns of the neck. */
  private nearX = 0;
  private farX = 0;
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];

  constructor(readonly left: number, readonly top: number, readonly width: number, readonly height: number) {
    this.letters = new Uint8Array(width * height);
    this.body = new Uint8Array(width * height);
    this.votes = new Uint8Array(width * height * SKIN_LETTERS);
  }

  draw(pose: Readonly<SkinPose>): Bounds {
    const { neck } = pose;
    const pitch = Math.round(pose.pitch / PITCH_STEP) * PITCH_STEP;
    const gape = Math.round(Math.max(0.1, pose.gape) / GAPE_STEP) * GAPE_STEP;
    this.bent(neck, pitch, gape, pose.fins, pose.shut === true);
    // as in the drawing, moved by whole pixels: then it is the drawing, to the last pixel
    const [dx, dy] = [Math.round(neck.x[0] - JOINT[0]), Math.round(neck.y[0] - JOINT[1])];
    if (pitch === 0 && Math.abs(gape - 1) < 0.02 && !pose.shut && pose.fins.every((v) => Math.abs(v) < 1) && neck.count >= VISIBLE && asDrawn(neck, dx, dy)) {
      this.patch ??= this.mended();
      for (const { x, y, letter } of this.patch) {
        const [i, j] = [x + dx - this.left, y + dy - this.top];
        if (i >= 0 && j >= 0 && i < this.width && j < this.height) this.letters[j * this.width + i] = letter;
      }
    }
    return this.bounds;
  }

  /** The few pixels that bending the drawing by nothing does not give back. */
  private mended(): { x: number; y: number; letter: number }[] {
    const still = new HydraSkin(230, 0, 250, SKIN.drawing.length);
    still.bent({ x: Float64Array.from(REST_X), y: Float64Array.from(REST_Y), count: NECK_DRAWN + 1 }, 0, 1, [0, 0, 0, 0, 0], false);
    const out: { x: number; y: number; letter: number }[] = [];
    for (let j = 0; j < still.height; j += 1) {
      for (let i = 0; i < still.width; i += 1) {
        const want = ID[SKIN.drawing[j][i + still.left] ?? '.'] ?? 0;
        if (want !== still.letters[j * still.width + i]) out.push({ x: i + still.left, y: j, letter: want });
      }
    }
    return out;
  }

  private stamp({ x, y, w, h, art, edge }: Turned, dx: number, dy: number, behind: boolean): void {
    const { letters, body, width, height, left, top } = this;
    for (let j = 0; j < h; j += 1) {
      const row = y + j + dy - top;
      if (row < 0 || row >= height) continue;
      for (let i = 0; i < w; i += 1) {
        const column = x + i + dx - left;
        if (column < 0 || column >= width) continue;
        const [k, at] = [j * w + i, row * width + column];
        if (art[k]) letters[at] = art[k];
        else if (edge[k] === 2 || (edge[k] === 1 && (behind || !body[at]))) letters[at] = EDGE;
      }
    }
    this.grow(x + dx - left, y + dy - top, x + dx - left + w, y + dy - top + h);
  }

  private x0 = 0;
  private y0 = 0;
  private x1 = 0;
  private y1 = 0;
  private grow(x0: number, y0: number, x1: number, y1: number): void {
    this.x0 = Math.min(this.x0, Math.max(0, x0));
    this.y0 = Math.min(this.y0, Math.max(0, y0));
    this.x1 = Math.max(this.x1, Math.min(this.width, x1));
    this.y1 = Math.max(this.y1, Math.min(this.height, y1));
  }

  private bent(neck: NeckLine, pitch: number, gape: number, lags: readonly number[], shut: boolean): void {
    const { letters, body, votes, width, height, left, top, bounds } = this;
    const from = bounds.y * width;
    letters.fill(0, from, from + bounds.h * width);
    body.fill(0, from, from + bounds.h * width);
    [this.x0, this.y0, this.x1, this.y1] = [width, height, 0, 0];
    const { x, y } = neck;
    const count = Math.min(neck.count, this.nx.length);
    const { nx, ny } = this;
    normals(x, y, count, nx, ny);

    FINS.forEach(({ big, root, onSkull }, i) => {
      if (root >= count) return;
      const turn = Math.atan2(nx[root], -ny[root]);
      const off = Math.atan2(Math.sin(turn - REST_TURNS[root]), Math.cos(turn - REST_TURNS[root])) * (180 / Math.PI);
      const degrees = Math.round((off * (1 - onSkull) + pitch * onSkull + (lags[i] ?? 0)) / FIN_STEP) * FIN_STEP;
      const key = `${i}:${degrees}`;
      const rest = FIN_ROOTS[i];
      let fin = this.fins.get(key);
      if (!fin) this.fins.set(key, fin = turned(big, rest, rest, degrees));
      this.stamp(fin, Math.round(x[root] + nx[root] * SKIN.toBack[root] - rest[0]), Math.round(y[root] + ny[root] * SKIN.toBack[root] - rest[1]), true);
    });

    // the neck: its shape first, piece by piece, so that a tight bend does not turn it inside out
    let [low, high] = [height, 0];
    this.nearX = width;
    this.farX = 0;
    for (let i = 0; i < count - 1; i += 40) {
      const [first, last] = this.fill(neck, i, Math.min(count, i + 42));
      low = Math.min(low, first);
      high = Math.max(high, last);
    }
    // every sample votes for the pixel it falls on
    for (let i = 0; i < count; i += 1) {
      const k = sampleOf(i);
      // past the drawing the neck stays as wide as at its end
      const wide = Math.min(i, NECK_DRAWN);
      const { first, row } = STRIPS[k];
      const step = NECK_STEP * (wide === k ? 1 : (SKIN.toBack[wide] + SKIN.toBelly[wide]) / (SKIN.toBack[k] + SKIN.toBelly[k]));
      const sx = nx[i] * step;
      const sy = ny[i] * step;
      const ax = x[i] - left;
      const ay = y[i] - top;
      for (let n = 0; n < row.length; n += 1) {
        const letter = row[n];
        if (letter === 0) continue;
        const px = Math.floor(ax + sx * (first + n));
        const py = Math.floor(ay + sy * (first + n));
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const at = py * width + px;
        if (body[at]) votes[at * SKIN_LETTERS + letter] += 1;
      }
    }
    const [start, end] = [Math.max(1, low) * width, Math.min(height - 1, high + 1) * width];
    const [near, far] = [Math.max(1, this.nearX - 1), Math.min(width - 2, this.farX + 1)];
    let hollow: number[] = [];
    // on top of the fins: the neck covers them
    for (let row = start; row < end; row += width) {
      for (let at = row + near; at <= row + far; at += 1) {
        if (body[at] === 0) continue;
        const v = at * SKIN_LETTERS;
        let best = 0;
        let most = 1;
        for (let c = 1; c < SKIN_LETTERS; c += 1) {
          if (votes[v + c] >= most) { best = c; most = votes[v + c]; }
          votes[v + c] = 0;
        }
        letters[at] = best;
        if (best === 0) hollow.push(at);
      }
    }
    while (hollow.length > 0) {
      const done: [number, number][] = [];
      hollow = hollow.filter((at) => {
        for (const n of [at + 1, at - 1, at + width, at - width]) if (body[n] && letters[n]) { done.push([at, letters[n]]); return false; }
        return true;
      });
      if (done.length === 0) break;
      for (const [at, letter] of done) letters[at] = letter;
    }
    specks.clean(letters, width, start, end, 5, 0, body);
    // the line between the back and the belly, before the ones of the belly are on it
    for (let row = start; row < end; row += width) for (let at = row + near; at <= row + far; at += 1) if (body[at] === 1 && isBelly(letters[at])) body[at] = 2;
    this.scales(neck, count);
    for (let row = start; row < end; row += width) {
      for (let at = row + near; at <= row + far; at += 1) {
        const here = body[at];
        if (here === 1) continue;
        const [a, b, c, d] = [body[at + 1], body[at - 1], body[at + width], body[at - width]];
        if (here === 2 ? a === 1 || b === 1 || c === 1 || d === 1 : a + b + c + d > 0) letters[at] = here === 2 ? DARK : EDGE;
      }
    }
    this.grow(0, low, width, high + 1);

    const key = `${pitch}:${gape.toFixed(2)}:${shut}`;
    let head = this.heads.get(key);
    if (!head) {
      if (this.heads.size > 400) this.heads.clear();
      this.heads.set(key, head = headArt(pitch, gape, shut));
    }
    this.stamp(head, Math.round(x[0] - JOINT[0]), Math.round(y[0] - JOINT[1]), false);
    Object.assign(bounds, { x: this.x0, y: this.y0, w: Math.max(0, this.x1 - this.x0), h: Math.max(0, this.y1 - this.y0) });
  }

  /** Marks in `body` the pixels of a stretch of neck whose middle is inside of it. Returns its first and last rows. */
  private fill(neck: NeckLine, from: number, to: number): [number, number] {
    const { body, width, height, left, top, nx, ny, crossings, xs, ys } = this;
    const n = to - from;
    xs.length = 0;
    ys.length = 0;
    let low = Infinity;
    let high = -Infinity;
    for (let k = 0; k < n * 2; k += 1) {
      const back = k < n;
      const i = back ? from + k : to - 1 - (k - n);
      const wide = Math.min(i, NECK_DRAWN);
      const off = back ? SKIN.toBack[wide] : -SKIN.toBelly[wide];
      const y = neck.y[i] + ny[i] * off - top;
      xs.push(neck.x[i] + nx[i] * off - left);
      ys.push(y);
      if (y < low) low = y;
      if (y > high) high = y;
    }
    const first = Math.max(0, Math.floor(low));
    const last = Math.min(height - 1, Math.ceil(high));
    for (let row = first; row <= last; row += 1) (crossings[row] ??= []).length = 0;
    for (let k = 0; k < xs.length; k += 1) {
      const q = k + 1 === xs.length ? 0 : k + 1;
      const down = ys[k] < ys[q];
      const [ax, ay, bx, by] = down ? [xs[k], ys[k], xs[q], ys[q]] : [xs[q], ys[q], xs[k], ys[k]];
      const slope = (bx - ax) / (by - ay || 1);
      for (let row = Math.max(first, Math.ceil(ay - 0.5)); row <= last && row + 0.5 < by; row += 1) crossings[row].push(ax + (row + 0.5 - ay) * slope);
    }
    for (let row = first; row <= last; row += 1) {
      const cuts = crossings[row];
      if (cuts.length > 1) cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const a = Math.max(0, Math.ceil(cuts[k] - 0.5));
        const b = Math.min(width - 1, Math.floor(cuts[k + 1] - 0.5));
        if (b >= a) body.fill(1, row * width + a, row * width + b + 1);
        if (a < this.nearX) this.nearX = a;
        if (b > this.farX) this.farX = b;
      }
    }
    return [first, last];
  }

  /** The lines of the belly, over and over down the neck. */
  private scales({ x, y }: NeckLine, count: number): void {
    const { nx, ny } = this;
    const wideAt = (i: number): number => SKIN.toBack[Math.min(i, NECK_DRAWN)] + SKIN.toBelly[Math.min(i, NECK_DRAWN)];
    for (let period = 0, any = true; period === 0 || any; period += 1) {
      any = false;
      for (const line of LINES) {
        if (period > 0 && Math.min(...line.map((p) => p[0])) < LOOP_END - LOOP) continue;
        if (Math.max(...line.map((p) => p[0])) + period * LOOP >= count) continue;
        any = true;
        this.trace(line.map(([i, n]) => {
          const j = i + period * LOOP;
          const grow = wideAt(j) / wideAt(i);
          return [x[j] + nx[j] * n * grow, y[j] + ny[j] * n * grow] as const;
        }));
      }
    }
  }

  /** A line one pixel wide, without corners. */
  private trace(points: readonly (readonly [number, number])[]): void {
    const { letters, body, width, height, left, top } = this;
    const out: [number, number][] = [];
    for (let k = 0; k + 1 < points.length; k += 1) {
      const [[ax, ay], [bx, by]] = [points[k], points[k + 1]];
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2));
      for (let i = 0; i <= n; i += 1) {
        const q: [number, number] = [Math.floor(ax + ((bx - ax) * i) / n), Math.floor(ay + ((by - ay) * i) / n)];
        const last = out[out.length - 1];
        if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q);
      }
    }
    let last: [number, number] | null = null;
    out.forEach((q, i) => {
      const next = out[i + 1];
      if (last && next && Math.abs(last[0] - next[0]) === 1 && Math.abs(last[1] - next[1]) === 1 && (q[0] === last[0] || q[1] === last[1])) return;
      last = q;
      const [column, row] = [q[0] - left, q[1] - top];
      if (column >= 0 && row >= 0 && column < width && row < height && body[row * width + column] === 2) letters[row * width + column] = LINE;
    });
  }
}

/** Whether the neck is the one of the drawing, moved by (`dx`, `dy`). */
function asDrawn({ x, y }: NeckLine, dx: number, dy: number): boolean {
  for (let i = 0; i < VISIBLE; i += 1) if (Math.hypot(REST_X[i] + dx - x[i], REST_Y[i] + dy - y[i]) >= 0.75) return false;
  return true;
}
