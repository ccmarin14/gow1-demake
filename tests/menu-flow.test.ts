import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { World } from '../src/sim/world';
import { PLAYER_ID, type GameAction } from '../src/sim/types';
import { MenuFlow, type FlowInput } from '../src/ui/menu/menuFlow';
import { pauseItems } from '../src/ui/menu/menuModel';
import { MENU_TIMING, type MenuKey, type MenuTarget } from '../src/ui/menu/menuNav';

const TICK = 1000 / 60;

/** Plays the way ShellScene does: the menu takes the controls while it is open, the world gets the rest. */
class Game {
  world = new World();
  flow: MenuFlow;
  cues: string[] = [];
  constructor(scenario?: string) {
    if (scenario) this.world.loadScenario(scenario);
    this.flow = new MenuFlow(this.world);
    this.frame();
  }
  frame(keys: MenuKey[] = [], actions: GameAction[] = [], tap?: MenuTarget, ms = TICK): this {
    const input: FlowInput = { held: new Set(keys), tap, touch: true, wake: keys.length > 0 };
    for (const event of this.flow.update(ms, input)) if (event.type === 'sound') this.cues.push(event.cue);
    this.world.step(this.flow.filterActions(actions));
    // the world may have just paused or ended: the menu appears on the same frame
    this.flow.sync();
    return this;
  }
  frames(count: number, actions: GameAction[] = []): this {
    for (let i = 0; i < count; i += 1) this.frame([], actions);
    return this;
  }
  tap(target: MenuTarget): this {
    return this.frame([], [], target).frame();
  }
  pause(): this {
    return this.frame([], ['pause']).frames(MENU_TIMING.pauseIn);
  }
  start(): this {
    return this.tap({ kind: 'gate' }).tap({ kind: 'item', index: 0 });
  }
  get kratos() {
    return this.world.peekEntity(PLAYER_ID)!;
  }
}
const item = (index: number): MenuTarget => ({ kind: 'item', index });
const accept: MenuTarget = { kind: 'dialog', index: 1 };

describe('title', () => {
  it('waits for the first gesture, and any key will do', () => {
    const game = new Game();
    assert.equal(game.flow.view()?.state.screen, 'gate');
    game.flow.update(TICK, { held: new Set(), touch: false, wake: true });
    assert.equal(game.flow.view()?.state.screen, 'title');
  });

  it('takes the first key only to wake up, even if it is the one that chooses', () => {
    const game = new Game().frame();
    for (let i = 0; i < 6; i += 1) game.frame(['confirm']);
    game.frames(3);
    assert.equal(game.world.getFlowState(), 'title');
    assert.equal(game.flow.view()?.state.screen, 'title');
    assert.deepEqual(game.cues, ['thunder']);
  });

  it('answers the first gesture with a lightning flash that dies away, and only that one', () => {
    const game = new Game();
    assert.equal(game.flow.view()!.flash, 0);
    game.frame([], [], { kind: 'gate' });
    const seen = [game.flow.view()!.flash];
    for (let i = 0; i < MENU_TIMING.thunder; i += 1) seen.push(game.frame().flow.view()!.flash);
    assert.ok(seen[0] > 0.9);
    assert.ok(seen.every((value, i) => i === 0 || value < seen[i - 1] || value === 0));
    assert.equal(seen.at(-1), 0);
    game.tap(item(0)).pause().tap(item(3)).tap(accept);
    assert.equal(game.flow.view()!.state.screen, 'title');
    assert.equal(game.flow.view()!.flash, 0, 'coming back is not a first gesture');
  });

  it('does not start the game with the buttons of the game', () => {
    const game = new Game();
    for (const action of ['jump', 'context-action', 'restart', 'light-attack'] as GameAction[]) {
      game.world.step([action]);
      game.world.step([]);
      assert.equal(game.world.getFlowState(), 'title', action);
    }
  });

  it('continues into the game from the same deck: nothing is loaded again', () => {
    const game = new Game();
    const before = game.kratos;
    game.start();
    assert.equal(game.world.getFlowState(), 'playing');
    assert.equal(game.kratos, before);
    assert.ok(!game.flow.open);
  });

  it('lets the menu fade before the HUD comes in, and gives control at once', () => {
    const game = new Game().tap({ kind: 'gate' });
    assert.equal(game.flow.hudEntrance, 0);
    game.frame([], [], item(0));
    const x = game.kratos.x;
    const seen: number[] = [];
    for (let i = 0; i < MENU_TIMING.hudTo + 5; i += 1) {
      game.frame([], ['move-right']);
      seen.push(game.flow.hudEntrance);
    }
    assert.ok(game.kratos.x > x + 20);
    assert.equal(seen[MENU_TIMING.hudFrom - 5], 0);
    assert.equal(seen.at(-1), 1);
    assert.ok(seen.every((value, i) => i === 0 || value >= seen[i - 1]));
    assert.equal(game.flow.view(), null);
  });
});

describe('scenarios and the harness (D-30)', () => {
  it('enter without menus and with the whole HUD, even from the title', () => {
    const game = new Game();
    game.world.loadScenario('movement');
    game.frame();
    assert.equal(game.flow.view(), null);
    assert.equal(game.flow.hudEntrance, 1);
    assert.deepEqual(game.flow.filterActions(['jump']), ['jump']);
  });
});

describe('pause', () => {
  it('opens with the pause button, freezes the world and resumes where it was', () => {
    const game = new Game('legionnaire').frames(20).pause();
    assert.equal(game.flow.view()?.state.screen, 'pause');
    const { frame } = game.world;
    game.frames(30, ['jump', 'light-attack']);
    assert.equal(game.world.frame, frame);
    game.tap(item(0)).frames(3);
    assert.equal(game.world.getFlowState(), 'playing');
    assert.ok(game.world.frame > frame);
  });

  it('does not let the button that resumed reach Kratos until it is released', () => {
    const game = new Game('movement').pause();
    game.frame(['confirm'], ['jump']);
    for (let i = 0; i < 20; i += 1) game.frame([], ['jump']);
    assert.ok(game.kratos.grounded, 'still held: he does not jump');
    game.frame().frame([], ['jump']).frame([], ['jump']);
    assert.ok(!game.kratos.grounded);
  });

  it('closes with the pause button without opening again while it is held', () => {
    const game = new Game('movement').pause();
    for (let i = 0; i < 20; i += 1) game.frame(['start'], ['pause']);
    assert.equal(game.world.getFlowState(), 'playing');
  });

  it('shows what Kratos has now', () => {
    const game = new Game('checkpoint');
    const player = (game.world as unknown as { entities: { id: string; redOrbs?: number; gorgonEyes?: number }[] }).entities.find((e) => e.id === PLAYER_ID)!;
    player.redOrbs = 125;
    player.gorgonEyes = 2;
    game.pause();
    assert.deepEqual(game.flow.view()!.status, { redOrbs: 125, gorgonEyes: 2, phoenixFeathers: 0, checkpoint: null });
    assert.equal(game.flow.view()!.ctx.hasMagic, true, 'only level1 starts without it');
  });

  it('counts the same time on a fast screen and on a slow one', () => {
    const ticksAfter = (ms: number) => {
      const game = new Game('movement').pause();
      const before = game.flow.view()!.state.screenTicks;
      for (let t = 0; t < 500 - 0.001; t += ms) game.frame([], [], undefined, ms);
      return game.flow.view()!.state.screenTicks - before;
    };
    assert.ok(Math.abs(ticksAfter(1000 / 120) - 30) <= 1);
    assert.ok(Math.abs(ticksAfter(1000 / 30) - 30) <= 1);
  });

  it('does not lose a press or a tap shorter than a tick', () => {
    const game = new Game('movement').pause();
    game.frame(['down'], [], undefined, 4).frame([], [], undefined, 4).frame([], [], undefined, 20);
    assert.equal(game.flow.view()!.state.focus.tabs[0], 1);
    game.frame([], [], { kind: 'tab', index: 1 }, 1).frame([], [], undefined, 20);
    assert.equal(game.flow.view()!.state.tab, 1);
  });
});

describe('going back', () => {
  const reachCheckpoint = () => {
    const game = new Game('checkpoint');
    assert.ok(game.world.activateCheckpoint(game.world.peekCheckpoints()[0].id));
    return game;
  };

  it('returns to the checkpoint without restarting the level (it used to restart it with Kratos alive)', () => {
    const game = reachCheckpoint();
    const { frame } = game.world;
    game.frames(60, ['move-right']);
    const before = game.kratos;
    const checkpoint = game.world.getActiveCheckpoint()!;
    assert.ok(Math.abs(before.x - checkpoint.x) > 5 || game.world.frame > frame);
    game.pause().tap(item(2));
    assert.equal(game.flow.view()!.state.dialog?.confirm.title, '¿VOLVER ATRÁS?');
    assert.equal(game.world.getFlowState(), 'paused', 'nothing happens before the answer');
    game.tap(accept);
    assert.equal(game.world.getFlowState(), 'playing');
    assert.equal(game.kratos, before, 'the same game goes on');
    assert.ok(Math.abs(game.kratos.x - checkpoint.x) < 2);
    assert.equal(game.world.getActiveCheckpoint()?.id, checkpoint.id);
    assert.ok(game.world.frame >= 60);
  });

  it('leaves the blow in progress behind', () => {
    const game = reachCheckpoint().frames(5);
    game.frame([], ['light-attack']).frames(3);
    assert.ok(game.world.peekStrike());
    game.pause().tap(item(2)).tap(accept);
    assert.equal(game.world.peekStrike(), null);
  });

  it('restarts the level only when there is no checkpoint, and says so', () => {
    const game = new Game('legionnaire').frames(40, ['move-right']).pause();
    const before = game.kratos;
    game.tap(item(2));
    assert.equal(game.flow.view()!.state.dialog?.confirm.title, '¿REINICIAR NIVEL?');
    game.tap(accept);
    assert.notEqual(game.kratos, before);
    assert.ok(game.world.frame < 5);
    assert.equal(game.world.getFlowState(), 'playing');
  });

  it('in the level, offers the start of the block once Kratos has gone into it', () => {
    const game = new Game('level1').frames(5).pause();
    const label = () => pauseItems(game.flow.view()!.ctx)[2].label;
    assert.equal(label(), 'REINICIAR NIVEL');
    game.tap(item(0)).frames(60, ['move-right']);
    assert.ok(game.world.peekWave(), 'the block has closed');
    game.kratos.redOrbs = 40;
    game.pause();
    assert.equal(label(), 'VOLVER AL PUNTO DE CONTROL');
    assert.equal(game.flow.view()!.status.checkpoint, 'Popa de la Nave');
    game.tap(item(2)).tap(accept);
    assert.equal(game.world.getFlowState(), 'playing');
    assert.deepEqual([game.kratos.x, game.kratos.redOrbs, game.world.peekTargets().length], [100, 40, 0]);
    game.pause();
    assert.equal(label(), 'VOLVER AL PUNTO DE CONTROL', 'still the same point');
  });

  it('ignores the restart button while paused', () => {
    const game = new Game('legionnaire').frames(10).pause();
    const before = game.kratos;
    game.world.step(['restart']);
    assert.equal(game.world.getFlowState(), 'paused');
    assert.equal(game.kratos, before);
  });

  it('goes to a fresh title that does not ask for the first touch again', () => {
    const game = new Game('legionnaire').frames(40, ['move-right']).pause();
    game.tap(item(3)).tap(accept);
    assert.equal(game.world.getFlowState(), 'title');
    assert.equal(game.flow.view()!.state.screen, 'title');
    assert.equal(game.flow.hudEntrance, 0);
    assert.equal(game.world.frame, 0);
    game.tap(item(0)).frames(5);
    assert.equal(game.world.getFlowState(), 'playing');
  });
});

describe('options', () => {
  const fight = { effects: 3, ambience: 5, shake: 1, flashes: 0, buttons: 0 };

  it('opens from the title and the pause with what the device remembers', () => {
    const world = new World();
    const flow = new MenuFlow(world, { settings: fight });
    const none: FlowInput = { held: new Set(), touch: true };
    for (const tap of [{ kind: 'gate' }, item(2)] as MenuTarget[]) {
      flow.update(TICK, { ...none, tap });
      flow.update(TICK, none);
    }
    assert.equal(flow.view()!.state.screen, 'options');
    assert.deepEqual(flow.view()!.state.settings, fight);
  });

  it('keeps a change when the menu opens again, wherever it was made', () => {
    const game = new Game('legionnaire').pause().tap(item(1));
    assert.equal(game.flow.view()!.state.screen, 'options');
    game.tap({ kind: 'setting', index: 0, step: -1 });
    assert.equal(game.flow.settings.effects, 7);
    game.frame(['back']).frame().tap(item(0)).frames(10).pause();
    assert.equal(game.flow.view()!.state.settings.effects, 7);
    game.tap(item(3)).tap(accept).tap(item(2));
    assert.equal(game.flow.view()!.state.settings.effects, 7);
  });
});

describe('who has the controls', () => {
  it('tells when the menu opens and closes, once each', () => {
    const seen: boolean[] = [];
    const world = new World();
    const flow = new MenuFlow(world, { onToggle: (open) => seen.push(open) });
    const none: FlowInput = { held: new Set(), touch: true };
    flow.update(TICK, none);
    flow.update(TICK, { ...none, tap: { kind: 'gate' } });
    flow.update(TICK, { ...none, tap: item(0) });
    for (let i = 0; i < 100; i += 1) flow.update(TICK, none);
    world.step(['pause']);
    flow.sync();
    assert.deepEqual(seen, [true, false, true]);
  });
});
