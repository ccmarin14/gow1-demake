import KRATOS_ANCHORS from '../assets/kratos-anchors.json' with { type: 'json' };
import { CONFIG } from '../config';
import { ridesHydra } from '../sim/hydraFinisher';
import { bodyAnchors, bodyBetween, bodyOf, type BodyPose } from '../sim/hydraBody';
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
  /** How her body is, the point of the deck it is drawn from, and how lit up she is by a blow (0..1), around where it landed. */
  head: { body: BodyPose; x: number; y: number; flash: number; flashAt?: Point };
  /** Kratos on her: where his feet are, and whether they are on something. */
  kratos: { x: number; y: number; standing: boolean } | null;
  /** The blade in his hands or in her skull, and the one nailed to the deck. */
  blades: PlacedBlade[];
  chain: { from: Point; to: Point; sag: number } | null;
  /** How many of the two blades are off his back. */
  bladesOff: 0 | 1 | 2;
  /** What the camera keeps in the middle while it is close, or `null` when it shows it all. */
  shot: Point | null;
  /** Ticks since the lightning came down on the blade (negative: how long until it does), or null. */
  bolt: { at: Point; age: number } | null;
}

const { finisher } = CONFIG.enemy.hydra;
/** The blade in her skull: how it leans when she is level, how much of it is inside, and from its middle to the hilt. */
const PLANTED_DEG = 67.5;
const PLANTED_SUNK = 4;
const HILT_PX = 7;
/** Ticks he crouches before the leap, and those the freed blade is still in his hands as he falls back. */
const CROUCH = 9;
const FREED_TICKS = 14;
const JUMP_HEIGHT = 42;
/** Ticks after the last blow until the camera opens. */
const OPEN_AFTER = { wrench: 1, call: 3 };
/** Where he stands as he hauls: she drags him along the deck, and he takes it back (tick, pixels). */
const DRAG: readonly Point[] = [[26, 0], [34, 2], [42, -5], [56, 11], [71, -9], [104, 0]];

/** A hand of Kratos (or the point between both) from his feet, in one of his drawings. */
function hands(frame: string, which: 'both' | 'near'): Point {
  const { hand, farHand } = (KRATOS_ANCHORS as unknown as Record<string, { hand: Point; farHand: Point }>)[frame];
  const [x, y] = which === 'near' ? hand : [(hand[0] + farHand[0]) / 2, (hand[1] + farHand[1]) / 2];
  return [x - CONFIG.player.sprite.width / 2, y - CONFIG.player.sprite.height];
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Where he is `t` (0..1) of the way through a jump. */
function jump(from: Point, to: Point, t: number, height: number): Point {
  return [mix(from[0], to[0], t), mix(from[1], to[1], t) - 4 * t * (1 - t) * height];
}

function dragAt(t: number): number {
  const i = DRAG.findIndex(([tick]) => tick > t);
  if (i < 0) return DRAG[DRAG.length - 1][1];
  if (i === 0) return DRAG[0][1];
  const k = (t - DRAG[i - 1][0]) / (DRAG[i][0] - DRAG[i - 1][0]);
  return mix(DRAG[i - 1][1], DRAG[i][1], k * k * (3 - 2 * k));
}

/** The blade in her skull, with its wound at (`x`, `y`) and the head leaning `tilt` degrees. */
function plantedAt(x: number, y: number, tilt: number): PlacedBlade {
  const deg = PLANTED_DEG + tilt;
  const out = HILT_PX - PLANTED_SUNK;
  return { x: x - Math.cos((deg * Math.PI) / 180) * out, y: y - Math.sin((deg * Math.PI) / 180) * out, deg, sunk: PLANTED_SUNK };
}

const hiltOf = ({ x, y, deg }: PlacedBlade): Point => [x - Math.cos((deg * Math.PI) / 180) * HILT_PX, y - Math.sin((deg * Math.PI) / 180) * HILT_PX];

/** On her head, where his hands reach the hilt. */
function seatOf(blade: PlacedBlade): Point {
  const grip = hands('kratos-hydra-plunge', 'both');
  const hilt = hiltOf(blade);
  return [hilt[0] - grip[0], hilt[1] - grip[1]];
}

/**
 * The stage of now, or `null` without her. `alpha`: how much of the way from the last tick to this one has gone by; in
 * slow motion there are several screens to a tick, and none of them is the same.
 */
export function hydraStage(player: Readonly<EntityState> | undefined, hydra: Readonly<EntityState> | undefined, alpha = 1): HydraStage | null {
  if (!hydra) return null;
  const [homeX, deckY] = [hydra.homeX ?? hydra.x, hydra.homeY ?? hydra.y];
  const its = bodyOf(hydra);
  const body = bodyBetween(its, alpha);
  const anchors = bodyAnchors(body);
  const held = player?.grabPhase === 'hydra' && player.grabTargetId === hydra.id;
  const stage: HydraStage = {
    fighting: !held && !hydra.isDead, glint: null, head: { body, x: homeX, y: deckY, flash: its.flash / CONFIG.enemy.hydra.flashTicks, flashAt: its.flashAt },
    kratos: null, blades: [], chain: null, bladesOff: 0, shot: null, bolt: null,
  };
  if (hydra.aiState === 'hydra_roar' || hydra.aiState === 'hydra_coil') stage.glint = [homeX + anchors.eye[0], deckY + anchors.eye[1]];
  // once he lets go both blades are on his back again
  if (!held || !player) return stage;

  const planted = plantedAt(homeX + anchors.wound[0], deckY + anchors.wound[1], anchors.tilt);
  const seat = seatOf(planted);
  const t = Math.max(0, player.grabTicks - 1 + alpha);
  const move = player.finisherMove ?? 'leap';
  const { impact } = finisher.moves[move];
  const pose = kratosGrabFrameKey(player) ?? 'kratos-idle-00';
  const deck: Point = [homeX - finisher.fallPx - finisher.deckPx, deckY];
  let feet: Point = deck;
  let standing = true;
  const flies = (from: Point, to: Point, k: number, height: number): void => {
    standing = k >= 1;
    feet = k >= 1 ? to : jump(from, to, Math.max(0, k), height);
  };
  if (move === 'leap') {
    if (t <= CROUCH) feet = [player.finisherFromX ?? player.x, deckY];
    else flies([player.finisherFromX ?? player.x, deckY], seat, (t - CROUCH) / (impact - CROUCH), JUMP_HEIGHT);
  } else if (move === 'plunge' || ridesHydra(player)) feet = seat;
  else if (move === 'wrench' || move === 'heave') {
    const { x, y, tilt } = player.finisherOff ?? { x: homeX + anchors.wound[0], y: deckY + anchors.wound[1], tilt: anchors.tilt };
    flies(seatOf(plantedAt(x, y, tilt)), deck, (t - finisher.off[move]) / finisher.fallTicks[move], move === 'wrench' ? JUMP_HEIGHT : JUMP_HEIGHT / 2);
    if (move === 'heave' && standing) feet = [deck[0] + dragAt(t), deckY];
  }
  stage.kratos = { x: feet[0], y: feet[1], standing };
  // on her head he is the middle of the picture; on the deck, the chain between the two of them. As the last blow has
  // landed it opens, and all of her is seen
  const over = (move === 'wrench' && t >= impact + OPEN_AFTER.wrench) || (move === 'call' && t >= impact + OPEN_AFTER.call);
  if (!over) stage.shot = ridesHydra(player) || move === 'leap' ? [seat[0] + 8, seat[1] - 26] : [deck[0] + 66, deckY - 50];

  const inHands = (deg: number, reach = 5): PlacedBlade => {
    const at = hands(pose, 'both');
    const rad = (deg * Math.PI) / 180;
    return { x: feet[0] + at[0] + Math.cos(rad) * reach, y: feet[1] + at[1] + Math.sin(rad) * reach, deg };
  };
  const nail = hands('kratos-hydra-nail', 'near');
  const nailed: PlacedBlade = { x: deck[0] + nail[0] + 2, y: deck[1] - 6, deg: 67.5 };
  /** Raised over his head it points back; as it comes down, at what it is going into. */
  const swung = (): number => (pose === 'kratos-hydra-windup' ? -115 : pose === 'kratos-hydra-raise' ? -60 : 67.5);

  if (move === 'leap' || (move === 'plunge' && t < 5)) return stage;
  stage.bladesOff = 1;
  if (move === 'plunge') stage.blades.push(player.grabTicks < impact ? inHands(swung()) : planted);
  else if (move === 'wrench') {
    if (player.grabTicks < impact) stage.blades.push(planted);
    else if (t < impact + FREED_TICKS) stage.blades.push(inHands(-67.5));
    else stage.bladesOff = 0;
  } else {
    stage.blades.push(planted);
    const hilt = hiltOf(planted);
    const nailedDown = move === 'call' || (move === 'nail' && player.grabTicks >= impact);
    const hold = hands(pose.startsWith('kratos-hydra') ? pose : 'kratos-hydra-haul-a', move === 'nail' ? 'near' : 'both');
    stage.chain = {
      from: nailedDown ? [nailed.x - 2, nailed.y - 5] : [feet[0] + hold[0], feet[1] + hold[1]],
      to: hilt,
      // loose until he has the deck under him, and for a moment as her head comes down
      sag: move === 'heave' ? Math.max(0, 9 - Math.max(0, t - 26) * 0.9) + (t >= impact ? Math.max(0, 6 - (t - impact) * 0.5) : 0) : 0,
    };
    if (move !== 'heave') {
      stage.bladesOff = 2;
      stage.blades.push(nailedDown ? nailed : inHands(swung()));
    }
    if (move === 'call') stage.bolt = { at: hilt, age: Math.floor(t - impact) };
  }
  return stage;
}

/** Kratos as he is drawn: the one of the simulation, moved to where the stage has him. */
export function posedOnHydra(player: Readonly<EntityState>, stage: Readonly<HydraStage> | null): Readonly<EntityState> {
  if (!stage?.kratos) return player;
  const { x, y, standing } = stage.kratos;
  return { ...player, x: Math.round(x), y: Math.round(y), facing: 1, grounded: standing && Math.abs(y - player.y) < 1 };
}
