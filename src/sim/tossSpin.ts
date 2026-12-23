import { CONFIG } from '../config';

/**
 * The turn of the Toss: a circle round Kratos seen from the side. The simulation uses `x` to know whom the swung
 * soldier hits and the scene to draw him, so what is seen is what hits.
 */
export interface TossCircle {
  /** Where the soldier's waist is from Kratos (px), positive towards the side he will be let go on. */
  x: number;
  /** 1 as he passes in front of Kratos, -1 as he passes behind him, 0 at both ends. */
  near: number;
}

/** The soldier in the turn at tick `t` of the Toss (fractions allowed), or null before he gets to the end of the chains. */
export function tossCircle(t: number): TossCircle | null {
  const { turnTicks, releaseTick, releaseAheadPx, swingRadiusPx } = CONFIG.player.grab.toss;
  const [behind, ahead, behindAgain] = turnTicks;
  if (t < behind) return null;
  const at = (from: number, to: number, side: 1 | -1, until = Math.PI): TossCircle => {
    const angle = until * Math.min(1, (t - from) / (to - from));
    return { x: -side * swingRadiusPx * Math.cos(angle), near: side * Math.sin(angle) };
  };
  if (t < ahead) return at(behind, ahead, 1);
  if (t < behindAgain) return at(ahead, behindAgain, -1);
  // the whip stops where he is let go, before the end of the half turn
  return at(behindAgain, releaseTick, 1, Math.PI - Math.acos(releaseAheadPx / swingRadiusPx));
}
