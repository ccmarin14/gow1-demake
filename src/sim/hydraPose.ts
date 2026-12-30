import { CONFIG } from '../config';
import MOTION from './hydra-motion.json' with { type: 'json' };
import type { EntityState } from './types';

/**
 * Which moment of which clip the Hydra is in, from her state alone. The clips are the ones of the drawings
 * (`scripts/pose_render/build_hydra.py` writes `hydra-motion.json`), so what is struck is what is seen.
 */

export type HydraClipName = keyof typeof MOTION.clips;
/** `at`: how much of the clip has gone by; a loop goes on past 1. */
export interface HydraClipTime { clip: HydraClipName; at: number }

const cfg = CONFIG.enemy.hydra;
const CLIPS: Readonly<Record<HydraClipName, { first: number; count: number; ticks: number; loop: boolean }>> = MOTION.clips;
const anchors = MOTION.anchors as unknown as readonly HydraAnchors[];

/** From the point of the deck under where her head waits, Y down. `tilt`: degrees, nose up. */
export interface HydraAnchors {
  head: readonly [number, number];
  wound: readonly [number, number];
  eye: readonly [number, number];
  nose: readonly [number, number];
  tilt: number;
}

const lying = (ticks: number): HydraClipTime => ({ clip: 'down', at: Math.max(0, ticks - cfg.fallTicks) / CLIPS.down.ticks });

function heldClip(hydra: Readonly<EntityState>, player: Readonly<EntityState> | undefined): HydraClipTime {
  const move = player?.finisherMove ?? 'leap';
  const t = player?.grabTicks ?? 0;
  const { ticks, impact } = cfg.finisher.moves[move];
  // she pulls and shakes for as long as a button is asked for
  if (t > ticks) return { clip: 'strain', at: (t - ticks) / CLIPS.strain.ticks };
  switch (move) {
    case 'leap': return lying(hydra.aiTicks);
    case 'plunge': return { clip: 'stabbed', at: t / ticks };
    case 'wrench': return { clip: 'wrench', at: t / ticks };
    case 'heave': return { clip: 'hauled', at: t / ticks };
    case 'nail': return { clip: 'nailed', at: t / ticks };
    case 'call': return { clip: 'doomed', at: Math.min(1, t / impact) };
  }
}

export function hydraClip(hydra: Readonly<EntityState>, player: Readonly<EntityState> | undefined): HydraClipTime {
  const t = hydra.aiTicks;
  const fury = hydra.fury === true;
  switch (hydra.aiState) {
    case 'hydra_rise': return { clip: 'rise', at: t / cfg.riseTicks };
    case 'hydra_roar': return { clip: hydra.attackChain % 3 === 0 ? 'warn-bite' : 'warn-slam', at: t / (fury ? cfg.telegraphTicksFury : cfg.telegraphTicks) };
    case 'hydra_bite': return { clip: 'bite', at: t / cfg.bite.lungeTicks };
    case 'hydra_coil': return { clip: hydra.cameFrom === 'slam' ? 'gather' : 'recoil', at: t / cfg.bite.coilTicks };
    case 'hydra_slam': return { clip: 'slam', at: t / (cfg.slam.fallTicks + cfg.slam.bounceTicks) };
    case 'hydra_stuck': return { clip: 'stuck', at: t / cfg.stuckTicks };
    case 'hydra_spent': return { clip: 'spent', at: t / (hydra.attackChain % 3 === 2 ? cfg.doubleSpentTicks : cfg.spentTicks) };
    case 'hydra_dazed': return { clip: 'dazed', at: t / cfg.dazedTicks };
    case 'hydra_back': return { clip: hydra.cameFrom === 'slam' ? 'tear' : 'back', at: t / cfg.backTicks };
    case 'hydra_loose': return { clip: hydra.cameFrom === 'high' ? 'calm' : 'loose', at: t / cfg.looseTicks };
    case 'hydra_stagger':
      return t < cfg.fallTicks ? { clip: hydra.cameFrom === 'low' ? 'fall-low' : 'fall-high', at: t / cfg.fallTicks } : lying(t);
    case 'hydra_held': return heldClip(hydra, player);
    case 'hydra_defeat': return { clip: 'death', at: t / cfg.deathTicks };
    default: return { clip: 'wait', at: t / (fury ? cfg.idleTicksFury : cfg.idleTicks) };
  }
}

/** Place in the clip, in frames: a loop comes round to its first one, and the others stay in their last. */
function place({ clip, at }: HydraClipTime): { first: number; count: number; loop: boolean; along: number } {
  const { first, count, loop } = CLIPS[clip];
  return { first, count, loop, along: loop ? (at % 1) * count : Math.max(0, Math.min(1, at)) * (count - 1) };
}

/** The drawing of that moment, counted among those of all the clips. */
export function hydraFrame(time: HydraClipTime): number {
  const { first, count, loop, along } = place(time);
  return first + (loop ? Math.floor(along) % count : Math.round(along));
}

export function hydraAnchors(frame: number): HydraAnchors {
  return anchors[frame];
}

/** The middle of her head at that moment, between one drawing and the next. */
export function headAt(time: HydraClipTime): readonly [number, number] {
  const { first, count, loop, along } = place(time);
  const i = Math.floor(along);
  const next = loop ? (i + 1) % count : Math.min(count - 1, i + 1);
  const [a, b] = [anchors[first + (i % count)].head, anchors[first + next].head];
  return [a[0] + (b[0] - a[0]) * (along - i), a[1] + (b[1] - a[1]) * (along - i)];
}

/** How far the head has gone along a blow, 0 to 1. */
export function reachOf(time: HydraClipTime): number {
  const from = headAt({ ...time, at: 0 })[0];
  const to = headAt({ ...time, at: 1 })[0];
  return Math.max(0, Math.min(1, (headAt(time)[0] - from) / (to - from)));
}
