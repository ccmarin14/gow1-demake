import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { arrowPixels, drawnBow, sunkRows } from '../src/entities/archerArt';
import type { EntityState } from '../src/sim/types';

const LENGTH = CONFIG.presentation.enemyPlaceholder.arrow.width;
const { aimTicks } = CONFIG.enemy.archer;
const archer = (over: Partial<EntityState> = {}) => ({ kind: 'archer', x: 100, y: 224, facing: 1, grounded: true, post: 224, aiState: 'aim', aiTicks: 0, ...over }) as EntityState;
const kratos = { x: 200, y: 262 } as EntityState;

describe('the arrow of an archer', () => {
  it('is a line of whole pixels along its flight, as long level as it was', () => {
    const level = arrowPixels(300, 0);
    assert.deepEqual([Math.min(...level.map(([x]) => x)), Math.max(...level.map(([x]) => x)) + 1], [-LENGTH / 2, LENGTH / 2]);
    assert.ok(level.every(([, y]) => y === -1 || y === 0));
    for (const [vx, vy] of [[210, 210], [-210, 210], [260, 100], [-260, -100]]) {
      const pixels = arrowPixels(vx, vy);
      assert.ok(pixels.flat().every(Number.isInteger));
      const head = pixels.reduce((far, p) => (p[0] * vx + p[1] * vy > far[0] * vx + far[1] * vy ? p : far));
      assert.ok(head[0] * vx > 0 && head[1] * vy > 0, `${vx},${vy}`);
    }
  });
});

describe('the bow of an archer without his own drawings', () => {
  it('shows the arrow he is drawing, pulled further back every moment, and glints before he lets go', () => {
    const seen = Array.from({ length: aimTicks }, (_, aiTicks) => drawnBow(archer({ aiTicks }), kratos)!);
    assert.ok(seen.every((bow, i) => i === 0 || bow.pull >= seen[i - 1].pull));
    assert.ok(seen[aimTicks - 1].pull >= 6);
    assert.ok(!seen[0].glint && seen[aimTicks - 1].glint);
    assert.ok(seen[0].vy > 0 && seen[0].vx > 0, 'it points at Kratos, below');
  });

  it('shows none while he is not aiming', () => {
    for (const aiState of ['idle', 'reposition', 'shoot', 'recover', 'hitstun', 'death'] as const) assert.equal(drawnBow(archer({ aiState }), kratos), null);
    assert.equal(drawnBow(archer(), null), null);
  });

  it('sinks into the deck when he dies, whole rows at a time, until nothing is left', () => {
    let last = 0;
    for (let ticks = 0; ticks < 120; ticks += 1) {
      const rows = sunkRows(ticks, 56);
      assert.ok(Number.isInteger(rows) && rows >= last && rows <= 56);
      last = rows;
    }
    assert.equal(last, 56);
    assert.equal(sunkRows(0, 56), 0);
  });
});
