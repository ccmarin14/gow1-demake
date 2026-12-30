import type Phaser from 'phaser';
import { CONFIG } from '../config';

/**
 * The camera of the finisher of the Hydra: it closes in on Kratos and her, closer still while a button waits, kicks with
 * every right answer and with every blow, and opens again when it is over. Only what is seen: the simulation keeps its own.
 */

export interface FinisherView {
  /** The finisher goes on, and a button is being asked for. */
  active: boolean;
  asked: boolean;
  /** What both of them are around, on the deck. */
  x: number;
}

const { width, height } = CONFIG.internal;

export class FinisherZoom {
  zoom = 1;
  private kick = 0;
  private x = 0;

  /** `ms` of real time: the game may be almost stopped. */
  step(view: Readonly<FinisherView>, ms: number): void {
    const { askedZoom, moveZoom, inMs, moveMs, outMs, kickMs } = CONFIG.presentation.finisher.camera;
    const goal = !view.active ? 1 : view.asked ? askedZoom : moveZoom;
    const tau = !view.active ? outMs : view.asked ? inMs : moveMs;
    // it opens from where it was, not from wherever he runs to
    if (view.active) this.x = this.zoom === 1 ? view.x : this.x + (view.x - this.x) * (1 - Math.exp(-ms / inMs));
    this.zoom += (goal - this.zoom) * (1 - Math.exp(-ms / tau));
    if (Math.abs(goal - this.zoom) < 0.004) this.zoom = goal;
    this.kick *= Math.exp(-ms / kickMs);
    if (this.kick < 0.004) this.kick = 0;
  }

  punch(size: number): void {
    this.kick = Math.max(this.kick, size);
  }

  /** What to give the camera, with the scroll the simulation asks for. */
  camera(scrollX: number): { zoom: number; scrollX: number; scrollY: number } {
    const zoom = this.zoom + (this.zoom > 1 ? this.kick : 0);
    const near = Math.min(1, (zoom - 1) / (CONFIG.presentation.finisher.camera.askedZoom - 1));
    const [midX, midY] = [scrollX + width / 2, height / 2];
    // zoomed in, the deck stays at the foot of the screen
    const footY = height - height / (2 * zoom);
    return { zoom, scrollX: midX + (this.x - midX) * near - width / 2, scrollY: midY + (footY - midY) * near - height / 2 };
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
    const { barPx, moveZoom } = CONFIG.presentation.finisher.camera;
    const tall = (barPx * Math.min(1, (zoom - 1) / (moveZoom - 1))) / zoom;
    const half = height / (2 * zoom);
    this.bars.forEach((bar) => bar.setVisible(tall > 0.2));
    // out of the screen by a margin, so that a shake does not uncover the edge
    this.bars[0].setY(height / 2 - half + tall - height);
    this.bars[1].setY(height / 2 + half - tall);
  }
}
