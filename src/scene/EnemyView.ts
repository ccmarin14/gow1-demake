import Phaser from 'phaser';
import { ARCHER_AIM_KEY, ARCHER_KEY } from '../assets/manifest';
import { CONFIG } from '../config';
import { AIM_TIP, BOW_HAND, archerFrame, arrowPixels, drawnBow, sunkRows } from '../entities/archerArt';
import { temperOf } from '../sim/temper';
import type { EntityState } from '../sim/types';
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

  update(enemy: Readonly<EntityState>, player?: Readonly<EntityState> | null): void {
    const blockedRecovery = enemy.aiState === 'recover' && enemy.blockedSlash ? enemy : null;
    // A display update can advance past the early recovery ticks in one step.
    // Always present the contact pose on the first update that sees this block.
    const firstBlockedFrame = blockedRecovery !== null && blockedRecovery !== this.shownBlockedRecovery;
    // On guard he only moves to step back, slower than he walks: the walk played backwards at half its pace
    const pictured = enemy.aiState === 'guard' && Math.abs(enemy.vx) >= 1
      ? { ...enemy, aiState: 'approach' as const, aiTicks: 31 - (Math.floor(enemy.aiTicks / 2) % 32) }
      : enemy.aiState === 'approach'
        ? { ...enemy, aiTicks: enemy.aiTicks * (temperOf(enemy).speed / CONFIG.enemy.legionnaire.hordes[0].speed) } // the legs keep the pace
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

    // Sombra de contacto terrestre (se atenúa cuando está alzado en el aire o muere)
    this.shadow.setPosition(drawX, enemy.y - 1);
    this.shadow.setVisible(
      CONFIG.presentation.playerShadow.enabled && (enemy.grounded || isGrabVictim) && enemy.aiState !== 'death' && !torn,
    );
  }

  destroy(): void {
    this.shadow.destroy();
    this.sprite.destroy();
  }
}

/** An arrow in whole pixels, with its middle on `x`, `y`. */
export function drawArrow(g: Phaser.GameObjects.Graphics, x: number, y: number, vx: number, vy: number, color: number): void {
  g.fillStyle(color);
  for (const [px, py] of arrowPixels(vx, vy)) g.fillRect(Math.round(x) + px, Math.round(y) + py, 1, 1);
}

/**
 * The archer with the two frames he has: at rest and drawing his bow level. What is missing to act his states: draw at an
 * angle, let go, walk, hit, in the air and dead. Until then an arrow on his resting bow tells that he aims from his
 * platform, he shakes when he is hit and sinks when he dies.
 */
export class ArcherView {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly bow: Phaser.GameObjects.Graphics;
  private diedAt: number | null = null;

  constructor(scene: Phaser.Scene) {
    const { width, height, color, alpha } = CONFIG.presentation.playerShadow;
    this.shadow = scene.add.ellipse(0, 0, width, height, color, alpha).setDepth(-0.1);
    this.sprite = scene.add.sprite(0, 0, ARCHER_KEY).setOrigin(0.5, 1).setDepth(1);
    this.bow = scene.add.graphics().setDepth(1.1);
  }

  update(archer: Readonly<EntityState>, player: Readonly<EntityState> | null, frame: number): void {
    const held = player ? victimPose(player, archer) : null;
    const x = held?.x ?? archer.x;
    const y = held?.y ?? archer.y;
    const dead = archer.aiState === 'death';
    if (!dead) this.diedAt = null;
    else this.diedAt ??= frame;
    const frameKey = archerFrame(archer);
    if (this.sprite.texture.key !== frameKey) this.sprite.setTexture(frameKey);
    const { width, height } = this.sprite;
    const sunk = this.diedAt === null ? 0 : sunkRows(frame - this.diedAt, height);

    const shakeX = !held && archer.hitstunTicks > 0 && archer.hitstunTicks % 2 === 1 ? 1 : 0;
    this.sprite
      .setPosition(x + shakeX, y + sunk)
      .setCrop(0, 0, width, height - sunk)
      .setFlipX(held?.flipX ?? archer.facing === -1)
      .setDepth(held?.depth ?? 1)
      .setVisible(sunk < height && !victimTorn(player, archer));
    this.shadow
      .setPosition(x, archer.y - 1)
      .setVisible(CONFIG.presentation.playerShadow.enabled && archer.grounded && !dead && this.sprite.visible);

    this.bow.clear();
    const shot = drawnBow(archer, player);
    if (!shot) return;
    const { arrow, telegraphColor } = CONFIG.presentation.enemyPlaceholder;
    const speed = Math.hypot(shot.vx, shot.vy);
    const at = (along: number): [number, number] => [
      archer.x + archer.facing * BOW_HAND.x + (shot.vx / speed) * along,
      archer.y + BOW_HAND.y + (shot.vy / speed) * along,
    ];
    // the drawing of the draw brings its own arrow
    const drawn = frameKey === ARCHER_AIM_KEY;
    if (!drawn) drawArrow(this.bow, ...at(4 - shot.pull), shot.vx, shot.vy, arrow.color);
    if (shot.glint) {
      const tip: [number, number] = drawn ? [archer.x + archer.facing * AIM_TIP.x, archer.y + AIM_TIP.y] : at(9 - shot.pull);
      const [gx, gy] = tip.map(Math.round);
      this.bow.fillStyle(telegraphColor).fillRect(gx - 2, gy, 5, 1).fillRect(gx, gy - 2, 1, 5);
      this.bow.fillStyle(0xffffff).fillRect(gx, gy, 1, 1);
    }
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    this.bow.destroy();
  }
}
