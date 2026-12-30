import { CONFIG, ROLL_TICKS } from '../config';
import { stabDuration } from './grab';
import SILHOUETTES from './kratos-silhouettes.json' with { type: 'json' };
import { STRIKES, strikePoseAt } from './strike';
import type { EntityState, StrikeSnapshot } from './types';

/**
 * Which drawing of Kratos is on screen, and what it covers. The view shows the frame this module names, and an arrow hits
 * the pixels of that same frame, so what is hit is what is seen.
 */

const ROLL_FRAMES = 5;
/** Floor stabs: the blade comes out in stab-a for this many ticks of 'floorhold' and is then raised (stab-up). */
const FLOOR_RAISE_FROM = 1;

/** Tick of the stab from which the blade is ripped out (stab-a): it stays in two ticks, the killing one longer. */
export function stabOutFrom(player: Readonly<EntityState>): number {
  return stabDuration(player) - 2;
}

/** The whiff ends in a neutral guard only for its last ticks. */
const WHIFF_IDLE_TICKS = 4;

type Beat = readonly [from: number, drawing: string];

/** The finisher of the Hydra: from which tick each drawing of a move is seen. The last one stays while a button is asked for. */
const HYDRA_BEATS: Readonly<Record<NonNullable<EntityState['finisherMove']>, readonly Beat[]>> = {
  // sinks, leaps with an arm drawn back, and lands on her head with all his weight
  leap: [[0, 'land-a'], [9, 'air-00'], [15, 'hydra-dive'], [30, 'hydra-grip']],
  // gets up on her, the blade behind his head and held there, in to the hilt, and leans on it
  plunge: [[0, 'hydra-grip'], [6, 'hydra-raise'], [12, 'hydra-windup'], [31, 'hydra-raise'], [34, 'hydra-plunge'], [46, 'hydra-grip'], [64, 'hydra-plunge']],
  // crouches over the hilt and throws himself back, twice; it comes out, and he goes off her head with it
  wrench: [[0, 'hydra-plunge'], [6, 'hydra-pull'], [18, 'hydra-wrench'], [29, 'hydra-pull'], [38, 'hydra-wrench'], [54, 'hydra-windup'], [66, 'air-01'], [84, 'hydra-skid'], [92, 'land-a']],
  // down with the chain; takes it, pulls, is dragged, and hangs all his weight from it until her head comes down
  heave: [[0, 'hydra-pull'], [4, 'air-00'], [15, 'air-01'], [26, 'hydra-haul-a'], [39, 'hydra-haul-b'], [51, 'hydra-haul-a'], [62, 'hydra-haul-b'], [69, 'hydra-haul-c'], [92, 'hydra-haul-b']],
  // the other end, over his head and into the deck
  nail: [[0, 'hydra-haul-b'], [8, 'hydra-raise'], [14, 'hydra-windup'], [33, 'hydra-raise'], [36, 'hydra-nail']],
  // draws the fist back, sinking, and up: the sky answers
  call: [[0, 'hydra-nail'], [8, 'hydra-gather'], [30, 'hydra-call'], [104, 'land-a']],
};

function hydraFrameKey({ grabTicks, finisherMove = 'leap' }: Readonly<EntityState>): string {
  const beats = HYDRA_BEATS[finisherMove];
  return `kratos-${beats.reduce((now, beat) => (grabTicks >= beat[0] ? beat : now), beats[0])[1]}`;
}

/** Thrown by a blow of the Hydra: folded over it in the air, and then skidding on a knee; `null` when he is not. */
export function reelFrameKey({ reelTicks, grounded, hitstunTicks, isDead }: Readonly<EntityState>): string | null {
  if (reelTicks === undefined || isDead) return null;
  if (!grounded) return 'kratos-hydra-reel';
  return hitstunTicks > 5 ? 'kratos-hydra-skid' : 'kratos-land-a';
}

/** Texture key of Kratos' frame for a grab phase, or null when Kratos is not in a grab. */
export function kratosGrabFrameKey(player: Readonly<EntityState>): string | null {
  const t = player.grabTicks;
  const grab = CONFIG.player.grab;
  switch (player.grabPhase) {
    case 'whiff':
      // Ticks 0..12: lunge at full reach; then he brakes and pulls the arm back slowly until the last ticks (game
      // feel: he used to stand in a neutral guard for the last 11 ticks of the whiff, locked and doing nothing)
      if (t <= (grab.whiffLungeTicks ?? 12)) return 'kratos-grab-lunge';
      return t < grab.whiffTicks - WHIFF_IDLE_TICKS ? 'kratos-grab-whiff-recover' : 'kratos-idle-00';
    case 'hold':
    case 'finisher_qte':
      // The lunge only shows on the first grab while Kratos closes the distance: coming back to the hold after a
      // punch (the tick counter restarts) used to flash it again
      if ((player.grabPummelCount ?? 0) === 0 && ((player.grabAdvancePx ?? 0) > 0 || t < (grab.lungeTicks ?? 2))) {
        return 'kratos-grab-lunge';
      }
      return 'kratos-grab-hold';
    case 'pummel':
      // Ticks 0..3: fist back; 4..8: fist forward; 9..13: back to the hold
      if (t < 4) return 'kratos-grab-punch-a';
      return t <= 8 ? 'kratos-grab-punch-b' : 'kratos-grab-hold';
    case 'floorhold':
      // The blade comes out already rising (stab-a for one tick) and is up again at once: no rest between stabs
      return t < FLOOR_RAISE_FROM ? 'kratos-grab-stab-a' : 'kratos-grab-stab-up';
    case 'stab':
      // One tick of swing from the raised blade, in (two ticks; the killing one stays in longer), ripped out
      if (t < grab.chain.stabImpactTick) return 'kratos-grab-stab-up';
      return t < stabOutFrom(player) ? 'kratos-grab-stab-b' : 'kratos-grab-stab-a';
    case 'throw':
      // Holds him at his side, raises the blade, goes in, heaves him over his head, spins with him and lets go
      if (t < grab.toss.raiseFrom) return 'kratos-grab-hold';
      if (t < grab.toss.stabTick) return 'kratos-grab-toss-raise';
      if (t < grab.toss.liftFrom) return 'kratos-grab-toss-stab';
      return spinFrameKey(t);
    case 'break':
      // Grips him, lifts him overhead (a), pulls him down to his chest (slam-c), stretches him between his hands (b);
      // after the tear he stays low with his hands apart (follow-through) and rises (slam-c) before the recovery
      if (t < 4) return 'kratos-grab-hold';
      if (t < 16) return 'kratos-grab-break-a';
      if (t < grab.ripTick - grab.ripStretchTicks) return 'kratos-grab-slam-c';
      return t < grab.breakTicks - grab.ripRiseTicks ? 'kratos-grab-break-b' : 'kratos-grab-slam-c';
    case 'slam':
    case 'finisher_slam':
      // Grips (hold), lifts him overhead (a), swings (c), smashes him (b)
      if (t < 4) return 'kratos-grab-hold';
      if (t < grab.slamImpactTick - 5) return 'kratos-grab-slam-a';
      return t < grab.slamImpactTick ? 'kratos-grab-slam-c' : 'kratos-grab-slam-b';
    case 'hydra':
      return hydraFrameKey(player);
    case 'airgrab':
      return airGrabFrameKey(t);
    case 'recovery':
      // The chain killed him (the victim is still his target): he gets up from his knee, or lets go of the punched body
      if (player.grabTargetId !== null) {
        if ((player.grabPummelCount ?? 0) > grab.chain.punches) return t < 6 ? 'kratos-grab-stab-a' : null;
        return t < 4 ? 'kratos-grab-hold' : null;
      }
      return t < 4 ? 'kratos-sq1-e' : null;
    default:
      return null;
  }
}

/** Hanging in the air: hand out, blade up, in, arms open as he swings him out, both back to pull, and the fist down. */
function airGrabFrameKey(t: number): string {
  const { reachTicks, stabTick, swingTick, punchTick } = CONFIG.player.grab.air;
  if (t < reachTicks) return 'kratos-aq2-a';
  if (t < stabTick) return 'kratos-aq1-a';
  if (t < swingTick) return 'kratos-airtri-c';
  const k = (t - swingTick) / (punchTick - swingTick);
  if (k < 0.15) return 'kratos-aq1-b';
  if (k < 0.5) return 'kratos-aq2-b';
  if (k < 1) return 'kratos-airtri-m1';
  return t < punchTick + 6 ? 'kratos-aq3-b' : 'kratos-air-01';
}

/** Kratos' body in the spin: over his head, leaning back against the weight, low as it passes, arms out after it. */
function spinFrameKey(t: number): string {
  const { liftFrom, turnTicks, releaseTick } = CONFIG.player.grab.toss;
  if (t < turnTicks[0]) return t < (liftFrom + turnTicks[0]) / 2 ? 'kratos-grab-slam-a' : 'kratos-grab-throw-a';
  const ends = [...turnTicks, releaseTick];
  const leg = ends.findIndex((end, i) => t >= end && t < (ends[i + 1] ?? Infinity));
  if (leg < 0 || leg === ends.length - 1) return 'kratos-grab-throw-b';
  const k = (t - ends[leg]) / (ends[leg + 1] - ends[leg]);
  if (k < 0.34) return 'kratos-grab-spin-a';
  return k < 0.67 ? 'kratos-grab-spin-b' : 'kratos-grab-throw-b';
}

/** What besides his own state decides how he is drawn. */
export interface KratosActs {
  readonly strike: Readonly<Pick<StrikeSnapshot, 'id' | 'tick' | 'facing' | 'fromDeck'>> | null;
  readonly openingChest: boolean;
}
export const NO_ACTS: KratosActs = { strike: null, openingChest: false };

/** Texture key of the frame Kratos shows, or `null` while a loop plays (standing, walking, running). Magic has its own (`magicPose`). */
export function kratosFrameKey(player: Readonly<EntityState>, { strike, openingChest }: KratosActs): string | null {
  const reeling = reelFrameKey(player);
  if (reeling) return reeling;
  const rolling = player.rollPhase !== 'none';
  if (strike) {
    // Strike body pose by phase (D-37); the weapon layer draws the blades.
    if (strike.id === 'harpoon' && player.grounded) {
      // the arm up as the blade flies at him, then both pull him down
      if (strike.tick < 6) return strike.fromDeck ? 'kratos-grab-slam-a' : 'kratos-grab-lunge';
      return strike.tick < 11 ? 'kratos-grab-throw-b' : 'kratos-grab-slam-b';
    }
    return `kratos-${strikePoseAt(STRIKES[strike.id], strike.tick)}`;
  }
  if (rolling) {
    // Spread the roll frames evenly over the roll's ticks.
    return `kratos-roll-0${Math.min(ROLL_FRAMES - 1, Math.floor((player.rollTicks * ROLL_FRAMES) / ROLL_TICKS))}`;
  }
  if (player.grabPhase !== 'none') return kratosGrabFrameKey(player) ?? 'kratos-idle-00';
  // Bloqueo (L1): sube la guardia, luego las dos espadas cruzadas al frente (D-50)
  if (player.guardPhase !== 'none') return player.guardPhase === 'active' ? 'kratos-guard-b' : 'kratos-guard-a';
  if (openingChest) return 'kratos-idle-00';
  if (player.grounded) return player.crouchTicks ? 'kratos-land-a' : null;
  if (player.vy >= 0) return 'kratos-air-01';
  return player.jumpsUsed >= 2 ? 'kratos-air-02' : 'kratos-air-00';
}

/** Rows of a drawing from the deck up: its first and last drawn column from the middle, facing right, or 0. */
type Silhouette = readonly (readonly number[] | 0)[];
const DRAWN = SILHOUETTES as unknown as Record<string, Silhouette>;

/** The silhouette of Kratos as he is drawn now. */
export function kratosSilhouette(player: Readonly<EntityState>, acts: KratosActs): Silhouette {
  if (player.magicPhase === 'active') return DRAWN['magic-tension'];
  // raising the guard brings his arms in: were the arrow to land earlier while they come, one tick of the parry would be lost
  if (player.guardPhase !== 'none' && !acts.strike && player.rollPhase === 'none') return DRAWN['guard-b'];
  const key = kratosFrameKey(player, acts);
  if (key) return DRAWN[key.replace('kratos-', '')];
  if (Math.abs(player.vx) <= CONFIG.player.run.idleSpeedThreshold) return DRAWN['loop-idle'];
  return DRAWN[player.walking ? 'loop-walk' : 'loop-run'];
}

/** Whether the world point is on the body he is drawn with. */
export function isOnKratos(player: Readonly<EntityState>, acts: KratosActs, x: number, y: number): boolean {
  const row = kratosSilhouette(player, acts)[Math.floor(player.y - y)];
  if (!row) return false;
  const column = Math.floor((x - player.x) * (acts.strike?.facing ?? player.facing));
  return column >= row[0] && column <= row[1];
}
