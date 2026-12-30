import { CONFIG } from '../config';
import { applyDamageToPlayer } from './damage';
import { bodyAnchors, bodyOf, stepBody, strikeBody } from './hydraBody';
import { poseAt } from './hydraTracks';
import type { EntityState } from './types';

/**
 * The boss of the hordes: one head on a long neck that rises from the sea, from below the deck. The entity is the
 * head itself, so a blow lands where the head is, and the head is where her body has it on that tick (`hydraBody.ts`).
 * As the first head of the original, she waits within reach of the blades, rears back to announce a blow and stays down
 * after it: the bite (blocked, rolled through or turned away), the slam (she gets stuck in the deck) and the double blow,
 * a slam and a bite, that leaves her spent for longest. No blow kills her: at half her health and at the end she
 * collapses, and only the finisher of `hydraFinisher.ts` goes further.
 */

/** What she does, in the order she does it. */
export const ATTACKS = ['bite', 'slam', 'double'] as const;

/** Her blow met Kratos: where, and what came of it. */
export interface HydraBlow {
  x: number;
  y: number;
  by: 'bite' | 'slam';
  end: 'hurt' | 'blocked' | 'parried';
}

export interface HydraStepResult {
  slamImpact: boolean;
  blow: HydraBlow | null;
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

export function enterHydra(hydra: EntityState, state: EntityState['aiState']): void {
  hydra.aiState = state;
  hydra.aiTicks = 0;
  // what comes after a blow goes on from where the blow was
  if (state === 'hydra_idle' || state === 'hydra_held' || state === 'hydra_coil') delete hydra.aim;
}

/** The entity is where her head is now. */
function placeHead(hydra: EntityState): void {
  const { head } = bodyAnchors(bodyOf(hydra).now);
  hydra.x = (hydra.homeX ?? hydra.x) + head[0];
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
  enterHydra(hydra, 'hydra_loose');
}

/** Kratos does not walk past her neck: he stops before it, and if he was already there he is moved out of the way. */
export function holdBeforeHydra(player: EntityState, hydra: Readonly<EntityState>, fromX: number): void {
  if (hydra.isDead || hydra.homeX === undefined) return;
  const limit = hydra.homeX - CONFIG.enemy.hydra.keepOutPx;
  if (player.x <= limit) return;
  player.x = fromX <= limit ? limit : Math.max(limit, Math.min(player.x, fromX) - 3);
  if (player.vx > 0) player.vx = 0;
}

/** From the joint of her head to between her teeth as a blow of hers ends, aimed there. */
function toTeeth(blow: 'bite' | 'slam', aim: EntityState['aim']): number {
  const v = poseAt(blow === 'bite' ? 'reach' : 'crash', undefined, aim);
  return bodyAnchors({ v, wave: 0, phase: 0, dents: new Array<number>(18).fill(0), nod: 0, fins: [], shut: false }).mouth[0] - v[0];
}

/** Aims the end of a blow at where Kratos is now, on the deck or in the air, as far as her neck reaches. */
function aimAt(hydra: EntityState, player: Readonly<EntityState> | undefined, blow: 'bite' | 'slam'): void {
  const { reachPx, keepOutPx, aimPx, liftPx } = CONFIG.enemy.hydra;
  const away = player ? player.x - hydra.homeX! : -90;
  const teeth = Math.max(-reachPx, Math.min(-keepOutPx, away)) + aimPx;
  hydra.aim = { x: teeth, y: player ? Math.max(-liftPx, Math.min(0, player.y - hydra.homeY!)) : 0 };
  // how her head leans depends on how far it goes
  for (let i = 0; i < 4; i += 1) hydra.aim.x = teeth - toTeeth(blow, hydra.aim);
}

/** One hit per attack at most. Kratos is thrown back, slides behind his guard or turns it away; her head comes off him. */
function strikeKratos(hydra: EntityState, player: EntityState, by: HydraBlow['by'], result: HydraStepResult): boolean {
  const { damage, thrown } = CONFIG.enemy.hydra[by];
  const { blockedVx, hurtTicks } = CONFIG.enemy.hydra;
  const { vx } = hydra;
  const state = hydra.aiState;
  const ticks = hydra.aiTicks;
  const { hit, blocked, parried, damageDealt } = applyDamageToPlayer(player, hydra, damage, { attackFacing: hydra.facing });
  // that answer is a soldier's: she neither reels nor steps back
  Object.assign(hydra, { vx, aiState: state, aiTicks: ticks, hitstunTicks: 0, attackCooldownTicks: 0 });
  if (!hit && !parried) return false;
  hydra.attackHits = [player.id];
  result.damageDealt = damageDealt;
  const { mouth } = bodyAnchors(bodyOf(hydra).now);
  result.blow = {
    // between her teeth and him
    x: (hydra.homeX! + mouth[0] + player.x) / 2,
    y: Math.min(player.y - 12, Math.max(player.y - 38, hydra.homeY! + mouth[1])),
    by, end: parried ? 'parried' : blocked ? 'blocked' : 'hurt',
  };
  // he faces what hit him
  player.facing = hydra.homeX! >= player.x ? 1 : -1;
  if (parried) {
    strikeBody(hydra, 0, [16, -20], 22, 0.5);
    enterHydra(hydra, 'hydra_dazed');
  } else if (blocked) {
    player.legionnaireBlocks = (player.legionnaireBlocks ?? 0) + 1;
    player.slideVx = -player.facing * blockedVx;
    strikeBody(hydra, 0, [18, -12], 14, 0.3);
  } else if (!player.isDead) {
    player.vx = -player.facing * thrown.vx;
    player.vy = thrown.vy;
    player.grounded = false;
    player.hitstunTicks = hurtTicks;
    player.reelTicks = 0;
    // the jaws close on him
    strikeBody(hydra, 0, [-5, 2], -8, 0);
  }
  return true;
}

export function stepHydra(hydra: EntityState, player: EntityState | undefined, _dt: number): HydraStepResult {
  const result: HydraStepResult = { slamImpact: false, blow: null, damageDealt: 0, defeated: false, orbsSpawned: false };
  hydra.homeX ??= hydra.x;
  hydra.homeY ??= hydra.y;
  act(hydra, player, result);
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
    // the lightning shakes her
    if (hydra.aiTicks < cfg.shockTicks && hydra.aiTicks % 5 === 1) strikeBody(hydra, 60 * (hydra.aiTicks % 3), hydra.aiTicks % 2 === 0 ? [6, -3] : [-6, 3], hydra.aiTicks % 2 === 0 ? 6 : -6, 0.1);
    stepBody(hydra, player);
    placeHead(hydra);
    result.defeated = true;
    result.orbsSpawned = hydra.aiTicks === 1;
    return;
  }

  const down = hydra.aiState === 'hydra_stagger' || hydra.aiState === 'hydra_held';
  if (!down && hydra.aiState !== 'hydra_rise' && hydra.hp <= (hydra.hpFloor ?? 0)) {
    hydra.cameFrom = ['hydra_spent', 'hydra_stuck', 'hydra_dazed', 'hydra_bite', 'hydra_back'].includes(hydra.aiState) ? 'low' : 'high';
    enterHydra(hydra, 'hydra_stagger');
  }

  const target = player && !player.isDead ? player : undefined;
  const fury = hydra.fury === true;
  const attack = ATTACKS[hydra.attackChain % ATTACKS.length];
  hydra.aiTicks += 1;
  // the blow lands where the head is on this tick
  stepBody(hydra, player);
  placeHead(hydra);

  switch (hydra.aiState) {
    case 'hydra_rise':
      if (hydra.aiTicks >= cfg.riseTicks) enterHydra(hydra, 'hydra_idle');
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
      enterHydra(hydra, `hydra_${blow}`);
      aimAt(hydra, target, blow);
      break;
    }

    case 'hydra_bite': {
      const { lungeTicks, reach } = cfg.bite;
      if (target && hydra.attackHits.length === 0 && hydra.aiTicks >= lungeTicks - 3) {
        const { mouth } = bodyAnchors(bodyOf(hydra).now);
        const near = Math.abs(homeX + mouth[0] - target.x) <= reach[0] && Math.abs(homeY + mouth[1] - (target.y - 24)) <= reach[1];
        if (near && strikeKratos(hydra, target, 'bite', result) && hydra.aiState !== 'hydra_bite') break;
      }
      if (hydra.aiTicks < lungeTicks) break;
      hydra.bitesLeft = (hydra.bitesLeft ?? 1) - 1;
      hydra.cameFrom = 'bite';
      enterHydra(hydra, hydra.bitesLeft > 0 ? 'hydra_coil' : 'hydra_spent');
      break;
    }

    // Between two blows she only draws back, and aims again.
    case 'hydra_coil':
      if (hydra.aiTicks < cfg.bite.coilTicks) break;
      hydra.attackHits = [];
      enterHydra(hydra, 'hydra_bite');
      aimAt(hydra, target, 'bite');
      break;

    case 'hydra_slam': {
      const { fallTicks, bounceTicks, radiusPx, heightPx } = cfg.slam;
      if (hydra.aiTicks === fallTicks) {
        result.slamImpact = true;
        // the deck throws her head back
        strikeBody(hydra, 0, [3, -8], 9, 0.2);
        if (target && Math.abs(target.x - hydra.x) <= radiusPx && homeY - target.y <= heightPx
          && strikeKratos(hydra, target, 'slam', result) && hydra.aiState !== 'hydra_slam') break;
      }
      if (hydra.aiTicks < fallTicks + bounceTicks) break;
      hydra.cameFrom = 'slam';
      enterHydra(hydra, attack === 'double' ? 'hydra_coil' : 'hydra_stuck');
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

    // Turned away: her head flies back and she reels.
    case 'hydra_dazed':
      if (hydra.aiTicks >= cfg.dazedTicks) goBack(hydra, 'bite');
      break;

    case 'hydra_back':
      if (hydra.aiTicks >= cfg.backTicks) enterHydra(hydra, 'hydra_idle');
      break;

    case 'hydra_loose':
      if (hydra.aiTicks >= cfg.looseTicks) enterHydra(hydra, 'hydra_idle');
      break;

    case 'hydra_stagger':
      if (hydra.aiTicks >= cfg.finisher.promptTicks) hydraRecovers(hydra);
      break;

    // In Kratos' hands: `stepHydraFinisher` lets her go. If he is gone, she gets up.
    case 'hydra_held':
      if (player?.grabTargetId !== hydra.id) hydraRecovers(hydra);
      break;

    default:
      enterHydra(hydra, 'hydra_idle');
  }
}

/** The blow is over: back to where she waits, and the next one is another. */
function goBack(hydra: EntityState, cameFrom: 'bite' | 'slam'): void {
  hydra.attackChain = (hydra.attackChain + 1) % ATTACKS.length;
  hydra.cameFrom = cameFrom;
  enterHydra(hydra, 'hydra_back');
}
