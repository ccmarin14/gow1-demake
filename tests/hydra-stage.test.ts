import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import KRATOS from '../src/assets/kratos-anchors.json' with { type: 'json' };
import MOTION from '../src/sim/hydra-motion.json' with { type: 'json' };
import { GRAB_KEYS } from '../src/assets/manifest';
import { CONFIG } from '../src/config';
import { FinisherZoom, type FinisherView } from '../src/scene/finisherCamera';
import { hydraStage, posedOnHydra, type HydraStage } from '../src/scene/hydraStage';
import { damageEnemy } from '../src/sim/damage';
import { risingHydra, stepHydra } from '../src/sim/hydra';
import { hydraAnchors } from '../src/sim/hydraPose';
import { kratosGrabFrameKey } from '../src/sim/kratosPose';
import type { EntityState } from '../src/sim/types';
import { World } from '../src/sim/world';

const { finisher } = CONFIG.enemy.hydra;
/** From the deck to the end of the screen, where her neck comes from. */
const BELOW = CONFIG.internal.height - CONFIG.map.level1.groundY;
const noseOf = ({ head }: HydraStage): readonly [number, number] => {
  const { nose } = hydraAnchors(head.frame);
  return [head.x + nose[0], head.y + nose[1]];
};
interface Seen { move: string; tick: number; frame: string | null; stage: HydraStage; x: number; y: number }

/** Plays a finisher answering every button, from `offset` px of her head, and returns what is drawn on each tick. */
function play(last: boolean, offset = -50): { seen: Seen[]; after: (HydraStage | null)[]; world: World; hydra: EntityState } {
  const world = new World();
  world.loadScenario('hydra');
  const kratos = world.peekEntity('player') as EntityState;
  const hydra = world.getHydra() as EntityState;
  if (last) Object.assign(hydra, { fury: true, hpFloor: 1 });
  damageEnemy(hydra, 9999, 0);
  for (let i = 0; i < finisher.openTick + 2; i += 1) world.step([]);
  kratos.x = hydra.homeX! - finisher.fallPx + offset;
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
  const after = Array.from({ length: 130 }, () => {
    const stage = hydraStage(kratos, hydra);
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
          // her head throws him about as she is stabbed and as the blade comes out
          assert.ok(step <= (['plunge', 'wrench'].includes(seen[i].move) ? 20 : 14), `${seen[i].move} ${seen[i].tick}: ${step.toFixed(1)} px`);
        }
      });
    }
  }

  it('every drawing it names is loaded', () => {
    for (const { frame, stage } of [...play(false).seen, ...play(true).seen]) {
      assert.ok(MOTION.cuts[stage.head.frame], `${stage.head.frame}`);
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
    const { hand: near, farHand: far } = (KRATOS as unknown as Record<string, { hand: number[]; farHand: number[] }>)[blow.frame!];
    // with both hands, one at each side of the hilt
    const hand = [blow.x + (near[0] + far[0]) / 2 - 32, blow.y + (near[1] + far[1]) / 2 - 56];
    assert.ok(Math.hypot(blow.stage.blades[0].x - hand[0], blow.stage.blades[0].y - hand[1]) <= 9);
    for (const { move, tick, stage, x } of seen) {
      if (!['heave', 'nail', 'call'].includes(move)) continue;
      assert.ok(stage.chain, `${move} ${tick}`);
      assert.ok(Math.abs(stage.chain.from[0] - x) <= 20, `${move} ${tick}: the chain starts ${stage.chain.from[0] - x} px from him`);
      assert.ok(Math.hypot(stage.chain.to[0] - stage.blades[0].x, stage.chain.to[1] - stage.blades[0].y) <= 8);
    }
  });

  it('the blade stays in the same wound however her head turns, and he holds it by the hilt', () => {
    for (const last of [false, true]) {
      for (const { move, tick, frame, stage, x, y } of play(last).seen) {
        const [blade] = stage.blades;
        if (blade?.sunk === undefined) continue;
        const { frame: drawing, x: hx, y: hy } = stage.head;
        const { wound } = hydraAnchors(drawing);
        const rad = (blade.deg * Math.PI) / 180;
        const point = [blade.x + Math.cos(rad) * (7 - blade.sunk), blade.y + Math.sin(rad) * (7 - blade.sunk)];
        assert.ok(Math.hypot(point[0] - hx - wound[0], point[1] - hy - wound[1]) < 0.01, `${move} ${tick}`);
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

  it('half way she rears up and the fight goes on; dead, she goes down to the sea', () => {
    const half = play(false);
    assert.ok(half.after.every((stage) => stage!.fighting));
    assert.ok(noseOf(half.after[2]!)[1] < half.hydra.homeY! - 90, 'over him');
    const dead = play(true);
    const last = dead.after.at(-1)!;
    assert.equal(MOTION.cuts[last.head.frame], null, 'out of sight');
    const ys = dead.after.map((stage) => noseOf(stage!)[1]);
    assert.ok(ys.slice(60).every((y, i) => i === 0 || y >= ys[i + 59] - 1));
  });

  it('is empty without her', () => {
    assert.equal(hydraStage(undefined, undefined), null);
  });
});

describe('the Hydra on screen as she fights', () => {
  interface Tick { state: string; stage: HydraStage; hydra: EntityState }

  /** `ticks` of a fight in the level, with Kratos standing `offset` px before her, and what is drawn on each one. */
  function fight(offset: number, fury: boolean, ticks = 1400): Tick[] {
    const hydra = risingHydra('hydra-boss', 1290, CONFIG.map.level1.groundY);
    if (fury) Object.assign(hydra, { fury, hp: 100, hpFloor: 1 });
    const world = new World();
    world.loadScenario('hydra');
    const standing = { ...(world.peekEntity('player') as EntityState), x: 1290 + offset, y: CONFIG.map.level1.groundY };
    return Array.from({ length: ticks }, () => {
      const kratos = { ...standing };
      const seen = { state: hydra.aiState, stage: hydraStage(kratos, hydra)!, hydra: { ...hydra } };
      stepHydra(hydra, kratos, 1 / 60);
      return seen;
    });
  }

  const STRIKES = ['hydra_bite', 'hydra_slam'];

  for (const fury of [false, true]) {
    for (const offset of [-60, -130, -200]) {
      it(`${fury ? 'furious' : 'calm'}, ${-offset} px away: she goes from one drawing to the next without a jump`, () => {
        const seen = fight(offset, fury);
        for (let i = 1; i < seen.length; i += 1) {
          const [[x0, y0], [x1, y1]] = [noseOf(seen[i - 1].stage), noseOf(seen[i].stage)];
          const step = Math.hypot(x1 - x0, y1 - y0);
          const fast = STRIKES.includes(seen[i].state) || STRIKES.includes(seen[i - 1].state);
          assert.ok(step <= (fast ? 48 : 20), `${seen[i].state} ${seen[i].hydra.aiTicks}: ${step.toFixed(1)} px`);
        }
      });
    }
  }

  it('moves all the time: no drawing stays for longer than 5 ticks, nor for two in a blow', () => {
    for (const fury of [false, true]) {
      const seen = fight(-130, fury);
      let held = 1;
      for (let i = 1; i < seen.length; i += 1) {
        held = seen[i].stage.head.frame === seen[i - 1].stage.head.frame ? held + 1 : 1;
        assert.ok(held <= (STRIKES.includes(seen[i].state) ? 2 : seen[i].hydra.attackChain === 2 && seen[i].state === 'hydra_spent' ? 6 : 5), `${seen[i].state}: ${held}`);
      }
    }
  });

  it('her neck goes out of the screen in every moment', () => {
    for (const { stage, state } of [...fight(-60, false), ...fight(-200, true)]) {
      const cut = MOTION.cuts[stage.head.frame] as number[] | null;
      if (!cut || state === 'hydra_rise') continue;
      assert.ok(cut[6] + cut[4] > BELOW, `${state}`);
    }
  });

  it('is struck where she is drawn', () => {
    for (const { stage, hydra } of fight(-130, false)) {
      const [x, y] = hydraAnchors(stage.head.frame).head;
      if (hydra.aiState === 'hydra_rise') continue;
      assert.ok(Math.abs(stage.head.x + x - hydra.x) <= 24);
      assert.ok(stage.head.y + y <= hydra.y + 4 && stage.head.y + y >= hydra.y - CONFIG.enemy.hydra.body.halfHeight * 2);
    }
  });

  it('a spark in her eye announces every blow, and only then', () => {
    for (const { stage, state } of fight(-130, false)) assert.equal(stage.glint !== null, ['hydra_roar', 'hydra_coil'].includes(state), state);
  });
});

describe('the camera of the finisher', () => {
  const { camera } = CONFIG.presentation.finisher;
  const settle = (zoom: FinisherZoom, view: FinisherView, ms = 1500): void => {
    for (let t = 0; t < ms; t += 16) zoom.step(view, 16);
  };

  it('closes in on both of them while a button waits, and comes back to where the simulation has it', () => {
    const zoom = new FinisherZoom();
    settle(zoom, { active: true, asked: true, x: 1160 });
    const close = zoom.camera(960);
    assert.equal(close.zoom, camera.askedZoom);
    assert.ok(Math.abs(close.scrollX + CONFIG.internal.width / 2 - 1160) < 1);
    // the deck is still on screen
    assert.ok(Math.abs(close.scrollY + CONFIG.internal.height / 2 + CONFIG.internal.height / 2 / close.zoom - CONFIG.internal.height) < 1);
    zoom.punch(0.2);
    assert.ok(zoom.camera(960).zoom > camera.askedZoom);
    settle(zoom, { active: false, asked: false, x: 0 }, 4000);
    assert.deepEqual(zoom.camera(960), { zoom: 1, scrollX: 960, scrollY: 0 });
  });

  it('is there within a third of a second, well before the button runs out', () => {
    const zoom = new FinisherZoom();
    settle(zoom, { active: true, asked: true, x: 1160 }, 330);
    assert.ok(zoom.zoom > 1 + (camera.askedZoom - 1) * 0.95);
  });
});
