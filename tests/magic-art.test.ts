import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { crackleSeed, drawBolt, drawBurst, drawElectrocuted, drawFloorSparks, drawGlow, drawLeader, drawWave } from '../src/entities/magicArt';
import { PixelBuffer } from '../src/entities/pixelBuffer';
import { convulsionFrame, lastShockAge, magicLiftPx } from '../src/scene/magicPose';
import { magicWaveHalfHeightPx, magicWaveRadiusAtTick } from '../src/sim/magic';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState } from '../src/sim/types';
import { World } from '../src/sim/world';

const spell = CONFIG.player.magic.poseidonsRage;
const X = 130;
const Y = 110;

function drawn(draw: (g: PixelBuffer) => void): { buffer: PixelBuffer; left: number; right: number; top: number; bottom: number } {
  const buffer = new PixelBuffer(260, 130);
  draw(buffer);
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let y = 0; y < buffer.height; y += 1) {
    for (let x = 0; x < buffer.width; x += 1) {
      if (!buffer.hasPixel(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { buffer, left, right, top, bottom };
}

describe('the look of Poseidon’s Rage', () => {
  it('the bolt comes down onto Kratos and never runs past where it grips him', () => {
    for (let tick = 0; tick < spell.activeTicks; tick += 1) {
      const { bottom, top, buffer } = drawn((g) => drawBolt(g, X, 20, 80, tick % 8 < 3 ? 2 : 1, crackleSeed(tick, 2)));
      assert.ok(bottom <= 81, `tick ${tick}: bottom ${bottom}`);
      assert.ok(top <= 24, 'it starts up there');
      assert.ok(buffer.hasPixel(X, 80), 'and ends on him');
    }
  });

  it('the ring on the deck is the ellipse that deals the damage, to both sides', () => {
    for (const tick of [8, 20, 40, spell.activeTicks - 1]) {
      const radius = magicWaveRadiusAtTick(tick);
      const far = drawn((g) => drawWave(g, X, Y, radius, false, 3));
      assert.ok(Math.abs(X - far.left - radius) <= 1 && Math.abs(far.right - X - radius) <= 1, `tick ${tick}`);
      assert.ok(Math.abs(Y - far.top - magicWaveHalfHeightPx(radius)) <= 1);
      assert.ok(far.bottom <= Y, 'the far half stays behind the fighters');
      const near = drawn((g) => drawWave(g, X, Y, radius, true, 3));
      for (const side of [-1, 1]) {
        let crest = 0;
        for (let y = 0; y < Y; y += 1) for (let dx = -3; dx <= 4; dx += 1) if (near.buffer.hasPixel(X + side * (Math.round(radius) + dx), y)) crest = Math.max(crest, Y - y);
        assert.ok(crest >= 7, `the front stands up on side ${side}: ${crest} px`);
      }
    }
  });

  it('something answers from the very tick of the press', () => {
    const { bottom } = drawn((g) => drawFloorSparks(g, X, Y, 34, 4, crackleSeed(0, 1)));
    assert.ok(bottom > 0);
    const early = drawn((g) => drawLeader(g, X, 20, 80, 0.3, 5));
    const late = drawn((g) => drawLeader(g, X, 20, 80, 1, 5));
    assert.ok(early.bottom < late.bottom, 'the thread comes down');
    assert.ok(late.bottom <= 81);
  });

  it('the current runs over the whole body and only over it', () => {
    let [top, bottom] = [Infinity, 0];
    for (let tick = 0; tick < 40; tick += 1) {
      const area = drawn((g) => drawElectrocuted(g, X, Y, 44, tick % 4, crackleSeed(tick, 11)));
      assert.ok(area.left >= X - 16 && area.right <= X + 16, `tick ${tick}: ${area.left - X}..${area.right - X}`);
      top = Math.min(top, area.top);
      bottom = Math.max(bottom, area.bottom);
    }
    assert.ok(top <= Y - 38 && top >= Y - 50, `top ${Y - top}`);
    assert.ok(bottom >= Y - 3 && bottom <= Y + 2, `bottom ${Y - bottom}`);
  });

  it('the contact star lasts six ticks and the glow stays inside its radius', () => {
    assert.equal(drawBurst(new PixelBuffer(60, 60), 30, 30, 5, 13), true);
    assert.equal(drawBurst(new PixelBuffer(60, 60), 30, 30, 6, 13), false);
    const glow = drawn((g) => drawGlow(g, X, 70, 36));
    assert.ok(glow.left >= X - 36 && glow.right <= X + 36);
  });
});

describe('the enemies the wave holds', () => {
  function shocked(): { world: World; player: EntityState; enemy: EntityState } {
    const world = new World();
    world.loadScenario('legionnaire');
    const player = world.peekEntity(PLAYER_ID) as EntityState;
    const enemy = world.peekTargets()[0] as EntityState;
    enemy.x = player.x + 5;
    enemy.hp = 9999;
    world.step(['magic']);
    return { world, player, enemy };
  }

  it('carry the current from the first shock to the end of the wave, and jerk between two poses', () => {
    const { world, player, enemy } = shocked();
    const poses: string[] = [];
    let ages = 0;
    for (let i = 0; i < 120 && player.magicPhase !== 'none'; i += 1) {
      const hp = enemy.hp;
      world.step([]);
      const age = lastShockAge(player, enemy.id);
      if (enemy.hp < hp && player.magicPhase === 'active') assert.equal(age, 0, 'a shock is seen on its own tick');
      if (age === null) continue;
      ages += 1;
      assert.ok(age < spell.hitIntervalTicks, 'and the next comes before it fades');
      poses.push(convulsionFrame(player, enemy) ?? 'none');
    }
    assert.ok(ages >= spell.activeTicks - 6, `${ages} ticks electrocuted`);
    assert.deepEqual([...new Set(poses)].sort(), ['legionnaire-hitstun-00', 'legionnaire-hitstun-01']);
    const changes = poses.filter((pose, i) => i > 0 && pose !== poses[i - 1]).length;
    assert.ok(changes >= 10, `${changes} jerks`);
    assert.equal(convulsionFrame(player, enemy), null, 'over with the cast');
  });

  it('let go of the current a few ticks after they are out of it', () => {
    const { world, player, enemy } = shocked();
    while (lastShockAge(player, enemy.id) === null) world.step([]);
    enemy.x = player.x + 400;
    for (let i = 0; i < spell.hitIntervalTicks + 2; i += 1) world.step([]);
    assert.equal(player.magicPhase, 'active');
    assert.equal(lastShockAge(player, enemy.id), null);
  });
});

it('a press can only cut the cast once Kratos is standing on the deck again', () => {
  const at = { magicPhase: 'recovery', magicTicks: spell.exitRecoveryTick } as EntityState;
  assert.equal(magicLiftPx(at), 0);
});

describe('the pixel buffer under the thin lines of the bolt', () => {
  it('a run written pixel by pixel and a long one paint the same pixels and the same bounds', () => {
    for (const w of [1, 8, 9, 40]) {
      const buffer = new PixelBuffer(32, 16);
      buffer.fillStyle(0xff8040);
      buffer.fillRect(-3, 4, w, 2);
      let painted = 0;
      for (let y = 0; y < 16; y += 1) for (let x = 0; x < 32; x += 1) if (buffer.hasPixel(x, y)) painted += 1;
      const visible = Math.max(0, Math.min(32, w - 3));
      assert.equal(painted, visible * 2);
      assert.deepEqual(buffer.drawnBounds(), visible === 0 ? null : { x: 0, y: 4, w: visible, h: 2 });
    }
  });

  it('what was erased is still handed over when the next drawing grows somewhere else', () => {
    const buffer = new PixelBuffer(32, 16);
    buffer.fillStyle(0xffffff);
    buffer.fillRect(2, 2, 3, 3);
    buffer.takePending();
    buffer.clear();
    buffer.fillRect(20, 10, 1, 1);
    buffer.fillRect(22, 12, 1, 1);
    assert.deepEqual(buffer.drawnBounds(), { x: 20, y: 10, w: 3, h: 3 });
    assert.deepEqual(buffer.takePending(), { x: 2, y: 2, w: 21, h: 11 });
  });
});
