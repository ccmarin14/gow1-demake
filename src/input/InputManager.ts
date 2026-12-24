import Phaser from 'phaser';
import type { GameAction } from '../sim/types';
import { DOMAIN_ACTIONS } from '../sim/types';
import { MENU_KEYBOARD, menuKeysFrom } from '../ui/menu/menuInput';
import type { MenuKey } from '../ui/menu/menuNav';
import type { MenuDevice } from '../ui/menu/menuScreens';
import { KEY_NAMES, PAD_ACTIONS } from './buttonMap';
import { consumeTouchTaps, touchActions } from './touchControls';

const { KeyCodes } = Phaser.Input.Keyboard;

interface ActionBinding {
  action: GameAction;
  keys: Phaser.Input.Keyboard.Key[];
}

export class InputManager {
  private readonly bindings: ActionBinding[] = [];
  private readonly keyboard: Phaser.Input.Keyboard.KeyboardPlugin | null;
  private menuKeys: Map<string, Phaser.Input.Keyboard.Key> | null = null;
  /** What the player used last: the menus name its buttons. */
  private lastDevice: MenuDevice = document.body.classList.contains('has-touch-controls') ? 'touch' : 'keyboard';
  private woken = false;
  private touched = false;

  constructor(scene: Phaser.Scene) {
    this.keyboard = scene.input.keyboard;
    this.keyboard?.on('keydown', () => {
      this.lastDevice = 'keyboard';
      this.woken = true;
    });
    scene.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.wasTouch) return;
      this.lastDevice = 'touch';
      this.touched = true;
    });
    const keyboard = scene.input.keyboard;
    if (!keyboard) {
      return;
    }
    for (const action of DOMAIN_ACTIONS) {
      const keys = KEY_NAMES[action].map((key) => keyboard.addKey(typeof key === 'number' ? key : KeyCodes[key as keyof typeof KeyCodes]));
      this.bindings.push({ action, keys });
    }
  }

  /** What is held on the keyboard, the gamepad and the touch buttons, as menu keys. Call it instead of `poll` while a menu is open. */
  pollMenu(): Set<MenuKey> {
    const { keyboard } = this;
    if (keyboard && !this.menuKeys) {
      this.menuKeys = new Map();
      for (const name of Object.values(MENU_KEYBOARD).flat()) {
        this.menuKeys.set(name, keyboard.addKey(KeyCodes[name as keyof typeof KeyCodes], false));
      }
    }
    return menuKeysFrom(
      (name) => this.menuKeys?.get(name)?.isDown ?? false,
      this.standardPad(),
      new Set([...touchActions(), ...consumeTouchTaps()]),
    );
  }

  get device(): MenuDevice {
    return this.lastDevice;
  }

  /** Whether any key or pad button was pressed since the last call (the first gesture of the title takes any). */
  consumeWake(): boolean {
    const woken = this.woken;
    this.woken = false;
    return woken;
  }

  /** Whether a finger has come down on the picture since the last call. */
  consumeTouch(): boolean {
    const { touched } = this;
    this.touched = false;
    return touched;
  }

  private standardPad(): Gamepad | null | undefined {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find((candidate) => candidate?.connected && candidate.mapping === 'standard');
    if (pad?.buttons.some((button) => button.pressed)) {
      this.lastDevice = 'pad';
      this.woken = true;
    }
    return pad;
  }

  poll(): GameAction[] {
    const active: GameAction[] = [];
    const taps = consumeTouchTaps();
    if (taps.size > 0) this.lastDevice = 'touch';
    const pad = this.standardPad();
    const gamepadActions = new Set<GameAction>();
    if (pad) {
      if (pad.axes[0] < -0.35) gamepadActions.add('move-left');
      if (pad.axes[0] > 0.35) gamepadActions.add('move-right');
      if (pad.axes[1] > 0.35) gamepadActions.add('move-down');
      if (pad.axes[2] < -0.35) gamepadActions.add('dodge-left');
      if (pad.axes[2] > 0.35) gamepadActions.add('dodge-right');
      for (const [index, action] of PAD_ACTIONS) if (pad.buttons[index]?.pressed) gamepadActions.add(action);
    }
    for (let i = 0; i < this.bindings.length; i += 1) {
      const { action, keys } = this.bindings[i];
      if (touchActions().has(action) || taps.has(action) || gamepadActions.has(action)) {
        active.push(action);
        continue;
      }
      for (let j = 0; j < keys.length; j += 1) {
        if (keys[j].isDown) {
          active.push(action);
          break;
        }
      }
    }
    return active;
  }
}
