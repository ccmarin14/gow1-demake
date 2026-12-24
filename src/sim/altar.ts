import type { EntityState } from './types';

/** Where the altar of a level stands and how it works (`CONFIG.map.level1.altar`). */
export interface AltarPlace {
  readonly x: number;
  readonly afterBlocks: number;
  readonly reachPx: number;
  readonly drawPx: number;
  readonly givingTicks: number;
  readonly skipFromTick: number;
}

/**
 * The altar of Poseidon (D-63), where Kratos is given his magic. Every function returns the next state and leaves the
 * one it is given untouched.
 */
export interface AltarState {
  /** `asleep` until the way to it is won, `lit` while it waits for him, `giving` while it holds him, `spent` after. */
  readonly phase: 'asleep' | 'lit' | 'giving' | 'spent';
  /** Ticks since the phase began. */
  readonly ticks: number;
  readonly x: number;
}

export function createAltar(x: number): AltarState {
  return { phase: 'asleep', ticks: 0, x };
}

export function enterAltarPhase(altar: AltarState, phase: AltarState['phase']): AltarState {
  return { ...altar, phase, ticks: 0 };
}

export function stepAltar(altar: AltarState): AltarState {
  return { ...altar, ticks: altar.ticks + 1 };
}

/** Whether Kratos is on it: with his feet on the deck, his hands free and nothing hurting him. */
export function touchesAltar(altar: AltarState, player: Readonly<EntityState>, reachPx: number): boolean {
  return Math.abs(player.x - altar.x) <= reachPx && player.grounded && !player.isDead
    && player.grabPhase === 'none' && player.magicPhase === 'none' && player.hitstunTicks <= 0;
}
