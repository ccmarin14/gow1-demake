import { MAGIC_TENSION_KEY } from '../assets/manifest';
import { CONFIG, PLAYER_SPRITE_HEIGHT } from '../config';
import type { EntityState } from '../sim/types';

/**
 * Pure presentation offset for Poseidon's Rage. Kratos rises while the bolt
 * holds him and returns to the deck during recovery. This never moves the
 * simulated entity: damage, the ground wave and collision stay on player.y.
 */
export function magicLiftPx(player: Readonly<EntityState>): number {
  const cfg = CONFIG.vfx.magicWave;
  const spell = CONFIG.player.magic.poseidonsRage;

  if (player.magicPhase === 'active') {
    return cfg.liftPx * Math.min(1, (player.magicTicks + 1) / cfg.liftInTicks);
  }
  if (player.magicPhase === 'recovery') {
    const outTicks = Math.min(cfg.liftOutTicks, spell.recoveryTicks);
    return cfg.liftPx * Math.max(0, 1 - player.magicTicks / outTicks);
  }
  return 0;
}

export type MagicPoseStyle = 'normal' | 'bridge' | 'tension';

/**
 * The same bracing frame bridges into and out of the cramp, so the arms are
 * already raised when the bolt grips him and stay raised as it lets go.
 * Only the tremor distinguishes the held pose from the transition.
 */
export function magicPoseStyle(player: Readonly<EntityState>): MagicPoseStyle {
  const cfg = CONFIG.vfx.magicWave;
  const spell = CONFIG.player.magic.poseidonsRage;
  const edge = Math.min(cfg.poseTransitionTicks, Math.floor(spell.activeTicks / 2));

  if (player.magicPhase === 'startup') {
    return player.magicTicks >= spell.startupTicks - edge ? 'bridge' : 'normal';
  }
  if (player.magicPhase === 'active') {
    return player.magicTicks < edge || player.magicTicks >= spell.activeTicks - edge
      ? 'bridge'
      : 'tension';
  }
  if (player.magicPhase === 'recovery') {
    return player.magicTicks < edge ? 'bridge' : 'normal';
  }
  return 'normal';
}

/** One drawn frame for the whole electric interval; null outside it. */
export function magicFrameKey(style: MagicPoseStyle): string | null {
  return style === 'normal' ? null : MAGIC_TENSION_KEY;
}

/** Where the descending bolt grips him: half the sprite, following the lift. */
export function magicBoltEndY(player: Readonly<EntityState>): number {
  return (
    player.y -
    magicLiftPx(player) -
    PLAYER_SPRITE_HEIGHT * CONFIG.vfx.magicWave.boltStopAtBodyFraction
  );
}

/** Ticks since the last shock an enemy took from the wave, or null when the current is not in him (any more). */
export function lastShockAge(player: Readonly<EntityState>, enemyId: string): number | null {
  if (player.magicPhase !== 'active') return null;
  const next = player.magicNextHitTick?.[enemyId];
  if (next === undefined) return null;
  const interval = CONFIG.player.magic.poseidonsRage.hitIntervalTicks;
  // the tick of the shock is over by the time it is drawn
  const age = player.magicTicks - 1 - (next - interval);
  return age <= interval + 1 ? age : null;
}

/** Frame of an electrocuted soldier: he jerks between his two stunned poses, one per shock (they reset his `aiTicks`). */
export function convulsionFrame(player: Readonly<EntityState>, enemy: Readonly<EntityState>): string | null {
  if (enemy.aiState !== 'hitstun' || lastShockAge(player, enemy.id) === null) return null;
  const interval = CONFIG.player.magic.poseidonsRage.hitIntervalTicks;
  return `legionnaire-hitstun-0${Math.floor((player.magicTicks - 1) / interval) % 2}`;
}
