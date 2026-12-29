import { CONFIG } from '../config';
import type { CombatStats } from '../sim/types';
import type { MenuDevice } from '../ui/menu/menuScreens';

/** What the death and victory screens say, in the words of what the player holds. */
export function endPrompts(device: MenuDevice, hasCheckpoint: boolean): { respawn: string; respawnNotice: string; victory: string } {
  if (device === 'touch') {
    return {
      respawn: hasCheckpoint ? 'TOCA PARA REAPARECER' : 'TOCA PARA REINTENTAR',
      respawnNotice: hasCheckpoint ? 'HAS MUERTO - TOCA PARA REAPARECER' : 'DERROTA - TOCA PARA REINTENTAR',
      victory: 'TOCA PARA VOLVER A JUGAR  ·  PAUSA: MENÚ PRINCIPAL',
    };
  }
  return {
    respawn: hasCheckpoint ? '[R] REAPARECER EN CHECKPOINT' : '[R] REINTENTAR',
    respawnNotice: hasCheckpoint ? 'HAS MUERTO - PULSA R PARA REAPARECER' : 'DERROTA - PULSA R PARA REINTENTAR',
    victory: '[R] VOLVER A JUGAR  ·  [ESC] MENÚ PRINCIPAL',
  };
}

/** What the victory screen tells of the fight: `hordes` for the level of the horde blocks, `boss` if the Hydra ends it. */
export function victoryWords(stats: Readonly<CombatStats>, hordes: boolean, boss = false): { title: string; count: string } {
  const chests = stats.totalChests > 0 ? `COFRES DESCUBIERTOS: ${stats.chestsOpened} / ${stats.totalChests}\n` : '';
  return {
    title: hordes ? (boss ? 'LAS HORDAS Y LA HIDRA HAN CAÍDO' : 'TODAS LAS HORDAS HAN CAÍDO') : `${CONFIG.presentation.hud.boss.name} HA SIDO DERROTADA EN LA PROA`,
    count: `ENEMIGOS ABATIDOS: ${stats.totalKills}\nORBES ROJOS RECOLECTADOS: ${stats.redOrbs}\n${chests}\nRANGO DE COMBATE: ★ ${stats.rank} ★`,
  };
}

/** Lets a finger on the death or victory screen do what R does. */
export class EndScreen {
  private wasShown = false;

  /**
   * Whether to restart now. Call it once per screen frame: `shown` tells that one of those screens is up and `touched`
   * that a finger has come down since the last call. The finger that came down before the screen did not mean it.
   */
  restarts(shown: boolean, touched: boolean): boolean {
    const answers = this.wasShown && shown && touched;
    this.wasShown = shown;
    return answers;
  }
}
