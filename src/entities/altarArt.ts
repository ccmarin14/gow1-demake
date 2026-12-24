/**
 * The light of the altar of Poseidon (D-63) and what it does to Kratos, in whole pixels. Pure drawing on a pixel
 * sink, without Phaser, so node can test it. The stone is the grids of `grids/altar/`.
 */
import { CONFIG } from '../config';
import type { AltarState } from '../sim/altar';
import type { EntityState } from '../sim/types';
import type { PixelSink } from './pixelBuffer';
import { crackleSeed, drawArc } from './magicArt';

/** The same blues of `palette/altar.json`. */
export const ALTAR_COLORS = { g: 0x1f6f94, c: 0x46beeb, w: 0xd6f6ff } as const;

/** Size of the stone (px), centred on the altar and standing on the deck. */
export const ALTAR_SIZE = { w: 72, h: 70 } as const;
/** From the middle to the inner face of the columns. */
const HALF_GAP = 25;
/** Height (px over the deck) of the heart of the light, and of the threads that fall from between the capitals. */
const HEART_ABOVE = 40;
const THREADS_ABOVE = 62;
const THREADS = 11;
/** Radius of the heart, larger as it beats. */
const HEART = 4;

/** Ticks of the ceremony: the light goes into Kratos until the bolt falls on him. */
const { startupTicks, activeTicks, recoveryTicks } = CONFIG.player.magic.poseidonsRage;
export const ALTAR_CAST_FROM = 24;
export const ALTAR_BOLT_AT = ALTAR_CAST_FROM + startupTicks;
/** The words come once the flash is gone. */
export const ALTAR_WORDS_AT = ALTAR_BOLT_AT + 24;
/** How long the white of the bolt takes to go. */
const FLASH_TICKS = 16;

/** Kratos as he is drawn while the altar holds him: the bolt that gives him the magic grips him as his own will. */
export function posedByAltar(player: Readonly<EntityState>, altar: Readonly<AltarState> | null): Readonly<EntityState> {
  if (altar?.phase !== 'giving') return player;
  let tick = altar.ticks - ALTAR_CAST_FROM;
  if (tick < 0) return player;
  for (const [phase, ticks] of [['startup', startupTicks], ['active', activeTicks], ['recovery', recoveryTicks]] as const) {
    if (tick < ticks) return { ...player, magicPhase: phase, magicTicks: tick, magicHitIds: [], magicNextHitTick: {} };
    tick -= ticks;
  }
  return player;
}

/** White over the whole screen when the bolt falls (its alpha), as strong as Opciones lets it. */
export function altarFlash(altar: Readonly<AltarState> | null): number {
  if (altar?.phase !== 'giving') return 0;
  const age = altar.ticks - ALTAR_BOLT_AT;
  return age < 0 ? 0 : Math.max(0, 1 - age / FLASH_TICKS) * CONFIG.vfx.altar.flashAlpha;
}

/** How long the name of the magic and its button stay once he can move again. */
const TITLE_STAYS = 100;
const BUTTON_STAYS = 420;
export const DENIED_WORDS = 'Aún no tienes la magia.';

/** What is written on the screen: what the altar gave and, once he can use it, with which button. */
export interface AltarWords {
  readonly title: string | null;
  readonly button: string | null;
}

export function altarWords(altar: Readonly<AltarState> | null, device: 'touch' | 'pad' | 'keyboard', hasCast: boolean): AltarWords | null {
  if (!altar || hasCast) return null;
  const { phase, ticks } = altar;
  const spent = phase === 'spent';
  const title = (phase === 'giving' && ticks >= ALTAR_WORDS_AT) || (spent && ticks < TITLE_STAYS) ? 'HAS ADQUIRIDO IRA DE POSEIDÓN' : null;
  const button = spent && ticks < BUTTON_STAYS ? (device === 'keyboard' ? 'E' : 'L2') : null;
  return title || button ? { title, button } : null;
}

/** Where the icon of the magic is on the medallion of the HUD. */
export const MAGIC_SLOT = { x: 5, y: 38, w: 29, h: 27 } as const;

/** Leaves of that corner of the blade (RGBA) only the icon, grey: what covers it until Kratos has the magic. */
export function emptyMagicSlot(pixels: Uint8ClampedArray): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
    if (a === 0 || b - r <= 40) {
      pixels[i + 3] = 0;
      continue;
    }
    const grey = 40 + ((r * 30 + g * 59 + b * 11) / 100) * 0.35;
    pixels[i] = grey;
    pixels[i + 1] = grey;
    pixels[i + 2] = grey + 4;
  }
}

/** How much light is left in it, 0 to 1: it goes into Kratos as he takes it. */
export function altarGlow(altar: Readonly<AltarState> | null): number {
  if (altar?.phase === 'lit') return Math.min(1, (altar.ticks + 1) / 30);
  if (altar?.phase === 'giving') return Math.max(0, 1 - altar.ticks / ALTAR_BOLT_AT);
  return 0;
}

/** Threads of light falling between the columns and the heart that beats in the middle, on the deck at (x, y). */
export function drawAltarLight(g: PixelSink, x: number, y: number, frame: number, glow: number): void {
  if (glow <= 0) return;
  const beat = Math.sin(frame / 14);
  for (let i = 0; i < THREADS; i += 1) {
    const tx = x - HALF_GAP + 2 + Math.round((i * (HALF_GAP * 2 - 5)) / (THREADS - 1));
    const middle = 1 - Math.abs(tx - x) / HALF_GAP;
    const length = 5 + ((i * 7) % 5) + Math.round(middle * 8);
    const span = THREADS_ABOVE - 8;
    // every thread falls at its own pace, so they never line up
    for (let k = 0; k < 2; k += 1) {
      const fall = (Math.floor(frame * (0.35 + ((i * 5) % 4) * 0.1)) + i * 17 + k * (span / 2)) % span;
      const top = y - THREADS_ABOVE + fall;
      const long = Math.round(Math.min(length, y - 7 - top) * glow);
      if (long <= 0) continue;
      g.fillStyle(ALTAR_COLORS.g);
      g.fillRect(tx, top, 1, long);
      g.fillStyle(ALTAR_COLORS.c);
      g.fillRect(tx, top + Math.ceil(long / 2), 1, Math.floor(long / 2));
    }
  }
  const cy = y - HEART_ABOVE + Math.round(beat);
  const radius = Math.round((HEART + (beat > 0.4 ? 1 : 0)) * glow);
  if (radius <= 0) return;
  for (const [color, r] of [[ALTAR_COLORS.g, radius + 2], [ALTAR_COLORS.c, radius], [ALTAR_COLORS.w, radius - 2]] as const) {
    if (r <= 0) continue;
    g.fillStyle(color);
    for (let dy = -r; dy <= r; dy += 1) {
      const half = Math.round(Math.sqrt(r * r - dy * dy));
      // the outer ring is broken so that it shines instead of being a ball
      if (color === ALTAR_COLORS.g && (dy + frame / 6) % 2 < 1) continue;
      g.fillRect(x - half, cy + dy, half * 2 + 1, 1);
    }
  }
  // the light it pours on the dais
  g.fillStyle(ALTAR_COLORS.c);
  for (let py = cy + radius + 3; py < y - 7; py += 3) g.fillRect(x + (py % 2), py, 1, 2);
}

/** While he takes it, the current jumps from both columns into Kratos, more and more until the bolt falls. */
export function drawAltarCurrent(g: PixelSink, x: number, y: number, ticks: number): void {
  if (ticks >= ALTAR_BOLT_AT) return;
  const arcs = 1 + Math.floor((ticks * 3) / ALTAR_BOLT_AT);
  for (let i = 0; i < arcs; i += 1) {
    for (const side of [-1, 1]) {
      const seed = crackleSeed(ticks, i * 2 + side);
      drawArc(g, x + side * HALF_GAP, y - 50 + i * 16, x + side * 5, y - 30 + i * 6, 5, seed, i === 0);
    }
  }
}
