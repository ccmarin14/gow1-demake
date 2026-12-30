import Phaser from 'phaser';
import {
  IDLE_KEY,
  IDLE_KEYS,
  PLAYER_KEY,
  RUN_KEY,
  RUN_KEYS,
  WALK_KEY,
  WALK_KEYS,
} from '../assets/manifest';
import { CONFIG } from '../config';
import { WeaponLayer } from '../entities/WeaponLayer';
import { kratosFrameKey } from '../sim/kratosPose';
import type { EntityState, GroundFireState, StrikeSnapshot } from '../sim/types';
import { magicFrameKey, magicLiftPx, magicPoseStyle } from './magicPose';
import type { HarpoonUpView } from './harpoonUp';

/**
 * Presentation of the player: the Kratos sprite and its animation selection,
 * the contact shadow and the weapon layer. It only reads simulation state;
 * all art-specific wiring (frames, anchors, flags) lives here so redrawing the
 * character does not touch `ShellScene`.
 */
export class PlayerView {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly weaponLayer = new WeaponLayer();

  constructor(
    private readonly scene: Phaser.Scene,
    spawn: { x: number; y: number } | undefined,
  ) {
    this.createPlayerAnimations();

    const shadowCfg = CONFIG.presentation.playerShadow;
    this.shadow = scene.add
      .ellipse(0, 0, shadowCfg.width, shadowCfg.height, shadowCfg.color, shadowCfg.alpha)
      .setDepth(-0.1)
      .setVisible(false);

    const { anchorX, anchorY } = CONFIG.player.sprite;
    this.sprite = scene.add
      .sprite(
        spawn ? spawn.x : CONFIG.internal.width / 2,
        spawn ? spawn.y : CONFIG.internal.height,
        PLAYER_KEY,
      )
      .setOrigin(anchorX, anchorY);

    this.weaponLayer.create(scene);
  }

  /** Pauses or resumes the looping animation with the game flow. */
  setPaused(paused: boolean): void {
    const anims = this.sprite.anims;
    if (paused) {
      if (anims.isPlaying) anims.pause();
    } else if (anims.isPaused) {
      anims.resume();
    }
  }

  update(player: Readonly<EntityState>, isOpeningChest: boolean, strike: Readonly<StrikeSnapshot> | null = null): void {
    const lift = magicLiftPx(player);
    this.sprite.setPosition(player.x, player.y - lift);
    this.sprite.setFlipX(player.facing === -1);
    this.applyAnimation(player, isOpeningChest, strike);
    this.shadow.setPosition(player.x, player.y - 1);
    const shadowFactor = 1 - 0.35 * (lift / CONFIG.vfx.magicWave.liftPx);
    this.shadow.setScale(shadowFactor, shadowFactor);
    this.shadow.setVisible(CONFIG.presentation.playerShadow.enabled && player.grounded && !player.isDead);

    // Damage feedback (tint during hitstun)
    if (player.hitstunTicks > 0) {
      this.sprite.setTint(0xff5555);
    } else {
      this.sprite.clearTint();
    }

    // Blink while invulnerable after a hit
    if (player.hurtInvulTicks > 0 && !player.isDead) {
      this.sprite.setAlpha(Math.floor(player.hurtInvulTicks / 4) % 2 === 0 ? 0.4 : 1.0);
    } else if (!player.isDead) {
      this.sprite.setAlpha(1.0);
    }
  }

  /** Texture key of the frame Kratos shows now. */
  get frameKey(): string {
    return this.sprite.texture.key;
  }

  updateWeapon(player: Readonly<EntityState> | null, strike: Readonly<StrikeSnapshot> | null = null, bladesOut = false, harpoonUp: HarpoonUpView | null = null, bladesOff: 0 | 1 | 2 = 0): void {
    this.weaponLayer.update(player, this.sprite.texture.key, strike, bladesOut, harpoonUp, bladesOff);
  }

  /** Fire left burning on the ground by strikes (Plume). */
  updateGroundFires(fires: readonly GroundFireState[]): void {
    this.weaponLayer.drawGroundFires(fires);
  }

  private createPlayerAnimations(): void {
    const defs: { key: string; frames: readonly string[]; frameRate: number }[] = [
      { key: IDLE_KEY, frames: IDLE_KEYS, frameRate: CONFIG.player.idle.frameRate },
      { key: RUN_KEY, frames: RUN_KEYS, frameRate: CONFIG.player.run.frameRate },
      { key: WALK_KEY, frames: WALK_KEYS, frameRate: CONFIG.player.run.frameRate },
    ];
    for (const def of defs) {
      if (this.scene.anims.exists(def.key)) {
        continue;
      }
      // A single drawn frame is not an animation: render it statically instead.
      if (def.frames.length < 2) {
        continue;
      }
      if (!def.frames.every((frame) => this.scene.textures.exists(frame))) {
        continue;
      }
      this.scene.anims.create({
        key: def.key,
        frames: def.frames.map((frame) => ({ key: frame })),
        frameRate: def.frameRate,
        repeat: -1,
      });
    }
  }

  private applyAnimation(
    simPlayer: Readonly<EntityState>,
    isOpeningChest: boolean,
    strike: Readonly<StrikeSnapshot> | null,
  ): void {
    const player = this.sprite;

    if (simPlayer.isDead) {
      this.stopLoop();
      player.setTexture(PLAYER_KEY, 0);
      player.setFlipX(simPlayer.facing === -1);
      player.setRotation(0);
      player.setAlpha(0.65);
      return;
    }

    const { grounded, facing } = simPlayer;
    const speed = Math.abs(simPlayer.vx);
    const rolling = simPlayer.rollPhase !== 'none';

    const magicPose = magicPoseStyle(simPlayer);
    const magicKey = magicFrameKey(magicPose);
    if (magicKey) {
      // The same raised-arm frame runs from the first bridge tick to the last:
      // only the small tremor marks the moment the bolt actually grips him.
      this.stopLoop();
      player.setTexture(magicKey, 0);
      player.setFlipX(facing === -1);
      player.setScale(1, 1);
      player.setRotation(magicPose === 'tension' ? Math.sin(simPlayer.magicTicks * 3.6) * 0.005 : 0);
      player.setAlpha(1);
      player.anims.timeScale = 1;
      return;
    }

    // Elastic landing compression (squash)
    if (CONFIG.presentation.landingSquash && simPlayer.landingTicks > 0 && grounded && !rolling) {
      player.setScale(1.06, 0.92);
    } else {
      player.setScale(1, 1);
    }

    const key = kratosFrameKey(simPlayer, { strike, openingChest: isOpeningChest });
    if (key) {
      // Stop the loop first: a playing animation would overwrite the texture.
      this.stopLoop();
      player.setTexture(this.scene.textures.exists(key) ? key : PLAYER_KEY, 0);
      player.setFlipX((strike?.facing ?? facing) === -1);
      player.setRotation(0);
      player.setAlpha(1);
      player.anims.timeScale = 1;
      return;
    }
    player.setAlpha(1);
    player.setRotation(0);
    if (speed > CONFIG.player.run.idleSpeedThreshold) {
      this.playRun(speed, simPlayer.walking === true);
    } else {
      this.playLoop(IDLE_KEY);
    }
  }

  private stopLoop(): void {
    if (this.sprite.anims.isPlaying) {
      this.sprite.anims.stop();
    }
  }

  private playLoop(key: string): void {
    if (!this.scene.anims.exists(key)) {
      this.sprite.anims.stop();
      this.sprite.setTexture(PLAYER_KEY, 0);
      this.sprite.anims.timeScale = 1;
      return;
    }
    if (this.sprite.anims.currentAnim?.key !== key || !this.sprite.anims.isPlaying) {
      this.sprite.play(key);
    }
    this.sprite.anims.timeScale = 1;
  }

  private playRun(speed: number, walking: boolean): void {
    const { frameRate, minTimeScale, maxTimeScale } = CONFIG.player.run;
    const key = walking ? WALK_KEY : RUN_KEY;
    const stridePx = walking ? CONFIG.player.walk.stridePx : CONFIG.player.run.stridePx;
    if (!this.scene.anims.exists(key)) {
      this.sprite.anims.stop();
      this.sprite.setTexture(PLAYER_KEY, 0);
      return;
    }
    const { currentAnim, currentFrame, isPlaying } = this.sprite.anims;
    if (currentAnim?.key !== key || !isPlaying) {
      // Between the walk and the run the legs go on from the same pose.
      const startFrame = isPlaying && currentFrame ? (walking ? RUN_KEYS : WALK_KEYS).indexOf(currentFrame.textureKey) : 0;
      this.sprite.play({ key, startFrame: Math.max(0, startFrame) });
    }
    // Zero-slide cadence: one loop must cover `stridePx` of ground.
    const cyclesPerSecond = speed / stridePx;
    const target = (cyclesPerSecond * (walking ? WALK_KEYS : RUN_KEYS).length) / frameRate;
    this.sprite.anims.timeScale = Phaser.Math.Clamp(target, minTimeScale, maxTimeScale);
  }
}
