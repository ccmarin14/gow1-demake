// Where Kratos and the grabbed soldier are drawn during a grab (BL-45).
// Pure functions (no Phaser) so `tests/grab-pose.test.ts` can check the contact between the two bodies
// tick by tick: the hand of Kratos must touch the soldier's neck, the soldier must hang off the floor, and
// the blade must land on the lying body. The simulation only says WHERE the two entities are; this module
// says how the two sprites sit against each other.
import KRATOS_ANCHORS from '../assets/kratos-anchors.json' with { type: 'json' };
import ARCHER_ANCHORS from '../assets/archer-anchors.json' with { type: 'json' };
import LEGIONNAIRE_ANCHORS from '../assets/legionnaire-anchors.json' with { type: 'json' };
import { CONFIG } from '../config';
import { airSwing } from '../sim/airGrab';
import { isLastStab, tossSide } from '../sim/grab';
import { kratosGrabFrameKey, stabOutFrom } from '../sim/kratosPose';
import { tossCircle } from '../sim/tossSpin';
import type { EntityState } from '../sim/types';

export { kratosGrabFrameKey };

const CANVAS_W = 64;
const CANVAS_H = 56;

type Point = readonly [number, number];
type AnchorTable = Record<string, Record<string, readonly number[]>>;
const KRATOS = KRATOS_ANCHORS as unknown as AnchorTable;
const LEGIONNAIRE = LEGIONNAIRE_ANCHORS as unknown as AnchorTable;
const ARCHER = ARCHER_ANCHORS as unknown as AnchorTable;

export interface VictimPose {
  /** Sprite origin (bottom center), world px. */
  x: number;
  y: number;
  textureKey: string;
  flipX: boolean;
  /** Draw order against Kratos (depth 0): in front while held, behind once he lies under Kratos' knee. */
  depth: number;
}

const DEPTH_FRONT = 1;
/** Held by the throat: just behind Kratos (depth 0), so his hand and his punching arm are drawn over the soldier. */
const DEPTH_BEHIND_HAND = -0.01;
const DEPTH_LYING = -0.02;

/** Frames the soldier may use while Kratos holds or hits him: always off his feet (check C3). */
export const HELD_FRAMES = ['legionnaire-held-00', 'legionnaire-held-01'] as const;
/** The hand grips the near side of the throat, so his neck anchor sits this far beyond Kratos' hand (px). */
const GRIP_PX = 4;
/** Pixels the soldier is pushed back by each punch (ticks `punchHitFrom..punchHitTo` of the pummel). */
const PUNCH_RECOIL_PX = 3;
const PUNCH_HIT_FROM = 4;
const PUNCH_HIT_TO = 8;
/** Hold with no choice: the soldier starts to struggle after this many ticks, and faster in the last ones. */
const STRUGGLE_FROM = 30;
const STRUGGLE_FAST_LAST = 30;
/** The deck slam: the lift from the hanging place to the overhead one starts here and takes this many ticks. */
const SLAM_LIFT_FROM = 4;
const SLAM_LIFT_TICKS = 5;
/** The Toss: the soldier follows Kratos' hand over this many ticks after Kratos changes pose. */
const TOSS_FOLLOW_TICKS = 4;
/** The spin of the Toss, as the soldier's waist relative to Kratos' feet (px): height at both ends of the turn... */
const SPIN_Y = -30;
/** ...and the circle seen from the side: how much lower he passes in front of Kratos, and how much higher behind him. */
const SPIN_NEAR_PX = 8;
const SPIN_FAR_PX = 12;
/** Control point of the heave over Kratos' head (the curve passes about 65 px over the deck). */
const SPIN_OVER: Point = [4, -98];
/** Fraction of the heave over which the soldier still hangs bent on the blade; then he stretches out. */
const SPIN_BENT = 0.35;
/** The soldier is lifted from standing to hanging over this many ticks after Kratos arrives in the lunge. */
const LIFT_TICKS = 3;
/** A soldier killed by a punch falls from Kratos' hand to the deck over this many ticks. */
const PUNCH_FALL_TICKS = 6;
/** Ticks the soldier takes to wrench himself out of the hold (Break Free). */
const BREAK_FREE_TICKS = 4;
/** Floor stabs: the blade is raised (stab-up) over this many ticks. */
const FLOOR_RAISE_TICKS = 2;
/** The blade over Kratos' head before the killing stab goes higher than before the others (degrees, -90 = straight up). */
const BLADE_UP = -70;
const BLADE_UP_LAST = -95;

/** World position of a Kratos anchor (`hand`, `farHand`...) for his current frame, or null if the frame has none. */
export function kratosAnchorWorld(player: Readonly<EntityState>, frameKey: string, anchor: string): Point | null {
  const a = KRATOS[frameKey]?.[anchor];
  if (!a) return null;
  const f = player.facing === -1 ? -1 : 1;
  return [player.x + f * (a[0] - CANVAS_W / 2), player.y + (a[1] - CANVAS_H)];
}

/** World position of an anchor of the soldier's frame when his sprite origin sits at `pose`. */
export function victimAnchorWorld(pose: VictimPose, anchor: string): Point | null {
  const a = fromFeet(pose.textureKey, anchor);
  if (!a) return null;
  return [pose.x + (pose.flipX ? -a[0] : a[0]), pose.y + a[1]];
}

/** An anchor of a frame of either enemy, from the origin of its sprite (px, unmirrored). */
function fromFeet(textureKey: string, anchor: string): Point | null {
  const own = ARCHER[textureKey]?.[anchor];
  if (own) return [own[0], own[1]];
  const a = LEGIONNAIRE[textureKey]?.[anchor];
  return a ? [a[0] - CANVAS_W / 2, a[1] - CANVAS_H] : null;
}

/** The archer's drawings for the soldier's that have another name; held, flipped and tumbling have the same. */
const ARCHER_OWN: Record<string, string> = {
  'legionnaire-hitstun-00': 'archer-hit-00',
  'legionnaire-hitstun-01': 'archer-hit-01',
  'legionnaire-death-01': 'archer-death-03',
  'legionnaire-death-02': 'archer-death-05',
};

/** The frame `enemy` wears where a soldier would wear `textureKey`. */
export function ownFrame(enemy: Readonly<EntityState>, textureKey: string): string {
  if (enemy.kind !== 'archer') return textureKey;
  return ARCHER_OWN[textureKey] ?? textureKey.replace('legionnaire-', 'archer-');
}

/** Column of the lying body where the Rip tears it: at the waist. */
export function splitColumn(textureKey: string): number {
  return Math.round((fromFeet(textureKey, 'pelvis')?.[0] ?? 0) + CANVAS_W / 2 - 2);
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * Math.min(1, Math.max(0, k));

/**
 * Angle of the blade in Kratos' hand during the floor stabs (degrees, 90 = pointing down, -70 = raised high ahead):
 * it comes up between stabs, swings and goes in, and is pulled out. The hands only travel ~13 px, so the blade
 * makes the movement readable.
 */
export function grabBladeAngle(player: Readonly<EntityState>): number {
  const t = player.grabTicks;
  const { stabImpactTick } = CONFIG.player.grab.chain;
  const up = isLastStab(player) ? BLADE_UP_LAST : BLADE_UP;
  const down = 90;
  const out = 30;
  if (player.grabPhase === 'throw') {
    // the Toss blade: raised over his head, swung down and in at the stab tick, held there until he is let go
    const { raiseFrom, stabTick } = CONFIG.player.grab.toss;
    return t < stabTick ? lerp(up, 25, (t - raiseFrom) / Math.max(1, stabTick - raiseFrom)) : 25;
  }
  if (player.grabPhase === 'airgrab') {
    // the same thrust in the air: raised behind his head, then down into the chest
    const { reachTicks, stabTick } = CONFIG.player.grab.air;
    return t < stabTick ? lerp(up, 20, (t - reachTicks) / (stabTick - reachTicks)) : 52;
  }
  if (player.grabPhase === 'floorhold') return lerp(out, up, t / FLOOR_RAISE_TICKS);
  if (player.grabPhase === 'stab') {
    // the swing: one tick halfway down, then in
    if (t < stabImpactTick) return lerp(up, 20, t / stabImpactTick);
    const outFrom = stabOutFrom(player);
    if (t < outFrom) return down;
    // ripped out and already on its way up
    return lerp(60, out, t - outFrom);
  }
  return down;
}

/**
 * Point of the blade Kratos holds in the stabs (inverted grip), world px: `along` = 1 is the tip, 0.5 the middle.
 * `deg` is the angle of the blade (90 = straight down, facing right).
 */
export function grabBladePoint(player: Readonly<EntityState>, frameKey: string, deg = 90, along = 1): Point {
  const a = KRATOS[frameKey]?.hand;
  const f = player.facing === -1 ? -1 : 1;
  const hand: Point = a ? [a[0] - CANVAS_W / 2, a[1] - CANVAS_H] : [8, -18];
  const rad = (deg * Math.PI) / 180;
  const length = CONFIG.presentation.strikeArt.bladeSize.w * along;
  return [player.x + f * (hand[0] + Math.cos(rad) * length), player.y + hand[1] + Math.sin(rad) * length];
}

/**
 * Pose of the grabbed soldier, or null when `enemy` is not the victim of `player`'s grab.
 * Held, punched and tossed: his neck sits in Kratos' far hand. In the floor phases he lies under Kratos.
 */
export function victimPose(player: Readonly<EntityState>, enemy: Readonly<EntityState>): VictimPose | null {
  const pose = soldierPose(player, enemy);
  if (!pose || enemy.kind !== 'archer') return pose;
  // An archer is held as a soldier is, in his own body: by the neck while he hangs, by the waist while he is carried
  const own = { ...pose, textureKey: ownFrame(enemy, pose.textureKey) };
  const anchor = pose.textureKey.includes('-held-') ? 'neck' : pose.textureKey.includes('-flip-') ? 'pelvis' : null;
  const at = anchor && victimAnchorWorld(pose, anchor);
  const his = anchor && victimAnchorWorld(own, anchor);
  return at && his ? { ...own, x: own.x + at[0] - his[0], y: own.y + at[1] - his[1] } : own;
}

function soldierPose(player: Readonly<EntityState>, enemy: Readonly<EntityState>): VictimPose | null {
  if (player.grabTargetId !== enemy.id || player.grabPhase === 'none') return null;
  const t = player.grabTicks;
  const f = player.facing === -1 ? -1 : 1;
  // The soldier always faces Kratos while he is held
  const flipX = f === 1;
  const grab = CONFIG.player.grab;

  switch (player.grabPhase) {
    case 'hold':
    case 'finisher_qte':
    case 'pummel': {
      const punched = player.grabPhase === 'pummel' && t >= PUNCH_HIT_FROM && t <= PUNCH_HIT_TO;
      // The punch killed him: he lets go of nothing, he falls from Kratos' hand to the deck and stays lying
      // (it used to hold him hanging for the rest of the punch and then jump to lying)
      if (player.grabPhase === 'pummel' && enemy.isDead && t > PUNCH_HIT_FROM) {
        const hung = attachedToHand(player, enemy, HELD_FRAMES[1], flipX, [GRIP_PX + PUNCH_RECOIL_PX, 0]);
        const k = Math.min(1, (t - PUNCH_HIT_FROM) / PUNCH_FALL_TICKS);
        return {
          x: hung.x + (enemy.x - hung.x) * k,
          y: hung.y + (player.y - hung.y) * k,
          textureKey: k < 1 ? 'legionnaire-death-01' : 'legionnaire-death-02',
          flipX: enemy.facing === -1,
          depth: k < 1 ? DEPTH_FRONT : DEPTH_LYING,
        };
      }
      // Nobody chose anything for a while: he struggles (bends and straightens, faster as he is about to break free)
      // instead of hanging still for two seconds
      const waiting = player.grabPhase === 'hold' && t >= STRUGGLE_FROM;
      const period = t >= grab.holdTicks - STRUGGLE_FAST_LAST ? 3 : 6;
      const bent = waiting && Math.floor(t / period) % 2 === 1;
      const textureKey = punched || bent ? HELD_FRAMES[1] : HELD_FRAMES[0];
      const shake = waiting ? (t % 2 === 0 ? 1 : -1) : 0;
      const hung = attachedToHand(player, enemy, textureKey, flipX, punched ? [GRIP_PX + PUNCH_RECOIL_PX, t % 2 === 0 ? 1 : -1] : [GRIP_PX + shake, 0]);
      // On the first grab he is lifted from standing to hanging over a few ticks instead of in one
      const lift = (player.grabPummelCount ?? 0) === 0 && player.grabPhase !== 'pummel' ? Math.min(1, (player.grabLiftTicks ?? 0) / LIFT_TICKS) : 1;
      if (lift < 1 && kratosGrabFrameKey(player) !== 'kratos-grab-lunge') {
        return {
          x: enemy.x + (hung.x - enemy.x) * lift,
          y: enemy.y + (hung.y - enemy.y) * lift,
          textureKey: lift < 0.5 ? 'legionnaire-hitstun-00' : hung.textureKey,
          flipX,
          depth: DEPTH_FRONT,
        };
      }
      return hung;
    }
    case 'throw': {
      // Toss: his neck stays in Kratos' far hand while he is held at the side and stabbed; then he is swung round
      // Kratos by the waist at the end of the chains, and once let go he flies on his own, tumbling
      // (the tick of the release itself is frozen by the hitstop with him still on the chains)
      if (t > grab.toss.releaseTick || (t === grab.toss.releaseTick && enemy.aiState !== 'grabbed')) {
        // on the deck again he is drawn like any fallen soldier, not standing on his head in the last tumble frame
        if (enemy.grounded) return null;
        return { x: enemy.x, y: enemy.y, textureKey: soldierTumble(enemy), flipX: enemy.vx < 0, depth: DEPTH_FRONT };
      }
      const textureKey = t < grab.toss.raiseFrom ? HELD_FRAMES[0] : HELD_FRAMES[1];
      if (t >= grab.toss.liftFrom) {
        const { waist, stretched } = spinAt(t);
        const key = stretched ? 'legionnaire-flip-00' : HELD_FRAMES[1];
        const letGoRight = tossSide(player) === 1;
        // stretched out by the swing his head points away from Kratos; bent on the blade he still faces him
        const flip = stretched ? waist[0] >= 0 === letGoRight : letGoRight;
        const at = placeByAnchor('pelvis', tossHookWorld(player, t), key, flip);
        return { ...at, depth: tossBehindKratos(player) ? DEPTH_BEHIND_HAND : DEPTH_FRONT };
      }
      const pose = followingHand(player, enemy, textureKey, flipX);
      // a bent soldier stands at Kratos' side: never below the floor
      return { ...pose, y: Math.min(pose.y, player.y), depth: t >= grab.toss.stabTick ? DEPTH_FRONT : pose.depth };
    }
    case 'airgrab':
      return airGrabPose(player, enemy, flipX);
    case 'break': {
      // Rip: lifted overhead, pulled to the chest and stretched across both hands; at `ripTick` he is torn in two
      // (the halves are drawn by RipHalves, the body is hidden by `ripped`)
      if (t >= grab.ripTick) return null;
      const carried = carriedAcrossHands(player, enemy, flipX, 'legionnaire-flip-00');
      const tremble = ripTremble(t);
      return { ...carried, x: carried.x + tremble[0], y: carried.y + tremble[1] };
    }
    case 'floorhold':
    case 'stab': {
      // Lying under Kratos; he jolts (2 px up, a small shake) when the blade goes in (ticks 4..8 of the stab)
      const impact = grab.chain.stabImpactTick;
      const jolt = player.grabPhase === 'stab' && t >= impact && t < stabOutFrom(player) + 1;
      return {
        x: enemy.x + (jolt ? (t % 2 === 0 ? 1 : -1) : 0),
        y: player.y - (jolt ? 2 : 0),
        textureKey: 'legionnaire-death-02',
        flipX: enemy.facing === -1,
        depth: DEPTH_LYING,
      };
    }
    case 'recovery': {
      // The chain killed him: he stays lying while Kratos gets up (the body used to reappear standing or jump)
      if (enemy.isDead) {
        return { x: enemy.x, y: player.y, textureKey: 'legionnaire-death-02', flipX: enemy.facing === -1, depth: DEPTH_LYING };
      }
      // Break Free: he wrenches himself out of the hold and drops from Kratos' hand over a few ticks
      const hung = attachedToHand(player, enemy, HELD_FRAMES[1], flipX, [GRIP_PX, 0], 'kratos-grab-hold');
      const k = Math.min(1, (t + 1) / BREAK_FREE_TICKS);
      if (k >= 1) return null;
      return {
        x: hung.x + (enemy.x - hung.x) * k,
        y: Math.min(hung.y + (enemy.y - hung.y) * k, enemy.y),
        textureKey: HELD_FRAMES[1],
        flipX,
        depth: DEPTH_FRONT,
      };
    }
    case 'slam':
    case 'finisher_slam': {
      // Deck slam: lifted overhead across both hands (a body lying along the arms), he dives head first, then he
      // lands. Audit: it used to be a 10-tick jump from his side to the floor.
      const impact = grab.slamImpactTick;
      if (t >= impact) {
        return {
          x: enemy.x,
          y: player.y,
          textureKey: t < impact + 8 ? 'legionnaire-death-01' : 'legionnaire-death-02',
          flipX: enemy.facing === -1,
          depth: DEPTH_LYING,
        };
      }
      if (t < impact - 5) return carriedAcrossHands(player, enemy, flipX, 'legionnaire-flip-00');
      // The dive: from his place across the hands to the deck, first diagonal then nearly vertical, head first
      const over = carriedAcrossHands(player, enemy, flipX, 'legionnaire-flip-01');
      const k = Math.min(1, (t - (impact - 5) + 1) / 6);
      return {
        x: over.x + (enemy.x - over.x) * k,
        y: over.y + (player.y - over.y) * k,
        textureKey: t < impact - 2 ? 'legionnaire-flip-01' : 'legionnaire-flip-02',
        flipX,
        depth: DEPTH_BEHIND_HAND,
      };
    }
    default:
      return null;
  }
}

/**
 * Where the blow of a grab lands on the soldier's body, world px, for the blood and the dust: the chest on a
 * punch, the belly when the Toss blade goes in, the blade tip on a floor stab. Null if the pose has no anchors.
 */
export function grabImpactPoint(
  player: Readonly<EntityState>,
  victim: Readonly<EntityState>,
  kind: 'punch' | 'toss-stab' | 'floor-stab' | 'slam',
): Point | null {
  if (kind === 'floor-stab') {
    const frameKey = kratosGrabFrameKey(player);
    return frameKey ? grabBladePoint(player, frameKey, 90, 1) : null;
  }
  if (kind === 'slam') {
    // where the body lands: the middle of the lying soldier (his body spans columns 0 to 44 of his frame)
    const f = victim.facing === -1 ? -1 : 1;
    return [victim.x + f * (22 - CANVAS_W / 2), player.y - 4];
  }
  const pose = victimPose(player, victim);
  if (!pose) return null;
  const neck = victimAnchorWorld(pose, 'neck');
  const pelvis = victimAnchorWorld(pose, 'pelvis');
  if (!neck || !pelvis) return null;
  const at = kind === 'punch' ? 0.4 : 0.9;
  return [neck[0] + (pelvis[0] - neck[0]) * at, neck[1] + (pelvis[1] - neck[1]) * at];
}

/**
 * The tension of the Rip (game feel: the original builds it for ~34 ticks before the tear): held at the chest the
 * soldier jerks every 4 ticks, stretched every 2 and in the last 4 ticks every tick, also up and down. Px offset.
 */
export function ripTremble(t: number): Point {
  const { ripTick, ripStretchTicks } = CONFIG.player.grab;
  if (t < 16 || t >= ripTick) return [0, 0];
  const stretched = t >= ripTick - ripStretchTicks;
  const last = t >= ripTick - 4;
  const period = last ? 1 : stretched ? 2 : 4;
  const side = Math.floor(t / period) % 2 === 0 ? 1 : -1;
  return [side, last ? -side : 0];
}

/** True from the tick the Rip tears the soldier: his body is not drawn any more (the two halves are). */
export function victimTorn(player: Readonly<EntityState> | null | undefined, enemy: Readonly<EntityState>): boolean {
  if (enemy.ripped) return true;
  // The tear tick is frozen by the hitstop before the simulation marks him `ripped`: he must already be hidden
  // (the body used to be drawn standing above Kratos' head for the 6 frozen frames)
  return Boolean(player && player.grabTargetId === enemy.id && player.grabPhase === 'break' && player.grabTicks >= CONFIG.player.grab.ripTick);
}

/** Frame of the thrown soldier tumbling: a quarter turn every 5 ticks. */
export function tumbleFrame(enemy: Readonly<EntityState>): string {
  return ownFrame(enemy, soldierTumble(enemy));
}

function soldierTumble(enemy: Readonly<EntityState>): string {
  return `legionnaire-tumble-0${Math.floor(enemy.aiTicks / 5) % 4}`;
}

/**
 * The soldier carried lying across both Kratos' hands (the slam and the Rip): he first goes from where he hangs to
 * the overhead place over a few ticks, then his pelvis stays at the middle between the hands.
 */
function carriedAcrossHands(player: Readonly<EntityState>, enemy: Readonly<EntityState>, flipX: boolean, flipKey: string): VictimPose {
  const t = player.grabTicks;
  const held = attachedToHand(player, enemy, HELD_FRAMES[0], flipX, [GRIP_PX, 0]);
  if (t < SLAM_LIFT_FROM) return held;
  const frameKey = kratosGrabFrameKey(player);
  const over = frameKey ? attachedByPelvis(player, frameKey, flipKey, flipX) : null;
  if (!over) return held;
  const k = Math.min(1, (t - SLAM_LIFT_FROM) / SLAM_LIFT_TICKS);
  return {
    x: held.x + (over.x - held.x) * k,
    y: held.y + (over.y - held.y) * k,
    textureKey: k < 1 ? held.textureKey : over.textureKey,
    flipX,
    depth: DEPTH_BEHIND_HAND,
  };
}

/** Where the soldier is drawn the tick before the Rip tears him: the halves start there. */
export function ripHalvesOrigin(player: Readonly<EntityState>, enemy: Readonly<EntityState>): VictimPose | null {
  return victimPose({ ...player, grabTicks: CONFIG.player.grab.ripTick - 1 }, enemy);
}

/** Lays the soldier across Kratos' two hands: his pelvis sits at the middle between them (the slam carry). */
function attachedByPelvis(player: Readonly<EntityState>, frameKey: string, textureKey: string, flipX: boolean): VictimPose | null {
  const near = kratosAnchorWorld(player, frameKey, 'hand');
  const far = kratosAnchorWorld(player, frameKey, 'farHand');
  const pelvis = LEGIONNAIRE[textureKey]?.pelvis;
  if (!near || !far || !pelvis) return null;
  const vf = flipX ? -1 : 1;
  const middle: Point = [(near[0] + far[0]) / 2, (near[1] + far[1]) / 2];
  return {
    x: middle[0] - vf * (pelvis[0] - CANVAS_W / 2),
    y: middle[1] - (pelvis[1] - CANVAS_H),
    textureKey,
    flipX,
    depth: DEPTH_BEHIND_HAND,
  };
}

/** Hangs the soldier by the neck from Kratos' far hand. */
function attachedToHand(
  player: Readonly<EntityState>,
  enemy: Readonly<EntityState>,
  textureKey: string,
  flipX: boolean,
  offset: Point,
  frameOverride?: string | null,
): VictimPose {
  const pose: VictimPose = { x: enemy.x, y: enemy.y, textureKey, flipX, depth: DEPTH_BEHIND_HAND };
  const frameKey = frameOverride ?? kratosGrabFrameKey(player);
  // While Kratos lunges for the neck the soldier is not lifted yet: he stands where the simulation has him
  if (frameKey === 'kratos-grab-lunge') return { ...pose, textureKey: 'legionnaire-hitstun-00' };
  const hand = frameKey ? kratosAnchorWorld(player, frameKey, 'farHand') : null;
  const neck = LEGIONNAIRE[textureKey]?.neck;
  if (!hand || !neck) return pose;
  const f = player.facing === -1 ? -1 : 1;
  const vf = flipX ? -1 : 1;
  const x = hand[0] + f * offset[0] - vf * (neck[0] - CANVAS_W / 2);
  const y = hand[1] + offset[1] - (neck[1] - CANVAS_H);
  return { x, y, textureKey, flipX, depth: DEPTH_BEHIND_HAND };
}

/** By the neck from Kratos' hand; when he changes pose it jumps, and the soldier follows it over the next ticks. */
function followingHand(player: Readonly<EntityState>, enemy: Readonly<EntityState>, textureKey: string, flipX: boolean): VictimPose {
  const t = player.grabTicks;
  const pose = attachedToHand(player, enemy, textureKey, flipX, [GRIP_PX, 0]);
  const frameAt = (tick: number): string | null => kratosGrabFrameKey({ ...player, grabTicks: tick });
  const frame = frameAt(t);
  let since = 0;
  while (since < TOSS_FOLLOW_TICKS - 1 && t - since - 1 >= 0 && frameAt(t - since - 1) === frame) since += 1;
  if (since >= TOSS_FOLLOW_TICKS - 1 || t - since - 1 < 0) return pose;
  const before = attachedToHand(player, enemy, textureKey, flipX, [GRIP_PX, 0], frameAt(t - since - 1));
  const k = (since + 1) / TOSS_FOLLOW_TICKS;
  return { ...pose, x: before.x + (pose.x - before.x) * k, y: before.y + (pose.y - before.y) * k };
}

/** The soldier punched down out of the air: head first, the way he left Kratos' fist. */
const DRIVEN_KEY = 'legionnaire-flip-01';

/** What he shows until he is lying on the deck for good: head first, and stretched out once he has bounced. */
export function drivenKey(enemy: Readonly<EntityState>): string {
  return enemy.drivenDown === 'bounced' ? 'legionnaire-flip-00' : DRIVEN_KEY;
}

/** The air grab: from where he was to the hand, bent over the blade, stretched on the chains, and down off the fist. */
function airGrabPose(player: Readonly<EntityState>, enemy: Readonly<EntityState>, flipX: boolean): VictimPose | null {
  const { reachTicks, stabTick, swingTick, punchTick } = CONFIG.player.grab.air;
  const t = player.grabTicks;
  // (let go he falls on his own: the simulation has him)
  if (enemy.aiState !== 'grabbed') return null;
  if (t < reachTicks) {
    const hung = attachedToHand(player, enemy, HELD_FRAMES[0], flipX, [GRIP_PX, 0]);
    const k = t / reachTicks;
    return {
      ...hung,
      x: enemy.x + (hung.x - enemy.x) * k,
      y: enemy.y + (hung.y - enemy.y) * k,
      textureKey: k < 0.5 ? (enemy.y < player.y ? 'legionnaire-juggle-01' : HELD_FRAMES[1]) : HELD_FRAMES[0],
      depth: DEPTH_FRONT,
    };
  }
  if (t < swingTick) {
    const pose = followingHand(player, enemy, t < stabTick ? HELD_FRAMES[0] : HELD_FRAMES[1], flipX);
    return { ...pose, depth: t < stabTick ? pose.depth : DEPTH_FRONT };
  }
  const k = (t - swingTick) / (punchTick - swingTick);
  const key = k < AIR_BENT ? HELD_FRAMES[1] : k < AIR_TURN ? 'legionnaire-flip-00' : DRIVEN_KEY;
  return { ...placeByAnchor('pelvis', airHookWorld(player, t), key, flipX), depth: DEPTH_FRONT };
}

/** Fractions of the swing: until here he is still bent over the blade, and from here he comes back head down. */
const AIR_BENT = 0.12;
const AIR_TURN = 0.8;

/** The soldier's waist in the air swing, where the blades are stuck and the chains end (world px). */
export function airHookWorld(player: Readonly<EntityState>, t: number): Point {
  const { swingTick, punchTick } = CONFIG.player.grab.air;
  const f = player.facing === -1 ? -1 : 1;
  const waistOf = (pose: VictimPose): Point => victimAnchorWorld(pose, 'pelvis') ?? [pose.x, pose.y];
  const held = { x: 0, y: 0, textureKey: HELD_FRAMES[1], flipX: f === 1, depth: 0 };
  const neck = victimAnchorWorld(held, 'neck') ?? [0, 0];
  const waist = waistOf(held);
  const hand = kratosAnchorWorld(player, 'kratos-airtri-c', 'farHand') ?? [player.x, player.y];
  const from: Point = [hand[0] + f * GRIP_PX + waist[0] - neck[0], hand[1] + waist[1] - neck[1]];
  // he comes back to where the simulation lets him go, already head down
  const to = waistOf({ ...held, x: player.x + f * CONFIG.player.grab.air.holdPx, y: player.y, textureKey: DRIVEN_KEY });
  const k = smoothstep((t - swingTick) / (punchTick - swingTick));
  const swing = airSwing(t);
  return [from[0] + (to[0] - from[0]) * k + f * swing.x, from[1] + (to[1] - from[1]) * k + swing.y];
}

/** True while the soldier is on the chains of the air grab. */
export function onAirChains(player: Readonly<EntityState>): boolean {
  const { swingTick, punchTick } = CONFIG.player.grab.air;
  return player.grabPhase === 'airgrab' && player.grabTicks >= swingTick && player.grabTicks < punchTick;
}

const smoothstep = (k: number): number => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

interface SpinPoint {
  /** The soldier's waist relative to Kratos' feet, as if he were let go to the right (px). */
  waist: Point;
  /** False while he still hangs bent on the blade at the start of the heave. */
  stretched: boolean;
}

/** Where the soldier's waist is at the end of the stab, in the place Kratos holds him (px, facing right). */
function spinStart(): Point {
  const hand = KRATOS['kratos-grab-toss-stab']?.farHand ?? [CANVAS_W / 2, 20];
  const soldier = LEGIONNAIRE[HELD_FRAMES[1]];
  // he faces Kratos, so his sprite is mirrored
  const y = hand[1] - CANVAS_H - (soldier.neck[1] - CANVAS_H);
  return [hand[0] - CANVAS_W / 2 + GRIP_PX + soldier.neck[0] - soldier.pelvis[0], Math.min(0, y) + soldier.pelvis[1] - CANVAS_H];
}

/**
 * The spin of the Toss at tick `t` (fractions allowed, for the fire). First the heave over Kratos' head to the end of
 * the chains behind him; then a circle seen from the side: round in front of Kratos (lower), back behind him (higher)
 * and the whip in front again, which stops where he is let go instead of at the end of the turn.
 */
function spinAt(t: number): SpinPoint {
  const { liftFrom, turnTicks, swingRadiusPx } = CONFIG.player.grab.toss;
  const behind = turnTicks[0];
  if (t < behind) {
    const k = Math.max(0, (t - liftFrom + 1) / (behind - liftFrom + 1));
    return { waist: bezier(spinStart(), SPIN_OVER, [-swingRadiusPx, SPIN_Y], smoothstep(k)), stretched: k > SPIN_BENT };
  }
  const { x, near } = tossCircle(t) ?? { x: -swingRadiusPx, near: 0 };
  return { waist: [x, SPIN_Y + near * (near > 0 ? SPIN_NEAR_PX : SPIN_FAR_PX)], stretched: true };
}

/** The soldier's waist at tick `t` of the spin, where the blades are stuck and the chains end (world px). */
export function tossHookWorld(player: Readonly<EntityState>, t: number): Point {
  const [x, y] = spinAt(t).waist;
  return [player.x + tossSide(player) * x, player.y + y];
}

/** True while the soldier passes behind Kratos: he, the chains and the fire are drawn under him. */
export function tossBehindKratos(player: Readonly<EntityState>): boolean {
  const [, ahead, behindAgain] = CONFIG.player.grab.toss.turnTicks;
  return player.grabPhase === 'throw' && player.grabTicks > ahead && player.grabTicks < behindAgain;
}

/** Ticks of the spin the fire behind the soldier lasts. */
const SPIN_FIRE_TICKS = 5;

/**
 * The path the soldier has just been swung along, for the fire (px from Kratos' feet, as if let go to the right, oldest
 * first). It never runs past the end of a half turn, where it would fold over itself. Empty out of the spin.
 */
export function tossFirePath(player: Readonly<EntityState>, samples = 24): Point[] {
  const { liftFrom, turnTicks, releaseTick } = CONFIG.player.grab.toss;
  const t = Math.min(player.grabTicks, releaseTick);
  if (player.grabPhase !== 'throw' || t <= liftFrom) return [];
  const legFrom = [...turnTicks].reverse().find((end) => end < t) ?? liftFrom;
  const from = Math.max(legFrom, t - SPIN_FIRE_TICKS);
  return Array.from({ length: samples + 1 }, (_, i) => spinAt(from + ((t - from) * i) / samples).waist);
}

function bezier(a: Point, b: Point, c: Point, s: number): Point {
  const u = 1 - s;
  return [u * u * a[0] + 2 * s * u * b[0] + s * s * c[0], u * u * a[1] + 2 * s * u * b[1] + s * s * c[1]];
}

/** Places the soldier's sprite so that `anchor` sits at `at` (world px). */
function placeByAnchor(anchor: string, at: Point, textureKey: string, flipX: boolean): VictimPose {
  const a = LEGIONNAIRE[textureKey]?.[anchor] ?? [CANVAS_W / 2, 20];
  const vf = flipX ? -1 : 1;
  return { x: at[0] - vf * (a[0] - CANVAS_W / 2), y: at[1] - (a[1] - CANVAS_H), textureKey, flipX, depth: DEPTH_BEHIND_HAND };
}

/**
 * The two chains of the Toss as one whip (user: "se ven las dos cadenas como separadas"): both hands hold them
 * together (they leave from between the hands, the second 1 px under the first) and both end on one hook on the
 * soldier. `reel` (0..1) pulls the ends back to the hands. Returns [start, end] per chain, world px.
 */
export function tossChainLines(player: Readonly<EntityState>, frameKey: string, hook: Point, reel = 0): Array<[Point, Point]> {
  const near = kratosAnchorWorld(player, frameKey, 'hand');
  const far = kratosAnchorWorld(player, frameKey, 'farHand');
  if (!near || !far) return [];
  const grip: Point = [(near[0] + far[0]) / 2, (near[1] + far[1]) / 2];
  return [0, 1].map((i): [Point, Point] => [
    [grip[0], grip[1] + i],
    [hook[0] + (grip[0] - hook[0]) * reel, hook[1] + i + (grip[1] - hook[1]) * reel],
  ]);
}
