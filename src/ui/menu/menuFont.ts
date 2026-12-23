/**
 * The two pixel alphabets of the menus: where each letter is in its sheet and how a line of text is laid out.
 * The letters are drawn in `grids/ui/menu-font-*.txt`; here are only their order and widths. Without Phaser.
 */
export type FontId = 'display' | 'body';

export interface GlyphBox { x: number; y: number; w: number; h: number }

export interface Font {
  /** Texture key, also the name of the grid. */
  sheet: string;
  /** From the top of a capital to the baseline; accents go above and descenders below. */
  height: number;
  space: number;
  glyphs: ReadonlyMap<string, GlyphBox>;
}

/** Rows of a sheet: the characters from left to right, one empty column apart, and their widths. */
function readSheet(rowHeight: number, glyphHeight: number, rows: readonly (readonly [string, readonly number[]])[]): Map<string, GlyphBox> {
  const glyphs = new Map<string, GlyphBox>();
  rows.forEach(([chars, widths], row) => {
    let x = 0;
    [...chars].forEach((char, i) => {
      glyphs.set(char, { x, y: row * rowHeight, w: widths[i], h: glyphHeight });
      x += widths[i] + 1;
    });
  });
  return glyphs;
}

export const FONTS: Readonly<Record<FontId, Font>> = {
  /** Inscription capitals: items, tabs and headings. */
  display: {
    sheet: 'menu-font-display',
    height: 10,
    space: 6,
    glyphs: readSheet(13, 10, [
      ['ABCDEFGHIJKLMNOPQRSTUVXYZ', [9, 7, 8, 8, 7, 7, 8, 9, 4, 5, 8, 7, 11, 9, 8, 7, 8, 9, 7, 8, 9, 9, 8, 8, 8]],
      ['?¿W!¡´˜¨', [6, 6, 10, 2, 2, 3, 5, 5]],
    ]),
  },
  /** Text: descriptions, hints and states. */
  body: {
    sheet: 'menu-font-body',
    height: 7,
    space: 3,
    glyphs: readSheet(10, 9, [
      [
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnop',
        [5, 5, 5, 5, 5, 5, 5, 5, 3, 5, 5, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 3, 4, 4, 3, 4, 4, 1, 2, 4, 2, 5, 4, 4, 4],
      ],
      [
        'qrstuvwxyz0123456789.,:;·-?¿!+()×/áéíóúñ¡´˜¨ü',
        [4, 3, 4, 3, 4, 5, 5, 4, 4, 4, 4, 3, 4, 4, 4, 4, 4, 4, 4, 4, 1, 2, 1, 2, 1, 3, 4, 4, 1, 5, 2, 2, 5, 4, 4, 4, 2, 4, 4, 4, 1, 2, 3, 3, 4],
      ],
    ]),
  },
};

/** Accented capitals: a letter plus a mark, and how far left of the letter's middle the mark starts. */
const MARKED: Readonly<Record<string, readonly [string, '´' | '˜' | '¨']>> = {
  Á: ['A', '´'], É: ['E', '´'], Í: ['I', '´'], Ó: ['O', '´'], Ú: ['U', '´'], Ü: ['U', '¨'], Ñ: ['N', '˜'],
};
const MARK_AT: Readonly<Record<FontId, Readonly<Record<string, readonly [number, number]>>>> = {
  display: { '´': [0, -3], '˜': [-2, -3], '¨': [-2, -3] },
  body: { '´': [0, -3], '˜': [-1, -2], '¨': [-1, -2] },
};

export interface PlacedGlyph {
  box: GlyphBox;
  x: number;
  y: number;
}

export interface TextLayout {
  glyphs: readonly PlacedGlyph[];
  width: number;
  /** Every character exists in the alphabet. */
  complete: boolean;
}

/** Places a line of text; (0, 0) is the top left of its first capital. */
export function layoutText(id: FontId, text: string): TextLayout {
  const font = FONTS[id];
  const glyphs: PlacedGlyph[] = [];
  let x = 0;
  let complete = true;
  for (const char of text) {
    if (char === ' ') {
      x += font.space;
      continue;
    }
    const [letter, mark] = MARKED[char] ?? [char, undefined];
    let box = font.glyphs.get(letter);
    if (!box) {
      complete = false;
      box = font.glyphs.get('?')!;
    }
    glyphs.push({ box, x, y: 0 });
    if (mark) {
      const markBox = font.glyphs.get(mark)!;
      const [dx, dy] = MARK_AT[id][mark];
      glyphs.push({ box: { ...markBox, h: Math.min(-dy, 3) }, x: x + Math.floor(box.w / 2) + dx, y: dy });
    }
    x += box.w + 1;
  }
  return { glyphs, width: Math.max(0, x - (text.endsWith(' ') ? 0 : 1)), complete };
}

export function textWidth(id: FontId, text: string): number {
  return layoutText(id, text).width;
}
