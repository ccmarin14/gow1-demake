import type { GameAction } from '../sim/types';

/**
 * The buttons of the first *God of War* (`docs/direccion.md` §2), without Phaser. Keys are names of
 * `Phaser.Input.Keyboard.KeyCodes`, or a key code where it has no name.
 */
export const KEY_NAMES: Readonly<Record<GameAction, readonly (string | number)[]>> = {
  'move-left': ['A'],
  'move-right': ['D'],
  'move-down': ['S'],
  jump: ['K'],
  'light-attack': ['J'],
  // Triangle (user: "triangulo mapealo con la letra i del teclado").
  'heavy-attack': ['I'],
  // Circle (D-42).
  grab: ['L'],
  magic: ['E'],
  dodge: [],
  'dodge-forward': ['SHIFT'],
  // Ñ
  'dodge-back': [186],
  'dodge-left': [],
  'dodge-right': [],
  guard: ['Q'],
  // R1 and R2 (D-65).
  counter: ['U'],
  'context-action': ['O'],
  pause: ['ESC'],
  restart: ['R'],
};

/** Standard gamepad mapping (the sticks are read apart). */
export const PAD_ACTIONS: readonly (readonly [number, GameAction])[] = [
  [0, 'jump'], [1, 'grab'], [2, 'light-attack'], [3, 'heavy-attack'],
  [4, 'guard'], [5, 'counter'], [6, 'magic'], [7, 'context-action'], [9, 'pause'],
];
