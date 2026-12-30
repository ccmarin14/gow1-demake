import { CONFIG } from '../config';
import { enterHydra, hydraRecovers, isHydraWeakened } from './hydra';
import { bodyAnchors, bodyOf, strikeBody } from './hydraBody';
import type { EntityState, GameAction } from './types';

/**
 * The finisher of the Hydra: Circle on her fallen head, and then the buttons the screen asks for, each in its time. At
 * half her health there are two: Kratos rides her head, buries a blade in it and wrenches it out. To kill her, four: the
 * blade stays in, he hauls her down by its chain, nails the other end to the deck and calls the lightning on it. A wrong button, or none, and she throws Kratos off and gets a third of her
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

export type FinisherMove = NonNullable<EntityState['finisherMove']>;

/** The button was right, he was thrown off, the move whose blow she has just felt, or a pull that is not the last one. */
export type FinisherEvent = 'right' | 'fail' | 'pull' | FinisherMove | null;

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
  const { reachPx, fallPx, openTick } = CONFIG.enemy.hydra.finisher;
  return isHydraWeakened(hydra) && hydra.aiTicks >= openTick && player.grounded && !player.isDead
    && Math.abs(player.x - (hydra.homeX ?? hydra.x) + fallPx) <= reachPx;
}

/** What Kratos does with each button of this finisher. */
function moves(hydra: Readonly<EntityState>): readonly FinisherMove[] {
  const { half, last } = CONFIG.enemy.hydra.finisher;
  return hydra.fury ? last : half;
}

function begin(player: EntityState, move: FinisherMove): void {
  Object.assign(player, { finisherMove: move, finisherFromX: player.x, grabTicks: 0, qteAction: null, qteTicksLeft: 0, qteMaxTicks: 0 });
}

/** On her head, from the leap until he jumps down with the blade or with its chain. */
export function ridesHydra(player: Readonly<EntityState>): boolean {
  const { moves: all } = CONFIG.enemy.hydra.finisher;
  if (player.grabPhase !== 'hydra') return false;
  if (player.finisherMove === 'leap') return player.grabTicks >= all.leap.impact;
  const { off } = CONFIG.enemy.hydra.finisher;
  return player.finisherMove === 'plunge' || ((player.finisherMove === 'wrench' || player.finisherMove === 'heave') && player.grabTicks < off[player.finisherMove]);
}

export function startHydraFinisher(player: EntityState, hydra: EntityState, seed: number): void {
  const breath = hydra.aiTicks;
  enterHydra(hydra, 'hydra_held');
  // she goes on with the breath she was taking
  hydra.aiTicks = breath;
  hydra.hitstunTicks = 0;
  hydra.finisherOrder = finisherOrder(seed, hydra.finisherOrder);
  Object.assign(player, {
    // whichever side he comes from, he does it all from the side of the deck
    facing: 1,
    vx: 0, vy: 0, guardPhase: 'none', guardTicks: 0, parryActive: false, rollPhase: 'none', rollTicks: 0,
    grabPhase: 'hydra', grabTargetId: hydra.id, grabPummelCount: 0, grabBuffer: null, qteStep: 0,
  });
  begin(player, 'leap');
  delete player.counterFrom;
}

function letGo(player: EntityState): void {
  Object.assign(player, { grabPhase: 'none', grabTicks: 0, grabTargetId: null, grabPummelCount: 0, grabBuffer: null, qteAction: null, qteTicksLeft: 0, qteMaxTicks: 0 });
  delete player.qteStep;
  delete player.finisherMove;
  delete player.finisherFromX;
  delete player.finisherOff;
}

function throwOff(player: EntityState, hydra: EntityState): FinisherEvent {
  const { failDamage, throwVx, throwVy, ridePx } = CONFIG.enemy.hydra.finisher;
  const { hurtInvulTicks } = CONFIG.player.damage;
  // off her head, if that is where he was
  if (ridesHydra(player)) player.y = hydra.y - ridePx;
  letGo(player);
  player.hp = Math.max(0, player.hp - failDamage);
  Object.assign(player, { invulTicks: 0, hitstunTicks: CONFIG.enemy.hydra.hurtTicks, reelTicks: 0, hurtInvulTicks, vx: -throwVx, vy: throwVy, grounded: false });
  if (player.hp === 0) player.isDead = true;
  hydraRecovers(hydra);
  return 'fail';
}

/** What each blow of his does to her body, besides the poses she goes through. */
function feelIn(hydra: EntityState, move: FinisherMove): void {
  switch (move) {
    // his whole weight on her head
    case 'leap': strikeBody(hydra, 0, [3, 9], -7, 0.1); return;
    case 'plunge': strikeBody(hydra, 0, [0, 8], -9, 0.5); break;
    case 'wrench': strikeBody(hydra, 0, [4, -16], 16, 0.5); break;
    case 'heave': strikeBody(hydra, 0, [-6, -8], 8, 0.3); break;
    case 'nail': strikeBody(hydra, 0, [-10, 4], -6, 0.3); break;
    case 'call': strikeBody(hydra, 0, [0, -14], 12, 0.6); break;
  }
  Object.assign(bodyOf(hydra), { flash: CONFIG.enemy.hydra.flashTicks, flashAt: undefined });
}

/** One tick of it. `pressed` are the buttons that went down on this tick. */
export function stepHydraFinisher(player: EntityState, hydra: EntityState, pressed: readonly GameAction[]): FinisherEvent {
  const { finisher } = CONFIG.enemy.hydra;
  const steps = moves(hydra);
  const step = player.qteStep ?? 0;
  const move = player.finisherMove ?? 'leap';
  const { ticks, impact } = finisher.moves[move];
  player.invulTicks = Math.max(player.invulTicks, 2);
  player.vx = 0;
  player.grabBuffer = null;
  player.grabTicks += 1;

  if (player.qteAction === null) {
    // under her head while he rides it, and then back to where he pulls from: orbs and camera go with him
    const standX = (hydra.homeX ?? hydra.x) - finisher.fallPx - (move === 'leap' || move === 'plunge' ? 0 : finisher.deckPx);
    player.x += (standX - player.x) * Math.min(1, player.grabTicks / ticks);
    if ((move === 'wrench' || move === 'heave') && player.grabTicks === finisher.off[move]) {
      // where he lets go of her: the jump down begins there, wherever her head goes next
      const { wound, tilt } = bodyAnchors(bodyOf(hydra).now);
      player.finisherOff = { x: (hydra.homeX ?? hydra.x) + wound[0], y: (hydra.homeY ?? hydra.y) + wound[1], tilt };
    }
    if ((move === 'wrench' || move === 'heave') && (finisher.pulls[move] as readonly number[]).includes(player.grabTicks)) {
      strikeBody(hydra, 0, move === 'wrench' ? [0, -7] : [-12, 6], move === 'wrench' ? 9 : -9);
      return 'pull';
    }
    if (player.grabTicks === impact) feelIn(hydra, move);
    if (move === 'leap' && player.grabTicks === impact) return move;
    if (move !== 'leap' && player.grabTicks === impact) {
      hydra.wounds = (hydra.wounds ?? 0) + 1;
      hydra.hitstunTicks = 8;
      if (!hydra.fury) hydra.hp = Math.max(1, hydra.hp - finisher.woundDamage);
      else if (step === steps.length) hydra.hp = 0;
      return move;
    }
    if (player.grabTicks < ticks) return null;
    if (step < steps.length) {
      player.qteMaxTicks = promptTicks(windows(hydra)[step]);
      player.qteTicksLeft = player.qteMaxTicks;
      player.qteAction = hydra.finisherOrder?.[step] ?? 'grab';
      return null;
    }
    letGo(player);
    if (!hydra.isDead) {
      // half way: hurt and furious, she fights on with what she has left
      hydra.fury = true;
      hydra.hpFloor = 1;
      hydra.attackChain = 0;
      hydra.cameFrom = 'high';
      enterHydra(hydra, 'hydra_loose');
    }
    return null;
  }

  const buttons = pressed.filter((action) => (FINISHER_BUTTONS as readonly GameAction[]).includes(action));
  if (buttons.some((action) => action !== player.qteAction)) return throwOff(player, hydra);
  if (buttons.length > 0) {
    begin(player, steps[step]);
    player.qteStep = step + 1;
    return 'right';
  }
  player.qteTicksLeft -= 1;
  return player.qteTicksLeft <= 0 ? throwOff(player, hydra) : null;
}

/**
 * How fast the game goes in the finisher: slowed down while a button is asked for, and almost stopped for an instant
 * after the blow that ends it. It gets there and back little by little.
 */
export function finisherPace(player: Readonly<EntityState> | undefined, hydra: Readonly<EntityState> | undefined): number {
  if (!player || !hydra || player.grabPhase !== 'hydra') return 1;
  const { speed, impactSpeed, impactTicks, easeTicks, moves: all } = CONFIG.enemy.hydra.finisher;
  if (player.qteAction) return speed;
  const move = player.finisherMove ?? 'leap';
  const t = player.grabTicks;
  const { ticks, impact } = all[move];
  const near = (from: number, gone: number): number => {
    const k = Math.max(0, Math.min(1, gone / easeTicks));
    return from + (1 - from) * k * k * (3 - 2 * k);
  };
  let pace = 1;
  // out of the last button, and into the next one
  if (move !== 'leap') pace = near(speed, t);
  if ((player.qteStep ?? 0) < moves(hydra).length) pace = Math.min(pace, near(speed, ticks - t));
  if ((move === 'wrench' || move === 'call') && t >= impact) pace = Math.min(pace, near(impactSpeed, t - impact - impactTicks));
  return pace;
}

/** What to show over her head now, or `null`. */
export function finisherPrompt(player: Readonly<EntityState> | undefined, hydra: Readonly<EntityState> | undefined): FinisherPrompt | null {
  if (!player || !hydra || hydra.isDead) return null;
  const at = { x: hydra.x, y: hydra.y - CONFIG.enemy.hydra.body.halfHeight * 2 };
  if (player.grabTargetId === hydra.id && player.qteAction) {
    return { kind: 'press', ...at, action: player.qteAction, ticksLeft: player.qteTicksLeft, maxTicks: player.qteMaxTicks };
  }
  if (!isHydraWeakened(hydra) || player.isDead || hydra.aiTicks < CONFIG.enemy.hydra.finisher.openTick) return null;
  const maxTicks = CONFIG.enemy.hydra.finisher.promptTicks;
  return { kind: 'open', ...at, action: 'grab', ticksLeft: maxTicks - hydra.aiTicks, maxTicks };
}
