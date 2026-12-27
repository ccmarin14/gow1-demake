import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { ARCHER_AIM_KEY, ARCHER_KEY, ASSETS } from '../src/assets/manifest';
import { AIM_TIP, archerFrame, arrowPixels, arrowRise, drawnBow, sunkRows } from '../src/entities/archerArt';
import { World } from '../src/sim/world';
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

describe('the archer drawing his bow', () => {
  const STATES = ['idle', 'reposition', 'aim', 'shoot', 'recover', 'hitstun', 'juggle', 'grabbed', 'death'] as const;

  it('takes the drawing of the draw while he aims on the deck, and only then', () => {
    for (const aiState of STATES) {
      assert.equal(archerFrame(archer({ aiState, post: undefined })), aiState === 'aim' ? ARCHER_AIM_KEY : ARCHER_KEY, aiState);
    }
  });

  it('keeps his resting drawing up on his platform, where he shoots at an angle', () => {
    for (const aiState of STATES) assert.equal(archerFrame(archer({ aiState })), ARCHER_KEY, aiState);
    assert.equal(archerFrame(archer({ y: 262 })), ARCHER_AIM_KEY, 'thrown off it he shoots level');
  });

  it('is loaded by the game', () => {
    assert.ok(ASSETS.characters.some(({ key, path }) => key === ARCHER_AIM_KEY && path === `assets/characters/${ARCHER_AIM_KEY}.png`));
  });

  it('glints on the head of the arrow of the drawing', () => {
    const rows = readFileSync('grids/archer/aim-00.txt', 'utf8').split('\n').filter(Boolean);
    assert.equal(rows[rows.length + AIM_TIP.y][rows[0].length / 2 + AIM_TIP.x], 'w');
  });

  it('lets go of the arrow where it is drawn, and it comes down to its real height without a jump', () => {
    const world = new World();
    world.loadScenario('archer');
    const shooter = world.peekEntity('archer-1')!;
    let drawn = AIM_TIP.y;
    let seen = 0;
    for (let i = 0; i < 200 && world.peekEntity('player')!.hp === 100; i += 1) {
      world.step([]);
      const arrow = world.peekArrows()[0];
      if (!arrow) continue;
      const y = arrow.y - arrowRise(arrow) - shooter.y;
      assert.ok(Math.abs(y - drawn) <= 1.5, `${drawn} -> ${y}`);
      drawn = y;
      seen += 1;
    }
    assert.ok(seen > 10);
    assert.equal(drawn, -24, 'it hits where the rules say');
  });

  it('does not lift an arrow shot at an angle', () => {
    assert.equal(arrowRise({ vy: 80, ageTicks: 0 }), 0);
  });
});
