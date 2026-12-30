import type Phaser from 'phaser';
import { BLADE_KEY } from '../assets/manifest';
import { CONFIG } from '../config';
import { drawStrikeChain } from '../entities/chainLinks';
import { crackleSeed, drawArc, drawBolt, drawBurst, drawElectrocuted, drawLeader } from '../entities/magicArt';
import { HydraSkin, SKIN_COLORS } from '../entities/hydraSkin';
import { PixelLayer } from '../entities/pixelLayer';
import { bladeDirection, buildBladeDirections, type BladeDirections } from '../entities/strikeArt';
import { bodyAnchors, layNeck, newNeck, type BodyPose } from '../sim/hydraBody';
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
/** What she can cover, from the point of the deck she is drawn from. */
const WINDOW = { x: -232, y: -262, w: 380, h: 292 };
/** She is drawn again when some part of her has moved this much (px), and slow movements only every other screen. */
const MOVED_PX = 0.45;
const FAST_PX = 2.5;
/** What the light of a blow turns her colours to. */
const LIT = [255, 236, 178];
const LIT_PX = 52;

/** The Hydra, as she fights and in her finisher: her head and neck, his blades, the chain between them and the lightning (D-74). */
export class HydraLayer {
  private readonly head: Phaser.GameObjects.Image;
  private readonly picture: Phaser.Textures.CanvasTexture;
  private readonly pixels: ImageData;
  private readonly bytes: Uint32Array;
  private readonly skin = new HydraSkin(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h);
  private readonly neck = newNeck();
  /** The body in the picture, how lit it is and how many screens ago it was drawn. */
  private drawn: { body: BodyPose; lit: number; screens: number } | null = null;
  private readonly blades: Phaser.GameObjects.Image[];
  private readonly chain: PixelLayer;
  private readonly light: PixelLayer;
  private readonly glint: Phaser.GameObjects.Graphics;
  private readonly directions: BladeDirections;

  constructor(scene: Phaser.Scene) {
    const { width, height } = CONFIG.internal;
    const { w, h } = CONFIG.presentation.strikeArt.bladeSize;
    this.directions = buildBladeDirections(scene, BLADE_KEY, w, h);
    if (scene.textures.exists('hydra')) scene.textures.remove('hydra');
    this.picture = scene.textures.createCanvas('hydra', WINDOW.w, WINDOW.h)!;
    this.pixels = new ImageData(WINDOW.w, WINDOW.h);
    this.bytes = new Uint32Array(this.pixels.data.buffer);
    this.head = scene.add.image(0, 0, 'hydra').setOrigin(0, 0).setDepth(DEPTH_HEAD).setVisible(false);
    this.glint = scene.add.graphics().setDepth(DEPTH_GLINT);
    this.blades = [0, 1].map(() => scene.add.image(0, 0, this.directions.keys[0]).setOrigin(0, 0).setDepth(DEPTH_BLADE).setVisible(false));
    this.chain = new PixelLayer(scene, 'hydra-chain-layer', DEPTH_CHAIN, width, height);
    this.light = new PixelLayer(scene, 'hydra-light-layer', DEPTH_BOLT, width, height);
  }

  update(stage: Readonly<HydraStage> | null, scrollX: number, frame: number): void {
    this.head.setVisible(stage !== null);
    this.blades.forEach((image, i) => this.place(image, stage?.blades[i]));
    this.chain.clear();
    this.light.clear();
    this.glint.clear();
    if (stage) {
      const { body, x, y, flash, flashAt } = stage.head;
      this.draw(body, flash * CONFIG.vfx.parryClash.flashScale, flashAt);
      this.head.setPosition(Math.round(x) + WINDOW.x, Math.round(y) + WINDOW.y);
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

  /** Bends the approved drawing as her body is now, if it is not already so. */
  private draw(body: Readonly<BodyPose>, flash: number, at?: readonly [number, number]): void {
    const lit = flash > 0.05 ? 0.3 + 0.35 * flash : 0;
    if (this.drawn) {
      this.drawn.screens += 1;
      const moved = this.drawn.body === body ? 0 : distance(this.drawn.body, body);
      const enough = moved >= FAST_PX || (moved >= MOVED_PX && this.drawn.screens > 1) || this.drawn.body.shut !== body.shut;
      if (!enough && lit === this.drawn.lit) return;
    }
    const before = { ...this.skin.bounds };
    const { x, y, w, h } = this.skin.draw({ neck: layNeck(body, this.neck), pitch: body.v[2] + body.nod, gape: body.v[3], fins: body.fins, shut: body.shut });
    // over what was there and over what is there now
    const [left, top] = [Math.min(x, before.x), Math.min(y, before.y)];
    const [right, bottom] = [Math.max(x + w, before.x + before.w), Math.max(y + h, before.y + before.h)];
    const { bytes } = this;
    const { letters } = this.skin;
    for (let row = top; row < bottom; row += 1) for (let i = row * WINDOW.w + left; i < row * WINDOW.w + right; i += 1) bytes[i] = SKIN_COLORS[letters[i]];
    if (lit > 0) this.lightUp(lit, at, left, top, right, bottom);
    this.picture.context.putImageData(this.pixels, 0, 0, left, top, right - left, bottom - top);
    this.picture.refresh();
    this.drawn = { body: { ...body }, lit, screens: 0 };
  }

  /** Lights her up, in two flat rings around where the blow landed or all over. */
  private lightUp(lit: number, at: readonly [number, number] | undefined, left: number, top: number, right: number, bottom: number): void {
    const { bytes } = this;
    for (let row = top; row < bottom; row += 1) {
      for (let column = left; column < right; column += 1) {
        const c = bytes[row * WINDOW.w + column];
        if (c === 0) continue;
        const far = at ? Math.hypot(column + WINDOW.x - at[0], row + WINDOW.y - at[1]) : 0;
        if (far > LIT_PX) continue;
        const k = far > LIT_PX * 0.6 ? lit * 0.5 : lit;
        let out = 0xff000000;
        for (let i = 0; i < 3; i += 1) {
          const from = (c >>> (8 * i)) & 0xff;
          out |= Math.round(from + (LIT[i] - from) * k) << (8 * i);
        }
        bytes[row * WINDOW.w + column] = out >>> 0;
      }
    }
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
    const skull = bodyAnchors(head.body).head;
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

/** About how far apart the farthest points of two bodies are (px). */
function distance(a: Readonly<BodyPose>, b: Readonly<BodyPose>): number {
  let most = Math.max(Math.abs(a.v[2] + a.nod - b.v[2] - b.nod) * 1.1, Math.abs(a.v[3] - b.v[3]) * 28, Math.abs(a.phase - b.phase) * b.wave * 0.5);
  for (let i = 5; i < a.v.length; i += 1) most = Math.max(most, Math.abs(a.v[i] - b.v[i]) * 45);
  for (let i = 0; i < a.dents.length; i += 1) most = Math.max(most, Math.abs(a.dents[i] - b.dents[i]));
  for (let i = 0; i < a.fins.length; i += 1) most = Math.max(most, Math.abs(a.fins[i] - b.fins[i]) * 0.4);
  return Math.max(most, Math.hypot(a.v[0] + a.dents[0] - b.v[0] - b.dents[0], a.v[1] - b.v[1]));
}
