import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { ArcherActor } from '../src/entities/archerArt';
import { airHookWorld, grabBladePoint, grabBladeAngle, kratosAnchorWorld, kratosGrabFrameKey, victimAnchorWorld, victimPose } from '../src/scene/grabPose';
import { getLegionnaireFrameKey } from '../src/scene/legionnaireFrames';
import { TossChainMotion } from '../src/scene/tossChain';
import { archerAt } from '../src/sim/scenarios';
import { checksumOf } from '../src/sim/checksum';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

/** The air grab: Circle with Kratos and an enemy both in the air (D-70). */

const { air } = CONFIG.player.grab;
const FLOOR = 262;

interface Shot {
  k: EntityState;
  v: EntityState;
  /** Where he is drawn, and with which picture. */
  x: number;
  y: number;
  key: string;
  blows: string[];
}

interface Setup {
  facing?: 1 | -1;
  hp?: number;
  kind?: 'legionnaire' | 'archer';
  /** Height of each over the deck and how far ahead the enemy is (px). */
  up?: number;
  over?: number;
  ahead?: number;
}

function start({ facing = 1, hp = 60, kind = 'legionnaire', up = 50, over = 20, ahead = 34 }: Setup = {}) {
  const world = new World();
  world.loadScenario('deck');
  const k = world.peekEntity(PLAYER_ID) as EntityState;
  let v = world.peekEntity('legionnaire-deck-1') as EntityState;
  if (kind === 'archer') Object.assign(v, archerAt(v.id, 0, FLOOR), { post: undefined });
  v = world.peekEntity(v.id) as EntityState;
  Object.assign(k, { x: 300, y: FLOOR - up, facing, grounded: false, vy: 0 });
  Object.assign(v, { x: 300 + facing * ahead, y: FLOOR - up - over, vy: 0, vx: 0, grounded: false, aiState: 'juggle', aiTicks: 0, hp, facing: -facing });
  const archer = new ArcherActor();
  let frame = 0;
  const step = (actions: GameAction[] = []): Shot => {
    world.step(actions);
    frame += 1;
    const pose = victimPose(k, v);
    const key = kind === 'archer' ? archer.see(v, k, frame).key : pose?.textureKey ?? getLegionnaireFrameKey(v);
    return { k: { ...k }, v: { ...v }, x: pose?.x ?? v.x, y: pose?.y ?? v.y, key, blows: world.consumeContacts().map((c) => c.blow) };
  };
  const play = (ticks: number, first: GameAction[] = ['grab']): Shot[] => Array.from({ length: ticks }, (_, i) => step(i === 0 ? first : []));
  return { world, k, v, step, play };
}

const at = (shots: Shot[], tick: number): Shot => {
  const shot = shots.find((s) => s.k.grabPhase === 'airgrab' && s.k.grabTicks === tick);
  assert.ok(shot, `tick ${tick} of the air grab`);
  return shot;
};

describe('the air grab', () => {
  it('catches him, stabs him, swings him out on the chains, pulls him back and punches him down', () => {
    for (const facing of [1, -1] as const) {
      const { play, world } = start({ facing });
      const shots = play(80);
      assert.equal(shots[0].k.grabPhase, 'airgrab');
      assert.equal(world.peekStrike(), null, 'it is not the harpoon');
      const ahead = (tick: number): number => (at(shots, tick).x - at(shots, tick).k.x) * facing;
      assert.equal(at(shots, air.stabTick - 1).v.hp, 60);
      assert.equal(at(shots, air.stabTick).v.hp, 60 - air.stabDamage);
      const far = Math.round((air.swingTick + air.punchTick) / 2);
      assert.ok(ahead(far) > ahead(air.swingTick) + 40, 'swung away');
      assert.ok(ahead(air.punchTick) < ahead(far) - 40, 'and pulled back');
      assert.equal(at(shots, air.punchTick).v.hp, 60 - air.stabDamage - air.punchDamage);
      const deck = shots.findIndex((s) => s.blows.includes('harpoonSlam'));
      assert.ok(deck > 0, 'the deck sounds and shakes as in the harpoon');
      assert.equal(shots[deck].v.hp, 60 - air.stabDamage - air.punchDamage - air.slamDamage);
      assert.ok(shots.slice(deck).some((s) => s.v.y < FLOOR - 12), 'and he bounces off it');
    }
  });

  it('is, tick by tick, the one of GIF 50: what Circle does from the deck does not touch it (D-72)', () => {
    const trace = ([1, -1] as const).flatMap((facing) => (['legionnaire', 'archer'] as const).flatMap((kind) => {
      const { step } = start({ facing, kind, hp: 90 });
      return Array.from({ length: 130 }, (_, i) => {
        const { k, v } = step(i % 12 === 0 ? ['grab'] : []);
        return [k.grabPhase, k.grabTicks, k.x, k.y, v.aiState, v.x, v.y, v.hp, v.drivenDown ?? ''].map((n) => (typeof n === 'number' ? Math.round(n * 100) : n));
      });
    }));
    assert.equal(checksumOf(trace), '7ddacd85');
  });

  it('holds both in the air until the punch, and nobody can hit Kratos meanwhile', () => {
    const shots = start().play(80);
    const held = shots.filter((s) => s.k.grabPhase === 'airgrab' && s.k.grabTicks >= air.reachTicks && s.k.grabTicks < air.punchTick);
    assert.ok(held.length >= air.punchTick - air.reachTicks);
    assert.equal(new Set(held.map((s) => s.k.y)).size, 1);
    assert.ok(held.every((s) => s.k.invulTicks > 0 && s.v.aiState === 'grabbed'));
  });

  it('catches again whoever has bounced, as many times as Circle is pressed', () => {
    const { step } = start({ hp: 400 });
    let grabs = 0;
    let before = 'none';
    let press = true;
    for (let i = 0; i < 400; i += 1) {
      const { k, v } = step(press ? ['grab'] : []);
      if (k.grabPhase === 'airgrab' && before !== 'airgrab') grabs += 1;
      before = k.grabPhase;
      press = !press && v.drivenDown === 'bounced' && v.vy < 0;
      if (k.grounded) break;
    }
    assert.ok(grabs >= 2, `${grabs} grabs without touching the deck`);
  });

  it('keeps the press made during the pull and runs it as soon as the punch has had its weight', () => {
    const { step } = start();
    let shot = step(['grab']);
    while (shot.k.grabTicks < air.punchTick - 6) shot = step();
    step(['light-attack']);
    let ticks = 0;
    while (shot.k.grabPhase === 'airgrab' && ticks < 80) {
      shot = step();
      ticks += 1;
    }
    assert.ok(ticks < 30, 'the press is not lost and cuts the follow-through');
  });

  it('kills only on the deck, and the dead stay lying', () => {
    const shots = start({ hp: 8 }).play(110);
    assert.equal(at(shots, air.punchTick).v.isDead, false);
    const died = shots.findIndex((s) => s.v.isDead);
    assert.ok(died > 0 && shots[died].v.y === FLOOR);
    assert.deepEqual([...new Set(shots.slice(died).map((s) => s.key))], ['legionnaire-death-02']);
  });

  it('works on the archers, in their own drawings', () => {
    const shots = start({ kind: 'archer', hp: 200 }).play(100);
    assert.equal(at(shots, air.stabTick).v.hp, 200 - air.stabDamage);
    assert.ok(shots.every((s) => s.key.startsWith('archer-')), 'never the soldier');
    assert.equal(shots.at(-1)?.v.hp, 200 - air.stabDamage - air.punchDamage - air.slamDamage);
    assert.equal(shots.at(-1)?.v.grounded, true);
  });

  it('is only for who is in the air within reach of his hand: farther it is still the harpoon, and from the deck always', () => {
    const far = start({ ahead: air.reachPx + 20 });
    far.play(2);
    assert.equal(far.k.grabPhase, 'none');
    assert.equal(far.world.peekStrike()?.id, 'harpoon');
    const deck = start({ up: 0, over: 40 });
    deck.k.grounded = true;
    deck.play(2);
    assert.equal(deck.k.grabPhase, 'none');
    assert.equal(deck.world.peekStrike()?.id, 'harpoon');
  });

  it('keeps the bodies in touch: hand on the neck, blade in the body, chains to the waist, fist on him', () => {
    for (const facing of [1, -1] as const) {
      const { step, k, v } = start({ facing });
      const motion = new TossChainMotion();
      const near = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
      let shot = step(['grab']);
      let frame = 0;
      for (; shot.k.grabTicks <= air.punchTick; shot = step()) {
        const t = k.grabTicks;
        const key = kratosGrabFrameKey(k) as string;
        const view = motion.update({ player: k, victim: v, frameKey: key, frame: (frame += 1) });
        const pose = victimPose(k, v);
        if (t >= air.reachTicks + 4 && t < air.stabTick) {
          assert.ok(near(victimAnchorWorld(pose!, 'neck')!, kratosAnchorWorld(k, key, 'farHand')!) <= 6, `hand on the neck at ${t}`);
        }
        if (t === air.stabTick + 3) {
          const tip = grabBladePoint(k, key, grabBladeAngle(k), 1);
          const [neck, pelvis] = [victimAnchorWorld(pose!, 'neck')!, victimAnchorWorld(pose!, 'pelvis')!];
          assert.ok(near(tip, [(neck[0] + pelvis[0]) / 2, (neck[1] + pelvis[1]) / 2]) <= 12, 'blade in the chest');
        }
        const swinging = t >= air.swingTick && t < air.punchTick;
        assert.equal(view !== null, swinging, `chains out only on the swing (${t})`);
        if (swinging) assert.ok(near(airHookWorld(k, t), victimAnchorWorld(pose!, 'pelvis')!) < 0.01);
        if (t === air.punchTick) {
          const fist = kratosAnchorWorld(k, key, 'hand')!;
          assert.ok(near(fist, victimAnchorWorld({ x: shot.x, y: shot.y, textureKey: shot.key, flipX: facing === 1, depth: 0 }, 'pelvis')!) <= 16, 'the fist meets him');
          break;
        }
      }
    }
  });

  it('never jumps from one tick to the next, nor shows a picture for a single tick', () => {
    const shots = start().play(130);
    const middle = (s: Shot): [number, number] => {
      const pelvis = victimAnchorWorld({ x: s.x, y: s.y, textureKey: s.key, flipX: true, depth: 0 }, 'pelvis');
      return pelvis ? [pelvis[0], pelvis[1]] : [s.x, s.y - 20];
    };
    for (let i = 1; i < shots.length; i += 1) {
      const [a, b] = [middle(shots[i - 1]), middle(shots[i])];
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= 20, `${i}: ${shots[i - 1].key} -> ${shots[i].key}, ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(1)} px`);
      assert.ok(Math.abs(shots[i].k.y - shots[i - 1].k.y) <= 10, `Kratos at ${i}`);
    }
    const runs = shots.map((s) => s.key).join(' ').match(/(\S+)( \1(?=\s|$))*/g) ?? [];
    assert.ok(runs.every((run) => run.split(' ').length > 1), runs.map((r) => `${r.split(' ')[0]}x${r.split(' ').length}`).join(' '));
  });
});
