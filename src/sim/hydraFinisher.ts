import { CONFIG } from '../config';
import { enterHydra, hydraRecovers, isHydraWeakened } from './hydra';
import type { EntityState, GameAction } from './types';

/**
 * The finisher of the Hydra: Circle on her fallen head, and then the buttons the screen asks for, each in its time. Two
 * at half her health, four to kill her. A wrong button, or none, and she throws Kratos off and gets a third of her
 * health back. While a button is asked for, `Simulation` slows the game down.
 */

/** The four buttons it can ask for. */
export const FINISHER_BUTTONS = ['light-attack', 'heavy-attack', 'grab', 'jump'] as const satisfies readonly GameAction[];

/** What the screen has to show: Circle over her head (`open`), or the button of now (`press`). */
export interface FinisherPrompt {
  kind: 'open' | 'press';
  x: number;
  y: number;
  action: GameAction;
  ticksLeft: number;
  maxTicks: number;
}

export type FinisherEvent = 'stab' | 'last-stab' | 'fail' | null;

/** Game ticks that go by in `ms` of real time while a button is asked for. */
export function promptTicks(ms: number): number {
  return Math.max(1, Math.round((ms / 1000) * CONFIG.sim.tickRate * CONFIG.enemy.hydra.finisher.speed));
}

/** How long each button of this finisher waits (ms of real time). */
function windows(hydra: Readonly<EntityState>): readonly number[] {
  const { half, last } = CONFIG.enemy.hydra.finisher.windowsMs;
  return hydra.fury ? last : half;
}

/** The buttons in an order that comes from `seed`, and never the one of the attempt before. */
export function finisherOrder(seed: number, before: readonly GameAction[] | undefined): GameAction[] {
  const pool: GameAction[] = [...FINISHER_BUTTONS];
  let rest = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  const order: GameAction[] = [];
  while (pool.length > 0) {
    order.push(...pool.splice(rest % pool.length, 1));
    rest = Math.imul(rest ^ (rest >>> 15), 0x85ebca6b) >>> 0;
  }
  // with two buttons only the first two show, so it is the first one that has to change
  if (before && order[0] === before[0]) order.push(order.shift()!);
  return order;
}

export function canFinishHydra(player: Readonly<EntityState>, hydra: Readonly<EntityState>): boolean {
  return isHydraWeakened(hydra) && hydra.aiTicks >= 8 && player.grounded && !player.isDead
    && Math.abs(player.x - hydra.x) <= CONFIG.enemy.hydra.finisher.reachPx;
}

export function startHydraFinisher(player: EntityState, hydra: EntityState, seed: number): void {
  enterHydra(hydra, 'hydra_held');
  hydra.hitstunTicks = 0;
  hydra.finisherOrder = finisherOrder(seed, hydra.finisherOrder);
  player.facing = player.x <= hydra.x ? 1 : -1;
  Object.assign(player, {
    vx: 0, vy: 0, guardPhase: 'none', guardTicks: 0, parryActive: false, rollPhase: 'none', rollTicks: 0,
    grabPhase: 'floorhold', grabTicks: 0, grabTargetId: hydra.id, grabPummelCount: CONFIG.player.grab.chain.punches + 1,
    grabBuffer: null, qteAction: null, qteTicksLeft: 0, qteMaxTicks: 0, qteStep: 0,
  });
  delete player.counterFrom;
}

function letGo(player: EntityState): void {
  Object.assign(player, { grabPhase: 'none', grabTicks: 0, grabTargetId: null, grabPummelCount: 0, grabBuffer: null, qteAction: null, qteTicksLeft: 0, qteMaxTicks: 0 });
  delete player.qteStep;
}

function throwOff(player: EntityState, hydra: EntityState): FinisherEvent {
  const { failDamage, throwVx, throwVy } = CONFIG.enemy.hydra.finisher;
  const { hurtHitstunTicks, hurtInvulTicks } = CONFIG.player.damage;
  const away = player.x <= hydra.x ? -1 : 1;
  letGo(player);
  player.hp = Math.max(0, player.hp - failDamage);
  Object.assign(player, { invulTicks: 0, hitstunTicks: hurtHitstunTicks, hurtInvulTicks, vx: away * throwVx, vy: throwVy, grounded: false });
  if (player.hp === 0) player.isDead = true;
  hydraRecovers(hydra);
  return 'fail';
}

/** One tick of it. `pressed` are the buttons that went down on this tick. */
export function stepHydraFinisher(player: EntityState, hydra: EntityState, pressed: readonly GameAction[]): FinisherEvent {
  const cfg = CONFIG.enemy.hydra;
  const { finisher } = cfg;
  const { chain } = CONFIG.player.grab;
  const steps = windows(hydra);
  const step = player.qteStep ?? 0;
  const isLast = step === steps.length - 1;
  player.invulTicks = Math.max(player.invulTicks, 2);
  player.vx = 0;
  player.grabBuffer = null;
  player.grabTicks += 1;

  if (player.grabPhase === 'stab') {
    if (player.grabTicks === chain.stabImpactTick) {
      hydra.wounds = (hydra.wounds ?? 0) + 1;
      hydra.hitstunTicks = 8;
      if (!hydra.fury) hydra.hp = Math.max(1, hydra.hp - finisher.woundDamage);
      else if (isLast) hydra.hp = 0;
      return isLast ? 'last-stab' : 'stab';
    }
    if (player.grabTicks < chain.stabTicks + (isLast ? finisher.lastStabHoldTicks : 0)) return null;
    if (!isLast) {
      Object.assign(player, { grabPhase: 'floorhold', grabTicks: 0, qteStep: step + 1 });
      return null;
    }
    letGo(player);
    if (!hydra.isDead) {
      // half way: hurt and furious, she fights on with what she has left
      hydra.fury = true;
      hydra.hpFloor = 1;
      hydra.attackChain = 0;
      enterHydra(hydra, 'hydra_idle');
    }
    return null;
  }

  if (player.qteAction === null) {
    const standX = hydra.x - player.facing * finisher.standPx;
    const gap = standX - player.x;
    player.x += Math.sign(gap) * Math.min(Math.abs(gap), 8);
    if (player.grabTicks >= finisher.beatTicks) {
      player.qteMaxTicks = promptTicks(steps[step]);
      player.qteTicksLeft = player.qteMaxTicks;
      player.qteAction = hydra.finisherOrder?.[step] ?? 'grab';
    }
    return null;
  }

  const buttons = pressed.filter((action) => (FINISHER_BUTTONS as readonly GameAction[]).includes(action));
  if (buttons.some((action) => action !== player.qteAction)) return throwOff(player, hydra);
  if (buttons.length > 0) {
    Object.assign(player, {
      grabPhase: 'stab', grabTicks: 0, qteAction: null, qteTicksLeft: 0, qteMaxTicks: 0,
      // the last one weighs like the stab that kills
      grabPummelCount: chain.punches + (isLast ? chain.stabs : 1),
    });
    return null;
  }
  player.qteTicksLeft -= 1;
  return player.qteTicksLeft <= 0 ? throwOff(player, hydra) : null;
}

/** What to show over her head now, or `null`. */
export function finisherPrompt(player: Readonly<EntityState> | undefined, hydra: Readonly<EntityState> | undefined): FinisherPrompt | null {
  if (!player || !hydra || hydra.isDead) return null;
  const at = { x: hydra.x, y: hydra.y - CONFIG.enemy.hydra.body.halfHeight * 2 };
  if (player.grabTargetId === hydra.id && player.qteAction) {
    return { kind: 'press', ...at, action: player.qteAction, ticksLeft: player.qteTicksLeft, maxTicks: player.qteMaxTicks };
  }
  if (!isHydraWeakened(hydra) || player.isDead) return null;
  const maxTicks = CONFIG.enemy.hydra.finisher.promptTicks;
  return { kind: 'open', ...at, action: 'grab', ticksLeft: maxTicks - hydra.aiTicks, maxTicks };
}
