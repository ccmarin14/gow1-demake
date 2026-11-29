import { strict as assert } from 'node:assert';
import { it } from 'node:test';
import { World } from '../src/sim/world';
import type { EntityState } from '../src/sim/types';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../src/config';
import { getLegionnaireFrameKey } from '../src/scene/legionnaireFrames';

it('uses the exact idle head pixels for sustained guard', () => {
  const idle = readFileSync('grids/kratos/idle-00.txt', 'utf8').split('\n');
  const guard = readFileSync('grids/kratos/guard-b.txt', 'utf8').split('\n');
  assert.deepEqual(guard.slice(13, 19), idle.slice(16, 22));
});

for (const facing of [-1, 1] as const) {
  for (const attack of ['slash', 'heavy_slash'] as const) {
    it(`shows contact and recoils once after blocking ${attack}, facing ${facing}`, () => {
      const world = new World();
      world.loadScenario('legionnaire');
      const player = world.peekEntity('player')!;
      const enemy = world.peekTargets()[0]!;
      Object.assign(player, { x: 200, facing, guardPhase: 'active', guardTicks: 20 });
      Object.assign(enemy, { x: 200 + 28 * facing, facing: -facing, attackFacing: -facing, aiState: attack, aiTicks: 1, attackHits: [] });
      const hp = player.hp;
      world.step(['guard']);
      assert.equal(getLegionnaireFrameKey(enemy), 'legionnaire-slash-01');
      assert.equal(player.x, 200);
      const impactX = enemy.x;
      for (let i = 0; i < 8; i++) world.step(['guard']);
      assert.equal(player.x, 200 - facing * (attack === 'slash' ? 4 : 6));
      assert.equal(player.hp, hp);
      assert.equal(player.guardPhase, 'active');
      assert.equal(player.invulTicks, 0);
      assert.equal(player.parryContacts ?? 0, 0);
      assert.equal(player.legionnaireBlocks ?? 0, 1);
      assert.equal(enemy.x, impactX);
      assert.match(getLegionnaireFrameKey(enemy), /recover/);
      assert.equal(getLegionnaireFrameKey(enemy, true), 'legionnaire-slash-01');
    });
  }
}

it('discards recoil still pending when Kratos respawns at a checkpoint', () => {
  const world = new World();
  world.loadScenario('checkpoint');
  const player = world.peekEntity('player')!;
  Object.assign(player, { x: 220, facing: 1, guardPhase: 'active', guardTicks: 20 });
  const enemy = world.spawnEnemy('legionnaire', 248, -1);
  Object.assign(enemy, { attackFacing: -1, aiState: 'slash', aiTicks: 1, attackHits: [] });
  world.step(['guard']);
  assert.equal(player.guardRecoilPx, -4);
  assert.equal(world.activateCheckpoint('chk-test'), true);
  assert.equal(world.respawnAtCheckpoint(), true);
  assert.equal(player.guardRecoilPx, undefined);
  world.step(['guard']);
  assert.equal(player.x, 180);
});

for (const obstacle of ['wall', 'legionnaire'] as const) {
  it(`clips guard recoil at a ${obstacle} without losing the block`, () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.peekEntity('player')!;
    const attacker = world.peekTargets()[0]!;
    const x = obstacle === 'wall' ? CONFIG.player.minX + 2 : 200;
    Object.assign(player, { x, facing: 1, guardPhase: 'active', guardTicks: 20 });
    Object.assign(attacker, { x: x + 28, facing: -1, attackFacing: -1, aiState: 'heavy_slash', aiTicks: 1, attackHits: [] });
    const bystander = obstacle === 'legionnaire'
      ? world.spawnEnemy('legionnaire', x - CONFIG.enemy.legionnaire.contactGapPx - 2, 1, true)
      : undefined;
    if (bystander) Object.assign(bystander, { y: player.y, grounded: true, aiState: 'guard', attackCooldownTicks: 999 });
    const bystanderX = bystander?.x;
    for (let i = 0; i < 8; i++) world.step(['guard']);
    assert.equal(player.x, x - 2);
    assert.equal(bystander?.x, bystanderX);
    assert.equal(player.hp, player.maxHp);
    assert.equal(player.guardPhase, 'active');
    assert.equal(player.legionnaireBlocks, 1);
  });
}

for (const facing of [-1, 1] as const) {
  for (const attack of ['slash', 'heavy_slash'] as const) {
    it(`keeps a frontal ${attack} in front of guard facing ${facing}`, () => {
      const world = new World();
      world.loadScenario('legionnaire');
      world.step(['jump']);
      const player = world.peekEntity('player')! as EntityState;
      const enemy = (world.peekEntity('legionnaire-1') ?? world.peekTargets().find((e) => e.kind === 'legionnaire')!) as EntityState;
      player.x = 200;
      player.y = 262;
      player.vx = 0;
      player.vy = 0;
      player.grounded = true;
      player.facing = facing;
      player.guardPhase = 'active';
      player.guardTicks = 20;
      player.parryActive = false;
      enemy.x = player.x + facing * 2;
      enemy.y = player.y;
      enemy.facing = facing === 1 ? -1 : 1;
      enemy.aiState = attack;
      enemy.aiTicks = 0;
      enemy.attackHits = [];
      const hp = player.hp;
      for (let i = 0; i < 8; i += 1) {
        const before = enemy.x;
        world.step(['guard']);
        assert.ok((enemy.x - player.x) * facing >= 0, `crossed at tick ${i + 1}`);
        assert.ok(Math.abs(enemy.x - before) <= 4, `teleported at tick ${i + 1}`);
      }
      assert.equal(player.hp, hp);
    });
  }
}

it('keeps the attacker on its committed side when the player is guarded at contact', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  world.step(['jump']);
  const player = world.peekEntity('player')! as EntityState;
  const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire')! as EntityState;
  player.x = 200;
  player.y = 262;
  player.vy = 0;
  player.grounded = true;
  player.guardPhase = 'none';
  enemy.x = 202;
  enemy.y = player.y;
  enemy.facing = -1;
  enemy.aiState = 'slash';
  enemy.aiTicks = 0;
  world.step([]);
  assert.ok(enemy.x >= player.x);
});

for (const attack of ['slash', 'heavy_slash'] as const) {
  it(`${attack} uses its committed direction when body centers overlap`, () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.peekEntity('player')! as EntityState;
    const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire')! as EntityState;
    player.x = 200;
    player.y = 262;
    player.facing = 1;
    player.grounded = true;
    player.guardPhase = 'active';
    player.parryActive = false;
    enemy.x = 198;
    enemy.y = player.y;
    enemy.facing = -1;
    enemy.attackFacing = 1;
    enemy.aiState = attack;
    enemy.aiTicks = 1;
    enemy.attackHits = [];
    const hp = player.hp;
    world.step(['guard']);
    assert.equal(player.hp, hp - (attack === 'slash' ? 12 : 18));
    assert.deepEqual(enemy.attackHits, [player.id]);
  });

  it(`${attack} does not connect after the attacker crosses beyond body overlap`, () => {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.peekEntity('player') as EntityState;
    const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire') as EntityState;
    player.x = 200;
    player.y = 262;
    player.facing = 1;
    player.guardPhase = 'active';
    player.parryActive = false;
    enemy.x = player.x + 8;
    enemy.y = player.y;
    enemy.facing = 1;
    enemy.attackFacing = 1;
    enemy.aiState = attack;
    enemy.aiTicks = 1;
    enemy.attackHits = [];
    const hp = player.hp;
    world.step(['guard']);
    assert.equal(player.hp, hp);
    assert.deepEqual(enemy.attackHits, []);
  });
}

it('does not begin a new windup while bodies are materially overlapping', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.peekEntity('player') as EntityState;
  const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire') as EntityState;
  player.x = 200;
  player.y = 262;
  enemy.x = player.x + 12;
  enemy.y = player.y;
  enemy.aiState = 'guard';
  enemy.attackCooldownTicks = 0;
  world.step([]);
  assert.notEqual(enemy.aiState, 'windup');
  assert.notEqual(enemy.aiState, 'heavy_windup');
});

it('does not commit a windup on a center tie before establishing a side', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.peekEntity('player') as EntityState;
  const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire') as EntityState;
  player.x = 200;
  player.y = 262;
  enemy.x = player.x;
  enemy.y = player.y;
  enemy.aiState = 'windup';
  enemy.aiTicks = CONFIG.enemy.legionnaire.windupTicks - 1;
  enemy.attackFacing = undefined;
  world.step([]);
  assert.notEqual(enemy.aiState, 'slash');
  assert.equal(enemy.attackFacing, undefined);
});

it('does not charge into Kratos while he is not guarding', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  world.step(['jump']);
  const player = world.peekEntity('player')! as EntityState;
  const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire')! as EntityState;
  player.x = 200;
  player.y = 262;
  player.vx = 0;
  player.vy = 0;
  player.grounded = true;
  player.guardPhase = 'none';
  enemy.x = 210;
  enemy.y = player.y;
  enemy.facing = -1;
  enemy.aiState = 'approach';
  enemy.aiTicks = 0;
  for (let i = 0; i < 20; i += 1) world.step([]);
  assert.ok(enemy.x >= player.x, `enemy crossed player: ${enemy.x} < ${player.x}`);
  assert.equal(player.hp, 100);
});

it('keeps a right-side approaching legionnaire on its side of Kratos', () => {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.peekEntity('player') as EntityState;
  const enemy = world.peekTargets().find((entity) => entity.kind === 'legionnaire') as EntityState;
  player.x = 200;
  player.y = 262;
  player.vx = 0;
  player.vy = 0;
  player.grounded = true;
  enemy.x = 190;
  enemy.y = player.y;
  enemy.facing = 1;
  enemy.aiState = 'approach';
  for (let tick = 0; tick < 100; tick += 1) {
    world.step([]);
    assert.ok(enemy.x <= player.x, `crossed at tick ${tick + 1}`);
  }
});
