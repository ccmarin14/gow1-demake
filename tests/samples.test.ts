import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';

import { ASSETS } from '../src/assets/manifest';
import { MAX_VOICES, blowSound, swingSound } from '../src/audio/blowSound';
import { BLOW_RECORDINGS, RECORDINGS, WORLD_RECORDINGS } from '../src/audio/recordings';
import { nextTake, panAt } from '../src/audio/samples';
import { SoundManager } from '../src/audio/SoundManager';
import { CONFIG } from '../src/config';
import { STORM_BEDS, WORLD_SOUND_NAMES } from '../src/audio/worldSound';
import { STRIKES, type StrikeId } from '../src/sim/strike';
import type { Blow, ContactNotice, Material } from '../src/sim/types';

const STRIKE_IDS = Object.keys(STRIKES) as StrikeId[];

/** Every blow the simulation can land, with what it can land on. */
const PAIRS: [Blow, readonly Material[]][] = [
  ...STRIKE_IDS.map((id): [Blow, Material[]] => [id, ['flesh', 'steel', 'stone', ...(['plume', 'spirit'].includes(id) ? ['wood' as const] : [])]]),
  ['harpoonSlam', ['wood', 'stone']], ['slam', ['wood', 'stone']],
  ['body', ['flesh', 'steel', 'stone', 'wood']], ['arrow', ['flesh', 'steel', 'stone']],
  ['punch', ['flesh', 'steel']], ['stab', ['flesh', 'steel']], ['rip', ['flesh', 'steel']],
  ['counter', ['steel']], ['guard', ['steel']],
];

interface Loop { key: string; from: number; to: number; stopped: number | null }
interface Started { key: string; at: number; offset: number; duration: number; gain: FakeParam; pan: number[] }

class FakeParam {
  value = 1;
  readonly targets: { value: number; at: number }[] = [];
  setValueAtTime(value: number): void { this.value = value; }
  linearRampToValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
  setTargetAtTime(value: number, at: number): void { this.targets.push({ value, at }); }
  cancelScheduledValues(): void {}
}

/** Just enough Web Audio to see what starts, when and how loud. A file "decodes" with `delay` seconds added, as a real decoder does. */
function fakeAudio({ delay = 0, missing = [] as string[], broken = [] as string[] } = {}) {
  const started: Started[] = [];
  const oscillators: number[] = [];
  const loops: Loop[] = [];
  const contexts: FakeContext[] = [];
  const node = (extra: object = {}) => ({
    gain: new FakeParam(), frequency: new FakeParam(), Q: new FakeParam(), detune: new FakeParam(), playbackRate: new FakeParam(),
    outputs: [] as any[],
    connect(this: any, to: any) { this.outputs.push(to); return to; },
    disconnect() {}, start() {}, stop() {}, addEventListener() {}, ...extra,
  });
  class FakeContext {
    currentTime = 0;
    state = 'running';
    sampleRate = 8000;
    destination = node();
    gains: any[] = [];
    constructor() { contexts.push(this); }
    createGain() { const g = node(); this.gains.push(g); return g; }
    createBiquadFilter() { return node(); }
    createChannelSplitter() { return node(); }
    createChannelMerger() { return node(); }
    createOscillator() { return node({ start: (at: number) => oscillators.push(at) }); }
    createBuffer(_: number, length: number) { return { length, getChannelData: () => new Float32Array(length) }; }
    createBufferSource() {
      const source: any = node({
        buffer: null,
        start(at = 0, offset = 0, duration = 0) {
          if (source.loop) {
            const loop: Loop = { key: source.buffer.key, from: source.loopStart, to: source.loopEnd, stopped: null };
            source.stop = (when: number) => { loop.stopped = when; };
            loops.push(loop);
            return;
          }
          // one channel goes straight to its two sides, two go through the splitter
          const sides = source.buffer.numberOfChannels === 1 ? source.outputs : source.outputs[0].outputs;
          const pan = sides.map((g: any) => g.gain.value);
          started.push({ key: source.buffer.key, at, offset, duration, gain: sides[0].outputs[0].outputs[0].gain, pan });
        },
      });
      return source;
    }
    decodeAudioData(bytes: ArrayBuffer, done: (buffer: unknown) => void, fail: (error: Error) => void) {
      const key = new TextDecoder().decode(bytes);
      if (broken.includes(key)) {
        fail(new Error('cannot decode'));
        return Promise.reject(new Error('cannot decode'));
      }
      const { onset, starts, seconds, peaks } = RECORDINGS[key as keyof typeof RECORDINGS]!;
      const data = new Float32Array(Math.ceil((starts.at(-1)! + seconds + 0.2) * this.sampleRate));
      data.fill(Math.max(...peaks), Math.round((onset + delay) * this.sampleRate));
      const buffer = { key, sampleRate: this.sampleRate, numberOfChannels: key in WORLD_RECORDINGS ? 1 : 2, length: data.length, getChannelData: () => data };
      done(buffer);
      return Promise.resolve(buffer);
    }
    close() { this.state = 'closed'; return Promise.resolve(); }
    resume() { return Promise.resolve(); }
  }
  const world = globalThis as any;
  world.window = { AudioContext: FakeContext, addEventListener() {}, removeEventListener() {} };
  world.fetch = async (path: string) => {
    const key = path.split('/').at(-1)!.replace('.mp3', '');
    if (missing.includes(key)) return { ok: false, status: 404 };
    return { ok: true, arrayBuffer: async () => new TextEncoder().encode(key).buffer };
  };
  return { started, oscillators, loops, contexts };
}

const realFetch = globalThis.fetch;
afterEach(() => {
  delete (globalThis as any).window;
  globalThis.fetch = realFetch;
});

async function ready(options?: Parameters<typeof fakeAudio>[0]) {
  const audio = fakeAudio(options);
  const sound = new SoundManager();
  await sound.loadRecordings(ASSETS.audio);
  return { ...audio, sound, ctx: audio.contexts[0] };
}
const hit = (blow: Blow, material: Material, x = 240): ContactNotice => ({ blow, material, x, y: 0 });
const db = (value: number) => 20 * Math.log10(value);
/** Level at which a recording leaves the speakers with the default volumes. */
const heard = (started: Started) => db(started.gain.value * CONFIG.audio.masterVolume * CONFIG.audio.sfxVolume);
const near = (actual: number, expected: number, margin = 0.05) => assert.ok(Math.abs(actual - expected) < margin, `${actual} is not ${expected}`);

describe('the recorded blows', () => {
  it('there is a file for every blow on every material, and for every attack that starts', () => {
    const files = new Map(ASSETS.audio.map(({ key, path }) => [key, path]));
    const wanted = [...PAIRS.flatMap(([blow, materials]) => materials.map((m) => blowSound(blow, m))), ...STRIKE_IDS.map(swingSound)];
    for (const sound of new Set(wanted)) {
      const path = files.get(sound);
      assert.ok(path && existsSync(`public/${path}`), `${sound} has no file`);
      assert.ok(RECORDINGS[sound]!.starts.length >= 3, `${sound} has too few takes`);
      assert.equal(RECORDINGS[sound]!.starts.length, RECORDINGS[sound]!.peaks.length);
    }
  });

  it('the folders have only registered files, small, and their licences next to them', () => {
    const size = (folder: string, limit: number, keys: readonly string[]) => {
      const files = readdirSync(`public/assets/audio/${folder}`);
      assert.deepEqual(files.sort(), keys.map((key) => `${key}.mp3`).sort());
      const paths = files.map((file) => `assets/audio/${folder}/${file}`);
      for (const path of paths) assert.ok(ASSETS.audio.some((entry) => entry.path === path), `${path} is not registered`);
      assert.ok(paths.reduce((sum, path) => sum + statSync(`public/${path}`).size, 0) < limit, `${folder} weighs too much`);
    };
    size('blows', 1.5e6, Object.keys(BLOW_RECORDINGS));
    size('world', 1.8e6, WORLD_SOUND_NAMES);
    assert.equal(ASSETS.audio.length, Object.keys(RECORDINGS).length);
    const licences = readFileSync('public/assets/audio/FUENTES.txt', 'utf8');
    assert.match(licences, /CC0 1\.0/);
    assert.doesNotMatch(licences, /\/home\//);
  });

  it('takes go round, so the same one never sounds twice in a row', async () => {
    assert.deepEqual([undefined, 0, 1, 2].map((last) => nextTake(3, last)), [0, 1, 2, 0]);
    const { started, sound, ctx } = await ready();
    for (let i = 0; i < 9; i += 1) {
      ctx.currentTime += 0.4;
      sound.playBlows([hit(i % 2 ? 'square1' : 'square2', 'flesh')]);
    }
    assert.equal(new Set(started.map((s) => s.offset)).size, 4);
    for (let i = 1; i < started.length; i += 1) assert.notEqual(started[i].offset, started[i - 1].offset);
  });

  it('plays the recording and not the oscillator, at the level it was approved at', async () => {
    const { started, oscillators, sound } = await ready();
    sound.playSwing('square1');
    sound.playBlows([hit('triangle', 'steel')]);
    assert.deepEqual(started.map((s) => s.key), ['swing-light', 'heavy-steel']);
    for (const s of started) near(heard(s), 0);
    assert.equal(oscillators.length, 0);
    const { recorded, sounds, playCounts } = sound.getStats();
    assert.deepEqual(recorded, { 'swing-light': 1, 'heavy-steel': 1 });
    assert.deepEqual(sounds, recorded);
    assert.equal(playCounts.strikeHit, 0);
  });

  it('cancels the delay the decoder adds', async () => {
    const { started, sound } = await ready({ delay: 0.025 });
    sound.playBlows([hit('square1', 'flesh')]);
    near(started[0].offset, RECORDINGS['light-flesh']!.starts[0] + 0.025, 0.001);
    assert.equal(started[0].duration, RECORDINGS['light-flesh']!.seconds);
  });

  it('a file that is missing, broken or still loading leaves the synthesised sound, without errors', async () => {
    const { started, oscillators, sound, ctx } = await ready({ missing: ['light-flesh'], broken: ['heavy-flesh'] });
    sound.playBlows([hit('square1', 'flesh')]);
    ctx.currentTime = 1;
    sound.playBlows([hit('triangle', 'flesh')]);
    assert.equal(started.length, 0);
    assert.equal(oscillators.length, 2);
    ctx.currentTime = 2;
    sound.playBlows([hit('square1', 'steel')]);
    assert.equal(started.length, 1);
    assert.deepEqual(sound.getStats().recorded, { 'light-steel': 1 });

    const early = fakeAudio();
    const before = new SoundManager();
    before.playSwing('square1');
    assert.equal(early.oscillators.length, 1);
    assert.deepEqual(before.getStats().recorded, {});
  });

  it('muted, nothing starts; and the effects volume moves the recordings with the rest', async () => {
    const { started, oscillators, sound, ctx } = await ready();
    sound.toggleMute();
    sound.playSwing('square1');
    sound.playBlows([hit('square1', 'flesh')]);
    assert.equal(started.length + oscillators.length, 0);
    assert.deepEqual(sound.getStats().recorded, {});
    sound.toggleMute();
    const effects = ctx.gains[1].gain;
    sound.setVolumes({ effects: 0.5, ambience: 1 });
    near(effects.value, CONFIG.audio.sfxVolume * 0.5);
    ctx.currentTime = 1;
    sound.playBlows([hit('square1', 'flesh')]);
    near(heard(started[0]), 0); // its own level does not change: the volume is the one of every effect
  });

  it('never more than the limit on one frame, however many calls they come in, and each pair once', async () => {
    const { started, sound, ctx } = await ready();
    sound.playBlows([hit('square1', 'flesh'), hit('square1', 'steel')]);
    sound.playBlows([hit('guard', 'steel')]);
    sound.playBlows([hit('guard', 'steel')]);
    sound.playBlows([hit('punch', 'flesh')]);
    assert.equal(started.length, MAX_VOICES);
    ctx.currentTime = 0.1;
    sound.playBlows([hit('punch', 'flesh')]);
    assert.equal(started.length, MAX_VOICES + 1);
  });
});

describe('the mix of the recorded blows', () => {
  it('a new blow halves what was sounding', async () => {
    const { started, sound, ctx } = await ready();
    sound.playBlows([hit('triangle', 'flesh')]);
    ctx.currentTime = 0.3;
    sound.playBlows([hit('square1', 'flesh')]);
    assert.equal(started[0].gain.targets.length, 1);
    near(started[0].gain.targets[0].value / started[0].gain.value, 0.5, 0.001);
  });

  it('the second material of a strike is under the first, and the same attack again at once a little lower', async () => {
    const { started, sound, ctx } = await ready();
    sound.playBlows([hit('square1', 'steel'), hit('square1', 'flesh')]);
    near(heard(started[0]), 0);
    near(heard(started[1]), -4);
    assert.equal(started[0].gain.targets.length, 0);
    ctx.currentTime = 0.1;
    sound.playBlows([hit('square1', 'steel')]);
    near(heard(started[2]), -3);
  });

  it('the seal is a little lower, and an arrow on it much lower', async () => {
    const { started, sound, ctx } = await ready();
    sound.playBlows([hit('square1', 'stone')]);
    ctx.currentTime = 1;
    sound.playBlows([hit('arrow', 'stone')]);
    near(heard(started[0]), -1);
    near(heard(started[1]), -9);
  });

  it('three loud blows on one frame do not reach the ceiling', async () => {
    const { started, sound } = await ready();
    sound.setVolumes({ effects: 1.25, ambience: 1 });
    sound.playBlows([hit('triangle', 'stone'), hit('slam', 'stone'), hit('airTriangle', 'flesh')]);
    assert.equal(started.length, 3);
    const top = started.reduce((sum, s) => {
      const last = s.gain.targets.at(-1)?.value ?? s.gain.value;
      return sum + last * RECORDINGS[s.key as keyof typeof RECORDINGS]!.peaks[0];
    }, 0) * CONFIG.audio.masterVolume * CONFIG.audio.sfxVolume * 1.25;
    assert.ok(top <= 0.95, `the sum reaches ${top}`);
  });

  it('each blow sounds from its side of the screen, never fully to one side', async () => {
    assert.equal(panAt(240, 0), 0);
    assert.equal(panAt(1000, 760), 0);
    near(panAt(480, 0), 0.5);
    near(panAt(-500, 0), -0.5);
    const { started, sound } = await ready();
    sound.playBlows([hit('square1', 'flesh', 400)]);
    assert.ok(started[0].pan[1] > 1 && started[0].pan[0] < 1);
  });

  it('the rip and the release start early, so that they peak on their tick; without files the old sounds wait for it', async () => {
    const { started, oscillators, sound, ctx } = await ready({ missing: ['rip-flesh'] });
    sound.playBlows([hit('rip', 'flesh')]);
    near(oscillators[0], 10 / 60, 0.001);
    ctx.currentTime = 1;
    sound.playTossRelease(240);
    assert.equal(started[0].key, 'swing-plume');
    near(heard(started[0]), 5);
  });
});

describe('the other recorded sounds', () => {
  it('play at the level they were mixed at, on their side, and never synthesised', async () => {
    const { started, oscillators, sound } = await ready();
    sound.playWorld([{ sound: 'jump', x: 400 }, { sound: 'soldierGroan', x: 240, db: -5, delay: 0.04 }]);
    assert.deepEqual(started.map((s) => s.key), ['jump', 'soldierGroan']);
    near(heard(started[0]), 0);
    near(heard(started[1]), -5);
    near(started[1].at, 0.04, 0.001);
    assert.ok(started[0].pan[1] > 1 && started[0].pan[0] < 1);
    assert.equal(started[1].pan.length, 2);
    assert.equal(oscillators.length, 0);
    assert.deepEqual(sound.getStats().recorded, { jump: 1, soldierGroan: 1 });
  });

  it('without their file there is silence, not an oscillator', async () => {
    const { started, oscillators, sound } = await ready({ missing: ['jump', 'magicHum'] });
    sound.playWorld([{ sound: 'jump' }]);
    sound.holdWorld(new Set(['magicHum']));
    sound.holdWorld(new Set());
    assert.equal(started.length + oscillators.length, 0);
  });

  it('nothing is kept for later while the browser has the sound asleep, except the menu that wakes it', async () => {
    const { started, sound, ctx } = await ready();
    ctx.state = 'suspended';
    sound.playWorld([{ sound: 'stepRun' }, { sound: 'menuChoose' }]);
    assert.deepEqual(started.map((s) => s.key), ['menuChoose']);
  });

  it('the storm goes round without end through the volume of the ambience, and its thunder too', async () => {
    const { loops, started, sound } = await ready();
    assert.deepEqual(loops.map((l) => l.key).sort(), [...STORM_BEDS].sort());
    for (const { key, from, to, stopped } of loops) {
      const { starts, seconds } = WORLD_RECORDINGS[key as (typeof STORM_BEDS)[number]];
      near(to - from, seconds, 1e-9);
      assert.equal(from, starts[0]);
      assert.equal(stopped, null);
    }
    sound.playWorld([{ sound: 'stormThunder' }]);
    near(db(started[0].gain.value * CONFIG.audio.masterVolume), 0);
    // and it takes no room from a blow
    sound.playBlows([hit('triangle', 'flesh')]);
    near(heard(started[1]), 0);
  });

  it('what is held starts once, and goes when it is let go', async () => {
    const { loops, started, sound, ctx } = await ready();
    loops.length = 0;
    for (let i = 0; i < 3; i += 1) sound.holdWorld(new Set(['magicHum', 'chestForce']));
    assert.deepEqual(loops.map((l) => l.key), ['magicHum']);
    assert.deepEqual(started.map((s) => s.key), ['chestForce']);
    ctx.currentTime = 1;
    sound.holdWorld(new Set());
    assert.ok(loops[0].stopped! > 1 && loops[0].stopped! < 1.5);
    assert.equal(started[0].gain.targets.at(-1)!.value, 0);
    sound.holdWorld(new Set(['magicHum']));
    assert.equal(loops.length, 2);
  });

  it('a fast combo leaves a long sound at half, it does not erase it', async () => {
    const { started, sound, ctx } = await ready();
    sound.playWorld([{ sound: 'hydraRoar' }]);
    for (let i = 1; i <= 5; i += 1) {
      ctx.currentTime = i * 0.2;
      sound.playBlows([hit('square1', 'flesh')]);
    }
    near(started[0].gain.targets.at(-1)!.value / started[0].gain.value, 0.5, 0.001);
  });
});

describe('the script that builds them', () => {
  it('makes the takes the table says, and every recording it uses is credited', async () => {
    const { SOUNDS } = await import('../scripts/audio/recipes.mjs' as string);
    const { WORLD_SOUNDS } = await import('../scripts/audio/worldRecipes.mjs' as string);
    const sources = await import('../scripts/audio/sources.mjs' as string);
    const worldSources = await import('../scripts/audio/worldSources.mjs' as string);
    const made = [...SOUNDS, ...WORLD_SOUNDS].map(({ name, takes, loop }: { name: string; takes?: [number][]; loop?: [number] }) => [name, takes?.length ?? 1, (takes?.[0] ?? loop!)[0]]);
    assert.deepEqual(made, Object.entries(RECORDINGS).map(([name, { starts, seconds }]) => [name, starts.length, seconds]));
    assert.deepEqual(WORLD_SOUNDS.map(({ name }: { name: string }) => name).sort(), [...WORLD_SOUND_NAMES].sort());
    const licences = readFileSync('public/assets/audio/FUENTES.txt', 'utf8');
    const used: { path: string }[] = [...Object.values(sources.RECORDINGS), ...Object.values(worldSources.WORLD_RECORDINGS)] as { path: string }[];
    for (const { path } of used) assert.ok(licences.includes(path.split('/').at(-1)!), `${path} is not credited`);
    assert.ok(licences.includes(`Las ${used.length} grabaciones`));
  });
});
