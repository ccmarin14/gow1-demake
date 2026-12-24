import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MAX_VOICES, blowSound, soundsOf, swingSound } from '../src/audio/blowSound';
import { SoundManager } from '../src/audio/SoundManager';
import type { StrikeId } from '../src/sim/strike';

describe('the sound of a blow', () => {
  it('goes by the weight of the attack', () => {
    const voices: Record<StrikeId, string> = {
      square1: 'light', square2: 'light', square3: 'light', square4: 'light', square5: 'light', square6: 'sixth',
      triangle: 'heavy', launcher: 'launcher', ascension: 'launcher', plume: 'plume', spirit: 'plume',
      air1: 'air', air2: 'air', air3: 'air', airTriangle: 'airHeavy', harpoon: 'harpoonBite',
    };
    for (const [id, voice] of Object.entries(voices)) assert.equal(blowSound(id as StrikeId, 'flesh'), `${voice}-flesh`);
  });

  it('and by what it lands on', () => {
    assert.equal(blowSound('square1', 'flesh'), 'light-flesh');
    assert.equal(blowSound('square1', 'steel'), 'light-steel');
    assert.equal(blowSound('square1', 'stone'), 'light-stone');
    assert.equal(blowSound('plume', 'wood'), 'plume-wood');
  });

  it('anything turned away or blocked is steel', () => {
    for (const material of ['flesh', 'steel', 'stone', 'wood'] as const) {
      assert.equal(blowSound('counter', material), 'counter-steel');
      assert.equal(blowSound('guard', material), 'block-steel');
    }
  });

  it('a fist is a fist whatever it lands on, except steel', () => {
    for (const material of ['flesh', 'stone', 'wood'] as const) assert.equal(blowSound('punch', material), 'punch-flesh');
    assert.equal(blowSound('punch', 'steel'), 'punch-steel');
  });

  it('a stab and a rip are always flesh', () => {
    assert.equal(blowSound('stab', 'steel'), 'stab-flesh');
    assert.equal(blowSound('rip', 'steel'), 'rip-flesh');
  });

  it('a thrown body is a slam on the place and a fist on another body', () => {
    assert.equal(blowSound('body', 'stone'), 'slam-stone');
    assert.equal(blowSound('body', 'flesh'), 'punch-flesh');
  });

  it('the Harpoon is three: its chain, its bite and its slam', () => {
    assert.equal(swingSound('harpoon'), 'harpoonChain');
    assert.equal(blowSound('harpoon', 'flesh'), 'harpoonBite-flesh');
    assert.equal(blowSound('harpoonSlam', 'wood'), 'harpoonSlam-wood');
  });

  it('the other strikes cut the air by their weight', () => {
    assert.equal(swingSound('square2'), 'swing-light');
    assert.equal(swingSound('airTriangle'), 'swing-airHeavy');
  });

  it('several bodies on one frame sound once per pair, and never more than the limit', () => {
    const at = { x: 0, y: 0 };
    assert.deepEqual(soundsOf([{ blow: 'square1', material: 'flesh', ...at }, { blow: 'square1', material: 'flesh', ...at }, { blow: 'square1', material: 'steel', ...at }]), ['light-flesh', 'light-steel']);
    const many = (['square1', 'triangle', 'plume', 'air1', 'launcher'] as const).map((blow) => ({ blow, material: 'flesh' as const, ...at }));
    assert.equal(soundsOf(many).length, MAX_VOICES);
  });
});

describe('the sound manager', () => {
  it('tells which pair sounded', () => {
    const sound = new SoundManager();
    sound.playSwing('harpoon');
    sound.playBlows([{ blow: 'harpoon', material: 'flesh', x: 0, y: 0 }]);
    sound.playBlows([{ blow: 'harpoonSlam', material: 'wood', x: 0, y: 0 }]);
    const { sounds, lastSound } = sound.getStats();
    assert.deepEqual(sounds, { harpoonChain: 1, 'harpoonBite-flesh': 1, 'harpoonSlam-wood': 1 });
    assert.equal(lastSound, 'harpoonSlam-wood');
  });
});
