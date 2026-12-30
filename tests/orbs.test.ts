import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { burstOrbs, orbsForNeed } from '../src/sim/orbs';
import { hydraAt } from '../src/sim/scenarios';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction, OrbState } from '../src/sim/types';
import { World } from '../src/sim/world';

const orbCfg = CONFIG.economy.orbs;
const drop = orbCfg.dropPerLegionnaire;

interface Scene {
  world: World;
  kratos: EntityState;
  enemy: EntityState;
}

function setup(scenario = 'legionnaire', dx = 24, hp = 60): Scene {
  const world = new World();
  world.loadScenario(scenario);
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekTargets()[0] as EntityState;
  kratos.facing = 1;
  enemy.x = kratos.x + dx;
  enemy.hp = hp;
  return { world, kratos, enemy };
}

function kill(enemy: EntityState): void {
  enemy.hp = 0;
  enemy.isDead = true;
  enemy.aiState = 'death';
  enemy.aiTicks = 0;
}

interface Ledger {
  dropped: Map<string, OrbState>;
  /** Red orbs that reached the counter with no orb arriving on that tick. */
  silent: number;
}

/** Steps the world and keeps the books: every orb seen, and every red orb credited without one. */
function run(scene: Scene, ticks: number, act: (tick: number) => GameAction[] = () => []): Ledger {
  const { world, kratos } = scene;
  const ledger: Ledger = { dropped: new Map(), silent: 0 };
  for (let tick = 0; tick < ticks; tick += 1) {
    const before = kratos.redOrbs;
    const flying = new Set(world.peekOrbs().filter((orb) => !orb.absorbed).map((orb) => orb.id));
    world.step(act(tick));
    let arrived = 0;
    for (const orb of world.peekOrbs()) {
      ledger.dropped.set(orb.id, { ...orb });
      if (orb.type === 'red' && orb.absorbed && flying.has(orb.id)) arrived += orb.value;
    }
    ledger.silent += kratos.redOrbs - before - arrived;
  }
  return ledger;
}

const reds = (ledger: Ledger): OrbState[] => [...ledger.dropped.values()].filter((orb) => orb.type === 'red');
const total = (orbs: readonly OrbState[]): number => orbs.reduce((sum, orb) => sum + orb.value, 0);
const holding = (scene: Scene, action: GameAction) => (tick: number): GameAction[] =>
  tick === 0 ? ['grab'] : !scene.enemy.isDead && scene.kratos.grabPhase === 'hold' && tick % 2 === 0 ? [action] : [];

const grab = CONFIG.player.grab;
const chainHits = grab.chain.punches + 1 + grab.chain.stabs;
const DEATHS: [string, number, number, number, (scene: Scene) => (tick: number) => GameAction[]][] = [
  ['the blades', 30, 10, 0, () => (tick) => (tick === 0 ? ['light-attack'] : [])],
  ['the lightning', 20, 20, 0, () => (tick) => (tick === 0 ? ['magic'] : [])],
  ['the Toss', 24, 22, grab.orbs.toss, (s) => holding(s, 'light-attack')],
  ['the Rip', 24, 60, grab.orbs.rip, (s) => holding(s, 'heavy-attack')],
  ['the floor stabs', 24, 60, grab.orbs.pummelPerHit * chainHits, (s) => holding(s, 'grab')],
  ['the fire of Plume', 40, 60, 0, () => (tick) => (tick === 0 || tick === 12 ? ['light-attack'] : tick === 30 ? ['heavy-attack'] : [])],
];

describe('red orbs fly to Kratos by themselves (GoW 1)', () => {
  for (const [name, dx, hp, award, plan] of DEATHS) {
    it(`a death by ${name} drops once and every red orb is collected`, () => {
      const scene = setup('legionnaire', dx, hp);
      const start = scene.kratos.redOrbs;
      const ledger = run(scene, 420, plan(scene));
      assert.equal(scene.enemy.isDead, true);
      assert.equal(total(reds(ledger)), drop.red * orbCfg.redOrbValue + award);
      assert.equal(scene.kratos.redOrbs - start, total(reds(ledger)), 'credited equals dropped');
      assert.equal(ledger.silent, 0, 'nothing reaches the counter without an orb');
      assert.deepEqual(scene.world.peekOrbs(), []);
    });
  }

  it('they burst out of the body, hang for an instant and only then fly, faster and faster', () => {
    const { world, kratos, enemy } = setup('legionnaire', 120);
    kill(enemy);
    world.step([]);
    const orb = world.peekOrbs().find((o) => o.type === 'red')!;
    const from = { x: enemy.x, y: enemy.y - 18 };
    const speeds: number[] = [];
    while (orb.ageTicks < orb.hangTicks) {
      world.step([]);
      speeds.push(Math.hypot(orb.vx, orb.vy));
    }
    assert.ok(orb.ageTicks >= orbCfg.burstTicks + orbCfg.hangTicks);
    assert.ok(Math.hypot(orb.x - from.x, orb.y - from.y) >= 10, 'it is clear of the body');
    assert.ok(orb.y < from.y + 1, 'it bursts upwards');
    assert.ok(speeds[0] > 60 && speeds[speeds.length - 1] < 15, `bursts at ${speeds[0]} and hangs at ${speeds.at(-1)}`);
    let last = 0;
    while (!orb.absorbed) {
      const gap = Math.hypot(kratos.x - orb.x, kratos.y - 26 - orb.y);
      world.step([]);
      if (orb.absorbed) break;
      const speed = Math.hypot(orb.vx, orb.vy);
      assert.ok(speed > last, 'it accelerates');
      assert.ok(Math.hypot(kratos.x - orb.x, kratos.y - 26 - orb.y) < gap, 'every tick brings it closer');
      last = speed;
    }
  });

  it('what a blow pays and what the victim drops do not hide each other', () => {
    const scene = setup('legionnaire', 24);
    const { world, enemy } = scene;
    const act = holding(scene, 'heavy-attack');
    for (let i = 0; i < 120 && !enemy.isDead; i += 1) world.step(act(i));
    for (let i = 0; i < 14; i += 1) world.step([]);
    const orbs = world.peekOrbs();
    assert.equal(orbs.length, grab.orbs.rip + drop.red + drop.green + drop.blue);
    for (const a of orbs) for (const b of orbs) assert.ok(a === b || Math.hypot(a.x - b.x, a.y - b.y) >= 2.5, `${a.id} covers ${b.id}`);
  });

  it('they arrive on a curve, not on a straight line', () => {
    const { world, kratos, enemy } = setup('legionnaire', 160);
    kill(enemy);
    world.step([]);
    const orb = world.peekOrbs().filter((o) => o.type === 'red')[1];
    while (orb.ageTicks < orb.hangTicks) world.step([]);
    const [ax, ay] = [orb.x, orb.y];
    const [bx, by] = [kratos.x, kratos.y - 26];
    let bend = 0;
    while (!orb.absorbed) {
      world.step([]);
      bend = Math.max(bend, Math.abs((bx - ax) * (ay - orb.y) - (ax - orb.x) * (by - ay)) / Math.hypot(bx - ax, by - ay));
    }
    assert.ok(bend >= 6, `the path bends ${bend} px`);
  });

  it('they come one after another, so the counter climbs in steps', () => {
    const { world, kratos, enemy } = setup();
    kill(enemy);
    const steps: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      const before = kratos.redOrbs;
      world.step([]);
      if (kratos.redOrbs !== before) steps.push(kratos.redOrbs - before);
    }
    assert.deepEqual(steps, [5, 5, 5, 5]);
  });

  it('the counts collected are kept for the view, by colour', () => {
    const { world, enemy } = setup();
    assert.deepEqual(world.peekOrbsCollected(), { red: 0, green: 0, blue: 0 });
    kill(enemy);
    for (let i = 0; i < 200; i += 1) world.step([]);
    assert.deepEqual(world.peekOrbsCollected(), { red: drop.red, green: drop.green, blue: drop.blue });
    world.reset();
    assert.deepEqual(world.peekOrbsCollected(), { red: 0, green: 0, blue: 0 });
  });

  it('green heals and blue gives mana', () => {
    const { world, kratos, enemy } = setup();
    kratos.hp = 40;
    kratos.mp = 10;
    enemy.attackCooldownTicks = 9999;
    kill(enemy);
    for (let i = 0; i < 200; i += 1) world.step([]);
    assert.equal(kratos.hp, 40 + drop.green * orbCfg.greenOrbHeal);
    assert.equal(kratos.mp, 10 + drop.blue * orbCfg.blueOrbMana);
  });
});

describe('no orb is ever lost', () => {
  const all = drop.red * orbCfg.redOrbValue;

  it('an enemy that dies 800 px away still pays, within two seconds', () => {
    const scene = setup('deck', 800);
    kill(scene.enemy);
    const ledger = run(scene, 120);
    assert.equal(scene.kratos.redOrbs, all);
    assert.equal(ledger.silent, 0);
  });

  it('nor when Kratos runs away from them as fast as he can', () => {
    const scene = setup('deck', 20);
    kill(scene.enemy);
    scene.kratos.x = 700;
    scene.enemy.x = 720;
    run(scene, 150, (tick) => (tick % 24 === 0 ? ['move-left', 'dodge'] : ['move-left']));
    assert.equal(scene.kratos.redOrbs, all);
  });

  for (const [name, x, other] of [['left', 4, 60], ['right', 476, 420]] as const) {
    it(`nor at the ${name} edge of the level`, () => {
      const scene = setup();
      scene.kratos.x = other;
      scene.enemy.x = x;
      kill(scene.enemy);
      run(scene, 200);
      assert.equal(scene.kratos.redOrbs, all);
    });
  }

  it('nor while he jumps, nor while he casts', () => {
    for (const act of [(t: number): GameAction[] => (t % 20 < 4 ? ['jump'] : []), (t: number): GameAction[] => (t === 0 ? ['magic'] : [])]) {
      const scene = setup('legionnaire', 60);
      kill(scene.enemy);
      run(scene, 80, act);
      assert.equal(scene.kratos.redOrbs, all);
    }
  });

  it('a pause freezes them where they are and they go on after it', () => {
    const scene = setup('legionnaire', 100);
    const { world, kratos, enemy } = scene;
    kill(enemy);
    for (let i = 0; i < 30; i += 1) world.step([]);
    world.step(['pause']);
    const frozen = world.peekOrbs().map((orb) => ({ ...orb }));
    assert.equal(frozen.length, drop.red + drop.green + drop.blue);
    for (let i = 0; i < 100; i += 1) world.step([]);
    assert.deepEqual(world.peekOrbs(), frozen);
    world.step(['pause']);
    run(scene, 150);
    assert.equal(kratos.redOrbs, all);
  });

  it('while Kratos lies dead they wait in the air, and fly to him when he comes back at the checkpoint', () => {
    const world = new World();
    world.loadScenario('checkpoint');
    world.activateCheckpoint('chk-test');
    const kratos = world.peekEntity(PLAYER_ID) as EntityState;
    const enemy = world.spawnEnemy('legionnaire', kratos.x + 40);
    kill(enemy);
    for (let i = 0; i < 25; i += 1) world.step([]);
    kratos.hp = 0;
    kratos.isDead = true;
    for (let i = 0; i < 300; i += 1) world.step([]);
    const waiting = world.peekOrbs();
    assert.equal(waiting.length, drop.red + drop.green + drop.blue);
    for (const orb of waiting) assert.ok(Math.hypot(orb.x - enemy.x, orb.y - enemy.y) < 80, `${orb.id} waits at ${orb.x},${orb.y}`);
    world.step(['restart']);
    assert.equal(kratos.isDead, false);
    run({ world, kratos, enemy }, 150);
    assert.equal(kratos.redOrbs, all);
  });

  it('the level is not won until the orbs of the Hydra are in', () => {
    const { world, kratos } = setup('deck');
    const hydra = hydraAt('hydra-boss', 260, kratos.y, -1);
    hydra.hp = 0;
    const inside = world as unknown as { entities: EntityState[]; targets: EntityState[] };
    inside.entities.push(hydra);
    inside.targets.push(hydra);
    for (let i = 0; i < 300 && world.getFlowState() === 'playing'; i += 1) world.step([]);
    assert.equal(world.getFlowState(), 'victory');
    assert.equal(kratos.redOrbs, CONFIG.enemy.hydra.dropOrbs.red * orbCfg.redOrbValue);
    assert.equal(world.peekOrbsCollected().red, CONFIG.enemy.hydra.dropOrbs.red);
  });

  it('winning collects at once whatever is still in the air', () => {
    const { world, kratos, enemy } = setup();
    kill(enemy);
    world.step([]);
    assert.equal(kratos.redOrbs, 0);
    world.triggerVictory();
    assert.equal(kratos.redOrbs, all);
    assert.deepEqual(world.peekOrbs(), []);
  });
});

describe('the hit chain multiplies the red orbs of a death (D-49)', () => {
  for (const [hits, times] of [[0, 1], [9, 1], [10, 2], [25, 3], [50, 4]] as const) {
    it(`x${times} with ${hits} hits, red only`, () => {
      const { world, kratos, enemy } = setup('legionnaire', 60);
      (world as unknown as { impactCount: number }).impactCount = hits;
      (world as unknown as { impactResetTicks: number }).impactResetTicks = 100;
      kill(enemy);
      world.step([]);
      const count = (type: OrbState['type']): number => world.peekOrbs().filter((orb) => orb.type === type).length;
      assert.equal(count('red'), drop.red * times);
      assert.equal(count('green'), drop.green);
      assert.equal(count('blue'), drop.blue);
      assert.equal(world.getCombatStats().orbMultiplier, times);
      for (let i = 0; i < 200; i += 1) world.step([]);
      assert.equal(kratos.redOrbs, drop.red * times * orbCfg.redOrbValue);
    });
  }
});

describe('the hit chain and the green orb', () => {
  it('a green orb that heals on the tick of a blow does not hide the damage: the chain is still lost (D-49)', () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.peekEntity('player') as EntityState;
    const enemy = world.peekEntity('legionnaire-1') as EntityState;
    enemy.x = player.x + CONFIG.enemy.legionnaire.attackRange;
    enemy.aiState = 'windup';
    enemy.aiTicks = 0;
    player.maxHp = 9999;
    for (let i = 0; i < 240; i += 1) {
      (world as unknown as { registerImpacts(count: number): void }).registerImpacts(3);
      for (const orb of world.spawnOrbs(player.x, player.y - orbCfg.chestPx, 0, 4)) orb.ageTicks = orb.hangTicks;
      const hp = player.hp;
      world.step([]);
      if (player.hurtInvulTicks > 0) {
        assert.ok(player.hp >= hp, 'the orbs healed more than the blow took');
        assert.equal(world.getCombatStats().impactCount, 0);
        return;
      }
    }
    assert.fail('the legionnaire never hit');
  });
});

describe('orbs by need', () => {
  const { greenOrbHeal, blueOrbMana, needMinBlue } = CONFIG.economy.orbs;
  const kratos = (hp: number, mp: number, more: object = {}): EntityState =>
    ({ hp, maxHp: 100, mp, maxMp: 100, magicUnlocked: true, ...more }) as EntityState;

  it('fill the health first and keep a couple for the magic', () => {
    assert.deepEqual(orbsForNeed(kratos(5, 0), [], 6), { green: 6 - needMinBlue, blue: needMinBlue });
    assert.deepEqual(orbsForNeed(kratos(5, 100), [], 6), { green: 6, blue: 0 });
  });

  it('turn to the magic when that is what he is short of', () => {
    assert.deepEqual(orbsForNeed(kratos(100 - greenOrbHeal, 0), [], 6), { green: 1, blue: 5 });
    assert.deepEqual(orbsForNeed(kratos(100, 100 - blueOrbMana), [], 6), { green: 0, blue: 1 });
    assert.deepEqual(orbsForNeed(kratos(100, 100), [], 6), { green: 0, blue: 0 });
  });

  it('are never blue before the altar, and count the ones already on their way', () => {
    assert.deepEqual(orbsForNeed(kratos(5, 0, { magicUnlocked: false }), [], 6), { green: 6, blue: 0 });
    const flying = burstOrbs(0, 0, { red: 0, green: 1, blue: 0 }, 0);
    assert.deepEqual(orbsForNeed(kratos(100 - greenOrbHeal * 2, 100), flying, 6), { green: 1, blue: 0 });
  });
});
