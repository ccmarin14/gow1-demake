import { CONFIG } from '../config';
import { damageEnemy } from './damage';
import { GRAB_EXITS, isGrabbing } from './grab';
import type { EntityState, GameAction } from './types';

/** Shared wave front: presentation and damage must advance at the same rate. */
export function magicWaveRadiusAtTick(tick: number): number {
  const spell = CONFIG.player.magic.poseidonsRage;
  return ((tick + 1) * spell.radius) / spell.activeTicks;
}

/** Full height passed to Phaser's strokeEllipse, whose width/height are diameters. */
export function magicWaveHeightPx(radius: number): number {
  const cfg = CONFIG.vfx.magicWave;
  return cfg.waveHeightPx + radius * cfg.waveHeightGrowthPerPx;
}

/** Half-height of the damage ellipse, matching the drawn ground wave exactly. */
export function magicWaveHalfHeightPx(radius: number): number {
  return magicWaveHeightPx(radius) / 2;
}

export interface MagicHitResult {
  hitTargets: string[];
  totalDamage: number;
  kills: string[];
}

export function isCastingMagic(entity: EntityState): boolean {
  return entity.magicPhase !== 'none';
}

/** Whether Kratos has been given the *Ira de Poseidón*, mana aside: what the HUD and the menus show. */
export function ownsMagic(player: Readonly<EntityState>): boolean {
  return player.magicUnlocked !== false;
}

/** Whether Kratos can cast at all, whatever he is doing: the one gate every cast goes through. */
function hasMagic(player: Readonly<EntityState>): boolean {
  return ownsMagic(player) && player.mp >= CONFIG.player.magic.poseidonsRage.cost;
}

/** Whether pressing magic now would cast it. */
export function canStartMagic(player: EntityState): boolean {
  return !player.isDead && player.hitstunTicks <= 0 && player.magicPhase === 'none' && hasMagic(player);
}

/** What cuts the recovery short: the presses that cut the end of a grab, or another cast. */
const MAGIC_EXITS: readonly GameAction[] = [...GRAB_EXITS, 'magic'];

/** Up in the air the cast has spent his jumps and there is nothing to roll on: only what can really start lets him go. */
const AIR_EXITS: readonly GameAction[] = ['light-attack', 'heavy-attack', 'magic'];

/** The action pressed, if it can start from here. */
function exitPressed(player: Readonly<EntityState>, inputActions: readonly GameAction[]): GameAction | undefined {
  const exits = player.grounded ? MAGIC_EXITS : AIR_EXITS;
  return exits.find((action) => inputActions.includes(action) && (action !== 'magic' || hasMagic(player)));
}

/**
 * Remembers the last action pressed as the wave dies, until the recovery can be cut short (`leaveMagic`). Called by the
 * world also while the hitstop freezes the tick. With a soldier held the press belongs to the grab, which answers it on
 * its own tick: keeping it here too would play it twice.
 */
export function bufferMagicExit(player: EntityState, inputActions: readonly GameAction[]): void {
  const cfg = CONFIG.player.magic.poseidonsRage;
  const dying = player.magicPhase === 'recovery'
    || (player.magicPhase === 'active' && player.magicTicks >= cfg.activeTicks - cfg.exitKeepTicks);
  if (!dying || isGrabbing(player)) return;
  const pressed = exitPressed(player, inputActions);
  if (pressed) player.magicBuffer = pressed;
}

/**
 * Ends the recovery early when the player pressed something, or holds the guard, and Kratos is back on the deck. Every
 * shock has been dealt by then. Returns the action to run on this same tick, or null when the cast goes on.
 */
export function leaveMagic(player: EntityState, guardHeld: boolean): GameAction | null {
  if (player.magicPhase !== 'recovery' || player.magicTicks < CONFIG.player.magic.poseidonsRage.exitRecoveryTick) return null;
  const action = player.magicBuffer ?? (guardHeld && player.grounded ? 'guard' : null);
  if (!action) return null;
  player.magicPhase = 'none';
  player.magicTicks = 0;
  // the protection of the cast ends with it: what comes next is as exposed as always
  player.invulTicks = 0;
  delete player.magicBuffer;
  return action;
}

export function startMagic(player: EntityState): boolean {
  const cfg = CONFIG.player.magic.poseidonsRage;
  if (!canStartMagic(player)) {
    return false;
  }

  // Deduce maná de inmediato
  player.mp -= cfg.cost;
  player.magicPhase = 'startup';
  player.magicTicks = 0;
  player.magicHitIds = [];
  player.magicNextHitTick = {};
  delete player.magicBuffer;
  if (!player.grounded) {
    // Casting in the air consumes any remaining jump until the next landing.
    player.jumpsUsed = CONFIG.player.vertical.maxJumps;
    player.coyoteTicks = 0;
    player.jumpBufferTicks = 0;
  }
  player.vx = 0;
  player.vy = 0;

  // Cancela rodada o guardia
  player.rollPhase = 'none';
  player.rollTicks = 0;
  player.guardPhase = 'none';
  player.guardTicks = 0;
  player.parryActive = false;

  // Super-armadura e invulnerabilidad garantizada durante el conjuro completo
  const totalSpellTicks = cfg.startupTicks + cfg.activeTicks + cfg.recoveryTicks;
  player.invulTicks = Math.max(player.invulTicks, totalSpellTicks);

  return true;
}

/**
 * Simulación y ejecución de la magia 'Ira de Poseidón' (Poseidon's Rage):
 * - Startup (11 ticks): hincado de rodillas y anclaje de espadas.
 * - Active (56 ticks): onda eléctrica en el suelo que se expande hasta 90 px.
 *   Cada enemigo recibe el primer impacto cuando el frente lo alcanza y, si
 *   sigue dentro de la elipse, otro cada `hitIntervalTicks` (BL-51): el que
 *   está en los pies de Kratos recibe los 14 del hechizo, el que está lejos
 *   recibe menos porque la onda llega tarde.
 * - Recovery (17 ticks): retirada de espadas y retorno al control normal; una pulsación la corta (`leaveMagic`).
 */
export function stepMagic(
  player: EntityState,
  wantsMagicEdge: boolean,
  targets: readonly EntityState[],
  onEnemyKilled?: (enemy: EntityState) => void,
): MagicHitResult {
  const result: MagicHitResult = {
    hitTargets: [],
    totalDamage: 0,
    kills: [],
  };

  const cfg = CONFIG.player.magic.poseidonsRage;

  // 1. Intento de invocación
  if (player.magicPhase === 'none') {
    if (wantsMagicEdge) {
      startMagic(player);
    }
    return result;
  }

  // Mantener super-armadura e inmovilidad mientras la magia esté activa
  if (player.invulTicks < 2) {
    player.invulTicks = 2;
  }
  player.vx = 0;

  // 2. Fase de Startup (8 ticks)
  if (player.magicPhase === 'startup') {
    player.magicTicks += 1;
    if (player.magicTicks >= cfg.startupTicks) {
      player.magicPhase = 'active';
      player.magicTicks = 0;
    }
    return result;
  }

  // 3. Fase Activa: el círculo 3D es una onda en el suelo. En 2D su frente
  // avanza desde los pies de Kratos hacia ambos lados. Cada enemigo recibe un
  // impacto cuando el frente lo alcanza y otro cada `hitIntervalTicks` mientras
  // siga dentro de la elipse, como los impactos repetidos del original.
  if (player.magicPhase === 'active') {
    const reached = player.magicHitIds ?? (player.magicHitIds = []);
    const nextHitTick = player.magicNextHitTick ?? (player.magicNextHitTick = {});
    const waveRadius = magicWaveRadiusAtTick(player.magicTicks);
    const waveHalfHeight = magicWaveHalfHeightPx(waveRadius);

    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      if (target.isDead || target.aiState === 'death' || target.aiState === 'hydra_defeat') {
        continue;
      }
      // Only the first reach is recorded: the presentation uses it to spawn
      // one burst and one crackle per enemy instead of one per shock.
      const readyAtTick = nextHitTick[target.id] ?? 0;
      if (player.magicTicks < readyAtTick) {
        continue;
      }

      const targetEffectiveX = target.kind === 'hydra'
        ? Math.min(target.x + CONFIG.enemy.hydra.body.halfWidth, Math.max(target.x - CONFIG.enemy.hydra.body.halfWidth, player.x))
        : target.x;
      const dx = targetEffectiveX - player.x;
      // The wave is drawn at the feet (groundY = player.y), so the damage
      // ellipse must be centred there too instead of at the sprite torso.
      // Cast in the air it runs under his feet and crosses the body of whoever stands lower, not only his feet.
      const bodyHeight = CONFIG.combat.target.halfHeight * 2;
      const dy = target.y > player.y ? Math.max(0, target.y - bodyHeight - player.y) : target.y - player.y;
      const inWave =
        (dx / waveRadius) ** 2 + (dy / waveHalfHeight) ** 2 <= 1;

      if (inWave) {
        if (!reached.includes(target.id)) {
          reached.push(target.id);
        }
        nextHitTick[target.id] = player.magicTicks + cfg.hitIntervalTicks;
        result.hitTargets.push(target.id);
        result.totalDamage += cfg.damagePerHit;
        if (damageEnemy(target, cfg.damagePerHit, cfg.stunTicksPerHit)) {
          result.kills.push(target.id);
          if (onEnemyKilled) {
            onEnemyKilled(target);
          }
        } else if (
          target.kind !== 'hydra' &&
          target.aiState !== 'knockdown' &&
          target.aiState !== 'get_up' &&
          target.aiState !== 'juggle'
        ) {
          // Like a blade hit, the shock interrupts the AI; hitstunTicks alone
          // is only a countdown and would leave the enemy free to attack.
          target.aiState = 'hitstun';
          target.aiTicks = 0;
        }
      }
    }

    player.magicTicks += 1;
    if (player.magicTicks >= cfg.activeTicks) {
      player.magicPhase = 'recovery';
      player.magicTicks = 0;
    }
    return result;
  }

  // 4. Fase de Recovery (12 ticks)
  if (player.magicPhase === 'recovery') {
    player.magicTicks += 1;
    if (player.magicTicks >= cfg.recoveryTicks) {
      player.magicPhase = 'none';
      player.magicTicks = 0;
      delete player.magicBuffer;
    }
    return result;
  }

  return result;
}
