import { CONFIG } from '../config';
import { applyDamageToPlayer } from './damage';
import type { EntityState } from './types';

/**
 * The boss of the hordes: one head on a long neck that rises from the sea over the edge of the ship. The entity is the
 * head itself, so a blow lands where the head is. Three attacks, one at a time and always announced: the bite (blocked,
 * rolled through or turned away), the slam (she gets stuck in the deck) and the sweep (jumped over). No blow kills her:
 * at half her health and at the end she collapses, and only the finisher of `hydraFinisher.ts` goes further.
 */

/** What she does, in the order she does it. */
const ATTACKS = ['bite', 'slam', 'sweep'] as const;

export interface HydraStepResult {
  slamImpact: boolean;
  damageDealt: number;
  sweepImpact: boolean;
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
  hydra.y = y + CONFIG.enemy.hydra.risePx;
  enterHydra(hydra, 'hydra_rise');
  return hydra;
}

export function enterHydra(hydra: EntityState, state: EntityState['aiState']): void {
  hydra.aiState = state;
  hydra.aiTicks = 0;
  hydra.fromX = hydra.x;
  hydra.fromY = hydra.y;
}

/** Down on the deck, waiting for Circle. */
export function isHydraWeakened(hydra: Readonly<EntityState>): boolean {
  return hydra.aiState === 'hydra_stagger' && !hydra.isDead;
}

/** She gets a third of her health back and fights on: the finisher failed, or nobody started it. */
export function hydraRecovers(hydra: EntityState): void {
  hydra.hp = Math.min(hydra.maxHp, hydra.hp + Math.round(hydra.maxHp * CONFIG.enemy.hydra.finisher.recoverFraction));
  enterHydra(hydra, 'hydra_idle');
}

/** Kratos does not walk past her neck: he stops before it, and if he was already there he is moved out of the way. */
export function holdBeforeHydra(player: EntityState, hydra: Readonly<EntityState>, fromX: number): void {
  if (hydra.isDead || hydra.homeX === undefined) return;
  const limit = hydra.homeX - CONFIG.enemy.hydra.keepOutPx;
  if (player.x <= limit) return;
  player.x = fromX <= limit ? limit : Math.max(limit, Math.min(player.x, fromX) - 3);
  if (player.vx > 0) player.vx = 0;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * Math.max(0, Math.min(1, t));

/** Takes the head from where the state began to (x, y) in `ticks`. */
function moveHead(hydra: EntityState, x: number, y: number, ticks: number): void {
  const t = hydra.aiTicks / ticks;
  hydra.x = mix(hydra.fromX ?? hydra.x, x, t);
  hydra.y = mix(hydra.fromY ?? hydra.y, y, t);
}

/** Where she will strike: where Kratos is now, as far as her neck reaches. */
function aimAt(hydra: EntityState, player: Readonly<EntityState> | undefined, homeX: number, homeY: number): void {
  const { reachPx, bite } = CONFIG.enemy.hydra;
  hydra.aimX = Math.max(homeX - reachPx, Math.min(homeX - 30, player?.x ?? homeX - 90));
  hydra.aimY = Math.max(homeY - bite.climbPx, Math.min(homeY, player?.y ?? homeY));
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
  const result: HydraStepResult = { slamImpact: false, damageDealt: 0, sweepImpact: false, defeated: false, orbsSpawned: false };
  const cfg = CONFIG.enemy.hydra;
  const homeX = (hydra.homeX ??= hydra.x);
  const homeY = (hydra.homeY ??= hydra.y);

  if (hydra.hp <= 0 || hydra.aiState === 'hydra_defeat') {
    if (hydra.aiState !== 'hydra_defeat' || !hydra.isDead) {
      hydra.isDead = true;
      hydra.aiState = 'hydra_defeat';
      hydra.aiTicks = 0;
    }
    if (hydra.aiTicks === 0) enterHydra(hydra, 'hydra_defeat');
    hydra.aiTicks += 1;
    result.defeated = true;
    result.orbsSpawned = hydra.aiTicks === 1;
    // she hangs there an instant and slides back into the sea
    const sinking = hydra.aiTicks - cfg.sinkFromTick;
    if (sinking > 0) hydra.y = mix(hydra.fromY ?? homeY, homeY + cfg.risePx, (sinking / cfg.sinkTicks) ** 2);
    return result;
  }

  const down = hydra.aiState === 'hydra_stagger' || hydra.aiState === 'hydra_held';
  if (!down && hydra.aiState !== 'hydra_rise' && hydra.hp <= (hydra.hpFloor ?? 0)) {
    enterHydra(hydra, 'hydra_stagger');
    return result;
  }

  const target = player && !player.isDead ? player : undefined;
  const fury = hydra.fury === true;
  const attack = ATTACKS[hydra.attackChain % ATTACKS.length];
  const { halfWidth, halfHeight } = cfg.body;
  const fromX = hydra.x;
  hydra.aiTicks += 1;

  switch (hydra.aiState) {
    case 'hydra_rise':
      moveHead(hydra, homeX, homeY, cfg.riseTicks);
      if (hydra.aiTicks >= cfg.riseTicks) enterHydra(hydra, 'hydra_idle');
      break;

    case 'hydra_idle':
      moveHead(hydra, homeX, homeY, cfg.returnTicks);
      if (hydra.aiTicks >= (fury ? cfg.idleTicksFury : cfg.idleTicks)) enterHydra(hydra, 'hydra_roar');
      break;

    // The warning: back for the bite, up for the slam, down to the deck for the sweep.
    case 'hydra_roar': {
      const ticks = fury ? cfg.telegraphTicksFury : cfg.telegraphTicks;
      const pose = cfg[attack].warning;
      moveHead(hydra, homeX + pose.x, homeY + pose.y, ticks * 0.6);
      if (hydra.aiTicks < ticks) break;
      aimAt(hydra, target, homeX, homeY);
      hydra.attackHits = [];
      hydra.bitesLeft = attack === 'bite' && fury ? 2 : 1;
      enterHydra(hydra, `hydra_${attack}`);
      break;
    }

    case 'hydra_bite': {
      const { lungeTicks, damage } = cfg.bite;
      moveHead(hydra, hydra.aimX ?? homeX - 90, hydra.aimY ?? homeY, lungeTicks);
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
      enterHydra(hydra, hydra.bitesLeft > 0 ? 'hydra_coil' : 'hydra_spent');
      break;
    }

    // Between the two bites she only draws back a little, and aims again.
    case 'hydra_coil':
      moveHead(hydra, Math.min(homeX, (hydra.fromX ?? homeX) + cfg.bite.coilPx), homeY + cfg.bite.warning.y, cfg.bite.coilTicks);
      if (hydra.aiTicks < cfg.bite.coilTicks) break;
      aimAt(hydra, target, homeX, homeY);
      hydra.attackHits = [];
      enterHydra(hydra, 'hydra_bite');
      break;

    case 'hydra_slam': {
      const { fallTicks, radiusPx, heightPx, damage, throwVy } = cfg.slam;
      moveHead(hydra, hydra.aimX ?? homeX - 90, homeY, fallTicks);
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
      if (hydra.aiTicks >= fallTicks + 4) enterHydra(hydra, 'hydra_stuck');
      break;
    }

    // Fangs in the deck: the best moment to strike.
    case 'hydra_stuck':
      if (hydra.aiTicks >= cfg.stuckTicks) nextAttack(hydra);
      break;

    case 'hydra_sweep': {
      const { speedPx, clearPx, damage, warning } = cfg.sweep;
      hydra.x = homeX - Math.min(cfg.reachPx, hydra.aiTicks * speedPx);
      hydra.y = homeY + warning.y;
      const [left, right] = [hydra.x - halfWidth, Math.max(fromX, hydra.x) + halfWidth];
      if (target && hydra.attackHits.length === 0 && target.x >= left - cfg.kratosHalfWidth && target.x <= right + cfg.kratosHalfWidth
        && homeY - target.y < clearPx) {
        result.sweepImpact = true;
        const { dealt, parried } = strikeKratos(hydra, target, damage);
        result.damageDealt = dealt;
        if (parried) {
          enterHydra(hydra, 'hydra_dazed');
          break;
        }
      }
      if (hydra.aiTicks * speedPx >= cfg.reachPx) enterHydra(hydra, 'hydra_spent');
      break;
    }

    // Out of breath after a bite, where it ended; after a sweep, on her way back.
    case 'hydra_spent':
      if (attack === 'sweep') moveHead(hydra, homeX - cfg.sweep.restPx, homeY, cfg.sweep.backTicks);
      else hydra.y = mix(hydra.fromY ?? homeY, homeY, hydra.aiTicks / 8);
      if (hydra.aiTicks >= (attack === 'sweep' ? cfg.sweep.backTicks : 0) + cfg.spentTicks) nextAttack(hydra);
      break;

    // Turned away: she reels on the deck, where he is.
    case 'hydra_dazed':
      hydra.y = mix(hydra.fromY ?? homeY, homeY, hydra.aiTicks / 8);
      if (hydra.aiTicks >= cfg.dazedTicks) nextAttack(hydra);
      break;

    case 'hydra_stagger':
      moveHead(hydra, homeX - cfg.finisher.fallPx, homeY, 14);
      if (hydra.aiTicks >= cfg.finisher.promptTicks) hydraRecovers(hydra);
      break;

    // In Kratos' hands: `stepHydraFinisher` lets her go. If he is gone, she gets up.
    case 'hydra_held':
      if (player?.grabTargetId !== hydra.id) hydraRecovers(hydra);
      break;

    default:
      enterHydra(hydra, 'hydra_idle');
  }

  return result;
}

function nextAttack(hydra: EntityState): void {
  hydra.attackChain = (hydra.attackChain + 1) % ATTACKS.length;
  enterHydra(hydra, 'hydra_idle');
}
