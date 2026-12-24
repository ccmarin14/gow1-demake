/**
 * The title and pause screens (D-64) at 480x270: `drawMenu` draws what the menu state says on a `MenuCanvas`, and
 * `hitTest` tells what is under a finger. Without Phaser, so the tests read every screen; `menuPainter.ts` puts it
 * on a real canvas.
 */
import { BLADE_KEY } from '../../assets/manifest';
import { COLORS as C, ICONS, ICON_SHEET, TITLE_BOX, TITLE_SHEET, type IconId } from './menuArt';
import { textWidth, type FontId, type GlyphBox } from './menuFont';
import {
  PAUSE_TABS,
  armsItems,
  moveGroups,
  optionRows,
  type MenuButton,
  type MenuContext,
  type MenuItem,
} from './menuModel';
import { MENU_TIMING, currentFocus, optionFocus, currentItems, type MenuState, type MenuTarget } from './menuNav';

export const MENU_WIDTH = 480;
export const MENU_HEIGHT = 270;

export interface TextStyle {
  font: FontId;
  /** `hot`: the ember gradient of the focus. */
  color: string | 'hot';
  outline: boolean;
}

/** The surface the screens are drawn on; all positions are whole screen pixels. */
export interface MenuCanvas {
  rect(x: number, y: number, w: number, h: number, color: string, alpha?: number): void;
  /** Part of a texture; with `color`, its shape filled with that colour. */
  sprite(key: string, box: GlyphBox, x: number, y: number, color?: string): void;
  /** A line whose first capital has its top left at (x, y). */
  text(x: number, y: number, text: string, style: TextStyle): void;
  /** Something that never changes for its key: drawn once in its own coordinates and reused. */
  cached(key: string, x: number, y: number, w: number, h: number, draw: (canvas: MenuCanvas) => void): void;
  fade(alpha: number, draw: () => void): void;
}

/** The touch buttons and a gamepad share the PlayStation symbols; the keyboard shows its keys. */
export type MenuDevice = 'touch' | 'pad' | 'keyboard';

/** What the pause says about Kratos. */
export interface MenuStatus {
  redOrbs: number;
  gorgonEyes: number;
  phoenixFeathers: number;
  /** Name of the last checkpoint. */
  checkpoint: string | null;
}

export interface MenuView {
  state: MenuState;
  ctx: MenuContext;
  status: MenuStatus;
  device: MenuDevice;
  /** Clock of the embers, in ticks. */
  ticks: number;
  /** The system asks for less motion: nothing shakes, slides, blinks or drifts. */
  reducedMotion: boolean;
  /** Lightning over the deck, from 1 when it strikes to 0. */
  flash?: number;
}

const TITLE_LIST = { x: 232, y: 62, w: 236, row: 31 } as const;
const PANEL = { x0: 12, y0: 68, x1: 468, y1: 240 } as const;
const TAB_BOXES = [{ x: 180, w: 62 }, { x: 244, w: 82 }, { x: 328, w: 140 }] as const;
const PAUSE_LIST = { x: 18, y: 76, w: 262, row: 32 } as const;
const MOVES_LIST = { x: 18, y: 76, w: 118, row: 32 } as const;
const ARMS_LIST = { x: 18, y: 76, w: 444, row: 64 } as const;
const OPTIONS_LIST = { x: 56, y: 46, w: 368, row: 31 } as const;
const DIALOG = { x0: 100, y0: 84, x1: 380, y1: 188 } as const;
const DIALOG_BUTTONS = [{ x: 112, y: 150, w: 124, h: 32 }, { x: 244, y: 150, w: 124, h: 32 }] as const;
const FOOTER = { x: 160, y: 240, w: 160, h: 30 } as const;
const COLLECTIBLES = 6;

type Align = 'left' | 'center' | 'right';

function write(
  g: MenuCanvas, x: number, y: number, text: string,
  { font = 'body', color = C.bone, align = 'left', outline = true }: Partial<TextStyle> & { align?: Align } = {},
): number {
  const width = textWidth(font, text);
  g.text(x - (align === 'right' ? width : align === 'center' ? Math.floor(width / 2) : 0), y, text, { font, color, outline });
  return width;
}

function icon(g: MenuCanvas, id: IconId, x: number, y: number, color?: string): void {
  g.sprite(ICON_SHEET, ICONS[id], x, y, color);
}

/** A repeatable number from 0 to 1. */
function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Embers that come off a hot blade. */
function embers(g: MenuCanvas, v: MenuView, x: number, y: number, count: number, rise: number): void {
  const seconds = v.reducedMotion ? 0.6 : v.ticks / 60;
  for (let i = 0; i < count; i += 1) {
    const phase = noise(i);
    const life = (seconds * (0.35 + 0.35 * noise(i + 40)) + phase) % 1;
    if (life > 0.92) continue;
    const drift = (noise(i + 80) - 0.5) * 6 + 5 * Math.sin(6 * life + 9 * phase) + 6 * life;
    const color = life < 0.2 ? C.hotter : life < 0.5 ? C.hot : C.red;
    g.rect(Math.round(x + drift), Math.round(y - rise * life), 1, 1, color, 1 - life * 0.7);
  }
}

/** Hot strip behind the focused row: a dark red wash that dies to the right, over a line of ember. */
function focusStrip(g: MenuCanvas, x: number, y: number, w: number, h: number): void {
  g.cached(`focus-${w}x${h}`, x, y, w, h, (s) => {
    for (let i = 0; i < w; i += 1) {
      const u = i / w;
      const lined = u < 0.97;
      s.rect(i, lined ? 1 : 0, 1, lined ? h - 2 : h, C.focus, 0.84 * (1 - u) ** 0.8);
      if (!lined) continue;
      s.rect(i, 0, 1, 1, C.red, 0.59 * (1 - u));
      s.rect(i, h - 1, 1, 1, u < 0.5 ? C.ember : C.red, 1 - u);
    }
  });
}

function refusalShift(v: MenuView): number {
  const { refusedTicks } = v.state;
  if (v.reducedMotion || refusedTicks === 0) return 0;
  return Math.floor(refusedTicks / 2) % 2 === 0 ? 2 : -2;
}

interface RowOptions {
  focus: boolean;
  disabled?: boolean;
  tag?: string;
}

/** One row: the blade marks the focus, brightness and a written tag tell the rest; never colour alone. */
function row(g: MenuCanvas, v: MenuView, x: number, y: number, w: number, h: number, label: string, { focus, disabled = false, tag }: RowOptions): void {
  const shift = focus ? refusalShift(v) : 0;
  if (focus) {
    focusStrip(g, x, y + 1, w, h - 2);
    const slide = v.reducedMotion ? 0 : Math.min(0, v.state.focusTicks - MENU_TIMING.focus);
    const bladeY = y + Math.floor((h - 7) / 2);
    g.sprite(BLADE_KEY, { x: 0, y: 0, w: 18, h: 7 }, x + 4 + shift + slide, bladeY);
    embers(g, v, x + 19 + shift, y + Math.floor(h / 2), 5, 14);
  }
  const color = disabled ? (focus ? C.dimFocused : C.dim) : focus ? 'hot' : C.bone;
  write(g, x + 28 + shift, y + Math.floor((h - 10) / 2) + 1, label, { font: 'display', color });
  if (tag) {
    const lit = focus && v.state.refusedTicks > 0;
    write(g, x + w - 8, y + Math.floor((h - 7) / 2) + 1, tag, {
      color: lit ? C.hotter : disabled ? (focus ? C.hot : C.dim) : C.bone,
      align: 'right',
    });
  }
}

/** Four spikes, like the ones around the HUD medallion. */
function spikes(g: MenuCanvas, x0: number, y0: number, x1: number, y1: number): void {
  for (const x of [x0 - 2, x1 - 5]) for (const y of [y0 - 2, y1 - 5]) icon(g, 'spike', x, y);
}

function outline(g: MenuCanvas, x: number, y: number, w: number, h: number, color: string): void {
  g.rect(x, y, w, 1, color);
  g.rect(x, y + h - 1, w, 1, color);
  g.rect(x, y + 1, 1, h - 2, color);
  g.rect(x + w - 1, y + 1, 1, h - 2, color);
}

/** Dark iron plate with the steel edge of the HUD, lit from above and from the left. */
function panel(g: MenuCanvas, { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }, alpha: number): void {
  const w = x1 - x0;
  const h = y1 - y0;
  g.rect(x0, y0, w, h, C.plate, alpha);
  outline(g, x0, y0, w, h, C.ink);
  outline(g, x0 + 1, y0 + 1, w - 2, h - 2, C.steelEdge);
  g.rect(x0 + 1, y0 + 1, w - 2, 1, C.steelLight);
  g.rect(x0 + 1, y0 + 2, 1, h - 3, C.steelMid);
  outline(g, x0 + 2, y0 + 2, w - 4, h - 4, C.plateInner);
  spikes(g, x0, y0, x1, y1);
}

const SYMBOLS: Readonly<Partial<Record<MenuButton, IconId>>> = {
  square: 'square', triangle: 'triangle', circle: 'circle', cross: 'cross', down: 'down', 'menu-back': 'circle',
};
const PAD_NAMES: Readonly<Partial<Record<MenuButton, string>>> = { l1: 'L1', l2: 'L2', r1: 'R1', r2: 'R2' };
const KEY_NAMES: Readonly<Record<MenuButton, string>> = {
  square: 'J', triangle: 'I', circle: 'L', cross: 'K', l1: 'Q', l2: 'E', r1: 'U', r2: 'O', down: 'S', roll: 'Shift', 'menu-back': 'Esc',
};

export function buttonLabel(button: MenuButton, device: MenuDevice): string | undefined {
  if (device === 'keyboard') return KEY_NAMES[button];
  // a gamepad rolls with the right stick, the touch screen with the button of that name
  if (button === 'roll') return device === 'touch' ? 'Adelante' : 'Stick der.';
  return PAD_NAMES[button];
}

function buttonWidth(button: MenuButton, device: MenuDevice): number {
  const label = buttonLabel(button, device);
  return !label || label.length < 2 ? 13 : textWidth('body', label) + 7;
}

/** A button 13 px high as the device shows it; returns its width. */
function drawButton(g: MenuCanvas, x: number, y: number, button: MenuButton, device: MenuDevice): number {
  const label = buttonLabel(button, device);
  const w = buttonWidth(button, device);
  const middle = x + Math.floor(w / 2);
  if (device === 'keyboard') {
    g.rect(x + 1, y, w - 2, 13, C.key);
    g.rect(x, y + 1, w, 11, C.key);
    g.rect(x + 1, y + 11, w - 2, 1, C.keyShade);
    g.rect(x + 1, y + 12, w - 2, 1, C.keyEdge);
    write(g, middle + (label!.length === 1 ? 1 : 0), y + 2, label!, { color: C.keyInk, align: 'center', outline: false });
    return w;
  }
  g.rect(x + 1, y, w - 2, 13, C.tab);
  g.rect(x, y + 1, w, 11, C.tab);
  g.rect(x + 2, y, w - 4, 1, C.ember);
  g.rect(x + 2, y + 12, w - 4, 1, C.ember);
  g.rect(x, y + 2, 1, 9, C.ember);
  g.rect(x + w - 1, y + 2, 1, 9, C.ember);
  for (const dx of [1, w - 2]) for (const dy of [1, 11]) g.rect(x + dx, y + dy, 1, 1, C.ember);
  if (label) write(g, middle + (label.length === 2 ? 1 : 0), y + 3, label, { color: C.glint, align: 'center', outline: false });
  else icon(g, SYMBOLS[button]!, x + 3, y + 3);
  return w;
}

/** Footer: each button with its verb. */
function hints(g: MenuCanvas, x: number, y: number, align: 'center' | 'right', device: MenuDevice, items: readonly (readonly [MenuButton, string])[]): void {
  const widths = items.map(([button, word]) => buttonWidth(button, device) + 4 + textWidth('body', word));
  const total = 2 + widths.reduce((sum, width) => sum + width, 0) + 14 * (items.length - 1);
  let cursor = x - (align === 'right' ? total : Math.floor(total / 2)) + 2;
  items.forEach(([button, word], i) => {
    const w = drawButton(g, cursor, y, button, device);
    write(g, cursor + w + 4, y + 3, word);
    cursor += widths[i] + 14;
  });
}

/** Soft light, in runs of equal strength. */
function glow(g: MenuCanvas, x: number, y: number, radius: number): void {
  g.cached(`glow-${radius}`, x - radius, y - radius, radius * 2, radius * 2, (s) => {
    for (let j = 0; j < radius * 2; j += 1) {
      let start = 0;
      let level = 0;
      for (let i = 0; i <= radius * 2; i += 1) {
        const near = 1 - Math.hypot(i - radius, j - radius) / radius;
        const next = i < radius * 2 && near > 0 ? Math.round(60 * near * near) : 0;
        if (next === level) continue;
        if (level > 0) s.rect(start, j, i - start, 1, C.ember, level / 255);
        start = i;
        level = next;
      }
    }
  });
}

// ---------------------------------------------------------------- title

function drawTitle(g: MenuCanvas, v: MenuView): void {
  if (v.flash && !v.reducedMotion) g.rect(0, 0, MENU_WIDTH, MENU_HEIGHT, C.flash, 0.3 * v.flash);
  // the deck stays in sight on the left; the list needs the dark
  g.cached('title-veil', 170, 0, MENU_WIDTH - 170, MENU_HEIGHT, (s) => {
    for (let i = 0; i < 92; i += 1) s.rect(i, 0, 1, MENU_HEIGHT, C.night, (0.816 * i) / 92);
    s.rect(92, 0, MENU_WIDTH - 262, MENU_HEIGHT, C.night, 0.816);
  });
  const { x, y, w, row: height } = TITLE_LIST;
  g.sprite(TITLE_SHEET, TITLE_BOX, x + Math.floor((w - TITLE_BOX.w) / 2), 17);
  if (v.state.screen === 'gate') {
    if (v.reducedMotion || v.ticks % 54 < 36) {
      write(g, x + w / 2, 150, v.device === 'touch' ? 'TOCA PARA EMPEZAR' : 'PULSA PARA EMPEZAR', { font: 'display', align: 'center' });
    }
    return;
  }
  const items = currentItems(v.state, v.ctx);
  const focus = currentFocus(v.state);
  g.fade(v.state.closed ? 1 : Math.min(1, v.state.screenTicks / MENU_TIMING.titleIn), () => {
    if (v.state.closed) g.rect(x, y + focus * height + 1, w, height - 2, C.ember, 0.24);
    items.forEach((item, i) => itemRow(g, v, x, y + i * height, w, height, item, i === focus));
    write(g, x + 28, y + items.length * height + 11, items[focus].description);
    hints(g, 468, 248, 'right', v.device, [['cross', 'Elegir']]);
  });
}

function itemRow(g: MenuCanvas, v: MenuView, x: number, y: number, w: number, h: number, item: MenuItem, focus: boolean): void {
  row(g, v, x, y, w, h, item.label, { focus, disabled: !item.enabled, tag: item.enabled ? undefined : item.reason });
}

// ---------------------------------------------------------------- pause

function drawPause(g: MenuCanvas, v: MenuView): void {
  panel(g, PANEL, 0.91);
  TAB_BOXES.forEach(({ x, w }, i) => {
    const on = i === v.state.tab;
    const y = on ? 36 : 40;
    const edge = on ? C.steelLight : C.steelEdge;
    g.rect(x, y, w, PANEL.y0 - y, on ? C.plate : C.tab, on ? 0.91 : 0.8);
    g.rect(x, y, w, 1, edge);
    g.rect(x, y, 1, PANEL.y0 - y + 1, edge);
    g.rect(x + w - 1, y, 1, PANEL.y0 - y + 1, C.steelEdge);
    if (on) {
      g.rect(x + 1, PANEL.y0, w - 2, 3, C.plate); // the open tab and the plate are one piece
      g.rect(x + 6, y + 25, w - 12, 1, C.ember);
      g.rect(x + 10, y + 26, w - 20, 1, C.red);
    }
    const { label, locked } = PAUSE_TABS[i];
    const middle = x + w / 2 - (locked ? 5 : 0);
    const width = write(g, middle, y + 10, label, { font: 'display', color: on ? 'hot' : C.dim, align: 'center' });
    if (locked) icon(g, 'lock', middle + Math.floor(width / 2) + 5, y + 12, on ? C.hot : C.dim);
  });
  spikes(g, PANEL.x0, PANEL.y0, PANEL.x1, PANEL.y1);
  drawButton(g, TAB_BOXES[0].x, 17, 'l1', v.device);
  drawButton(g, PANEL.x1 - buttonWidth('r1', v.device), 17, 'r1', v.device);
  write(g, 324, 20, 'Cambiar pestaña', { align: 'center' });
  const tab = PAUSE_TABS[v.state.tab].id;
  g.fade(Math.min(1, v.state.tabTicks / MENU_TIMING.tab), () => {
    if (tab === 'pause') drawPauseTab(g, v);
    else if (tab === 'moves') drawMovesTab(g, v);
    else drawArmsTab(g, v);
  });
  hints(g, 240, 249, 'center', v.device, tab === 'pause' ? [['cross', 'Elegir'], ['menu-back', 'Volver al juego']] : [['menu-back', 'Volver al juego']]);
}

function divider(g: MenuCanvas, x: number): void {
  g.rect(x, 80, 1, 149, C.steelEdge);
  g.rect(x + 1, 80, 1, 149, C.ink);
}

function drawPauseTab(g: MenuCanvas, v: MenuView): void {
  const { x, y, w, row: height } = PAUSE_LIST;
  const items = currentItems(v.state, v.ctx);
  const focus = currentFocus(v.state);
  items.forEach((item, i) => itemRow(g, v, x, y + i * height, w, height, item, i === focus));
  write(g, x + 28, 216, items[focus].description);
  divider(g, 290);
  write(g, 302, 82, 'KRATOS', { font: 'display' });
  const { status } = v;
  const lines: [IconId, string, string][] = [
    ['orb', 'Orbes rojos', String(status.redOrbs)],
    ['eye', 'Ojos de Gorgona', `${status.gorgonEyes}/${COLLECTIBLES}`],
    ['feather', 'Plumas de Fénix', `${status.phoenixFeathers}/${COLLECTIBLES}`],
  ];
  lines.forEach(([id, label, value], i) => {
    const lineY = 104 + i * 18;
    icon(g, id, 302, lineY);
    write(g, 316, lineY, label);
    write(g, 456, lineY, value, { color: C.hotter, align: 'right' });
    g.rect(302, lineY + 12, 155, 1, C.groove);
  });
  write(g, 302, 166, 'Punto de control', { color: C.dim });
  write(g, 302, 180, status.checkpoint ?? 'Ninguno todavía');
}

function drawMovesTab(g: MenuCanvas, v: MenuView): void {
  const { x, y, w, row: height } = MOVES_LIST;
  const groups = moveGroups(v.ctx.hasMagic);
  const focus = currentFocus(v.state);
  groups.forEach((group, i) => row(g, v, x, y + i * height, w, height, group.label, { focus: i === focus }));
  divider(g, 142);
  glow(g, 424, 190, 46);
  const { pose, moves } = groups[focus];
  g.sprite(pose, { x: 0, y: 0, w: 64, h: 56 }, 396, 172);
  moves.forEach((move, i) => {
    const moveY = 77 + i * 31;
    let cursor = 152;
    for (const { button, note } of move.combo) {
      cursor += drawButton(g, cursor, moveY + 5, button, v.device) + 2;
      if (note) cursor += write(g, cursor, moveY + 8, note) + 4;
    }
    write(g, 228, moveY + 2, move.name, { color: C.hotter });
    write(g, 228, moveY + 14, move.description);
    if (i > 0) g.rect(152, moveY - 3, i < 3 ? 305 : 241, 1, C.groove);
  });
}

/** The lightning medallion of the HUD blade, cut out of its texture. */
function medallion(g: MenuCanvas, x: number, y: number): void {
  g.cached('medallion', x, y, 43, 43, (s) => {
    for (let j = 0; j < 43; j += 1) {
      for (let i = 0; i < 43; i += 1) {
        const dx = Math.abs(i - 21);
        const dy = Math.abs(j - 21);
        if (Math.hypot(dx, dy) >= 18 && !(Math.min(dx, dy) < 4 && j > 3)) continue;
        // its right edge lies under the hilt in the texture: the left one is mirrored
        s.sprite('hud-sword-faithful', { x: i > 36 ? 42 - i : i, y: 28 + j, w: 1, h: 1 }, i, j);
      }
    }
  });
}

/** A button that cannot be pressed: lock, dashed edge and the reason. */
function lockedButton(g: MenuCanvas, v: MenuView, x: number, y: number, reason: string, focus: boolean): void {
  const w = 104;
  const h = 36;
  g.rect(x, y, w, h, C.tab);
  outline(g, x, y, w, h, C.steelEdge);
  for (let i = x + 2; i < x + w - 2; i += 4) {
    g.rect(i, y + 2, 2, 1, C.steelDark);
    g.rect(i, y + h - 3, 2, 1, C.steelDark);
  }
  const label = 'MEJORAR';
  const start = x + Math.floor((w - textWidth('display', label) - 11) / 2);
  const lit = focus && v.state.refusedTicks > 0;
  icon(g, 'lock', start, y + 8, focus ? C.hot : C.dim);
  write(g, start + 11, y + 7, label, { font: 'display', color: C.dim });
  write(g, x + w / 2, y + 22, reason, { color: lit ? C.hotter : focus ? C.hot : C.dim, align: 'center' });
}

function drawArmsTab(g: MenuCanvas, v: MenuView): void {
  const { x, y, w, row: height } = ARMS_LIST;
  const focused = currentFocus(v.state);
  armsItems(v.ctx).forEach((item, i) => {
    const cardY = y + i * height;
    const focus = i === focused;
    const magic = item.id === 'upgrade-poseidon';
    const owned = !magic || v.ctx.hasMagic;
    if (focus) focusStrip(g, x, cardY + 1, w, 60);
    if (magic) g.fade(owned ? 1 : 0.35, () => medallion(g, 49, cardY + 8));
    else icon(g, 'blade', 24, cardY + 13);
    write(g, 128, cardY + 13, item.label, { font: 'display', color: focus ? 'hot' : C.bone });
    write(g, 128, cardY + 29, item.description);
    if (owned) write(g, 128, cardY + 43, 'En uso', { color: focus ? C.bone : C.dim });
    lockedButton(g, v, 352 + (focus ? refusalShift(v) : 0), cardY + 13, item.enabled ? '' : item.reason, focus);
    if (i === 0) g.rect(24, cardY + 63, 433, 1, C.groove);
  });
  icon(g, 'orb', 24, 216);
  const amount = write(g, 36, 216, String(v.status.redOrbs), { color: C.hotter });
  write(g, Math.max(60, 36 + amount + 9), 216, 'Las mejoras con orbes rojos llegarán más adelante.');
}

// ---------------------------------------------------------------- options

function drawOptions(g: MenuCanvas, v: MenuView): void {
  panel(g, { x0: 50, y0: 18, x1: 430, y1: 236 }, 0.91);
  write(g, 240, 28, 'OPCIONES', { font: 'display', color: 'hot', align: 'center' });
  const { x, y, w, row: height } = OPTIONS_LIST;
  const touch = v.device === 'touch';
  const rows = optionRows(touch);
  const focused = optionFocus(v.state, touch);
  rows.forEach((option, i) => {
    const rowY = y + i * height;
    const focus = i === focused;
    const value = v.state.settings[option.id];
    row(g, v, x, rowY, w, height, option.label, { focus });
    icon(g, 'arrow-left', 248, rowY + 11, focus && value > 0 ? C.hot : C.dim);
    icon(g, 'arrow-right', 380, rowY + 11, focus && value < option.max ? C.hot : C.dim);
    if (option.values) {
      write(g, 316, rowY + 12, option.values[value], { color: focus ? C.hotter : C.bone, align: 'center' });
      return;
    }
    volumeBar(g, 264, rowY + 11, value, focus);
    write(g, 418, rowY + 12, String(value * 10), { color: focus ? C.hotter : C.bone, align: 'right' });
  });
  write(g, 240, 215, rows[focused].description, { align: 'center' });
  hints(g, 240, 249, 'center', v.device, [['menu-back', 'Atrás']]);
}

function volumeBar(g: MenuCanvas, x: number, y: number, value: number, focus: boolean): void {
  // rounded slot, 104x9
  [4, 2, 1, 1, 0, 1, 1, 2, 4].forEach((inset, j) => {
    const edge = j === 0 || j === 8;
    g.rect(x + inset, y + j, 104 - inset * 2, 1, edge ? C.steelMid : C.slot);
    if (edge) return;
    g.rect(x + inset, y + j, j === 1 || j === 7 ? 2 : 1, 1, C.steelMid);
    g.rect(x + 104 - inset - (j === 1 || j === 7 ? 2 : 1), y + j, j === 1 || j === 7 ? 2 : 1, 1, C.steelMid);
  });
  for (let i = 0; i < 10; i += 1) g.rect(x + 3 + i * 10, y + 3, 8, 3, i < value ? (focus ? C.ember : C.steelLight) : C.groove);
}

// ---------------------------------------------------------------- question

function drawDialog(g: MenuCanvas, v: MenuView): void {
  const { confirm, focus } = v.state.dialog!;
  g.rect(0, 0, MENU_WIDTH, MENU_HEIGHT, C.veil, 0.59);
  panel(g, DIALOG, 0.98);
  write(g, 240, 98, confirm.title, { font: 'display', align: 'center' });
  confirm.lines.forEach((line, i) => write(g, 240, 118 + i * 12, line, { align: 'center' }));
  [confirm.cancel, confirm.accept].forEach((label, i) => {
    const { x, y, w, h } = DIALOG_BUTTONS[i];
    row(g, v, x, y, w, h, label, { focus: i === focus });
  });
}

// ---------------------------------------------------------------- entry points

/** What is left of a menu that closes: the pause goes at once, the title lets the chosen item glow and then fades. */
function leaving({ screen, screenTicks }: MenuState): number {
  const { out, titleOutFrom, titleOutTo } = MENU_TIMING;
  const gone = screen === 'pause' ? screenTicks / out : (screenTicks - titleOutFrom) / (titleOutTo - titleOutFrom);
  return 1 - Math.min(1, Math.max(0, gone));
}

export function drawMenu(g: MenuCanvas, v: MenuView): void {
  const { state } = v;
  const body = (): void => {
    if (state.screen === 'options') drawOptions(g, v);
    else if (state.screen === 'pause') drawPause(g, v);
    else drawTitle(g, v);
    if (state.dialog) drawDialog(g, v);
  };
  if (state.closed) g.fade(leaving(state), body);
  else if (state.screen === 'pause') g.fade(Math.min(1, state.screenTicks / MENU_TIMING.pauseIn), body);
  else body();
}

/** How dark the world is under the menu, and whether the HUD stays lit over that darkness. */
export function menuBackdrop({ state }: MenuView): { alpha: number; hud: boolean } {
  if (state.screen === 'gate' || state.screen === 'title') return { alpha: 0, hud: false };
  const shown = state.closed
    ? leaving(state)
    : state.screen === 'pause' ? Math.min(1, state.screenTicks / MENU_TIMING.pauseIn) : 1;
  return { alpha: 0.59 * shown, hud: state.screen === 'pause' };
}

/** Everything a finger can choose on the screen, in the order it is looked up. */
export function menuTargets(v: MenuView): { target: MenuTarget; box: GlyphBox }[] {
  const { state } = v;
  const list = (at: { x: number; y: number; w: number; row: number }, count: number, h: number = at.row): { target: MenuTarget; box: GlyphBox }[] =>
    Array.from({ length: count }, (_, index) => ({
      target: { kind: 'item', index },
      box: { x: at.x, y: at.y + index * at.row, w: at.w, h },
    }));
  if (state.closed) return [];
  if (state.dialog) return DIALOG_BUTTONS.map((box, index) => ({ target: { kind: 'dialog', index }, box }));
  if (state.screen === 'gate') return [{ target: { kind: 'gate' }, box: { x: 0, y: 0, w: MENU_WIDTH, h: MENU_HEIGHT } }];
  if (state.screen === 'title') return list(TITLE_LIST, currentItems(state, v.ctx).length);
  const back = { target: { kind: 'back' } as const, box: FOOTER };
  if (state.screen === 'options') {
    const { y, row: height } = OPTIONS_LIST;
    return [
      ...optionRows(v.device === 'touch').flatMap((_, index): { target: MenuTarget; box: GlyphBox }[] => [
        { target: { kind: 'item', index }, box: { x: 56, y: y + index * height, w: 180, h: height } },
        { target: { kind: 'setting', index, step: -1 }, box: { x: 236, y: y + index * height, w: 80, h: height } },
        { target: { kind: 'setting', index, step: 1 }, box: { x: 316, y: y + index * height, w: 108, h: height } },
      ]),
      back,
    ];
  }
  const tabs = TAB_BOXES.map(({ x, w }, index) => ({ target: { kind: 'tab', index } as const, box: { x, y: 32, w, h: 40 } }));
  const tab = PAUSE_TABS[state.tab].id;
  const items =
    tab === 'moves' ? list(MOVES_LIST, moveGroups(v.ctx.hasMagic).length)
    : tab === 'arms' ? list(ARMS_LIST, armsItems(v.ctx).length)
    : list(PAUSE_LIST, currentItems(state, v.ctx).length);
  return [...tabs, ...items, back];
}

export function hitTest(v: MenuView, x: number, y: number): MenuTarget | undefined {
  return menuTargets(v).find(({ box }) => x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h)?.target;
}
