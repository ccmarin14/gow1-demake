import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { World } from '../src/sim/world';
import type { GameAction } from '../src/sim/types';

function doubleJump(world: World, secondPress: number, direction?: GameAction): void {
  for (let tick = 1; tick <= 60; tick += 1) {
    const actions: GameAction[] = direction ? [direction] : [];
    if (tick === 1 || tick === secondPress) actions.push('jump');
    world.step(actions);
    if (tick > secondPress && world.peekEntity('player')?.grounded) return;
  }
}

describe('deck', () => {
  it('starts with Kratos and the legionnaire on the deck: no chests, checkpoints, waves or arena', () => {
    const world = new World();
    world.loadScenario('deck');
    for (let i = 0; i < 60; i += 1) world.step([]);
    const snapshot = world.snapshot();
    assert.deepEqual(snapshot.entities.map((e) => e.kind), ['player', 'legionnaire']);
    assert.equal(snapshot.chests.length, 0);
    assert.equal(snapshot.checkpoints.length, 0);
    assert.equal(snapshot.wave, undefined);
    assert.equal(snapshot.arena, undefined);
  });

  it('legionnaire moves autonomously towards Kratos on the deck', () => {
    const world = new World();
    world.loadScenario('deck');
    // Kratos approaches the legionnaire to enter aggro range (160 px)
    for (let i = 0; i < 65; i += 1) world.step(['move-right']);
    const startX = world.snapshot().entities.find((e) => e.kind === 'legionnaire')?.x;
    for (let i = 0; i < 30; i += 1) world.step([]);
    const endX = world.snapshot().entities.find((e) => e.kind === 'legionnaire')?.x;
    assert.ok(startX !== undefined && endX !== undefined);
    assert.ok(endX < startX, `legionnaire moved towards Kratos: start=${startX}, end=${endX}`);
  });

  it('lands on the first crate with a single jump from the starting side', () => {
    const world = new World();
    world.loadScenario('deck');
    const player = world.peekEntity('player')!;
    const crate = world.surfacePlatforms.find(({ x1 }) => x1 === 200);
    assert.ok(crate);
    assert.equal(crate.yTop, 226, 'original crate height');
    for (let tick = 0; tick < 60 && player.x < crate.x1 - 36; tick += 1) {
      world.step(['move-right']);
    }
    assert.ok(player.grounded && player.x >= crate.x1 - 36 && player.x < crate.x1);

    world.step(['move-right', 'jump']);
    assert.equal(player.jumpsUsed, 1);
    for (let tick = 0; tick < 40 && !player.grounded; tick += 1) {
      world.step(['move-right']);
    }
    assert.ok(player.grounded && player.x >= crate.x1 && player.x <= crate.x2);
    assert.equal(player.y, crate.yTop);
  });
});

describe('level1', () => {
  it('resets the scene and notifies view without page reload', () => {
    const world = new World();
    world.setFlowState('playing');
    world.step(['move-right']);
    assert.equal(world.consumeResetNotice(), false);

    world.reset();
    assert.equal(world.consumeResetNotice(), true, 'emits reset notice so scene re-renders fresh platforms and views');
    assert.equal(world.consumeResetNotice(), false, 'notice consumed');
  });

  it('spawns additional enemies dynamically on demand for testing', () => {
    const world = new World();
    world.setFlowState('playing');
    const initialCount = world.snapshot().entities.length;

    const leg = world.spawnEnemy('legionnaire', 250, -1);
    assert.equal(leg.kind, 'legionnaire');
    assert.equal(leg.grounded, true);
    assert.equal(leg.aiState, 'approach');
    assert.equal(world.snapshot().entities.length, initialCount + 1);

    const archer = world.spawnEnemy('archer', 320, -1);
    assert.equal(archer.kind, 'archer');
    assert.equal(archer.grounded, true);
    assert.equal(archer.aiState, 'idle');
    assert.equal(world.snapshot().entities.length, initialCount + 2);
  });
});

describe('platform routes with the shorter double jump', () => {
  it('climbs both bow platforms without needing the exact apex for the second press', () => {
    const world = new World();
    world.loadScenario('deck');
    const player = world.peekEntity('player')!;
    Object.assign(player, { x: 1140 });

    doubleJump(world, 12);
    assert.equal(player.y, 224);
    assert.equal(player.grounded, true);

    doubleJump(world, 18);
    assert.equal(player.y, 186);
    assert.equal(player.grounded, true);
  });

  it('climbs from the floor to the lower practice platform and across to the upper one', () => {
    const world = new World();
    world.loadScenario('platforms');
    const player = world.peekEntity('player')!;
    Object.assign(player, { x: 290 });

    doubleJump(world, 12);
    assert.equal(player.y, 224);
    assert.equal(player.grounded, true);

    doubleJump(world, 18, 'move-left');
    assert.equal(player.y, 186);
    assert.equal(player.grounded, true);
    assert.ok(player.x >= 140 && player.x <= 250);
  });
});
