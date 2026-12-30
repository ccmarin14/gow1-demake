import { CONFIG } from '../config';
import { applyDamageToPlayer } from './damage';
import { headAt, hydraClip, reachOf } from './hydraPose';
import type { EntityState } from './types';

/**
 * The boss of the hordes: one head on a long neck that rises from the sea, from below the deck. The entity is the
 * head itself, so a blow lands where the head is, and the head is where the clip of each state has it (`hydraPose.ts`).
 * As the first head of the original, she waits within reach of the blades, rears back to announce a blow and stays down
 * after it: the bite (blocked, rolled through or turned away), the slam (she gets stuck in the deck) and the double blow,
 * a slam and a bite, that leaves her spent for longest. No blow kills her: at half her health and at the end she
 * collapses, and only the finisher of `hydraFinisher.ts` goes further.
 */

/** What she does, in the order she does it. */
export const ATTACKS = ['bite', 'slam', 'double'] as const;

export interface HydraStepResult {
  slamImpact: boolean;
  damageDealt: number;
  defeated: boolean;
  orbsSpawned: boolean;
}

/** `x`, `y` is where her head waits between attacks. */
export function createHydraState(
  id: string = 'hydra-boss',
  x: number = 360,
  y: number = 262,
  facing: -1 | 1 = -1,
): EntityState {
  const { maxHp } = CONFIG.enemy.hydra;
  return {
    id,
    kind: 'hydra',
    x,
    y,
    vx: 0,
    vy: 0,
    facing,
    grounded: true,
    coyoteTicks: 0,
    jumpBufferTicks: 0,
    jumpsUsed: 0,
    attackHits: [],
    attackChain: 0,
    heavyHoldTicks: 0,
    hitstunTicks: 0,
    rollPhase: 'none',
    rollTicks: 0,
    invulTicks: 0,
    guardPhase: 'none',
    guardTicks: 0,
    parryActive: false,
    landingTicks: 0,
    aiState: 'hydra_idle',
    aiTicks: 0,
    hp: maxHp,
    maxHp,
    mp: 0,
    maxMp: 0,
    magicPhase: 'none',
    magicTicks: 0,
    grabPhase: 'none',
    grabTicks: 0,
    grabTargetId: null,
    qteAction: null,
    qteTicksLeft: 0,
    qteMaxTicks: 0,
    dropThroughTicks: 0,
    attackCooldownTicks: 0,
    hurtInvulTicks: 0,
    isDead: false,
    redOrbs: 0,
    gorgonEyes: 0,
    gorgonUpgrades: 0,
    phoenixFeathers: 0,
    phoenixUpgrades: 0,
    homeX: x,
    homeY: y,
    hpFloor: maxHp * CONFIG.enemy.hydra.halfAt,
  };
}

/** She comes out of the sea to (x, y). */
export function risingHydra(id: string, x: number, y: number): EntityState {
  const hydra = createHydraState(id, x, y);
  enterHydra(hydra, 'hydra_rise');
  placeHead(hydra);
  return hydra;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * Math.max(0, Math.min(1, t));

/** `shiftTo`: where the clip of `state` takes the shift; as it is, if nothing is said. */
export function enterHydra(hydra: EntityState, state: EntityState['aiState'], shiftTo = hydra.shift ?? 0): void {
  hydra.aiState = state;
  hydra.aiTicks = 0;
  hydra.shiftFrom = hydra.shift ?? 0;
  hydra.shiftTo = shiftTo;
}

/** The clip got to its end: so did its shift. */
function endClip(hydra: EntityState, next: EntityState['aiState'], shiftTo?: number): void {
  hydra.shift = hydra.shiftTo ?? 0;
  enterHydra(hydra, next, shiftTo);
}

/** Puts the head where its clip has it now. */
function placeHead(hydra: EntityState, player?: Readonly<EntityState>): void {
  const pose = hydraClip(hydra, player);
  const head = headAt(pose);
  const { shiftFrom = 0, shiftTo = 0 } = hydra;
  // a blow gathers its shift as the head goes forward, and the rest little by little
  const t = pose.clip === 'bite' || pose.clip === 'slam' ? reachOf(pose) : Math.min(1, pose.at);
  hydra.shift = shiftFrom === shiftTo ? shiftTo : mix(shiftFrom, shiftTo, t * t * (3 - 2 * t));
  hydra.x = (hydra.homeX ?? hydra.x) + head[0] + hydra.shift;
  // on the deck at the lowest, unless the whole head is still in the sea
  hydra.y = (hydra.homeY ?? hydra.y) + Math.min(0, head[1] + CONFIG.enemy.hydra.body.halfHeight) + Math.max(0, head[1]);
}

/** Down on the deck, waiting for Circle. */
export function isHydraWeakened(hydra: Readonly<EntityState>): boolean {
  return hydra.aiState === 'hydra_stagger' && !hydra.isDead;
}

/** She gets a third of her health back and fights on: the finisher failed, or nobody started it. */
export function hydraRecovers(hydra: EntityState): void {
  hydra.hp = Math.min(hydra.maxHp, hydra.hp + Math.round(hydra.maxHp * CONFIG.enemy.hydra.finisher.recoverFraction));
  hydra.cameFrom = 'low';
  enterHydra(hydra, 'hydra_loose', 0);
}

/** Kratos does not walk past her neck: he stops before it, and if he was already there he is moved out of the way. */
export function holdBeforeHydra(player: EntityState, hydra: Readonly<EntityState>, fromX: number): void {
  if (hydra.isDead || hydra.homeX === undefined) return;
  const limit = hydra.homeX - CONFIG.enemy.hydra.keepOutPx;
  if (player.x <= limit) return;
  player.x = fromX <= limit ? limit : Math.max(limit, Math.min(player.x, fromX) - 3);
  if (player.vx > 0) player.vx = 0;
}

/** The shift that takes the end of a blow to where Kratos is now, as far as her neck reaches. */
function aimAt(clip: 'bite' | 'slam', player: Readonly<EntityState> | undefined, homeX: number): number {
  const { reachPx, keepOutPx, aimPx } = CONFIG.enemy.hydra;
  const at = Math.max(homeX - reachPx, Math.min(homeX - keepOutPx, (player?.x ?? homeX - 90) + aimPx));
  return at - homeX - headAt({ clip, at: 1 })[0];
}

/** One hit per attack at most. Returns what it took from him, and whether he turned it away. */
function strikeKratos(hydra: EntityState, player: EntityState, damage: number, throwVy = 0): { dealt: number; parried: boolean } {
  const { vx } = hydra;
  const state = hydra.aiState;
  const ticks = hydra.aiTicks;
  const { hit, blocked, parried, damageDealt } = applyDamageToPlayer(player, hydra, damage, { attackFacing: hydra.facing });
  // that answer is a soldier's: she neither reels nor steps back
  Object.assign(hydra, { vx, aiState: state, aiTicks: ticks, hitstunTicks: 0, attackCooldownTicks: 0 });
  if (hit || parried) hydra.attackHits = [player.id];
  if (blocked) player.legionnaireBlocks = (player.legionnaireBlocks ?? 0) + 1;
  if (damageDealt > 0 && throwVy !== 0 && !player.isDead) {
    player.vy = throwVy;
    player.grounded = false;
  }
  return { dealt: damageDealt, parried };
}

export function stepHydra(hydra: EntityState, player: EntityState | undefined, _dt: number): HydraStepResult {
  const result: HydraStepResult = { slamImpact: false, damageDealt: 0, defeated: false, orbsSpawned: false };
  hydra.homeX ??= hydra.x;
  hydra.homeY ??= hydra.y;
  act(hydra, player, result);
  placeHead(hydra, player);
  return result;
}

function act(hydra: EntityState, player: EntityState | undefined, result: HydraStepResult): void {
  const cfg = CONFIG.enemy.hydra;
  const homeX = hydra.homeX!;
  const homeY = hydra.homeY!;

  if (hydra.hp <= 0 || hydra.aiState === 'hydra_defeat') {
    if (hydra.aiState !== 'hydra_defeat' || !hydra.isDead) {
      hydra.isDead = true;
      enterHydra(hydra, 'hydra_defeat');
    }
    hydra.aiTicks += 1;
    result.defeated = true;
    result.orbsSpawned = hydra.aiTicks === 1;
    return;
  }

  const down = hydra.aiState === 'hydra_stagger' || hydra.aiState === 'hydra_held';
  if (!down && hydra.aiState !== 'hydra_rise' && hydra.hp <= (hydra.hpFloor ?? 0)) {
    hydra.cameFrom = ['hydra_spent', 'hydra_stuck', 'hydra_dazed', 'hydra_bite', 'hydra_back'].includes(hydra.aiState) ? 'low' : 'high';
    enterHydra(hydra, 'hydra_stagger', 0);
    return;
  }

  const target = player && !player.isDead ? player : undefined;
  const fury = hydra.fury === true;
  const attack = ATTACKS[hydra.attackChain % ATTACKS.length];
  const { halfWidth, halfHeight } = cfg.body;
  hydra.aiTicks += 1;
  // the blow lands where the head is on this tick
  placeHead(hydra, player);

  switch (hydra.aiState) {
    case 'hydra_rise':
      if (hydra.aiTicks >= cfg.riseTicks) endClip(hydra, 'hydra_idle');
      break;

    // Within reach of the blades: between two blows is when most of the fight goes on.
    case 'hydra_idle':
      if (hydra.aiTicks >= (fury ? cfg.idleTicksFury : cfg.idleTicks)) enterHydra(hydra, 'hydra_roar');
      break;

    // The warning: drawn back for the bite, reared up over him for the slam.
    case 'hydra_roar': {
      if (hydra.aiTicks < (fury ? cfg.telegraphTicksFury : cfg.telegraphTicks)) break;
      const blow = attack === 'bite' ? 'bite' : 'slam';
      hydra.attackHits = [];
      hydra.bitesLeft = attack === 'bite' && fury ? 2 : 1;
      enterHydra(hydra, `hydra_${blow}`, aimAt(blow, target, homeX));
      break;
    }

    case 'hydra_bite': {
      const { lungeTicks, damage } = cfg.bite;
      const near = target && Math.abs(target.x - hydra.x) <= halfWidth + cfg.kratosHalfWidth
        && target.y > hydra.y - halfHeight * 2 && target.y - 40 < hydra.y;
      if (near && hydra.attackHits.length === 0) {
        const { dealt, parried } = strikeKratos(hydra, target, damage);
        result.damageDealt = dealt;
        if (parried) {
          enterHydra(hydra, 'hydra_dazed');
          break;
        }
      }
      if (hydra.aiTicks < lungeTicks) break;
      hydra.bitesLeft = (hydra.bitesLeft ?? 1) - 1;
      hydra.cameFrom = 'bite';
      if (hydra.bitesLeft > 0) endClip(hydra, 'hydra_coil', 0);
      else endClip(hydra, 'hydra_spent');
      break;
    }

    // Between two blows she only draws back, and aims again.
    case 'hydra_coil':
      if (hydra.aiTicks < cfg.bite.coilTicks) break;
      hydra.attackHits = [];
      endClip(hydra, 'hydra_bite', aimAt('bite', target, homeX));
      break;

    case 'hydra_slam': {
      const { fallTicks, bounceTicks, radiusPx, heightPx, damage, throwVy } = cfg.slam;
      if (hydra.aiTicks === fallTicks) {
        result.slamImpact = true;
        if (target && Math.abs(target.x - hydra.x) <= radiusPx && homeY - target.y <= heightPx) {
          const { dealt, parried } = strikeKratos(hydra, target, damage, throwVy);
          result.damageDealt = dealt;
          if (parried) {
            enterHydra(hydra, 'hydra_dazed');
            break;
          }
        }
      }
      if (hydra.aiTicks < fallTicks + bounceTicks) break;
      hydra.cameFrom = 'slam';
      if (attack === 'double') endClip(hydra, 'hydra_coil', 0);
      else endClip(hydra, 'hydra_stuck');
      break;
    }

    // Fangs in the deck.
    case 'hydra_stuck':
      if (hydra.aiTicks >= cfg.stuckTicks) goBack(hydra, 'slam');
      break;

    // Out of breath where the bite ended; after a double blow, for the longest: it is the moment to strike.
    case 'hydra_spent':
      if (hydra.aiTicks >= (attack === 'double' ? cfg.doubleSpentTicks : cfg.spentTicks)) goBack(hydra, 'bite');
      break;

    // Turned away: she reels on the deck, where he is.
    case 'hydra_dazed':
      if (hydra.aiTicks >= cfg.dazedTicks) goBack(hydra, 'bite');
      break;

    case 'hydra_back':
      if (hydra.aiTicks >= cfg.backTicks) endClip(hydra, 'hydra_idle');
      break;

    case 'hydra_loose':
      if (hydra.aiTicks >= cfg.looseTicks) endClip(hydra, 'hydra_idle');
      break;

    case 'hydra_stagger':
      if (hydra.aiTicks >= cfg.finisher.promptTicks) hydraRecovers(hydra);
      break;

    // In Kratos' hands: `stepHydraFinisher` lets her go. If he is gone, she gets up.
    case 'hydra_held':
      if (player?.grabTargetId !== hydra.id) hydraRecovers(hydra);
      break;

    default:
      enterHydra(hydra, 'hydra_idle', 0);
  }
}

/** The blow is over: back to where she waits, and the next one is another. */
function goBack(hydra: EntityState, cameFrom: 'bite' | 'slam'): void {
  hydra.attackChain = (hydra.attackChain + 1) % ATTACKS.length;
  hydra.cameFrom = cameFrom;
  enterHydra(hydra, 'hydra_back', 0);
}
