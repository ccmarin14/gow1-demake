import type Phaser from 'phaser';
import { CONFIG } from '../config';
import { PixelLayer } from '../entities/pixelLayer';
import type { EntityState } from '../sim/types';
import { ParryClash, parryDim } from './parryClash';

/** World window of the clash: the sparks fly a good way off. */
const WINDOW_W = 320;
const WINDOW_H = 200;
/** How long the white of the clash takes to go (ms). */
const FLASH_MS = 90;

/** Draws the clash of a parry, and darkens the world behind the fighters while time is slow. */
export class ParryClashLayer {
  private readonly clash = new ParryClash();
  private readonly pixels: PixelLayer;
  private readonly dim: Phaser.GameObjects.Rectangle;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private sinceFlash = Infinity;
  private x = 0;
  private y = 0;

  constructor(scene: Phaser.Scene) {
    const { dimDepth, depth } = CONFIG.vfx.parryClash;
    const { width, height } = CONFIG.internal;
    const veil = (color: number, at: number): Phaser.GameObjects.Rectangle =>
      // wider than the screen, so that a shake does not show its edge
      scene.add.rectangle(-16, -16, width + 32, height + 32, color).setOrigin(0, 0).setScrollFactor(0).setDepth(at).setVisible(false);
    this.dim = veil(0x05070d, dimDepth);
    this.flash = veil(0xfff4d6, depth - 0.1);
    this.pixels = new PixelLayer(scene, 'parry-clash', depth, WINDOW_W, WINDOW_H);
  }

  strike(player: Readonly<EntityState>): void {
    const { ahead, up } = CONFIG.vfx.parryClash;
    const toward = player.facing === -1 ? -1 : 1;
    this.x = Math.round(player.x + toward * ahead);
    this.y = Math.round(player.y - up);
    this.clash.strike(this.x, this.y, toward, player.y);
    this.sinceFlash = 0;
  }

  update(deltaMs: number, pace: number, paused: boolean): void {
    if (paused) return;
    const { flashAlpha, flashScale } = CONFIG.vfx.parryClash;
    const dim = parryDim(pace);
    this.dim.setVisible(dim > 0.01).setAlpha(dim);
    const white = flashAlpha * flashScale * Math.max(0, 1 - this.sinceFlash / FLASH_MS);
    this.flash.setVisible(white > 0.01).setAlpha(white);
    this.sinceFlash += deltaMs;
    this.pixels.clear();
    if (this.clash.visible) {
      this.pixels.setWindow(this.x - WINDOW_W / 2, this.y - WINDOW_H * 0.6);
      this.clash.draw(this.pixels);
    }
    this.pixels.flush();
    // moved after it is drawn: the frame of the clash shows it whole
    this.clash.update(deltaMs, pace);
  }
}
