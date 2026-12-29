import { CONFIG } from '../config';
import { damageEnemy } from './damage';
import type { EntityState } from './types';

/**
 * The air grab: Circle with Kratos and an enemy both in the air. As the first God of War describes it, he catches him,
 * stabs him in the chest, swings him away on the chains, pulls him back and punches him down onto the deck, where he
 * bounces and can be caught again. The chain grab from the ground (`harpoon`) is another move.
 */

/** Who Circle would catch from where Kratos is: the nearest one in the air within reach of his hand, or null. */
export function airGrabTarget(player: Readonly<EntityState>, targets: readonly EntityState[]): EntityState | null {
  const { reachPx, behindPx, verticalReachPx } = CONFIG.player.grab.air;
  let nearest: EntityState | null = null;
  let nearestPx = Infinity;
  for (const target of targets) {
    if (target.id === player.id || target.isDead || target.grounded || target.aiState !== 'juggle' || target.drivenDown === 'falling') continue;
    const ahead = (target.x - player.x) * player.facing;
    if (ahead < -behindPx || ahead > reachPx || Math.abs(target.y - player.y) > verticalReachPx) continue;
    if (Math.abs(ahead) < nearestPx) {
      nearestPx = Math.abs(ahead);
      nearest = target;
    }
  }
  return nearest;
}

/** Catches the enemy in the air, if there is one at hand. */
export function startAirGrab(player: EntityState, targets: readonly EntityState[]): boolean {
  if (player.grounded || player.isDead || player.hitstunTicks > 0 || player.grabPhase !== 'none') return false;
  const target = airGrabTarget(player, targets);
  if (!target) return false;
  player.grabPhase = 'airgrab';
  player.grabTicks = 0;
  player.grabTargetId = target.id;
  player.grabBuffer = null;
  player.grabOpenRecovery = false;
  player.vx = 0;
  player.vy = 0;
  // nobody hits him while he hangs there with his hands full, as in the grabs of the deck
  player.invulTicks = Math.max(player.invulTicks, CONFIG.player.grab.air.ticks);
  target.aiState = 'grabbed';
  target.aiTicks = 0;
  target.hitstunTicks = 0;
  target.vx = 0;
  target.vy = 0;
  target.attackHits = [];
  delete target.drivenDown;
  target.facing = player.facing === 1 ? -1 : 1;
  return true;
}

/**
 * How far the chains have the enemy from where the hand held him, at tick `t` (px, `x` away from Kratos): out along the
 * bottom of an oval and back along the top. The scene draws him there, so what is seen is what happens.
 */
export function airSwing(t: number): { x: number; y: number } {
  const { swingTick, punchTick, swingPx, swingHeightPx } = CONFIG.player.grab.air;
  const k = Math.min(1, Math.max(0, (t - swingTick) / (punchTick - swingTick)));
  return { x: (swingPx * (1 - Math.cos(2 * Math.PI * k))) / 2, y: swingHeightPx * Math.sin(2 * Math.PI * k) };
}

/** One blow in the air hurts, but he always dies on the deck: the one that lands him takes what is left. */
function hurt(target: EntityState, damage: number): number {
  const dealt = Math.min(damage, Math.max(0, target.hp - 1));
  if (dealt > 0) damageEnemy(target, dealt, 0);
  target.aiState = 'grabbed';
  return dealt;
}

/** One tick of the air grab. Returns the damage dealt on it. */
export function stepAirGrab(player: EntityState, targets: readonly EntityState[]): number {
  const air = CONFIG.player.grab.air;
  const target = targets.find((t) => t.id === player.grabTargetId);
  player.grabTicks += 1;
  const t = player.grabTicks;
  let dealt = 0;
  if (target && t <= air.punchTick) {
    // the lower of the two goes up to the other over the reach, and they hang there
    const left = Math.max(1, air.reachTicks - t + 1);
    if (t <= air.reachTicks && target.y < player.y) player.y += (target.y - player.y) / left;
    const swing = airSwing(t);
    const x = player.x + player.facing * (air.holdPx + swing.x);
    const closing = t < air.reachTicks ? 1 / left : 1;
    target.x += (x - target.x) * closing;
    target.y += (player.y + swing.y - target.y) * closing;
    target.vx = 0;
    target.vy = 0;
    target.grounded = false;
    player.vy = 0;
    if (t === air.stabTick) dealt = hurt(target, air.stabDamage);
    if (t === air.punchTick) {
      dealt = hurt(target, air.punchDamage);
      target.aiState = 'juggle';
      target.aiTicks = 0;
      target.vy = air.driveVy;
      target.drivenDown = 'falling';
    }
  }
  if (t >= air.ticks || (t > air.punchTick && player.grounded) || !target) {
    player.grabPhase = 'none';
    player.grabTicks = 0;
    player.grabTargetId = null;
  }
  return dealt;
}
