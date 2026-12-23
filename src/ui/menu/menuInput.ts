/** Which menu keys are down on the keyboard and the gamepad. Pure: `InputManager.pollMenu` feeds it. */
import type { GameAction } from '../../sim/types';
import type { MenuKey } from './menuNav';

/** Names of `Phaser.Input.Keyboard.KeyCodes`. */
export const MENU_KEYBOARD: Readonly<Partial<Record<MenuKey, readonly string[]>>> = {
  up: ['W', 'UP'],
  down: ['S', 'DOWN'],
  left: ['A', 'LEFT'],
  right: ['D', 'RIGHT'],
  confirm: ['K', 'ENTER'],
  back: ['L', 'ESC'],
  'tab-prev': ['Q'],
  'tab-next': ['U'],
};

/** Standard gamepad mapping. */
const PAD_BUTTONS: readonly [number, MenuKey][] = [
  [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'],
  [0, 'confirm'], [1, 'back'], [4, 'tab-prev'], [5, 'tab-next'], [9, 'start'],
];

/** The touch buttons keep their place in the menu: ✕ chooses, ○ goes back, L1 and R1 change tab. */
const TOUCH_KEYS: Readonly<Partial<Record<GameAction, MenuKey>>> = {
  'move-down': 'down',
  'move-left': 'left',
  'move-right': 'right',
  jump: 'confirm',
  grab: 'back',
  guard: 'tab-prev',
  'context-action': 'tab-next',
  pause: 'start',
};

const STICK_THRESHOLD = 0.35;

export interface PadLike {
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean }[];
}

export function menuKeysFrom(isDown: (keyName: string) => boolean, pad?: PadLike | null, touch?: ReadonlySet<GameAction>): Set<MenuKey> {
  const held = new Set<MenuKey>();
  for (const key of Object.keys(MENU_KEYBOARD) as MenuKey[]) if (MENU_KEYBOARD[key]!.some(isDown)) held.add(key);
  for (const action of touch ?? []) {
    const key = TOUCH_KEYS[action];
    if (key) held.add(key);
  }
  if (!pad) return held;
  for (const [index, key] of PAD_BUTTONS) if (pad.buttons[index]?.pressed) held.add(key);
  const [x = 0, y = 0] = pad.axes;
  // a menu takes one direction at a time: the longer axis wins
  if (Math.abs(y) >= Math.abs(x)) {
    if (Math.abs(y) > STICK_THRESHOLD) held.add(y < 0 ? 'up' : 'down');
  } else if (Math.abs(x) > STICK_THRESHOLD) held.add(x < 0 ? 'left' : 'right');
  return held;
}
