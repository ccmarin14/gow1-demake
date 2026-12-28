import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { ArrowBeam } from '../src/entities/archerArt';
import { IDLE_KEYS, PLAYER_FRAME_KEYS, RUN_KEYS, WALK_KEYS } from '../src/assets/manifest';
import { stepArrows } from '../src/sim/archer';
import { isOnKratos, kratosFrameKey, kratosSilhouette, NO_ACTS } from '../src/sim/kratosPose';
import SILHOUETTES from '../src/sim/kratos-silhouettes.json' with { type: 'json' };
import { STRIKES, strikeLength } from '../src/sim/strike';
import type { ArrowState, EntityState } from '../src/sim/types';
import { World } from '../src/sim/world';

const { arrowSpeed, arrowDamage } = CONFIG.enemy.archer;
const HEAD = 9;
const W = 64;
const H = 56;

/** The drawing itself, read from its grid: whether the pixel at (x, y) from Kratos' feet is drawn. */
const grids = new Map<string, string[]>();
function drawn(key: string, facing: number, x: number, y: number): boolean {
  const name = key.replace('kratos-', '');
  if (!grids.has(name)) {
    grids.set(name, readFileSync(new URL(`../grids/kratos/${name}.txt`, import.meta.url), 'utf8').split('\n').filter((line) => line.length === W));
  }
  const cell = grids.get(name)![H - 1 - Math.floor(-y)]?.[W / 2 + Math.floor(x * facing)];
  return cell !== undefined && cell !== '.';
}
/** Pixels between the last stretch of the arrow, its head, and the nearest drawn pixel of the frame (0: it is on it). */
function gap(key: string, player: Readonly<EntityState>, arrow: Readonly<ArrowState>): number {
  const speed = Math.hypot(arrow.vx, arrow.vy);
  let best = Infinity;
  for (let along = HEAD - 3; along <= HEAD; along += 1) {
    const [hx, hy] = [arrow.x + (arrow.vx / speed) * along - player.x, arrow.y + (arrow.vy / speed) * along - player.y];
    for (let dx = -20; dx <= 20; dx += 1) {
      for (let dy = -20; dy <= 20; dy += 1) if (drawn(key, player.facing, hx + dx, hy + dy)) best = Math.min(best, Math.hypot(dx, dy));
    }
  }
  return best;
}

function standing(over: Partial<EntityState> = {}): EntityState {
  const world = new World();
  world.loadScenario('deck');
  for (let i = 0; i < 30; i += 1) world.step([]);
  return { ...world.peekEntity('player')!, ...over };
}
function shot(player: Readonly<EntityState>, dx: number, up: number, vx: number, vy = 0): ArrowState {
  return { id: 'a', x: player.x + dx, y: player.y - up, vx, vy, reflected: false, ageTicks: 20, active: true };
}
/** Lets the arrow fly until it ends or passes him. */
function fly(arrow: ArrowState, player: EntityState, acts = NO_ACTS): ArrowState {
  for (let i = 0; i < 22 && arrow.active; i += 1) stepArrows([arrow], player, [], 1 / 60, undefined, undefined, acts);
  return arrow;
}

describe('the body arrows hit is the drawing on screen', () => {
  it('has the silhouette of every frame, row by row', () => {
    for (const key of PLAYER_FRAME_KEYS) {
      const rows = (SILHOUETTES as unknown as Record<string, ([number, number] | 0)[]>)[key.replace('kratos-', '')];
      assert.ok(rows, key);
      for (let up = 0; up < H; up += 1) {
        const columns = Array.from({ length: W }, (_, i) => i - W / 2).filter((x) => drawn(key, 1, x + 0.5, -up - 0.5));
        assert.deepEqual(rows[up] || null, columns.length ? [columns[0], columns.at(-1)] : null, `${key} row ${up}: run python3 scripts/kratos_silhouettes.py`);
      }
    }
  });

  it('ends on the drawn body from both sides and at every height, in every frame he can be hit in', () => {
    const poses: [EntityState, Parameters<typeof kratosSilhouette>[1]][] = [
      ...([{ grounded: false, vy: -50 }, { grounded: false, vy: 50 }, { grounded: false, vy: -50, jumpsUsed: 2 }] as const).map(
        (over) => [standing(over), NO_ACTS] as [EntityState, typeof NO_ACTS],
      ),
      ...Object.values(STRIKES).flatMap((def) =>
        Array.from({ length: Math.ceil(strikeLength(def) / 4) }, (_, i) => [standing(), { strike: { id: def.id, tick: i * 4, facing: 1 }, openingChest: false }] as [EntityState, typeof NO_ACTS]),
      ),
    ];
    let hits = 0;
    for (const [player, acts] of poses) {
      const key = kratosFrameKey(player, acts)!;
      for (const side of [1, -1]) {
        for (const facing of [1, -1] as const) {
          for (let up = 2; up < 54; up += 4) {
            const target = { ...player, facing };
            const turned = { ...acts, strike: acts.strike && { ...acts.strike, facing } };
            const arrow = fly(shot(target, side * 80, up, -side * arrowSpeed), target, turned);
            const row = kratosSilhouette(target, turned)[up - 1] || kratosSilhouette(target, turned)[up];
            if (!arrow.touched) continue;
            hits += 1;
            assert.ok(row, `${key} at ${up}: nothing is drawn there`);
            assert.ok(gap(key, target, arrow) <= 1.5, `${key} at ${up} from ${side}: ${gap(key, target, arrow)} px short`);
          }
        }
      }
    }
    assert.ok(hits > 500, `${hits}`);
  });

  it('comes to within two pixels of him in a loop, whichever of its frames is on screen', () => {
    for (const [keys, over] of [[IDLE_KEYS, {}], [RUN_KEYS, { vx: 120 }], [WALK_KEYS, { vx: 50, walking: true }]] as const) {
      for (const side of [1, -1]) {
        const player = standing(over);
        const arrow = fly(shot(player, side * 80, 24, -side * arrowSpeed), player);
        assert.equal(arrow.touched, true);
        // the hit throws him back, and he is drawn stepping
        for (const key of [...keys, ...RUN_KEYS]) assert.ok(gap(key, player, arrow) <= 2.5, `${key} from ${side}: ${gap(key, player, arrow)}`);
      }
    }
  });

  it('flies on over his head, and under his feet when he is in the air', () => {
    const player = standing();
    assert.equal(fly(shot(player, 80, 47, -arrowSpeed), player).active, true, 'the old box reached 10 px over his head');
    const jumping = standing({ grounded: false, vy: 50 });
    assert.equal(fly(shot(jumping, 80, -2, -arrowSpeed), jumping).active, true);
    assert.deepEqual([player.hp, jumping.hp], [100, 100]);
  });

  it('comes down on him from a platform at 45 degrees and ends on the drawing', () => {
    for (const side of [1, -1]) {
      const player = standing();
      const v = arrowSpeed / Math.SQRT2;
      const arrow = fly(shot(player, side * 60, 86, -side * v, v), player);
      assert.equal(arrow.touched, true);
      assert.ok(Math.min(...IDLE_KEYS.map((key) => gap(key, player, arrow))) <= 1.5);
    }
  });

  it('mirrors the body with him', () => {
    const player = standing();
    const reach = (facing: 1 | -1, way: number) => Array.from({ length: 30 }, (_, i) => i).filter((i) => isOnKratos({ ...player, facing }, NO_ACTS, player.x + way * (i + 0.5), player.y - 24.5)).length;
    assert.equal(reach(1, 1), reach(-1, -1));
    assert.notEqual(reach(1, 1), reach(1, -1));
  });
});

describe('what an arrow does is what it did', () => {
  it('takes the same life, once', () => {
    const player = standing();
    fly(shot(player, 80, 24, -arrowSpeed), player);
    assert.equal(player.hp, 100 - arrowDamage);
  });

  it('can be parried on six ticks, from any distance, level or from a platform', () => {
    for (const [distance, up] of [[60, 24], [100, 24], [150, 24], [153, 24], [155, 24], [60, 62], [100, 62], [150, 68]]) {
      const slope = (up - 24) / distance;
      const vx = -arrowSpeed / Math.hypot(1, slope);
      const good = Array.from({ length: 40 }, (_, i) => i).filter((press) => {
        const world = new World();
        world.loadScenario('deck');
        for (let i = 0; i < 30; i += 1) world.step([]);
        const player = world.peekEntity('player')!;
        world.spawnArrow(player.x + distance, player.y - up, vx, -vx * slope);
        for (let t = 0; t < 40; t += 1) {
          world.step(t >= press && t < press + 3 ? ['guard'] : []);
          if (world.peekArrows().some((arrow) => arrow.reflected)) return true;
        }
        return false;
      });
      assert.equal(good.length, 6, `${distance} px, ${up} up: ${good.join()}`);
    }
  });

  it('is stopped by the guard and lost against a roll where it touches him, without taking life', () => {
    for (const over of [{ guardPhase: 'active' }, { invulTicks: 10 }] as Partial<EntityState>[]) {
      const player = standing(over);
      const arrow = fly(shot(player, 80, 24, -arrowSpeed), player);
      assert.deepEqual([arrow.active, arrow.touched, player.hp], [false, true, 100]);
    }
  });
});

describe('the light of an arrow that has hit', () => {
  it('ends where its head went in, not a piece before', () => {
    const player = standing();
    const arrow = shot(player, 80, 24, -arrowSpeed);
    const beam = new ArrowBeam();
    while (arrow.active) {
      stepArrows([arrow], player, [], 1 / 60);
      beam.follow(arrow);
    }
    beam.land(arrow);
    assert.ok(beam.fade());
    const end = Math.min(...beam.slices().map(({ x }) => x));
    assert.ok(isOnKratos(player, NO_ACTS, end + 0.5, arrow.y), `${end - player.x}`);
  });
});
