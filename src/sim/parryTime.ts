import { CONFIG } from '../config';

/** How time goes after Kratos turns a blow away: it stops, crawls and picks up again (`CONFIG.sim.parryTime`). */

/** Microseconds from the clash until time is back to its pace. */
export function parryTimeLength(): number {
  const { freezeMs, slowMs, easeMs } = CONFIG.sim.parryTime;
  return (freezeMs + slowMs + easeMs) * 1000;
}

/** Game time (us) that goes by in the first `real` us after the clash. Any way of cutting it in frames adds up the same. */
export function parryGameTime(real: number): number {
  const { freezeMs, slowMs, easeMs, speed } = CONFIG.sim.parryTime;
  const slow = Math.min(slowMs * 1000, Math.max(0, real - freezeMs * 1000));
  const ease = Math.min(easeMs * 1000, Math.max(0, real - (freezeMs + slowMs) * 1000));
  return slow * speed + ease * speed + ((1 - speed) * ease * ease) / (2 * easeMs * 1000);
}

/** Where a press at `real` us takes the clock: some way into the way back, once the clash has had its weight. */
export function parryTimeAfterPress(real: number): number {
  const { freezeMs, slowMs, easeMs, holdMs } = CONFIG.sim.parryTime;
  return real < holdMs * 1000 ? real : Math.max(real, (freezeMs + slowMs + easeMs / 3) * 1000);
}
