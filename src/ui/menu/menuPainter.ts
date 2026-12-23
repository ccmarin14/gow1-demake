/**
 * Draws the menu screens on a 2D canvas. The game runs on Phaser's canvas renderer, which cannot tint a texture, so
 * the painter recolours the letter and icon sheets itself and keeps every line of text it has made.
 */
import { COLORS } from './menuArt';
import { FONTS, layoutText, type GlyphBox } from './menuFont';
import type { MenuCanvas, TextStyle } from './menuScreens';

/** Texture source of a key (`scene.textures.get(key).getSourceImage()`). */
export type SheetSource = (key: string) => CanvasImageSource;

/** Room a line needs around its capitals: accents above, descenders below and the 1 px outline. */
const LINE_MARGIN = { x: 1, top: 4, bottom: 4 } as const;
/** Lines kept; the menus write fewer than this, and changing numbers must not pile up. */
const MAX_LINES = 400;
const OUTLINE_ALPHA = 0.85;

function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const context = canvas.getContext('2d')!;
  context.imageSmoothingEnabled = false;
  return [canvas, context];
}

/** What is made once and shared by the painters of the cached pieces. */
interface Store {
  pieces: Map<string, HTMLCanvasElement>;
  lines: Map<string, HTMLCanvasElement>;
}

export class MenuPainter implements MenuCanvas {
  private alpha = 1;
  private readonly context: CanvasRenderingContext2D;
  private readonly source: SheetSource;
  private readonly store: Store;

  constructor(context: CanvasRenderingContext2D, source: SheetSource, store: Store = { pieces: new Map(), lines: new Map() }) {
    this.context = context;
    this.source = source;
    this.store = store;
  }

  rect(x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
    this.context.globalAlpha = this.alpha * alpha;
    this.context.fillStyle = color;
    this.context.fillRect(x, y, w, h);
  }

  sprite(key: string, box: GlyphBox, x: number, y: number, color?: string): void {
    this.context.globalAlpha = this.alpha;
    if (color) this.context.drawImage(this.shape(key, box, color), x, y);
    else this.context.drawImage(this.source(key), box.x, box.y, box.w, box.h, x, y, box.w, box.h);
  }

  text(x: number, y: number, text: string, style: TextStyle): void {
    this.context.globalAlpha = this.alpha;
    this.context.drawImage(this.line(text, style), x - LINE_MARGIN.x, y - LINE_MARGIN.top);
  }

  cached(key: string, x: number, y: number, w: number, h: number, draw: (canvas: MenuCanvas) => void): void {
    let piece = this.store.pieces.get(key);
    if (!piece) {
      const [canvas, context] = newCanvas(w, h);
      draw(new MenuPainter(context, this.source, this.store));
      this.store.pieces.set(key, canvas);
      piece = canvas;
    }
    this.context.globalAlpha = this.alpha;
    this.context.drawImage(piece, x, y);
  }

  fade(alpha: number, draw: () => void): void {
    const before = this.alpha;
    this.alpha = before * alpha;
    draw();
    this.alpha = before;
  }

  /** A drawing of a sheet filled with one colour. */
  private shape(key: string, box: GlyphBox, color: string): HTMLCanvasElement {
    const id = `${key}:${box.x},${box.y},${box.w},${box.h}:${color}`;
    let piece = this.store.pieces.get(id);
    if (!piece) {
      const [canvas, context] = newCanvas(box.w, box.h);
      context.drawImage(this.source(key), box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      context.globalCompositeOperation = 'source-in';
      context.fillStyle = color;
      context.fillRect(0, 0, box.w, box.h);
      this.store.pieces.set(id, canvas);
      piece = canvas;
    }
    return piece;
  }

  /** A line of text with its outline, ready to draw. */
  private line(text: string, { font, color, outline }: TextStyle): HTMLCanvasElement {
    const id = `${font}:${color}:${outline}:${text}`;
    const known = this.store.lines.get(id);
    if (known) return known;
    const { sheet, height } = FONTS[font];
    const layout = layoutText(font, text);
    const w = layout.width + LINE_MARGIN.x * 2;
    const h = height + LINE_MARGIN.top + LINE_MARGIN.bottom;

    const [letters, ink] = newCanvas(w, h);
    for (const { box, x, y } of layout.glyphs) {
      ink.drawImage(this.source(sheet), box.x, box.y, box.w, box.h, x + LINE_MARGIN.x, y + LINE_MARGIN.top, box.w, box.h);
    }
    const [canvas, context] = newCanvas(w, h);
    if (outline) {
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) context.drawImage(letters, dx, dy);
      context.globalCompositeOperation = 'source-in';
      context.globalAlpha = OUTLINE_ALPHA;
      context.fillStyle = COLORS.ink;
      context.fillRect(0, 0, w, h);
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
    }
    ink.globalCompositeOperation = 'source-in';
    if (color === 'hot') {
      const gradient = ink.createLinearGradient(0, LINE_MARGIN.top, 0, LINE_MARGIN.top + 10);
      gradient.addColorStop(0, COLORS.hotter);
      gradient.addColorStop(1, COLORS.hot);
      ink.fillStyle = gradient;
    } else ink.fillStyle = color;
    ink.fillRect(0, 0, w, h);
    context.drawImage(letters, 0, 0);

    if (this.store.lines.size >= MAX_LINES) this.store.lines.clear();
    this.store.lines.set(id, canvas);
    return canvas;
  }
}
