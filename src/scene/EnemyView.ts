import Phaser from 'phaser';
import { CONFIG } from '../config';
import { burns } from '../entities/furyArt';
import type { EntityState } from '../sim/types';
import { FuryLayer } from './FuryLayer';
import { tumbleFrame, victimPose, victimTorn } from './grabPose';
import { getLegionnaireFrameKey } from './legionnaireFrames';
import { convulsionFrame } from './magicPose';

/**
 * Presentación visual del legionario no-muerto:
 * - Sprite con cuadro seleccionado según el estado de la IA (`aiState`, `aiTicks`, `vy`).
 * - Orientación horizontal por `facing`.
 * - Sombra de contacto elíptica en el suelo idéntica a la de Kratos.
 * - Sin parpadeos de color artificiales (el aviso/telegraph ya viene ilustrado en los cuadros).
 */
export class EnemyView {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private fury: FuryLayer | null = null;
  private shownBlockedRecovery: Readonly<EntityState> | null = null;

  constructor(
    scene: Phaser.Scene,
    spawnX: number,
    spawnY: number,
  ) {
    const shadowCfg = CONFIG.presentation.playerShadow;
    this.shadow = scene.add
      .ellipse(spawnX, spawnY - 1, shadowCfg.width, shadowCfg.height, shadowCfg.color, shadowCfg.alpha)
      .setDepth(-0.1)
      .setVisible(false);

    this.sprite = scene.add
      .sprite(spawnX, spawnY, 'legionnaire-idle-00')
      .setOrigin(0.5, 1)
      .setDepth(1);
  }

  update(enemy: Readonly<EntityState>, player?: Readonly<EntityState> | null, frame = 0): void {
    const blockedRecovery = enemy.aiState === 'recover' && enemy.blockedSlash ? enemy : null;
    // A display update can advance past the early recovery ticks in one step.
    // Always present the contact pose on the first update that sees this block.
    const firstBlockedFrame = blockedRecovery !== null && blockedRecovery !== this.shownBlockedRecovery;
    // On guard he only moves to step back, slower than he walks: the walk played backwards at half its pace
    const pictured = enemy.aiState === 'guard' && Math.abs(enemy.vx) >= 1
      ? { ...enemy, aiState: 'approach' as const, aiTicks: 31 - (Math.floor(enemy.aiTicks / 2) % 32) }
      : enemy;
    let textureKey = (player && convulsionFrame(player, enemy)) ?? getLegionnaireFrameKey(pictured, firstBlockedFrame);
    this.shownBlockedRecovery = blockedRecovery;
    let drawX = enemy.x;
    let drawY = enemy.y;

    const victim = player ? victimPose(player, enemy) : null;
    const isGrabVictim = victim !== null;
    let flipX = enemy.facing === -1;
    if (victim) {
      drawX = victim.x;
      drawY = victim.y;
      textureKey = victim.textureKey;
      flipX = victim.flipX;
    }
    this.sprite.setDepth(victim ? victim.depth : 1);

    // Thrown by the Toss he tumbles in flight: four frames, a quarter turn each (pixel art is never rotated)
    const thrownBody = enemy.thrownDead === true && !enemy.grounded;
    if (!isGrabVictim && (enemy.aiState === 'juggle' || thrownBody) && Math.abs(enemy.vx) >= 160) {
      textureKey = tumbleFrame(enemy);
      flipX = enemy.vx < 0;
    }

    if (this.sprite.texture.key !== textureKey) {
      this.sprite.setTexture(textureKey);
    }

    // Leve sacudida en hitstun para reforzar el impacto
    const shakeX = !isGrabVictim && enemy.hitstunTicks > 0 && enemy.hitstunTicks % 2 === 1 ? 1 : 0;
    this.sprite.setPosition(drawX + shakeX, drawY);
    this.sprite.setFlipX(flipX);
    this.sprite.setRotation(0);
    // Torn in two by the Rip: the two halves are drawn by RipHalves, the body is not
    const torn = victimTorn(player, enemy);
    this.sprite.setVisible(!torn);
    if (enemy.furious) this.fury ??= new FuryLayer(this.sprite.scene);
    this.fury?.update(this.sprite, burns(enemy), frame);

    // Sombra de contacto terrestre (se atenúa cuando está alzado en el aire o muere)
    this.shadow.setPosition(drawX, enemy.y - 1);
    this.shadow.setVisible(
      CONFIG.presentation.playerShadow.enabled && (enemy.grounded || isGrabVictim) && enemy.aiState !== 'death' && !torn,
    );
  }

  destroy(): void {
    this.fury?.destroy();
    this.shadow.destroy();
    this.sprite.destroy();
  }
}
