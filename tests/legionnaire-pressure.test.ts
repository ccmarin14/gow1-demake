import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { PLAYER_ID, type EntityState, type GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

const AI = CONFIG.enemy.legionnaire;
const RISING = ['windup', 'heavy_windup'];
const SWINGING = [...RISING, 'slash', 'heavy_slash'];

/** Kratos at `x` on the flat deck and one soldier at each distance (negative: on his left), all of them after him. */
function fight(x: number, distances: readonly number[]) {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  Object.assign(kratos, { x, hp: 100_000, maxHp: 100_000 });
  const foes = distances.map((distance, i) => {
    const foe = (i === 0 ? world.peekTargets()[0] : world.spawnEnemy('legionnaire', x)) as EntityState;
    return Object.assign(foe, { x: x + distance, facing: distance > 0 ? -1 : 1, aiState: 'approach', alertRange: 480 });
  });
  return { world, kratos, foes };
}

function run(world: World, ticks: number, actions: (tick: number) => GameAction[], seen: (tick: number) => void = () => {}): void {
  for (let tick = 0; tick < ticks; tick += 1) {
    world.step(actions(tick));
    seen(tick);
  }
}

const still = () => [];
const distance = (a: EntityState, b: EntityState) => Math.abs(a.x - b.x);

/** Leaves a soldier with his sword just raised in front of Kratos. */
function raised(from = 60) {
  const game = fight(200, [from]);
  for (let i = 0; i < 400 && !RISING.includes(game.foes[0].aiState); i += 1) game.world.step([]);
  assert.ok(RISING.includes(game.foes[0].aiState));
  return game;
}

describe('legionnaire pressure: he keeps attacking', () => {
  it('goes on hitting a Kratos who stands still, wherever he came from', () => {
    for (let from = 60; from < 110; from += 5.3) {
      const { world, foes: [foe] } = fight(240, [from]);
      let blows = 0;
      let before = '';
      run(world, 1800, still, () => {
        if (RISING.includes(foe.aiState) && !RISING.includes(before)) blows += 1;
        before = foe.aiState;
      });
      assert.ok(blows >= 12, `${blows} blows in 30 s coming from ${from} px`);
    }
  });

  it('has a blow coming most of the time with soldiers on both sides', () => {
    const { world, foes } = fight(240, [70, -80, 110, -120]);
    let coming = 0;
    run(world, 1800, still, () => { coming += foes.some((f) => SWINGING.includes(f.aiState)) ? 1 : 0; });
    assert.ok(coming >= 1800 * 0.6, `${Math.round(coming / 18)} % of the time`);
  });

  it('waits for his turn within a step of his blow', () => {
    const { world, kratos, foes: [foe] } = fight(200, [120]);
    for (let i = 0; i < 300 && foe.aiState !== 'guard'; i += 1) world.step([]);
    assert.ok(distance(foe, kratos) <= AI.standoffRange);
    assert.ok(distance(foe, kratos) - AI.attackRange <= 16, `${distance(foe, kratos)} px away`);
  });

  it('starts his blow from as far as it reaches a still Kratos', () => {
    for (const aiState of ['windup', 'heavy_windup'] as const) {
      const { world, kratos, foes: [foe] } = fight(200, [AI.attackRange]);
      Object.assign(foe, { aiState, aiTicks: 0 });
      const hp = kratos.hp;
      run(world, AI.heavyWindupTicks + AI.heavyActiveTicks + 2, still);
      assert.ok(kratos.hp < hp, `${aiState} from ${AI.attackRange} px`);
    }
  });
});

describe('legionnaire pressure: a blow begun is not called off', () => {
  it('falls on a Kratos who has come inside his guard, as the step of a strike or a roll leaves him', () => {
    const { world, kratos, foes: [foe] } = raised();
    kratos.x = foe.x - (AI.contactGapPx - 8);
    const hp = kratos.hp;
    const states = new Set<string>();
    run(world, AI.heavyWindupTicks + 6, still, () => states.add(foe.aiState));
    assert.ok(!states.has('guard') && !states.has('approach'), [...states].join());
    assert.ok(kratos.hp < hp);
  });

  it('falls where it was aimed: rolling behind him leaves it in the air', () => {
    const { world, kratos, foes: [foe] } = raised();
    const { facing } = foe;
    const hp = kratos.hp;
    let fell = false;
    run(world, AI.heavyWindupTicks + 6, (tick) => (tick === 0 ? ['move-right', 'dodge'] : []), () => {
      if (!SWINGING.includes(foe.aiState)) return;
      assert.equal(foe.facing, facing);
      fell ||= foe.aiState.endsWith('slash');
    });
    assert.ok(kratos.x > foe.x, 'he is behind');
    assert.ok(fell);
    assert.equal(kratos.hp, hp);
  });

  it('is still broken by the blades', () => {
    const { world, kratos, foes: [foe] } = raised();
    const hp = kratos.hp;
    run(world, 20, (tick) => (tick === 0 ? ['light-attack'] : []));
    assert.equal(foe.aiState, 'hitstun');
    assert.equal(kratos.hp, hp);
  });
});

describe('legionnaire pressure: only at a Kratos he can reach', () => {
  it('waits below, sword down, while Kratos stands on a platform over him', () => {
    const world = new World();
    world.loadScenario('deck');
    const kratos = world.peekEntity(PLAYER_ID) as EntityState;
    const foe = world.peekTargets()[0] as EntityState;
    Object.assign(kratos, { x: 245, y: 226, grounded: true });
    Object.assign(foe, { x: 290, aiState: 'approach' });
    run(world, 300, still, () => {
      assert.equal(kratos.y, 226);
      assert.ok(!SWINGING.includes(foe.aiState), `${foe.aiState} ${distance(foe, kratos)} px away`);
    });
    // and strikes as soon as he comes down
    Object.assign(kratos, { y: 262 });
    let blow = false;
    run(world, 60, still, () => { blow ||= RISING.includes(foe.aiState); });
    assert.ok(blow);
  });
});

describe('legionnaire pressure: nobody stays up on a platform', () => {
  for (const x of [210, 245, 285, 330]) {
    it(`walks off its edge and comes down to a Kratos at x ${x}`, () => {
      const world = new World();
      world.loadScenario('deck');
      const kratos = world.peekEntity(PLAYER_ID) as EntityState;
      const foe = world.peekTargets()[0] as EntityState;
      Object.assign(kratos, { x, hp: 100_000, maxHp: 100_000 });
      Object.assign(foe, { x: 250, y: 226, aiState: 'approach' });
      let turns = 0;
      let { facing } = foe;
      let blow = false;
      run(world, 400, still, () => {
        if (foe.y === 226) {
          assert.ok(foe.x > 198 && foe.x < 292, `stands on the air at ${foe.x}`);
          turns += foe.facing !== facing ? 1 : 0;
        }
        ({ facing } = foe);
        blow ||= foe.y === 262 && RISING.includes(foe.aiState);
      });
      assert.ok(turns <= 1, `hesitates ${turns} times`);
      assert.equal(foe.y, 262);
      assert.ok(blow, 'and strikes');
    });
  }

  it('brings the whole first wave of the level down to Kratos', () => {
    const world = new World();
    world.loadScenario('level1');
    const kratos = world.peekEntity(PLAYER_ID) as EntityState;
    while (world.peekWave() === null) world.step(['move-right']);
    run(world, 480, still, () => { kratos.hp = 100; });
    assert.deepEqual(world.peekTargets().map((t) => t.y), [262, 262]);
  });
});

describe('legionnaire pressure: a crowd is fair', () => {
  it('leaves time between two blows that fall, whoever gives them', () => {
    const { world, foes } = fight(240, [70, -72, 110, -112, 150]);
    const falls: number[] = [];
    const before = new Map<string, string>();
    run(world, 3600, still, (tick) => {
      for (const foe of foes) {
        if (foe.aiState.endsWith('slash') && RISING.includes(before.get(foe.id) ?? '')) falls.push(tick);
        before.set(foe.id, foe.aiState);
      }
    });
    const gaps = falls.slice(1).map((tick, i) => tick - falls[i]);
    assert.ok(falls.length > 40);
    assert.ok(Math.min(...gaps) >= AI.impactGapTicks, `${Math.min(...gaps)} ticks apart`);
  });

  it('queues on each side without two soldiers becoming one body', () => {
    const { world, kratos, foes } = fight(240, [70, 100, 130, -70, -100]);
    run(world, 1500, still, (tick) => {
      const line = foes.map((f) => f.x).sort((a, b) => a - b);
      const closest = Math.min(...line.slice(1).map((x, i) => x - line[i]));
      assert.ok(closest >= AI.crowdedPx, `${closest} px apart at tick ${tick}`);
      // nobody goes past him either (a blow that lands may push him against one of them)
      assert.deepEqual(foes.map((f) => Math.sign(f.x - kratos.x)), [1, 1, 1, -1, -1]);
    });
  });

  it('never strikes over the shoulder of the one before him', () => {
    const { world, kratos, foes } = fight(200, [70, 90]);
    const before = new Map<string, string>();
    let blows = 0;
    run(world, 1200, still, (tick) => {
      for (const foe of foes) {
        if (RISING.includes(foe.aiState) && !RISING.includes(before.get(foe.id) ?? '')) {
          blows += 1;
          assert.ok(foes.every((other) => other === foe || other.x > foe.x), `from ${distance(foe, kratos)} px at tick ${tick}`);
        }
        before.set(foe.id, foe.aiState);
      }
    });
    assert.ok(blows > 0);
  });

  it('lets two soldiers found in the same place come apart', () => {
    const { world, foes: [front, back] } = fight(200, [60, 62]);
    for (const foe of [front, back]) Object.assign(foe, { aiState: 'guard', attackCooldownTicks: 999 });
    Object.assign(front, { x: 244 });
    Object.assign(back, { x: 246 });
    run(world, 90, still);
    assert.equal(front.x, 244, 'only the one behind steps back');
    assert.ok(back.x - front.x >= AI.allyGapPx - 1, `${back.x - front.x} px apart`);
  });
});

describe('legionnaire pressure: he moves like a walking body', () => {
  it('walks in to strike instead of sliding on his guard', () => {
    const { world, foes: [foe] } = fight(200, [110]);
    let walkedIn = 0;
    run(world, 600, still, () => {
      if (foe.aiState === 'guard') assert.ok(Math.abs(foe.vx) < 1, `slides at ${foe.vx} px/s`);
      if (foe.aiState === 'approach' && Math.abs(foe.x - 200) < AI.standoffRange && foe.vx < 0) walkedIn += 1;
    });
    assert.ok(walkedIn > 0);
  });

  it('does not tremble between walking and waiting while Kratos paces in front of him', () => {
    const { world, foes } = fight(240, [70, 100, -90]);
    const changes = new Map<string, number[]>();
    const before = new Map<string, string>();
    const pace = (tick: number): GameAction[] => (Math.floor(tick / 25) % 2 === 0 ? ['move-right'] : ['move-left']);
    run(world, 1800, pace, (tick) => {
      for (const foe of foes) {
        const was = before.get(foe.id);
        if (['guard', 'approach'].includes(foe.aiState) && ['guard', 'approach'].includes(was ?? '') && was !== foe.aiState) {
          changes.set(foe.id, [...(changes.get(foe.id) ?? []), tick]);
        }
        before.set(foe.id, foe.aiState);
      }
    });
    for (const [id, ticks] of changes) {
      const quick = ticks.slice(2).filter((tick, i) => tick - ticks[i] <= 6);
      assert.equal(quick.length, 0, `${id} at ${quick.join()}`);
    }
  });

  it('steps back to make room when Kratos ends a roll inside him, and then strikes', () => {
    const { world, kratos, foes: [foe] } = fight(200, [12]);
    Object.assign(foe, { aiState: 'guard', attackCooldownTicks: 0 });
    let blow = false;
    run(world, 120, still, () => {
      if (RISING.includes(foe.aiState) && !blow) {
        blow = true;
        assert.ok(distance(foe, kratos) > AI.contactGapPx - AI.contactAttackOverlapPx);
      }
    });
    assert.ok(blow);
  });
});

describe('a soldier who comes out under a platform', () => {
  it('falls back to the deck instead of popping up onto it', () => {
    const [deck, box] = CONFIG.map.level1.platforms;
    const world = new World();
    world.loadScenario('deck');
    const foe = world.spawnEnemy('legionnaire', (box.x1 + box.x2) / 2, -1, false);
    let highest = foe.y;
    run(world, 60, still, () => {
      highest = Math.min(highest, foe.y);
    });
    assert.ok(highest > box.yTop, `he rises to ${highest}, never over the box`);
    assert.equal(foe.y, deck.yTop);
  });
});
