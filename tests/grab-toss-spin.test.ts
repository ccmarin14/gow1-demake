import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { kratosGrabFrameKey, tossHookWorld, victimAnchorWorld, victimPose, type VictimPose } from '../src/scene/grabPose';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

// The Toss swings the soldier round Kratos on the chains, from side to side, and lets him go where the player points
// (user: "da un giro al rededor y luego lo manda a donde apunta [...] por ser 2 d sería de lado a lado").

const { grab } = CONFIG.player;
const { toss } = grab;
const START = 240;

interface Shot {
  t: number;
  phase: string;
  player: EntityState;
  victim: EntityState;
  frameKey: string | null;
  pose: VictimPose | null;
}

/** Runs a Toss facing `facing`; `held` are the actions held on every tick from the choice (□) on. */
function run({ facing = 1, hp = 60, held = () => [] }: { facing?: 1 | -1; hp?: number; held?: (t: number) => GameAction[] } = {}): Shot[] {
  const world = new World();
  world.loadScenario('legionnaire');
  const p = world.peekEntity(PLAYER_ID) as EntityState;
  const victim = world.peekEntity('legionnaire-1') as EntityState;
  for (const other of world.peekTargets() as EntityState[]) if (other.id !== victim.id) other.x = 5000;
  p.x = START;
  p.facing = facing;
  victim.x = START + facing * 28;
  victim.y = p.y;
  victim.hp = hp;
  const shots: Shot[] = [];
  let chosen = false;
  for (let i = 0; i < 180; i += 1) {
    let actions: GameAction[] = [];
    if (i === 0) actions = ['grab'];
    else if (!chosen && p.grabPhase === 'hold' && p.grabTicks >= 4) {
      actions = ['light-attack', ...held(0)];
      chosen = true;
    } else if (p.grabPhase === 'throw') actions = held(p.grabTicks);
    world.step(actions);
    const last = shots[shots.length - 1];
    if (last && last.phase === p.grabPhase && last.t === p.grabTicks && p.grabPhase === 'throw') continue; // frozen
    shots.push({ t: p.grabTicks, phase: p.grabPhase, player: { ...p }, victim: { ...victim }, frameKey: kratosGrabFrameKey(p), pose: victimPose(p, victim) });
  }
  return shots;
}

const back = (facing: 1 | -1): GameAction => (facing === 1 ? 'move-left' : 'move-right');
const swing = (shots: Shot[]): Shot[] => shots.filter((s) => s.phase === 'throw' && s.t >= toss.liftFrom && s.t < toss.releaseTick);
/** How far the soldier's waist is from Kratos, towards the side the grab started on. */
const reach = (s: Shot, side: 1 | -1 = 1): number => (victimAnchorWorld(s.pose!, 'pelvis')![0] - s.player.x) * side;
const flightOf = (shots: Shot[]): Shot[] => shots.filter((s) => !s.victim.grounded && Math.abs(s.victim.vx) >= 160);

describe('Toss: he is swung round Kratos before he is let go', () => {
  const shots = run();
  const spin = swing(shots);

  it('goes behind Kratos, round to the front, behind again and is let go ahead', () => {
    const sides: number[] = [];
    for (const s of spin) {
      const side = reach(s) > 30 ? 1 : reach(s) < -30 ? -1 : 0;
      if (side !== 0 && sides[sides.length - 1] !== side) sides.push(side);
    }
    assert.deepEqual(sides.slice(0, 3), [-1, 1, -1]);
    assert.ok(flightOf(shots)[0].victim.x > START + 20, 'let go ahead');
  });

  it('is at the end of the chains on both sides, clear of Kratos', () => {
    assert.ok(Math.max(...spin.map((s) => reach(s))) >= 45);
    assert.ok(Math.min(...spin.map((s) => reach(s))) <= -45);
  });

  it('passes in front of Kratos one way and behind him the other', () => {
    const [first, second] = toss.turnTicks;
    const crossing = (from: number, to: number): Shot[] => spin.filter((s) => s.t > from && s.t < to && Math.abs(reach(s)) < 25);
    assert.ok(crossing(first, second).length > 0 && crossing(first, second).every((s) => s.pose!.depth > 0));
    const far = crossing(second, toss.releaseTick - toss.snapTicks);
    assert.ok(far.length > 0 && far.every((s) => s.pose!.depth < 0));
  });

  it('each half turn is faster than the one before', () => {
    const legs = [toss.liftFrom, ...toss.turnTicks, toss.releaseTick];
    for (let i = 2; i < legs.length; i += 1) assert.ok(legs[i] - legs[i - 1] < legs[i - 1] - legs[i - 2], `leg ${i}`);
    assert.equal(toss.releaseTick - toss.turnTicks[2], toss.snapTicks);
  });

  it('Kratos turns with him: he faces the way the soldier travels', () => {
    for (let i = 1; i < spin.length; i += 1) {
      if (spin[i].t <= toss.turnTicks[0]) continue;
      const moved = reach(spin[i]) - reach(spin[i - 1]);
      if (Math.abs(moved) > 3) assert.equal(Math.sign(moved), spin[i - 1].player.facing, `tick ${spin[i].t}`);
    }
    assert.ok(new Set(spin.map((s) => s.frameKey)).size >= 4);
  });

  it('never jumps: the chains always hold him by the waist and he stays over the deck', () => {
    const phase = shots.filter((s) => s.phase === 'throw' && s.t <= toss.releaseTick + 1);
    for (let i = 1; i < phase.length; i += 1) {
      const [a, b] = [victimAnchorWorld(phase[i - 1].pose!, 'pelvis')!, victimAnchorWorld(phase[i].pose!, 'pelvis')!];
      const jump = Math.hypot(b[0] - a[0], b[1] - a[1]);
      assert.ok(jump <= 32, `tick ${phase[i].t}: ${jump.toFixed(1)} px`);
    }
    for (const s of spin) {
      const [hook, waist] = [tossHookWorld(s.player, s.t), victimAnchorWorld(s.pose!, 'pelvis')!];
      assert.ok(Math.hypot(hook[0] - waist[0], hook[1] - waist[1]) <= 1, `tick ${s.t}`);
      assert.ok(s.pose!.y <= s.player.y + 1, `tick ${s.t}: under the deck`);
    }
  });

  it('mirrors to the left', () => {
    const left = run({ facing: -1 });
    shots.forEach((s, i) => {
      assert.ok(Math.abs(s.victim.x - START + (left[i].victim.x - START)) < 1e-6, `tick ${i}`);
      if (s.pose) assert.ok(Math.abs(s.pose.x - START + (left[i].pose!.x - START)) < 1e-6, `pose ${i}`);
    });
  });
});

describe('Toss: he is let go where the player points', () => {
  for (const facing of [1, -1] as const) {
    it(`facing ${facing}: with nothing held, or pointing ahead, he flies ahead`, () => {
      const ahead: GameAction = facing === 1 ? 'move-right' : 'move-left';
      for (const held of [() => [], () => [ahead]]) {
        const shots = run({ facing, held });
        assert.equal(flightOf(shots)[0].victim.vx, facing * grab.throwVx);
      }
    });

    it(`facing ${facing}: pointing back he flies the other way, let go on that side, and Kratos ends facing him`, () => {
      const shots = run({ facing, held: () => [back(facing)] });
      const first = flightOf(shots)[0];
      assert.equal(first.victim.vx, -facing * grab.throwVx);
      assert.ok((first.victim.x - START) * -facing >= toss.releaseAheadPx);
      assert.equal(first.player.facing, -facing);
    });
  }

  it('the direction can still be chosen during the first half turn', () => {
    const shots = run({ held: (t) => (t >= toss.turnTicks[0] ? ['move-left'] : []) });
    assert.equal(flightOf(shots)[0].victim.vx, -grab.throwVx);
  });

  it('pointing back goes round Kratos too and does not make him jump', () => {
    const shots = run({ held: () => ['move-left'] });
    const phase = shots.filter((s) => s.phase === 'throw' && s.t <= toss.releaseTick + 1);
    const waist = phase.map((s) => victimAnchorWorld(s.pose!, 'pelvis')!);
    for (let i = 1; i < waist.length; i += 1) {
      assert.ok(Math.hypot(waist[i][0] - waist[i - 1][0], waist[i][1] - waist[i - 1][1]) <= 32, `tick ${phase[i].t}`);
    }
    const from = phase.map((s, i) => waist[i][0] - s.player.x);
    assert.ok(from.some((x) => x <= -45) && from.some((x) => x >= 45), 'both sides');
  });

  it('holding a direction does not turn Kratos while he only holds the victim (the user took that out)', () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const p = world.peekEntity(PLAYER_ID) as EntityState;
    const victim = world.peekEntity('legionnaire-1') as EntityState;
    p.x = START;
    p.facing = 1;
    victim.x = START + 28;
    victim.y = p.y;
    world.step(['grab']);
    for (let i = 0; i < 20; i += 1) world.step(['move-left']);
    assert.equal(p.grabPhase, 'hold');
    assert.equal(p.facing, 1);
  });
});

describe('Toss: a soldier it kills is thrown just the same (he used to drop at Kratos\' feet)', () => {
  for (const hp of [toss.stabDamage, toss.stabDamage + grab.throwDamage]) {
    it(`with ${hp} hp he is swung, flies as far as a living one and stays down`, () => {
      const shots = run({ hp });
      const landed = (all: Shot[]): number => {
        const from = all.findIndex((s) => !s.victim.grounded && Math.abs(s.victim.vx) >= 160);
        assert.ok(from >= 0, 'he flies');
        return all.slice(from).find((s) => s.victim.grounded)!.victim.x;
      };
      assert.ok(Math.abs(landed(shots) - landed(run())) <= 4);
      assert.ok(shots.every((s) => s.phase !== 'throw' || s.t <= toss.releaseTick || !s.victim.grounded || s.pose === null), 'on the deck he lies');
      assert.ok(swing(shots).every((s) => s.pose!.textureKey !== 'legionnaire-death-02'));
      const end = shots[shots.length - 1].victim;
      assert.equal(end.isDead, true);
      assert.equal(end.aiState, 'death');
      assert.equal(end.vx, 0);
    });
  }
});

describe('Toss: the spinning soldier hits the undead around Kratos (user: "que cuando gire, afecte a los esbirros que golpea")', () => {
  interface Swept {
    hp: number[];
    states: string[];
    x: number[];
    y: number[];
    ticks: number[];
  }
  /** Tosses with another undead standing `dx` px from Kratos (positive = ahead), pinned there until he is hit. */
  function sweep(dx: number, { hp = 60, dy = 0, held = [] as GameAction[] } = {}): Swept & { fromX: number; world: World } {
    const world = new World();
    world.loadScenario('legionnaire');
    const p = world.peekEntity(PLAYER_ID) as EntityState;
    const victim = world.peekEntity('legionnaire-1') as EntityState;
    p.x = START;
    p.facing = 1;
    victim.x = START + 28;
    victim.y = p.y;
    victim.hp = 60;
    const other = world.spawnEnemy('legionnaire', 460, -1) as EntityState;
    const live = world.peekEntity(other.id) as EntityState;
    const out: Swept = { hp: [], states: [], x: [], y: [], ticks: [] };
    let chosen = false;
    for (let i = 0; i < 170; i += 1) {
      if (live.hp === hp || i === 0) {
        live.hp = hp;
        live.x = i < 2 ? 460 : p.x + dx;
        live.y = p.y + dy;
        live.vx = 0;
        live.vy = 0;
        live.grounded = true;
        live.aiState = 'idle';
      }
      const actions: GameAction[] = i === 0 ? ['grab'] : !chosen && p.grabPhase === 'hold' && p.grabTicks >= 4 ? ['light-attack'] : p.grabPhase === 'throw' ? held : [];
      if (actions.includes('light-attack')) chosen = true;
      world.step(actions);
      out.hp.push(live.hp);
      out.states.push(live.aiState);
      out.x.push(live.x);
      out.y.push(live.y);
      out.ticks.push(p.grabPhase === 'throw' ? p.grabTicks : -1);
    }
    return { ...out, fromX: p.x + dx, world };
  }
  const firstHit = (s: Swept, hp = 60): number => s.hp.findIndex((h) => h < hp);

  for (const dx of [-60, -45, -20, 20, 45, 60]) {
    it(`one standing ${dx} px from Kratos is hit once during the spin and flung away from him`, () => {
      const s = sweep(dx);
      const at = firstHit(s);
      assert.ok(at >= 0, 'he is hit');
      assert.ok(s.ticks[at] >= toss.turnTicks[0] && s.ticks[at] <= toss.releaseTick, `in the spin (tick ${s.ticks[at]})`);
      assert.equal(s.hp[s.hp.length - 1], 60 - grab.collateralDamage, 'once, also when the soldier then flies over him');
      assert.ok(Math.min(...s.y.slice(at)) < s.y[at] - 3, 'off his feet');
      const down = s.states.indexOf('knockdown', at);
      assert.ok(down > at, 'and he goes down');
      assert.ok((s.x[down] - s.x[at]) * Math.sign(dx) >= 15, `flung ${(s.x[down] - s.x[at]).toFixed(1)} px`);
      for (let i = at + 1; i <= down; i += 1) assert.ok(Math.abs(s.x[i] - s.x[i - 1]) <= 6, 'without jumps');
    });
  }

  it('one out of the reach of the chains, or on another height, is not touched by the spin', () => {
    const behind = sweep(-95);
    assert.equal(firstHit(behind), -1);
    assert.equal(firstHit(sweep(-45, { dy: -60 })), -1);
  });

  it('aiming back also hits on both sides', () => {
    for (const dx of [-45, 45]) assert.ok(firstHit(sweep(dx, { held: ['move-left'] })) >= 0, `${dx}`);
  });

  it('one it kills stays dead', () => {
    const s = sweep(-45, { hp: grab.collateralDamage });
    assert.ok(firstHit(s, grab.collateralDamage) >= 0);
    assert.equal(s.states[s.states.length - 1], 'death');
  });

  it('every hit freezes the world for a moment, like the other circle blows', () => {
    const s = sweep(-45);
    const at = firstHit(s);
    assert.equal(s.ticks.filter((t) => t === s.ticks[at]).length, 1 + grab.hitstop.stab);
  });
});
