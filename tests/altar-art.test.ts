import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { CONFIG, setFlashScale } from '../src/config';
import {
  ALTAR_BOLT_AT,
  ALTAR_COLORS,
  ALTAR_SIZE,
  ALTAR_WORDS_AT,
  altarFlash,
  altarGlow,
  altarWords,
  DENIED_WORDS,
  drawAltarCurrent,
  drawAltarLight,
  emptyMagicSlot,
  MAGIC_SLOT,
  posedByAltar,
} from '../src/entities/altarArt';
import type { AltarState } from '../src/sim/altar';
import type { EntityState } from '../src/sim/types';
import { layoutText, textWidth } from '../src/ui/menu/menuFont';

const { givingTicks } = CONFIG.map.level1.altar;
const altar = (phase: AltarState['phase'], ticks = 0): AltarState => ({ phase, ticks, x: 960 });
const kratos = { x: 960, y: 262, facing: 1, magicPhase: 'none', magicTicks: 0 } as unknown as EntityState;

/** The box of everything drawn. */
function boxOf(draw: (sink: { fillStyle(color: number): void; fillRect(x: number, y: number, w: number, h: number): void }) => void) {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, rects: 0 };
  draw({
    fillStyle: () => {},
    fillRect: (x, y, w, h) => {
      assert.ok([x, y, w, h].every(Number.isInteger), `whole pixels: ${[x, y, w, h].join(' ')}`);
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + w);
      box.y1 = Math.max(box.y1, y + h);
      box.rects += 1;
    },
  } as never);
  return box;
}

describe('the drawing of the altar', () => {
  it('has the light of its palette and the size of its grids', () => {
    const palette = JSON.parse(readFileSync('palette/altar.json', 'utf8')) as { colors: Record<string, string> };
    for (const [letter, color] of Object.entries(ALTAR_COLORS)) assert.equal(`#${color.toString(16).padStart(6, '0')}`, palette.colors[letter]);
    const manifest = JSON.parse(readFileSync('grids/altar/manifest.json', 'utf8')) as { frame_size: unknown };
    assert.deepEqual(manifest.frame_size, ALTAR_SIZE);
  });

  it('keeps the light between the columns, over the deck, for the whole loop', () => {
    for (let frame = 0; frame < 400; frame += 1) {
      const box = boxOf((sink) => drawAltarLight(sink as never, 960, 262, frame, 1));
      assert.ok(box.rects > 0);
      assert.ok(box.x0 >= 960 - ALTAR_SIZE.w / 2 && box.x1 <= 960 + ALTAR_SIZE.w / 2, `frame ${frame}: ${box.x0}-${box.x1}`);
      assert.ok(box.y0 >= 262 - ALTAR_SIZE.h && box.y1 <= 262, `frame ${frame}: ${box.y0}-${box.y1}`);
    }
    assert.equal(boxOf((sink) => drawAltarLight(sink as never, 960, 262, 5, 0)).rects, 0);
  });

  it('gives its light to Kratos until the bolt falls, and stays dark after', () => {
    assert.equal(altarGlow(null), 0);
    assert.equal(altarGlow(altar('asleep', 500)), 0);
    assert.equal(altarGlow(altar('lit', 500)), 1);
    let last = 1.01;
    for (let tick = 0; tick <= ALTAR_BOLT_AT; tick += 1) {
      assert.ok(altarGlow(altar('giving', tick)) < last);
      last = altarGlow(altar('giving', tick));
      const { rects } = boxOf((sink) => drawAltarCurrent(sink as never, 960, 262, tick));
      assert.equal(rects > 0, tick < ALTAR_BOLT_AT);
    }
    assert.equal(last, 0);
    assert.equal(altarGlow(altar('spent', 0)), 0);
  });
});

describe('the ceremony', () => {
  it('casts the magic on Kratos once, whole, before it lets him go', () => {
    const phases: string[] = [];
    for (let tick = 0; tick < givingTicks; tick += 1) phases.push(posedByAltar(kratos, altar('giving', tick)).magicPhase!);
    const { startupTicks, activeTicks, recoveryTicks } = CONFIG.player.magic.poseidonsRage;
    const count = (phase: string) => phases.filter((other) => other === phase).length;
    assert.deepEqual([count('startup'), count('active'), count('recovery')], [startupTicks, activeTicks, recoveryTicks]);
    assert.equal(phases.indexOf('active'), ALTAR_BOLT_AT);
    assert.equal(phases.at(-1), 'none');
    for (const phase of ['asleep', 'lit', 'spent'] as const) assert.equal(posedByAltar(kratos, altar(phase, 60)), kratos);
    assert.equal(kratos.magicPhase, 'none', 'the simulation is not touched');
  });

  it('flashes with the bolt, once, and no more than Opciones lets it', () => {
    const flashes = (): number[] => Array.from({ length: givingTicks }, (_, tick) => altarFlash(altar('giving', tick)));
    const full = flashes();
    assert.equal(full.findIndex((alpha) => alpha > 0), ALTAR_BOLT_AT);
    assert.equal(Math.max(...full), full[ALTAR_BOLT_AT]);
    assert.ok(full[ALTAR_WORDS_AT] === 0, 'gone before the words');
    try {
      setFlashScale(0);
      assert.equal(Math.max(...flashes()), 0);
    } finally {
      setFlashScale(1);
    }
  });

  it('says what he got, then the button of the device he plays with, until he casts it', () => {
    assert.equal(altarWords(altar('lit', 90), 'keyboard', false), null);
    assert.equal(altarWords(altar('giving', ALTAR_WORDS_AT - 1), 'keyboard', false), null);
    assert.deepEqual(altarWords(altar('giving', ALTAR_WORDS_AT), 'keyboard', false), { title: 'HAS ADQUIRIDO IRA DE POSEIDÓN', button: null });
    assert.equal(altarWords(altar('spent', 0), 'keyboard', false)?.button, 'E');
    assert.equal(altarWords(altar('spent', 0), 'touch', false)?.button, 'L2');
    assert.equal(altarWords(altar('spent', 0), 'pad', false)?.button, 'L2');
    assert.equal(altarWords(altar('spent', 5), 'keyboard', true), null, 'he knows already');
    assert.equal(altarWords(altar('spent', 1000), 'keyboard', false), null);
  });

  it('has every letter it writes, and room for it on the screen', () => {
    for (const [font, text] of [['display', 'HAS ADQUIRIDO IRA DE POSEIDÓN'], ['body', DENIED_WORDS], ['body', 'Pulsa'], ['body', 'para desatarla'], ['body', 'E'], ['body', 'L2']] as const) {
      assert.ok(layoutText(font, text).complete, text);
      assert.ok(textWidth(font, text) < 400, text);
    }
  });
});

describe('the slot of the magic in the HUD', () => {
  it('turns only the blue of the icon grey', () => {
    const { x, y, w, h } = MAGIC_SLOT;
    const pixels = new Uint8ClampedArray(w * h * 4);
    pixels.set([30, 160, 220, 255, 180, 120, 40, 255, 0, 0, 0, 0], 0);
    emptyMagicSlot(pixels);
    assert.equal(pixels[3], 255, 'the blue one stays, grey');
    assert.ok(Math.abs(pixels[0] - pixels[2]) <= 6);
    assert.equal(pixels[7], 0, 'the bronze of the medallion is left to the drawing under it');
    assert.equal(pixels[11], 0);
    assert.ok(x >= 0 && y >= 0);
  });
});
