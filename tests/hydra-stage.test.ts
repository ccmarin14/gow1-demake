import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import HEADS from '../src/assets/hydra-anchors.json' with { type: 'json' };
import KRATOS from '../src/assets/kratos-anchors.json' with { type: 'json' };
import MANIFEST from '../grids/hydra/manifest.json' with { type: 'json' };
import { GRAB_KEYS, HYDRA_CANVAS, HYDRA_FRAME_KEYS } from '../src/assets/manifest';
import { CONFIG } from '../src/config';
import { hydraStage, posedOnHydra, type HydraStage } from '../src/scene/hydraStage';
import { damageEnemy } from '../src/sim/damage';
import { risingHydra, stepHydra } from '../src/sim/hydra';
import { kratosGrabFrameKey } from '../src/sim/kratosPose';
import type { EntityState } from '../src/sim/types';
import { World } from '../src/sim/world';

const { finisher } = CONFIG.enemy.hydra;
interface Seen { move: string; tick: number; frame: string | null; stage: HydraStage; x: number; y: number }

/** Plays a finisher answering every button, from `offset` px of her head, and returns what is drawn on each tick. */
function play(last: boolean, offset = -50): { seen: Seen[]; after: (HydraStage | null)[]; world: World; hydra: EntityState } {
  const world = new World();
  world.loadScenario('hydra');
  const kratos = world.peekEntity('player') as EntityState;
  const hydra = world.getHydra() as EntityState;
  if (last) Object.assign(hydra, { fury: true, hpFloor: 1 });
  damageEnemy(hydra, 9999, 0);
  for (let i = 0; i < 17; i += 1) world.step([]);
  kratos.x = hydra.x + offset;
  world.step(['grab']);
  const seen: Seen[] = [];
  while (kratos.grabPhase === 'hydra' && seen.length < 500) {
    const stage = hydraStage(kratos, hydra)!;
    const { x, y } = posedOnHydra(kratos, stage);
    seen.push({ move: kratos.finisherMove!, tick: kratos.grabTicks, frame: kratosGrabFrameKey(kratos), stage, x, y });
    const prompt = world.peekFinisherPrompt();
    // each button is left waiting for a while, as whoever plays does
    world.step(prompt?.kind === 'press' && prompt.maxTicks - prompt.ticksLeft > 8 ? [prompt.action] : []);
  }
  const after = Array.from({ length: 90 }, () => {
    const stage = hydraStage(kratos, hydra, true);
    world.step([]);
    return stage;
  });
  return { seen, after, world, hydra };
}

describe('the finisher of the Hydra on screen', () => {
  for (const last of [false, true]) {
    for (const offset of [-70, 60]) {
      it(`${last ? 'the last one' : 'the first one'} from ${offset} px: Kratos goes from one place to the next without a jump cut`, () => {
        const { seen } = play(last, offset);
        for (let i = 1; i < seen.length; i += 1) {
          const step = Math.hypot(seen[i].x - seen[i - 1].x, seen[i].y - seen[i - 1].y);
          // her head throws him up when she is hurt: that is a jolt of one drawing to the next
          const jolt = seen[i].stage.head.key !== seen[i - 1].stage.head.key;
          assert.ok(step <= (jolt ? 26 : 14), `${seen[i].move} ${seen[i].tick}: ${step.toFixed(1)} px`);
        }
      });
    }
  }

  it('every drawing it names is loaded', () => {
    for (const { frame, stage } of [...play(false).seen, ...play(true).seen]) {
      assert.ok(HYDRA_FRAME_KEYS.includes(stage.head.key));
      if (frame?.startsWith('kratos-hydra')) assert.ok(GRAB_KEYS.includes(frame), frame);
    }
  });

  it('he is on her head for the blade and on the deck for the chain', () => {
    const { seen, hydra } = play(true);
    for (const { move, tick, y } of seen) {
      if (move === 'plunge') assert.ok(y < hydra.homeY! - 24);
      if (move === 'heave' && tick >= 12) assert.equal(y, hydra.homeY);
      if (move === 'nail' || move === 'call') assert.equal(y, hydra.homeY);
    }
  });

  it('the hands are on the blade as it goes in, and the chain goes from him to it until the end', () => {
    const { seen } = play(true);
    const blow = seen.find(({ move, tick }) => move === 'plunge' && tick === finisher.moves.plunge.impact)!;
    const [hx, hy] = (KRATOS as unknown as Record<string, { hand: number[] }>)[blow.frame!].hand;
    const hand = [blow.x + hx - 32, blow.y + hy - 56];
    assert.ok(Math.hypot(blow.stage.blades[0].x - hand[0], blow.stage.blades[0].y - hand[1]) <= 9);
    for (const { move, tick, stage, x } of seen) {
      if (!['heave', 'nail', 'call'].includes(move)) continue;
      assert.ok(stage.chain, `${move} ${tick}`);
      assert.ok(Math.abs(stage.chain.from[0] - x) <= 20, `${move} ${tick}: the chain starts ${stage.chain.from[0] - x} px from him`);
      assert.ok(Math.hypot(stage.chain.to[0] - stage.blades[0].x, stage.chain.to[1] - stage.blades[0].y) <= 8);
    }
  });

  it('the blade stays in the same wound however her head turns, and he holds it by the hilt', () => {
    const wounds = HEADS as unknown as Record<string, { wound: number[] }>;
    for (const last of [false, true]) {
      for (const { move, tick, frame, stage, x, y } of play(last).seen) {
        const [blade] = stage.blades;
        if (blade?.sunk === undefined) continue;
        const { key, x: hx, y: hy } = stage.head;
        const rad = (blade.deg * Math.PI) / 180;
        const point = [blade.x + Math.cos(rad) * (7 - blade.sunk), blade.y + Math.sin(rad) * (7 - blade.sunk)];
        assert.ok(Math.hypot(point[0] - hx - wounds[key].wound[0], point[1] - hy - wounds[key].wound[1]) < 0.01, `${move} ${tick}`);
        if (frame !== 'kratos-hydra-plunge') continue;
        const { hand, farHand } = (KRATOS as unknown as Record<string, { hand: number[]; farHand: number[] }>)[frame];
        const hilt = [blade.x - Math.cos(rad) * 7, blade.y - Math.sin(rad) * 7];
        assert.ok(Math.hypot(x + (hand[0] + farHand[0]) / 2 - 32 - hilt[0], y + (hand[1] + farHand[1]) / 2 - 56 - hilt[1]) <= 1, `${move} ${tick}`);
      }
    }
  });

  it('never shows more than two blades, and the lightning falls on the one in her skull', () => {
    for (const last of [false, true]) {
      const { seen } = play(last);
      for (const { stage } of seen) assert.equal(stage.blades.length, stage.bladesOff);
      const bolts = seen.filter(({ stage }) => stage.bolt?.age === 0);
      assert.equal(bolts.length > 0, last);
      for (const { stage } of bolts) assert.deepEqual(stage.bolt!.at, stage.chain!.to);
    }
  });

  it('half way she rears up and the fight goes on; dead, she slides over the edge', () => {
    const half = play(false).after;
    assert.equal(half[0]?.head.key, 'hydra-rear');
    assert.ok(half[CONFIG.enemy.hydra.returnTicks]?.fighting);
    const dead = play(true).after;
    assert.equal(dead.at(-1)?.head.key, 'hydra-dead');
    assert.ok(dead.at(-1)!.head.x - dead[0]!.head.x > 200);
    assert.ok(dead.every((stage, i) => i === 0 || stage!.head.x >= dead[i - 1]!.head.x - 1));
  });

  it('is empty without her', () => {
    assert.equal(hydraStage(undefined, undefined), null);
  });
});

describe('the Hydra on screen as she fights', () => {
  const SIZES = new Map(MANIFEST.frames.map((f) => [f.png, (f as { size?: { w: number } }).size?.w ?? MANIFEST.frame_size.w]));

  /** A whole round of attacks in the level, with Kratos standing at `x`, and what is drawn on each tick. */
  function fight(x: number, fury: boolean): { state: string; attack: number; tick: number; stage: HydraStage; deck: number }[] {
    const hydra = risingHydra('hydra-boss', 1400, CONFIG.map.level1.groundY);
    if (fury) Object.assign(hydra, { fury, hp: 100, hpFloor: 1 });
    const world = new World();
    world.loadScenario('hydra');
    const standing = { ...(world.peekEntity('player') as EntityState), x, y: CONFIG.map.level1.groundY };
    const seen = [];
    for (let i = 0; i < 900; i += 1) {
      const kratos = { ...standing };
      seen.push({ state: hydra.aiState, attack: hydra.attackChain, tick: hydra.aiTicks, stage: hydraStage(kratos, hydra)!, deck: hydra.homeY! });
      stepHydra(hydra, kratos, 1 / 60);
    }
    return seen;
  }

  it('each state has its drawing, and all of them are loaded', () => {
    const seen = [...fight(1100, false), ...fight(1350, true)];
    const drawn = new Set(seen.map(({ stage }) => stage.head.key));
    for (const name of ['rise', 'idle', 'idle-b', 'warn-bite', 'bite', 'coil', 'spent', 'warn-slam', 'slam', 'stuck', 'warn-sweep', 'sweep']) assert.ok(drawn.has(`hydra-${name}`), name);
    for (const key of drawn) assert.ok(HYDRA_FRAME_KEYS.includes(key), key);
    const { hydra } = play(false);
    for (const [aiState, key] of [['hydra_idle', 'hydra-hurt'], ['hydra_spent', 'hydra-hurt-low'], ['hydra_dazed', 'hydra-hurt-low'], ['hydra_stuck', 'hydra-stuck']] as const) {
      assert.equal(hydraStage(undefined, { ...hydra, aiState, hitstunTicks: 5 })!.head.key, key);
    }
    assert.equal(hydraStage(undefined, { ...hydra, aiState: 'hydra_dazed', hitstunTicks: 0 })!.head.key, 'hydra-dazed');
  });

  it('the warning she draws is that of the blow that comes, with a spark in her eye only then', () => {
    const seen = fight(1200, true);
    for (let i = 1; i < seen.length; i += 1) {
      const [before, now] = [seen[i - 1], seen[i]];
      if (before.state === 'hydra_roar' && now.state !== 'hydra_roar') assert.equal(before.stage.head.key, `hydra-warn-${now.state.replace('hydra_', '')}`);
      assert.equal(now.stage.glint !== null, now.state === 'hydra_roar' || now.state === 'hydra_coil', now.state);
    }
  });

  it('wherever she is her neck reaches the edge of the ship, and she never sinks into the deck', () => {
    for (const x of [1080, 1200, 1350]) {
      for (const { state, stage, deck } of fight(x, true)) {
        const { head } = stage;
        assert.ok(head.x + SIZES.get(head.key)! - HYDRA_CANVAS.feetX >= CONFIG.map.level1.width, `${state} at ${head.x}`);
        if (state !== 'hydra_rise') assert.ok(head.y <= deck, state);
      }
    }
  });

  it('she lies where the blow lands: the slam ends on the deck and the sweep runs along it', () => {
    for (const { state, tick, stage, deck } of fight(1200, false)) {
      if (state === 'hydra_stuck') assert.equal(stage.head.y, deck);
      if (state === 'hydra_sweep' && tick > 0) assert.equal(stage.head.y, deck);
    }
  });
});
