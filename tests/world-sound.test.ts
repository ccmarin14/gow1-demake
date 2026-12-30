import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RUN_KEYS, WALK_KEYS } from '../src/assets/manifest';
import { RECORDINGS } from '../src/audio/recordings';
import { WorldCues, stepOf, type WorldView } from '../src/audio/worldCues';
import { WORLD_SOUND_NAMES } from '../src/audio/worldSound';
import { CONFIG } from '../src/config';
import { Simulation } from '../src/sim/engine';
import { PLAYER_ID, type EntityState, type GameAction } from '../src/sim/types';
import { killAll } from './helpers/blocks';

const player = (over: Partial<EntityState> = {}): EntityState => ({
  id: PLAYER_ID, kind: 'player', x: 240, y: 262, vx: 0, vy: 0, hp: 100, grounded: true, isDead: false, jumpsUsed: 0,
  rollPhase: 'none', guardPhase: 'none', grabPhase: 'none', magicPhase: 'none', aiState: 'idle', ...over,
} as EntityState);
const soldier = (over: Partial<EntityState> = {}): EntityState => player({ id: 'e1', kind: 'legionnaire', x: 300, hp: 20, ...over });

/** Shows the listener one screen after another, each written as what changes in it, and gives what each one sounds like. */
function listen() {
  const cues = new WorldCues();
  let view: WorldView = {
    tick: 0, flow: 'playing', reset: false, player: player(), magicPhase: 'none', playerFrame: 'kratos-idle-00', strike: null,
    targets: [], frameOf: () => undefined, arrows: [], orbs: [], collected: { red: 0, green: 0, blue: 0 }, chests: [], altar: null, seals: [], groundY: 262, centerX: 240,
  };
  cues.update(view);
  cues.update(view);
  const show = (over: Partial<WorldView>, ticks = 1): string[] => {
    view = { ...view, tick: view.tick + ticks, ...over };
    return cues.update(view).map(({ sound }) => sound);
  };
  return { show, held: cues.held };
}

describe('what Kratos sounds like', () => {
  it('one step for each foot that comes down, and none twice', () => {
    assert.equal(stepOf('kratos-idle-04'), null);
    const { show } = listen();
    const heard = Array.from({ length: 17 }, (_, i) => show({ playerFrame: RUN_KEYS[i % 8] })).flat();
    assert.deepEqual(heard, ['stepRun', 'stepRun', 'stepRun', 'stepRun', 'stepRun']); // frames 0, 4, 0, 4, 0
    assert.deepEqual(show({ playerFrame: WALK_KEYS[0] }), ['stepWalk']);
    assert.deepEqual(show({ playerFrame: WALK_KEYS[4], player: player({ grounded: false, vy: 10 }) }), []);
  });

  it('jumps, lands by how fast he falls, rolls and raises his guard', () => {
    const { show } = listen();
    assert.deepEqual(show({ player: player({ grounded: false, vy: -300, jumpsUsed: 1 }) }), ['jump']);
    assert.deepEqual(show({ player: player({ grounded: false, vy: -300, jumpsUsed: 2 }) }), ['jumpDouble']);
    show({ player: player({ grounded: false, vy: 400, jumpsUsed: 2 }) });
    assert.deepEqual(show({ player: player() }), ['landHard']);
    show({ player: player({ grounded: false, vy: 200 }) });
    assert.deepEqual(show({ player: player() }), ['landSoft']);
    show({ player: player({ grounded: false, vy: 400 }) });
    assert.deepEqual(show({ player: player(), strike: 'airTriangle' }), [], 'the blow on the deck is its landing');
    assert.deepEqual(show({ player: player({ rollPhase: 'active' }) }), ['roll']);
    assert.deepEqual(show({ player: player({ guardPhase: 'startup' }) }), ['guardUp']);
    assert.deepEqual(show({ player: player({ guardPhase: 'active' }) }), []);
  });

  it('is hurt by steel or by an arrow, and dies once, before the defeat', () => {
    const { show } = listen();
    assert.deepEqual(show({ player: player({ hp: 90 }) }), ['soldierWound', 'kratosHurt']);
    const arrow = { id: 'a1', x: 250, y: 240, vx: -340, vy: 0, reflected: false, ageTicks: 0, active: true };
    show({ arrows: [arrow] });
    assert.deepEqual(show({ player: player({ hp: 80 }), arrows: [{ ...arrow, active: false, touched: true }] }), ['arrowHitKratos', 'kratosHurt']);
    show({ arrows: [{ ...arrow, id: 'a2' }] });
    assert.deepEqual(show({ player: player({ hp: 70 }), arrows: [] }), ['arrowHitKratos', 'kratosHurt'], 'gone before the screen saw it');
    assert.deepEqual(show({ player: player({ hp: 0, isDead: true }), arrows: [] }), ['soldierWound', 'kratosDeath']);
    assert.deepEqual(show({ flow: 'gameover' }), ['youDied']);
    assert.deepEqual(show({}), []);
    assert.deepEqual(show({ flow: 'playing', reset: true, player: player() }), ['restart']);
  });
});

describe('what the others sound like', () => {
  it('a soldier appears, slashes, groans when he is hit and dies, one voice at a time', () => {
    const { show } = listen();
    assert.deepEqual(show({ targets: [soldier(), soldier({ id: 'e2' })] }), ['soldierAppear']);
    assert.deepEqual(show({ targets: [soldier({ aiState: 'slash' })] }), ['soldierSlash']);
    assert.deepEqual(show({ targets: [soldier({ hp: 10 })] }), ['soldierGroan']);
    assert.deepEqual(show({ targets: [soldier({ hp: 5 })] }), [], 'too soon after the last one');
    assert.deepEqual(show({ targets: [soldier({ hp: 0, aiState: 'death' })] }), ['soldierDeath']);
    assert.deepEqual(show({ targets: [soldier({ hp: 0, aiState: 'death', isDead: true })] }), []);
  });

  it('an archer draws, lets go, and his arrow burns, goes by and sticks in the deck', () => {
    const { show } = listen();
    const archer = soldier({ kind: 'archer' });
    show({ targets: [archer] });
    assert.deepEqual(show({ targets: [{ ...archer, aiState: 'aim' }] }), ['archerDraw']);
    const arrow = { id: 'a1', x: 400, y: 200, vx: -340, vy: 60, reflected: false, ageTicks: 0, active: true };
    assert.deepEqual(show({ targets: [{ ...archer, aiState: 'shoot' }], arrows: [arrow] }), ['archerLoose', 'arrowBeam']);
    assert.deepEqual(show({ arrows: [{ ...arrow, x: 295 }] }), ['arrowFlight']);
    assert.deepEqual(show({ arrows: [{ ...arrow, x: 288 }] }), []);
    show({ arrows: [{ ...arrow, x: 200, y: 260 }] });
    assert.deepEqual(show({ arrows: [] }), ['arrowHitDeck']);
  });

  it('nobody is heard walking out of the screen', () => {
    const { show } = listen();
    const far = soldier({ x: 900 });
    show({ targets: [far] });
    assert.deepEqual(show({ frameOf: () => 'legionnaire-walk-04' }), []);
    assert.deepEqual(show({ targets: [soldier()], frameOf: () => 'legionnaire-walk-00' }), ['stepSoldier']);
    assert.deepEqual(show({ frameOf: () => 'legionnaire-walk-04' }, 20), ['stepSoldier']);
  });

  it('the hydra roars, swings her head, bleeds and falls', () => {
    const { show } = listen();
    const hydra = (over: Partial<EntityState>) => ({ targets: [soldier({ kind: 'hydra', hp: 100, ...over })] });
    assert.deepEqual(show(hydra({})), []);
    assert.deepEqual(show(hydra({ aiState: 'hydra_roar' })), ['hydraRoar']);
    assert.deepEqual(show(hydra({ aiState: 'hydra_pass' })), ['hydraSweep']);
    assert.deepEqual(show(hydra({ aiState: 'hydra_stagger', hp: 50 })), ['hydraHurt']);
    assert.deepEqual(show(hydra({ aiState: 'hydra_defeat', hp: 0 })), ['hydraDefeat']);
  });
});

describe('what the place sounds like', () => {
  it('the magic is charged, falls and hums only while the bolt lasts', () => {
    const { show, held } = listen();
    assert.deepEqual(show({ magicPhase: 'startup' }), ['magicCharge']);
    assert.deepEqual(show({ magicPhase: 'active' }), ['magicThunder']);
    assert.ok(held.has('magicHum'));
    show({ flow: 'paused' });
    assert.ok(!held.has('magicHum'), 'not in the pause');
    show({ flow: 'playing' });
    assert.ok(held.has('magicHum'));
    show({ magicPhase: 'recovery' });
    assert.ok(!held.has('magicHum'));
  });

  it('a chest is forced for as long as it is pushed, and opens', () => {
    const { show, held } = listen();
    const chest = { id: 'c1', type: 'red_orbs', x: 260, y: 262, state: 'closed', openProgressTicks: 0, itemAbsorbed: false } as const;
    show({ chests: [chest] });
    show({ chests: [{ ...chest, state: 'opening' }] });
    assert.ok(held.has('chestForce'));
    show({ chests: [chest] });
    assert.ok(!held.has('chestForce'));
    show({ chests: [{ ...chest, state: 'opening' }] });
    assert.deepEqual(show({ chests: [{ ...chest, state: 'open' }] }), ['chestOpen', 'chestOrbs']);
    assert.ok(!held.has('chestForce'));
    const eye = { ...chest, id: 'c2', type: 'gorgon_eye' } as const;
    show({ chests: [eye] });
    assert.deepEqual(show({ chests: [{ ...eye, state: 'open' }] }), ['chestOpen'], 'no orbs come out of this one');
  });

  it('a group of orbs is one breath while it flies and one gust when it gets to Kratos', () => {
    const { show, held } = listen();
    const orb = { id: 'o1', type: 'red', x: 300, y: 240, vx: 0, vy: 0, value: 5, ageTicks: 0, hangTicks: 20, swing: 0, absorbed: false } as const;
    const second = { ...orb, id: 'o2' };
    assert.deepEqual(show({ orbs: [orb, second] }), [], 'nothing rings as they come out');
    assert.ok(held.has('orbFlight'));
    assert.deepEqual(show({ orbs: [second], collected: { red: 1, green: 0, blue: 0 } }, 20), ['orbRed']);
    assert.ok(held.has('orbFlight'));
    assert.deepEqual(show({ orbs: [], collected: { red: 2, green: 0, blue: 0 } }, 18), [], 'the same gust');
    assert.ok(!held.has('orbFlight'));
    assert.deepEqual(show({ collected: { red: 3, green: 1, blue: 1 } }, 60), ['orbRed', 'orbGreen', 'orbBlue']);
    show({ orbs: [orb], player: player({ isDead: true, hp: 0 }) });
    assert.ok(!held.has('orbFlight'), 'they wait for nobody');
  });

  it('a world that has just been loaded has nothing to tell', () => {
    const { show } = listen();
    assert.deepEqual(show({ reset: true, flow: 'paused', targets: [soldier()], player: player({ hp: 40 }) }), []);
    assert.deepEqual(show({ reset: false }), []);
  });
});

it('says nothing where GoW 1 is silent: no victory fanfare, and no step or cloth as the archer turns (D-69)', () => {
  for (const name of ['hordeStart', 'hordeCleared', 'victory', 'checkpoint', 'archerTurn']) {
    assert.ok(!(WORLD_SOUND_NAMES as readonly string[]).includes(name), name);
    assert.ok(!(name in RECORDINGS), name);
  }
  const { show } = listen();
  show({ flow: 'playing' });
  assert.deepEqual(show({ flow: 'victory' }), []);
  const archer = soldier({ kind: 'archer' });
  let frame = 'archer-idle-00';
  const frameOf = () => frame;
  show({ flow: 'playing', targets: [archer], frameOf }, 60);
  show({ targets: [archer], frameOf }, 60);
  frame = 'archer-turn-00';
  assert.deepEqual(show({ targets: [archer], frameOf }), []);
});

it('a real horde block sounds as it starts and ends: the soldiers rise and the seals close and open, with no horn and no gong', () => {
  const sim = new Simulation();
  const { world } = sim;
  world.loadScenario('level1');
  world.setFlowState('playing');
  const cues = new WorldCues();
  const heard: string[] = [];
  const step = (actions: GameAction[] | null) => {
    if (actions) world.step(actions);
    const kratos = world.peekEntity(PLAYER_ID)!;
    heard.push(...cues.update({
      tick: world.frame, flow: world.getFlowState(), reset: world.consumeResetNotice() || world.frame === 0, player: kratos, magicPhase: kratos.magicPhase,
      playerFrame: '', strike: null, targets: world.peekTargets(), frameOf: () => undefined, arrows: world.peekArrows(), orbs: world.peekOrbs(),
      collected: world.peekOrbsCollected(),
      chests: world.peekChests(), altar: world.peekAltar(), seals: world.peekSeals(),
      groundY: CONFIG.map.level1.groundY, centerX: kratos.x,
    }).map(({ sound }) => sound));
  };
  step(null);
  for (let i = 0; i < 1500 && !heard.includes('soldierAppear'); i += 1) step(['move-right']);
  const at = (sound: string) => heard.indexOf(sound);
  assert.ok(at('sealClose') >= 0, heard.join(' '));
  for (let i = 0; i < 1500 && !heard.includes('sealOpen'); i += 1) {
    if (i % 60 === 59) killAll(world);
    step([]);
  }
  for (const once of ['sealClose', 'sealOpen']) assert.equal(heard.filter((s) => s === once).length, 1, once);
});
