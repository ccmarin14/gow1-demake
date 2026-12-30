import { CONFIG } from '../config';
import POSES from './hydra-poses.json' with { type: 'json' };
import type { EntityState } from './types';

/**
 * What the Hydra is doing, as a path through her key poses (D-74). Each action is a few poses with their tick, and
 * `hydraBody.ts` goes through them: it never starts one from a standstill, so none has to begin where the last one ended.
 */

export type PoseName = keyof typeof POSES.poses;
/** A pose as numbers: joint of the head (x, y), pitch, gape, where the neck leaves the screen, and its bends. */
export type PoseVector = number[];
export const POSE_SIZE = POSES.poses.wait.length;
export const BENDS_AT = 5;

/** The pose moved: by pixels, nodding by `p` degrees, with the mouth at `w` and the arch tighter by `bend` degrees. */
interface Tweak { x?: number; y?: number; p?: number; w?: number; bend?: number }
type Key = readonly [tick: number, pose: PoseName, tweak?: Tweak];

interface Track {
  ticks: number;
  keys: readonly Key[];
  loop?: boolean;
  /** The wave along her neck: its size in degrees, and radians each tick. */
  wave: readonly [number, number];
  /** Ticks in which she gives up what she was doing before; as long as it lasts it blends into this. */
  blend?: number;
  /** How much of the speed she had goes into this: what stops against something keeps little. */
  carry?: number;
}

/** Poses that are different when what she strikes is under her: the one near, and the one at the end of her reach. */
const NEAR: Partial<Record<PoseName, PoseName>> = { reach: 'near', spent: 'spentnear', maw: 'mawnear', dive: 'divenear', over: 'overnear', past: 'pastnear' };
/** Those that end on him; the others are on the way, and only as near or as far as he is. */
const ON_HIM: readonly PoseName[] = ['reach', 'spent', 'maw'];
const WAVE = [5, 0.13] as const;

export const TRACKS = {
  // the moray that comes out from under a rock: the hump of the neck first, and the head level at the end
  rise: { ticks: 80, wave: WAVE, keys: [[0, 'under'], [17, 'surge'], [35, 'arch'], [47, 'howl'], [58, 'howl', { x: -5, y: -3, p: 4, w: 1.18 }], [80, 'wait']] },
  // the raised cobra: the neck sways and the head stays level; the mouth, as the moray that breathes
  wait: {
    ticks: 120, loop: true, wave: [7, 0.09], blend: 22,
    keys: [[0, 'wait'], [30, 'wait', { x: -13, y: 5, p: -3, w: 0.5, bend: 6 }], [62, 'wait', { x: -4, y: 13, p: 2, w: 0.95, bend: 10 }], [92, 'wait', { x: 10, y: 4, p: 3, w: 0.55, bend: 2 }], [120, 'wait']],
  },
  // the garter snake: a feint forward, the head hooked back over the neck, and the mouth open before she goes
  'warn-bite': {
    ticks: 42, wave: [5, 0.2], blend: 14,
    keys: [[0, 'wait', { x: -8, y: 4, w: 0.55 }], [8, 'wait', { x: -12, y: 10, p: -4, w: 0.45, bend: -6 }], [26, 'coil', { x: 4, y: -2, p: 6, w: 0.5 }], [36, 'coil', { x: 12, y: -8, p: 9, w: 0.95 }], [42, 'coil', { x: 13, y: -10, p: 10, w: 1.1 }]],
  },
  // not straight at him: over the top and down across him, and the mouth shuts where he is
  bite: { ticks: 20, wave: [0, 0.2], blend: 9, keys: [[0, 'coil', { x: 13, y: -10, p: 10, w: 1.1 }], [9, 'crest'], [15, 'dive'], [20, 'reach']] },
  spent: {
    ticks: 44, wave: [5, 0.16], blend: 14, carry: 0.35,
    keys: [[0, 'reach', { x: 5, y: 2, p: 5, w: 0.5 }], [14, 'spent', { x: 2, p: -2, w: 0.78 }], [25, 'spent', { x: -2, y: -5, p: 3, w: 0.42 }], [35, 'spent', { x: 1, p: -1, w: 0.78 }], [44, 'spent', { y: -3 }]],
  },
  back: { ticks: 30, wave: WAVE, blend: 14, keys: [[0, 'spent'], [11, 'lift'], [22, 'wait', { x: 9, y: -9, p: 4, w: 0.6, bend: -6 }], [30, 'wait']] },
  // the cobra that stretches up before it falls on what it strikes: two are coming
  'warn-double': {
    ticks: 42, wave: [5, 0.2], blend: 14,
    keys: [[0, 'wait', { y: 6, w: 0.6 }], [9, 'wait', { x: -8, y: 13, p: -6, w: 0.5, bend: 10 }], [27, 'tower', { x: -2, y: 7, p: 12, w: 0.8, bend: -6 }], [36, 'tower', { x: 4, y: -4, p: 6, w: 1.15 }], [42, 'tower', { x: 7, y: -6, p: 4, w: 1.18 }]],
  },
  // the first one goes past over his head, and bites the air behind him
  pass: { ticks: 20, wave: [0, 0.2], blend: 8, keys: [[0, 'tower', { x: 6, y: -5, p: 4, w: 1.15 }], [10, 'over'], [16, 'past', { x: 8, y: -6, p: -8, w: 1 }], [20, 'past']] },
  // back to the middle, and the mouth opens as it never did
  recoil: { ticks: 28, wave: WAVE, blend: 10, carry: 0.6, keys: [[0, 'past'], [12, 'draw', { x: 6, y: -8 }], [22, 'coil', { x: 4, y: 6, p: 2, w: 0.9 }], [28, 'coil', { x: 6, y: 8, p: 12, w: 1.4 }]] },
  gulp: { ticks: 18, wave: [0, 0.2], blend: 7, keys: [[0, 'coil', { x: 6, y: 8, p: 12, w: 1.4 }], [5, 'draw', { x: -2, y: 14, p: 16, w: 1.8 }], [11, 'maw'], [14, 'maw', { x: -2, y: 1, p: -2, w: 1.8 }], [18, 'maw', { y: 4, p: -20, w: 0.3 }]] },
  // her own strength thrown back at her: up and away, and then a head that weighs
  dazed: {
    ticks: 90, wave: [7, 0.16], blend: 8, carry: 0,
    keys: [[0, 'reach', { w: 0.6 }], [10, 'flung', { x: 6, y: -6, w: 1.18 }], [26, 'spent', { x: 26, y: -30, p: -12, w: 0.7 }], [40, 'spent', { x: 4, y: -15, p: 11, w: 0.55 }], [56, 'spent', { x: 18, y: -13, p: -9, w: 0.75 }], [72, 'spent', { x: 2, y: -6, p: 7, w: 0.5 }], [90, 'spent']],
  },
  'fall-high': { ticks: 30, wave: WAVE, blend: 8, keys: [[0, 'wait', { y: -10 }], [9, 'wait', { x: -10, y: -46, p: 26, w: 1.15 }], [16, 'buckle'], [22, 'down', { y: 1, p: -6, w: 0.45 }], [26, 'down', { x: 1, y: -7, p: 2, w: 0.75 }], [30, 'down']] },
  'fall-low': { ticks: 30, wave: WAVE, blend: 8, keys: [[0, 'spent', { y: -8 }], [9, 'flung', { x: -10 }], [16, 'flung', { x: -6, y: 24, p: -24, w: 0.85 }], [22, 'down', { y: 1, p: -6, w: 0.45 }], [26, 'down', { x: 1, y: -7, p: 2, w: 0.75 }], [30, 'down']] },
  down: { ticks: 90, loop: true, wave: [5, 0.07], blend: 16, keys: [[0, 'down'], [28, 'down', { x: -1, y: -4, p: 2, w: 0.78 }], [58, 'down', { x: 1, p: -1, w: 0.5 }], [90, 'down']] },
  calm: { ticks: 30, wave: WAVE, blend: 12, keys: [[0, 'howl'], [9, 'howl', { x: -8, y: 6, p: -6, w: 1.15 }], [19, 'wait', { x: -8, y: -26, p: 5, w: 0.9, bend: 6 }], [30, 'wait']] },
  loose: { ticks: 30, wave: WAVE, blend: 10, keys: [[0, 'down', { y: -6, w: 0.8 }], [9, 'flung', { x: 16, y: 16, w: 1.15 }], [18, 'wait', { x: -8, y: -52, p: 16, w: 1.15 }], [30, 'wait']] },

  // The finisher. A man lands on her head, and it goes down with him.
  mounted: { ticks: 44, wave: [5, 0.07], blend: 12, keys: [[0, 'down', { y: -2, w: 0.6 }], [20, 'down', { x: 1, y: -5, p: 3, w: 0.8 }], [28, 'down', { y: -2, p: 1, w: 0.7 }], [33, 'down', { x: -2, y: 3, p: -6, w: 0.35 }], [44, 'down', { y: -2, w: 0.6 }]] },
  stabbed: {
    ticks: 74, wave: [5, 0.12], blend: 14,
    keys: [[0, 'down', { y: -2, w: 0.6 }], [14, 'down', { x: 3, y: -6, p: 5, w: 0.8 }], [28, 'down', { x: 1, y: -2, p: 1, w: 0.6 }], [32, 'down', { p: -1, w: 0.5 }], [36, 'down', { x: -3, y: 3, p: -8, w: 0.3 }], [47, 'down', { x: 5, y: -25, p: 16, w: 1.18 }], [57, 'down', { x: 2, y: -11, p: 5, w: 0.95 }], [65, 'down', { y: 1, p: -4, w: 0.5 }], [74, 'down', { y: -2, w: 0.6 }]],
  },
  // she pulls and shakes for as long as a button is asked for
  strain: { ticks: 36, loop: true, wave: [8, 0.17], blend: 12, keys: [[0, 'down', { y: -2, w: 0.6 }], [8, 'down', { x: 5, y: -8, p: 6, w: 0.95 }], [18, 'down', { x: -1, y: -1, p: -3, w: 0.55 }], [27, 'down', { x: 6, y: -7, p: 5, w: 1 }], [36, 'down', { y: -2, w: 0.6 }]] },
  wrenched: {
    ticks: 96, wave: [6, 0.15], blend: 12,
    keys: [[0, 'down', { y: -2, w: 0.6 }], [12, 'down', { y: 1, p: -4, w: 0.45 }], [25, 'down', { x: 4, y: -13, p: 9, w: 0.95 }], [34, 'down', { x: 1, y: -3, p: 1, w: 0.7 }], [48, 'down', { x: 6, y: -21, p: 15, w: 1.1 }], [54, 'down', { x: 4, y: -19, p: 12, w: 1.05 }], [66, 'flung', { x: 4, y: -10, w: 1.2 }], [82, 'howl', { x: -8, y: 2, p: 6, w: 1.18 }], [96, 'howl']],
  },
  // she tries to get up and he pulls: once to stop her, and once to bring her down
  hauled: {
    ticks: 104, wave: [6, 0.14], blend: 12,
    keys: [[0, 'down', { y: -2, w: 0.6 }], [16, 'lift', { x: 6, y: -10, p: 6, w: 0.95 }], [32, 'hauled', { x: 6, y: -8, p: 4 }], [44, 'hauled', { x: -14, y: 14, p: -8, w: 0.85 }], [56, 'hauled', { x: 4, y: -6, p: 6, w: 1.18 }], [66, 'buckle', { x: -46, y: 26, p: -10, w: 0.9 }], [72, 'down', { x: -4, y: 2, p: -7, w: 0.3 }], [79, 'down', { y: -10, p: 3, w: 0.85 }], [88, 'down', { y: 1, p: -2, w: 0.5 }], [104, 'down', { y: -2, w: 0.6 }]],
  },
  nailed: { ticks: 64, wave: [6, 0.12], blend: 12, keys: [[0, 'down', { y: -2, w: 0.6 }], [18, 'down', { x: 6, y: -12, p: 8, w: 1 }], [34, 'down', { x: 2, y: -5, p: 2, w: 0.75 }], [39, 'down', { x: -3, y: 2, p: -6, w: 0.35 }], [48, 'down', { x: 2, y: -8, p: 3, w: 0.85 }], [64, 'down', { y: -2, w: 0.6 }]] },
  doomed: { ticks: 54, wave: [6, 0.16], blend: 12, keys: [[0, 'down', { y: -2, w: 0.6 }], [14, 'down', { x: 5, y: -9, p: 7, w: 0.95 }], [30, 'down', { x: -1, y: -1, p: -2, w: 0.6 }], [54, 'down', { x: 3, y: -7, p: 5, w: 1 }]] },
  // the lightning stiffens her, and then the neck gives way over the edge and takes the head along
  death: {
    ticks: 128, wave: [5, 0.1], blend: 5,
    keys: [[0, 'down', { x: 3, y: -7, p: 5, w: 1 }], [5, 'flung', { x: 4, y: 52, p: -8, w: 1.18 }], [17, 'flung', { x: 10, y: 40, p: -3, w: 1.15 }], [30, 'flung', { x: 6, y: 47, p: -8, w: 1.18 }], [44, 'limp', { y: 1, p: -3, w: 0.25 }], [50, 'limp', { x: 1, y: -7, p: 2, w: 0.6 }], [58, 'limp'], [74, 'limp', { x: 3, y: 1 }], [96, 'slide'], [113, 'sink'], [128, 'gone']],
  },
} as const satisfies Record<string, Track>;

export type TrackName = keyof typeof TRACKS;
/** `at`: how much of it has gone by; a loop goes on past 1. */
export interface TrackTime { track: TrackName; at: number }

const cfg = CONFIG.enemy.hydra;
/** Ticks of her death from which the eye is shut. */
const DIES = 46;

const lying = (ticks: number): TrackTime => ({ track: 'down', at: Math.max(0, ticks - cfg.fallTicks) / TRACKS.down.ticks });

function heldTrack(player: Readonly<EntityState> | undefined): TrackTime {
  const move = player?.finisherMove ?? 'leap';
  const t = player?.grabTicks ?? 0;
  const { ticks, impact } = cfg.finisher.moves[move];
  if (player?.qteAction) return { track: 'strain', at: (t - ticks) / TRACKS.strain.ticks };
  switch (move) {
    case 'leap': return { track: 'mounted', at: t / ticks };
    case 'plunge': return { track: 'stabbed', at: t / ticks };
    case 'wrench': return { track: 'wrenched', at: t / ticks };
    case 'heave': return { track: 'hauled', at: t / ticks };
    case 'nail': return { track: 'nailed', at: t / ticks };
    case 'call': return { track: 'doomed', at: Math.min(1, t / impact) };
  }
}

/** What she does, in the order she does it: as the first head of the original, one bite or two, and nothing else. */
export const ATTACKS = ['bite', 'bite', 'double'] as const;
export const ATTACKS_FURY = ['bite', 'double'] as const;
export const attackOf = ({ attackChain, fury }: Readonly<EntityState>): 'bite' | 'double' => {
  const order = fury ? ATTACKS_FURY : ATTACKS;
  return order[attackChain % order.length];
};

/** Which moment of which track she is in, from the state of the fight alone. */
export function hydraTrack(hydra: Readonly<EntityState>, player: Readonly<EntityState> | undefined): TrackTime {
  const t = hydra.aiTicks;
  const fury = hydra.fury === true;
  switch (hydra.aiState) {
    case 'hydra_rise': return { track: 'rise', at: t / cfg.riseTicks };
    case 'hydra_roar': return { track: attackOf(hydra) === 'bite' ? 'warn-bite' : 'warn-double', at: t / (fury ? cfg.telegraphTicksFury : cfg.telegraphTicks) };
    case 'hydra_bite': return { track: 'bite', at: t / cfg.bite.ticks };
    case 'hydra_coil': return { track: 'recoil', at: t / cfg.coilTicks };
    case 'hydra_pass': return { track: 'pass', at: t / cfg.pass.ticks };
    case 'hydra_gulp': return { track: 'gulp', at: t / cfg.gulp.ticks };
    case 'hydra_spent': return { track: 'spent', at: t / (attackOf(hydra) === 'double' ? cfg.doubleSpentTicks : cfg.spentTicks) };
    case 'hydra_dazed': return { track: 'dazed', at: t / cfg.dazedTicks };
    case 'hydra_back': return { track: 'back', at: t / cfg.backTicks };
    case 'hydra_loose': return { track: hydra.cameFrom === 'high' ? 'calm' : 'loose', at: t / cfg.looseTicks };
    case 'hydra_stagger':
      return t < cfg.fallTicks ? { track: hydra.cameFrom === 'low' ? 'fall-low' : 'fall-high', at: t / cfg.fallTicks } : lying(t);
    case 'hydra_held': return heldTrack(player);
    case 'hydra_defeat': return { track: 'death', at: t / cfg.deathTicks };
    default: return { track: 'wait', at: t / (fury ? cfg.idleTicksFury : cfg.idleTicks) };
  }
}

/** The eye shuts as she dies. */
export const eyeShut = (hydra: Readonly<EntityState>): boolean => hydra.aiState === 'hydra_defeat' && hydra.aiTicks >= DIES;

const poses = POSES.poses as Record<PoseName, PoseVector>;
const { knots } = POSES;
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Where a blow goes: the joint of her head at the end of it, or nothing for the pose as it is. */
export type Aim = Readonly<{ x: number; y: number }>;

/** How far along from the near pose to the far one (0..1 and a little more) a joint at `x` is. */
function between(name: PoseName, x: number): number {
  const [near, far] = [poses[NEAR[name]!][0], poses[name][0]];
  return Math.max(-0.25, Math.min(1.1, (x - near) / (far - near)));
}

/** A key pose, moved. Those of a blow go to where it was aimed. */
export function poseAt(name: PoseName, { x = 0, y = 0, p = 0, w, bend = 0 }: Tweak = {}, aim?: Aim): PoseVector {
  const far = poses[name];
  const near = NEAR[name];
  let out: PoseVector;
  if (near && aim) {
    const on = ON_HIM.includes(name);
    const k = between(on ? name : 'reach', aim.x);
    out = far.map((v, i) => poses[near][i] + (v - poses[near][i]) * k);
    if (on) out[0] = aim.x;
    // only a bite goes up to him: what lies on the deck stays on it
    if (name === 'reach' || name === 'maw') out[1] += aim.y;
    else if (name === 'dive') out[1] += aim.y * 0.5;
  } else out = [...far];
  out[0] += x;
  out[1] += y;
  out[2] += p;
  if (w !== undefined) out[3] = w;
  // the head does not turn on a hinge: the neck behind it bends with it
  for (let i = BENDS_AT; i < POSE_SIZE; i += 1) {
    const s = knots[i - BENDS_AT];
    out[i] += rad(p) * 0.75 * Math.exp(-s / 38) + rad(bend) * Math.sin(Math.PI * Math.min(1, s / 200));
  }
  return out;
}

/**
 * Ticks each part runs ahead of the head: a change starts at the foot of the neck and runs up it, and the jaw and the nod
 * come last. So the parts never all stop at once.
 */
const LEAD = Array.from({ length: POSE_SIZE }, (_, i) => (i < 2 ? 0 : i === 2 ? -2 : i === 3 ? -1 : i === 4 ? 0 : (6 * (knots[i - BENDS_AT] - 60)) / 280));

const cache = new Map<string, PoseVector[]>();
function keyPoses(track: TrackName, aim: Aim | undefined): PoseVector[] {
  const id = aim ? `${track}:${Math.round(aim.x)}:${Math.round(aim.y)}` : track;
  let row = cache.get(id);
  if (!row) {
    if (cache.size > 200) cache.clear();
    cache.set(id, row = (TRACKS[track] as Track).keys.map(([, pose, tweak]) => poseAt(pose, tweak, aim)));
  }
  return row;
}

/** Where the track has her at that moment. */
export function trackPose({ track, at }: TrackTime, aim?: Aim): PoseVector {
  const { ticks, keys, loop, blend = 12 } = TRACKS[track] as Track;
  const row = keyPoses(track, aim);
  const n = keys.length;
  // in a blow everything arrives together
  const lead = ticks < 15 ? 0 : Math.min(1, blend / 12);
  const time = (i: number): number => keys[i][0];
  return row[0].map((_, c) => {
    let t = at * ticks + LEAD[c] * lead;
    t = loop ? ((t % ticks) + ticks) % ticks : Math.max(0, Math.min(ticks, t));
    let i = 0;
    while (i < n - 2 && time(i + 1) <= t) i += 1;
    const v = (k: number): number => row[k][c];
    const slope = (k: number): number => {
      let left: number;
      let right: number;
      if (k > 0 && k < n - 1) [left, right] = [(v(k) - v(k - 1)) / (time(k) - time(k - 1)), (v(k + 1) - v(k)) / (time(k + 1) - time(k))];
      else if (loop) [left, right] = [(v(n - 1) - v(n - 2)) / (time(n - 1) - time(n - 2)), (v(1) - v(0)) / (time(1) - time(0))];
      // it is not standing as it starts, nor as it ends: the next one takes it from there
      else return k === 0 ? (v(1) - v(0)) / (time(1) - time(0)) : (0.6 * (v(k) - v(k - 1))) / (time(k) - time(k - 1));
      return left * right <= 0 ? 0 : (2 * left * right) / (left + right);
    };
    const h = time(i + 1) - time(i);
    const f = (t - time(i)) / h;
    const g = 1 - f;
    return (1 + 2 * f) * g * g * v(i) + f * g * g * h * slope(i) + f * f * (3 - 2 * f) * v(i + 1) - f * f * g * h * slope(i + 1);
  });
}

export const trackOf = (name: TrackName): Track => TRACKS[name];
