import Phaser from 'phaser';
import type { GameAction } from '../sim/types';
import { DOMAIN_ACTIONS } from '../sim/types';
import { MENU_KEYBOARD, menuKeysFrom } from '../ui/menu/menuInput';
import type { MenuKey } from '../ui/menu/menuNav';
import type { MenuDevice } from '../ui/menu/menuScreens';
import { consumeTouchTaps, touchActions } from './touchControls';

const { KeyCodes } = Phaser.Input.Keyboard;

const KEY_BINDINGS: Record<GameAction, number[]> = {
  'move-left': [KeyCodes.A],
  'move-right': [KeyCodes.D],
  'move-down': [KeyCodes.S],
  jump: [KeyCodes.K],
  'light-attack': [KeyCodes.J],
  // Triangle (user: "triangulo mapealo con la letra i del teclado").
  'heavy-attack': [KeyCodes.I],
  // Circle (grab, D-42: teclas K y L).
  grab: [KeyCodes.L],
  magic: [KeyCodes.E],
  dodge: [],
  'dodge-forward': [KeyCodes.SHIFT],
  'dodge-back': [186],
  'dodge-left': [],
  'dodge-right': [],
  guard: [KeyCodes.Q],
  'context-action': [KeyCodes.U],
  pause: [KeyCodes.ESC],
  restart: [KeyCodes.R],
};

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

  constructor(scene: Phaser.Scene) {
    this.keyboard = scene.input.keyboard;
    this.keyboard?.on('keydown', () => {
      this.lastDevice = 'keyboard';
      this.woken = true;
    });
    scene.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch) this.lastDevice = 'touch';
    });
    const keyboard = scene.input.keyboard;
    if (!keyboard) {
      return;
    }
    for (const action of DOMAIN_ACTIONS) {
      const keys = KEY_BINDINGS[action].map((code) => keyboard.addKey(code));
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
    const pad = this.standardPad();
    const gamepadActions = new Set<GameAction>();
    if (pad) {
      if (pad.axes[0] < -0.35) gamepadActions.add('move-left');
      if (pad.axes[0] > 0.35) gamepadActions.add('move-right');
      if (pad.axes[1] > 0.35) gamepadActions.add('move-down');
      if (pad.axes[2] < -0.35) gamepadActions.add('dodge-left');
      if (pad.axes[2] > 0.35) gamepadActions.add('dodge-right');
      const buttons: [number, GameAction][] = [[0, 'jump'], [1, 'grab'], [2, 'light-attack'],
        [3, 'heavy-attack'], [4, 'guard'], [5, 'context-action'], [6, 'magic'], [9, 'pause']];
      for (const [index, action] of buttons) if (pad.buttons[index]?.pressed) gamepadActions.add(action);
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
