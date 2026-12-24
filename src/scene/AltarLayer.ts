import type Phaser from 'phaser';
import { ALTAR_KEYS } from '../assets/manifest';
import { CONFIG } from '../config';
import {
  ALTAR_SIZE,
  altarFlash,
  altarGlow,
  altarWords,
  DENIED_WORDS,
  drawAltarCurrent,
  drawAltarLight,
} from '../entities/altarArt';
import { PixelLayer } from '../entities/pixelLayer';
import type { AltarState } from '../sim/altar';
import { COLORS } from '../ui/menu/menuArt';
import { textWidth } from '../ui/menu/menuFont';
import { MenuPainter } from '../ui/menu/menuPainter';

const WORDS_KEY = 'altar-words';
/** The strip of the screen the words are written on, and where its two lines go in it. */
const WORDS = { y: 92, w: CONFIG.internal.width, h: 40, title: 6, button: 24 } as const;
/** How long the notice that he does not have the magic lasts, and its last part, when it fades (ms). */
const DENIED_MS = 1400;
const FADE_MS = 300;

/** The altar of Poseidon (D-63): the stone, its light, the flash of the bolt and the words. */
export class AltarLayer {
  private readonly scene: Phaser.Scene;
  private readonly stone: Phaser.GameObjects.Image;
  private readonly light: PixelLayer;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly words: Phaser.GameObjects.Image;
  private readonly painter: MenuPainter;
  private written = '';
  private frame = -1;
  private deniedMs = 0;
  private hasCast = false;

  constructor(scene: Phaser.Scene) {
    const { depth } = CONFIG.vfx.altar;
    const over = CONFIG.presentation.hud.depth;
    this.scene = scene;
    this.stone = scene.add.image(0, 0, ALTAR_KEYS.asleep).setOrigin(0.5, 1).setDepth(depth).setVisible(false);
    this.light = new PixelLayer(scene, 'altar-light-layer', depth + 0.01, ALTAR_SIZE.w, ALTAR_SIZE.h);
    this.flash = scene.add
      .rectangle(0, 0, CONFIG.internal.width, CONFIG.internal.height, 0xe9f8ff)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(over - 3)
      .setVisible(false);
    if (scene.textures.exists(WORDS_KEY)) scene.textures.remove(WORDS_KEY);
    this.texture = scene.textures.createCanvas(WORDS_KEY, WORDS.w, WORDS.h)!;
    this.words = scene.add.image(0, WORDS.y, WORDS_KEY).setOrigin(0, 0).setScrollFactor(0).setDepth(over - 2).setVisible(false);
    this.painter = new MenuPainter(this.texture.context, (key) => scene.textures.get(key).getSourceImage() as CanvasImageSource);
  }

  /** Kratos has pressed the magic without having it. */
  deny(): void {
    this.deniedMs = DENIED_MS;
  }

  /** Call it once per screen frame; `delta` is 0 while the game is stopped, and `casting` tells that Kratos uses the magic. */
  update(altar: AltarState | null, groundY: number, frame: number, delta: number, device: 'touch' | 'pad' | 'keyboard', casting: boolean): void {
    this.deniedMs = Math.max(0, this.deniedMs - delta);
    this.hasCast = altar?.phase === 'spent' && (this.hasCast || casting);
    this.drawStone(altar, groundY, frame);
    const alpha = altarFlash(altar);
    this.flash.setVisible(alpha > 0).setAlpha(alpha);
    this.write(altar, device);
  }

  private drawStone(altar: AltarState | null, groundY: number, frame: number): void {
    const camera = this.scene.cameras.main;
    const seen = altar !== null && altar.x + ALTAR_SIZE.w / 2 > camera.scrollX && altar.x - ALTAR_SIZE.w / 2 < camera.scrollX + camera.width;
    this.stone.setVisible(seen);
    if (!seen) {
      if (this.frame !== -1) this.light.clear().flush();
      this.frame = -1;
      return;
    }
    if (frame === this.frame) return;
    this.frame = frame;
    const glow = altarGlow(altar);
    this.stone.setTexture(glow > 0 ? ALTAR_KEYS.lit : ALTAR_KEYS.asleep).setPosition(altar.x, groundY);
    this.light.clear();
    this.light.setWindow(altar.x - ALTAR_SIZE.w / 2, groundY - ALTAR_SIZE.h);
    drawAltarLight(this.light, altar.x, groundY, frame, glow);
    if (altar.phase === 'giving') drawAltarCurrent(this.light, altar.x, groundY, altar.ticks);
    this.light.flush();
  }

  private write(altar: AltarState | null, device: 'touch' | 'pad' | 'keyboard'): void {
    const gift = altarWords(altar, device, this.hasCast);
    const denied = !gift && this.deniedMs > 0;
    const text = gift ? `${gift.title}/${gift.button}` : denied ? DENIED_WORDS : '';
    this.words.setVisible(text !== '').setAlpha(denied ? Math.min(1, this.deniedMs / FADE_MS) : 1);
    if (text === this.written) return;
    this.written = text;
    const { painter } = this;
    this.texture.context.globalAlpha = 1;
    this.texture.context.clearRect(0, 0, WORDS.w, WORDS.h);
    const centred = (font: 'display' | 'body', line: string): number => Math.round((WORDS.w - textWidth(font, line)) / 2);
    if (denied) {
      painter.text(centred('body', DENIED_WORDS), WORDS.button, DENIED_WORDS, { font: 'body', color: COLORS.bone, outline: true });
    } else if (gift) {
      if (gift.title) painter.text(centred('display', gift.title), WORDS.title, gift.title, { font: 'display', color: 'hot', outline: true });
      if (gift.button) this.writeButton(gift.button);
    }
    this.texture.refresh();
  }

  /** "Pulsa [E] para desatarla", with the button on a key like the ones of the menus. */
  private writeButton(button: string): void {
    const [before, after] = ['Pulsa', 'para desatarla'];
    const gap = 5;
    const key = textWidth('body', button) + 8;
    let x = Math.round((WORDS.w - textWidth('body', before) - textWidth('body', after) - key - gap * 2) / 2);
    const y = WORDS.button;
    const style = { font: 'body', color: COLORS.bone, outline: true } as const;
    this.painter.text(x, y, before, style);
    x += textWidth('body', before) + gap;
    this.painter.rect(x + 1, y - 3, key - 2, 13, COLORS.key);
    this.painter.rect(x, y - 2, key, 11, COLORS.key);
    this.painter.rect(x + 1, y + 9, key - 2, 1, COLORS.keyEdge);
    this.painter.text(x + 4, y, button, { font: 'body', color: COLORS.keyInk, outline: false });
    this.painter.text(x + key + gap, y, after, style);
  }

  destroy(): void {
    this.stone.destroy();
    this.light.destroy();
    this.flash.destroy();
    this.words.destroy();
    this.texture.destroy();
  }
}
