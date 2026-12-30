import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { WorldCues, type WorldView } from '../src/audio/worldCues';
import { buttonFace, ringAt } from '../src/scene/finisherButton';
import { FINISHER_BUTTONS } from '../src/sim/hydraFinisher';

describe('the button of the finisher', () => {
  it('is the letter on a keyboard and the symbol on a pad or a phone', () => {
    assert.deepEqual(FINISHER_BUTTONS.map((action) => buttonFace(action, 'keyboard').key), ['J', 'I', 'L', 'K']);
    for (const device of ['pad', 'touch'] as const) {
      assert.deepEqual(FINISHER_BUTTONS.map((action) => buttonFace(action, device).symbol), ['square', 'triangle', 'circle', 'cross']);
      assert.ok(FINISHER_BUTTONS.every((action) => buttonFace(action, device).key === undefined));
    }
  });

  it('has a ring that closes on it and turns red at the end', () => {
    const { radius, ringPx } = CONFIG.presentation.finisher;
    assert.deepEqual(ringAt(30, 30), { radius: radius + 1 + ringPx, late: false });
    assert.deepEqual(ringAt(0, 30), { radius: radius + 1, late: true });
    assert.ok(ringAt(10, 30).radius < ringAt(20, 30).radius);
  });
});

describe('the hydra is heard', () => {
  const view = (tick: number, over: object): WorldView => ({
    tick, flow: 'playing', reset: false, player: null, playerFrame: undefined, magicPhase: 'none', centerX: 0, frameOf: () => undefined,
    arrows: [], collected: { red: 0, green: 0, blue: 0 }, chests: [], altar: null, seals: [],
    targets: [{ id: 'h', kind: 'hydra', x: 0, hp: 1, aiState: 'hydra_held', ...over }],
  }) as unknown as WorldView;

  it('as she comes out, as her jaws close and with every stab of the finisher', () => {
    const cues = new WorldCues();
    const sounds = (tick: number, over: object) => cues.update(view(tick, over)).map(({ sound }) => sound);
    assert.deepEqual(sounds(0, { aiState: 'hydra_rise' }), ['hydraRoar']);
    assert.deepEqual(sounds(60, { aiState: 'hydra_bite' }), ['hydraSweep']);
    assert.deepEqual(sounds(70, { aiState: 'hydra_spent' }), ['hydraSlam']);
    assert.deepEqual(sounds(200, {}), []);
    assert.deepEqual(sounds(210, { wounds: 1 }), ['hydraHurt']);
    assert.deepEqual(sounds(230, { wounds: 2 }), ['hydraHurt']);
    assert.deepEqual(sounds(231, { wounds: 2 }), []);
  });
});
