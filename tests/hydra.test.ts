import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { damageEnemy } from '../src/sim/damage';
import { Simulation } from '../src/sim/engine';
import { enterHydra } from '../src/sim/hydra';
import { FINISHER_BUTTONS, finisherOrder } from '../src/sim/hydraFinisher';
import { kratosFrameKey } from '../src/sim/kratosPose';
import { ownsMagic } from '../src/sim/magic';
import { bodyAnchors, bodyOf, BOTTOM } from '../src/sim/hydraBody';
import { attackOf } from '../src/sim/hydraTracks';
import type { EntityState, GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

const cfg = CONFIG.enemy.hydra;
const third = cfg.maxHp / 3;

function fight(world = new World()): { world: World; kratos: EntityState; hydra: EntityState } {
  world.loadScenario('hydra');
  const kratos = world.peekEntity('player') as EntityState;
  const hydra = world.getHydra() as EntityState;
  return { world, kratos, hydra };
}

/** Nothing of her is drawn, and nothing can reach her. */
const outOfSight = (hydra: Readonly<EntityState>): boolean =>
  bodyAnchors(bodyOf(hydra).now).nose[1] - 10 > BOTTOM && hydra.y - cfg.body.halfHeight * 2 > hydra.homeY! - 12;

/** Where her teeth are. */
const mouthOf = (hydra: Readonly<EntityState>): number => hydra.homeX! + bodyAnchors(bodyOf(hydra).now).mouth[0];

function run(world: World, ticks: number, actions: readonly GameAction[] = []): void {
  for (let i = 0; i < ticks; i += 1) world.step(actions);
}

/** Runs until she is in `state`; what Kratos holds meanwhile is `actions`. */
function until(world: World, hydra: EntityState, state: EntityState['aiState'], actions: readonly GameAction[] = [], most = 600): number {
  for (let i = 0; i < most; i += 1) {
    if (hydra.aiState === state) return i;
    world.step(actions);
  }
  return assert.fail(`never in ${state}, still ${hydra.aiState}`);
}

/** The next attack is the `chain`th: 0 and 1 are one bite, 2 is two of them. */
function warns(hydra: EntityState, chain: number): void {
  hydra.attackChain = chain;
  enterHydra(hydra, 'hydra_roar');
}

/** Down with half of her health, or with none, and Kratos at arm's length. */
function weaken(world: World, kratos: EntityState, hydra: EntityState, last = false): void {
  if (last) Object.assign(hydra, { fury: true, hpFloor: 1 });
  damageEnemy(hydra, 9999, 0);
  until(world, hydra, 'hydra_stagger');
  kratos.x = hydra.homeX! - cfg.finisher.fallPx - 50;
  run(world, cfg.fallTicks);
}

const asked = (world: World): GameAction | null => {
  const prompt = world.peekFinisherPrompt();
  return prompt?.kind === 'press' ? prompt.action : null;
};

function untilAsked(world: World): GameAction {
  for (let i = 0; i < 160; i += 1) {
    const action = asked(world);
    if (action) return action;
    world.step([]);
  }
  return assert.fail('no button asked for');
}

/** Circle on her head and then the first `count` buttons, all of them right. */
function answer(world: World, count: number): GameAction[] {
  world.step(['grab']);
  const buttons: GameAction[] = [];
  for (let i = 0; i < count; i += 1) {
    const action = untilAsked(world);
    buttons.push(action);
    world.step([action]);
    world.step([]);
  }
  return buttons;
}

describe('the bite', () => {
  it('is announced for 0.7 s, drawn back, and takes health from whoever stays there', () => {
    const { world, kratos, hydra } = fight();
    warns(hydra, 0);
    run(world, 41);
    assert.equal(hydra.aiState, 'hydra_roar');
    assert.ok(hydra.x > hydra.homeX!);
    world.step([]);
    assert.equal(hydra.aiState, 'hydra_bite');
    const { x } = kratos;
    for (let i = 0; i < 20 && kratos.hp === kratos.maxHp; i += 1) world.step([]);
    assert.equal(kratos.hp, kratos.maxHp - cfg.bite.damage);
    assert.ok(Math.abs(mouthOf(hydra) - x) <= 24, 'her teeth close on him');
  });

  it('takes nothing from a raised guard or from a roll', () => {
    const guarded = fight();
    warns(guarded.hydra, 0);
    until(guarded.world, guarded.hydra, 'hydra_spent', ['guard']);
    assert.equal(guarded.kratos.hp, guarded.kratos.maxHp);
    assert.equal(guarded.kratos.legionnaireBlocks, 1, 'and the guard is felt');

    const rolled = fight();
    warns(rolled.hydra, 0);
    until(rolled.world, rolled.hydra, 'hydra_bite');
    run(rolled.world, 9);
    rolled.world.step(['dodge-back']);
    until(rolled.world, rolled.hydra, 'hydra_spent');
    assert.equal(rolled.kratos.hp, rolled.kratos.maxHp);
  });

  it('turned away with R1 leaves her dazed for longer than a bite in the air', () => {
    const { world, kratos, hydra } = fight();
    warns(hydra, 0);
    until(world, hydra, 'hydra_bite');
    run(world, 12);
    world.step(['counter']);
    until(world, hydra, 'hydra_dazed');
    assert.equal(kratos.hp, kratos.maxHp);
    assert.equal(kratos.parryContacts, 1);
    assert.equal(until(world, hydra, 'hydra_back'), cfg.dazedTicks);
    assert.ok(cfg.dazedTicks > cfg.spentTicks * 2);
  });

  it('comes down on him in an arc: up and over first, and never straight', () => {
    const { world, hydra } = fight();
    warns(hydra, 0);
    until(world, hydra, 'hydra_bite');
    const from = bodyAnchors(bodyOf(hydra).now).mouth;
    const path: (readonly [number, number])[] = [];
    while (hydra.aiState === 'hydra_bite') {
      path.push(bodyAnchors(bodyOf(hydra).now).mouth);
      world.step([]);
    }
    const to = path.at(-1)!;
    const above = path.map(([x, y]) => from[1] + ((to[1] - from[1]) * (x - from[0])) / (to[0] - from[0]) - y);
    assert.ok(Math.max(...above) >= 30, `${Math.max(...above).toFixed(0)} px over the straight line`);
    assert.ok(to[1] > Math.min(...path.map(([, y]) => y)) + 60, 'and down');
  });
});

describe('the double bite', () => {
  /** The first bite of the two, from its warning to its end. */
  function first(world: World, kratos: EntityState, hydra: EntityState): void {
    warns(hydra, 2);
    until(world, hydra, 'hydra_pass');
    const { x } = kratos;
    let past = Infinity;
    while (hydra.aiState === 'hydra_pass') {
      world.step([]);
      past = Math.min(past, mouthOf(hydra) - x);
    }
    assert.ok(past < -15, `she goes past him: ${past.toFixed(0)}`);
    assert.equal(hydra.aiState, 'hydra_coil');
  }

  it('goes past over whoever stands on the deck, and comes back at him from the front', () => {
    const { world, kratos, hydra } = fight();
    first(world, kratos, hydra);
    assert.equal(kratos.hp, kratos.maxHp);
    assert.equal(until(world, hydra, 'hydra_gulp'), cfg.coilTicks);
    let gape = 0;
    while (hydra.aiState === 'hydra_gulp') {
      world.step([]);
      gape = Math.max(gape, bodyOf(hydra).now.v[3]);
    }
    assert.equal(kratos.hp, kratos.maxHp - cfg.gulp.damage);
    assert.ok(gape >= 1.7, `her mouth as wide as it goes: ${gape}`);
  });

  it('the first one meets whoever jumps into it', () => {
    const { world, kratos, hydra } = fight();
    warns(hydra, 2);
    until(world, hydra, 'hydra_pass');
    Object.assign(kratos, { y: hydra.homeY! - 60, vy: 0, grounded: false });
    until(world, hydra, 'hydra_coil');
    assert.equal(kratos.hp, kratos.maxHp - cfg.pass.damage);
  });

  it('takes nothing from a raised guard, nor from who rolls away from the second one', () => {
    const guarded = fight();
    warns(guarded.hydra, 2);
    until(guarded.world, guarded.hydra, 'hydra_spent', ['guard']);
    assert.equal(guarded.kratos.hp, guarded.kratos.maxHp);
    assert.equal(guarded.kratos.legionnaireBlocks, 1);

    const rolled = fight();
    warns(rolled.hydra, 2);
    until(rolled.world, rolled.hydra, 'hydra_gulp');
    run(rolled.world, 2);
    rolled.world.step(['dodge-back']);
    until(rolled.world, rolled.hydra, 'hydra_spent');
    assert.equal(rolled.kratos.hp, rolled.kratos.maxHp);
  });

  it('leaves her spent for longer than one bite, within reach of the blades', () => {
    const { world, kratos, hydra } = fight();
    warns(hydra, 2);
    until(world, hydra, 'hydra_spent', ['guard']);
    kratos.x = hydra.x - 45;
    kratos.facing = 1;
    const { hp } = hydra;
    world.step([]);
    world.step(['light-attack']);
    let spent = 0;
    while (hydra.aiState === 'hydra_spent') {
      spent = hydra.aiTicks;
      world.step([]);
    }
    assert.equal(spent + 1, cfg.doubleSpentTicks);
    assert.ok(hydra.hp < hp);
    assert.ok(cfg.doubleSpentTicks > cfg.spentTicks * 1.5);
  });
});

describe('the rhythm of the first head', () => {
  it('all she does is bite: once, once and twice; furious, one after the other', () => {
    for (const [fury, order] of [[false, 'bite bite double bite bite double'], [true, 'bite double bite double bite double']] as const) {
      const { world, kratos, hydra } = fight();
      hydra.fury = fury;
      const seen: string[] = [];
      const blows = new Set<string>();
      let last = '';
      while (seen.length < 6 || hydra.aiState !== 'hydra_back') {
        kratos.hp = kratos.maxHp;
        world.step([]);
        const { aiState } = hydra;
        if (aiState === last) continue;
        last = aiState;
        if (aiState === 'hydra_roar') seen.push(attackOf(hydra));
        else blows.add(aiState);
      }
      assert.equal(seen.join(' '), order);
      assert.deepEqual([...blows].sort(), ['hydra_back', 'hydra_bite', 'hydra_coil', 'hydra_gulp', 'hydra_idle', 'hydra_pass', 'hydra_spent']);
    }
  });

  it('a blow comes round every 4 to 6 s, and half of that she is within reach of the blades', () => {
    const { world, kratos, hydra } = fight();
    until(world, hydra, 'hydra_back');
    for (const attack of ['bite', 'double', 'bite']) {
      until(world, hydra, 'hydra_idle');
      assert.equal(attackOf(hydra), attack);
      let [ticks, open] = [0, 0];
      for (; ticks < 400 && (ticks === 0 || hydra.aiState !== 'hydra_back'); ticks += 1) {
        kratos.hp = kratos.maxHp;
        if (['hydra_idle', 'hydra_spent'].includes(hydra.aiState)) open += 1;
        world.step([]);
      }
      ticks += cfg.backTicks;
      assert.ok(ticks >= 240 && ticks <= 360, `${attack}: ${ticks}`);
      assert.ok(open >= ticks / 2, `${attack}: ${open} of ${ticks}`);
    }
  });

  it('does not reach the corner he comes in by', () => {
    for (const chain of [0, 2]) {
      const { world, kratos, hydra } = fight();
      kratos.x = hydra.homeX! - 210;
      warns(hydra, chain);
      until(world, hydra, 'hydra_back');
      assert.equal(kratos.hp, kratos.maxHp);
    }
  });

  it('her face takes a combo as she waits', () => {
    const { world, kratos, hydra } = fight();
    enterHydra(hydra, 'hydra_idle');
    kratos.x = hydra.homeX! - 66;
    kratos.facing = 1;
    for (let i = 0; i < 60; i += 1) world.step(i % 6 === 0 ? ['light-attack'] : []);
    assert.ok(hydra.hp <= cfg.maxHp - 20, `${hydra.hp}`);
  });
});

describe('her health', () => {
  it('no blow takes her past half, nor kills her: she collapses and waits for Circle', () => {
    const { world, kratos, hydra } = fight();
    assert.equal(damageEnemy(hydra, 9999, 0), false);
    assert.equal(hydra.hp, cfg.maxHp / 2);
    world.step([]);
    assert.equal(hydra.aiState, 'hydra_stagger');
    run(world, cfg.finisher.openTick);
    assert.equal(world.peekFinisherPrompt()?.kind, 'open');
    damageEnemy(hydra, 50, 0);
    assert.equal(hydra.hp, cfg.maxHp / 2);

    Object.assign(hydra, { fury: true, hpFloor: 1 });
    assert.equal(damageEnemy(hydra, 9999, 0), false);
    assert.equal(hydra.isDead, false);
    assert.equal(kratos.isDead, false);
  });

  it('comes back by a third when nobody presses Circle in 4 s', () => {
    const { world, hydra } = fight();
    damageEnemy(hydra, 9999, 0);
    world.step([]);
    assert.equal(1 + until(world, hydra, 'hydra_loose'), 240);
    assert.equal(hydra.hp, cfg.maxHp / 2 + third);
  });
});

describe('the finisher', () => {
  it('at half her health asks for two buttons, hurts her and makes her furious', () => {
    const { world, kratos, hydra } = fight();
    weaken(world, kratos, hydra);
    answer(world, 2);
    run(world, 130);
    assert.equal(hydra.fury, true);
    assert.equal(hydra.hp, cfg.maxHp / 2 - 2 * cfg.finisher.woundDamage);
    assert.equal(kratos.hp, kratos.maxHp);
    assert.equal(kratos.grabPhase, 'none');
    assert.equal(asked(world), null);
  });

  for (const last of [false, true]) {
    const moves = last ? cfg.finisher.last : cfg.finisher.half;
    it(`${last ? 'to kill her' : 'half way'} does ${moves.join(', ')} whatever the buttons are, and she feels each one once`, () => {
      const orders = new Set<string>();
      for (let seed = 0; seed < 6; seed += 1) {
        const { world, kratos, hydra } = fight();
        run(world, seed);
        weaken(world, kratos, hydra, last);
        world.step(['grab']);
        const seen: string[] = [];
        const felt: string[] = [];
        const order: GameAction[] = [];
        for (let i = 0; i < 700 && (kratos.grabPhase === 'hydra' || i === 0); i += 1) {
          const action = asked(world);
          if (action) order.push(action);
          world.step(action ? [action] : []);
          const event = world.consumeFinisherEvent();
          if (event && !['right', 'leap', 'pull'].includes(event)) felt.push(event);
          if (kratos.finisherMove && seen.at(-1) !== kratos.finisherMove) seen.push(kratos.finisherMove);
        }
        assert.deepEqual(seen, ['leap', ...moves]);
        assert.deepEqual(felt, [...moves]);
        orders.add(order.join());
      }
      assert.ok(orders.size > 1);
    });
  }

  it('gives him health first and some magic as the blade comes out of her, and nothing he does not need', () => {
    const { world, kratos, hydra } = fight();
    weaken(world, kratos, hydra);
    Object.assign(kratos, { hp: 30, mp: 20 });
    answer(world, 2);
    run(world, 150, ['guard']);
    assert.deepEqual(world.peekOrbsCollected(), { red: 0, green: 4, blue: 2 });

    const whole = fight();
    weaken(whole.world, whole.kratos, whole.hydra);
    answer(whole.world, 2);
    run(whole.world, 100);
    assert.deepEqual([whole.world.peekOrbs().length, whole.world.peekOrbsCollected()], [0, { red: 0, green: 0, blue: 0 }]);
  });

  it('at the end asks for the four buttons, and only the fourth kills her', () => {
    const { world, kratos, hydra } = fight();
    weaken(world, kratos, hydra, true);
    const three = answer(world, 3);
    run(world, 10);
    assert.equal(hydra.isDead, false);
    const fourth = untilAsked(world);
    assert.deepEqual([...three, fourth].sort(), [...FINISHER_BUTTONS].sort());
    world.step([fourth]);
    run(world, 30);
    assert.equal(hydra.isDead, false, 'not before the lightning');
    run(world, 30);
    assert.equal(hydra.isDead, true);
    assert.equal(hydra.aiState, 'hydra_defeat');
    assert.equal(world.getCombatStats().totalKills, 1);
    run(world, 200);
    assert.ok(outOfSight(hydra), 'she goes back to the sea');
  });

  for (const how of ['a wrong button', 'no button'] as const) {
    it(`with ${how} throws him off, takes 16 of his health and gives her a third of hers`, () => {
      const { world, kratos, hydra } = fight();
      weaken(world, kratos, hydra);
      const { hp } = hydra;
      const right = answer(world, 0).length === 0 ? untilAsked(world) : 'jump';
      if (how === 'a wrong button') world.step([FINISHER_BUTTONS.find((button) => button !== right)!]);
      else for (let i = 0; i < 60 && asked(world); i += 1) world.step([]);
      assert.equal(kratos.hp, kratos.maxHp - 16);
      assert.equal(hydra.hp, hp + third);
      assert.equal(kratos.grabPhase, 'none');
      assert.equal(kratos.grounded, false);
      assert.ok(kratos.vx < 0);
      assert.equal(kratosFrameKey(kratos, { strike: null, openingChest: false }), 'kratos-hydra-reel', 'thrown, not standing in the air');
      assert.equal(hydra.fury, undefined);
      world.step([]);
      assert.notEqual(hydra.aiState, 'hydra_stagger', 'she fights on');
    });
  }

  it('kills him when he has less than that left', () => {
    const { world, kratos, hydra } = fight();
    weaken(world, kratos, hydra);
    kratos.hp = 10;
    world.step(['grab']);
    untilAsked(world);
    run(world, 60);
    assert.equal(kratos.isDead, true);
    assert.equal(hydra.isDead, false);
  });

  it('starts from the middle of a combo, and not from afar', () => {
    const { world, kratos, hydra } = fight();
    weaken(world, kratos, hydra);
    kratos.facing = 1;
    world.step(['light-attack']);
    world.step([]);
    world.step(['grab']);
    run(world, 20);
    assert.equal(hydra.aiState, 'hydra_held');

    const far = fight();
    weaken(far.world, far.kratos, far.hydra);
    far.kratos.x = 100;
    far.world.step(['grab']);
    run(far.world, 20);
    assert.equal(far.hydra.aiState, 'hydra_stagger');
  });

  it('changes the order in each attempt and never opens with the same button twice running', () => {
    let before: GameAction[] | undefined;
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed += 1) {
      const order = finisherOrder(seed, before);
      assert.deepEqual([...order].sort(), [...FINISHER_BUTTONS].sort());
      if (before) assert.notEqual(order[0], before[0]);
      seen.add(order.join());
      before = order;
    }
    assert.ok(seen.size > 12, `${seen.size}`);
  });

  it('gives 1 s of real time for the first button and 0.7 s for the last, with the game slower', () => {
    const simulation = new Simulation();
    const { world, kratos, hydra } = fight(simulation.world);
    weaken(world, kratos, hydra, true);
    world.step(['grab']);
    const waits: number[] = [];
    for (let step = 0; step < 4; step += 1) {
      const action = untilAsked(world);
      let frames = 0;
      while (asked(world) && frames < 200) {
        simulation.advance(1000 / 60);
        frames += 1;
      }
      waits.push(frames / 60);
      assert.equal(kratos.hp, kratos.maxHp - 16);
      // back to where he was, with that button answered
      if (step === 3) break;
      kratos.hp = kratos.maxHp;
      Object.assign(hydra, { hp: 1 });
      enterHydra(hydra, 'hydra_stagger');
      Object.assign(kratos, { x: hydra.homeX! - cfg.finisher.fallPx - 50, y: hydra.homeY, vx: 0, vy: 0, grounded: true, hitstunTicks: 0, hurtInvulTicks: 0 });
      run(world, cfg.fallTicks);
      answer(world, step + 1);
      assert.ok(action);
    }
    [1, 0.9, 0.8, 0.7].forEach((seconds, i) => assert.ok(Math.abs(waits[i] - seconds) <= 0.05, `button ${i + 1}: ${waits[i]}`));
  });

  it('hears a tap shorter than a tick of the slow game', () => {
    const simulation = new Simulation();
    const { world, kratos, hydra } = fight(simulation.world);
    weaken(world, kratos, hydra);
    world.step(['grab']);
    const action = untilAsked(world);
    simulation.advance(1000 / 60, [action]);
    for (let i = 0; i < 6; i += 1) simulation.advance(1000 / 60);
    assert.equal(kratos.hp, kratos.maxHp);
    assert.equal(asked(world), null);
  });
});

describe('the boss of the hordes', () => {
  const block = CONFIG.map.level1.blocks.at(-1)!;

  /** Kratos in the last block, with its three waves already won. */
  function lastBlock(): { world: World; kratos: () => EntityState } {
    const world = new World();
    world.loadScenario('level1');
    const inside = world as unknown as { blockIndex: number; arenaManager: unknown; blockArenas: unknown[] };
    inside.blockIndex = CONFIG.map.level1.blocks.length - 1;
    inside.arenaManager = inside.blockArenas[inside.blockIndex];
    const kratos = (): EntityState => world.peekEntity('player') as EntityState;
    kratos().x = block.triggerX - 4;
    run(world, 6, ['move-right']);
    return { world, kratos };
  }

  function winWaves(world: World, kratos: () => EntityState): void {
    for (let i = 0; i < 2400 && !world.getHydra(); i += 1) {
      kratos().hp = kratos().maxHp;
      for (const target of world.peekTargets() as EntityState[]) if (!target.isDead) damageEnemy(target, 999, 0);
      world.step([]);
    }
  }

  it('comes out of the sea after the last wave, with the seal still closed', () => {
    const { world, kratos } = lastBlock();
    winWaves(world, kratos);
    const hydra = world.getHydra()!;
    assert.ok(hydra);
    assert.equal(world.peekWave()?.waveIndex, 2);
    assert.ok(outOfSight(hydra), 'from below the deck');
    run(world, cfg.riseTicks);
    assert.ok(Math.abs(hydra.x - hydra.homeX!) < 6);
    run(world, 200);
    assert.equal(world.getFlowState(), 'playing');
    assert.equal(world.peekArena()?.active, true);
  });

  it('is what wins the level when she falls', () => {
    const { world, kratos } = lastBlock();
    winWaves(world, kratos);
    const hydra = world.getHydra() as EntityState;
    run(world, cfg.riseTicks);
    kratos().hp = kratos().maxHp;
    weaken(world, kratos(), hydra, true);
    answer(world, 4);
    for (let i = 0; i < 600 && world.getFlowState() === 'playing'; i += 1) world.step([]);
    assert.equal(hydra.isDead, true);
    assert.equal(world.getFlowState(), 'victory');
  });

  it('if she kills him the whole game starts over: from the bow, with nothing he had won', () => {
    const { world, kratos } = lastBlock();
    winWaves(world, kratos);
    Object.assign(kratos(), { hp: 0, isDead: true, redOrbs: 90 });
    run(world, 5);
    assert.equal(world.getActiveCheckpoint(), undefined, 'the death screen offers no way back to her');
    world.step(['restart']);
    assert.equal(world.getHydra(), undefined);
    assert.equal(world.getFlowState(), 'playing');
    const fresh = new World().peekEntity('player')!;
    assert.deepEqual([kratos().x, kratos().hp, kratos().redOrbs, ownsMagic(kratos())], [fresh.x, fresh.maxHp, 0, false]);
    assert.deepEqual(world.peekSeals().map(({ phase }) => phase), new World().peekSeals().map(({ phase }) => phase));
  });

  it('a block started over from the pause has its hordes again before her', () => {
    const { world, kratos } = lastBlock();
    winWaves(world, kratos);
    assert.equal(world.respawnAtCheckpoint(), true);
    kratos().x = block.triggerX - 4;
    run(world, 6, ['move-right']);
    run(world, 130);
    assert.equal(world.getHydra(), undefined);
    assert.ok(world.peekTargets().length > 0);
  });

  it('stops Kratos before her neck', () => {
    const { world, kratos, hydra } = fight();
    run(world, 55, ['move-right']);
    assert.ok(kratos.x <= hydra.homeX! - cfg.keepOutPx, `${kratos.x}`);
  });

  it('fights the same way every time', () => {
    const play = (): string => {
      const { world } = fight();
      run(world, 300, ['move-right']);
      run(world, 300, ['guard']);
      return world.snapshot().checksum;
    };
    assert.equal(play(), play());
  });
});
