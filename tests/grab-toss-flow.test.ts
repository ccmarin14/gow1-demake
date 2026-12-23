import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIG } from '../src/config';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

// Flow of the Toss and the Rip (user: more fluid circle attacks): the way in (no teleport, the choice waits for the
// hand) and the way out (control comes back shortly after the blow and an early press is kept). The hitstop stays on.

const grab = CONFIG.player.grab;
const CANCEL_TICK = grab.toss.releaseTick + grab.toss.cancelTicks;

function setup(distance = 28): { world: World; p: EntityState; victim: EntityState } {
  const world = new World();
  world.loadScenario('level1');
  const p = world.peekEntity(PLAYER_ID) as EntityState;
  const victim = world.peekEntity('legionnaire-deck-1') as EntityState;
  for (const target of world.peekTargets() as EntityState[]) {
    if (target.id !== victim.id) target.x = 5000;
  }
  p.x = 300;
  p.facing = 1;
  victim.x = 300 + distance;
  victim.y = p.y;
  victim.hp = 60;
  return { world, p, victim };
}

function until(world: World, done: () => boolean, limit = 200): number {
  let steps = 0;
  while (!done()) {
    assert.ok(steps < limit, 'the expected state was never reached');
    world.step([]);
    steps += 1;
  }
  return steps;
}

/** Grabs, chooses □ and advances to `phase: tick` of the grab. */
function tossUntil(phase: EntityState['grabPhase'], tick: number): ReturnType<typeof setup> {
  const s = setup();
  s.world.step(['grab']);
  until(s.world, () => s.p.grabPhase === 'hold' && s.p.grabTicks >= 4);
  s.world.step(['light-attack']);
  until(s.world, () => s.p.grabPhase === phase && s.p.grabTicks >= tick);
  return s;
}

const outcomes: Array<{ action: GameAction; name: string; happened: (world: World, p: EntityState) => boolean }> = [
  { action: 'light-attack', name: '□ strikes', happened: (world) => world.snapshot().strike?.id === 'square1' },
  { action: 'heavy-attack', name: '△ strikes', happened: (world) => world.snapshot().strike?.id === 'triangle' },
  { action: 'grab', name: '○ grabs again', happened: (_, p) => p.grabPhase === 'whiff' },
  { action: 'dodge', name: 'dodge rolls', happened: (_, p) => p.rollPhase !== 'none' },
  { action: 'dodge-back', name: 'directional dodge rolls', happened: (_, p) => p.rollPhase !== 'none' },
  { action: 'jump', name: 'jump leaves the ground', happened: (_, p) => !p.grounded && p.vy < 0 },
];

describe('the way into the grab', () => {
  it('the soldier is never pulled to Kratos: from any distance in reach Kratos covers the whole gap', () => {
    for (const distance of [28, 48, 56, grab.reachPx]) {
      const { world, p, victim } = setup(distance);
      world.step(['grab']);
      assert.equal(p.grabPhase, 'hold');
      for (let i = 0; i < 14; i += 1) {
        assert.equal(victim.x, 300 + distance, `distance ${distance}, tick ${i}: he stays where he was`);
        world.step([]);
      }
      assert.equal(victim.x - p.x, grab.holdDistancePx, `distance ${distance}: Kratos arrived`);
    }
  });

  const choices: Array<[GameAction, EntityState['grabPhase']]> = [
    ['light-attack', 'throw'],
    ['heavy-attack', 'break'],
    ['grab', 'pummel'],
  ];
  for (const [action, phase] of choices) {
    it(`${action} pressed during the lunge waits for the hand to reach the neck, and is not lost`, () => {
      const { world, p, victim } = setup(grab.reachPx);
      world.step(['grab']);
      world.step([]);
      world.step([action]);
      assert.equal(p.grabPhase, 'hold', 'he is still on his way');
      assert.ok((p.grabAdvancePx ?? 0) > 0);
      until(world, () => p.grabPhase !== 'hold', 20);
      assert.equal(p.grabPhase, phase);
      assert.equal(p.grabAdvancePx, 0, 'the blow starts with the gap closed');
      assert.equal(p.x, 300 + grab.reachPx - grab.holdDistancePx);
      assert.ok(victim.x >= p.x);
    });
  }
});

describe('the way out of the Toss', () => {
  for (const { action, name, happened } of outcomes) {
    it(`${name} once the cancel window opens`, () => {
      const { world, p } = tossUntil('throw', CANCEL_TICK);
      world.step([action]);
      assert.ok(happened(world, p));
    });

    it(`${name} on the first free tick when pressed just after the release`, () => {
      const { world, p } = tossUntil('throw', grab.toss.releaseTick + 1);
      world.step([action]);
      assert.equal(p.grabPhase, 'throw', 'the throw keeps its weight');
      until(world, () => p.grabPhase !== 'throw' || p.grabTicks >= CANCEL_TICK, 60);
      assert.equal(p.grabPhase, 'throw');
      world.step([]);
      assert.ok(happened(world, p));
    });

    it(`${name} in the recovery that ends the Toss`, () => {
      const { world, p } = tossUntil('recovery', 2);
      world.step([action]);
      assert.ok(happened(world, p));
    });
  }

  it('a press made while the release freezes the world is kept', () => {
    const { world, p } = tossUntil('throw', grab.toss.releaseTick);
    assert.ok(grab.hitstop.toss > 1);
    world.step(['light-attack']);
    assert.equal(p.grabTicks, grab.toss.releaseTick, 'frozen');
    until(world, () => p.grabPhase !== 'throw', 60);
    assert.equal(world.snapshot().strike?.id, 'square1');
  });

  it('the last press wins: a jump after a □ jumps', () => {
    const { world, p } = tossUntil('throw', grab.toss.releaseTick + 1);
    world.step(['light-attack']);
    world.step(['jump']);
    until(world, () => p.grabPhase !== 'throw', 60);
    assert.equal(p.grounded, false);
    assert.equal(world.snapshot().strike ?? null, null);
  });

  it('□ mashed before the whip does not turn into an attack', () => {
    const { world, p } = tossUntil('throw', 4);
    world.step(['light-attack']);
    until(world, () => p.grabPhase === 'throw' && p.grabTicks > CANCEL_TICK + 2);
    assert.equal(world.snapshot().strike ?? null, null);
  });

  it('a button held down since the choice does not cancel by itself', () => {
    const { world, p } = tossUntil('throw', 1);
    for (let i = 0; i < CANCEL_TICK + 10; i += 1) world.step(['light-attack']);
    assert.ok(p.grabPhase === 'throw' || p.grabPhase === 'recovery');
  });

  it('with no press the Toss lasts what it lasted, and the soldier flies the same', () => {
    const run = (press: boolean): { free: number; victimX: number; hp: number } => {
      const { world, p, victim } = tossUntil('throw', CANCEL_TICK);
      let free = -1;
      for (let i = 0; i < 80; i += 1) {
        world.step(press && i === 0 ? ['jump'] : []);
        if (free < 0 && p.grabPhase === 'none') free = i + 1;
      }
      return { free, victimX: victim.x, hp: victim.hp };
    };
    const quiet = run(false);
    const cancelled = run(true);
    assert.equal(quiet.free, grab.throwTicks - CANCEL_TICK + grab.recoveryTicks);
    assert.equal(cancelled.free, 1);
    assert.equal(cancelled.victimX, quiet.victimX);
    assert.equal(cancelled.hp, quiet.hp);
  });

  it('the next grab after a cancel starts clean', () => {
    const { world, p, victim } = tossUntil('throw', CANCEL_TICK);
    world.step(['jump']);
    until(world, () => p.grounded);
    victim.x = 5000;
    world.step(['grab']);
    assert.equal(p.grabPhase, 'whiff');
    assert.equal(p.grabBuffer ?? null, null);
  });
});

/** Grabs, chooses △ and advances to `phase: tick` of the grab. */
function ripUntil(phase: EntityState['grabPhase'], tick: number): ReturnType<typeof setup> {
  const s = setup();
  s.world.step(['grab']);
  until(s.world, () => s.p.grabPhase === 'hold' && s.p.grabTicks >= 4);
  s.world.step(['heavy-attack']);
  until(s.world, () => s.p.grabPhase === phase && s.p.grabTicks >= tick);
  return s;
}

describe('the way out of the Rip', () => {
  const RIP_CANCEL_TICK = grab.ripTick + grab.ripCancelTicks;

  for (const { action, name, happened } of outcomes) {
    it(`${name} once the cancel window opens`, () => {
      const { world, p } = ripUntil('break', RIP_CANCEL_TICK);
      world.step([action]);
      assert.ok(happened(world, p));
    });

    it(`${name} on the first free tick, and not before, when pressed just after the tear`, () => {
      const { world, p } = ripUntil('break', grab.ripTick + 1);
      world.step([action]);
      while (p.grabTicks < RIP_CANCEL_TICK) {
        assert.equal(p.grabPhase, 'break', 'the tear keeps its weight');
        assert.equal(world.snapshot().strike ?? null, null);
        assert.equal(p.rollPhase, 'none');
        assert.ok(p.grounded);
        world.step([]);
      }
      assert.equal(p.grabPhase, 'break');
      world.step([]);
      assert.ok(happened(world, p));
    });

    it(`${name} in the recovery that ends the Rip`, () => {
      const { world, p } = ripUntil('recovery', 2);
      world.step([action]);
      assert.ok(happened(world, p));
    });
  }

  it('a press made while the tear freezes the world is kept', () => {
    const { world, p } = ripUntil('break', grab.ripTick);
    assert.ok(grab.hitstop.rip > 1);
    world.step(['light-attack']);
    assert.equal(p.grabTicks, grab.ripTick, 'frozen');
    until(world, () => p.grabPhase !== 'break', 60);
    assert.equal(world.snapshot().strike?.id, 'square1');
  });

  it('the last press wins: a roll after a □ rolls', () => {
    const { world, p } = ripUntil('break', grab.ripTick + 1);
    world.step(['light-attack']);
    world.step(['dodge']);
    until(world, () => p.grabPhase !== 'break', 60);
    assert.notEqual(p.rollPhase, 'none');
    assert.equal(world.snapshot().strike ?? null, null);
  });

  it('△ mashed before the tear does not turn into an attack, nor does a button held since the choice', () => {
    const mashed = ripUntil('break', 4);
    mashed.world.step(['heavy-attack']);
    until(mashed.world, () => mashed.p.grabPhase === 'break' && mashed.p.grabTicks > RIP_CANCEL_TICK + 2);
    assert.equal(mashed.world.snapshot().strike ?? null, null);

    const held = ripUntil('break', 1);
    for (let i = 0; i < 200 && held.p.grabTicks <= RIP_CANCEL_TICK + 2; i += 1) held.world.step(['heavy-attack']);
    assert.ok(held.p.grabTicks > RIP_CANCEL_TICK + 2);
    assert.equal(held.p.grabPhase, 'break');
  });

  it('with no press the Rip lasts what it lasted; cut short, the kill and what it pays are the same', () => {
    const run = (press: GameAction | null) => {
      const s = setup();
      const { world, p, victim } = s;
      const orbsBefore = p.redOrbs ?? 0;
      world.step(['grab']);
      until(world, () => p.grabPhase === 'hold' && p.grabTicks >= 4);
      world.step(['heavy-attack']);
      const dropped = new Set<string>();
      let free = -1;
      let grabTicks = 0;
      for (let i = 0; i < 140; i += 1) {
        const cut = press !== null && p.grabPhase === 'break' && p.grabTicks === RIP_CANCEL_TICK;
        const before = `${p.grabPhase}${p.grabTicks}`;
        world.step(cut ? [press] : []);
        for (const orb of world.snapshot().orbs) dropped.add(orb.id);
        if (free < 0 && `${p.grabPhase}${p.grabTicks}` !== before) grabTicks += 1;
        if (free < 0 && p.grabPhase === 'none') free = grabTicks;
      }
      return {
        free,
        outcome: {
          kills: world.getCombatStats().totalKills,
          dropped: dropped.size,
          ripped: victim.ripped,
          dead: victim.isDead,
          hp: victim.hp,
          place: [victim.x, victim.y],
          earnedAtLeast: (p.redOrbs ?? 0) - orbsBefore >= grab.orbs.rip,
        },
      };
    };
    const quiet = run(null);
    assert.equal(quiet.free, grab.breakTicks + grab.recoveryTicks - 1, 'ticks from the choice, the frozen ones apart');
    assert.equal(quiet.outcome.kills, 1);
    assert.equal(quiet.outcome.ripped, true);
    assert.ok(quiet.outcome.dropped > 0);
    assert.ok(quiet.outcome.earnedAtLeast);
    for (const action of ['light-attack', 'dodge-back', 'jump'] as const) {
      const cut = run(action);
      assert.equal(cut.free, RIP_CANCEL_TICK, action);
      assert.deepEqual(cut.outcome, quiet.outcome, action);
    }
  });
});

describe('the other circle endings keep their timing', () => {
  it('a press does not cut the recovery after the killing stab', () => {
    const { world, p, victim } = setup();
    world.step(['grab']);
    let tap = false;
    until(
      world,
      () => {
        tap = !tap;
        world.step(tap && p.grabPhase !== 'none' ? ['grab'] : []);
        return p.grabPhase === 'recovery';
      },
      400,
    );
    assert.equal(victim.isDead, true);
    world.step([]);
    world.step(['light-attack']);
    assert.equal(p.grabPhase, 'recovery');
  });

  it('a press does not cut the recovery after the soldier wrenches free, also when the last grab was a Rip', () => {
    const { world, p } = ripUntil('recovery', 2);
    world.step(['jump']);
    until(world, () => p.grounded);
    const other = world.spawnEnemy('legionnaire', p.x + p.facing * 28);
    other.y = p.y;
    world.step(['grab']);
    assert.equal(p.grabPhase, 'hold');
    until(world, () => p.grabPhase === 'recovery');
    world.step([]);
    world.step(['light-attack']);
    assert.equal(p.grabPhase, 'recovery');
  });
});
