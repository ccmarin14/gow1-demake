import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import KRATOS from '../src/assets/kratos-anchors.json' with { type: 'json' };
import { GRAB_KEYS, HYDRA_FRAME_KEYS } from '../src/assets/manifest';
import { CONFIG } from '../src/config';
import { hydraStage, posedOnHydra, type HydraStage } from '../src/scene/hydraStage';
import { damageEnemy } from '../src/sim/damage';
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
      if (move === 'plunge') assert.ok(y < hydra.homeY! - 30);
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
    assert.equal(half[CONFIG.enemy.hydra.returnTicks], null);
    const dead = play(true).after;
    assert.equal(dead.at(-1)?.head.key, 'hydra-dead');
    assert.ok(dead.at(-1)!.head.x - dead[0]!.head.x > 200);
    assert.ok(dead.every((stage, i) => i === 0 || stage!.head.x >= dead[i - 1]!.head.x - 1));
  });

  it('is not there while she fights', () => {
    const world = new World();
    world.loadScenario('hydra');
    assert.equal(hydraStage(world.peekEntity('player')!, world.getHydra()), null);
  });
});
