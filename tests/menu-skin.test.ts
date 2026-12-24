import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { ASSETS, BLADE_KEY } from '../src/assets/manifest';
import { ICONS, SHEET_KEYS, type IconId } from '../src/ui/menu/menuArt';
import { FONTS, layoutText, textWidth, type FontId } from '../src/ui/menu/menuFont';
import { armsItems, moveGroups, optionRows, pauseItems, titleItems, type MenuContext } from '../src/ui/menu/menuModel';
import { openPause, openTitle, stepMenu, type MenuState, type MenuTarget } from '../src/ui/menu/menuNav';
import {
  drawMenu,
  hitTest,
  menuBackdrop,
  menuTargets,
  type MenuCanvas,
  type MenuDevice,
  type MenuView,
  type TextStyle,
} from '../src/ui/menu/menuScreens';

const root = new URL('../', import.meta.url);
const grid = (name: string) => readFileSync(new URL(`grids/ui/${name}.txt`, root), 'utf8').trimEnd().split('\n');

interface Box { x: number; y: number; w: number; h: number }
interface Op extends Box { kind: 'rect' | 'sprite' | 'text'; text?: string; style?: TextStyle; key?: string; color?: string; alpha: number }

/** Remembers what a screen draws, in screen pixels. */
class Recorder implements MenuCanvas {
  ops: Op[] = [];
  private dx = 0;
  private dy = 0;
  private alpha = 1;
  private add(op: Omit<Op, 'alpha'>, alpha = 1) {
    this.ops.push({ ...op, x: op.x + this.dx, y: op.y + this.dy, alpha: alpha * this.alpha });
  }
  rect(x: number, y: number, w: number, h: number, color: string, alpha = 1) {
    this.add({ kind: 'rect', x, y, w, h, color }, alpha);
  }
  sprite(key: string, box: Box, x: number, y: number, color?: string) {
    this.add({ kind: 'sprite', key, x, y, w: box.w, h: box.h, color });
  }
  text(x: number, y: number, text: string, style: TextStyle) {
    const w = textWidth(style.font, text);
    this.add({ kind: 'text', text, style, x, y: y - 3, w, h: FONTS[style.font].height + 3 });
  }
  cached(_key: string, x: number, y: number, _w: number, _h: number, draw: (canvas: MenuCanvas) => void) {
    this.dx += x;
    this.dy += y;
    draw(this);
    this.dx -= x;
    this.dy -= y;
  }
  fade(alpha: number, draw: () => void) {
    const before = this.alpha;
    this.alpha *= alpha;
    draw();
    this.alpha = before;
  }
  get texts() {
    return this.ops.filter((op) => op.kind === 'text');
  }
}

const BARE: MenuContext = { hasSave: false, hasCheckpoint: false, optionsReady: false, hasMagic: false };
const FULL: MenuContext = { hasSave: true, hasCheckpoint: true, optionsReady: true, hasMagic: true };
const STATUS = { redOrbs: 99999, gorgonEyes: 6, phoenixFeathers: 6, checkpoint: 'Cubierta de proa' };

function view(state: MenuState, ctx: MenuContext, extra: Partial<MenuView> = {}): MenuView {
  return { state, ctx, status: STATUS, device: 'pad', ticks: 40, reducedMotion: false, ...extra };
}
function draw(v: MenuView): Recorder {
  const canvas = new Recorder();
  drawMenu(canvas, v);
  return canvas;
}
/** The state after some taps, with every transition finished. */
function reach(state: MenuState, ctx: MenuContext, ...taps: MenuTarget[]): MenuState {
  let now = stepMenu(state, { held: new Set() }, ctx).state;
  for (const tap of taps) now = stepMenu(now, { held: new Set(), tap, touch: true }, ctx).state;
  for (let i = 0; i < 40; i += 1) now = stepMenu(now, { held: new Set(), touch: true }, ctx).state;
  return now;
}
const withFocus = (state: MenuState, index: number): MenuState => ({
  ...state,
  focus: { title: index, options: index, tabs: state.focus.tabs.map((value, tab) => (tab === state.tab ? index : value)) },
});

/** Every screen the player can reach, with the focus on every item. */
function* everyView(): Generator<[string, MenuView]> {
  for (const [name, ctx] of [['bare', BARE], ['full', FULL]] as const) {
    for (const device of ['pad', 'keyboard', 'touch'] as MenuDevice[]) {
      const states: [string, MenuState, number][] = [
        ['gate', reach(openTitle(ctx, { gate: true }), ctx), 1],
        ['title', reach(openTitle(ctx, { gate: false }), ctx), titleItems(ctx).length],
        ['pause', reach(openPause(), ctx), pauseItems(ctx).length],
        ['moves', reach(openPause(), ctx, { kind: 'tab', index: 1 }), moveGroups(ctx.hasMagic).length],
        ['arms', reach(openPause(), ctx, { kind: 'tab', index: 2 }), armsItems(ctx).length],
        ['retry?', reach(openPause(), ctx, { kind: 'item', index: 2 }), 1],
        ['exit?', reach(openPause(), ctx, { kind: 'item', index: 3 }), 1],
      ];
      if (ctx.hasSave) states.push(['new game?', reach(openTitle(ctx, { gate: false }), ctx, { kind: 'item', index: 0 }), 1]);
      if (ctx.optionsReady) states.push(['options', reach(openPause(), ctx, { kind: 'item', index: 1 }), optionRows(device === 'touch').length]);
      for (const [screen, state, items] of states) {
        for (let focus = 0; focus < items; focus += 1) {
          const focused = items > 1 ? withFocus(state, focus) : state;
          yield [`${name}/${device}/${screen}/${focus}`, view(focused, ctx, { device, status: ctx.hasSave ? STATUS : { ...STATUS, checkpoint: null } })];
        }
      }
    }
  }
}

describe('menu alphabets', () => {
  it('have every glyph drawn inside its box, and nothing outside the boxes', () => {
    for (const id of ['display', 'body'] as FontId[]) {
      const font = FONTS[id];
      const lines = grid(font.sheet);
      const covered = new Set<string>();
      for (const [char, box] of font.glyphs) {
        let lit = 0;
        for (let y = box.y; y < box.y + box.h; y += 1) {
          for (let x = box.x; x < box.x + box.w; x += 1) {
            covered.add(`${x},${y}`);
            if (lines[y][x] !== '.') lit += 1;
          }
        }
        assert.ok(lit > 0, `${id} ${char} is empty`);
      }
      lines.forEach((line, y) => [...line].forEach((cell, x) => {
        if (cell !== '.') assert.ok(covered.has(`${x},${y}`), `${id}: pixel ${x},${y} belongs to no glyph`);
      }));
    }
  });

  it('have every letter of Spanish with its accents', () => {
    const upper = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÜ¿?¡! ';
    for (const char of upper) assert.ok(layoutText('display', char).complete, `display ${char}`);
    for (const char of upper + upper.toLowerCase() + '0123456789.,:;·-+()×/') assert.ok(layoutText('body', char).complete, `body ${char}`);
  });

  it('draw the accent over the letter it belongs to', () => {
    for (const font of ['display', 'body'] as FontId[]) {
      const [letter, mark] = layoutText(font, 'Í').glyphs;
      assert.equal(letter.y, 0);
      assert.ok(mark.y < 0);
      assert.equal(layoutText(font, 'I').width, layoutText(font, 'Í').width);
    }
  });

  it('show ? for a character they do not have instead of failing', () => {
    const odd = layoutText('body', '漢');
    assert.ok(!odd.complete);
    assert.deepEqual(odd.glyphs, layoutText('body', '?').glyphs);
  });
});

describe('menu art', () => {
  it('is registered in the manifest and exists on disk', () => {
    for (const key of SHEET_KEYS) {
      const entry = ASSETS.ui.find((asset) => asset.key === key);
      assert.ok(entry, key);
      assert.ok(existsSync(new URL(`public/${entry.path}`, root)), entry.path);
    }
  });

  it('has every icon drawn inside its box', () => {
    const lines = grid('menu-icons');
    for (const id of Object.keys(ICONS) as IconId[]) {
      const { x, y, w, h } = ICONS[id];
      const cells = lines.slice(y, y + h).map((line) => line.slice(x, x + w));
      assert.equal(cells.length, h, id);
      assert.ok(cells.some((line) => /[^.]/.test(line)), id);
    }
  });

  it('uses only textures the game loads', () => {
    const loaded = new Set(Object.values(ASSETS).flat().map((asset) => asset.key));
    for (const [name, v] of everyView()) {
      for (const op of draw(v).ops) if (op.kind === 'sprite') assert.ok(loaded.has(op.key!), `${name}: ${op.key}`);
    }
  });
});

describe('menu screens', () => {
  it('stay on whole pixels inside the 480x270 screen', () => {
    for (const [name, v] of everyView()) {
      for (const op of draw(v).ops) {
        for (const value of [op.x, op.y, op.w, op.h]) assert.ok(Number.isInteger(value), `${name}: ${JSON.stringify(op)}`);
        assert.ok(op.x >= 0 && op.y >= 0 && op.x + op.w <= 480 && op.y + op.h <= 270, `${name}: ${JSON.stringify(op)}`);
      }
    }
  });

  it('write only characters the alphabets have', () => {
    for (const [name, v] of everyView()) {
      for (const op of draw(v).texts) assert.ok(layoutText(op.style!.font, op.text!).complete, `${name}: ${op.text}`);
    }
  });

  it('never write one text over another', () => {
    for (const [name, v] of everyView()) {
      let texts = draw(v).texts;
      // a question covers the screen behind it: only its own texts have to be readable
      if (v.state.dialog) texts = texts.slice(texts.findIndex((op) => op.text === v.state.dialog!.confirm.title));
      texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        assert.ok(apart, `${name}: "${a.text}" over "${b.text}"`);
      }));
    }
  });

  it('say why a disabled item is disabled, next to it, with and without the focus', () => {
    for (const focus of [0, 1]) {
      const texts = draw(view(withFocus(reach(openTitle(BARE, { gate: false }), BARE), focus), BARE)).texts;
      const label = texts.find((op) => op.text === 'CONTINUAR')!;
      const reason = texts.find((op) => op.text === 'Sin partida guardada')!;
      assert.ok(Math.abs(label.y - reason.y) < 6 && reason.x > label.x + label.w);
    }
  });

  it('put the blade on the focused item, so the focus is not told by colour alone', () => {
    const state = reach(openTitle(BARE, { gate: false }), BARE);
    const bladeAt = (focus: number) => {
      const canvas = draw(view(withFocus(state, focus), BARE));
      const blades = canvas.ops.filter((op) => op.key === BLADE_KEY);
      assert.equal(blades.length, 1);
      const label = canvas.texts.find((op) => op.text === titleItems(BARE)[focus].label)!;
      assert.ok(blades[0].y > label.y && blades[0].y < label.y + label.h);
    };
    [0, 1, 2, 3, 4].forEach(bladeAt);
  });

  it('show both upgrades locked, and nothing about costs or levels', () => {
    const canvas = draw(view(reach(openPause(), FULL, { kind: 'tab', index: 2 }), FULL));
    const said = canvas.texts.map((op) => op.text);
    assert.equal(said.filter((text) => text === 'MEJORAR').length, 2);
    assert.equal(said.filter((text) => text === 'Próximamente').length, 2);
    assert.ok(canvas.ops.filter((op) => op.kind === 'sprite' && op.w === ICONS.lock.w && op.h === ICONS.lock.h).length >= 3);
    assert.ok(!said.some((text) => /nivel|costo/i.test(text!)));
  });

  it('name the buttons of the device in use', () => {
    const state = reach(openPause(), FULL, { kind: 'tab', index: 1 });
    const said = (device: MenuDevice) => draw(view(state, FULL, { device })).texts.map((op) => op.text);
    assert.ok(said('keyboard').includes('J') && said('keyboard').includes('Esc'));
    assert.ok(!said('pad').includes('J') && said('pad').includes('L1'));
    const defence = withFocus(state, 3);
    const roll = (device: MenuDevice) => draw(view(defence, FULL, { device })).texts.map((op) => op.text);
    assert.ok(roll('touch').includes('Adelante'), 'as the touch button says');
    assert.ok(roll('pad').includes('Stick der.'));
    assert.ok(roll('keyboard').includes('Shift'));
  });

  it('invite with the gesture of the device before the first touch', () => {
    const state = reach(openTitle(BARE, { gate: true }), BARE);
    const said = (device: MenuDevice) => draw(view(state, BARE, { device, reducedMotion: true })).texts.map((op) => op.text);
    assert.deepEqual(said('touch'), ['TOCA PARA EMPEZAR']);
    assert.deepEqual(said('pad'), ['PULSA PARA EMPEZAR']);
  });

  it('shake a refused item, and never with reduced motion', () => {
    const state = reach(openTitle(BARE, { gate: false }), BARE);
    const labelX = (refusedTicks: number, reducedMotion: boolean) =>
      draw(view({ ...withFocus(state, 1), refusedTicks }, BARE, { reducedMotion })).texts.find((op) => op.text === 'CONTINUAR')!.x;
    const rest = labelX(0, false);
    const moved = [1, 2, 3, 4, 5, 6, 7, 8].map((ticks) => labelX(ticks, false) - rest);
    assert.ok(moved.includes(2) && moved.includes(-2));
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((ticks) => labelX(ticks, true) - rest), [0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('do not move at all with reduced motion', () => {
    for (const state of [reach(openTitle(BARE, { gate: false }), BARE), reach(openTitle(BARE, { gate: true }), BARE), openPause()]) {
      const at = (ticks: number) => draw(view(state, BARE, { ticks, reducedMotion: true })).ops;
      assert.deepEqual(at(0), at(33));
    }
  });
});

describe('what a finger can hit', () => {
  it('finds every item of the screen at the place it is drawn', () => {
    for (const [name, v] of everyView()) {
      for (const { target, box } of menuTargets(v)) {
        assert.deepEqual(hitTest(v, box.x + Math.floor(box.w / 2), box.y + Math.floor(box.h / 2)), target, name);
      }
    }
  });

  it('gives each target at least 30 pixels of height: 43 on a phone in landscape', () => {
    for (const [name, v] of everyView()) {
      for (const { target, box } of menuTargets(v)) assert.ok(box.h >= 30 && box.w >= 44, `${name}: ${JSON.stringify(target)} ${JSON.stringify(box)}`);
    }
  });

  it('never overlaps two targets', () => {
    for (const [name, v] of everyView()) {
      const targets = menuTargets(v);
      targets.forEach((a, i) => targets.slice(i + 1).forEach((b) => {
        const apart = a.box.x + a.box.w <= b.box.x || b.box.x + b.box.w <= a.box.x || a.box.y + a.box.h <= b.box.y || b.box.y + b.box.h <= a.box.y;
        assert.ok(apart, `${name}: ${JSON.stringify(a)} ${JSON.stringify(b)}`);
      }));
    }
  });

  it('reaches only the question while there is one', () => {
    const v = view(reach(openPause(), FULL, { kind: 'item', index: 3 }), FULL);
    assert.deepEqual(menuTargets(v).map(({ target }) => target), [{ kind: 'dialog', index: 0 }, { kind: 'dialog', index: 1 }]);
    assert.equal(hitTest(v, 20, 80), undefined);
  });

  it('has a way back with a finger from the pause and the options', () => {
    for (const state of [reach(openPause(), FULL), reach(openPause(), FULL, { kind: 'item', index: 1 })]) {
      assert.ok(menuTargets(view(state, FULL, { device: 'touch' })).some(({ target }) => target.kind === 'back'));
    }
  });
});

describe('backdrop', () => {
  it('dims the world under the pause and keeps the HUD lit as its header', () => {
    const pause = menuBackdrop(view(reach(openPause(), FULL), FULL));
    assert.ok(pause.alpha > 0.5 && pause.hud);
    assert.equal(menuBackdrop(view(reach(openPause(), FULL, { kind: 'item', index: 1 }), FULL)).hud, false);
  });

  it('leaves the deck and its storm in sight on the title, without HUD', () => {
    assert.deepEqual(menuBackdrop(view(reach(openTitle(BARE, { gate: false }), BARE), BARE)), { alpha: 0, hud: false });
  });
});

it('the options are drawn when the player leaves the touch screen on the row only touch has', () => {
  const ctx: MenuContext = { hasSave: false, hasCheckpoint: false, optionsReady: true, hasMagic: true };
  const pause = openPause();
  const state: MenuState = { ...pause, screen: 'options', optionsFrom: 'pause', focus: { ...pause.focus, options: optionRows(true).length - 1 } };
  const status = { redOrbs: 0, gorgonEyes: 0, phoenixFeathers: 0, checkpoint: null } as unknown as MenuView['status'];
  const recorder = new Recorder();
  drawMenu(recorder, { state, ctx, status, device: 'pad', ticks: 0, reducedMotion: true });
  const shown = recorder.ops.map((op) => op.text);
  assert.ok(shown.includes(optionRows(false).at(-1)!.description), 'the last row that is left has the focus');
});
