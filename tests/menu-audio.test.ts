import assert from 'node:assert/strict';
import { it } from 'node:test';
import { STORM_LEVEL } from '../src/audio/ambience';
import { SoundManager } from '../src/audio/SoundManager';

/** A page whose audio only wakes inside a gesture the browser accepts, like a phone's. */
function withPage(accepted: string, check: (fire: (type: string) => void, context: () => { state: string }, listening: () => number) => void): void {
  const listeners = new Map<string, Set<() => void>>();
  let gesture = false;
  let created: { state: string } | null = null;
  const node = (): unknown => new Proxy(function () {}, {
    get: (_t, key) => (key === 'getChannelData' ? () => new Float32Array(8) : key === Symbol.toPrimitive ? () => 0 : node()),
    set: () => true,
    apply: () => node(),
  });
  class FakeContext {
    state = 'suspended';
    currentTime = 0;
    sampleRate = 8;
    destination = {};
    constructor() { created = this; }
    resume() {
      if (gesture) this.state = 'running';
      return Promise.resolve();
    }
    createGain() { return node(); }
    createOscillator() { return node(); }
    createBiquadFilter() { return node(); }
    createBufferSource() { return node(); }
    createBuffer() { return { getChannelData: () => new Float32Array(8) }; }
  }
  const before = globalThis.window;
  Object.assign(globalThis, {
    window: {
      AudioContext: FakeContext,
      addEventListener: (type: string, listener: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) => listeners.get(type)?.delete(listener),
    },
  });
  try {
    new SoundManager();
    check(
      (type) => {
        gesture = type === accepted;
        for (const listener of [...(listeners.get(type) ?? [])]) listener();
        gesture = false;
      },
      () => created!,
      () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
    );
  } finally {
    Object.assign(globalThis, { window: before });
  }
}

it('wakes the audio on the first gesture the browser accepts: a key, a click or a finger lifted', () => {
  for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchend']) {
    withPage(type, (fire, context, listening) => {
      if (type !== 'pointerdown') fire('pointerdown'); // on a phone this one comes first and is not accepted
      assert.equal(context().state, 'suspended');
      fire(type);
      assert.equal(context().state, 'running', type);
      fire('keydown');
      assert.equal(listening(), 0, 'and stops listening');
    });
  }
});

interface FakeGain {
  gain: { value: number; setValueAtTime(value: number): void; exponentialRampToValueAtTime(): void; linearRampToValueAtTime(): void };
  to: FakeGain | null;
  connect(to: FakeGain): void;
}

/** What every gain of the page multiplies by, down to the speakers. */
function mixer(): { sound: SoundManager; level: (from: FakeGain | null) => number; gains: FakeGain[]; restore: () => void } {
  const gains: FakeGain[] = [];
  const any = (): unknown => new Proxy(function () {}, { get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : any()), set: () => true, apply: () => any() });
  class FakeContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 8;
    destination = null;
    createGain(): FakeGain {
      const node: FakeGain = {
        gain: { value: 1, setValueAtTime(value) { this.value = value; }, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
        to: null,
        connect(to) { this.to = to; },
      };
      gains.push(node);
      return node;
    }
    createOscillator() { return any(); }
    createBiquadFilter() { return any(); }
    createBufferSource() { return any(); }
    createBuffer() { return { getChannelData: () => new Float32Array(8) }; }
  }
  const before = globalThis.window;
  Object.assign(globalThis, { window: { AudioContext: FakeContext, addEventListener() {}, removeEventListener() {} } });
  const level = (from: FakeGain | null): number => (from ? from.gain.value * level(from.to) : 1);
  return { sound: new SoundManager(), level, gains, restore: () => Object.assign(globalThis, { window: before }) };
}

it('turns the effects and the ambience up and down apart, and the mute key still silences both', () => {
  const { sound, level, gains, restore } = mixer();
  try {
    const storm = gains.find((node) => node.gain.value === STORM_LEVEL)!;
    const whoosh = () => {
      const from = gains.length;
      sound.playStrikeWhoosh('light');
      return level(gains[from].to);
    };
    const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ~ ${expected}`);
    const today = { effects: whoosh(), storm: level(storm) };
    near(today.effects, 0.7 * 0.85);
    near(today.storm, 0.7 * STORM_LEVEL);
    sound.setVolumes({ effects: 0.5, ambience: 2 });
    near(whoosh(), today.effects * 0.5);
    near(level(storm), today.storm * 2);
    sound.setVolumes({ effects: 1, ambience: 0 });
    near(whoosh(), today.effects);
    near(level(storm), 0);
    sound.setVolumes({ effects: 1, ambience: 1 });
    sound.toggleMute();
    near(level(storm), 0);
    sound.setVolumes({ effects: 1, ambience: 2 });
    near(level(storm), 0);
    sound.toggleMute();
    near(level(storm), today.storm * 2);
  } finally {
    restore();
  }
});
