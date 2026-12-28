import { CONFIG } from '../config';

export interface PageSpace {
  width: number;
  height: number;
  /** The touch buttons share the page with the game. */
  touch: boolean;
  /** A menu is open: the touch buttons are hidden and leave their room to the game. */
  menuOpen: boolean;
  /** The touch buttons are 54 px instead of 44 (`large-buttons` in styles.css). */
  largeButtons?: boolean;
}

export interface GameSize {
  width: number;
  height: number;
}

/** What the browser tells about its window (`window` itself fits). */
export interface BrowserWindow {
  innerWidth: number;
  innerHeight: number;
  visualViewport: { width: number; height: number; scale: number } | null;
}

/**
 * The part of the page that can be seen, in CSS pixels. The bar of a phone browser takes height from it, and `100vh` does
 * not know: a page that tall is cut at the bottom. Zooming in does not count as less room.
 */
export function visibleSpace({ innerWidth, innerHeight, visualViewport }: BrowserWindow): { width: number; height: number } {
  if (!visualViewport) return { width: innerWidth, height: innerHeight };
  const { width, height, scale } = visualViewport;
  return { width: Math.min(innerWidth, Math.round(width * scale)), height: Math.min(innerHeight, Math.round(height * scale)) };
}

/** Room kept for the touch buttons at the sides, and for the test buttons under the game. */
const THUMBS = { landscapeWidth: 300, landscapeHeight: 48, portraitWidth: 8, portraitHeight: 260 } as const;
const LARGE_THUMBS = { ...THUMBS, landscapeWidth: 360, portraitHeight: 310 } as const;
const DESKTOP_MARGIN = { width: 32, height: 96 } as const;

/**
 * Size of the game on the page, in CSS pixels. Pixel art must scale by whole numbers: a fractional factor makes
 * source pixels uneven. On a phone the screen can be narrower than 480 px: there it fills what is free.
 */
export function gameSize({ width, height, touch, menuOpen, largeButtons }: PageSpace): GameSize {
  const thumbs = largeButtons ? LARGE_THUMBS : THUMBS;
  const landscape = width > height;
  const margin = !touch
    ? DESKTOP_MARGIN
    : menuOpen
      ? { width: 0, height: 0 }
      : landscape
        ? { width: thumbs.landscapeWidth, height: thumbs.landscapeHeight }
        : { width: thumbs.portraitWidth, height: thumbs.portraitHeight };
  const fit = Math.min(
    Math.max(1, width - margin.width) / CONFIG.internal.width,
    Math.max(1, height - margin.height) / CONFIG.internal.height,
  );
  const factor = touch ? fit : Math.max(1, Math.floor(fit));
  return { width: CONFIG.internal.width * factor, height: CONFIG.internal.height * factor };
}

/** How long the game takes to grow when a menu opens and to make room for the touch buttons when it closes. */
export const RESIZE_MS = 260;

/** The size `ms` after a change of size began: quick at first, then settling. */
export function sizeBetween(from: GameSize, to: GameSize, ms: number): GameSize {
  const left = (1 - Math.min(1, ms / RESIZE_MS)) ** 2;
  return { width: to.width + (from.width - to.width) * left, height: to.height + (from.height - to.height) * left };
}
