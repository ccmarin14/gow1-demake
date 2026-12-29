import { CONFIG } from '../config';
import type { EntityState } from './types';

/**
 * Kratos crouches for a few ticks as he lands. It is only how he is drawn: no button waits for it, and anything he does or
 * suffers cuts it for good (moving, a blow, a grab, the guard, a roll, magic, a hit or a chest).
 */
export function stepLandingPose(player: EntityState, wasGrounded: boolean, striking: boolean, openingChest: boolean): void {
  const busy =
    striking ||
    openingChest ||
    player.rollPhase !== 'none' ||
    player.grabPhase !== 'none' ||
    player.guardPhase !== 'none' ||
    player.magicPhase !== 'none' ||
    player.hitstunTicks > 0 ||
    Math.abs(player.vx) > CONFIG.player.run.idleSpeedThreshold;
  if (busy || !player.grounded) player.crouchTicks = 0;
  else if (!wasGrounded) player.crouchTicks = CONFIG.player.vertical.landingPoseTicks;
  else if (player.crouchTicks) player.crouchTicks -= 1;
}
