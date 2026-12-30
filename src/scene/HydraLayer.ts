import type Phaser from 'phaser';
import { BLADE_KEY, HYDRA_PAGE_KEYS } from '../assets/manifest';
import { CONFIG } from '../config';
import { drawStrikeChain } from '../entities/chainLinks';
import { crackleSeed, drawArc, drawBolt, drawBurst, drawElectrocuted, drawLeader } from '../entities/magicArt';
import { PixelLayer } from '../entities/pixelLayer';
import { bladeDirection, buildBladeDirections, type BladeDirections } from '../entities/strikeArt';
import HYDRA from '../sim/hydra-motion.json' with { type: 'json' };
import { hydraAnchors } from '../sim/hydraPose';
import type { HydraStage, PlacedBlade } from './hydraStage';

/** Behind Kratos and his shadow; what he does to her goes in front of them both. */
const DEPTH_HEAD = -0.15;
const DEPTH_CHAIN = 1.1;
const DEPTH_BLADE = 1.11;
const DEPTH_BOLT = 1.3;
const DEPTH_GLINT = -0.14;
/** Ticks the lightning stays and how often it jumps. */
const BOLT_TICKS = 26;
const BOLT_BEAT = 7;
const LEADER_TICKS = 12;
/** Page, x, y, width, height and corner from the point of the deck she is drawn from; `null` when she is out of sight. */
const CUTS = HYDRA.cuts as unknown as readonly (readonly number[] | null)[];

/** The Hydra, as she fights and in her finisher: her head and neck, his blades, the chain between them and the lightning (D-74). */
export class HydraLayer {
  private readonly head: Phaser.GameObjects.Image;
  private readonly blades: Phaser.GameObjects.Image[];
  private readonly chain: PixelLayer;
  private readonly light: PixelLayer;
  private readonly glint: Phaser.GameObjects.Graphics;
  private readonly directions: BladeDirections;

  constructor(scene: Phaser.Scene) {
    const { width, height } = CONFIG.internal;
    const { w, h } = CONFIG.presentation.strikeArt.bladeSize;
    this.directions = buildBladeDirections(scene, BLADE_KEY, w, h);
    CUTS.forEach((cut, i) => {
      if (!cut) return;
      const page = scene.textures.get(HYDRA_PAGE_KEYS[cut[0]]);
      if (!page.has(String(i))) page.add(String(i), 0, cut[1], cut[2], cut[3], cut[4]);
    });
    this.head = scene.add.image(0, 0, HYDRA_PAGE_KEYS[0]).setOrigin(0, 0).setDepth(DEPTH_HEAD).setVisible(false);
    this.glint = scene.add.graphics().setDepth(DEPTH_GLINT);
    this.blades = [0, 1].map(() => scene.add.image(0, 0, this.directions.keys[0]).setOrigin(0, 0).setDepth(DEPTH_BLADE).setVisible(false));
    this.chain = new PixelLayer(scene, 'hydra-chain-layer', DEPTH_CHAIN, width, height);
    this.light = new PixelLayer(scene, 'hydra-light-layer', DEPTH_BOLT, width, height);
  }

  update(stage: Readonly<HydraStage> | null, scrollX: number, frame: number): void {
    const cut = stage && CUTS[stage.head.frame];
    this.head.setVisible(Boolean(cut));
    this.blades.forEach((image, i) => this.place(image, stage?.blades[i]));
    this.chain.clear();
    this.light.clear();
    this.glint.clear();
    if (stage) {
      const { frame: drawing, x, y } = stage.head;
      if (cut) this.head.setTexture(HYDRA_PAGE_KEYS[cut[0]], String(drawing)).setPosition(Math.round(x) + cut[5], Math.round(y) + cut[6]);
      if (stage.glint) this.spark(stage.glint);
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

  /** The same spark as in the eye of an archer about to shoot, at her size. */
  private spark(at: readonly [number, number]): void {
    const [x, y] = [Math.round(at[0]), Math.round(at[1])];
    this.glint.fillStyle(CONFIG.presentation.enemyPlaceholder.telegraphColor).fillRect(x - 6, y, 13, 1).fillRect(x, y - 6, 1, 13).fillRect(x - 2, y - 1, 5, 3).fillRect(x - 1, y - 2, 3, 5);
    this.glint.fillStyle(0xffffff).fillRect(x - 1, y, 3, 1).fillRect(x, y - 1, 1, 3);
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
    const skull = hydraAnchors(head.frame).head;
    drawElectrocuted(this.light, Math.round(head.x + skull[0]) - 14, Math.round(head.y + skull[1]) + 26, 60, age % BOLT_BEAT, seed);
    drawElectrocuted(this.light, Math.round(head.x + skull[0]) + 46, Math.round(head.y + skull[1]) + 26, 60, age % BOLT_BEAT, seed + 1);
    drawBurst(this.light, x, y, age, 22);
  }

  private place(image: Phaser.GameObjects.Image, blade: Readonly<PlacedBlade> | undefined): void {
    image.setVisible(blade !== undefined);
    if (!blade) return;
    const k = bladeDirection(blade.deg);
    const { w, h } = this.directions.sizes[k];
    image.setTexture(this.directions.keys[k]).setPosition(Math.round(blade.x - w / 2), Math.round(blade.y - h / 2));
    image.setCrop(0, 0, w, h - (blade.sunk ?? 0));
  }
}
