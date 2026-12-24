import Phaser from 'phaser';
import { CONFIG } from '../config';
import { endPrompts } from '../input/endScreen';
import type { CombatStats, EntityState, GameFlowState } from '../sim/types';
import type { MenuDevice } from './menu/menuScreens';

/** The victory and defeat screens; the title and the pause are the menus of `src/ui/menu/` (D-64). */
export class GameFlowOverlay {
  private readonly depth: number;
  private pulseTimer = 0;

  // Victory Screen Elements
  private victoryContainer: Phaser.GameObjects.Container;
  private victoryVeil: Phaser.GameObjects.Rectangle;
  private victoryBoxBg: Phaser.GameObjects.Rectangle;
  private victoryBoxBevel: Phaser.GameObjects.Rectangle;
  private victoryBoxShadow: Phaser.GameObjects.Rectangle;
  private victoryTitleText: Phaser.GameObjects.Text;
  private victorySubText: Phaser.GameObjects.Text;
  private victoryStatsText: Phaser.GameObjects.Text;
  private victoryPromptText: Phaser.GameObjects.Text;

  // Game Over Elements
  private gameOverContainer: Phaser.GameObjects.Container;
  private gameOverVeil: Phaser.GameObjects.Rectangle;
  private gameOverBoxBg: Phaser.GameObjects.Rectangle;
  private gameOverBoxBevel: Phaser.GameObjects.Rectangle;
  private gameOverTitleText: Phaser.GameObjects.Text;
  private gameOverPromptText: Phaser.GameObjects.Text;

  private currentFlowState: GameFlowState = 'playing';

  constructor(scene: Phaser.Scene) {
    this.depth = CONFIG.ui?.depth ?? 150;
    const { width, height } = CONFIG.internal;
    const colors = CONFIG.ui.colors;

    // ========================================================
    // 1. VICTORY SCREEN CONTAINER
    // ========================================================
    this.victoryContainer = scene.add.container(0, 0).setDepth(this.depth).setScrollFactor(0);
    this.victoryVeil = scene.add
      .rectangle(0, 0, width, height, 0x050409, 0.82)
      .setOrigin(0, 0)
      .setScrollFactor(0);
    this.victoryContainer.add(this.victoryVeil);

    const victW = 350;
    const victH = 190;
    const victX = width / 2;
    const victY = height / 2;

    this.victoryBoxBg = scene.add
      .rectangle(victX, victY, victW, victH, 0x160f0b, 0.96)
      .setOrigin(0.5);
    this.victoryBoxBevel = scene.add
      .rectangle(victX, victY - victH / 2, victW, 2, 0xfacc15)
      .setOrigin(0.5, 0);
    this.victoryBoxShadow = scene.add
      .rectangle(victX, victY + victH / 2 - 2, victW, 2, 0x0a0503)
      .setOrigin(0.5, 0);
    this.victoryContainer.add([this.victoryBoxBg, this.victoryBoxBevel, this.victoryBoxShadow]);

    this.victoryTitleText = scene.add
      .text(victX, victY - 74, '¡NIVEL 1 COMPLETADO!', {
        color: colors.goldBright,
        fontFamily: CONFIG.ui.fontFamily,
        fontSize: '15px',
        fontStyle: 'bold',
        stroke: '#7f1d1d',
        strokeThickness: 3,
      })
      .setOrigin(0.5);
    this.victoryContainer.add(this.victoryTitleText);

    this.victorySubText = scene.add
      .text(victX, victY - 54, 'LA HIDRA DE LERNA HA SIDO DERROTADA EN LA PROA', {
        color: colors.bronze,
        fontFamily: CONFIG.ui.fontFamily,
        fontSize: '8px',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.victoryContainer.add(this.victorySubText);

    this.victoryStatsText = scene.add
      .text(victX, victY - 2, '', {
        color: '#f8fafc',
        fontFamily: CONFIG.ui.fontFamily,
        fontSize: '9px',
        align: 'center',
        lineSpacing: 5,
      })
      .setOrigin(0.5);
    this.victoryContainer.add(this.victoryStatsText);

    this.victoryPromptText = scene.add
      .text(victX, victY + 70, '', {
        color: colors.gold,
        fontFamily: CONFIG.ui.fontFamily,
        fontSize: '9px',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.victoryContainer.add(this.victoryPromptText);
    this.victoryContainer.setVisible(false);

    // ========================================================
    // 2. GAME OVER CONTAINER
    // ========================================================
    this.gameOverContainer = scene.add.container(0, 0).setDepth(this.depth).setScrollFactor(0);
    this.gameOverVeil = scene.add
      .rectangle(0, 0, width, height, 0x220505, 0.78)
      .setOrigin(0, 0)
      .setScrollFactor(0);
    this.gameOverContainer.add(this.gameOverVeil);

    this.gameOverBoxBg = scene.add
      .rectangle(width / 2, height / 2, 280, 75, 0x140505, 0.9)
      .setOrigin(0.5);
    this.gameOverBoxBevel = scene.add
      .rectangle(width / 2, height / 2 - 37, 280, 2, 0xef4444)
      .setOrigin(0.5, 0);
    this.gameOverContainer.add([this.gameOverBoxBg, this.gameOverBoxBevel]);

    this.gameOverTitleText = scene.add
      .text(width / 2, height / 2 - 12, 'HAS MUERTO', {
        color: '#ef4444',
        fontFamily: CONFIG.ui.fontFamily,
        fontSize: '18px',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5);
    this.gameOverContainer.add(this.gameOverTitleText);

    this.gameOverPromptText = scene.add
      .text(width / 2, height / 2 + 16, '', {
        color: '#fef08a',
        fontFamily: CONFIG.ui.fontFamily,
        fontSize: '9px',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.gameOverContainer.add(this.gameOverPromptText);
    this.gameOverContainer.setVisible(false);
  }

  update(
    flowState: GameFlowState,
    player?: EntityState,
    stats?: CombatStats,
    hasCheckpoint: boolean = false,
    dt: number = 0.016,
    device: MenuDevice = 'keyboard',
  ): void {
    this.currentFlowState = flowState;
    this.pulseTimer += dt * 4;
    const pulseAlpha = 0.7 + 0.3 * Math.abs(Math.sin(this.pulseTimer));

    // Visibility toggles
    this.victoryContainer.setVisible(flowState === 'victory');
    this.gameOverContainer.setVisible(flowState === 'gameover');

    if (flowState === 'victory') {
      const s = stats ?? {
        totalKills: 0,
        redOrbs: player?.redOrbs ?? 0,
        chestsOpened: 0,
        totalChests: 4,
        rank: 'GUERRERO ESPARTANO',
      };
      this.victoryStatsText.setText(
        `ENEMIGOS ABATIDOS: ${s.totalKills}\n` +
        `ORBES ROJOS RECOLECTADOS: ${s.redOrbs}\n` +
        `COFRES DESCUBIERTOS: ${s.chestsOpened} / ${s.totalChests}\n\n` +
        `RANGO DE COMBATE: ★ ${s.rank} ★`,
      );
      this.victoryPromptText.setText(endPrompts(device, hasCheckpoint).victory).setAlpha(pulseAlpha);
    } else if (flowState === 'gameover') {
      this.gameOverPromptText
        .setText(endPrompts(device, hasCheckpoint).respawn)
        .setAlpha(pulseAlpha);
    }
  }

  isVictoryVisible(): boolean {
    return this.victoryContainer.visible;
  }

  isGameOverVisible(): boolean {
    return this.gameOverContainer.visible;
  }

  getFlowState(): GameFlowState {
    return this.currentFlowState;
  }

  destroy(): void {
    this.victoryContainer.destroy();
    this.gameOverContainer.destroy();
  }
}
