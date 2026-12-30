import HEAD_ANCHORS from '../assets/hydra-anchors.json' with { type: 'json' };
import KRATOS_ANCHORS from '../assets/kratos-anchors.json' with { type: 'json' };
import { CONFIG } from '../config';
import { ridesHydra } from '../sim/hydraFinisher';
import { kratosGrabFrameKey } from '../sim/kratosPose';
import type { EntityState } from '../sim/types';

/**
 * Where the Hydra is drawn as she fights, and everything of her finisher (D-74), from the state of the simulation alone.
 * There Kratos never leaves the deck: that he leaps onto her head, rides it and jumps down again is only seen here.
 */

export type Point = readonly [number, number];
/** `sunk`: pixels of its point that are not seen, inside of what it is nailed to. */
export interface PlacedBlade { x: number; y: number; deg: number; sunk?: number }

export interface HydraStage {
  /** She is on her feet: only her head is on the stage. */
  fighting: boolean;
  /** The spark in her eye that announces a blow, or null. */
  glint: Point | null;
  head: { key: string; x: number; y: number };
  /** Kratos on her: where his feet are, and whether they are on something. */
  kratos: { x: number; y: number; standing: boolean } | null;
  /** The blade in his hands or in her skull, and the one nailed to the deck. */
  blades: PlacedBlade[];
  chain: { from: Point; to: Point; sag: number } | null;
  /** How many of the two blades are off his back. */
  bladesOff: 0 | 1 | 2;
  /** Ticks since the lightning came down on the blade (negative: how long until it does), or null. */
  bolt: { at: Point; age: number } | null;
}

const { finisher, bite, slam, sweep, returnTicks } = CONFIG.enemy.hydra;
/** The blade in her skull: how it leans when she is level, how much of it is inside, and from its middle to the hilt. */
const PLANTED_DEG = 67.5;
const PLANTED_SUNK = 4;
const HILT_PX = 7;
/** Ticks the wrenched blade is held high before he falls back with it, and of each jump down. */
const WRENCH_HOLD = 5;
const HEAVE_JUMP = 12;
const JUMP_HEIGHT = 34;
/** What the drawn head slides out over the edge for each pixel the simulated one sinks. */
const SLIDE = 2.6;
/** She collapses with her head still up until here, and shakes for this long after a blow. */
const FALL_TICKS = 12;
const JOLT_TICKS = 16;

/** Where the simulation has the head, from the deck, when each drawing is at the height it was drawn at (0 if it is not here). */
const REST: Readonly<Record<string, number>> = {
  'hydra-warn-bite': bite.warning.y,
  'hydra-coil': bite.warning.y,
  'hydra-warn-slam': slam.warning.y,
  'hydra-warn-sweep': sweep.warning.y,
  'hydra-sweep': sweep.warning.y,
};
/** Ticks of each half of her breath as she waits. */
const BREATH_TICKS = 24;

const spot = (key: string, name: 'wound' | 'eye'): Point => (HEAD_ANCHORS as unknown as Record<string, Record<string, Point>>)[key][name];

/** A hand of Kratos (or the point between both) from his feet, in one of his drawings. */
function hands(frame: string, which: 'both' | 'near'): Point {
  const { hand, farHand } = (KRATOS_ANCHORS as unknown as Record<string, { hand: Point; farHand: Point }>)[frame];
  const [x, y] = which === 'near' ? hand : [(hand[0] + farHand[0]) / 2, (hand[1] + farHand[1]) / 2];
  return [x - CONFIG.player.sprite.width / 2, y - CONFIG.player.sprite.height];
}

function headKey(hydra: Readonly<EntityState>, player: Readonly<EntityState> | undefined): string {
  if (hydra.aiState === 'hydra_defeat') return hydra.aiTicks < 26 ? 'hydra-struck' : 'hydra-dead';
  if (hydra.aiState === 'hydra_idle') return 'hydra-rear';
  if (hydra.aiState === 'hydra_stagger') return hydra.aiTicks < FALL_TICKS ? 'hydra-fall' : 'hydra-down';
  const t = player?.grabTicks ?? 0;
  const move = player?.finisherMove ?? 'leap';
  const { impact } = finisher.moves[move];
  switch (move) {
    case 'leap': return 'hydra-down';
    case 'plunge': return t >= impact && t < impact + JOLT_TICKS ? 'hydra-jolt' : 'hydra-down';
    case 'wrench':
      if (t < impact) return 'hydra-down';
      return t < impact + 8 ? 'hydra-jolt' : 'hydra-rear';
    // she pulls away until the chain brings her down
    case 'heave': return t < 4 ? 'hydra-down' : t < impact ? 'hydra-jolt' : 'hydra-bound';
    default: return 'hydra-bound';
  }
}

/** The drawing of each moment of the fight. */
function fightKey(hydra: Readonly<EntityState>): string {
  const hurt = hydra.hitstunTicks > 0;
  switch (hydra.aiState) {
    case 'hydra_rise': return 'hydra-rise';
    // the order of `ATTACKS` in the simulation
    case 'hydra_roar': return ['hydra-warn-bite', 'hydra-warn-slam', 'hydra-warn-sweep'][hydra.attackChain % 3];
    case 'hydra_bite': return 'hydra-bite';
    case 'hydra_coil': return 'hydra-coil';
    case 'hydra_slam': return hydra.aiTicks < slam.fallTicks ? 'hydra-slam' : 'hydra-stuck';
    case 'hydra_stuck': return 'hydra-stuck';
    case 'hydra_sweep': return 'hydra-sweep';
    case 'hydra_spent': return hurt ? 'hydra-hurt-low' : 'hydra-spent';
    case 'hydra_dazed': return hurt ? 'hydra-hurt-low' : 'hydra-dazed';
    default:
      if (hurt) return 'hydra-hurt';
      return Math.floor(hydra.aiTicks / BREATH_TICKS) % 2 === 0 ? 'hydra-idle' : 'hydra-idle-b';
  }
}

function fightStage(hydra: Readonly<EntityState>): HydraStage {
  const key = fightKey(hydra);
  const deckY = hydra.homeY ?? hydra.y;
  const x = hydra.x + (hydra.hitstunTicks % 2 === 1 ? 1 : 0);
  // only as she comes out of the sea is she lower than the deck
  const y = hydra.aiState === 'hydra_rise' ? hydra.y : Math.min(deckY, hydra.y - (REST[key] ?? 0));
  const warns = hydra.aiState === 'hydra_roar' || hydra.aiState === 'hydra_coil';
  const eye = spot(key, 'eye');
  return {
    fighting: true, glint: warns ? [x + eye[0], y + eye[1]] : null, head: { key, x, y }, kratos: null, blades: [], chain: null, bladesOff: 0, bolt: null,
  };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Where he is `t` (0..1) of the way through a jump. */
function jump(from: Point, to: Point, t: number, height: number): Point {
  return [mix(from[0], to[0], t), mix(from[1], to[1], t) - Math.sin(Math.PI * t) * height];
}

/** The stage of now, or `null` without her. `loose`: her finisher has just let go of her and she rears up. */
export function hydraStage(player: Readonly<EntityState> | undefined, hydra: Readonly<EntityState> | undefined, loose = false): HydraStage | null {
  if (!hydra) return null;
  const rearing = loose && hydra.aiState === 'hydra_idle' && hydra.aiTicks < returnTicks;
  if (!rearing && !['hydra_stagger', 'hydra_held', 'hydra_defeat'].includes(hydra.aiState)) return fightStage(hydra);

  const deckY = hydra.homeY ?? hydra.y;
  const dead = hydra.aiState === 'hydra_defeat';
  const key = headKey(hydra, player);
  const held = player?.grabPhase === 'hydra' && player.grabTargetId === hydra.id;
  const tugged = held && player.qteAction !== null && Math.floor(player.grabTicks / 3) % 2 === 1;
  const shaking = hydra.hitstunTicks > 0 && hydra.hitstunTicks % 2 === 1;
  const head = {
    key,
    x: hydra.x + (dead ? Math.max(0, hydra.y - deckY) * SLIDE : 0) + (tugged || shaking ? 1 : 0),
    y: dead ? deckY : hydra.y,
  };
  const stage: HydraStage = { fighting: false, glint: null, head, kratos: null, blades: [], chain: null, bladesOff: 0, bolt: null };
  const inSkull = (drawing: string, x: number, y: number): PlacedBlade => {
    const deg = PLANTED_DEG + (HEAD_ANCHORS as unknown as Record<string, { tilt: number }>)[drawing].tilt;
    const [dx, dy] = spot(drawing, 'wound');
    const out = HILT_PX - PLANTED_SUNK;
    return { x: x + dx - Math.cos((deg * Math.PI) / 180) * out, y: y + dy - Math.sin((deg * Math.PI) / 180) * out, deg, sunk: PLANTED_SUNK };
  };
  const hiltOf = ({ x, y, deg }: PlacedBlade): Point => [x - Math.cos((deg * Math.PI) / 180) * HILT_PX, y - Math.sin((deg * Math.PI) / 180) * HILT_PX];
  const planted = inSkull(key, head.x, head.y);
  /** On her head, where his hands reach the hilt. */
  const grip = hands('kratos-hydra-plunge', 'both');
  const seatOf = (blade: PlacedBlade): Point => [hiltOf(blade)[0] - grip[0], hiltOf(blade)[1] - grip[1]];
  const seat = seatOf(planted);
  // once he lets go both blades are on his back again
  if (!held || !player) return stage;

  const t = player.grabTicks;
  const move = player.finisherMove ?? 'leap';
  const { impact, ticks } = finisher.moves[move];
  const frame = kratosGrabFrameKey(player) ?? 'kratos-idle-00';
  const deck: Point = [hydra.x - finisher.deckPx, deckY];
  let feet: Point = deck;
  let standing = true;
  const flies = (from: Point, to: Point, k: number, height: number): void => {
    standing = k >= 1;
    feet = k >= 1 ? to : jump(from, to, Math.max(0, k), height);
  };
  if (move === 'leap') flies([player.finisherFromX ?? player.x, deckY], seat, t / impact, JUMP_HEIGHT);
  else if (move === 'plunge') feet = seat;
  else if (move === 'wrench') {
    // the head throws him up as it breaks loose, so the jump begins where he was standing on it
    const from = seatOf(inSkull('hydra-jolt', hydra.x, hydra.y));
    if (ridesHydra(player) || t < impact + WRENCH_HOLD) feet = seat;
    else flies(from, deck, (t - impact - WRENCH_HOLD) / (ticks - 6 - impact - WRENCH_HOLD), JUMP_HEIGHT);
  } else if (move === 'heave') flies(seat, deck, t / HEAVE_JUMP, JUMP_HEIGHT / 2);
  stage.kratos = { x: feet[0], y: feet[1], standing };

  const inHands = (deg: number, reach = 5): PlacedBlade => {
    const at = hands(frame, 'both');
    const rad = (deg * Math.PI) / 180;
    return { x: feet[0] + at[0] + Math.cos(rad) * reach, y: feet[1] + at[1] + Math.sin(rad) * reach, deg };
  };
  const nail = hands('kratos-hydra-nail', 'near');
  const nailed: PlacedBlade = { x: deck[0] + nail[0] + 2, y: deck[1] - 6, deg: 67.5 };

  if (move === 'leap' || (move === 'plunge' && t < 2)) return stage;
  stage.bladesOff = 1;
  if (move === 'plunge') stage.blades.push(t < impact ? inHands(67.5) : planted);
  else if (move === 'wrench') {
    if (t < impact) stage.blades.push(planted);
    else if (t < impact + WRENCH_HOLD) stage.blades.push(inHands(-67.5));
    else stage.bladesOff = 0;
  } else {
    stage.blades.push(planted);
    const hilt = hiltOf(planted);
    const nailedDown = move === 'call' || (move === 'nail' && t >= impact);
    const hold = hands(move === 'nail' && t >= 4 ? 'kratos-hydra-nail' : frame.startsWith('kratos-hydra') ? frame : 'kratos-hydra-haul-a', 'both');
    stage.chain = {
      from: nailedDown ? [nailed.x - 2, nailed.y - 5] : [feet[0] + hold[0], feet[1] + hold[1]],
      to: hilt,
      sag: move === 'heave' && t < HEAVE_JUMP ? 8 : move === 'heave' && t >= impact && t < impact + 6 ? 5 : 0,
    };
    if (move !== 'heave') {
      stage.bladesOff = 2;
      stage.blades.push(nailedDown ? nailed : inHands(67.5));
    }
    if (move === 'call') stage.bolt = { at: hilt, age: t - impact };
  }
  return stage;
}

/** Kratos as he is drawn: the one of the simulation, moved to where the stage has him. */
export function posedOnHydra(player: Readonly<EntityState>, stage: Readonly<HydraStage> | null): Readonly<EntityState> {
  if (!stage?.kratos) return player;
  const { x, y, standing } = stage.kratos;
  return { ...player, x: Math.round(x), y: Math.round(y), facing: 1, grounded: standing && Math.abs(y - player.y) < 1 };
}
