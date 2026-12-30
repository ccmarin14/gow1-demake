import type Phaser from 'phaser';
import { CONFIG } from '../config';
import { buttonFace, ringAt } from './finisherButton';
import type { FinisherEvent, FinisherPrompt } from '../sim/hydraFinisher';
import type { MenuDevice } from '../ui/menu/menuScreens';

/** How long the answer stays on screen (ms). */
const RIGHT_MS = 180;
const WRONG_MS = 520;

/** What the camera shows of the world, and how much bigger. */
export interface ButtonView { left: number; top: number; right: number; bottom: number; zoom: number; /** He is on her head. */ rides: boolean }

/**
 * The button of the finisher: Circle over the head of the Hydra while she lies there, and then the one to press now, big in
 * the empty sky beside them so that it covers neither, with a ring that closes on it as its time runs out. White when it lands, a red cross when it does not.
 */
export class FinisherLayer {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly letter: Phaser.GameObjects.Text;
  private shown: FinisherPrompt | null = null;
  private answer: { event: 'right' | 'wrong'; at: FinisherPrompt; ms: number } | null = null;
  private clockMs = 0;
  private sinceAsked = 0;
  private view: ButtonView = { left: 0, top: 0, right: 0, bottom: 0, zoom: 1, rides: false };

  constructor(scene: Phaser.Scene) {
    const { depth } = CONFIG.presentation.finisher;
    this.gfx = scene.add.graphics().setDepth(depth);
    this.letter = scene.add
      .text(0, 0, '', { color: '#1a1410', fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(depth + 0.1).setVisible(false);
  }

  update(prompt: FinisherPrompt | null, event: FinisherEvent, device: MenuDevice, deltaMs: number, paused: boolean, view: ButtonView): void {
    this.view = view;
    if (!paused) {
      const fresh = prompt && (prompt.action !== this.shown?.action || prompt.kind !== this.shown.kind || event === 'right');
      this.sinceAsked = fresh ? 0 : this.sinceAsked + deltaMs;
      this.clockMs += deltaMs;
      // the blow of each move comes later, when there is no button to answer
      if ((event === 'fail' || event === 'right') && this.shown) this.answer = { event: event === 'fail' ? 'wrong' : 'right', at: this.shown, ms: 0 };
      else if (this.answer) this.answer.ms += deltaMs;
      if (this.answer && this.answer.ms >= (this.answer.event === 'wrong' ? WRONG_MS : RIGHT_MS)) this.answer = null;
      if (prompt) this.shown = prompt;
    }
    this.gfx.clear();
    this.letter.setVisible(false);
    if (prompt) this.drawPrompt(prompt, device);
    else if (this.answer) this.drawAnswer(this.answer.event, this.answer.at, this.answer.ms, device);
    else if (!event) this.shown = null;
  }

  /** Puts the button where it is seen whole, always as big however close the camera is. What is drawn next goes around (0, 0). */
  private place({ kind, x, y }: FinisherPrompt, pop = 1): void {
    const { abovePx, radius, ringPx, camera, place } = CONFIG.presentation.finisher;
    const { left, top, right, bottom, zoom, rides } = this.view;
    if (kind === 'press') {
      const [dx, dy] = rides ? place.ride : place.deck;
      const at = [(left + right) / 2 + (right - left) * dx, (top + bottom) / 2 + (bottom - top) * dy] as const;
      this.gfx.setPosition(at[0], at[1]).setScale(pop / zoom);
      this.letter.setPosition(at[0], at[1]).setScale(pop / zoom);
      return;
    }
    const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
    const margin = (radius + ringPx) / zoom;
    const bar = zoom > 1 ? camera.barPx / zoom : 0;
    const at = [clamp(x, left + margin, right - margin), clamp(y - abovePx / zoom, top + margin + bar, bottom - margin - bar)] as const;
    this.gfx.setPosition(at[0], at[1]).setScale(pop / zoom);
    this.letter.setPosition(at[0], at[1]).setScale(pop / zoom);
  }

  private drawPrompt(prompt: FinisherPrompt, device: MenuDevice): void {
    const { radius, ringColor, lateColor, popScale, popMs } = CONFIG.presentation.finisher;
    const settled = Math.min(1, this.sinceAsked / popMs);
    this.place(prompt, prompt.kind === 'press' ? 1 + (popScale - 1) * (1 - settled) ** 3 : 1);
    const [x, y] = [0, 0];
    if (prompt.kind === 'open') {
      const beat = 0.5 + 0.5 * Math.sin(this.clockMs / 110);
      this.gfx.lineStyle(2, ringColor, 0.35 + 0.65 * beat).strokeCircle(x, y, radius + 4 + 3 * beat);
      this.drawButton(prompt, x, y, device);
      return;
    }
    const ring = ringAt(prompt.ticksLeft, prompt.maxTicks);
    this.drawButton(prompt, x, y, device);
    this.gfx.lineStyle(3, 0x0b0a10, 0.8).strokeCircle(x, y, ring.radius + 1);
    this.gfx.lineStyle(2, ring.late ? lateColor : ringColor, 1).strokeCircle(x, y, ring.radius);
  }

  private drawButton({ action }: FinisherPrompt, x: number, y: number, device: MenuDevice): void {
    const { radius: r } = CONFIG.presentation.finisher;
    const face = buttonFace(action, device);
    const { gfx } = this;
    if (face.key) {
      gfx.fillStyle(0x0b0a10, 1).fillRoundedRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 4, 4);
      gfx.fillStyle(0x9a8f7c, 1).fillRoundedRect(x - r, y - r, r * 2, r * 2 + 2, 3);
      gfx.fillStyle(0xf2e8d0, 1).fillRoundedRect(x - r, y - r, r * 2, r * 2 - 1, 3);
      this.letter.setText(face.key).setVisible(true);
      return;
    }
    gfx.fillStyle(0x0b0a10, 1).fillCircle(x, y, r + 1);
    gfx.fillStyle(0x2a2630, 1).fillCircle(x, y, r - 1);
    gfx.lineStyle(3, face.color, 1);
    const s = 9;
    if (face.symbol === 'circle') gfx.strokeCircle(x, y, s);
    else if (face.symbol === 'square') gfx.strokeRect(x - s + 1, y - s + 1, s * 2 - 2, s * 2 - 2);
    else if (face.symbol === 'triangle') gfx.strokeTriangle(x, y - s - 1, x - s - 1, y + s - 2, x + s + 1, y + s - 2);
    else gfx.lineBetween(x - s + 1, y - s + 1, x + s - 1, y + s - 1).lineBetween(x - s + 1, y + s - 1, x + s - 1, y - s + 1);
  }

  private drawAnswer(event: 'right' | 'wrong', at: FinisherPrompt, ms: number, device: MenuDevice): void {
    const { radius, lateColor } = CONFIG.presentation.finisher;
    this.place(at);
    const [x, y] = [0, 0];
    if (event === 'right') {
      const t = ms / RIGHT_MS;
      this.gfx.fillStyle(0xfff4d6, 1 - t).fillCircle(x, y, radius);
      this.gfx.lineStyle(2, 0xfff4d6, 1 - t).strokeCircle(x, y, radius + 46 * t);
      return;
    }
    const shake = ms < 160 ? (Math.floor(ms / 30) % 2 === 0 ? 2 : -2) : 0;
    this.drawButton(at, x + shake, y, device);
    const s = radius;
    this.gfx.lineStyle(4, lateColor, 1).lineBetween(x + shake - s, y - s, x + shake + s, y + s).lineBetween(x + shake - s, y + s, x + shake + s, y - s);
  }
}
