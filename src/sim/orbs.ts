import { CONFIG } from '../config';
import { ownsMagic } from './magic';
import type { EntityState, OrbState } from './types';

/** Orbs that reached Kratos, by colour. */
export type OrbCounts = Record<OrbState['type'], number>;

/**
 * Orbs thrown out of a body: red ones pay, green heal, blue give mana. They open in a fan over (x, y), centre first:
 * the green and the blue go straight up and the red ones spread to the sides. `redValue` is what each red orb pays.
 */
export function burstOrbs(
  x: number,
  y: number,
  counts: Readonly<OrbCounts>,
  firstId: number,
  redValue: number = CONFIG.economy.orbs.redOrbValue,
): OrbState[] {
  const cfg = CONFIG.economy.orbs;
  const total = counts.red + counts.green + counts.blue;
  const step = Math.min(cfg.fanStepDeg, cfg.fanDeg / Math.max(1, total - 1));
  const stagger = Math.min(cfg.staggerTicks, cfg.maxStaggerTicks / Math.max(1, total));
  // what a blow pays opens half a step aside and a little tighter, so it does not lie on top of what the victim drops
  // on the same tick
  const award = redValue < cfg.redOrbValue;
  const tilt = award ? step / 2 : 0;
  const strength = award ? cfg.awardBurst : 1;
  return Array.from({ length: total }, (_, i) => {
    const type = i < counts.green ? 'green' : i < counts.green + counts.blue ? 'blue' : 'red';
    // 0, +1, -1, +2, -2... steps away from straight up; neighbours are thrown at different strengths
    const side = i % 2 === 1 ? 1 : -1;
    const angle = (-90 + side * Math.ceil(i / 2) * step + tilt) * (Math.PI / 180);
    const speed = cfg.burstSpeed * strength * [1, 0.72, 1.25][i % 3];
    return {
      id: `orb-${type}-${firstId + i}`,
      type,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      value: type === 'red' ? redValue : type === 'green' ? cfg.greenOrbHeal : cfg.blueOrbMana,
      ageTicks: 0,
      hangTicks: cfg.burstTicks + cfg.hangTicks + Math.floor(i * stagger),
      swing: side * cfg.swingDeg * (Math.PI / 180),
      absorbed: false,
    } satisfies OrbState;
  });
}

/** Gives Kratos what the orb carries. */
function collect(orb: OrbState, player: EntityState, collected: OrbCounts): void {
  orb.absorbed = true;
  collected[orb.type] += 1;
  if (orb.type === 'red') player.redOrbs += orb.value;
  else if (orb.type === 'green') player.hp = Math.min(player.maxHp, player.hp + orb.value);
  else player.mp = Math.min(player.maxMp, player.mp + orb.value);
}

/**
 * One tick of every orb. Each one bursts out and brakes, hangs until its `hangTicks` and then flies to Kratos' chest
 * wherever he is, always faster, on a curve that straightens as it closes in: none can miss him or be left behind.
 * With Kratos dead they wait in the air. `collected` counts the ones that arrive.
 */
export function stepOrbs(orbs: readonly OrbState[], player: EntityState | undefined, dt: number, collected: OrbCounts): void {
  const cfg = CONFIG.economy.orbs;
  for (const orb of orbs) {
    if (orb.absorbed) continue;
    const flying = orb.ageTicks >= orb.hangTicks;
    if (!flying || !player || player.isDead) {
      if (!flying) orb.ageTicks += 1;
      orb.vx *= cfg.burstDrag;
      orb.vy *= cfg.burstDrag;
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      continue;
    }
    orb.ageTicks += 1;
    const dx = player.x - orb.x;
    const dy = player.y - cfg.chestPx - orb.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.min(cfg.flightMaxSpeed, cfg.flightStartSpeed + (orb.ageTicks - orb.hangTicks) * cfg.flightAccelPerTick);
    if (distance <= Math.max(cfg.collectPx, speed * dt)) {
      collect(orb, player, collected);
      continue;
    }
    const angle = Math.atan2(dy, dx) + orb.swing;
    orb.swing *= cfg.swingDecay;
    orb.vx = Math.cos(angle) * speed;
    orb.vy = Math.sin(angle) * speed;
    orb.x += orb.vx * dt;
    orb.y += orb.vy * dt;
  }
}

/** Collects at once every orb still in the air (the fight is over and the world stops). */
export function collectAllOrbs(orbs: readonly OrbState[], player: EntityState, collected: OrbCounts): void {
  for (const orb of orbs) if (!orb.absorbed) collect(orb, player, collected);
}

/**
 * `count` orbs of the kinds Kratos is short of, with what is already on its way to him taken into account: health first,
 * and at least `needMinBlue` for the magic if it is not full. Fewer than `count` when he needs fewer.
 */
export function orbsForNeed(player: Readonly<EntityState>, flying: readonly Readonly<OrbState>[], count: number): { green: number; blue: number } {
  const { greenOrbHeal, blueOrbMana, needMinBlue } = CONFIG.economy.orbs;
  const short = (missing: number, worth: number, type: OrbState['type']): number =>
    Math.max(0, Math.ceil(missing / worth) - flying.filter((orb) => orb.type === type).length);
  const health = short(player.maxHp - player.hp, greenOrbHeal, 'green');
  const magic = ownsMagic(player) ? short(player.maxMp - player.mp, blueOrbMana, 'blue') : 0;
  const green = Math.min(health, count - Math.min(magic, needMinBlue));
  return { green, blue: Math.min(magic, count - green) };
}
