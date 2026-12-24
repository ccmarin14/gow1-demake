import { PLAYER_ID } from '../../src/sim/types';
import type { World } from '../../src/sim/world';

/** Red orbs Kratos has plus the ones still flying to him: what the game has paid so far. */
export function redPaid(world: World): number {
  const flying = world.peekOrbs().filter((orb) => orb.type === 'red' && !orb.absorbed);
  return (world.peekEntity(PLAYER_ID)?.redOrbs ?? 0) + flying.reduce((sum, orb) => sum + orb.value, 0);
}
