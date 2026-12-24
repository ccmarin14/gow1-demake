import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { ownsMagic } from '../src/sim/magic';
import type { GameAction } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { MenuFlow } from '../src/ui/menu/menuFlow';
import { clearBlock, closed, enterBlockTwo, fighting, killAll, living, load, steps, until } from './helpers/blocks';

const { x: ALTAR_X, givingTicks, skipFromTick } = CONFIG.map.level1.altar;
const COST = CONFIG.player.magic.poseidonsRage.cost;

/** Block 2 won and its seal gone. */
function winBlockTwo() {
  const game = enterBlockTwo();
  clearBlock(game.world);
  until(game.world, () => !closed(game.world));
  return game;
}

/** Kratos has just touched the altar. */
function touchAltar(way: GameAction[] = ['move-right']) {
  const game = winBlockTwo();
  until(game.world, () => game.world.peekAltar()?.phase === 'giving', way);
  return game;
}

function takeMagic() {
  const game = touchAltar();
  until(game.world, () => game.world.peekAltar()?.phase === 'spent');
  return game;
}

/** Everything the world holds but the buttons. */
const stateOf = (world: World) => {
  const { checksum: _checksum, input: _input, ...rest } = world.snapshot();
  return JSON.stringify(rest);
};

describe('the magic of level1 before the altar', () => {
  it('does nothing when it is pressed, whatever Kratos is doing, and says so once per press', () => {
    const doing: Record<string, GameAction[]> = { standing: [], striking: ['light-attack'], jumping: ['jump'], rolling: ['dodge-right'], guarding: ['guard'] };
    for (const [name, first] of Object.entries(doing)) {
      const [quiet, pressing] = [load(), load()];
      quiet.world.step(first);
      pressing.world.step(first);
      let told = 0;
      for (let i = 0; i < 60; i += 1) {
        const held: GameAction[] = first.includes('guard') ? ['guard'] : [];
        quiet.world.step(held);
        pressing.world.step(i >= 2 && i < 12 ? [...held, 'magic'] : held);
        if (pressing.world.consumeMagicDenied()) told += 1;
        assert.equal(stateOf(pressing.world), stateOf(quiet.world), `${name}, tick ${i}`);
      }
      assert.equal(told, 1, name);
    }
  });

  it('is there from the start in every other scenario', () => {
    for (const scenario of ['movement', 'deck', 'magic', 'arena', 'waves', 'hydra', 'checkpoint']) {
      const { world, kratos } = load(scenario);
      assert.equal(ownsMagic(kratos()), true, scenario);
      world.step(['magic']);
      assert.equal(kratos().magicPhase, 'startup', scenario);
      assert.equal(world.consumeMagicDenied(), false);
      assert.equal(world.peekAltar(), null);
    }
  });

  it('is not missed for lack of mana: Kratos owns it even when he cannot pay it', () => {
    const { world, kratos } = load('movement');
    kratos().mp = COST - 1;
    world.step(['magic']);
    assert.equal(kratos().magicPhase, 'none');
    assert.equal(ownsMagic(kratos()), true);
    assert.equal(world.consumeMagicDenied(), false);
  });

  it('leaves no blue orbs behind the dead, and the same red and green ones', () => {
    const drops = (scenario: string) => {
      const { world, kratos } = load(scenario);
      kratos().x = 60;
      world.spawnEnemy('legionnaire', 330, -1);
      killAll(world);
      world.step([]);
      const count = (type: string) => world.peekOrbs().filter((orb) => orb.type === type).length;
      return { red: count('red'), green: count('green'), blue: count('blue') };
    };
    const { red, green, blue } = CONFIG.economy.orbs.dropPerLegionnaire;
    assert.ok(blue > 0);
    assert.deepEqual(drops('level1'), { red, green, blue: 0 });
    assert.deepEqual(drops('legionnaire'), { red: red * 2, green: green * 2, blue: blue * 2 }, 'two die there');
  });
});

describe('the altar', () => {
  it('is dark until block 2 is won: Kratos cannot take the magic before', () => {
    const { world, kratos } = enterBlockTwo();
    assert.equal(world.peekAltar()?.phase, 'asleep');
    kratos().x = ALTAR_X;
    steps(world, 1);
    assert.equal(world.peekAltar()?.phase, 'asleep');
    clearBlock(world);
    until(world, () => !closed(world));
    assert.equal(world.peekAltar()?.phase, 'lit');
  });

  for (const [name, way] of Object.entries({ walking: ['move-right'], rolling: ['move-right', 'dodge-right'] }) as [string, GameAction[]][]) {
    it(`stops Kratos when he gets to it ${name}, and gives him the magic with all its mana`, () => {
      const { world, kratos } = touchAltar(way);
      kratos().mp = 10;
      kratos().hp = 60;
      const { hp } = kratos();
      const lasted = until(world, () => world.peekAltar()!.phase !== 'giving', ['move-left'], () => {
        const { vx, grounded, rollPhase, guardPhase } = kratos();
        assert.deepEqual({ vx, grounded, rollPhase, guardPhase }, { vx: 0, grounded: true, rollPhase: 'none', guardPhase: 'none' });
        if (world.peekAltar()!.phase === 'giving') assert.equal(ownsMagic(kratos()), false);
      });
      assert.ok(Math.abs(lasted - givingTicks) <= 1, `${lasted}`);
      assert.equal(kratos().x, ALTAR_X, 'he ends in the middle');
      assert.deepEqual([kratos().mp, kratos().hp, ownsMagic(kratos())], [kratos().maxMp, hp, true]);
      world.step(['move-left']);
      steps(world, 5, ['move-left']);
      assert.ok(kratos().x < ALTAR_X, 'he has the controls back');
      world.step([]);
      world.step(['magic']);
      assert.equal(kratos().magicPhase, 'startup');
      assert.equal(kratos().mp, kratos().maxMp - COST);
    });
  }

  it('waits for him to come down, and cuts the blow he was giving', () => {
    const { world, kratos } = winBlockTwo();
    Object.assign(kratos(), { x: ALTAR_X, y: 200, vy: 0, grounded: false });
    world.step([]);
    assert.equal(world.peekAltar()?.phase, 'lit');
    until(world, () => world.peekAltar()?.phase === 'giving');
    const striking = winBlockTwo();
    striking.kratos().x = ALTAR_X - 20;
    striking.world.step(['light-attack']);
    until(striking.world, () => striking.world.peekAltar()?.phase === 'giving', ['move-right']);
    assert.equal(striking.world.peekStrike(), null);
  });

  it('can be cut short with any button of the fight, not with one that was already down', () => {
    const { world, kratos } = touchAltar(['move-right', 'light-attack']);
    steps(world, skipFromTick + 5, ['light-attack']);
    assert.equal(world.peekAltar()?.phase, 'giving', 'held since before');
    world.step([]);
    world.step(['jump']);
    assert.equal(world.peekAltar()?.phase, 'spent');
    assert.deepEqual([ownsMagic(kratos()), kratos().mp], [true, kratos().maxMp]);
    steps(world, 3, ['jump']);
    assert.ok(kratos().grounded, 'the button that cut it does nothing else');
  });

  it('does not keep an R1 pressed meanwhile for the fight that comes next', () => {
    const { world, kratos } = touchAltar();
    steps(world, skipFromTick + 5);
    world.step(['counter']);
    until(world, () => world.peekAltar()?.phase === 'spent');
    steps(world, 5, [], () => assert.deepEqual([kratos().guardPhase, kratos().parryActive], ['none', false]));
  });

  it('does not end by itself because the player was mashing when he got there', () => {
    const { world } = touchAltar();
    for (let i = 0; i < skipFromTick - 2; i += 1) world.step(i % 2 ? ['light-attack'] : []);
    assert.equal(world.peekAltar()?.phase, 'giving');
  });

  it('lets the orbs of the last fight reach him meanwhile', () => {
    const { world, kratos } = touchAltar();
    world.spawnOrbs(kratos().x + 30, 240, 3, 0);
    const { redOrbs } = kratos();
    steps(world, givingTicks - 5);
    assert.ok(kratos().redOrbs > redOrbs);
  });

  it('is told in the snapshot, only where there is one', () => {
    assert.equal(touchAltar().world.snapshot().altar?.phase, 'giving');
    assert.equal('altar' in load('deck').world.snapshot(), false);
  });
});

describe('the magic once taken', () => {
  it('stays after dying and after going back from the pause, with all its mana', () => {
    for (const dies of [true, false]) {
      const { world, kratos } = takeMagic();
      kratos().mp = 0;
      if (dies) {
        Object.assign(kratos(), { hp: 0, isDead: true });
        steps(world, 5);
        world.step(['restart']);
      } else {
        world.respawnAtCheckpoint();
      }
      assert.deepEqual([ownsMagic(kratos()), kratos().mp, kratos().x], [true, kratos().maxMp, 520]);
      world.step([]);
      world.step(['magic']);
      assert.equal(kratos().magicPhase, 'startup');
      // block 2 again: the altar has nothing more to give
      until(world, () => fighting(world), ['move-right']);
      clearBlock(world);
      until(world, () => !closed(world));
      until(world, () => kratos().x > ALTAR_X + 60, ['move-right'], () => assert.equal(world.peekAltar()?.phase, 'asleep'));
    }
  });

  it('is lost with a block he restarts before he has it: the altar waits again for the end of block 2', () => {
    const { world, kratos } = touchAltar();
    world.respawnAtCheckpoint();
    assert.equal(world.peekAltar()?.phase, 'asleep');
    assert.equal(ownsMagic(kratos()), false);
  });

  it('is taken away when the level restarts and when a new game starts', () => {
    const { world, kratos } = takeMagic();
    world.reset();
    assert.deepEqual([ownsMagic(kratos()), world.peekAltar()?.phase], [false, 'asleep']);
    const again = takeMagic();
    const menu = new MenuFlow(again.world);
    again.world.step(['pause']);
    menu.update(17, { held: new Set() });
    assert.equal(menu.view()?.ctx.hasMagic, true, 'the menus read the same');
    (menu as unknown as { run(action: 'to-title'): void }).run('to-title');
    assert.equal(ownsMagic(again.kratos()), false);
    menu.update(17, { held: new Set() });
    assert.equal(menu.view()?.ctx.hasMagic, false);
  });

  it('makes the dead leave blue orbs', () => {
    const { world } = takeMagic();
    until(world, () => living(world).length > 0);
    const fallen = living(world).length;
    killAll(world);
    world.step([]);
    assert.equal(world.peekOrbs().filter((orb) => orb.type === 'blue').length, CONFIG.economy.orbs.dropPerLegionnaire.blue * fallen);
  });
});

describe('after the altar', () => {
  it('Kratos is not trapped: once block 3 is won he walks back to the stern and on to the last block', () => {
    const { world, kratos } = takeMagic();
    until(world, () => fighting(world));
    clearBlock(world);
    until(world, () => kratos().x <= 30, ['move-left']);
    until(world, () => kratos().x >= 1290, ['move-right']);
    assert.equal(world.getFlowState(), 'playing');
  });
});
