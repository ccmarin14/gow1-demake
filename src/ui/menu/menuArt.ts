/** Colours of the menus and where each drawing is in the sheet `menu-icons`. Without Phaser. */
import type { GlyphBox } from './menuFont';

export const COLORS = {
  bone: '#e5d9c3',
  hot: '#ffb404',
  hotter: '#fff0b8',
  ember: '#f2a33a',
  red: '#c2361b',
  dim: '#a39c8f',
  flash: '#e0f2fe',
  dimFocused: '#c9c0b0',
  ink: '#0d0e10',
  steelLight: '#bebebe',
  steelMid: '#83929b',
  steelEdge: '#5c5f64',
  steelDark: '#474341',
  plate: '#0f1115',
  plateInner: '#1c1d21',
  tab: '#17181d',
  groove: '#2c2e34',
  slot: '#060709',
  focus: '#5a1a0c',
  veil: '#05070b',
  night: '#070c12',
  glint: '#f4f1e6',
  key: '#d9d3c7',
  keyShade: '#a69c8c',
  keyEdge: '#7b7468',
  keyInk: '#17181b',
} as const;

export const TITLE_SHEET = 'menu-title';
export const TITLE_BOX: GlyphBox = { x: 0, y: 0, w: 217, h: 32 };
export const ICON_SHEET = 'menu-icons';

export type IconId =
  | 'blade' | 'orb' | 'eye' | 'feather' | 'lock' | 'spike' | 'arrow-left' | 'arrow-right'
  | 'square' | 'triangle' | 'circle' | 'cross' | 'down';

export const ICONS: Readonly<Record<IconId, GlyphBox>> = {
  blade: { x: 0, y: 0, w: 92, h: 36 },
  orb: { x: 96, y: 0, w: 7, h: 7 },
  eye: { x: 104, y: 0, w: 7, h: 7 },
  feather: { x: 112, y: 0, w: 7, h: 7 },
  lock: { x: 120, y: 0, w: 5, h: 7 },
  spike: { x: 126, y: 0, w: 7, h: 7 },
  'arrow-left': { x: 134, y: 0, w: 5, h: 9 },
  'arrow-right': { x: 140, y: 0, w: 5, h: 9 },
  square: { x: 96, y: 10, w: 7, h: 7 },
  triangle: { x: 104, y: 10, w: 7, h: 7 },
  circle: { x: 112, y: 10, w: 7, h: 7 },
  cross: { x: 120, y: 10, w: 7, h: 7 },
  down: { x: 128, y: 10, w: 7, h: 7 },
};

/** Textures of the menus, generated from `grids/ui/` (`pnpm art`). */
export const SHEET_KEYS: readonly string[] = ['menu-font-display', 'menu-font-body', TITLE_SHEET, ICON_SHEET];
