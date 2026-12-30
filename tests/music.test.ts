import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';

import { BARS, CHORDS, EIGHTHS, EIGHTH_SECONDS, LAMENT, LAYERS, THEME } from '../scripts/audio/music/score.mjs';
import { MUSIC_PATHS } from '../src/assets/manifest';
import { FADES, MUSIC_LAYERS, Music, musicFor } from '../src/audio/music';
import { MUSIC_FILE_GAIN, MUSIC_LOOP } from '../src/audio/musicTracks';
import { World } from '../src/sim/world';
import { fighting, killAll, load, steps, until } from './helpers/blocks';

interface Move { value: number; at: number; tau: number }

function fakeContext({ missing = '' } = {}) {
  const sources: { from: number; to: number; at: number; offset: number; loop: boolean }[] = [];
  const gains: Move[][] = [];
  const ctx = {
    currentTime: 0,
    state: 'running',
    createGain() {
      const moves: Move[] = [];
      gains.push(moves);
      return { gain: { setValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime: (value: number, at: number, tau: number) => moves.push({ value, at, tau }) }, connect() {} };
    },
    createBufferSource: () => ({
      loop: false, loopStart: 0, loopEnd: 0, connect() {},
      start(at: number, offset: number) { sources.push({ from: this.loopStart, to: this.loopEnd, at, offset, loop: this.loop }); },
    }),
    decodeAudioData: (_: unknown, done: (buffer: unknown) => void) => { done({}); return Promise.resolve({}); },
  };
  globalThis.fetch = (async (path: string) => ({ ok: !missing || !path.includes(missing), arrayBuffer: async () => new ArrayBuffer(1) })) as unknown as typeof fetch;
  return { ctx, sources, gains, music: new Music(ctx as unknown as AudioContext, {} as AudioNode, 1) };
}

describe('the music', () => {
  it('is the base while Kratos explores, with the combat on it only for as long as a horde lasts', () => {
    assert.deepEqual(musicFor('title', null), { base: 0, combat: 0 });
    assert.deepEqual(musicFor('playing', null), { base: 1, combat: 0 });
    for (const phase of ['spawning', 'combat', 'cleared'] as const) assert.deepEqual(musicFor('playing', { phase }), { base: 1, combat: 1 });
    assert.deepEqual(musicFor('playing', { phase: 'complete' }), { base: 1, combat: 0 });
    const paused = musicFor('paused', { phase: 'combat' });
    assert.ok(paused.base < 1 && paused.combat < 1 && paused.combat > 0, 'a menu keeps it low');
    assert.equal(musicFor('gameover', { phase: 'combat' }).combat, 0);
  });

  it('fights with the boss too, whose waves are over: from the sea until she falls', () => {
    const world = new World();
    world.loadScenario('hydra');
    const hydra = world.getHydra()!;
    const now = () => musicFor('playing', { phase: 'complete' }, world.getHydra());
    for (const aiState of ['hydra_rise', 'hydra_idle', 'hydra_bite', 'hydra_held'] as const) {
      hydra.aiState = aiState;
      assert.deepEqual(now(), { base: 1, combat: 1 }, aiState);
    }
    hydra.isDead = true;
    assert.deepEqual(now(), { base: 1, combat: 0 });
    assert.equal(musicFor('victory', { phase: 'complete' }, hydra).combat, 0);
  });

  it('starts both layers at the same instant and gives them the same loop, so they stay together', async () => {
    const { music, sources } = fakeContext();
    await music.load(MUSIC_PATHS);
    assert.equal(sources.length, MUSIC_LAYERS.length);
    assert.deepEqual(sources[0], sources[1]);
    assert.deepEqual(sources[0], { from: MUSIC_LOOP.start, to: MUSIC_LOOP.start + MUSIC_LOOP.seconds, at: 0.05, offset: MUSIC_LOOP.start, loop: true });
    assert.ok(Math.abs(MUSIC_LOOP.seconds - BARS * EIGHTHS * EIGHTH_SECONDS) < 1e-6, 'a whole number of bars');
  });

  it('fades the combat in quickly and out slowly, once for each change, and plays what was asked before it loaded', async () => {
    const { ctx, music, gains } = fakeContext();
    music.set({ base: 1, combat: 0 });
    await music.load(MUSIC_PATHS);
    const [, base, combat] = gains;
    assert.deepEqual(base.map(({ value }) => value), [1 / MUSIC_FILE_GAIN]);
    assert.equal(combat.length, 0);
    ctx.currentTime = 10;
    for (let i = 0; i < 5; i += 1) music.set({ base: 1, combat: 1 });
    ctx.currentTime = 40;
    for (let i = 0; i < 5; i += 1) music.set({ base: 1, combat: 0 });
    assert.deepEqual(combat.map(({ value, at }) => [value, at]), [[1 / MUSIC_FILE_GAIN, 10], [0, 40]]);
    assert.ok(combat[0].tau < combat[1].tau && FADES.combat.in < FADES.combat.out);
    assert.equal(base.length, 1, 'the base goes on');
  });

  it('gives way to a blow and comes back', async () => {
    const { music, gains } = fakeContext();
    music.duck();
    assert.equal(gains[0].length, 0);
    await music.load(MUSIC_PATHS);
    music.duck();
    assert.equal(gains[0].length, 2);
    assert.ok(gains[0][0].value < 0.7 && gains[0][1].value === 1 && gains[0][1].at > gains[0][0].at);
  });

  it('is silent, and breaks nothing, if a layer is missing', async () => {
    const { music, sources } = fakeContext({ missing: 'combat' });
    await music.load(MUSIC_PATHS);
    music.set({ base: 1, combat: 1 });
    assert.equal(music.ready, false);
    assert.equal(sources.length, 0);
  });

  it('comes in when the first horde closes on Kratos, stays between its waves and leaves when it is beaten', () => {
    const { world } = load();
    const mix = () => musicFor('playing', world.peekWave()).combat;
    until(world, () => world.peekWave() !== null, ['move-right'], () => assert.equal(mix(), world.peekWave() ? 1 : 0));
    until(world, () => fighting(world));
    let turns = 0;
    let before = mix();
    until(world, () => world.peekSeals()[0].phase === 'breaking', [], () => {
      killAll(world);
      if (mix() !== before) turns += 1;
      before = mix();
    });
    steps(world, 30);
    assert.equal(mix(), 0);
    assert.ok(turns === 1, `the combat came and went ${turns} times inside one horde`);
  });
});

describe('the score', () => {
  it('fills every bar and leaves no note outside the loop', () => {
    assert.equal(CHORDS.length, BARS);
    for (const [bar, notes] of [...Object.entries(THEME), ...Object.entries(LAMENT)] as [string, [string, number][]][]) {
      assert.equal(notes.reduce((sum, [, eighths]) => sum + eighths, 0), EIGHTHS, `bar ${bar}`);
    }
    for (const layer of MUSIC_LAYERS) {
      let count = 0;
      LAYERS[layer]((_: string, bar: number, eighth: number, eighths: number) => {
        count += 1;
        assert.ok(bar >= 0 && bar < BARS && eighth >= 0 && eighth + eighths <= EIGHTHS + 1e-9);
      });
      assert.ok(count > 200);
    }
  });

  it('is served in two files a phone can take, with the credit its choir asks for', () => {
    for (const path of Object.values(MUSIC_PATHS)) assert.ok(statSync(`public/${path}`).size < 1.4e6, path);
    const credits = readFileSync('public/assets/audio/music/FUENTES.txt', 'utf8');
    for (const text of ['CC0 1.0', 'CC BY 4.0', 'VocalSet (Wilkins, Seetharaman, Wahl, Pardo 2018)', '10.5281/zenodo.1442513']) assert.ok(credits.includes(text), text);
  });
});
