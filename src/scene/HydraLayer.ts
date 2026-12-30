import type Phaser from 'phaser';
import { BLADE_KEY, HYDRA_CANVAS } from '../assets/manifest';
import { CONFIG } from '../config';
import { drawStrikeChain } from '../entities/chainLinks';
import { crackleSeed, drawArc, drawBolt, drawBurst, drawElectrocuted, drawLeader } from '../entities/magicArt';
import { PixelLayer } from '../entities/pixelLayer';
import { bladeDirection, buildBladeDirections, type BladeDirections } from '../entities/strikeArt';
import type { HydraStage, PlacedBlade } from './hydraStage';

/** Behind Kratos and his shadow; what he does to her goes in front of them both. */
const DEPTH_HEAD = -0.15;
const DEPTH_CHAIN = 1.1;
const DEPTH_BLADE = 1.11;
const DEPTH_BOLT = 1.3;
/** Ticks the lightning stays, how often it jumps, and the ones its white lasts. */
const BOLT_TICKS = 26;
const BOLT_BEAT = 7;
const FLASH_TICKS = 7;
const LEADER_TICKS = 12;

/** The fallen Hydra and what Kratos does to her: her head, his blades, the chain between them and the lightning (D-74). */
export class HydraLayer {
  private readonly head: Phaser.GameObjects.Image;
  private readonly blades: Phaser.GameObjects.Image[];
  private readonly chain: PixelLayer;
  private readonly light: PixelLayer;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly directions: BladeDirections;

  constructor(scene: Phaser.Scene) {
    const { width, height } = CONFIG.internal;
    const { w, h } = CONFIG.presentation.strikeArt.bladeSize;
    this.directions = buildBladeDirections(scene, BLADE_KEY, w, h);
    this.head = scene.add.image(0, 0, 'hydra-down').setOrigin(HYDRA_CANVAS.feetX / HYDRA_CANVAS.w, 1).setDepth(DEPTH_HEAD).setVisible(false);
    this.blades = [0, 1].map(() => scene.add.image(0, 0, this.directions.keys[0]).setOrigin(0, 0).setDepth(DEPTH_BLADE).setVisible(false));
    this.chain = new PixelLayer(scene, 'hydra-chain-layer', DEPTH_CHAIN, width, height);
    this.light = new PixelLayer(scene, 'hydra-light-layer', DEPTH_BOLT, width, height);
    this.flash = scene.add.rectangle(0, 0, width, height, 0xe9f8ff).setOrigin(0, 0).setScrollFactor(0)
      .setDepth(CONFIG.presentation.hud.depth - 3).setVisible(false);
  }

  update(stage: Readonly<HydraStage> | null, scrollX: number, frame: number): void {
    this.head.setVisible(stage !== null);
    this.blades.forEach((image, i) => this.place(image, stage?.blades[i]));
    this.chain.clear();
    this.light.clear();
    this.flash.setVisible(false);
    if (stage) {
      const { key, x, y } = stage.head;
      this.head.setTexture(key).setPosition(Math.round(x), Math.round(y));
      const { chain, bolt } = stage;
      if (chain) {
        this.chain.setWindow(Math.round(scrollX), 0);
        drawStrikeChain(this.chain, chain.from, chain.to, chain.sag);
      }
      if (bolt && bolt.age < BOLT_TICKS) this.strike(stage, scrollX, frame);
    }
    this.chain.flush();
    this.light.flush();
  }

  private strike({ bolt, chain, head }: Readonly<HydraStage>, scrollX: number, frame: number): void {
    const { at, age } = bolt!;
    const [x, y] = [Math.round(at[0]), Math.round(at[1])];
    const seed = crackleSeed(frame, 74);
    this.light.setWindow(Math.round(scrollX), 0);
    if (age < 0) {
      if (age >= -LEADER_TICKS) drawLeader(this.light, x, 0, y, 1 + age / LEADER_TICKS, seed);
      return;
    }
    // down the blade into her skull, and along the chain to the deck
    const hot = age % BOLT_BEAT < 3;
    if (hot) drawBolt(this.light, x, 0, y, age < 3 ? 2 : 1, seed);
    if (chain) drawArc(this.light, chain.from[0], chain.from[1], chain.to[0], chain.to[1], 4, seed, hot);
    drawElectrocuted(this.light, Math.round(head.x) - 14, Math.round(head.y) - 4, 60, age % BOLT_BEAT, seed);
    drawElectrocuted(this.light, Math.round(head.x) + 34, Math.round(head.y) - 14, 60, age % BOLT_BEAT, seed + 1);
    drawBurst(this.light, x, y, age, 22);
    const white = Math.max(0, 1 - age / FLASH_TICKS) * 0.8 * CONFIG.vfx.parryClash.flashScale;
    this.flash.setVisible(white > 0).setAlpha(white);
  }

  private place(image: Phaser.GameObjects.Image, blade: Readonly<PlacedBlade> | undefined): void {
    image.setVisible(blade !== undefined);
    if (!blade) return;
    const k = bladeDirection(blade.deg);
    const { w, h } = this.directions.sizes[k];
    image.setTexture(this.directions.keys[k]).setPosition(Math.round(blade.x - w / 2), Math.round(blade.y - h / 2));
  }
}
