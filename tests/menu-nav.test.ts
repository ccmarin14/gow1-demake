import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_SETTINGS, type MenuContext } from '../src/ui/menu/menuModel';
import {
  MENU_TIMING,
  openPause,
  openTitle,
  stepMenu,
  type MenuEvent,
  type MenuKey,
  type MenuState,
  type MenuTarget,
} from '../src/ui/menu/menuNav';
import { ReleaseGate } from '../src/ui/menu/releaseGate';
import type { GameAction } from '../src/sim/types';
import { menuKeysFrom } from '../src/ui/menu/menuInput';

const BARE: MenuContext = { hasSave: false, hasCheckpoint: false, optionsReady: false, hasMagic: true };
const FULL: MenuContext = { hasSave: true, hasCheckpoint: true, optionsReady: true, hasMagic: true };

/** Drives a menu tick by tick and keeps everything it emitted. */
class Driver {
  state: MenuState;
  ctx: MenuContext;
  events: MenuEvent[] = [];
  constructor(state: MenuState, ctx: MenuContext = BARE) {
    this.state = state;
    this.ctx = ctx;
    this.hold([]);
  }
  hold(keys: MenuKey[], ticks = 1, tap?: MenuTarget): this {
    for (let i = 0; i < ticks; i += 1) {
      const result = stepMenu(this.state, { held: new Set(keys), tap: i === 0 ? tap : undefined, touch: true }, this.ctx);
      this.state = result.state;
      this.events.push(...result.events);
    }
    return this;
  }
  press(...keys: MenuKey[]): this {
    for (const key of keys) this.hold([key]).hold([]);
    return this;
  }
  tap(target: MenuTarget): this {
    return this.hold([], 1, target);
  }
  get runs(): string[] {
    return this.events.flatMap((event) => (event.type === 'run' ? [event.action] : []));
  }
  get cues(): string[] {
    return this.events.flatMap((event) => (event.type === 'sound' ? [event.cue] : []));
  }
}
const title = (ctx = BARE) => new Driver(openTitle(ctx, { gate: false }), ctx);
const pause = (ctx = BARE) => new Driver(openPause(), ctx);

describe('first touch', () => {
  it('waits for one press or tap, wakes the storm and only then shows the menu', () => {
    for (const start of [(d: Driver) => d.press('confirm'), (d: Driver) => d.press('start'), (d: Driver) => d.tap({ kind: 'gate' })]) {
      const d = new Driver(openTitle(BARE, { gate: true }));
      assert.equal(d.hold([], 30).state.screen, 'gate');
      start(d);
      assert.equal(d.state.screen, 'title');
      assert.deepEqual(d.cues, ['thunder']);
      assert.deepEqual(d.runs, [], 'the first press does not also start a game');
    }
  });
});

describe('focus', () => {
  it('opens on Continuar with a saved game and on Nuevo juego without one', () => {
    assert.equal(title(BARE).state.focus.title, 0);
    assert.equal(title(FULL).state.focus.title, 1);
  });

  it('moves one item per press, stops on disabled items and goes around', () => {
    const d = title();
    d.press('down');
    assert.equal(d.state.focus.title, 1, 'Continuar is disabled and still takes the focus');
    d.press('down', 'down', 'down', 'down');
    assert.equal(d.state.focus.title, 0);
    d.press('up');
    assert.equal(d.state.focus.title, 4);
    assert.equal(d.cues.filter((cue) => cue === 'move').length, 6);
  });

  it('repeats while held: after the first wait, then at a steady pace', () => {
    const d = title();
    d.hold(['down'], MENU_TIMING.repeatDelay);
    assert.equal(d.state.focus.title, 1);
    d.hold(['down'], 1);
    assert.equal(d.state.focus.title, 2);
    d.hold(['down'], MENU_TIMING.repeatEvery - 1);
    assert.equal(d.state.focus.title, 2);
    d.hold(['down'], 1);
    assert.equal(d.state.focus.title, 3);
  });

  it('keeps the place in each tab', () => {
    const d = pause();
    d.press('down', 'tab-next', 'down', 'down', 'tab-prev');
    assert.equal(d.state.focus.tabs[0], 1);
    assert.equal(d.state.focus.tabs[1], 2);
  });
});

describe('buttons held while the menu opens', () => {
  it('do nothing until they are released and pressed again', () => {
    const state = openPause();
    const d = new Driver(state);
    d.state = openPause();
    d.events = [];
    d.hold(['start', 'confirm', 'back'], 40);
    assert.deepEqual(d.events, []);
    d.hold([]).press('confirm');
    assert.deepEqual(d.runs, ['resume']);
  });
});

describe('choosing', () => {
  it('runs an enabled item once and then ignores everything', () => {
    const d = title();
    d.press('confirm', 'confirm', 'down', 'confirm');
    assert.deepEqual(d.runs, ['new-game']);
    assert.ok(d.state.closed);
  });

  it('never runs a disabled item: it refuses, stays put and says so', () => {
    const cases: [Driver, () => void][] = [];
    for (const index of [1, 2, 3, 4]) {
      const d = title();
      for (let i = 0; i < index; i += 1) d.press('down');
      cases.push([d, () => d.press('confirm')]);
      const t = title();
      cases.push([t, () => t.tap({ kind: 'item', index })]);
    }
    for (const index of [0, 1]) {
      const d = pause(FULL).tap({ kind: 'tab', index: 2 });
      cases.push([d, () => d.tap({ kind: 'item', index })]);
    }
    for (const [d, choose] of cases) {
      d.events = [];
      choose();
      assert.deepEqual(d.runs, []);
      assert.ok(d.cues.includes('refuse'));
      assert.ok(!d.cues.includes('choose'));
      assert.ok(d.state.refusedTicks > 0);
      assert.ok(!d.state.closed && !d.state.dialog);
      d.hold([], MENU_TIMING.refuse);
      assert.equal(d.state.refusedTicks, 0);
    }
  });

  it('takes a tap as focus and choice together', () => {
    const d = pause(FULL).tap({ kind: 'item', index: 1 });
    assert.equal(d.state.screen, 'options');
    assert.equal(d.state.focus.tabs[0], 1);
  });

  it('ignores a tap on something that is not there', () => {
    const d = title().tap({ kind: 'item', index: 9 });
    assert.deepEqual(d.events, []);
    assert.equal(d.state.focus.title, 0);
  });
});

describe('tabs', () => {
  it('change with the shoulder buttons, left and right, and a tap, going around', () => {
    const d = pause();
    const seen = [d.press('tab-next').state.tab, d.press('right').state.tab, d.press('right').state.tab, d.press('left').state.tab, d.press('tab-prev').state.tab];
    assert.deepEqual(seen, [1, 2, 0, 2, 1]);
    assert.equal(d.tap({ kind: 'tab', index: 2 }).state.tab, 2);
    assert.equal(d.cues.filter((cue) => cue === 'tab').length, 6);
  });

  it('do not exist on the title screen', () => {
    const d = title().press('right', 'tab-next').tap({ kind: 'tab', index: 1 });
    assert.equal(d.state.screen, 'title');
    assert.deepEqual(d.events, []);
  });

  it('run nothing when confirming a group of moves', () => {
    const d = pause().press('tab-next', 'confirm');
    assert.deepEqual(d.runs, []);
    assert.ok(!d.state.closed);
  });
});

describe('transitions', () => {
  it('count the ticks of the tab, and of the closing menu, from zero', () => {
    const d = pause().hold([], 10);
    d.tap({ kind: 'tab', index: 1 });
    assert.equal(d.state.tabTicks, 0);
    assert.equal(d.hold([], 3).state.tabTicks, 3);
    d.press('start');
    assert.ok(d.state.closed);
    assert.equal(d.state.screenTicks, 1, 'the press closed it and the release was one tick later');
  });
});

describe('back', () => {
  it('resumes from any tab, with back or with the pause button', () => {
    for (const key of ['back', 'start'] as const) {
      for (const tab of [0, 1, 2]) {
        const d = pause().tap({ kind: 'tab', index: tab }).press(key);
        assert.deepEqual(d.runs, ['resume']);
      }
    }
  });

  it('does nothing on the title screen', () => {
    const d = title().press('back');
    assert.deepEqual(d.events, []);
  });

  it('leaves the options to where they were opened from', () => {
    const fromPause = pause(FULL).tap({ kind: 'item', index: 1 }).press('back');
    assert.equal(fromPause.state.screen, 'pause');
    assert.deepEqual(fromPause.runs, []);
    const fromTitle = title(FULL).tap({ kind: 'item', index: 2 }).tap({ kind: 'back' });
    assert.equal(fromTitle.state.screen, 'title');
    assert.equal(fromTitle.state.focus.title, 2);
  });
});

describe('confirmation', () => {
  it('opens on the safe answer and runs nothing by itself', () => {
    const d = pause(FULL).tap({ kind: 'item', index: 3 });
    assert.equal(d.state.dialog?.confirm.title, '¿SALIR AL TÍTULO?');
    assert.equal(d.state.dialog?.focus, 0);
    assert.deepEqual(d.runs, []);
  });

  it('goes back to the same item with the safe answer, back or its tap', () => {
    for (const leave of [(d: Driver) => d.press('confirm'), (d: Driver) => d.press('back'), (d: Driver) => d.tap({ kind: 'dialog', index: 0 })]) {
      const d = pause(FULL).tap({ kind: 'item', index: 3 });
      leave(d);
      assert.equal(d.state.dialog, null);
      assert.equal(d.state.focus.tabs[0], 3);
      assert.deepEqual(d.runs, []);
      assert.ok(!d.state.closed);
    }
  });

  it('runs the action only on the explicit answer', () => {
    assert.deepEqual(pause(FULL).tap({ kind: 'item', index: 2 }).press('right', 'confirm').runs, ['respawn']);
    assert.deepEqual(pause(BARE).tap({ kind: 'item', index: 2 }).tap({ kind: 'dialog', index: 1 }).runs, ['restart-level']);
    assert.deepEqual(title(FULL).tap({ kind: 'item', index: 0 }).press('down', 'confirm').runs, ['new-game']);
  });

  it('locks the menu behind it', () => {
    const d = pause(FULL).tap({ kind: 'item', index: 3 }).press('tab-next').tap({ kind: 'item', index: 0 }).tap({ kind: 'tab', index: 1 });
    assert.ok(d.state.dialog);
    assert.equal(d.state.tab, 0);
    assert.deepEqual(d.runs, []);
  });
});

describe('options', () => {
  const open = () => pause(FULL).tap({ kind: 'item', index: 1 });

  it('changes a value with left and right and reports it', () => {
    const d = open().press('right', 'left', 'left');
    assert.equal(d.state.settings.effects, DEFAULT_SETTINGS.effects - 1);
    assert.deepEqual(d.events.filter((event) => event.type === 'setting').map((event) => event.type === 'setting' && [event.id, event.value]), [
      ['effects', DEFAULT_SETTINGS.effects + 1],
      ['effects', DEFAULT_SETTINGS.effects],
      ['effects', DEFAULT_SETTINGS.effects - 1],
    ]);
  });

  it('stops at both ends without reporting a change', () => {
    const d = open();
    for (let i = 0; i < 15; i += 1) d.press('right');
    assert.equal(d.state.settings.effects, 10);
    assert.equal(d.events.filter((event) => event.type === 'setting').length, 10 - DEFAULT_SETTINGS.effects);
  });

  it('changes the tapped row through its arrows', () => {
    const d = open().tap({ kind: 'setting', index: 2, step: 1 });
    assert.equal(d.state.settings.shake, 1);
    assert.equal(d.state.focus.options, 2);
  });
});

describe('release gate after resuming', () => {
  it('hides a button from the game until it has been let go', () => {
    const gate = new ReleaseGate();
    gate.close();
    assert.deepEqual(gate.filter(['jump', 'move-left']), [], 'the ✕ that chose Reanudar must not jump');
    assert.deepEqual(gate.filter(['jump']), []);
    assert.deepEqual(gate.filter(['jump', 'move-left']), ['move-left'], 'released once, pressed again');
    assert.deepEqual(gate.filter([]), []);
    assert.deepEqual(gate.filter(['jump']), ['jump']);
  });

  it('lets everything through when it was never closed', () => {
    assert.deepEqual(new ReleaseGate().filter(['jump']), ['jump']);
  });
});

describe('menu input', () => {
  const pad = (pressed: number[], axes: number[] = [0, 0]) => ({
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
  });

  it('reads the keyboard: letters of the game, arrows, Enter and Escape', () => {
    const table: [string, MenuKey][] = [
      ['W', 'up'], ['UP', 'up'], ['S', 'down'], ['DOWN', 'down'], ['A', 'left'], ['LEFT', 'left'], ['D', 'right'], ['RIGHT', 'right'],
      ['K', 'confirm'], ['ENTER', 'confirm'], ['L', 'back'], ['ESC', 'back'], ['Q', 'tab-prev'], ['U', 'tab-next'],
    ];
    for (const [key, expected] of table) assert.deepEqual([...menuKeysFrom((name) => name === key)], [expected], key);
  });

  it('reads the gamepad: cross pad, stick, face and shoulder buttons', () => {
    const table: [number, MenuKey][] = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'], [0, 'confirm'], [1, 'back'], [4, 'tab-prev'], [5, 'tab-next'], [9, 'start']];
    for (const [button, expected] of table) assert.deepEqual([...menuKeysFrom(() => false, pad([button]))], [expected], String(button));
    assert.deepEqual([...menuKeysFrom(() => false, pad([], [0, -0.8]))], ['up']);
    assert.deepEqual([...menuKeysFrom(() => false, pad([], [0.8, 0.1]))], ['right']);
    assert.deepEqual([...menuKeysFrom(() => false, pad([], [0.2, -0.2]))], []);
  });

  it('reads the touch buttons: the thumb that fights also moves through the menu', () => {
    const table: [GameAction, MenuKey][] = [['move-down', 'down'], ['move-left', 'left'], ['move-right', 'right'], ['jump', 'confirm'], ['grab', 'back'], ['guard', 'tab-prev'], ['counter', 'tab-next'], ['pause', 'start']];
    for (const [action, expected] of table) assert.deepEqual([...menuKeysFrom(() => false, null, new Set([action]))], [expected], action);
    assert.deepEqual([...menuKeysFrom(() => false, null, new Set<GameAction>(['light-attack', 'magic', 'context-action', 'restart']))], []);
  });

  it('takes one direction from a diagonal stick', () => {
    assert.deepEqual([...menuKeysFrom(() => false, pad([], [0.5, 0.8]))], ['down']);
  });
});

describe('options when the player changes device', () => {
  const onLastRow = (): MenuState => {
    const { state } = new Driver({ ...openPause(), screen: 'options', optionsFrom: 'pause' }, FULL).press('up');
    assert.equal(state.focus.options, 4, 'the button size, which only a touch screen has');
    return state;
  };

  for (const key of ['left', 'right', 'up', 'down'] as const) {
    it(`${key} on a gamepad, after touching the button size, moves on a row that exists`, () => {
      const { state } = stepMenu(onLastRow(), { held: new Set([key]), touch: false }, FULL);
      assert.ok(state.focus.options < 4);
    });
  }
});
