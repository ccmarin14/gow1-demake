import assert from 'node:assert/strict';
import { it } from 'node:test';
import { installTouchControls, setLargeTouchButtons, setTouchControlsHidden, touchActions, consumeTouchTaps } from '../src/input/touchControls';
import { World } from '../src/sim/world';

class Element {
  type = '';
  className = '';
  textContent: string | null = null;
  children: Element[] = [];
  attributes: Record<string, string> = {};
  listeners: Record<string, (event: any) => void> = {};
  classes = new Set<string>();
  classList = {
    add: (name: string) => { this.classes.add(name); },
    remove: (name: string) => { this.classes.delete(name); },
    toggle: (name: string, on: boolean) => { if (on) this.classes.add(name); else this.classes.delete(name); },
  };
  appendChild(child: Element) { this.children.push(child); }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  addEventListener(name: string, listener: (event: any) => void) { this.listeners[name] = listener; }
  setPointerCapture() {}
  querySelectorAll() { return []; }
}

/** Installs the controls on a stand-in touch page and hands its buttons to the check. */
function withTouchPage(check: (buttons: Element[], groups: Element[], body: Element) => void): void {
  const body = new Element();
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  Object.assign(globalThis, {
    window: { matchMedia: () => ({ matches: true }), addEventListener() {} },
    document: { body, createElement: () => new Element() },
  });
  try {
    installTouchControls();
    const groups = body.children[0].children;
    check(groups.flatMap(group => group.children), groups, body);
  } finally {
    Object.assign(globalThis, { window: oldWindow, document: oldDocument });
  }
}

const press = { preventDefault() {}, pointerId: 1 };
const named = (buttons: Element[], action: string) => buttons.find(button => button.attributes['aria-label'] === action)!;

it('provides magic alongside existing touch actions and releases them', () => {
  withTouchPage((buttons) => {
    const actions = buttons.map(button => button.attributes['aria-label']);
    assert.deepEqual(actions, ['move-left', 'move-down', 'move-right', 'guard', 'magic', 'counter', 'context-action', 'light-attack', 'heavy-attack', 'grab', 'jump', 'dodge-back', 'dodge-forward', 'pause']);
    const magic = named(buttons, 'magic');
    magic.listeners.pointerdown(press);
    assert.ok(touchActions().has('magic'));
    magic.listeners.pointerup({});
    assert.ok(!touchActions().has('magic'));
    assert.ok(consumeTouchTaps().has('magic'));
  });
});

it('puts the counter on R1 and the interaction on R2', () => {
  withTouchPage((buttons) => {
    assert.equal(named(buttons, 'counter').textContent, 'R1');
    assert.equal(named(buttons, 'context-action').textContent, 'R2');
  });
});

it('opens a chest with the finger kept on R2', () => {
  withTouchPage((buttons) => {
    const world = new World();
    world.loadScenario('chest');
    world.peekEntity('player')!.x = world.peekChests()[0].x;
    const button = named(buttons, 'context-action');
    button.listeners.pointerdown(press);
    for (let tick = 0; tick < 123; tick += 1) world.step([...touchActions()]);
    button.listeners.pointerup({});
    consumeTouchTaps();
    assert.equal(world.peekChests()[0].state, 'open');
  });
});

it('has a pause button of its own, away from the combat buttons', () => {
  withTouchPage((buttons, groups) => {
    const group = groups.find(candidate => candidate.children.includes(named(buttons, 'pause')))!;
    assert.equal(group.className, 'touch-system');
    assert.equal(group.children.length, 1);
  });
});

it('pauses and resumes the game with one press of the pause button each', () => {
  withTouchPage((buttons) => {
    const world = new World();
    world.loadScenario('movement');
    const pause = named(buttons, 'pause');
    // one simulation tick reading the controls the way InputManager does
    const tick = () => {
      const taps = consumeTouchTaps();
      world.step([...new Set([...touchActions(), ...taps])]);
      return world.getFlowState();
    };
    assert.equal(tick(), 'playing');
    pause.listeners.pointerdown(press);
    assert.equal(tick(), 'paused');
    assert.equal(tick(), 'paused', 'holding it does not toggle again');
    pause.listeners.pointerup({});
    tick();
    pause.listeners.pointerdown(press);
    pause.listeners.pointerup({});
    assert.equal(tick(), 'playing', 'a tap shorter than a frame counts');
  });
});

it('leaves the screen while a menu is open, without a button stuck down', () => {
  withTouchPage((buttons, _groups, body) => {
    named(buttons, 'pause').listeners.pointerdown(press);
    setTouchControlsHidden(true);
    assert.ok(body.classes.has('menu-open'));
    assert.equal(touchActions().size, 0);
    assert.equal(consumeTouchTaps().size, 0);
    setTouchControlsHidden(false);
    assert.ok(!body.classes.has('menu-open'));
  });
});

it('grows on request', () => {
  withTouchPage((_buttons, _groups, body) => {
    setLargeTouchButtons(true);
    assert.ok(body.classes.has('large-buttons'));
    setLargeTouchButtons(false);
    assert.ok(!body.classes.has('large-buttons'));
  });
});
