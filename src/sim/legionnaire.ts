import { CONFIG } from '../config';
import { applyDamageToPlayer } from './damage';
import type { Platform } from './scenarios';
import type { EntityState } from './types';

/**
 * Simulación de la IA y conducta del Legionario No-Muerto (God of War 1 PS2 lore).
 *
 * Máquina de estados determinista gobernada por ticks fijos:
 * - `idle`: en reposo cuando el jugador está fuera del alcance de detección (`aggroRange`).
 * - `approach`: persecución a pie avanzando hacia Kratos (`speed` = 65 px/s) hasta `standoffRange`.
 * - `guard`: a media distancia se detiene con el escudo arriba (cuadros de reposo) un tiempo
 *   distinto por enemigo; cuando termina y hay turno libre (`maxAttackers`), avanza y ataca.
 * - `windup`: anticipación / telegraph visual con espada levantada y ojos llameantes (24 ticks = 400 ms).
 *   Si Kratos lo golpea durante el `windup`, se interrumpe inmediatamente a `hitstun`.
 * - `slash`: tajo agresivo hacia adelante (8 ticks). Puede ser esquivado con i-frames,
 *   desviado con *Parry* (generando aturdimiento largo de 32 ticks), o bloqueado con guardia.
 * - `recover`: recuperación post-ataque (16 ticks) antes de reanudar persecución.
 * - `hitstun`: aturdimiento por impacto de las Cuchillas del Caos.
 * - `juggle`: suspensión aérea inducida por Ascensión o remate sísmico.
 * - `death`: desmoronamiento cadavérico sobre la cubierta tras perder toda la vida (`hp <= 0`).
 */
export function stepLegionnaire(
  enemy: EntityState,
  player: EntityState | undefined,
  _platforms: readonly Platform[],
  dt: number,
  allies: readonly EntityState[] = [],
): void {
  if (enemy.kind !== 'legionnaire') {
    return;
  }
  if (enemy.aiState !== 'recover') enemy.blockedSlash = undefined;

  // Descuento de enfriamiento de ataque
  if (enemy.attackCooldownTicks > 0) {
    enemy.attackCooldownTicks -= 1;
  }

  // Estado de muerte: permanece inerte en la cubierta
  if (enemy.aiState === 'death') {
    if (!enemy.thrownDead || enemy.grounded) enemy.vx = 0;
    if (enemy.aiTicks > 0) {
      enemy.aiTicks += 1;
    }
    return;
  }

  // Estado de suspensión aérea (juggle): Kratos lo elevó con Ascensión o golpe aéreo
  if (enemy.aiState === 'juggle') {
    enemy.aiTicks += 1;
    // Si aterriza en el suelo, azota la cubierta y entra a derribo (knockdown, ESE-07)
    if (enemy.grounded && enemy.vy >= 0) {
      enemy.aiState = 'knockdown';
      enemy.aiTicks = 0;
      enemy.vx = 0;
    }
    return;
  }

  // Estado de derribo en el suelo (knockdown, ESE-07)
  if (enemy.aiState === 'knockdown') {
    enemy.vx = 0;
    enemy.aiTicks += 1;
    if (enemy.aiTicks >= CONFIG.enemy.legionnaire.knockdownTicks) {
      enemy.aiState = 'get_up';
      enemy.aiTicks = 0;
    }
    return;
  }

  // Estado de reincorporación (get_up, ESE-07)
  if (enemy.aiState === 'get_up') {
    enemy.vx = 0;
    enemy.aiTicks += 1;
    if (enemy.aiTicks >= CONFIG.enemy.legionnaire.getUpTicks) {
      enemy.aiState = 'approach';
      enemy.aiTicks = 0;
    }
    return;
  }

  // Estado de apresado / agarre por Kratos (grabbed, BL-06)
  if (enemy.aiState === 'grabbed') {
    enemy.vx = 0;
    enemy.vy = 0;
    enemy.aiTicks += 1;
    return;
  }

  // Estado de impacto terrestre (hitstun)
  if (enemy.aiState === 'hitstun') {
    enemy.aiTicks += 1;
    if (enemy.hitstunTicks <= 0) {
      enemy.aiState = 'approach';
      enemy.aiTicks = 0;
      enemy.vx = 0;
    }
    return;
  }

  // Si no hay jugador o el jugador está inhabilitado
  if (!player) {
    enemy.vx = 0;
    enemy.aiState = 'idle';
    return;
  }

  const dx = player.x - enemy.x;
  const dist = Math.abs(dx);
  const dirToPlayer: -1 | 1 = dx >= 0 ? 1 : -1;

  // Estado de debilitamiento / groggy explícito (si un escenario o jefe lo asigna):
  // Avanza tambaleándose lentamente hacia Kratos, sin atacar, exponiendo el remate contextual
  if (enemy.aiState === 'weakened') {
    enemy.aiTicks += 1;
    enemy.facing = dirToPlayer;
    enemy.vx = dirToPlayer * CONFIG.enemy.legionnaire.weakenedSpeed;
    return;
  }

  // Estado de anticipación (windup / telegraph)
  if (enemy.aiState === 'windup') {
    if (isBodyContact(enemy, player, dist)) {
      enemy.aiState = 'guard';
      enemy.aiTicks = 0;
      enemy.vx = 0;
      enemy.attackFacing = undefined;
      return;
    }
    enemy.vx = 0;
    enemy.facing = dirToPlayer;
    enemy.aiTicks += 1;

    if (enemy.aiTicks >= CONFIG.enemy.legionnaire.windupTicks) {
      enemy.aiState = 'slash';
      enemy.aiTicks = 0;
      enemy.attackHits = [];
      enemy.attackFacing = enemy.facing;
    }
    return;
  }

  // Heavy attack telegraph.
  if (enemy.aiState === 'heavy_windup') {
    if (isBodyContact(enemy, player, dist)) {
      enemy.aiState = 'guard';
      enemy.aiTicks = 0;
      enemy.vx = 0;
      enemy.attackFacing = undefined;
      return;
    }
    enemy.vx = 0;
    enemy.facing = dirToPlayer;
    enemy.aiTicks += 1;

    if (enemy.aiTicks >= CONFIG.enemy.legionnaire.heavyWindupTicks) {
      enemy.aiState = 'heavy_slash';
      enemy.aiTicks = 0;
      enemy.attackHits = [];
      enemy.attackFacing = enemy.facing;
    }
    return;
  }

  // Estado de tajo frontal (slash)
  if (enemy.aiState === 'slash') {
    enemy.aiTicks += 1;

    // Inercia hacia adelante en los primeros 5 ticks del tajo (embestida / paso al frente)
    if (enemy.aiTicks <= 5) {
      enemy.vx = enemy.facing * CONFIG.enemy.legionnaire.slashLungeSpeed;
    } else {
      enemy.vx = 0;
    }

    // Ventana activa de impacto (ticks 2 a 5 del tajo)
    if (enemy.aiTicks >= 2 && enemy.aiTicks <= 5 && !enemy.attackHits.includes(player.id)) {
      const slashReach = CONFIG.enemy.legionnaire.slashReach;
      const attackFacing = enemy.attackFacing ?? enemy.facing;
      const attackDx = (player.x - enemy.x) * attackFacing;
      const inReach = attackDx >= -CONFIG.enemy.legionnaire.contactAttackOverlapPx && attackDx <= slashReach;
      const inVerticalReach = Math.abs(player.y - enemy.y) <= 32;

      if (inReach && inVerticalReach) {
        enemy.attackHits.push(player.id);
        const impact = applyDamageToPlayer(player, enemy, CONFIG.enemy.legionnaire.slashDamage, { attackFacing });
        if (impact.blocked) {
          enterBlockedRecovery(enemy, player, attackFacing, 4);
          return;
        }
      }
    }

    if (enemy.aiTicks >= CONFIG.enemy.legionnaire.activeSlashTicks) {
      enemy.aiState = 'recover';
      enemy.aiTicks = 0;
      enemy.vx = 0;
    }
    return;
  }

  // Heavy attack; initial legionnaires cannot break guard.
  if (enemy.aiState === 'heavy_slash') {
    enemy.aiTicks += 1;

    // Inercia pesada hacia adelante en los primeros 6 ticks del tajo (embestida profunda)
    if (enemy.aiTicks <= 6) {
      enemy.vx = enemy.facing * CONFIG.enemy.legionnaire.heavySlashLungeSpeed;
    } else {
      enemy.vx = 0;
    }

    // Ventana activa de impacto (ticks 2 a 6 del tajo pesado)
    if (enemy.aiTicks >= 2 && enemy.aiTicks <= 6 && !enemy.attackHits.includes(player.id)) {
      const reach = CONFIG.enemy.legionnaire.heavyReach;
      const attackFacing = enemy.attackFacing ?? enemy.facing;
      const attackDx = (player.x - enemy.x) * attackFacing;
      const inReach = attackDx >= -CONFIG.enemy.legionnaire.contactAttackOverlapPx && attackDx <= reach;
      const inVerticalReach = Math.abs(player.y - enemy.y) <= 32;

      if (inReach && inVerticalReach) {
        enemy.attackHits.push(player.id);
        const impact = applyDamageToPlayer(player, enemy, CONFIG.enemy.legionnaire.heavyDamage, { attackFacing });
        if (impact.blocked) {
          enterBlockedRecovery(enemy, player, attackFacing, 6);
          return;
        }
      }
    }

    if (enemy.aiTicks >= CONFIG.enemy.legionnaire.heavyActiveTicks) {
      enemy.aiState = 'recover';
      enemy.aiTicks = 0;
      enemy.vx = 0;
    }
    return;
  }

  // Estado de recuperación tras el tajo (recover)
  if (enemy.aiState === 'recover') {
    enemy.vx = 0;
    enemy.aiTicks += 1;

    if (enemy.aiTicks >= CONFIG.enemy.legionnaire.recoveryTicks) {
      enemy.blockedSlash = undefined;
      enemy.aiState = 'approach';
      enemy.aiTicks = 0;
      enemy.attackCooldownTicks = CONFIG.enemy.legionnaire.cooldownTicks;
    }
    return;
  }

  const aggroRange = enemy.alertRange ?? CONFIG.enemy.legionnaire.aggroRange;

  // Estado de reposo o patrulla
  if (enemy.aiState === 'idle' || enemy.aiState === 'patrol') {
    if (dist <= aggroRange) {
      enemy.aiState = 'approach';
      enemy.aiTicks = 0;
      enemy.facing = dirToPlayer;
    } else if (enemy.aiState === 'patrol') {
      enemy.vx = enemy.facing * CONFIG.enemy.legionnaire.patrolSpeed;
      enemy.aiTicks += 1;
      if (enemy.aiTicks >= CONFIG.enemy.legionnaire.patrolWalkTicks) {
        enemy.aiState = 'idle';
        enemy.aiTicks = 0;
        enemy.vx = 0;
      }
    } else {
      // Estado 'idle': permanece en guardia/observación y rota hacia el nuevo sentido al patrullar
      enemy.vx = 0;
      enemy.aiTicks += 1;
      if (enemy.aiTicks >= CONFIG.enemy.legionnaire.patrolIdleTicks) {
        enemy.aiState = 'patrol';
        enemy.aiTicks = 0;
        enemy.facing = enemy.facing === 1 ? -1 : 1;
        enemy.vx = enemy.facing * CONFIG.enemy.legionnaire.patrolSpeed;
      }
    }
    return;
  }

  // Estado de persecución (approach)
  if (enemy.aiState === 'approach') {
    enemy.facing = dirToPlayer;

    if (dist > aggroRange) {
      enemy.aiState = 'idle';
      enemy.aiTicks = 0;
      enemy.vx = 0;
    } else if (dist <= CONFIG.enemy.legionnaire.standoffRange) {
      enemy.vx = 0;
      enterGuard(enemy);
    } else {
      // Desplazamiento activo hacia Kratos
      enemy.vx = enemy.facing * CONFIG.enemy.legionnaire.speed;
      enemy.aiTicks += 1;
    }
    return;
  }

  // Estado de guardia: espera a media distancia y avanza solo cuando le toca
  if (enemy.aiState === 'guard') {
    if ((enemy.grabBreakFreeTicks ?? 0) > 0) {
      enemy.grabBreakFreeTicks = (enemy.grabBreakFreeTicks ?? 0) - 1;
      enemy.aiTicks += 1;
      return;
    }

    enemy.facing = dirToPlayer;
    if (dist > CONFIG.enemy.legionnaire.standoffRange + CONFIG.enemy.legionnaire.standoffSlack) {
      enemy.aiState = 'approach';
      enemy.aiTicks = 0;
      enemy.vx = 0;
    } else if (enemy.attackCooldownTicks > 0 || !hasTurn(enemy, allies)) {
      enemy.vx = 0;
    } else if (
      dist <= CONFIG.enemy.legionnaire.attackRange &&
      dist >= CONFIG.enemy.legionnaire.contactGapPx
    ) {
      // Si Kratos sostiene guardia pasiva o por alternancia de ataques, desata el ataque pesado rompeguardias (ESE-04)
      const wantsHeavy = player.guardPhase === 'active' || (enemy.attackChain % 2 === 1);
      enemy.aiState = wantsHeavy ? 'heavy_windup' : 'windup';
      enemy.aiTicks = 0;
      enemy.vx = 0;
      enemy.attackChain += 1;
      enemy.attackFacing = undefined;
    } else {
      const stepToContact = dt > 0
        ? Math.max(0, dist - CONFIG.enemy.legionnaire.contactGapPx) / dt
        : CONFIG.enemy.legionnaire.speed;
      enemy.vx = enemy.facing * Math.min(CONFIG.enemy.legionnaire.speed, stepToContact);
    }
  }
}

function enterBlockedRecovery(enemy: EntityState, player: EntityState, direction: -1 | 1, distance: number): void {
  enemy.aiState = 'recover';
  enemy.aiTicks = 0;
  enemy.vx = 0;
  enemy.blockedSlash = true;
  player.guardRecoilPx = direction * Math.max(distance, Math.abs(player.guardRecoilPx ?? 0));
  player.legionnaireBlocks = (player.legionnaireBlocks ?? 0) + 1;
}

function isBodyContact(enemy: EntityState, player: EntityState, distance: number): boolean {
  return (
    enemy.grounded &&
    player.grounded &&
    distance < CONFIG.enemy.legionnaire.contactGapPx &&
    Math.abs(enemy.y - player.y) <= 32
  );
}

/** Starts the guard hold: a fixed beat per enemy, so a crowd does not move as one. */
function enterGuard(enemy: EntityState): void {
  if (enemy.aiState !== 'guard') {
    const { holdTicksMin, holdTicksSpan } = CONFIG.enemy.legionnaire;
    enemy.aiState = 'guard';
    enemy.aiTicks = 0;
    enemy.attackCooldownTicks = Math.max(enemy.attackCooldownTicks, holdTicksMin + (idHash(enemy.id) % holdTicksSpan));
  }
}

/** Fewer than `maxAttackers` other legionnaires are in `windup`, `slash`, `heavy_windup` or `heavy_slash`. */
function hasTurn(enemy: EntityState, allies: readonly EntityState[]): boolean {
  let busy = 0;
  for (const other of allies) {
    if (
      other !== enemy &&
      other.kind === 'legionnaire' &&
      (other.aiState === 'windup' ||
        other.aiState === 'slash' ||
        other.aiState === 'heavy_windup' ||
        other.aiState === 'heavy_slash')
    ) {
      busy += 1;
    }
  }
  return busy < CONFIG.enemy.legionnaire.maxAttackers;
}

function idHash(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
}
