import { CONFIG } from '../config';
import type { EntityState } from './types';

export type Temper = (typeof CONFIG.enemy.legionnaire.hordes)[number];

/** How hard a foot soldier presses: more in each horde of the level up to the last of the table, and as in the first one outside of it. */
export function temperOf({ horde = 0 }: Pick<EntityState, 'horde'>): Temper {
  const { hordes } = CONFIG.enemy.legionnaire;
  return hordes[Math.min(horde, hordes.length - 1)];
}
