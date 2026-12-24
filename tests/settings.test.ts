import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIG, setFlashScale } from '../src/config';
import { SETTINGS_KEY, applied, loadSettings, saveSettings, type SettingsStorage } from '../src/settings';
import { DEFAULT_SETTINGS } from '../src/ui/menu/menuModel';

function memory(initial?: string): SettingsStorage & { data: Map<string, string> } {
  const data = new Map<string, string>(initial === undefined ? [] : [[SETTINGS_KEY, initial]]);
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}
const stored = (values: unknown, version: unknown = 1) => memory(JSON.stringify({ version, values }));
const chosen = { effects: 3, ambience: 0, shake: 2, flashes: 1, buttons: 1 };

describe('what the device remembers', () => {
  it('gives back what was chosen', () => {
    const storage = memory();
    saveSettings(chosen, storage);
    assert.deepEqual(loadSettings(storage), chosen);
  });

  it('starts from the defaults on a new device', () => {
    assert.deepEqual(loadSettings(memory()), DEFAULT_SETTINGS);
  });

  it('starts from the defaults when the record is damaged or from another version', () => {
    for (const text of ['', '{', 'null', '7', '"x"', '[]', '{}', '{"version":1}', '{"version":1,"values":null}', '{"version":1,"values":[3]}']) {
      assert.deepEqual(loadSettings(memory(text)), DEFAULT_SETTINGS, text);
    }
    assert.deepEqual(loadSettings(stored(chosen, 0)), DEFAULT_SETTINGS);
    assert.deepEqual(loadSettings(stored(chosen, '1')), DEFAULT_SETTINGS);
  });

  it('keeps the good values and only replaces the bad ones', () => {
    for (const bad of [-1, 11, 2.5, '3', null, true, {}, undefined]) {
      assert.deepEqual(loadSettings(stored({ ...chosen, effects: bad })), { ...chosen, effects: DEFAULT_SETTINGS.effects }, String(bad));
    }
    assert.deepEqual(loadSettings(stored({ ...chosen, shake: 3 })), { ...chosen, shake: DEFAULT_SETTINGS.shake });
    assert.deepEqual(loadSettings(stored({ ambience: 9 })), { ...DEFAULT_SETTINGS, ambience: 9 });
  });

  it('ignores what it does not know', () => {
    assert.deepEqual(loadSettings(stored({ ...chosen, music: 4 })), chosen);
  });

  it('plays on without a storage, or with one that refuses', () => {
    const refuses: SettingsStorage = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('full'); },
    };
    assert.deepEqual(loadSettings(refuses), DEFAULT_SETTINGS);
    assert.doesNotThrow(() => saveSettings(chosen, refuses));
    const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
    try {
      assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
      assert.doesNotThrow(() => saveSettings(chosen));
    } finally {
      if (before) Object.defineProperty(globalThis, 'localStorage', before);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

describe('what each value does', () => {
  it('leaves the game as it is today with the defaults', () => {
    assert.deepEqual(applied(DEFAULT_SETTINGS), { effects: 1, ambience: 1, shake: 1, flash: 1, largeButtons: false });
  });

  it('goes from silence up, one even step at a time', () => {
    for (const id of ['effects', 'ambience'] as const) {
      const levels = Array.from({ length: 11 }, (_, value) => applied({ ...DEFAULT_SETTINGS, [id]: value })[id]);
      assert.equal(levels[0], 0);
      assert.ok(levels.every((level, i) => i === 0 || level > levels[i - 1]));
    }
  });

  it('shakes less with Suave and nothing with No; the flashes soften but stay', () => {
    const [normal, soft, none] = [0, 1, 2].map((shake) => applied({ ...DEFAULT_SETTINGS, shake }).shake);
    assert.ok(normal > soft && soft > 0);
    assert.equal(none, 0);
    const { flash } = applied({ ...DEFAULT_SETTINGS, flashes: 1 });
    assert.ok(flash > 0 && flash < 1);
    assert.ok(applied({ ...DEFAULT_SETTINGS, buttons: 1 }).largeButtons);
  });

  it('scales the lightning and the parry flash, and gives them back', () => {
    const { flashAlpha } = CONFIG.vfx.lightning;
    const { radius } = CONFIG.vfx.parryFlash;
    assert.equal(flashAlpha, 0.3);
    assert.equal(radius, 12);
    try {
      setFlashScale(0.5);
      assert.equal(CONFIG.vfx.lightning.flashAlpha, 0.15);
      assert.equal(CONFIG.vfx.parryFlash.radius, 6);
    } finally {
      setFlashScale(1);
    }
    assert.equal(CONFIG.vfx.lightning.flashAlpha, flashAlpha);
  });
});
