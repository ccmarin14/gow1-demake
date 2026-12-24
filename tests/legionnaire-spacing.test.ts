import { strict as assert } from 'node:assert';
import { it } from 'node:test';
import { CONFIG } from '../src/config';
import { World } from '../src/sim/world';

for (const side of [-1, 1]) {
  it(`stops walking at a stationary legionnaire on side ${side} without pushing it`, () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.peekEntity('player')!;
    const enemy = world.peekTargets()[0]!;
    const start = 220;
    Object.assign(player, { x: start - side * 40 });
    Object.assign(enemy, { x: start, vx: 0, aiState: 'guard', attackCooldownTicks: 999 });
    for (let i = 0; i < 40; i++) {
      world.step([side === 1 ? 'move-right' : 'move-left']);
      assert.equal(enemy.x, start);
      assert.ok((enemy.x - player.x) * side >= CONFIG.enemy.legionnaire.contactGapPx);
    }
    assert.equal(player.x, start - side * CONFIG.enemy.legionnaire.contactGapPx);
    assert.equal(player.hp, player.maxHp);
  });
}
import type { EntityState } from '../src/sim/types';

function pair(): { world: World; player: EntityState; enemy: EntityState } {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.peekEntity('player') as EntityState;
  const enemy = world.peekTargets().find((target) => target.kind === 'legionnaire') as EntityState;
  player.x = 200;
  player.y = 262;
  player.vx = 0;
  player.vy = 0;
  player.grounded = true;
  enemy.x = player.x + 8;
  enemy.y = player.y;
  enemy.vx = 0;
  enemy.vy = 0;
  enemy.grounded = true;
  enemy.aiState = 'approach';
  return { world, player, enemy };
}

it('does not displace either body when a stationary overlap occurs', () => {
  const { world, player, enemy } = pair();
  const playerX = player.x;
  const playerHp = player.hp;
  const enemyX = enemy.x;
  world.step([]);
  assert.equal(player.x, playerX);
  assert.equal(player.hp, playerHp);
  assert.equal(enemy.x, enemyX);
  world.step([]);
  assert.equal(enemy.x, enemyX);
});

it('keeps a rolled-through overlap non-damaging and does not cancel the roll', () => {
  const { world, player, enemy } = pair();
  player.x = enemy.x;
  const playerHp = player.hp;
  world.step(['dodge']);
  assert.equal(player.hp, playerHp);
  assert.notEqual(player.rollPhase, 'none');
});

it('resolves body contact when a falling legionnaire lands beside Kratos', () => {
  const { world, player, enemy } = pair();
  enemy.x = player.x;
  enemy.grounded = false;
  enemy.y = 261;
  enemy.vy = 60;
  const playerX = player.x;
  world.step([]);
  assert.equal(enemy.grounded, true);
  assert.equal(player.x, playerX);
  assert.ok(Math.abs(enemy.x - player.x) <= CONFIG.enemy.legionnaire.contactGapPx);
});

it('does not teleport an overlapping legionnaire when the preferred side is wall-blocked', () => {
  const { world, player, enemy } = pair();
  player.x = CONFIG.combat.target.minX + 2;
  enemy.x = player.x + 4;
  enemy.facing = -1;
  const startX = enemy.x;
  world.step([]);
  assert.ok(Math.abs(enemy.x - startX) <= 4);
  assert.ok(enemy.x >= CONFIG.combat.target.minX);
});

it('does not push a group of stationary legionnaires apart', () => {
  const { world, player, enemy } = pair();
  player.x = 200;
  enemy.x = 300;
  enemy.aiState = 'guard';
  enemy.attackCooldownTicks = 10;
  const second = world.spawnEnemy('legionnaire', enemy.x + 2, -1, true);
  second.y = enemy.y;
  second.grounded = true;
  Object.assign(second, { aiState: 'guard', attackCooldownTicks: 10, vx: 0 });
  const playerX = player.x;
  world.step([]);
  assert.equal(player.x, playerX);
  assert.equal(enemy.x, 300);
  assert.equal(second.x, 302);
});

it('does not move one legionnaire repeatedly in the same tick to separate a crowd', () => {
  const { world, player, enemy } = pair();
  player.x = 200;
  enemy.x = 300;
  enemy.aiState = 'guard';
  enemy.attackCooldownTicks = 10;
  const others = [301, 302, 303].map((x, index) => {
    const other = world.spawnEnemy('legionnaire', x, -1, true);
    other.y = enemy.y;
    other.grounded = true;
    other.aiState = 'guard';
    other.attackCooldownTicks = 10;
    other.id = `crowd-${index}`;
    return other;
  });
  const starts = new Map([enemy, ...others].map((actor) => [actor.id, actor.x]));
  world.step([]);
  for (const actor of [enemy, ...others]) {
    assert.ok(Math.abs(actor.x - starts.get(actor.id)!) <= 2, `${actor.id} moved more than once`);
  }
});

it('keeps a crowd correction from pushing a legionnaire into Kratos', () => {
  const { world, player, enemy } = pair();
  player.x = 200;
  enemy.x = 168;
  enemy.aiState = 'guard';
  enemy.attackCooldownTicks = 10;
  const other = world.spawnEnemy('legionnaire', 170, -1, true);
  other.y = enemy.y;
  other.grounded = true;
  other.aiState = 'guard';
  other.attackCooldownTicks = 10;
  world.step([]);
  assert.ok(Math.abs(enemy.x - player.x) >= CONFIG.enemy.legionnaire.contactGapPx);
  assert.ok(Math.abs(other.x - player.x) >= CONFIG.enemy.legionnaire.contactGapPx);
});

it('does not cancel a telegraph for x overlap outside vertical contact reach', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.peekEntity('player')!;
  const enemy = world.peekTargets()[0]!;
  for (let i = 0; i < 150 && enemy.aiState !== 'windup'; i++) world.step([]);
  assert.equal(enemy.aiState, 'windup');
  player.x = enemy.x - CONFIG.enemy.legionnaire.contactGapPx; // the blow starts from farther than body contact
  // Give the contact test clearance independent of the ground jump height.
  player.y -= 24;
  world.step(['jump', 'move-right']);
  for (let i = 0; i < 5; i++) world.step(['move-right']);
  assert.ok(enemy.y - player.y > 32);
  assert.ok(Math.abs(enemy.x - player.x) < CONFIG.enemy.legionnaire.contactGapPx);
  assert.equal(enemy.aiState, 'windup');
  assert.equal(enemy.aiTicks, 6);
});

it('does not start a new windup while the wall prevents body separation', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.peekEntity('player')!;
  const enemy = world.peekTargets()[0]!;
  enemy.x = CONFIG.combat.target.minX;
  player.x = enemy.x + CONFIG.enemy.legionnaire.contactGapPx - 4;
  Object.assign(enemy, { facing: 1, aiState: 'guard', attackCooldownTicks: 2 });
  for (let i = 0; i < 35; i++) {
    world.step([]);
    assert.equal(enemy.aiState, 'guard');
    assert.equal(player.hp, player.maxHp);
  }
});

it('crosses a soldier in a full roll without relocating either body afterward', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.peekEntity('player')!;
  const enemy = world.peekTargets()[0]!;
  player.x = 200;
  Object.assign(enemy, { x: 240, aiState: 'guard', attackCooldownTicks: 65 });
  const start = player.x;
  for (let i = 0; i < 42; i++) {
    world.step(i === 0 ? ['move-right', 'dodge'] : []);
    assert.equal(player.hp, player.maxHp);
    if (i === 14) assert.equal(player.invulTicks, 0);
    assert.equal(player.rollPhase, i < 19 ? 'active' : 'none');
  }
  assert.ok(player.x - start > 82 && player.x - start < 83);
  assert.equal(enemy.x, 240);
});

it('can walk out of an existing overlap near a wall without moving the legionnaire', () => {
  const { world, player, enemy } = pair();
  enemy.x = CONFIG.combat.target.minX;
  player.x = enemy.x + 4;
  Object.assign(enemy, { aiState: 'guard', attackCooldownTicks: 999, facing: 1 });
  const start = player.x;
  for (let i = 0; i < 20; i++) world.step(['move-right']);
  assert.ok(player.x > start + CONFIG.enemy.legionnaire.contactGapPx);
  assert.equal(enemy.x, CONFIG.combat.target.minX);
  assert.equal(player.hp, player.maxHp);
});
