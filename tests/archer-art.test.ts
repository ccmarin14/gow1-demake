import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { ARCHER_AIM_KEY, ARCHER_FRAME_KEYS, ARCHER_KEY, ASSETS } from '../src/assets/manifest';
import { ArcherActor, ArrowBeam, BEAM_PX, STEP_PX, arrowSprite, glintAt, pitchName } from '../src/entities/archerArt';
import { splitColumn, victimAnchorWorld, victimPose, tumbleFrame, ripHalvesOrigin } from '../src/scene/grabPose';
import { World } from '../src/sim/world';
import type { ArrowState, EntityState } from '../src/sim/types';

const { aimTicks, shootTicks, recoveryTicks } = CONFIG.enemy.archer;
const FLOOR = 262;
const archer = (over: Partial<EntityState> = {}) =>
  ({ id: 'a', kind: 'archer', x: 100, y: 224, vx: 0, vy: 0, facing: 1, grounded: true, post: 224, aiState: 'aim', aiTicks: 0, hitstunTicks: 0, ...over }) as EntityState;
const onDeck = (over: Partial<EntityState> = {}) => archer({ y: FLOOR, post: undefined, ...over });
const kratos = (over: Partial<EntityState> = {}) => ({ id: 'player', x: 200, y: FLOOR, facing: 1, grabPhase: 'none', grabTicks: 0, grabTargetId: null, ...over }) as EntityState;
const names = (keys: readonly string[]) => keys.map((key) => key.replace('archer-', ''));
/** What a new actor shows over `ticks` ticks of the archer `at` gives for each. */
const played = (ticks: number, at: (tick: number) => EntityState, actor = new ArcherActor()): string[] =>
  names(Array.from({ length: ticks }, (_, tick) => actor.see(at(tick), kratos(), tick).key));
const distinct = (keys: string[]) => keys.filter((key, i) => key !== keys[i - 1]);

describe('the drawings of the archer', () => {
  it('are all loaded by the game, and are the ones that have a grid', () => {
    const grids = JSON.parse(readFileSync('grids/archer/manifest.json', 'utf8')).frames.map(({ png }: { png: string }) => png);
    assert.deepEqual([...ARCHER_FRAME_KEYS].sort(), [...grids].sort());
    for (const wanted of ARCHER_FRAME_KEYS) {
      assert.ok(ASSETS.characters.some(({ key, path }) => key === wanted && path === `assets/characters/${wanted}.png`), wanted);
    }
  });

  it('rests as approved', () => {
    assert.deepEqual(distinct(played(30, () => onDeck({ aiState: 'idle' }))), ['idle-00']);
  });
});

describe('the archer shooting', () => {
  it('draws level on the deck exactly as approved', () => {
    assert.ok(new Set(played(aimTicks, (aiTicks) => onDeck({ aiTicks }))).size === 1);
    assert.equal(new ArcherActor().see(onDeck(), kratos(), 0).key, ARCHER_AIM_KEY);
    assert.equal(new ArcherActor().see(archer({ y: FLOOR }), kratos(), 0).key, ARCHER_AIM_KEY, 'thrown off his platform he shoots level');
  });

  it('draws at the angle of the shot from his platform', () => {
    assert.deepEqual(distinct(played(aimTicks, (aiTicks) => archer({ aiTicks }))), ['draw-00', 'aim-d30']);
    const aimed = (over: Partial<EntityState>) => new ArcherActor().see(archer({ aiTicks: aimTicks - 1 }), kratos(over), 0).key;
    assert.equal(aimed({ x: 130 }), 'archer-aim-d45');
    assert.equal(aimed({ x: 260 }), 'archer-aim-d15');
    assert.equal(aimed({ x: 200, y: 226 }), ARCHER_AIM_KEY);
    assert.equal(aimed({ x: 200, y: 170 }), 'archer-aim-u30');
  });

  it('names an angle by the nearest drawing, up or down, whatever side he looks to', () => {
    assert.deepEqual([pitchName(280, 0), pitchName(-280, 0), pitchName(-200, 200), pitchName(200, -200), pitchName(270, 72)], ['00', '00', 'd45', 'u45', 'd15']);
  });

  it('lets go at the angle he aimed, follows through, lowers the bow and rests', () => {
    const actor = new ArcherActor();
    actor.see(archer({ aiTicks: aimTicks - 1 }), kratos({ x: 130 }), 0);
    const seen = played(shootTicks + recoveryTicks, (t) => (t < shootTicks ? archer({ aiState: 'shoot', aiTicks: t }) : archer({ aiState: 'recover', aiTicks: t - shootTicks })), actor);
    assert.deepEqual(distinct(seen), ['loose-a-d45', 'loose-b-d45', 'lower-00', 'idle-00']);
  });

  it('glints on the burning head of the arrow of each drawing, only just before he lets go', () => {
    assert.equal(glintAt(onDeck({ aiTicks: 0 }), ARCHER_AIM_KEY), null);
    assert.equal(glintAt(onDeck({ aiState: 'idle', aiTicks: aimTicks }), ARCHER_KEY), null);
    for (const pitch of ['00', 'd15', 'd30', 'd45', 'u15', 'u30', 'u45']) {
      const rows = readFileSync(`grids/archer/aim-${pitch}.txt`, 'utf8').split('\n').filter(Boolean);
      const [x, y] = glintAt(onDeck({ x: 0, y: 0, aiTicks: aimTicks - 1 }), `archer-aim-${pitch}`)!;
      assert.equal(rows[rows.length + y][rows[0].length / 2 + x], 'w', pitch);
      const [mirrored] = glintAt(onDeck({ x: 0, y: 0, facing: -1, aiTicks: aimTicks - 1 }), `archer-aim-${pitch}`)!;
      assert.equal(mirrored, -x);
    }
  });
});

describe('the arrow in flight', () => {
  const arrow = (over: Partial<ArrowState> = {}) => ({ id: 1, x: 100, y: 100, vx: 280, vy: 0, ageTicks: 60, active: true, reflected: false, ...over }) as ArrowState;

  it('takes the drawing of its angle, its flame flickers, and it looks where it flies', () => {
    assert.deepEqual([arrowSprite(arrow()).key, arrowSprite(arrow()).flipX], ['archer-arrow-00-1', false]);
    assert.deepEqual([arrowSprite(arrow({ vx: -200, vy: 200 })).key, arrowSprite(arrow({ vx: -200, vy: 200 })).flipX], ['archer-arrow-d45-1', true]);
    assert.equal(new Set(Array.from({ length: 12 }, (_, ageTicks) => arrowSprite(arrow({ ageTicks })).key)).size, 2);
  });

  it('is drawn where it really is once it has settled, thrown back or not', () => {
    for (const over of [{}, { vy: 90 }, { reflected: true, vx: -420 }]) {
      const { x, y } = arrowSprite(arrow(over));
      assert.deepEqual([x, y], [100, 100]);
    }
  });

  for (const scenario of ['archer', 'high ground'] as const) {
    it(`leaves the bow of the drawing and settles without a jump (${scenario})`, () => {
      const world = new World();
      world.loadScenario('archer');
      const shooter = world.peekEntity('archer-1')!;
      if (scenario === 'high ground') Object.assign(shooter, { y: shooter.y - 38, post: shooter.y - 38 });
      const actor = new ArcherActor();
      let tip: readonly [number, number] | null = null;
      let last: { x: number; y: number } | null = null;
      let seen = 0;
      for (let i = 0; i < 200 && world.peekEntity('player')!.hp === 100; i += 1) {
        // held on his platform: the scenario has none, and only the height of the shot matters here
        if (scenario === 'high ground') Object.assign(shooter, { y: shooter.post, vy: 0, grounded: true });
        const { key } = actor.see(shooter, world.peekEntity('player')!, i);
        tip = glintAt({ ...shooter, aiState: 'aim', aiTicks: aimTicks - 1 }, key) ?? tip;
        world.step([]);
        const flying = world.peekArrows()[0];
        if (!flying?.active) continue; // on Kratos it is taken back to where its head went in
        const at = arrowSprite(flying);
        const speed = Math.hypot(flying.vx, flying.vy);
        if (!last) {
          const head = [at.x + (flying.vx / speed) * 10, at.y + (flying.vy / speed) * 10];
          assert.ok(Math.hypot(head[0] - tip![0], head[1] - tip![1]) <= 9, `${head} from ${tip}`);
        } else {
          const step = Math.hypot(at.x - last.x, at.y - last.y);
          assert.ok(Math.abs(step - speed / 60) <= 1.6, `${step}`);
        }
        last = at;
        seen += 1;
      }
      assert.ok(seen > 10);
    });
  }
});

describe('the beam of light of an arrow', () => {
  const arrow = (ageTicks: number, over: Partial<ArrowState> = {}) =>
    ({ id: 1, x: 400 - (CONFIG.enemy.archer.arrowSpeed * ageTicks) / 60, y: 100, vx: -CONFIG.enemy.archer.arrowSpeed, vy: 0, ageTicks, active: true, reflected: false, ...over }) as ArrowState;
  const flown = (ticks: number, beam = new ArrowBeam()) => {
    for (let age = 1; age <= ticks; age += 1) beam.follow(arrow(age));
    return beam;
  };

  it('flies faster than it did, as far as it did, with the same damage and the same time to draw', () => {
    const { arrowSpeed, arrowLifetimeTicks, arrowDamage } = CONFIG.enemy.archer;
    assert.ok(arrowSpeed > 280 && arrowSpeed <= 280 * 1.25, 'a little faster');
    assert.ok(Math.abs((arrowSpeed * arrowLifetimeTicks) / 60 - (280 * 65) / 60) < arrowSpeed / 60, 'the same reach');
    assert.deepEqual([arrowDamage, aimTicks, shootTicks, recoveryTicks], [10, 24, 8, 24]);
  });

  it('grows out of the bow and stays behind the arrow, never longer than it should', () => {
    let last = 0;
    for (let ticks = 1; ticks <= 40; ticks += 1) {
      const { x } = arrowSprite(arrow(ticks));
      const slices = flown(ticks).slices();
      assert.ok(slices.every((slice) => [slice.x, slice.y, slice.h].every(Number.isInteger)));
      assert.ok(slices.every((slice) => slice.x >= Math.round(x) - 1 && slice.x <= Math.round(x) + BEAM_PX + 1), `${ticks}`);
      const reach = Math.max(0, ...slices.map((slice) => slice.x - x));
      assert.ok(reach >= last - 1);
      last = reach;
    }
    assert.ok(last > BEAM_PX - 6);
  });

  it('is thick and bright at the arrow and thin and dark at its end', () => {
    const slices = flown(30).slices().filter(({ tone }) => tone !== 'halo');
    const near = slices.filter((slice) => slice.x < Math.min(...slices.map(({ x }) => x)) + 6);
    const end = slices.filter((slice) => slice.x > Math.max(...slices.map(({ x }) => x)) - 6);
    assert.ok(near.some(({ tone }) => tone === 'core') && !end.some(({ tone }) => tone === 'core'));
    assert.ok(Math.max(...near.map(({ h }) => h)) > Math.max(...end.map(({ h }) => h)));
  });

  it('follows the arrow down and up as well', () => {
    for (const slope of [1, -1]) {
      const beam = new ArrowBeam();
      for (let age = 17; age <= 40; age += 1) beam.follow(arrow(age, { x: 400 - 4 * age, y: 100 + slope * 4 * age, vx: -240, vy: slope * 240 }));
      const far = beam.slices().reduce((a, b) => (b.x > a.x ? b : a));
      assert.equal(Math.sign(100 + slope * 160 - far.y), slope);
    }
  });

  it('starts again the other way when Kratos sends it back', () => {
    const beam = flown(30);
    const { x } = arrow(30);
    for (let age = 31; age <= 34; age += 1) beam.follow(arrow(age, { x: x + 8 * (age - 30), vx: 510, reflected: true }));
    assert.ok(beam.slices().every((slice) => slice.x <= Math.round(x + 32) + 1 && slice.x >= x));
  });

  it('goes out in a moment when the arrow is gone, and not at once', () => {
    const beam = flown(30);
    let ticks = 0;
    let last = beam.slices().length;
    while (beam.fade()) {
      const now = beam.slices().length;
      assert.ok(now < last);
      last = now;
      ticks += 1;
      assert.ok(ticks < 20);
    }
    assert.ok(ticks >= 3);
    assert.equal(beam.slices().length, 0);
  });

  it('does not change while the world stands still', () => {
    const beam = flown(20);
    const before = beam.slices();
    beam.follow(arrow(20));
    assert.deepEqual(beam.slices(), before);
  });
});

describe('the archer on his feet', () => {
  it('walks by the ground he covers, forwards and giving ground', () => {
    const walk = (vx: number) => played(200, (t) => onDeck({ aiState: 'reposition', vx, x: 100 + (vx * t) / 60 }));
    assert.deepEqual(distinct(walk(40)).slice(0, 9), ['walk-00', 'walk-01', 'walk-02', 'walk-03', 'walk-04', 'walk-05', 'walk-06', 'walk-07', 'walk-00']);
    assert.deepEqual(distinct(walk(-50)).slice(0, 9), ['back-00', 'back-01', 'back-02', 'back-03', 'back-04', 'back-05', 'back-06', 'back-07', 'back-00']);
    assert.equal(walk(40).filter((key) => key === 'walk-01').length % Math.round((STEP_PX * 60) / 40) <= 1, true, 'the faster, the shorter each step');
    assert.deepEqual(distinct(played(20, () => onDeck({ aiState: 'reposition' }))), ['idle-00']);
  });

  it('turns round through his front instead of flipping', () => {
    const actor = new ArcherActor();
    actor.see(onDeck({ aiState: 'reposition', facing: -1 }), kratos(), 0);
    const seen = Array.from({ length: 14 }, (_, t) => actor.see(onDeck({ aiState: 'reposition' }), kratos(), t + 1));
    assert.deepEqual(distinct(names(seen.map(({ key, flipX }) => `${key}${flipX ? '<' : '>'}`))), ['turn-01<', 'turn-00>', 'turn-01>', 'idle-00>']);
  });

  it('does not turn while he aims, nor on his first tick', () => {
    const actor = new ArcherActor();
    assert.equal(actor.see(onDeck({ aiState: 'idle' }), kratos(), 0).key, ARCHER_KEY);
    assert.equal(actor.see(onDeck({ facing: -1 }), kratos(), 1).key, ARCHER_AIM_KEY);
  });

  it('is thrown back by a hit, doubles over and straightens up, also in the long one of his own arrow', () => {
    for (const ticks of [16, 36]) {
      const seen = played(ticks, (t) => onDeck({ aiState: 'hitstun', aiTicks: t, hitstunTicks: ticks - t }));
      assert.deepEqual(distinct(seen), ['hit-00', 'hit-01', 'hit-02']);
      assert.ok(seen.lastIndexOf('hit-01') > seen.indexOf('hit-02') - 2 && seen.filter((key) => key === 'hit-02').length <= 6);
    }
  });

  it('leaps in, lands crouched and rises', () => {
    const at = (t: number) => (t < 20 ? archer({ aiState: 'spawning', grounded: false, vy: -160 + t * 16 }) : archer({ aiState: 'reposition' }));
    assert.deepEqual(distinct(played(40, at)), ['spawn-00', 'spawn-01', 'spawn-02', 'spawn-03', 'idle-00']);
  });
});

describe('the archer in the air and dying', () => {
  it('goes up arched, comes down folded and takes the landing bent', () => {
    const at = (t: number) => (t < 20 ? onDeck({ aiState: 'juggle', grounded: false, vy: -300 + t * 30 }) : onDeck({ aiState: 'hitstun', aiTicks: t - 20, hitstunTicks: 32 - t }));
    assert.deepEqual(distinct(played(32, at)), ['air-00', 'air-01', 'hit-01', 'hit-02']);
  });

  it('tumbles when he is thrown', () => {
    const seen = played(20, (aiTicks) => onDeck({ aiState: 'juggle', grounded: false, vx: -200, aiTicks }));
    assert.deepEqual(distinct(seen), ['tumble-00', 'tumble-01', 'tumble-02', 'tumble-03']);
    assert.equal(new ArcherActor().see(onDeck({ aiState: 'juggle', grounded: false, vx: -200 }), kratos(), 0).flipX, true);
  });

  it('falls on his back once and stays there', () => {
    const seen = played(200, () => onDeck({ aiState: 'death', isDead: true }));
    assert.deepEqual(distinct(seen), ['death-00', 'death-01', 'death-02', 'death-03', 'death-04', 'death-05']);
    assert.ok(seen.indexOf('death-05') <= 40);
  });

  it('killed in the air, he falls first and hits the deck on his back', () => {
    const at = (t: number) => onDeck({ aiState: 'death', isDead: true, grounded: t >= 10, vy: t < 10 ? 100 : 0 });
    assert.deepEqual(distinct(played(40, at)), ['air-01', 'death-03', 'death-04', 'death-05']);
  });

  it('killed on the deck under Kratos, he does not get up to fall again', () => {
    const actor = new ArcherActor();
    actor.see(onDeck({ aiState: 'grabbed' }), kratos({ grabPhase: 'stab', grabTargetId: 'a', grabPummelCount: 5, grabTicks: 5 }), 0);
    assert.deepEqual(distinct(played(20, () => onDeck({ aiState: 'death', isDead: true }), actor)), ['death-05']);
  });
});

describe('the archer in the hands of Kratos', () => {
  const PHASES = [['hold', 10], ['pummel', 6], ['throw', 2], ['throw', 14], ['throw', 30], ['break', 2], ['break', 20], ['slam', 12], ['slam', 40], ['stab', 5], ['floorhold', 3]] as const;

  it('wears his own body in every phase, held at the same point as a soldier', () => {
    for (const facing of [1, -1] as const) {
      for (const [grabPhase, grabTicks] of PHASES) {
        const player = kratos({ facing, grabPhase, grabTicks, grabTargetId: 'a', grabLiftTicks: 10, grabPummelCount: grabPhase === 'hold' ? 1 : 0 });
        const at = { x: 200 + facing * 20, aiState: 'grabbed' as const, facing: -facing as 1 | -1 };
        const own = victimPose(player, onDeck(at))!;
        const soldier = victimPose(player, { ...onDeck(at), kind: 'legionnaire' })!;
        const where = `${grabPhase} ${grabTicks}`;
        assert.ok(ARCHER_FRAME_KEYS.includes(own.textureKey), `${where}: ${own.textureKey}`);
        assert.ok(soldier.textureKey.startsWith('legionnaire-'));
        assert.deepEqual([own.flipX, own.depth], [soldier.flipX, soldier.depth]);
        const anchor = own.textureKey.includes('held') ? 'neck' : 'pelvis';
        const a = victimAnchorWorld(own, anchor);
        const b = victimAnchorWorld(soldier, anchor);
        if (!own.textureKey.includes('held') && !own.textureKey.includes('flip')) continue;
        assert.ok(a && b, where);
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.2, `${where}: ${a} / ${b}`);
      }
    }
  });

  it('tumbles and is torn in his own art, cut at his waist', () => {
    assert.equal(tumbleFrame(onDeck()), 'archer-tumble-00');
    assert.equal(tumbleFrame({ ...onDeck(), kind: 'legionnaire' }), 'legionnaire-tumble-00');
    const player = kratos({ grabPhase: 'break', grabTicks: CONFIG.player.grab.ripTick, grabTargetId: 'a' });
    assert.equal(ripHalvesOrigin(player, onDeck({ aiState: 'grabbed' }))!.textureKey, 'archer-flip-00');
    assert.equal(splitColumn('legionnaire-flip-00'), 37);
    const rows = readFileSync('grids/archer/flip-00.txt', 'utf8').split('\n').filter(Boolean);
    const cut = splitColumn('archer-flip-00');
    const cells = (from: number, to: number) => rows.join('\n').split('\n').reduce((sum, row) => sum + [...row.slice(from, to)].filter((c) => c !== '.').length, 0);
    assert.ok(cells(0, cut) > 150 && cells(cut, 64) > 150);
  });
});
