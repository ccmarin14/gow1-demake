/**
 * The magic seal that closes a horde block (D-63): a veil with a lion's face that lets nobody through while the
 * fight lasts. Every function returns the next state and leaves the one it is given untouched.
 */
import type { Material } from './types';

export type SealPhase = 'open' | 'dormant' | 'appearing' | 'active' | 'struck' | 'breaking';

export interface SealState {
  readonly phase: SealPhase;
  /** Ticks (60 per second) since the phase began. */
  readonly ticks: number;
  /** Ticks since it woke up; a blow does not restart them. */
  readonly awakeTicks: number;
  /** World height of the last blow. */
  readonly hitY: number;
  /** Limit of the arena: no part of the veil is drawn on its inner side. */
  readonly x: number;
  /** Side of the limit the veil stands on: 1 to its right, -1 to its left. */
  readonly outward: -1 | 1;
}

/** How long each passing phase lasts. */
export const SEAL_TICKS = { appearing: 24, struck: 14, breaking: 36 } as const;

/** The lion is carved stone. */
export const SEAL_MATERIAL: Material = 'stone';

/** Thickness (px) of the veil, from the limit outwards. */
export const SEAL_WIDTH = 48;

export function createSeal(x: number, outward: -1 | 1, phase: 'dormant' | 'open'): SealState {
  return { phase, ticks: 0, awakeTicks: 0, hitY: 0, x, outward };
}

/** Closes the seal: an open one grows from the floor, a dormant one is already standing and only wakes up. */
export function raiseSeal(seal: SealState): SealState {
  if (seal.phase === 'dormant') return { ...seal, phase: 'active', ticks: 0, awakeTicks: 0 };
  if (seal.phase === 'open' || seal.phase === 'breaking') return { ...seal, phase: 'appearing', ticks: 0, awakeTicks: 0 };
  return seal;
}

/** A blow, a body or an arrow lands on it at world height `y`. Only an awake seal answers. */
export function strikeSeal(seal: SealState, y: number): SealState {
  if (seal.phase !== 'active' && seal.phase !== 'struck') return seal;
  return { ...seal, phase: 'struck', ticks: 0, hitY: y };
}

/** The fight is over: a seal that was raised starts to burn away. */
export function breakSeal(seal: SealState): SealState {
  if (seal.phase !== 'appearing' && seal.phase !== 'active' && seal.phase !== 'struck') return seal;
  return { ...seal, phase: 'breaking', ticks: 0 };
}

export function stepSeal(seal: SealState): SealState {
  const ticks = seal.ticks + 1;
  switch (seal.phase) {
    case 'open':
    case 'dormant':
      return seal;
    case 'appearing':
      return ticks < SEAL_TICKS.appearing ? { ...seal, ticks } : { ...seal, phase: 'active', ticks: 0, awakeTicks: 0 };
    case 'active':
      return { ...seal, ticks, awakeTicks: seal.awakeTicks + 1 };
    case 'struck': {
      const awakeTicks = seal.awakeTicks + 1;
      return ticks < SEAL_TICKS.struck ? { ...seal, ticks, awakeTicks } : { ...seal, phase: 'active', ticks: 0, awakeTicks };
    }
    case 'breaking':
      return ticks < SEAL_TICKS.breaking ? { ...seal, ticks } : { ...seal, phase: 'open', ticks: 0 };
  }
}

/** Whether it stops bodies and arrows: always, except once open. */
export function sealBlocks(seal: SealState): boolean {
  return seal.phase !== 'open';
}

/**
 * Where a body `halfWidth` wide that moves from `fromX` to `toX` ends up. From the arena it stops at the limit; from
 * outside, at the far face of the veil. One caught inside the veil when it rises is put back in the arena.
 */
export function blockBySeal(seal: SealState, fromX: number, toX: number, halfWidth: number): number {
  if (!sealBlocks(seal)) return toX;
  const { x, outward } = seal;
  const near = -halfWidth;
  const far = SEAL_WIDTH + halfWidth;
  // Distances from the limit, positive towards the outside.
  const cameFromOutside = (fromX - x) * outward >= SEAL_WIDTH;
  const to = (toX - x) * outward;
  // `toX` itself when nothing stops it: going through the distances would change its last decimals.
  if (cameFromOutside) return to < far ? x + outward * far : toX;
  return to > near ? x + outward * near : toX;
}
