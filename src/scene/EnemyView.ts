import Phaser from 'phaser';
import { ARCHER_KEY } from '../assets/manifest';
import { CONFIG } from '../config';
import { ArcherActor, ArrowBeam, arrowSprite, glintAt } from '../entities/archerArt';
import type { BeamTone } from '../entities/archerArt';
import { temperOf } from '../sim/temper';
import type { ArrowState, EntityState } from '../sim/types';
import { ownFrame, tumbleFrame, victimPose, victimTorn } from './grabPose';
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

  /** Texture key of the frame it shows now. */
  get frameKey(): string {
    return this.sprite.texture.key;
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

/** The archer: `ArcherActor` says which of his drawings he shows, this places it. */
export class ArcherView {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly glint: Phaser.GameObjects.Graphics;
  private readonly actor = new ArcherActor();

  constructor(scene: Phaser.Scene) {
    const { width, height, color, alpha } = CONFIG.presentation.playerShadow;
    this.shadow = scene.add.ellipse(0, 0, width, height, color, alpha).setDepth(-0.1);
    this.sprite = scene.add.sprite(0, 0, ARCHER_KEY).setOrigin(0.5, 1).setDepth(1);
    this.glint = scene.add.graphics().setDepth(1.1);
  }

  /** Texture key of the frame it shows now. */
  get frameKey(): string {
    return this.sprite.texture.key;
  }

  update(archer: Readonly<EntityState>, player: Readonly<EntityState> | null, frame: number): void {
    const held = player ? victimPose(player, archer) : null;
    const look = this.actor.see(archer, player, frame);
    const shocked = player && convulsionFrame(player, archer);
    const key = shocked ? ownFrame(archer, shocked) : look.key;
    if (this.sprite.texture.key !== key) this.sprite.setTexture(key);
    const x = held?.x ?? archer.x;
    const shakeX = !held && archer.hitstunTicks > 0 && archer.hitstunTicks % 2 === 1 ? 1 : 0;
    const torn = victimTorn(player, archer);
    this.sprite
      .setPosition(x + shakeX, held?.y ?? archer.y)
      .setFlipX(look.flipX)
      .setDepth(held?.depth ?? 1)
      .setVisible(!torn);
    this.shadow
      .setPosition(x, archer.y - 1)
      .setVisible(CONFIG.presentation.playerShadow.enabled && archer.grounded && archer.aiState !== 'death' && !torn);

    this.glint.clear();
    const at = glintAt(archer, key);
    if (!at) return;
    const { telegraphColor } = CONFIG.presentation.enemyPlaceholder;
    this.glint.fillStyle(telegraphColor).fillRect(at[0] - 2, at[1], 5, 1).fillRect(at[0], at[1] - 2, 1, 5);
    this.glint.fillStyle(0xffffff).fillRect(at[0], at[1], 1, 1);
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    this.glint.destroy();
  }
}

/** The light behind an arrow, from the ember of its head to the dark; gold once Kratos has sent it back. */
const BEAM_COLORS: Record<'shot' | 'returned', Record<BeamTone, number>> = {
  shot: { halo: 0xff8a2a, edge: 0xa83e24, body: 0xf08a34, core: 0xffe2b4 },
  returned: { halo: 0xffd23a, edge: 0xb07a10, body: 0xffc81e, core: 0xffffff },
};
const HALO_ALPHA = 0.28;

/** An arrow in flight and its beam of light, which outlives it for a moment. */
export class ArrowView {
  private readonly sprite: Phaser.GameObjects.Image;
  private readonly halo: Phaser.GameObjects.Graphics;
  private readonly light: Phaser.GameObjects.Graphics;
  private readonly beam = new ArrowBeam();
  private colors = BEAM_COLORS.shot;
  private frame = 0;
  private landing: Readonly<ArrowState> | null = null;

  constructor(scene: Phaser.Scene) {
    this.sprite = scene.add.image(0, 0, ARCHER_KEY).setDepth(20);
    // the halo adds its light to the deck; the beam itself is solid pixels
    this.halo = scene.add.graphics().setDepth(19.8).setBlendMode(Phaser.BlendModes.ADD);
    this.light = scene.add.graphics().setDepth(19.9);
  }

  update(arrow: Readonly<ArrowState>, frame: number): void {
    const { key, flipX, x, y } = arrowSprite(arrow);
    this.sprite.setTexture(key).setFlipX(flipX).setPosition(Math.round(x), Math.round(y));
    this.colors = arrow.reflected ? BEAM_COLORS.returned : BEAM_COLORS.shot;
    this.frame = frame;
    this.beam.follow(arrow);
    if (arrow.touched) this.landing = arrow;
    this.draw();
  }

  /** The arrow is gone: puts its light out, tick by tick. False when nothing is left to draw. */
  fade(frame: number): boolean {
    this.sprite.setVisible(false);
    if (this.landing) this.beam.land(this.landing);
    this.landing = null;
    let left = frame >= this.frame;
    for (; left && this.frame < frame; this.frame += 1) left = this.beam.fade();
    this.draw();
    return left;
  }

  private draw(): void {
    this.halo.clear();
    this.light.clear();
    for (const { x, y, h, tone } of this.beam.slices()) {
      const layer = tone === 'halo' ? this.halo : this.light;
      layer.fillStyle(this.colors[tone], tone === 'halo' ? HALO_ALPHA : 1).fillRect(x, y, 1, h);
    }
  }

  destroy(): void {
    this.sprite.destroy();
    this.halo.destroy();
    this.light.destroy();
  }
}
