import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { PixelBuffer } from '../src/entities/pixelBuffer';
import { drawTossChain, drawWhipFire, TossChainMotion, type TossChainView } from '../src/scene/tossChain';
import { kratosGrabFrameKey, tossChainLines } from '../src/scene/grabPose';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

// The chains of the Toss (user: the old ones were ugly and the stretch did not read): iron chains that end in the
// burning blades, ripple out, snap tight and bring the blades back.

const toss = CONFIG.player.grab.toss;
const PULL = toss.chainTicks - toss.chainReturnTicks;

interface Shot {
  since: number;
  phase: string;
  view: TossChainView | null;
  player: EntityState;
  victim: EntityState;
  grip: readonly [number, number];
}

function record(facing: 1 | -1, cutAt?: number): Shot[] {
  const world = new World();
  world.loadScenario('legionnaire'); // flat deck: nothing to land on either way
  const p = world.peekEntity(PLAYER_ID) as EntityState;
  const victim = world.peekEntity('legionnaire-1') as EntityState;
  for (const target of world.peekTargets() as EntityState[]) if (target.id !== victim.id) target.x = 5000;
  p.x = 240;
  p.facing = facing;
  victim.x = 240 + facing * 28;
  victim.y = p.y;
  victim.hp = 60;
  const motion = new TossChainMotion();
  const shots: Shot[] = [];
  let chosen = false;
  for (let i = 0; i < 150; i += 1) {
    const actions: GameAction[] = [];
    if (i === 0) actions.push('grab');
    else if (!chosen && p.grabPhase === 'hold' && p.grabTicks >= 4) {
      actions.push('light-attack');
      chosen = true;
    } else if (cutAt !== undefined && p.grabPhase === 'throw' && p.grabTicks === toss.releaseTick + cutAt) actions.push('jump');
    world.step(actions);
    const frameKey = kratosGrabFrameKey(p) ?? 'kratos-grab-throw-b';
    const view = motion.update({ player: p, victim: p.grabTargetId ? victim : undefined, frameKey, frame: world.frame });
    shots.push({
      since: p.grabTicks - toss.releaseTick,
      phase: p.grabPhase,
      view,
      player: { ...p },
      victim: { ...victim },
      grip: tossChainLines(p, frameKey, [0, 0])[0][0],
    });
  }
  return shots;
}

const middle = (view: TossChainView): [number, number] => [
  (view.blades[0].pos[0] + view.blades[1].pos[0]) / 2,
  (view.blades[0].pos[1] + view.blades[1].pos[1]) / 2,
];
/** Farthest the front chain strays from the straight line between its ends (px). */
const stray = (view: TossChainView): number => {
  const line = view.strands[1];
  const [a, b] = [line[0], line[line.length - 1]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return Math.max(...line.map((q) => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / length));
};

describe('the chains of the Toss', () => {
  const shots = record(1);
  const flying = shots.filter((s) => s.phase === 'throw' && s.since >= 1 && s.since < PULL && !s.victim.grounded);

  it('run from the hands to the blades, which stay stuck in the flying soldier', () => {
    assert.ok(flying.length >= 12, `${flying.length}`);
    for (const { view, since, victim, grip } of flying) {
      assert.ok(view, `no chain at ${since}`);
      for (const strand of view.strands) {
        assert.ok(Math.hypot(strand[0][0] - grip[0], strand[0][1] - grip[1]) < 1, `${since}: loose at the hands`);
        const end = strand[strand.length - 1];
        const [mx, my] = middle(view);
        assert.ok(Math.hypot(end[0] - mx, end[1] - my) <= 3, `${since}: loose at the blades`);
      }
      assert.ok(Math.hypot(middle(view)[0] - victim.x, middle(view)[1] - (victim.y - 20)) <= 3, `${since}: blades off the body`);
    }
  });

  it('ripple as they leave, are straight when the glint runs, and only then', () => {
    const early = flying.filter((s) => s.since >= 3 && s.since <= 6).map((s) => stray(s.view!));
    assert.ok(Math.max(...early) >= 2, `ripple ${Math.max(...early).toFixed(1)}`);
    for (const { view, since } of flying) {
      assert.equal(view!.glint !== null, since >= PULL - 5, `${since}`);
      if (view!.glint !== null) assert.ok(stray(view!) <= 2.5, `${since}: ${stray(view!).toFixed(1)} px off`);
    }
  });

  it('bring the blades back to the hands, faster and faster, and do not come out again', () => {
    const throwing = shots.filter((s) => s.phase === 'throw' && s.since >= 0);
    const distances = throwing.filter((s) => s.view).map((s) => Math.hypot(middle(s.view!)[0] - s.grip[0], middle(s.view!)[1] - s.grip[1]));
    const back = distances.slice(distances.indexOf(Math.max(...distances)));
    assert.ok(back.length >= toss.chainReturnTicks - 1);
    for (let i = 1; i < back.length; i += 1) assert.ok(back[i] <= back[i - 1] + 0.01, `return ${i}`);
    assert.ok(back[1] - back[2] < back[back.length - 2] - back[back.length - 1], 'speeds up');
    const gone = throwing.findIndex((s) => !s.view);
    assert.ok(gone > 0 && throwing.slice(gone).every((s) => !s.view));
    assert.ok(throwing[gone].since <= toss.chainTicks);
  });

  it('never jump more than 36 px between two ticks', () => {
    for (const cutAt of [undefined, toss.cancelTicks]) {
      const run = record(1, cutAt);
      for (let i = 1; i < run.length; i += 1) {
        const [a, b] = [run[i - 1].view, run[i].view];
        if (!a || !b) continue;
        const [p, q] = [middle(a), middle(b)];
        const jump = Math.hypot(q[0] - p[0], q[1] - p[1]);
        assert.ok(jump <= 36, `cut ${cutAt}, ${run[i].phase} ${run[i].since}: ${jump.toFixed(1)} px`);
      }
    }
  });

  it('reel back quickly when the player cuts the Toss short, instead of vanishing', () => {
    const after = record(1, toss.cancelTicks).filter((s, i, all) => s.phase === 'none' && all.slice(0, i).some((x) => x.phase === 'throw'));
    const seen = after.filter((s) => s.view).length;
    assert.ok(after[0].view, 'still out on the tick of the cut');
    assert.ok(seen >= 3 && seen <= toss.cancelReelTicks, `${seen} ticks`);
  });

  it('mirror exactly to the left', () => {
    const left = record(-1);
    shots.forEach((right, i) => {
      assert.equal(left[i].view === null, right.view === null, `tick ${i}`);
      if (!right.view) return;
      const [a, b] = [middle(right.view), middle(left[i].view!)];
      assert.ok(Math.abs(a[0] - 240 + (b[0] - 240)) < 1e-6, `tick ${i}`);
      assert.ok(Math.abs(a[1] - b[1]) < 1e-6, `tick ${i}`);
    });
  });

  it('draw whole links in the chain palette, above the deck, and the whip as fire', () => {
    const palette = CONFIG.presentation.tossChain;
    const fire = Object.values(CONFIG.presentation.strikeArt.trail) as number[];
    const iron = [palette.iron, palette.backIron, palette.hot].flatMap((c) => Object.values(c) as number[]);
    let links = 0;
    let whip = 0;
    for (const shot of shots) {
      let color = -1;
      const sink = (allowed: number[], count: () => void) => ({
        fillStyle: (c: number) => {
          color = c;
        },
        fillRect: (_x: number, y: number) => {
          assert.ok(allowed.includes(color), color.toString(16));
          assert.ok(y <= shot.player.y + 2, `under the deck at ${shot.since}`);
          count();
        },
        clear: () => undefined,
      });
      if (shot.view) drawTossChain(sink([...iron, ...fire, palette.glintColor], () => { links += 1; }), shot.view);
      drawWhipFire(sink(fire, () => { whip += 1; }), shot.player);
    }
    assert.ok(links > 0 && whip > 0);
  });

  it('keep the approved drawing, pixel by pixel (the strikes share the links)', () => {
    const hash = createHash('sha256');
    const buffer = new PixelBuffer(440, 120);
    for (const [facing, cutAt] of [[1, undefined], [-1, undefined], [1, toss.cancelTicks]] as const) {
      for (const { view, player } of record(facing, cutAt)) {
        if (!view) continue;
        buffer.clear();
        buffer.setOrigin(Math.round(player.x) - 220, Math.round(player.y) - 100);
        drawTossChain(buffer, view);
        hash.update(buffer.bytes);
      }
    }
    assert.equal(hash.digest('hex'), '4b01218fa08119259d6f56502c8366d97cb2cc844ca0c97e86231544998739c3');
  });
});
