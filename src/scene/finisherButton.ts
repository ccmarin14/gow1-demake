import { CONFIG } from '../config';
import { KEY_NAMES } from '../input/buttonMap';
import type { GameAction } from '../sim/types';
import type { MenuDevice } from '../ui/menu/menuScreens';

export type ButtonSymbol = 'square' | 'triangle' | 'circle' | 'cross';

const SYMBOLS: Partial<Record<GameAction, { symbol: ButtonSymbol; color: number }>> = {
  'light-attack': { symbol: 'square', color: 0xf0a3cf },
  'heavy-attack': { symbol: 'triangle', color: 0x63d6a4 },
  grab: { symbol: 'circle', color: 0xff7a6b },
  jump: { symbol: 'cross', color: 0x8fb8ff },
};

/** What the player has to find under the thumb: the letter on a keyboard, else the symbol of the pad and the touch buttons. */
export function buttonFace(action: GameAction, device: MenuDevice): { symbol: ButtonSymbol; color: number; key?: string } {
  const face = SYMBOLS[action] ?? { symbol: 'circle' as const, color: 0xffffff };
  return device === 'keyboard' ? { ...face, key: String(KEY_NAMES[action][0]) } : face;
}

/** The ring around the button: it closes on it as the time goes, and turns red at the end. */
export function ringAt(ticksLeft: number, maxTicks: number): { radius: number; late: boolean } {
  const { radius, ringPx, lateFrom } = CONFIG.presentation.finisher;
  const left = Math.max(0, Math.min(1, ticksLeft / Math.max(1, maxTicks)));
  return { radius: radius + 1 + ringPx * left, late: left <= lateFrom };
}
