import { CONFIG } from '../config';
import type { ChestState, EntityState, GameAction } from './types';

/**
 * Proximity check between player and a stone chest.
 * True when player center is within horizontal interactionRadius and vertical verticalTolerance.
 */
export function isNearChest(player: EntityState, chest: ChestState): boolean {
  const dx = Math.abs(player.x - chest.x);
  const dy = Math.abs(player.y - chest.y);
  return (
    dx <= CONFIG.economy.chests.interactionRadius &&
    dy <= CONFIG.economy.chests.verticalTolerance
  );
}

/**
 * Collects a Gorgon Eye into player progression.
 * When reaching 6 eyes:
 * - maxHp expands permanently (+20 HP: 100 -> 120 HP)
 * - hp is fully restored to maxHp
 * - gorgonEyes resets to 0
 * - gorgonUpgrades increments by 1
 * Returns true if an upgrade was triggered.
 */
export function collectGorgonEye(player: EntityState): boolean {
  player.gorgonEyes += 1;
  if (player.gorgonEyes >= CONFIG.economy.chests.gorgonEyesPerUpgrade) {
    player.maxHp += CONFIG.economy.chests.healthUpgradeBonus;
    player.hp = player.maxHp;
    player.gorgonEyes = 0;
    player.gorgonUpgrades += 1;
    return true;
  }
  return false;
}

/**
 * Collects a Phoenix Feather into player progression.
 * When reaching 6 feathers:
 * - maxMp expands permanently (+20 MP: 100 -> 120 MP)
 * - mp is fully restored to maxMp
 * - phoenixFeathers resets to 0
 * - phoenixUpgrades increments by 1
 * Returns true if an upgrade was triggered.
 */
export function collectPhoenixFeather(player: EntityState): boolean {
  player.phoenixFeathers += 1;
  if (player.phoenixFeathers >= CONFIG.economy.chests.phoenixFeathersPerUpgrade) {
    player.maxMp += CONFIG.economy.chests.manaUpgradeBonus;
    player.mp = player.maxMp;
    player.phoenixFeathers = 0;
    player.phoenixUpgrades += 1;
    return true;
  }
  return false;
}

/**
 * Deterministic simulation step for chests: context-action (R2) held next to a
 * closed one opens it, with Kratos anchored (vx = 0), in `openDurationTicks`;
 * then it gives what it holds. Letting go or taking a hit closes it again.
 */
export function stepChests(
  chests: ChestState[],
  player: EntityState | undefined,
  actions: readonly GameAction[],
): void {
  if (!player || player.isDead) {
    return;
  }

  const holds = actions.includes('context-action') && player.hitstunTicks === 0;

  for (let i = 0; i < chests.length; i += 1) {
    const chest = chests[i];

    if (chest.state === 'closed') {
      if (holds && isNearChest(player, chest)) {
        chest.state = 'opening';
        chest.openProgressTicks = 1;
        player.vx = 0;
      }
    } else if (chest.state === 'opening' && !holds) {
      chest.state = 'closed';
      chest.openProgressTicks = 0;
    } else if (chest.state === 'opening') {
      player.vx = 0;
      if (chest.openProgressTicks < CONFIG.economy.chests.openDurationTicks) {
        chest.openProgressTicks += 1;
      } else {
        chest.state = 'open';
        chest.itemAbsorbed = true;
        if (chest.type === 'gorgon_eye') {
          collectGorgonEye(player);
        } else if (chest.type === 'phoenix_feather') {
          collectPhoenixFeather(player);
        } else if (chest.type === 'red_orbs') {
          player.redOrbs += CONFIG.economy.chests.redOrbsChestValue;
        }
      }
    }
  }
}
