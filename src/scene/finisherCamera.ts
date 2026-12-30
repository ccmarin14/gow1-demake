import type Phaser from 'phaser';
import { CONFIG } from '../config';

/**
 * The camera of the finisher of the Hydra: one shot. It closes in on Kratos as he leaps, with an ease at both ends, stays
 * as near until it is over, following him no faster than an operator would, and opens again the same way. Buttons and blows
 * never touch the zoom. Only what is seen: the simulation keeps its own.
 */

export interface FinisherView {
  /** The finisher goes on. */
  active: boolean;
  /** What to keep in the middle of the picture. */
  x: number;
  y: number;
}

const { width, height } = CONFIG.internal;
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Goes after a goal as a weight on a spring that never swings: without a jump in its place nor in its speed. */
class Follow {
  at = 0;
  private speed = 0;

  set(at: number): void {
    this.at = at;
    this.speed = 0;
  }

  step(goal: number, ms: number, tauMs: number): void {
    const w = 2 / tauMs;
    const off = this.at - goal;
    const run = (this.speed + w * off) * ms;
    const fade = Math.exp(-w * ms);
    this.speed = (this.speed - w * run) * fade;
    this.at = goal + (off + run) * fade;
  }
}

export class FinisherZoom {
  /** 0 the whole screen, 1 as near as it gets; on its way it goes at an even pace and `ease` softens it. */
  private near = 0;
  private readonly x = new Follow();
  private readonly y = new Follow();

  /** `ms` of real time: the game may be almost stopped. */
  step(view: Readonly<FinisherView>, ms: number): void {
    const { inMs, outMs, panMs } = CONFIG.presentation.finisher.camera;
    if (view.active) {
      if (this.near === 0) {
        this.x.set(view.x);
        this.y.set(view.y);
      }
      this.x.step(view.x, ms, panMs);
      this.y.step(view.y, ms, panMs);
    }
    // it opens from where it was, not from wherever he runs to
    this.near = clamp(this.near + (view.active ? ms / inMs : -ms / outMs), 0, 1);
  }

  get zoom(): number {
    // the same change of size on every screen, not of factor
    const { zoom } = CONFIG.presentation.finisher.camera;
    return zoom ** ease(this.near);
  }

  /** What to give the camera, with the scroll the simulation asks for. */
  camera(scrollX: number): { zoom: number; scrollX: number; scrollY: number } {
    const { zoom } = this;
    const k = zoom === 1 ? 0 : (1 - 1 / zoom) / (1 - 1 / CONFIG.presentation.finisher.camera.zoom);
    const [midX, midY] = [scrollX + width / 2, height / 2];
    const [halfW, halfH] = [width / 2 / zoom, height / 2 / zoom];
    // never past what the whole screen shows
    const x = clamp(midX + (this.x.at - midX) * k, scrollX + halfW, scrollX + width - halfW);
    const y = clamp(midY + (this.y.at - midY) * k, halfH, height - halfH);
    return { zoom, scrollX: x - width / 2, scrollY: y - height / 2 };
  }
}

/** The black bars above and below, and the white of every right answer. */
export class FinisherScreen {
  private readonly bars: Phaser.GameObjects.Rectangle[];
  private readonly white: Phaser.GameObjects.Rectangle;
  private left = 0;
  private strength = 0;
  private length = 1;

  constructor(scene: Phaser.Scene) {
    const { depth } = CONFIG.presentation.finisher;
    const box = (color: number, at: number): Phaser.GameObjects.Rectangle =>
      scene.add.rectangle(-16, 0, width + 32, height, color).setOrigin(0, 0).setScrollFactor(0).setDepth(at).setVisible(false);
    this.bars = [box(0x000000, CONFIG.presentation.hud.depth + 1), box(0x000000, CONFIG.presentation.hud.depth + 1)];
    this.white = box(0xfff4e2, depth - 1).setY(-16).setSize(width + 32, height + 32);
  }

  flash(strength: number, ms: number): void {
    if (strength < this.strength * (this.left / this.length)) return;
    [this.strength, this.left, this.length] = [strength, ms, ms];
  }

  update(zoom: number, ms: number): void {
    this.left = Math.max(0, this.left - ms);
    const alpha = this.strength * (this.left / this.length) * CONFIG.vfx.parryClash.flashScale;
    this.white.setVisible(alpha > 0.01).setAlpha(alpha);
    const { barPx, zoom: nearest } = CONFIG.presentation.finisher.camera;
    const tall = (barPx * Math.min(1, (zoom - 1) / (nearest - 1))) / zoom;
    const half = height / (2 * zoom);
    this.bars.forEach((bar) => bar.setVisible(tall > 0.2));
    // out of the screen by a margin, so that a shake does not uncover the edge
    this.bars[0].setY(height / 2 - half + tall - height);
    this.bars[1].setY(height / 2 + half - tall);
  }
}
