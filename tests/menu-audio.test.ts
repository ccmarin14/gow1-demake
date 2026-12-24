import assert from 'node:assert/strict';
import { it } from 'node:test';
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
