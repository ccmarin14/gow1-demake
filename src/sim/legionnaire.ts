import { CONFIG } from '../config';
import { applyDamageToPlayer } from './damage';
import type { Platform } from './scenarios';
import { temperOf } from './temper';
import type { EntityState } from './types';

/**
 * Simulación de la IA y conducta del Legionario No-Muerto (God of War 1 PS2 lore).
 *
 * Máquina de estados determinista gobernada por ticks fijos:
 * - `idle`: en reposo cuando el jugador está fuera del alcance de detección (`aggroRange`).
 * - `approach`: persecución a pie avanzando hacia Kratos (`speed`) hasta `standoffRange`.
 * - `guard`: a media distancia se detiene con el escudo arriba (cuadros de reposo) un tiempo
 *   distinto por enemigo; cuando termina y hay turno libre (`maxAttackers`), avanza y ataca.
 *   In a crowd they queue on each side of Kratos and their blows fall at least `impactGapTicks` apart.
 * - `windup`: anticipación / telegraph visual con espada levantada y ojos llameantes (24 ticks = 400 ms).
 *   He aims as the sword goes up, and a blow begun is not called off because Kratos moves.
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
  platforms: readonly Platform[],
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
      resumeFight(enemy, player);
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
      resumeFight(enemy, player);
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
    stepWindup(enemy, dx, CONFIG.enemy.legionnaire.windupTicks, 'slash');
    return;
  }

  // Heavy attack telegraph.
  if (enemy.aiState === 'heavy_windup') {
    stepWindup(enemy, dx, CONFIG.enemy.legionnaire.heavyWindupTicks, 'heavy_slash');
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
      const inVerticalReach = Math.abs(player.y - enemy.y) <= CONFIG.enemy.legionnaire.verticalReachPx;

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
      const inVerticalReach = Math.abs(player.y - enemy.y) <= CONFIG.enemy.legionnaire.verticalReachPx;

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
      enemy.attackCooldownTicks = temperOf(enemy).cooldownTicks;
      resumeFight(enemy, player);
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

  if (enemy.aiState === 'approach' || enemy.aiState === 'guard') {
    const ledge = platforms.find((p) => p.yTop === enemy.y && enemy.x >= p.x1 && enemy.x <= p.x2);
    if (!enemy.grounded || (platforms.length > 0 && !ledge)) {
      // Nothing under his feet: he falls straight down.
      enemy.grounded = false;
      enemy.vx = 0;
      return;
    }
    const wayDown = ledge && player.grounded && player.y - enemy.y > CONFIG.enemy.legionnaire.verticalReachPx
      ? edgeTowards(ledge, enemy, player, platforms)
      : undefined;
    if (wayDown !== undefined && dist <= aggroRange) {
      if (enemy.aiState === 'guard') enemy.aiTicks = 0;
      enemy.aiState = 'approach';
      enemy.facing = wayDown;
      enemy.vx = wayDown * temperOf(enemy).speed;
      enemy.aiTicks += 1;
      return;
    }
  }

  // Walking towards Kratos: to the stand-off distance or, once his wait is over (`closingIn`), to strike.
  if (enemy.aiState === 'approach') {
    enemy.facing = dirToPlayer;
    const { attackRange, standoffRange, walkRoomPx } = CONFIG.enemy.legionnaire;
    const { speed } = temperOf(enemy);
    // To strike he goes a little past the edge of his reach, so that every walk is a real step and not a tremble.
    const room = Math.min(dist - (enemy.closingIn ? attackRange - walkRoomPx : standoffRange), roomBehindAlly(enemy, player, allies));
    if (dist > aggroRange) {
      enemy.aiState = 'idle';
      enemy.aiTicks = 0;
      enemy.vx = 0;
      enemy.closingIn = undefined;
    } else if (room <= 0) {
      enterGuard(enemy);
    } else {
      enemy.vx = enemy.facing * (dt > 0 ? Math.min(speed, room / dt) : speed);
      enemy.aiTicks += 1;
    }
    return;
  }

  // Standing on guard: he waits for his blow, and leaves only to chase, to walk in or to make room.
  if (enemy.aiState === 'guard') {
    if ((enemy.grabBreakFreeTicks ?? 0) > 0) {
      enemy.grabBreakFreeTicks = (enemy.grabBreakFreeTicks ?? 0) - 1;
      enemy.aiTicks += 1;
      return;
    }

    const { attackRange, standoffRange, standoffSlack, walkRoomPx } = CONFIG.enemy.legionnaire;
    const steppingBack = enemy.vx * enemy.facing < 0;
    enemy.facing = dirToPlayer;
    enemy.vx = 0;
    enemy.aiTicks += 1;
    const ready = enemy.attackCooldownTicks <= 0;
    const inside = isInsideKratos(enemy, player, dist);
    const room = roomBehindAlly(enemy, player, allies);
    if (dist > standoffRange + standoffSlack && room > walkRoomPx) {
      enemy.aiState = 'approach';
      enemy.aiTicks = 0;
    } else if ((inside && ready) || isCrowded(room, steppingBack)) {
      // (Kratos holding a soldier or casting has no body to leave: see `hasLegionnaireBodyContact`)
      const kratosBusy = player.grabPhase !== 'none' || player.magicPhase !== 'none';
      if (!kratosBusy && enemy.aiTicks > CONFIG.enemy.legionnaire.stepBackDelayTicks) {
        enemy.vx = -enemy.facing * CONFIG.enemy.legionnaire.stepBackSpeed;
      }
    } else if (!ready || inside || !hasTurn(enemy, allies) || standsAtAnotherHeight(enemy, player)) {
      return;
    } else if (room <= walkRoomPx) {
      return; // he does not strike over the shoulder of the one before him
    } else if (dist <= attackRange) {
      startBlow(enemy, player, allies);
    } else {
      enemy.aiState = 'approach';
      enemy.aiTicks = 0;
      enemy.closingIn = true;
    }
  }
}

/**
 * Raised sword: he aims when it goes up and nothing Kratos does by moving calls the blow off, so going around him leaves it
 * in the air. Only a hit breaks it, from outside, by changing his state.
 */
function stepWindup(enemy: EntityState, dx: number, ticks: number, blow: 'slash' | 'heavy_slash'): void {
  enemy.vx = 0;
  if (enemy.attackFacing === undefined) {
    if (dx === 0) {
      // On the very same spot there is no side to aim at.
      enterGuard(enemy);
      return;
    }
    enemy.attackFacing = dx > 0 ? 1 : -1;
  }
  enemy.facing = enemy.attackFacing;
  enemy.aiTicks += 1;
  if (enemy.aiTicks >= ticks) {
    enemy.aiState = blow;
    enemy.aiTicks = 0;
    enemy.attackHits = [];
  }
}

/** Raises the sword, unless the blow would fall too close to that of another. */
function startBlow(enemy: EntityState, player: EntityState, allies: readonly EntityState[]): void {
  // Si Kratos sostiene guardia pasiva o por alternancia de ataques, desata el ataque pesado (ESE-04)
  const blow = player.guardPhase === 'active' || enemy.attackChain % 2 === 1 ? 'heavy_windup' : 'windup';
  const falls = blow === 'windup' ? CONFIG.enemy.legionnaire.windupTicks : CONFIG.enemy.legionnaire.heavyWindupTicks;
  const tooClose = allies.some((other) => {
    const otherFalls = other === enemy ? undefined : ticksToFall(other);
    return otherFalls !== undefined && Math.abs(falls - otherFalls) < CONFIG.enemy.legionnaire.impactGapTicks;
  });
  if (tooClose) return;
  enemy.aiState = blow;
  enemy.aiTicks = 0;
  enemy.attackChain += 1;
  enemy.attackFacing = enemy.facing;
}

/** Ticks until the sword of a legionnaire falls (negative: it is falling), if he is striking. */
function ticksToFall(other: EntityState): number | undefined {
  if (other.kind !== 'legionnaire') return undefined;
  switch (other.aiState) {
    case 'windup': return CONFIG.enemy.legionnaire.windupTicks - other.aiTicks;
    case 'heavy_windup': return CONFIG.enemy.legionnaire.heavyWindupTicks - other.aiTicks;
    case 'slash':
    case 'heavy_slash': return -other.aiTicks;
    default: return undefined;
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

/** Kratos ended a roll, a jump or a strike inside him: too close to raise the sword. */
function isInsideKratos(enemy: EntityState, player: EntityState, distance: number): boolean {
  const { contactGapPx, contactAttackOverlapPx } = CONFIG.enemy.legionnaire;
  return (
    enemy.grounded &&
    player.grounded &&
    distance <= contactGapPx - contactAttackOverlapPx &&
    Math.abs(enemy.y - player.y) <= CONFIG.enemy.legionnaire.verticalReachPx
  );
}

/**
 * Which way a legionnaire up on a platform walks to come down to Kratos: the edge on his side or, with Kratos right below,
 * the nearest one. An edge with no floor beyond it (the end of the ship) is no way down.
 */
function edgeTowards(ledge: Platform, enemy: EntityState, player: EntityState, platforms: readonly Platform[]): -1 | 1 | undefined {
  const isOpen = (x: number): boolean => platforms.some((p) => p.yTop > ledge.yTop && x > p.x1 && x < p.x2);
  const [left, right] = [isOpen(ledge.x1), isOpen(ledge.x2)];
  if (!left && !right) return undefined;
  if (!left || !right) return left ? -1 : 1;
  if (player.x < ledge.x1) return -1;
  if (player.x > ledge.x2) return 1;
  return enemy.x - ledge.x1 < ledge.x2 - enemy.x ? -1 : 1;
}

/** Kratos stands on a platform over or under him, out of his sword's reach (in a jump he is coming down). */
function standsAtAnotherHeight(enemy: EntityState, player: EntityState): boolean {
  return player.grounded && Math.abs(player.y - enemy.y) > CONFIG.enemy.legionnaire.verticalReachPx;
}

/** After a blow, his own or one he took: he goes on guard where he is or, if Kratos has got away, walks after him. */
function resumeFight(enemy: EntityState, player: EntityState | undefined): void {
  enemy.closingIn = undefined;
  if (player && Math.abs(player.x - enemy.x) <= CONFIG.enemy.legionnaire.standoffRange) {
    enemy.facing = player.x >= enemy.x ? 1 : -1;
    enterGuard(enemy);
    return;
  }
  enemy.aiState = 'approach';
  enemy.aiTicks = 0;
  enemy.vx = 0;
}

/** Stands on guard: a beat before the blow, its own for each enemy, so a crowd does not move as one. */
function enterGuard(enemy: EntityState): void {
  const { holdTicksMin, holdTicksSpan } = temperOf(enemy);
  // Whoever walked in to strike has already waited.
  if (!enemy.closingIn) {
    enemy.attackCooldownTicks = Math.max(enemy.attackCooldownTicks, holdTicksMin + (idHash(enemy.id) % holdTicksSpan));
  }
  enemy.closingIn = undefined;
  enemy.aiState = 'guard';
  enemy.aiTicks = 0;
  enemy.vx = 0;
}

/** On their feet: the ones a legionnaire queues behind. */
const IN_LINE: readonly EntityState['aiState'][] = [
  'approach', 'guard', 'windup', 'slash', 'heavy_windup', 'heavy_slash', 'recover', 'hitstun', 'weakened',
];

/**
 * Pixels he can walk before he is `allyGapPx` behind the soldier who goes before him on his side of Kratos (negative: he is
 * already on top of him). Of two on the same spot, the first of the list goes before.
 */
function roomBehindAlly(enemy: EntityState, player: EntityState, allies: readonly EntityState[]): number {
  const side = enemy.x >= player.x ? 1 : -1;
  const own = (enemy.x - player.x) * side;
  let room = Infinity;
  let after = false;
  for (const other of allies) {
    if (other === enemy) {
      after = true;
      continue;
    }
    if (other.kind !== 'legionnaire' || !IN_LINE.includes(other.aiState) || Math.abs(other.y - enemy.y) > CONFIG.enemy.legionnaire.verticalReachPx) continue;
    const ahead = own - (other.x - player.x) * side;
    const itsSide = other.x >= player.x ? 1 : -1;
    if (itsSide === side && (ahead > 0 || (ahead === 0 && !after))) {
      room = Math.min(room, ahead - CONFIG.enemy.legionnaire.allyGapPx);
    }
  }
  return room;
}

/** Too near the one before him; once he starts to step back he goes on until he has his whole place. */
function isCrowded(room: number, steppingBack: boolean): boolean {
  const { allyGapPx, crowdedPx } = CONFIG.enemy.legionnaire;
  return room < (steppingBack ? 0 : crowdedPx - allyGapPx);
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
