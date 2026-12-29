import { CONFIG } from '../config';
import type { Platform } from './scenarios';
import { isOnKratos, type KratosActs, NO_ACTS } from './kratosPose';
import { materialAt } from './strike';
import type { ArrowState, ContactNotice, EntityState } from './types';

/**
 * Simulación determinista de la IA del Arquero No-Muerto (Undead Archer).
 *
 * Estados de la máquina determinista:
 * - `idle`: reposo si Kratos está más allá de `aggroRange` (260 px).
 * - `reposition`: gestión activa de distancia (kiteo):
 *   - Si dist < 110 px: retrocede a 50 px/s alejándose de Kratos.
 *   - Si dist > 180 px: avanza a 40 px/s acercándose a Kratos.
 *   - Si dist en [110..180] px y `attackCooldownTicks === 0`: transiciona a `aim`.
 * - `aim`: tensado y anticipación (telegraph visual) durante 24 ticks (400 ms)
 *   con velocidad 0 y ojo amatista resplandeciente. Si Kratos lo golpea aquí,
 *   se cancela el tiro inmediatamente a `hitstun`.
 * - `shoot`: suelta explosiva de la cuerda (8 ticks). Dispara una flecha en el tick 0.
 * - `recover`: reposo post-disparo (24 ticks) antes de volver a reposicionarse.
 * - `hitstun`: aturdimiento por Cuchillas del Caos (16 ticks).
 * - `juggle`: suspensión aérea inducida por Ascensión (transiciona a hitstun al aterrizar).
 * - `death`: desmoronamiento cadavérico sobre la cubierta y eclosión de orbes.
 */
export function stepArcher(
  enemy: EntityState,
  player: EntityState | undefined,
  platforms: readonly Platform[],
  _dt: number,
  spawnArrow: (x: number, y: number, vx: number, vy?: number) => void,
  /** The room he has to retreat, and whether it is his turn to aim (only the ones on high ground wait for it). */
  { minX, maxX, mayAim }: ArcherPlace = { minX: CONFIG.combat.target.minX, maxX: CONFIG.combat.target.maxX, mayAim: true },
): void {
  if (enemy.kind !== 'archer') {
    return;
  }

  // Descuento de enfriamiento de ataque
  if (enemy.attackCooldownTicks > 0) {
    enemy.attackCooldownTicks -= 1;
  }

  // Past the edge of his platform, pushed or dead, there is nothing under his feet: he falls (in a hold, Kratos has him).
  if (enemy.grounded && enemy.aiState !== 'grabbed' && platforms.length > 0 && !isSupported(enemy, platforms)) {
    enemy.grounded = false;
  }

  // Estado de muerte: permanece inerte en la cubierta
  if (enemy.aiState === 'death') {
    if (!enemy.thrownDead || enemy.grounded) enemy.vx = 0;
    return;
  }

  // Estado de suspensión aérea (juggle): Kratos lo elevó con Ascensión o golpe aéreo
  if (enemy.aiState === 'juggle') {
    enemy.aiTicks += 1;
    if (enemy.grounded && enemy.vy >= 0) {
      enemy.aiState = 'hitstun';
      enemy.aiTicks = 0;
      enemy.hitstunTicks = 12;
      enemy.vx = 0;
    }
    return;
  }

  // Estado de impacto terrestre (hitstun)
  if (enemy.aiState === 'hitstun') {
    enemy.aiTicks += 1;
    if (enemy.hitstunTicks <= 0) {
      enemy.aiState = 'reposition';
      enemy.aiTicks = 0;
      enemy.vx = 0;
    }
    return;
  }

  // On his way down he neither walks nor aims
  if (!enemy.grounded && enemy.aiState === 'reposition') {
    enemy.vx = 0;
    return;
  }

  // Si no hay jugador o el jugador está inhabilitado
  if (!player || player.isDead) {
    enemy.vx = 0;
    enemy.aiState = 'idle';
    return;
  }

  const dx = player.x - enemy.x;
  const dist = Math.abs(dx);
  const dirToPlayer: -1 | 1 = dx >= 0 ? 1 : -1;

  // Estado de tensado y anticipación (aim / telegraph de 24 ticks)
  if (enemy.aiState === 'aim') {
    enemy.vx = 0;
    enemy.facing = dirToPlayer;
    enemy.aiTicks += 1;

    if (enemy.aiTicks >= CONFIG.enemy.archer.aimTicks) {
      enemy.aiState = 'shoot';
      enemy.aiTicks = 0;
      const arrowX = enemy.x + enemy.facing * 16;
      const arrowY = enemy.y - 24;
      const { vx, vy } = shotAt(enemy, player);
      spawnArrow(arrowX, arrowY, vx, vy);
    }
    return;
  }

  // Estado de suelta explosiva (shoot de 8 ticks)
  if (enemy.aiState === 'shoot') {
    enemy.vx = 0;
    enemy.aiTicks += 1;
    if (enemy.aiTicks >= CONFIG.enemy.archer.shootTicks) {
      enemy.aiState = 'recover';
      enemy.aiTicks = 0;
      enemy.attackCooldownTicks = isOnPost(enemy) ? CONFIG.enemy.archer.postCooldownTicks : CONFIG.enemy.archer.cooldownTicks;
    }
    return;
  }

  // Estado de recuperación post-disparo (recover de 24 ticks)
  if (enemy.aiState === 'recover') {
    enemy.vx = 0;
    enemy.facing = dirToPlayer;
    enemy.aiTicks += 1;
    if (enemy.aiTicks >= CONFIG.enemy.archer.recoveryTicks) {
      enemy.aiState = 'reposition';
      enemy.aiTicks = 0;
    }
    return;
  }

  const aggroRange = enemy.alertRange ?? CONFIG.enemy.archer.aggroRange;

  // Estado de reposo (idle)
  if (enemy.aiState === 'idle') {
    if (dist <= aggroRange) {
      enemy.aiState = 'reposition';
      enemy.aiTicks = 0;
      enemy.facing = dirToPlayer;
    } else {
      enemy.vx = 0;
    }
    return;
  }

  // Estado de reposicionamiento y distanciamiento (reposition / kite)
  if (enemy.aiState === 'reposition') {
    enemy.facing = dirToPlayer;
    enemy.aiTicks += 1;

    if (dist > aggroRange) {
      enemy.aiState = 'idle';
      enemy.aiTicks = 0;
      enemy.vx = 0;
      return;
    }

    const canShoot = enemy.attackCooldownTicks <= 0;
    if (isOnPost(enemy)) {
      enemy.vx = 0;
      if (canShoot && mayAim) {
        enemy.aiState = 'aim';
        enemy.aiTicks = 0;
      }
      return;
    }
    const inPreferredRange =
      dist >= CONFIG.enemy.archer.preferredDistanceMin &&
      dist <= CONFIG.enemy.archer.preferredDistanceMax;

    // Si está acorralado contra los extremos del escenario mientras intenta retroceder
    const isCornered =
      (enemy.facing === 1 && enemy.x <= minX + 10) ||
      (enemy.facing === -1 && enemy.x >= maxX - 10);

    if (canShoot && (inPreferredRange || (isCornered && dist < CONFIG.enemy.archer.preferredDistanceMin))) {
      enemy.aiState = 'aim';
      enemy.aiTicks = 0;
      enemy.vx = 0;
      return;
    }

    if (dist < CONFIG.enemy.archer.preferredDistanceMin) {
      // Demasiado cerca -> retroceder
      enemy.vx = -dirToPlayer * CONFIG.enemy.archer.retreatSpeed;
    } else if (dist > CONFIG.enemy.archer.preferredDistanceMax) {
      // Demasiado lejos -> avanzar
      enemy.vx = dirToPlayer * CONFIG.enemy.archer.advanceSpeed;
    } else {
      // En rango preferido pero esperando cooldown
      enemy.vx = 0;
      if (canShoot) {
        enemy.aiState = 'aim';
        enemy.aiTicks = 0;
      }
    }
    return;
  }
}

export interface ArcherPlace {
  readonly minX: number;
  readonly maxX: number;
  readonly mayAim: boolean;
}

/** Whether there is a platform right under his feet. */
function isSupported(enemy: Readonly<EntityState>, platforms: readonly Platform[]): boolean {
  return platforms.some((p) => p.yTop === enemy.y && enemy.x >= p.x1 && enemy.x <= p.x2);
}

/** Up on the platform he was sent to: he stands there and shoots at whatever height Kratos is. */
export function isOnPost(enemy: Readonly<EntityState>): boolean {
  return enemy.post !== undefined && enemy.grounded && enemy.y === enemy.post;
}

/** Velocity of the arrow he would let go now: level, or from his post towards Kratos' chest, never steeper than 45 degrees. */
export function shotAt(enemy: Readonly<EntityState>, player: Readonly<EntityState>): { vx: number; vy: number } {
  const { arrowSpeed } = CONFIG.enemy.archer;
  if (!isOnPost(enemy)) return { vx: enemy.facing * arrowSpeed, vy: 0 };
  const run = Math.max(1, Math.abs(player.x - (enemy.x + enemy.facing * 16)));
  const slope = Math.max(-1, Math.min(1, (player.y - 26 - (enemy.y - 24)) / run));
  const vx = arrowSpeed / Math.hypot(1, slope);
  return { vx: enemy.facing * vx, vy: vx * slope };
}

/** The drawn arrow: how far its head is from its middle (px). Its front half hits; the feathers behind do not. */
const ARROW_HEAD = 9;
/** How deep the head goes into the drawing of Kratos where the arrow ends, and how far it may still go to get there (px). */
const SINK_PX = 3;
const REACH_PX = 8;

/** Whether the front half of the arrow touches Kratos as he is drawn. */
function touchesKratos(arrow: Readonly<ArrowState>, player: Readonly<EntityState>, acts: KratosActs): boolean {
  const speed = Math.hypot(arrow.vx, arrow.vy) || 1;
  for (let along = 0; along <= ARROW_HEAD; along += 1) {
    if (isOnKratos(player, acts, arrow.x + (arrow.vx / speed) * along, arrow.y + (arrow.vy / speed) * along)) return true;
  }
  return false;
}

/**
 * Ends the arrow on Kratos. It moves several pixels per tick and a hit changes his pose at once, so it is moved along its
 * flight to where its head has just gone into the drawing he shows now.
 */
function endOnKratos(arrow: ArrowState, player: Readonly<EntityState>, acts: KratosActs, dt: number): void {
  arrow.active = false;
  arrow.touched = true;
  const speed = Math.hypot(arrow.vx, arrow.vy) || 1;
  const [ux, uy] = [arrow.vx / speed, arrow.vy / speed];
  for (let move = -Math.floor(speed * dt); move <= REACH_PX; move += 1) {
    const inside = ARROW_HEAD - SINK_PX + move;
    if (!isOnKratos(player, acts, arrow.x + ux * inside, arrow.y + uy * inside)) continue;
    arrow.x += ux * move;
    arrow.y += uy * move;
    return;
  }
}

/**
 * Simulación y resolución física y de combate de las flechas activas:
 * - Movimiento en línea recta a `arrowSpeed`.
 * - Contacto con Kratos: la flecha dibujada toca la silueta del cuadro que él muestra (`kratosPose.ts`).
 * - Evasión por rodada o invulnerabilidad post-daño (flecha atraviesa / se desactiva sin daño).
 * - Reflejo por Parry: invierte velocidad (x1.5), se vuelve proyectil aliado.
 * - Guardia activa: absorbe el impacto con 85% de mitigación (1-2 HP residual).
 * - Impacto directo a Kratos: 10 de daño, knockback y aturdimiento.
 * - Impacto de flecha reflejada contra agresor: 20 de daño y 36 ticks de aturdimiento.
 */
export function stepArrows(
  arrows: ArrowState[],
  player: EntityState | undefined,
  targets: readonly EntityState[],
  dt: number,
  /** Width of the place, where an arrow that hits nobody goes on for 20 px more. */
  width: number = CONFIG.internal.width,
  /** The deck, where an arrow shot downwards ends. */
  floorY = Infinity,
  acts: KratosActs = NO_ACTS,
): ContactNotice[] {
  const contacts: ContactNotice[] = [];
  for (let i = 0; i < arrows.length; i += 1) {
    const arrow = arrows[i];
    if (!arrow.active) continue;

    arrow.x += arrow.vx * dt;
    arrow.y += arrow.vy * dt;
    arrow.ageTicks += 1;

    // Límite de vida útil
    if (arrow.ageTicks >= CONFIG.enemy.archer.arrowLifetimeTicks) {
      arrow.active = false;
      continue;
    }

    // Límites del escenario
    if (arrow.x < -20 || arrow.x > width + 20 || arrow.y > floorY) {
      arrow.active = false;
      continue;
    }

    // 1. Flecha enemiga contra Kratos (no reflejada)
    if (!arrow.reflected && player && !player.isDead) {
      if (touchesKratos(arrow, player, acts)) {
        // Evasión por rodada (i-frames) o invulnerabilidad post-daño
        if (player.invulTicks > 0 || player.hurtInvulTicks > 0) {
          endOnKratos(arrow, player, acts, dt);
          continue;
        }

        // Desvío perfecto (Parry)
        const frontal = arrow.vx * player.facing <= 0;
        if (player.guardPhase === 'active' && player.parryActive && frontal) {
          player.parryContacts = (player.parryContacts ?? 0) + 1;
          arrow.reflected = true;
          arrow.vx = -arrow.vx * CONFIG.enemy.archer.parryReflectSpeedMult;
          if (arrow.vy !== 0) arrow.vy = -arrow.vy * CONFIG.enemy.archer.parryReflectSpeedMult;
          arrow.x += arrow.vx * dt; // Paso inmediato en la nueva dirección
          continue;
        }

        // A frontal arrow is stopped by sustained guard without damage.
        if (player.guardPhase === 'active' && frontal) {
          player.vx = player.facing * -20;
          endOnKratos(arrow, player, acts, dt);
          contacts.push({ blow: 'guard', material: 'steel', x: arrow.x, y: arrow.y });

          if (player.hp === 0) {
            player.isDead = true;
            player.vx = 0;
            player.guardPhase = 'none';
            player.guardTicks = 0;
            player.parryActive = false;
          }
          continue;
        }

        // Impacto directo a Kratos desprotegido
        const damageDealt = CONFIG.enemy.archer.arrowDamage;
        player.hp = Math.max(0, player.hp - damageDealt);

        player.hitstunTicks = CONFIG.player.damage.hurtHitstunTicks;
        player.hurtInvulTicks = CONFIG.player.damage.hurtInvulTicks;
        player.vx = (arrow.vx > 0 ? 1 : -1) * CONFIG.player.damage.knockbackVx;
        endOnKratos(arrow, player, acts, dt);

        if (player.hp === 0) {
          player.isDead = true;
          player.vx = 0;
        }
        continue;
      }
    }

    // 2. Flecha reflejada por Parry contra los enemigos
    if (arrow.reflected) {
      for (let j = 0; j < targets.length; j += 1) {
        const target = targets[j];
        if (target.aiState === 'death') continue;

        const hitX = Math.abs(arrow.x - target.x) <= 16;
        const hitY = Math.abs(arrow.y - (target.y - 18)) <= 24;

        if (hitX && hitY) {
          const reflectedDamage = 20;
          contacts.push({ blow: 'arrow', material: materialAt(target, arrow.y), x: arrow.x, y: arrow.y });
          target.hp = Math.max(0, target.hp - reflectedDamage);
          target.vx = Math.sign(arrow.vx) * 80;
          target.hitstunTicks = CONFIG.enemy.archer.parryStunTicks;

          if (target.hp <= 0) {
            target.isDead = true;
            target.aiState = 'death';
            target.aiTicks = 0;
            target.vx = Math.sign(arrow.vx) * 35;
          } else {
            target.aiState = 'hitstun';
            target.aiTicks = 0;
          }

          arrow.active = false;
          break;
        }
      }
    }
  }
  return contacts;
}
