import KRATOS_ANCHORS from '../assets/kratos-anchors.json' with { type: 'json' };
import { CONFIG } from '../config';
import { ridesHydra } from '../sim/hydraFinisher';
import { hydraAnchors, hydraClip, hydraFrame } from '../sim/hydraPose';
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
  /** She is on her own: only she is on the stage. */
  fighting: boolean;
  /** The spark in her eye that announces a blow, or null. */
  glint: Point | null;
  /** Which of her drawings, and the point of the deck it is drawn from. */
  head: { frame: number; x: number; y: number };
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

const { finisher } = CONFIG.enemy.hydra;
/** The blade in her skull: how it leans when she is level, how much of it is inside, and from its middle to the hilt. */
const PLANTED_DEG = 67.5;
const PLANTED_SUNK = 4;
const HILT_PX = 7;
/** Ticks the wrenched blade is held high before he falls back with it, and of each jump down. */
const WRENCH_HOLD = 5;
const HEAVE_JUMP = 12;
const JUMP_HEIGHT = 34;
/** A hand of Kratos (or the point between both) from his feet, in one of his drawings. */
function hands(frame: string, which: 'both' | 'near'): Point {
  const { hand, farHand } = (KRATOS_ANCHORS as unknown as Record<string, { hand: Point; farHand: Point }>)[frame];
  const [x, y] = which === 'near' ? hand : [(hand[0] + farHand[0]) / 2, (hand[1] + farHand[1]) / 2];
  return [x - CONFIG.player.sprite.width / 2, y - CONFIG.player.sprite.height];
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Where he is `t` (0..1) of the way through a jump. */
function jump(from: Point, to: Point, t: number, height: number): Point {
  return [mix(from[0], to[0], t), mix(from[1], to[1], t) - Math.sin(Math.PI * t) * height];
}

/** What a blow of his pushes her back, in pixels, and how it wears off. */
const recoil = (hydra: Readonly<EntityState>): number => Math.min(4, Math.ceil(hydra.hitstunTicks / 2));

/** The stage of now, or `null` without her. */
export function hydraStage(player: Readonly<EntityState> | undefined, hydra: Readonly<EntityState> | undefined): HydraStage | null {
  if (!hydra) return null;
  const deckY = hydra.homeY ?? hydra.y;
  const frame = hydraFrame(hydraClip(hydra, player));
  const held = player?.grabPhase === 'hydra' && player.grabTargetId === hydra.id;
  const root = (hydra.homeX ?? hydra.x) + (hydra.shift ?? 0);
  const head = { frame, x: root + (held || hydra.isDead ? 0 : recoil(hydra)), y: deckY };
  const stage: HydraStage = { fighting: !held && !hydra.isDead, glint: null, head, kratos: null, blades: [], chain: null, bladesOff: 0, bolt: null };
  if (hydra.aiState === 'hydra_roar' || hydra.aiState === 'hydra_coil') {
    const { eye } = hydraAnchors(frame);
    stage.glint = [head.x + eye[0], head.y + eye[1]];
  }
  // once he lets go both blades are on his back again
  if (!held || !player) return stage;

  const inSkull = (drawing: number): PlacedBlade => {
    const { wound, tilt } = hydraAnchors(drawing);
    const deg = PLANTED_DEG + tilt;
    const out = HILT_PX - PLANTED_SUNK;
    return { x: head.x + wound[0] - Math.cos((deg * Math.PI) / 180) * out, y: head.y + wound[1] - Math.sin((deg * Math.PI) / 180) * out, deg, sunk: PLANTED_SUNK };
  };
  const hiltOf = ({ x, y, deg }: PlacedBlade): Point => [x - Math.cos((deg * Math.PI) / 180) * HILT_PX, y - Math.sin((deg * Math.PI) / 180) * HILT_PX];
  const planted = inSkull(frame);
  /** On her head, where his hands reach the hilt. */
  const grip = hands('kratos-hydra-plunge', 'both');
  const seatOf = (blade: PlacedBlade): Point => [hiltOf(blade)[0] - grip[0], hiltOf(blade)[1] - grip[1]];
  const seat = seatOf(planted);

  const t = player.grabTicks;
  const move = player.finisherMove ?? 'leap';
  const { impact, ticks } = finisher.moves[move];
  const pose = kratosGrabFrameKey(player) ?? 'kratos-idle-00';
  const deck: Point = [head.x - finisher.fallPx - finisher.deckPx, deckY];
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
    const from = seatOf(inSkull(hydraFrame({ clip: 'wrench', at: (impact + WRENCH_HOLD) / ticks })));
    if (ridesHydra(player) || t < impact + WRENCH_HOLD) feet = seat;
    else flies(from, deck, (t - impact - WRENCH_HOLD) / (ticks - 6 - impact - WRENCH_HOLD), JUMP_HEIGHT);
  } else if (move === 'heave') flies(seatOf(inSkull(hydraFrame({ clip: 'hauled', at: 0 }))), deck, t / HEAVE_JUMP, JUMP_HEIGHT / 2);
  stage.kratos = { x: feet[0], y: feet[1], standing };

  const inHands = (deg: number, reach = 5): PlacedBlade => {
    const at = hands(pose, 'both');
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
    const hold = hands(move === 'nail' && t >= 4 ? 'kratos-hydra-nail' : pose.startsWith('kratos-hydra') ? pose : 'kratos-hydra-haul-a', 'both');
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
