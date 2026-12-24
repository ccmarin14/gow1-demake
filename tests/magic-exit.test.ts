import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { PLAYER_ID } from '../src/sim/types';
import type { EntityState, GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';
import { redPaid } from './helpers/orbs';

const spell = CONFIG.player.magic.poseidonsRage;

interface Scene {
  world: World;
  kratos: EntityState;
  enemy: EntityState;
}

function setup(dx = 200): Scene {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const enemy = world.peekTargets()[0] as EntityState;
  kratos.facing = 1;
  enemy.x = kratos.x + dx;
  enemy.hp = 9999;
  return { world, kratos, enemy };
}

/** Casts and steps until the spell is on `phase`, tick `tick`. */
function castTo({ world, kratos }: Scene, phase: EntityState['magicPhase'], tick: number): void {
  world.step(['magic']);
  assert.equal(kratos.magicPhase, 'startup');
  for (let i = 0; i < 100; i += 1) {
    if (kratos.magicPhase === phase && kratos.magicTicks === tick) return;
    world.step([]);
  }
  assert.fail(`never reached ${phase} ${tick}`);
}

const PRESSES: [string, GameAction, (scene: Scene) => boolean][] = [
  ['a light blow', 'light-attack', ({ world }) => world.peekStrike()?.id === 'square1'],
  ['a heavy blow', 'heavy-attack', ({ world }) => world.peekStrike()?.id === 'triangle'],
  ['a grab', 'grab', ({ kratos }) => kratos.grabPhase !== 'none'],
  ['a roll', 'dodge', ({ kratos }) => kratos.rollPhase !== 'none'],
  ['a jump', 'jump', ({ kratos }) => !kratos.grounded],
  ['a guard', 'guard', ({ kratos }) => kratos.guardPhase !== 'none'],
  ['another cast', 'magic', ({ kratos }) => kratos.magicPhase === 'startup'],
];

describe('the end of Poseidon’s Rage gives control back early, like the Toss and the Rip', () => {
  for (const [name, action, happened] of PRESSES) {
    it(`${name} cuts the recovery on the tick it is pressed, once Kratos is back on the deck`, () => {
      const scene = setup();
      castTo(scene, 'recovery', spell.exitRecoveryTick);
      scene.world.step([action]);
      assert.ok(happened(scene), `${name} starts on the press`);
      if (action !== 'magic') assert.equal(scene.kratos.magicPhase, 'none');
      if (action !== 'magic' && action !== 'dodge') assert.equal(scene.kratos.invulTicks, 0, 'the protection of the cast ends with it');
    });

    it(`${name} pressed as the wave dies waits for that moment instead of being lost`, () => {
      const scene = setup();
      castTo(scene, 'active', spell.activeTicks - spell.exitKeepTicks);
      // a guard is held, not pressed
      const held: GameAction[] = action === 'guard' ? ['guard'] : [];
      scene.world.step([action]);
      while (scene.kratos.magicPhase === 'active') scene.world.step(held);
      for (let i = 0; i < spell.exitRecoveryTick; i += 1) {
        assert.equal(scene.kratos.magicPhase, 'recovery');
        assert.ok(!happened(scene));
        scene.world.step(held);
      }
      scene.world.step(held);
      assert.ok(happened(scene), `${name} comes out`);
    });
  }

  it('the last press wins', () => {
    const scene = setup();
    castTo(scene, 'active', spell.activeTicks - 8);
    scene.world.step(['light-attack']);
    scene.world.step([]);
    scene.world.step(['dodge']);
    for (let i = 0; i < 20; i += 1) scene.world.step([]);
    assert.notEqual(scene.kratos.rollPhase, 'none');
    assert.equal(scene.world.peekStrike(), null);
  });

  it('presses made while the bolt still holds him do not count, and the cast takes its 84 ticks', () => {
    const scene = setup();
    castTo(scene, 'active', spell.activeTicks - spell.exitKeepTicks - 2);
    scene.world.step(['light-attack']);
    let ticks = 0;
    while (scene.kratos.magicPhase !== 'none') {
      scene.world.step([]);
      ticks += 1;
    }
    assert.equal(ticks, spell.exitKeepTicks + 1 + spell.recoveryTicks);
    assert.equal(scene.world.peekStrike(), null);
  });

  it('walking does not cut it: with nothing pressed the end is the one it had', () => {
    const scene = setup();
    castTo(scene, 'recovery', spell.exitRecoveryTick);
    for (let i = spell.exitRecoveryTick; i < spell.recoveryTicks; i += 1) {
      assert.equal(scene.kratos.magicPhase, 'recovery');
      scene.world.step(['move-right']);
    }
    assert.equal(scene.kratos.magicPhase, 'none');
  });

  it('another cast that cannot be paid does not cut it', () => {
    const scene = setup();
    castTo(scene, 'recovery', spell.exitRecoveryTick);
    scene.kratos.mp = spell.cost - 1;
    scene.world.step(['magic']);
    assert.equal(scene.kratos.magicPhase, 'recovery');
    assert.equal(scene.kratos.mp, spell.cost - 1);
  });

  it('every shock is dealt however much the player mashes', () => {
    const run = (mash: boolean): number => {
      const scene = setup(5);
      scene.world.step(['magic']);
      const hp = scene.enemy.hp;
      for (let i = 0; i < spell.startupTicks + spell.activeTicks; i += 1) scene.world.step(mash && i % 2 === 1 ? ['light-attack', 'dodge'] : []);
      return hp - scene.enemy.hp;
    };
    assert.equal(run(false), 14 * spell.damagePerHit);
    assert.equal(run(true), run(false));
  });

  describe('in the air', () => {
    const airborne = (): Scene => {
      const scene = setup();
      scene.world.step(['jump']);
      for (let i = 0; i < 12; i += 1) scene.world.step([]);
      castTo(scene, 'recovery', spell.exitRecoveryTick);
      assert.equal(scene.kratos.grounded, false);
      return scene;
    };

    it('a blow cuts it into an air blow', () => {
      const scene = airborne();
      scene.world.step(['light-attack']);
      assert.equal(scene.kratos.magicPhase, 'none');
      assert.ok(scene.world.peekStrike(), 'the air blow starts on the press');
    });

    for (const action of ['jump', 'dodge', 'guard', 'grab'] as const) {
      it(`${action} does nothing up there, so it does not drop him either`, () => {
        const scene = airborne();
        const { y } = scene.kratos;
        scene.world.step([action]);
        assert.equal(scene.kratos.magicPhase, 'recovery');
        assert.equal(scene.kratos.y, y);
      });
    }
  });

  it('one press lands one punch when the spell is cast over a soldier held by the neck', () => {
    for (let wait = 40; wait <= 90; wait += 1) {
      const { world, kratos } = setup(30);
      world.step(['grab']);
      for (let i = 0; i < 9; i += 1) world.step([]);
      assert.equal(kratos.grabPhase, 'hold');
      world.step(['magic']);
      for (let i = 0; i < wait; i += 1) world.step([]);
      world.step(['grab']);
      world.step(['grab']);
      for (let i = 0; i < 60; i += 1) world.step([]);
      assert.equal(redPaid(world), CONFIG.player.grab.orbs.pummelPerHit, `pressed ${wait} ticks after the cast`);
    }
  });
});
