import { CONFIG } from '../config';
import { SEAL_TICKS, SEAL_WIDTH, type SealState } from '../sim/seal';

/**
 * The veil of the magic seal (D-63), painted pixel by pixel: slow noise cut into five see-through reds with an
 * ordered dither. It writes RGBA words instead of using `PixelBuffer`, whose pixels are always opaque.
 */

/** Rows of the veil: from the top of the screen to the floor. */
export const SEAL_HEIGHT = CONFIG.map.level1.groundY;
/** Frames of its loop; each one lasts two ticks. */
export const VEIL_LOOP_FRAMES = 64;
/** Top row of the lion's face: over the heads of the fighters. */
const FACE_Y = 104;
/** Ticks the seal takes to light up once awake. */
const WAKE_TICKS = 12;
/** Ticks of `breaking` at which the whole veil flares and at which it starts to close. */
const FLARE_TICK = 12;
const CLOSE_TICK = 18;

/** Letters of `palette/seal.json`. */
export const SEAL_COLORS = { r: 0xb3201d, f: 0xee5a2a, h: 0xffb27a } as const;

/** What there is to draw of a seal at one moment. */
export interface SealLook {
  readonly loop: number;
  /** Brightness of the veil, 0 to 1. */
  readonly strength: number;
  /** Part of its height already standing, 0 to 1. */
  readonly rise: number;
  /** How far the fire got from its edges; 0 when it does not burn. */
  readonly burn: number;
  /** How closed the last column is, 0 to 1; -1 before that. */
  readonly close: number;
  readonly hitY: number;
  /** Progress of the wave of a blow, 0 to 1; -1 without one. */
  readonly hitAge: number;
  readonly face: 'dormant' | 'awake' | 'struck' | null;
  readonly faceY: number;
}

/** The look of a seal that is awake and just stands, at one frame of its loop. */
export function standingLook(loop: number): SealLook {
  const bob = Math.round(1.5 * Math.sin((2 * Math.PI * loop) / VEIL_LOOP_FRAMES));
  return { loop, strength: 1, rise: 1, burn: 0, close: -1, hitY: 0, hitAge: -1, face: 'awake', faceY: FACE_Y + bob };
}

/** The look of a seal at game frame `frame` (60 per second), or `null` when it is open. */
export function sealLook(seal: SealState, frame: number): SealLook | null {
  const { phase, ticks, awakeTicks, hitY } = seal;
  if (phase === 'open') return null;
  // Its place shifts the loop, so two seals on screen do not move as one.
  const loop = (Math.floor(frame / 2) + Math.abs(Math.round(seal.x))) % VEIL_LOOP_FRAMES;
  const look = { ...standingLook(loop), hitY };
  switch (phase) {
    case 'dormant':
      return { ...look, strength: 0.5, face: 'dormant', faceY: FACE_Y };
    case 'appearing':
      return { ...look, rise: Math.max(0.05, ticks / SEAL_TICKS.appearing), face: null };
    case 'active':
      if (awakeTicks >= WAKE_TICKS) return look;
      return { ...look, strength: 0.5 + (0.5 * awakeTicks) / WAKE_TICKS, face: 'dormant' };
    case 'struck':
      return { ...look, hitAge: ticks / SEAL_TICKS.struck, face: 'struck' };
    case 'breaking':
      if (ticks < FLARE_TICK) return { ...look, burn: 0.1 + (0.6 * ticks) / FLARE_TICK };
      if (ticks < CLOSE_TICK) return { ...look, burn: 1.1, face: 'struck' };
      return { ...look, close: (ticks - CLOSE_TICK) / (SEAL_TICKS.breaking - CLOSE_TICK), face: null };
  }
}

/** 0xRRGGBB with an alpha as one word of canvas image data, in the machine's byte order. */
function pack(color: number, alpha: number): number {
  return new Uint32Array(new Uint8Array([color >> 16, (color >> 8) & 0xff, color & 0xff, alpha]).buffer)[0];
}

const { r, f, h } = SEAL_COLORS;
/** Tones of the veil from no light to the brightest; `toneOf` picks one. */
const TONES = Uint32Array.of(0, pack(r, 74), pack(r, 112), pack(r, 160), pack(f, 178), pack(h, 214));
const LIMIT_LINE = pack(h, 220);
const INNER_LINE = pack(f, 190);
const OUTER_LINE = pack(r, 170);
const CREST = pack(h, 235);
const FIRE = { white: pack(0xffee82, 255), yellow: pack(0xffcd40, 250), orange: pack(0xfa9628, 240), rim: pack(0xffaa28, 240), edge: pack(f, 225) };
const COLUMN = { core: pack(0xfff08c, 255), body: pack(0xffbe32, 250), edge: pack(f, 225), smoke: pack(r, 170) };

const BAYER = Float32Array.of(0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5).map((v) => (v / 16 - 0.5) * 0.16);

/** Picked so the share of each tone in the loop is that of the approved picture. */
const NOISE_SEED = 170000;

/** Octaves of the noise: a grid of random values, the size of its cells and how fast it climbs. */
const OCTAVES = [
  { cols: 8, rows: 8, cellW: 6, cellH: 32, weight: 0.5, speed: 1 },
  { cols: 12, rows: 16, cellW: 4, cellH: 16, weight: 0.33, speed: 2 },
  { cols: 24, rows: 32, cellW: 2, cellH: 8, weight: 0.17, speed: 2 },
].map((octave, k) => ({ ...octave, values: Float32Array.from({ length: octave.cols * octave.rows }, (_, i) => hash(NOISE_SEED + k * 1000 + i)) }));

/** A fixed pseudo-random number in [0, 1) for each `n`. */
function hash(n: number): number {
  let t = Math.imul(n + 0x6d2b79f5, 0x2c1b3c6d);
  t = Math.imul(t ^ (t >>> 15), 0x297a2d39);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

const fields: (Uint8Array | undefined)[] = [];

/** Noise of one frame of the loop, 0 to 255 per pixel. Kept: a veil that stands goes through the same 64 frames. */
function noiseField(loop: number): Uint8Array {
  const known = fields[loop];
  if (known) return known;
  const field = new Uint8Array(SEAL_WIDTH * SEAL_HEIGHT);
  const row = new Float32Array(SEAL_WIDTH);
  for (let y = 0; y < SEAL_HEIGHT; y += 1) {
    row.fill(0);
    OCTAVES.forEach(({ cols, rows, cellW, cellH, weight, speed, values }, k) => {
      const yy = (y + loop * 4 * speed) / cellH;
      const top = Math.floor(yy);
      const fy = smooth(yy - top);
      const a = (top % rows) * cols;
      const b = ((top + 1) % rows) * cols;
      const sway = 1 + 0.5 * Math.sin(2 * Math.PI * (y / 128 + loop / VEIL_LOOP_FRAMES) + k);
      for (let x = 0; x < SEAL_WIDTH; x += 1) {
        const xx = x / cellW + sway;
        const left = Math.floor(xx);
        const fx = smooth(xx - left);
        const i = left % cols;
        const j = (left + 1) % cols;
        const above = values[a + i] * (1 - fx) + values[a + j] * fx;
        const below = values[b + i] * (1 - fx) + values[b + j] * fx;
        row[x] += weight * (above * (1 - fy) + below * fy);
      }
    });
    for (let x = 0; x < SEAL_WIDTH; x += 1) field[y * SEAL_WIDTH + x] = row[x] * 255;
  }
  fields[loop] = field;
  return field;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Light of each column: the edges glow, the middle is clear. */
const EDGE_LIGHT = Float32Array.from({ length: SEAL_WIDTH }, (_, x) => 0.62 * clamp01(1 - edgeDistance(x) * 2.6));
/** Light of each row: it gathers next to the floor. */
const FLOOR_LIGHT = Float32Array.from({ length: SEAL_HEIGHT }, (_, y) => 0.42 * clamp01((y - (SEAL_HEIGHT - 66)) / 66) ** 1.5);

/** 0 at both edges of the veil, 1 at its middle. */
function edgeDistance(x: number): number {
  return Math.min(x, SEAL_WIDTH - 1 - x) / (SEAL_WIDTH / 2);
}

/** Light of each pixel before the noise and the blows. */
const STILL_LIGHT = Float32Array.from(
  { length: SEAL_WIDTH * SEAL_HEIGHT },
  (_, i) => 0.38 + EDGE_LIGHT[i % SEAL_WIDTH] + FLOOR_LIGHT[Math.floor(i / SEAL_WIDTH)],
);

function toneOf(light: number): number {
  if (light <= 0.36) return light <= 0 ? TONES[0] : TONES[1];
  if (light <= 0.84) return light <= 0.62 ? TONES[2] : TONES[3];
  return light <= 1.12 ? TONES[4] : TONES[5];
}

/**
 * Paints the veil over the whole of `words` (`SEAL_WIDTH` x `SEAL_HEIGHT` RGBA pixels), transparent pixels included.
 * `outward` tells which of its edges is the limit of the arena.
 */
export function paintVeil(words: Uint32Array, look: SealLook, outward: -1 | 1): void {
  const field = noiseField(look.loop);
  if (look.close >= 0) {
    paintColumn(words, field, look.close);
    return;
  }
  const { strength, burn, hitY, hitAge } = look;
  const limitX = outward === 1 ? 0 : SEAL_WIDTH - 1;
  for (let y = 0; y < SEAL_HEIGHT; y += 1) {
    const hitRow = hitAge >= 0 && Math.abs(y - hitY) < HIT_REACH;
    for (let x = 0; x < SEAL_WIDTH; x += 1) {
      const i = y * SEAL_WIDTH + x;
      const noise = field[i] / 255;
      if (burn > 0) {
        const fire = edgeDistance(x) - burn * 1.25 + (noise - 0.5) * 0.5;
        if (fire < 0) {
          words[i] = fireTone(fire, noise);
          continue;
        }
      }
      let light = (noise - 0.5) * 1.7 + STILL_LIGHT[i];
      if (hitRow) light += hitLight(x - limitX, y - hitY, hitAge);
      words[i] = toneOf(light * strength + BAYER[(y & 3) * 4 + (x & 3)]);
    }
    if (burn === 0) {
      const start = y * SEAL_WIDTH;
      words[start + limitX] = LIMIT_LINE;
      words[start + limitX + outward] = INNER_LINE;
      words[start + SEAL_WIDTH - 1 - limitX] = OUTER_LINE;
    }
  }
  if (look.rise < 1) cutTop(words, field, look);
}

/** Rows (px) up or down that the ring of a blow gets to. */
const HIT_REACH = 80;

/** Light of a blow: a flash on the limit and a ring that opens from it. */
function hitLight(dx: number, dy: number, age: number): number {
  const distance = Math.sqrt(dx * dx + dy * dy * 0.64);
  const ring = clamp01(1 - Math.abs(distance - age * 58) / 6) * (1.3 - age);
  const flash = clamp01(1 - distance / 16) * Math.max(0, 1 - age * 2.2) * 1.5;
  return ring + flash;
}

function fireTone(fire: number, noise: number): number {
  if (fire >= -0.12) return FIRE.edge;
  if (fire >= -0.25) return FIRE.rim;
  return noise > 0.55 ? FIRE.white : noise > 0.4 ? FIRE.yellow : FIRE.orange;
}

/** Clears what has not risen yet and lights the ragged crest of the rest. */
function cutTop(words: Uint32Array, field: Uint8Array, { rise, loop }: SealLook): void {
  for (let x = 0; x < SEAL_WIDTH; x += 1) {
    const noise = field[((x * 5) % 200) * SEAL_WIDTH + x] / 255 - 0.5;
    const top = Math.min(SEAL_HEIGHT - 1, Math.floor(SEAL_HEIGHT * (1 - rise) + 6 * Math.sin(x * 0.7 + loop * 0.5) + 12 * noise));
    for (let y = 0; y < Math.min(SEAL_HEIGHT, top + 4); y += 1) words[y * SEAL_WIDTH + x] = y < top ? 0 : CREST;
  }
}

/** The end of the seal: a column of fire that thins out, `progress` from 0 to 1. */
function paintColumn(words: Uint32Array, field: Uint8Array, progress: number): void {
  const half = (SEAL_WIDTH / 2) * (1 - progress) ** 0.8;
  for (let i = 0; i < words.length; i += 1) {
    const distance = Math.abs((i % SEAL_WIDTH) - (SEAL_WIDTH - 1) / 2) + (field[i] / 255 - 0.5) * 10;
    words[i] = distance < half - 7 ? COLUMN.core
      : distance < half - 2 ? COLUMN.body
        : distance < half + 2 ? COLUMN.edge
          : distance < half + 5 ? COLUMN.smoke : 0;
  }
}

/** Half the width of the hit counter with its word, and of the face: neither covers the other. */
const COUNTER_CLEARANCE = 32 + 34;

/** Where the hit counter goes on the screen: `x`, or to the left of the seal whose face it would cover. */
export function counterX(x: number, seals: readonly SealState[], cameraX: number): number {
  for (const seal of seals) {
    const face = seal.x + (seal.outward * SEAL_WIDTH) / 2 - cameraX;
    if (seal.phase !== 'open' && face > CONFIG.internal.width / 2 && Math.abs(face - x) < COUNTER_CLEARANCE) return Math.round(face) - COUNTER_CLEARANCE;
  }
  return x;
}
