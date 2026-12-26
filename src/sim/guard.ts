import { CONFIG } from '../config';
import type { EntityState } from './types';

/** Whether a world-space attacker is in front of the player. */
export function isInGuardFront(player: EntityState, attackerX: number, attackFacing?: -1 | 1): boolean {
  if (attackFacing !== undefined) return attackFacing === -player.facing;
  return (attackerX - player.x) * player.facing >= 0;
}

export function startGuard(entity: EntityState): void {
  if (entity.guardPhase !== 'none' || !entity.grounded) {
    return;
  }
  const startup = CONFIG.player.guard.startupTicks;
  if (startup > 0) {
    entity.guardPhase = 'startup';
    entity.guardTicks = 0;
    entity.parryActive = false;
  } else {
    entity.guardPhase = 'active';
    entity.guardTicks = 0;
    entity.parryActive = CONFIG.player.guard.parryWindowTicks > 0;
  }
  entity.vx = 0;
}

/** R1: the blades come up already turning blows away. */
export function startCounter(entity: EntityState): void {
  entity.guardPhase = 'active';
  entity.guardTicks = 0;
  entity.parryActive = true;
  entity.counterFrom = entity.parryContacts ?? 0;
  entity.vx = 0;
}

/** Whether Kratos pays for R1: out, and with nothing turned away so far. */
export function isCounterCommitted(entity: EntityState): boolean {
  return entity.counterFrom !== undefined && (entity.parryContacts ?? 0) === entity.counterFrom;
}

function stepCounter(entity: EntityState): void {
  const { windowTicks, missTicks } = CONFIG.player.guard.counter;
  entity.guardTicks += 1;
  if (entity.guardPhase === 'active' && entity.guardTicks > windowTicks) {
    entity.parryActive = false;
    entity.guardTicks = 1;
    entity.guardPhase = isCounterCommitted(entity) ? 'recovery' : 'none';
  } else if (entity.guardPhase === 'recovery' && entity.guardTicks > missTicks) {
    entity.guardPhase = 'none';
  }
}

export function stepGuard(entity: EntityState, wantsGuard: boolean): void {
  if (entity.counterFrom !== undefined) {
    if (entity.grounded && entity.hitstunTicks <= 0) stepCounter(entity);
    else entity.guardPhase = 'none';
  }
  if (!entity.grounded || entity.guardPhase === 'none') {
    entity.guardPhase = 'none';
    entity.guardTicks = 0;
    entity.parryActive = false;
    delete entity.counterFrom;
    return;
  }
  if (entity.counterFrom !== undefined) return;

  // A tap, however short, opens the whole parry window: the guard comes down once it has closed.
  const drops = !wantsGuard && entity.hitstunTicks > 0;
  if (entity.guardPhase === 'startup') {
    if (drops) {
      entity.guardPhase = 'recovery';
      entity.guardTicks = 0;
      entity.parryActive = false;
      return;
    }
    entity.guardTicks += 1;
    if (entity.guardTicks > CONFIG.player.guard.startupTicks) {
      entity.guardPhase = 'active';
      entity.guardTicks = 1;
      entity.parryActive = entity.guardTicks <= CONFIG.player.guard.parryWindowTicks;
    }
    return;
  }

  if (entity.guardPhase === 'active') {
    if (drops || (!wantsGuard && entity.guardTicks >= CONFIG.player.guard.parryWindowTicks)) {
      entity.guardPhase = 'recovery';
      entity.guardTicks = 0;
      entity.parryActive = false;
      return;
    }
    entity.guardTicks += 1;
    entity.parryActive = entity.guardTicks <= CONFIG.player.guard.parryWindowTicks;
    return;
  }

  if (entity.guardPhase === 'recovery') {
    entity.parryActive = false;
    entity.guardTicks += 1;
    if (entity.guardTicks >= CONFIG.player.guard.recoveryTicks) {
      entity.guardPhase = 'none';
      entity.guardTicks = 0;
    }
    return;
  }
}

export function isGuarding(entity: EntityState): boolean {
  return entity.guardPhase !== 'none';
}

export function isParrying(entity: EntityState): boolean {
  return entity.guardPhase === 'active' && entity.parryActive;
}
