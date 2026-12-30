import { CONFIG } from '../config';
import POSES from './hydra-poses.json' with { type: 'json' };
import { BENDS_AT, eyeShut, hydraTrack, POSE_SIZE, trackOf, trackPose, type Aim, type PoseVector } from './hydraTracks';
import type { EntityState } from './types';

/**
 * The body of the Hydra as it moves: one neck and the head at the end of it, from tick to tick (D-74). `hydraTracks.ts`
 * says where each action takes her; here is what makes it one body:
 *
 * - she goes from one action into the next with the place and the speed she had (`Blend`), so nothing starts or stops;
 * - a wave runs along the neck all the time, and never begins again;
 * - the neck is a string and the head a weight on it (`dents`, `nod`): a blow bends her where it lands and runs along her;
 * - while she waits, the head follows Kratos.
 *
 * It is what is seen and what is struck. Pixels from the point of the deck under where she waits, X to the right, Y down.
 */

/** Points of the string: one each `DENT_PX` of neck from the head, and the last one never moves. First all the x, then the y. */
const DENTS = 9;
const DENT_PX = 42;
/** Where each fin grows, in pixels from the head. */
const FINS = [94, 71, 52, 26, 0];

/** Everything that is seen of her at one tick; between two of them all of it goes in a straight line. */
export interface BodyPose {
  /** Joint of the head, pitch, gape, foot and bends (`hydraTracks.ts`). */
  v: PoseVector;
  wave: number;
  phase: number;
  dents: number[];
  nod: number;
  fins: number[];
  shut: boolean;
}

export interface HydraBody {
  now: BodyPose;
  before: BodyPose;
  track: string;
  at: number;
  /** Where the track has her and how fast she goes, without what blows do to her. */
  base: PoseVector;
  speed: PoseVector;
  /** What is left of the action before: how far it was from this one, and how fast. */
  blend: { off: PoseVector; speed: PoseVector; ticks: number; t: number };
  dentSpeed: number[];
  nodSpeed: number;
  gapeKick: number;
  /** Ticks she is still lit up by a blow, and where it landed (from the deck, as everything here); without it, all of her. */
  flash: number;
  flashAt?: readonly [number, number];
  finSpeed: number[];
  look: { x: number; y: number; p: number };
  lookSpeed: { x: number; y: number; p: number };
}

const { span: SPAN, knots: KNOTS, rest: REST, joint: JOINT } = POSES;
const NODES = REST.length;
/** Below this nothing is seen: the end of the screen, and what the camera shakes. */
export const BOTTOM = 20;
const PER = 8;
const STEP = SPAN / PER;
const GAPE = 28;
const ROOF = 98;

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** How the wave grows from the head to the middle of the neck. */
const WAVE_AT = Array.from({ length: NODES }, (_, i) => rad(Math.min(1, (i * SPAN) / 60)));
/** For each node, the four knots around it and what each counts. */
const BEND_AT = Array.from({ length: NODES }, (_, i) => {
  const s = Math.min(i * SPAN, KNOTS[KNOTS.length - 1]);
  let k = 0;
  while (k < KNOTS.length - 2 && KNOTS[k + 1] <= s) k += 1;
  const f = (s - KNOTS[k]) / (KNOTS[k + 1] - KNOTS[k]);
  return { k, f: f * f * (3 - 2 * f) };
});

const turns = new Float64Array(NODES);
/** Which way her neck goes at each node (radians), for a pose. */
function turnsOf({ v, wave, phase }: Readonly<BodyPose>): Float64Array {
  for (let i = 0; i < NODES; i += 1) {
    const { k, f } = BEND_AT[i];
    const a = v[BENDS_AT + k];
    turns[i] = REST[i] + a + (v[BENDS_AT + k + 1] - a) * f + WAVE_AT[i] * wave * Math.sin((i * SPAN) / 36 + phase);
  }
  // she comes out of the same place all the time: what is off there is taken up all along the neck
  const strength = clamp((-20 - v[1]) / 30, 0, 1);
  if (strength > 0) {
    let extra = 0;
    for (let round = 0; round < 5; round += 1) {
      const off = footOf(v[0], v[1], extra) - v[4];
      if (Math.abs(off) < 0.1) break;
      extra += clamp(off / 170, -0.15, 0.15);
    }
    for (let i = 0; i < NODES; i += 1) turns[i] += extra * strength * Math.min(1, (i * SPAN) / 90);
  }
  return turns;
}

/** Where that neck, turned by `extra`, goes through the end of the screen. */
function footOf(x: number, y: number, extra: number): number {
  for (let i = 0; i < NODES - 1; i += 1) {
    const turn = (turns[i] + turns[i + 1]) / 2 + extra * Math.min(1, (i * SPAN + 2) / 90);
    const down = Math.sin(turn) * SPAN;
    if (y + down >= BOTTOM) return x + Math.cos(turn) * SPAN * (down > 0.01 ? (BOTTOM - y) / down : 1);
    x += Math.cos(turn) * SPAN;
    y += down;
  }
  return x;
}

/** How far the string is pulled out at `s` pixels from the head. */
function dentAt(dents: readonly number[], s: number, first: number): number {
  const k = Math.min(DENTS - 1, s / DENT_PX);
  const i = Math.min(DENTS - 2, Math.floor(k));
  const f = k - i;
  const at = (n: number): number => dents[first + clamp(n, 0, DENTS - 1)];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

export interface NeckLine { x: Float64Array; y: Float64Array; count: number }
export const newNeck = (): NeckLine => ({ x: new Float64Array(NODES * PER), y: new Float64Array(NODES * PER), count: 0 });

/** Lays the neck of a pose into `into`, half a pixel between samples, from the head to under the screen. */
export function layNeck(pose: Readonly<BodyPose>, into: NeckLine): NeckLine {
  const { v, dents } = pose;
  const turn = turnsOf(pose);
  let [x, y] = v;
  let count = 0;
  for (let i = 0; i < NODES - 1; i += 1) {
    for (let k = 0; k < PER; k += 1) {
      const angle = turn[i] + ((turn[i + 1] - turn[i]) * (k + 0.5)) / PER;
      const s = (i + k / PER) * SPAN;
      into.x[count] = x + dentAt(dents, s, 0);
      into.y[count] = y + dentAt(dents, s, DENTS);
      count += 1;
      x += Math.cos(angle) * STEP;
      y += Math.sin(angle) * STEP;
    }
    // both edges are out of sight
    if (y > BOTTOM + 44 && count > 60) break;
  }
  into.count = count;
  return into;
}

/** Where the joint of the head is, with what blows do to it. */
const jointOf = ({ v, dents }: Readonly<BodyPose>): readonly [number, number] => [v[0] + dents[0], v[1] + dents[DENTS]];

/** From the point of the deck under where her head waits, Y down. `tilt`: degrees, nose up. */
export interface HydraAnchors {
  /** The middle of her head, where a blade goes in, the eye, the end of the nose and between her teeth. */
  head: readonly [number, number];
  wound: readonly [number, number];
  eye: readonly [number, number];
  nose: readonly [number, number];
  mouth: readonly [number, number];
  tilt: number;
}

export function bodyAnchors(pose: Readonly<BodyPose>): HydraAnchors {
  const [jx, jy] = jointOf(pose);
  const tilt = pose.v[2] + pose.nod;
  const [cos, sin] = [Math.cos(rad(tilt)), Math.sin(rad(tilt))];
  const at = (px: number, py: number): readonly [number, number] => {
    const [x, y] = [px - JOINT[0], py - JOINT[1]];
    return [jx + x * cos - y * sin, jy + x * sin + y * cos];
  };
  return { head: at(316, 98), wound: at(309, 63), eye: at(315, 82.5), nose: at(279, 91), mouth: at(292, ROOF + 6 + (pose.v[3] * GAPE) / 4), tilt };
}

/** Half her width at `s` pixels from the head: she is thicker further down. */
const halfWidth = (s: number): number => 20 + Math.min(14, s / 16);

export interface Touch {
  /** The point of her nearest to the blow, on the side it comes from. */
  x: number;
  y: number;
  /** Where along the neck; 0 is the head. */
  s: number;
}

/**
 * Where a blow from `a` to `b` (world, as wide as `radius`) meets her head or her neck, or `null`: on the edge of what is
 * drawn, nearest to the hand it comes from.
 */
export function touchHydra(hydra: Readonly<EntityState>, a: readonly [number, number], b: readonly [number, number], radius: number): Touch | null {
  const { now } = bodyOf(hydra);
  const [ox, oy] = [hydra.homeX ?? hydra.x, hydra.homeY ?? hydra.y];
  const { head, nose } = bodyAnchors(now);
  // the skull and the snout, and then all of the neck
  const circles: [number, number, number, number][] = [
    [ox + head[0], oy + head[1], 27, 0],
    [ox + nose[0] + (head[0] - nose[0]) * 0.35, oy + nose[1] + (head[1] - nose[1]) * 0.35, 14, 0],
  ];
  const turn = turnsOf(now);
  let [x, y] = now.v;
  for (let i = 0; i < NODES - 1 && y < 0; i += 1) {
    const s = i * SPAN;
    if (i % 2 === 0) {
      circles.push([ox + x + dentAt(now.dents, s, 0), oy + y + dentAt(now.dents, s, DENTS), halfWidth(s), s]);
    }
    x += Math.cos(turn[i]) * SPAN;
    y += Math.sin(turn[i]) * SPAN;
  }
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
  for (let k = 0; k <= steps; k += 1) {
    const [px, py] = [a[0] + (dx * k) / steps, a[1] + (dy * k) / steps];
    let best: Touch | null = null;
    let least = Infinity;
    for (const [cx, cy, r, s] of circles) {
      const far = Math.hypot(px - cx, py - cy) - r;
      if (far > radius || far >= least) continue;
      least = far;
      const size = Math.hypot(px - cx, py - cy) || 1;
      // on her edge, or where the blade already is if it came out inside of her
      const on = far > 0 ? r / size : 1;
      best = { x: cx + (px - cx) * on, y: Math.min(oy, cy + (py - cy) * on), s };
    }
    if (best) return best;
  }
  return null;
}

/**
 * A blow bends her: `x`, `y` pixels where it lands, `s` pixels from the head, and the head nods by about `nod` degrees
 * (positive: up). It comes on in a few ticks, runs along the neck and dies out.
 */
export function strikeBody(hydra: EntityState, s: number, [x, y]: readonly [number, number], nod: number, gape = 0.35): void {
  const body = bodyOf(hydra);
  const at = Math.min(DENTS - 2, s / DENT_PX);
  for (let i = 0; i < DENTS - 1; i += 1) {
    const share = 0.55 * Math.exp(-(((i - at) / 1.3) ** 2));
    body.dentSpeed[i] += x * share;
    body.dentSpeed[DENTS + i] += y * share;
  }
  body.nodSpeed += nod * 0.5;
  body.gapeKick = Math.min(0.7, body.gapeKick + gape);
}

/** A blow of Kratos where it touched her: away from him, more the harder it is. */
export function bendUnder(hydra: EntityState, { x, y, s }: Readonly<Touch>, facing: number, damage: number): void {
  const { perDamage, least, most } = CONFIG.enemy.hydra.give;
  const push = clamp(least + damage * perDamage, least, most);
  // on the head it snaps up and back; on the neck it folds there, and the head falls forward over it
  strikeBody(hydra, s, [facing * push, -push * 0.35], s === 0 ? push * 0.9 : -push * 0.5);
  Object.assign(bodyOf(hydra), { flash: CONFIG.enemy.hydra.flashTicks, flashAt: [x - (hydra.homeX ?? hydra.x), y - (hydra.homeY ?? hydra.y)] });
}

const FIN_KNOT = FINS.map((px) => px / SPAN);

function copy({ v, dents, fins, ...rest }: Readonly<BodyPose>): BodyPose {
  return { ...rest, v: [...v], dents: [...dents], fins: [...fins] };
}

function fresh(hydra: Readonly<EntityState>, player?: Readonly<EntityState>): HydraBody {
  const time = hydraTrack(hydra, player);
  const v = trackPose(time, hydra.aim);
  const zeros = (n: number): number[] => new Array<number>(n).fill(0);
  const now: BodyPose = { v: [...v], wave: trackOf(time.track).wave[0], phase: 0, dents: zeros(DENTS * 2), nod: 0, fins: zeros(FINS.length), shut: false };
  return {
    now, before: copy(now), track: time.track, at: time.at, base: v, speed: zeros(POSE_SIZE),
    blend: { off: zeros(POSE_SIZE), speed: zeros(POSE_SIZE), ticks: 1, t: 1 },
    dentSpeed: zeros(DENTS * 2), nodSpeed: 0, gapeKick: 0, flash: 0, finSpeed: zeros(FINS.length), look: { x: 0, y: 0, p: 0 }, lookSpeed: { x: 0, y: 0, p: 0 },
  };
}

/** Her body, and the one of an entity that has not moved yet. */
export function bodyOf(hydra: Readonly<EntityState>): HydraBody {
  return hydra.body ?? ((hydra as EntityState).body = fresh(hydra));
}

/** What is left at `t` of an offset `x0` that was changing by `v0`, gone without a jerk by `T` (a quintic). */
function leftOf(x0: number, v0: number, T: number, t: number): number {
  if (t >= T) return 0;
  const f = t / T;
  const run = v0 * T;
  return x0 + run * f - (6 * run + 10 * x0) * f ** 3 + (8 * run + 15 * x0) * f ** 4 - (3 * run + 6 * x0) * f ** 5;
}

/** How much she lowers her head to whoever stands before her. */
const LEAN_PX = 20;

/** Whether her head follows him, and how much. */
function attention(hydra: Readonly<EntityState>): number {
  switch (hydra.aiState) {
    case 'hydra_idle': return 1;
    case 'hydra_roar': return 0.8;
    case 'hydra_coil': case 'hydra_back': case 'hydra_loose': return 0.6;
    default: return 0;
  }
}

/** One tick of her body. Call it once a tick, with the state she is in now. */
export function stepBody(hydra: EntityState, player: Readonly<EntityState> | undefined): void {
  const body = bodyOf(hydra);
  const { now } = body;
  body.before = copy(now);
  const time = hydraTrack(hydra, player);
  const { track: name, at } = time;
  const track = trackOf(name);
  const aim: Aim | undefined = hydra.aim;
  const goal = trackPose(time, aim);

  if (name !== body.track || (at < body.at && !track.loop)) {
    const { ticks, blend = 12, carry = 1 } = track;
    const next = trackPose({ track: name, at: at + 1 / ticks }, aim);
    // on this tick she still goes on as she was
    const off = goal.map((v, i) => body.base[i] + body.speed[i] * carry - v);
    body.blend = { off, speed: goal.map((v, i) => body.speed[i] * carry - (next[i] - v)), ticks: blend, t: 0 };
  } else body.blend.t += 1;
  body.track = name;
  body.at = at;
  const { off, speed, ticks, t } = body.blend;
  const base = goal.map((v, i) => v + leftOf(off[i], speed[i], ticks, t));
  body.speed = base.map((v, i) => v - body.base[i]);
  body.base = base;

  // the head follows him: along the deck, up when he jumps, and turned to look at him
  const eyes = player && !player.isDead ? attention(hydra) : 0;
  const want = { x: 0, y: 0, p: 0 };
  if (player && eyes > 0) {
    const away = (hydra.homeX ?? hydra.x) - player.x;
    const up = Math.max(0, (hydra.homeY ?? hydra.y) - player.y);
    want.x = clamp((96 - away) * 0.2, -16, 14) * eyes;
    // down to him when he is near, where his blades reach
    want.y = (clamp(-up * 0.35, -28, 0) + LEAN_PX * clamp(2 - Math.abs(away - 72) / 30, 0, 1) * clamp(1 - up / 20, 0, 1)) * eyes;
    want.p = clamp((away - 70) * 0.05 + up * 0.1, -6, 11) * eyes;
  }
  for (const key of ['x', 'y', 'p'] as const) {
    body.lookSpeed[key] += (want[key] - body.look[key]) * 0.016 - body.lookSpeed[key] * 0.22;
    body.look[key] += body.lookSpeed[key];
  }

  // the wave goes on through everything; only its size and its pace change, little by little
  now.wave += (track.wave[0] - now.wave) * 0.08;
  now.phase += track.wave[1];

  // the string
  const { dents } = now;
  const pull = dents.map((d, i) => {
    const k = i % DENTS;
    return k === DENTS - 1 ? 0 : 0.05 * ((k > 0 ? dents[i - 1] : d) - 2 * d + dents[i + 1]) - 0.022 * d;
  });
  dents.forEach((d, i) => {
    if (i % DENTS === DENTS - 1) return;
    body.dentSpeed[i] = (body.dentSpeed[i] + pull[i]) * 0.86;
    dents[i] = d + body.dentSpeed[i];
  });
  body.nodSpeed = (body.nodSpeed - 0.045 * now.nod) * 0.87;
  now.nod += body.nodSpeed;
  body.gapeKick *= 0.86;
  body.flash = Math.max(0, body.flash - 1);

  now.v = [...base];
  now.v[0] += body.look.x;
  now.v[1] += body.look.y;
  now.v[2] += body.look.p;
  now.v[3] = clamp(now.v[3] + body.gapeKick, 0.12, Math.max(1.25, base[3]));

  // the fins are soft: they stay behind as the neck under them turns, and swing past it
  const nowTurns = turnsOf(now);
  const turn = FIN_KNOT.map((k) => (nowTurns[Math.floor(k)] * 180) / Math.PI);
  const last = turnsOf(body.before);
  now.fins.forEach((fin, i) => {
    const swept = turn[i] - (last[Math.floor(FIN_KNOT[i])] * 180) / Math.PI;
    body.finSpeed[i] = (body.finSpeed[i] - swept * 0.35 - 0.045 * fin) * 0.84;
    now.fins[i] = clamp(fin - swept * 0.5 + body.finSpeed[i], -17, 17);
  });
  now.shut = eyeShut(hydra);
}

/** Her body `alpha` of the way from the last tick to this one: in slow motion there is a drawing between two ticks. */
export function bodyBetween({ before: a, now: b }: Readonly<HydraBody>, alpha: number): BodyPose {
  if (alpha >= 1) return copy(b);
  const mix = (p: number, q: number): number => p + (q - p) * alpha;
  const row = (p: readonly number[], q: readonly number[]): number[] => q.map((v, i) => mix(p[i], v));
  return { v: row(a.v, b.v), wave: mix(a.wave, b.wave), phase: mix(a.phase, b.phase), dents: row(a.dents, b.dents), nod: mix(a.nod, b.nod), fins: row(a.fins, b.fins), shut: b.shut };
}

