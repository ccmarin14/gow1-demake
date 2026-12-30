import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import KRATOS from '../src/assets/kratos-anchors.json' with { type: 'json' };
import SKIN from '../src/entities/hydra-skin.json' with { type: 'json' };
import { GRAB_KEYS } from '../src/assets/manifest';
import { CONFIG } from '../src/config';
import { HydraSkin, NECK_DRAWN } from '../src/entities/hydraSkin';
import { FinisherZoom } from '../src/scene/finisherCamera';
import { hydraStage, posedOnHydra, type HydraStage } from '../src/scene/hydraStage';
import { damageEnemy } from '../src/sim/damage';
import { enterHydra, risingHydra, stepHydra } from '../src/sim/hydra';
import { bodyAnchors, bodyOf, layNeck, newNeck, touchHydra } from '../src/sim/hydraBody';
import { kratosFrameKey, kratosGrabFrameKey } from '../src/sim/kratosPose';
import type { EntityState } from '../src/sim/types';
import { World } from '../src/sim/world';

const { finisher } = CONFIG.enemy.hydra;
/** From the deck to the end of the screen, where her neck comes from. */
const BELOW = CONFIG.internal.height - CONFIG.map.level1.groundY;
const noseOf = ({ head }: HydraStage): readonly [number, number] => {
  const { nose } = bodyAnchors(head.body);
  return [head.x + nose[0], head.y + nose[1]];
};
const LETTERS = '.DMSabeocfghtrRyY';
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
  while (kratos.grabPhase === 'hydra' && seen.length < 800) {
    const stage = hydraStage(kratos, hydra)!;
    const { x, y } = posedOnHydra(kratos, stage);
    seen.push({ move: kratos.finisherMove!, tick: kratos.grabTicks, frame: kratosGrabFrameKey(kratos), stage, x, y });
    const prompt = world.peekFinisherPrompt();
    // each button is left waiting for a while, as whoever plays does
    world.step(prompt?.kind === 'press' && prompt.maxTicks - prompt.ticksLeft > 8 ? [prompt.action] : []);
  }
  const after = Array.from({ length: 200 }, () => {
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
          assert.ok(step <= (['plunge', 'wrench'].includes(seen[i].move) ? 20 : 15), `${seen[i].move} ${seen[i].tick}: ${step.toFixed(1)} px`);
        }
      });
    }
  }

  it('every drawing it names is loaded', () => {
    for (const { frame } of [...play(false).seen, ...play(true).seen]) {
      if (frame?.startsWith('kratos-hydra')) assert.ok(GRAB_KEYS.includes(frame), frame);
    }
  });

  it('he is on her head for the blade and on the deck for the chain', () => {
    const { seen, hydra } = play(true);
    for (const { move, tick, y } of seen) {
      if (move === 'plunge') assert.ok(y < hydra.homeY! - 14, `plunge ${tick}: ${y - hydra.homeY!}`);
      if (move === 'heave' && tick > finisher.off.heave + finisher.fallTicks.heave) assert.equal(y, hydra.homeY);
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
        const { body, x: hx, y: hy } = stage.head;
        const { wound } = bodyAnchors(body);
        const rad = (blade.deg * Math.PI) / 180;
        const point = [blade.x + Math.cos(rad) * (7 - blade.sunk), blade.y + Math.sin(rad) * (7 - blade.sunk)];
        assert.ok(Math.hypot(point[0] - hx - wound[0], point[1] - hy - wound[1]) < 0.01, `${move} ${tick}`);
        if (frame !== 'kratos-hydra-plunge') continue;
        const { hand, farHand } = (KRATOS as unknown as Record<string, { hand: number[]; farHand: number[] }>)[frame];
        const hilt = [blade.x - Math.cos(rad) * 7, blade.y - Math.sin(rad) * 7];
        assert.ok(Math.hypot(x + (hand[0] + farHand[0]) / 2 - 32 - hilt[0], y + (hand[1] + farHand[1]) / 2 - 56 - hilt[1]) <= 1, `${move} ${tick}: ${x + (hand[0] + farHand[0]) / 2 - 32 - hilt[0]}, ${y + (hand[1] + farHand[1]) / 2 - 56 - hilt[1]}`);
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
    assert.ok(Math.min(...half.after.map((stage) => noseOf(stage!)[1])) < half.hydra.homeY! - 90, 'over him');
    const dead = play(true);
    const last = dead.after.at(-1)!;
    assert.ok(noseOf(last)[1] > dead.hydra.homeY! + BELOW, 'out of sight');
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

  const STRIKES = ['hydra_bite', 'hydra_pass', 'hydra_gulp'];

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

  it('never stands still: from one tick to the next something of her always goes on', () => {
    for (const fury of [false, true]) {
      const seen = fight(-130, fury);
      for (let i = 2; i < seen.length; i += 1) {
        const [a, b] = [layNeck(seen[i - 1].stage.head.body, newNeck()), layNeck(seen[i].stage.head.body, newNeck())];
        const n = Math.min(a.count, b.count);
        let most = 0;
        for (let k = 0; k < n; k += 1) most = Math.max(most, Math.hypot(a.x[k] - b.x[k], a.y[k] - b.y[k]));
        assert.ok(most > 0.05, `${seen[i].state} ${seen[i].hydra.aiTicks}`);
      }
    }
  });

  it('goes into every action at the speed she had: no jerk where two of them meet', () => {
    const seen = fight(-130, false);
    for (let i = 2; i < seen.length; i += 1) {
      // the blows, and what stops them, are meant to be sudden
      if (seen[i].state === seen[i - 1].state || ['hydra_bite', 'hydra_pass', 'hydra_gulp', 'hydra_spent', 'hydra_coil'].includes(seen[i].state)) continue;
      const [p, q, r] = [noseOf(seen[i - 2].stage), noseOf(seen[i - 1].stage), noseOf(seen[i].stage)];
      const jerk = Math.hypot(r[0] - 2 * q[0] + p[0], r[1] - 2 * q[1] + p[1]);
      assert.ok(jerk <= 1.5, `${seen[i - 1].state} to ${seen[i].state}: ${jerk.toFixed(2)} px`);
    }
  });

  it('her neck goes out of the screen in every moment', () => {
    for (const { stage, state } of [...fight(-60, false), ...fight(-200, true)]) {
      if (state === 'hydra_rise') continue;
      const neck = layNeck(stage.head.body, newNeck());
      assert.ok(neck.y[neck.count - 1] > BELOW, `${state}`);
    }
  });

  it('is struck where she is drawn', () => {
    for (const { stage, hydra } of fight(-130, false)) {
      const [x, y] = bodyAnchors(stage.head.body).head;
      if (hydra.aiState === 'hydra_rise') continue;
      assert.ok(Math.abs(stage.head.x + x - hydra.x) <= 26, `${hydra.aiState} ${hydra.aiTicks}: ${stage.head.x + x - hydra.x}`);
      assert.ok(stage.head.y + y <= hydra.y + 4 && stage.head.y + y >= hydra.y - CONFIG.enemy.hydra.body.halfHeight * 2);
    }
  });

  it('a spark in her eye announces every blow, and only then', () => {
    for (const { stage, state } of fight(-130, false)) assert.equal(stage.glint !== null, ['hydra_roar', 'hydra_coil'].includes(state), state);
  });
});

describe('her drawing', () => {
  it('is the approved design, pixel by pixel, when nothing moves', () => {
    const [left, top, width, height] = [230, 0, 250, 270];
    const skin = new HydraSkin(left, top, width, height);
    const neck = { x: Float64Array.from({ length: NECK_DRAWN + 1 }, (_, i) => SKIN.rest[i * 2]), y: Float64Array.from({ length: NECK_DRAWN + 1 }, (_, i) => SKIN.rest[i * 2 + 1]), count: NECK_DRAWN + 1 };
    skin.draw({ neck, pitch: 0, gape: 1, fins: [0, 0, 0, 0, 0] });
    let different = 0;
    for (let y = 0; y < 265; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if ((SKIN.drawing[y]?.[x + left] ?? '.') !== LETTERS[skin.letters[y * width + x]]) different += 1;
      }
    }
    assert.equal(different, 0);
  });
});

describe('two bodies that meet', () => {
  const cfg = CONFIG.enemy.hydra;

  /** Kratos before her as she waits, in a world of their own. */
  function facing(offset = 66): { world: World; kratos: EntityState; hydra: EntityState } {
    const world = new World();
    world.loadScenario('hydra');
    const kratos = world.peekEntity('player') as EntityState;
    const hydra = world.getHydra() as EntityState;
    enterHydra(hydra, 'hydra_idle');
    Object.assign(kratos, { x: hydra.homeX! - offset, facing: 1 });
    for (let i = 0; i < 40; i += 1) world.step([]);
    return { world, kratos, hydra };
  }

  it('she bends under a blow, away from it, and comes back', () => {
    const { world, hydra } = facing();
    const { hp } = hydra;
    for (let i = 0; i < 40 && hydra.hp === hp; i += 1) world.step(i === 0 ? ['light-attack'] : []);
    assert.ok(hydra.hp < hp);
    assert.ok(bodyOf(hydra).flash > 0);
    const [x] = bodyAnchors(bodyOf(hydra).now).nose;
    let most = 0;
    for (let i = 0; i < 24; i += 1) {
      world.step([]);
      most = Math.max(most, bodyAnchors(bodyOf(hydra).now).nose[0] - x);
    }
    assert.ok(most >= 8, `${most.toFixed(1)} px`);
    for (let i = 0; i < 60; i += 1) world.step([]);
    assert.ok(Math.hypot(bodyOf(hydra).now.dents[0], bodyOf(hydra).now.dents[9]) < 3);
  });

  it('is touched on the edge of what is drawn, and only there', () => {
    const { hydra } = facing();
    const { nose } = bodyAnchors(bodyOf(hydra).now);
    const [x, y] = [hydra.homeX! + nose[0], hydra.homeY! + nose[1]];
    const touch = touchHydra(hydra, [x - 40, y + 6], [x + 6, y + 6], 3);
    assert.ok(touch && Math.hypot(touch.x - x, touch.y - y) < 16);
    assert.equal(touchHydra(hydra, [x - 60, y], [x - 25, y], 3), null);
  });

  for (const [chain, by] of [[0, 'bite'], [2, 'gulp']] as const) {
    for (const offset of [60, 100, 140]) {
      it(`the ${by} meets him ${offset} px away: the world stops, he goes off backwards and slides`, () => {
        const { world, kratos, hydra } = facing(offset);
        hydra.attackChain = chain;
        enterHydra(hydra, 'hydra_roar');
        let blow = world.consumeHydraBlow();
        for (let i = 0; i < 130 && !blow; i += 1) {
          world.step([]);
          blow = world.consumeHydraBlow();
        }
        assert.equal(blow?.end, 'hurt');
        assert.equal(kratos.hp, kratos.maxHp - cfg[by].damage);
        const [mouthX] = bodyAnchors(bodyOf(hydra).now).mouth;
        assert.ok(Math.abs(hydra.homeX! + mouthX - kratos.x) <= 19, `her teeth on him: ${hydra.homeX! + mouthX - kratos.x}`);
        const { x } = kratos;
        for (let i = 0; i < cfg.hitstop.hurt - 1; i += 1) world.step([]);
        assert.ok(Math.abs(kratos.x - x) < 1, `nobody moves for an instant: ${kratos.x - x}`);
        const drawn = new Set<string | null>();
        for (let i = 0; i < 45; i += 1) {
          world.step(['move-right']);
          drawn.add(kratosFrameKey(kratos, { strike: null, openingChest: false }));
        }
        assert.ok(x - kratos.x >= 30, `${(x - kratos.x).toFixed(0)} px`);
        assert.ok(drawn.has('kratos-hydra-reel') && drawn.has('kratos-hydra-skid'), [...drawn].join());
        assert.equal(kratos.facing, 1);
      });
    }
  }

  it('behind the guard he slides back and her head comes off it', () => {
    const { world, kratos, hydra } = facing(90);
    enterHydra(hydra, 'hydra_roar');
    let blow = world.consumeHydraBlow();
    for (let i = 0; i < 80 && !blow; i += 1) {
      world.step(['guard']);
      blow = world.consumeHydraBlow();
    }
    assert.equal(blow?.end, 'blocked');
    const { x } = kratos;
    for (let i = 0; i < 30; i += 1) world.step(['guard']);
    assert.equal(kratos.hp, kratos.maxHp);
    assert.ok(x - kratos.x >= 10, `${x - kratos.x}`);
  });
});

describe('the camera of the finisher', () => {
  const { camera } = CONFIG.presentation.finisher;

  it('is one shot: in, held and out, with no jump and never back and forth', () => {
    for (const last of [false, true]) {
      const { seen, after } = play(last);
      const zoom = new FinisherZoom();
      const zooms: number[] = [];
      for (const stage of [...seen.map((one) => one.stage), ...after]) {
        const shot = stage?.shot;
        zoom.step(shot ? { active: true, x: shot[0], y: shot[1] } : { active: false, x: 0, y: 0 }, 1000 / 60);
        zooms.push(zoom.zoom);
      }
      assert.equal(Math.max(...zooms), camera.zoom);
      assert.equal(zooms.at(-1), 1);
      const change = zooms.slice(1).map((z, i) => z - zooms[i]);
      assert.ok(Math.max(...change.map(Math.abs)) <= 0.05, `${Math.max(...change.map(Math.abs))}`);
      const turns = change.filter((c) => c !== 0).filter((c, i, all) => i > 0 && c * all[i - 1] < 0).length;
      assert.equal(turns, 1);
      // before the first button it is already there
      assert.equal(zooms[seen.findIndex(({ move }) => move !== 'leap')], camera.zoom);
    }
  });

  it('comes back to where the simulation has it, and never shows past the edge', () => {
    const zoom = new FinisherZoom();
    for (let t = 0; t < 1500; t += 16) {
      zoom.step({ active: true, x: 100, y: 400 }, 16);
      const { zoom: z, scrollX, scrollY } = zoom.camera(960);
      assert.ok(scrollX + (CONFIG.internal.width - CONFIG.internal.width / z) / 2 >= 960 - 0.01);
      assert.ok(scrollY + (CONFIG.internal.height + CONFIG.internal.height / z) / 2 <= CONFIG.internal.height + 0.01);
    }
    for (let t = 0; t < 2000; t += 16) zoom.step({ active: false, x: 0, y: 0 }, 16);
    assert.deepEqual(zoom.camera(960), { zoom: 1, scrollX: 960, scrollY: 0 });
  });
});
