/**
 * The red orb counter under the Blade of Chaos: a red orb and the number, in whole pixels. Pure drawing on a pixel
 * sink, without Phaser, so node can test it.
 */
import { drawOrb } from '../../entities/orbArt';
import type { PixelSink } from '../../entities/pixelBuffer';

/** Size of the layer it is drawn on and where that layer goes on the screen (right under the blade). */
export const ORB_COUNTER_BOX = { x: 50, y: 52, w: 64, h: 15 } as const;
/** Frames the counter stays lit after an orb gets to Kratos. */
export const ORB_COUNTER_PULSE_FRAMES = 8;

const DIGITS: readonly (readonly string[])[] = [
  ['.##.', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.'],
  ['.#..', '##..', '.#..', '.#..', '.#..', '.#..', '###.'],
  ['.##.', '#..#', '...#', '..#.', '.#..', '#...', '####'],
  ['###.', '...#', '...#', '.##.', '...#', '...#', '###.'],
  ['..#.', '.##.', '#.#.', '#.#.', '####', '..#.', '..#.'],
  ['####', '#...', '###.', '...#', '...#', '#..#', '.##.'],
  ['.##.', '#...', '#...', '###.', '#..#', '#..#', '.##.'],
  ['####', '...#', '..#.', '..#.', '.#..', '.#..', '.#..'],
  ['.##.', '#..#', '#..#', '.##.', '#..#', '#..#', '.##.'],
  ['.##.', '#..#', '#..#', '.###', '...#', '...#', '.##.'],
];
const DIGIT_ADVANCE = 5;
const OUTLINE = 0x140507;
const NUMBER = 0xf0b8a4;
const NUMBER_LIT = 0xffffff;
const RAY = 0xff6a5c;

function eachPixel(text: string, x: number, y: number, draw: (px: number, py: number) => void): void {
  for (let i = 0; i < text.length; i += 1) {
    DIGITS[Number(text[i])].forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx += 1) if (row[dx] === '#') draw(x + i * DIGIT_ADVANCE + dx, y + dy);
    });
  }
}

/** Draws the counter; `pulse` is how many lit frames are left (0: at rest). */
export function drawOrbCounter(sink: PixelSink, value: number, pulse: number): void {
  const text = String(Math.max(0, Math.floor(value)));
  const lift = pulse > ORB_COUNTER_PULSE_FRAMES / 2 ? 1 : 0;
  const y = 4 - lift;
  sink.fillStyle(OUTLINE);
  eachPixel(text, 16, y, (px, py) => sink.fillRect(px - 1, py - 1, 3, 3));
  sink.fillStyle(pulse > 0 ? NUMBER_LIT : NUMBER);
  eachPixel(text, 16, y, (px, py) => sink.fillRect(px, py, 1, 1));
  drawOrb(sink, 'red', 7, 7);
  if (pulse > 0) {
    // four rays around the icon while it is lit
    sink.fillStyle(RAY);
    sink.fillRect(0, 7, 2, 1);
    sink.fillRect(13, 7, 1, 1);
    sink.fillRect(7, 0, 1, 2);
    sink.fillRect(7, 13, 1, 2);
  }
}
