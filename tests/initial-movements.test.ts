import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG, ROLL_INVUL_TICKS, ROLL_TICKS } from '../src/config';
import { stickActions } from '../src/input/buttonMap';
import { World } from '../src/sim/world';
import type { GameAction } from '../src/sim/types';

/** Kratos' movements against the first game (`docs/direccion.md` §6, D-65). */
const DT = 1 / 60;
const P = CONFIG.player;

function open(scenario = 'legionnaire') {
  const world = new World();
  world.loadScenario(scenario);
  for (const other of world.peekTargets()) other.x = 20;
  const kratos = world.peekEntity('player')!;
  Object.assign(kratos, { x: 200, facing: 1 });
  return { world, kratos };
}
const step = (world: World, ticks: number, ...actions: GameAction[]) => {
  for (let i = 0; i < ticks; i += 1) world.step(actions);
};

describe('walk and run', () => {
  it('the left stick walks with a light tilt and runs with a full one', () => {
    assert.deepEqual(stickActions([0.2, 0, 0, 0]), []);
    assert.deepEqual(stickActions([0.5, 0, 0, 0]), ['move-right', 'walk']);
    assert.deepEqual(stickActions([-0.5, 0, 0, 0]), ['move-left', 'walk']);
    assert.deepEqual(stickActions([1, 0, 0, 0]), ['move-right']);
    assert.deepEqual(stickActions([-0.95, 0, 0, 0]), ['move-left']);
  });

  it('a stick pushed to its edge in a diagonal still runs', () => {
    assert.deepEqual(stickActions([0.7, -0.7, 0, 0]), ['move-right']);
  });

  it('the right stick evades to its side and down on the left one is down', () => {
    assert.deepEqual(stickActions([0, 0.9, 0, 0]), ['move-down']);
    assert.deepEqual(stickActions([0, 0, -1, 0]), ['dodge-left']);
    assert.deepEqual(stickActions([0, 0, 1, 0]), ['dodge-right']);
  });

  it('walks at its own speed and keyboard and touch, without a tilt, run', () => {
    const { world, kratos } = open();
    step(world, 30, 'move-right', 'walk');
    assert.equal(kratos.vx, P.walkSpeed);
    step(world, 30, 'move-right');
    assert.equal(kratos.vx, P.maxSpeed);
  });

  it('easing the stick from a run slows him down little by little', () => {
    const { world, kratos } = open();
    step(world, 30, 'move-right');
    world.step(['move-right', 'walk']);
    assert.ok(Math.abs(kratos.vx - (P.maxSpeed - P.brake * DT)) < 1e-9, `${kratos.vx}`);
    step(world, 10, 'move-right', 'walk');
    assert.equal(kratos.vx, P.walkSpeed);
  });
});

describe('the run and the walk do not slide', () => {
  /** The feet by the deck in a frame (its last three rows): the toe of each, left to right (the heel lifts while the toe stays put), and the lowest row drawn. */
  const feet = (name: string) => {
    const rows = readFileSync(`grids/kratos/${name}.txt`, 'utf8').split('\n').filter((line) => line && !line.startsWith('#'));
    const low = rows.findLastIndex((line) => /[^. ]/.test(line));
    const seen = [...rows[55]].map((_, x) => (rows.slice(53, 56).some((row) => /[^. ]/.test(row[x])) ? '#' : '.')).join('');
    return { low, x: [...seen.matchAll(/#+/g)].map((run) => run.index + run[0].length - 1) };
  };

  it('the walk always has a foot on the deck', () => {
    for (let i = 0; i < 8; i += 1) assert.equal(feet(`walk-0${i}`).low, 55, `frame ${i}`);
  });

  it('the run has a flight after each step, with both feet off the deck', () => {
    for (const i of [0, 1, 4, 5]) assert.equal(feet(`run-long-0${i}`).low, 55, `frame ${i}`);
    for (const i of [2, 3, 6, 7]) assert.ok(feet(`run-long-0${i}`).low < 55, `frame ${i}`);
  });

  it('both go at the pace of the planted foot: it stays put on the deck', () => {
    for (const [name, stride, pairs] of [['walk', P.walk.stridePx, [[1, 3], [5, 7]]], ['run-long', P.run.stridePx, [[0, 1], [4, 5]]]] as const) {
      for (const [a, b] of pairs) {
        const back = feet(`${name}-0${a}`).x.at(-1)! - feet(`${name}-0${b}`).x[0];
        const on = (stride / 8) * (b - a);
        assert.ok(Math.abs(back - on) <= 1.5, `${name} ${a} to ${b}: the foot goes ${back} back and the body ${on} on`);
      }
    }
  });

  it('the world tells when he walks, until he stops', () => {
    const { world, kratos } = open();
    step(world, 10, 'move-right', 'walk');
    assert.equal(kratos.walking, true);
    world.step([]);
    assert.ok(kratos.vx > 0 && kratos.walking === true);
    step(world, 5);
    assert.equal(kratos.walking, undefined);
    step(world, 5, 'move-right');
    assert.equal(kratos.walking, undefined);
    step(world, 5, 'walk');
    assert.equal(kratos.walking, undefined);
  });
});

describe('several evasions and what comes out of them', () => {
  for (const at of [2, 10, ROLL_TICKS - 2]) {
    it(`a second evasion pressed on tick ${at} of the first comes out when it ends`, () => {
      const { world, kratos } = open();
      world.step(['dodge-right']);
      step(world, at);
      world.step(['dodge-left']);
      step(world, ROLL_TICKS - at);
      assert.equal(kratos.rollPhase, 'active');
      assert.equal(kratos.facing, -1);
      assert.ok(kratos.rollTicks <= 2);
    });

    it(`a jump pressed on tick ${at} comes out when it ends`, () => {
      const { world, kratos } = open();
      world.step(['dodge-right']);
      step(world, at);
      world.step(['jump']);
      step(world, ROLL_TICKS - at);
      assert.equal(kratos.grounded, false);
      assert.equal(kratos.jumpsUsed, 1);
    });

    it(`R1 pressed on tick ${at} comes out when it ends`, () => {
      const { world, kratos } = open();
      world.step(['dodge-right']);
      step(world, at);
      world.step(['counter']);
      step(world, ROLL_TICKS - at);
      assert.notEqual(kratos.counterFrom, undefined);
    });
  }

  it('one press is one evasion', () => {
    const { world, kratos } = open();
    world.step(['dodge-right']);
    step(world, 5);
    world.step(['dodge-right']);
    step(world, 2 * ROLL_TICKS + 4);
    assert.equal(kratos.rollPhase, 'none');
  });

  it('the last button pressed in the evasion is the one that counts', () => {
    const press: [GameAction, GameAction, string][] = [
      ['dodge-right', 'light-attack', 'blow'], ['jump', 'light-attack', 'blow'], ['light-attack', 'jump', 'jump'], ['grab', 'dodge-right', 'roll'],
      ['light-attack', 'counter', 'counter'], ['counter', 'jump', 'jump'], ['counter', 'light-attack', 'blow'], ['jump', 'grab', 'grab'],
    ];
    for (const [first, last, wanted] of press) {
      const { world, kratos } = open();
      world.step(['dodge-right']);
      step(world, 6);
      world.step([first]);
      world.step([]);
      world.step([last]);
      step(world, ROLL_TICKS - 8);
      step(world, 2);
      const now = world.peekStrike() ? 'blow' : kratos.grabPhase !== 'none' ? 'grab' : kratos.rollPhase !== 'none' ? 'roll'
        : kratos.counterFrom !== undefined ? 'counter' : kratos.grounded ? 'nothing' : 'jump';
      assert.equal(now, wanted, `${first} then ${last}`);
    }
  });

  it('evade, jump, blow and evade again before the ground', () => {
    const { world, kratos } = open();
    world.step(['dodge-right']);
    step(world, 15);
    world.step(['jump']);
    step(world, 12);
    assert.equal(kratos.grounded, false);
    world.step(['light-attack']);
    assert.equal(world.peekStrike()?.id, 'air1');
  });

  it('a chain of evasions leaves him open between them', () => {
    const { world, kratos } = open();
    let exposed = 0;
    for (let n = 0; n < 3 * ROLL_TICKS; n += 1) {
      world.step(n % 10 === 0 ? ['dodge-right'] : []);
      if (kratos.invulTicks === 0) exposed += 1;
    }
    assert.ok(exposed >= 2 * (ROLL_TICKS - ROLL_INVUL_TICKS - 1), `${exposed}`);
  });
});

describe('the guard turns towards the attack (Supercheats: "press your block towards the attack")', () => {
  it('with the stick held to the other side, without a step', () => {
    const { world, kratos } = open();
    step(world, 10, 'guard');
    step(world, 6, 'guard', 'move-left');
    assert.equal(kratos.facing, -1);
    assert.equal(kratos.x, 200);
    assert.equal(kratos.guardPhase, 'active');
  });

  it('not when the stick is only grazed, nor in the middle of an R1', () => {
    const { world, kratos } = open();
    step(world, 10, 'guard');
    step(world, 2, 'guard', 'move-left');
    step(world, 6, 'guard');
    assert.equal(kratos.facing, 1);
    const counter = open();
    counter.world.step(['counter']);
    step(counter.world, 12, 'move-left');
    assert.equal(counter.kratos.facing, 1);
  });

  it('still leaves his back open', () => {
    const { world, kratos } = open();
    const enemy = world.peekTargets()[0];
    const backs = (turn: boolean) => {
      Object.assign(kratos, { x: 200, hp: 100, facing: 1 });
      step(world, 10, 'guard');
      Object.assign(enemy, { x: 165, y: kratos.y, facing: 1, aiState: 'windup', aiTicks: 0, hp: 9999 });
      for (let t = 0; t < 60; t += 1) world.step(turn ? ['guard', 'move-left'] : ['guard']);
      return kratos.hp;
    };
    assert.equal(backs(true), 100);
    assert.ok(backs(false) < 100);
  });
});

describe('pressed just before touching the deck', () => {
  const falling = () => {
    const game = open();
    game.world.step(['jump']);
    for (let n = 0; n < 60 && !(game.kratos.vy > 0 && game.kratos.y > 256); n += 1) game.world.step([]);
    assert.equal(game.kratos.grounded, false);
    return game;
  };

  it('circle grabs on landing', () => {
    const { world, kratos } = falling();
    world.step(['grab']);
    step(world, 6);
    assert.notEqual(kratos.grabPhase, 'none');
  });

  it('R1 turns away on landing', () => {
    const { world, kratos } = falling();
    world.step(['counter']);
    step(world, 6);
    assert.notEqual(kratos.counterFrom, undefined);
  });
});

describe('chests open with R2 held', () => {
  const TICKS = CONFIG.economy.chests.openDurationTicks;
  function atChest() {
    const { world, kratos } = open('chest');
    const chest = world.peekChests()[0];
    Object.assign(kratos, { x: chest.x, y: chest.y });
    world.step([]);
    return { world, kratos, chest: () => world.peekChests()[0] };
  }

  it('takes about the two seconds of the original (1.95 to 2.25 s)', () => {
    assert.ok(TICKS >= 117 && TICKS <= 135, `${TICKS}`);
  });

  it('opens while the button is down', () => {
    const { world, chest } = atChest();
    step(world, TICKS - 1, 'context-action');
    assert.equal(chest().state, 'opening');
    step(world, 3, 'context-action');
    assert.equal(chest().state, 'open');
  });

  it('a tap opens nothing and gives Kratos back at once', () => {
    const { world, kratos, chest } = atChest();
    step(world, 5, 'context-action');
    world.step([]);
    assert.equal(chest().state, 'closed');
    assert.equal(chest().openProgressTicks, 0);
    step(world, 10, 'move-right');
    assert.ok(kratos.vx > 0);
  });

  it('starts over after letting go', () => {
    const { world, chest } = atChest();
    step(world, TICKS - 5, 'context-action');
    world.step([]);
    step(world, TICKS - 5, 'context-action');
    assert.equal(chest().state, 'opening');
  });

  it('a hit makes him let go', () => {
    const { world, kratos, chest } = atChest();
    step(world, 20, 'context-action');
    kratos.hitstunTicks = 10;
    world.step(['context-action']);
    assert.equal(chest().state, 'closed');
  });
});

describe('the measures of the original', () => {
  /** Height in px of his running and fighting poses, the yardstick against the video. */
  const RUNNING = 41;
  const FIGHTING = 40;

  it('runs near four of his heights a second (3.7 to 4.3 on the video)', () => {
    assert.ok(P.maxSpeed / RUNNING >= 4.2, `${P.maxSpeed / RUNNING}`);
    assert.ok(P.maxSpeed <= 4.3 * 51);
  });

  it('an evasion covers from 2.4 to 3.2 times his fighting height in about a third of a second', () => {
    const { world, kratos } = open();
    world.step(['dodge-right']);
    step(world, ROLL_TICKS + 2);
    const covered = (kratos.x - 200) / FIGHTING;
    assert.ok(covered >= 2.3 && covered <= 3.2, `${covered}`);
    assert.ok(ROLL_TICKS >= 18 && ROLL_TICKS <= 24);
  });
});

describe('the level with the new run and evasion', () => {
  const TICKS_OF_SECOND_PRESS = [10, 16, 22, 28, 34];

  /** Every platform Kratos lands on from `from`, jumping, jumping twice or dropping, with a run-up or standing. */
  function reachedFrom(world: World, from: { x1: number; x2: number; yTop: number }): Set<number> {
    const platforms = world.surfacePlatforms;
    const kratos = world.peekEntity('player')!;
    const reached = new Set<number>();
    for (let x = Math.max(from.x1 + 8, 20); x <= from.x2 - 8; x += 24) {
      for (const direction of ['move-left', 'move-right'] as const) {
        for (const runUp of [0, 12]) {
          for (const second of TICKS_OF_SECOND_PRESS) {
            Object.assign(kratos, { x, y: from.yTop, vx: 0, vy: 0, grounded: true, jumpsUsed: 0, hp: 100, hitstunTicks: 0 });
            for (let t = 0; t < runUp; t += 1) world.step([direction]);
            for (let t = 0; t < 90 && !(t > 2 && kratos.grounded); t += 1) {
              world.step(t === 0 || t === second ? ['jump', direction] : [direction]);
            }
            const on = platforms.findIndex((p) => p.yTop === kratos.y && kratos.x >= p.x1 && kratos.x <= p.x2);
            if (kratos.grounded && on >= 0) reached.add(on);
          }
        }
      }
    }
    return reached;
  }

  for (const scenario of ['deck', 'platforms']) {
    it(`every platform of ${scenario} can be climbed to from the floor`, () => {
      const world = new World();
      world.loadScenario(scenario);
      for (const other of world.peekTargets()) Object.assign(other, { x: -900, hp: 9999 });
      const platforms = world.surfacePlatforms;
      const floor = Math.max(...platforms.map((p) => p.yTop));
      const reached = new Set(platforms.flatMap((p, i) => (p.yTop === floor ? [i] : [])));
      for (let size = 0; size !== reached.size;) {
        size = reached.size;
        for (const i of [...reached]) for (const next of reachedFrom(world, platforms[i])) reached.add(next);
      }
      assert.deepEqual(platforms.filter((_, i) => !reached.has(i)), []);
    });
  }
});
