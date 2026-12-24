import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { drawOrb, drawOrbGlint, drawOrbTail, ORB_GLINT_TICKS } from '../src/entities/orbArt';
import { PixelBuffer } from '../src/entities/pixelBuffer';
import type { OrbState } from '../src/sim/types';
import { drawOrbCounter, ORB_COUNTER_BOX, ORB_COUNTER_PULSE_FRAMES } from '../src/ui/hudSkin/orbCounter';

const TYPES = ['red', 'green', 'blue'] as const;

function mask(buffer: PixelBuffer): string {
  let out = '';
  for (let y = 0; y < buffer.height; y += 1) {
    for (let x = 0; x < buffer.width; x += 1) out += buffer.hasPixel(x, y) ? '#' : '.';
    out += '\n';
  }
  return out;
}

/** Mean colour of what is drawn. */
function hue(buffer: PixelBuffer): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < buffer.bytes.length; i += 4) {
    if (buffer.bytes[i + 3] === 0) continue;
    for (let c = 0; c < 3; c += 1) sum[c] += buffer.bytes[i + c];
  }
  return sum;
}

const drawn = (draw: (buffer: PixelBuffer) => void, w = 40, h = 40): PixelBuffer => {
  const buffer = new PixelBuffer(w, h);
  draw(buffer);
  return buffer;
};

describe('the look of the orbs', () => {
  it('each colour has its own shape and its own dominant channel', () => {
    const buffers = TYPES.map((type) => drawn((b) => drawOrb(b, type, 20, 20)));
    assert.equal(new Set(buffers.map(mask)).size, 3);
    buffers.forEach((buffer, i) => {
      const [r, g, b] = hue(buffer);
      const channel = [r, g, b][[0, 1, 2][i]];
      assert.equal(channel, Math.max(r, g, b), TYPES[i]);
    });
  });

  it('only an orb in flight leaves a tail, behind it', () => {
    const orb = (vx: number): OrbState =>
      ({ type: 'red', x: 20, y: 20, vx, vy: 0 }) as OrbState;
    assert.equal(drawn((b) => drawOrbTail(b, orb(20))).drawnBounds(), null);
    const tail = drawn((b) => drawOrbTail(b, orb(400))).drawnBounds();
    assert.ok(tail && tail.x < 10 && tail.x + tail.w <= 20, JSON.stringify(tail));
  });

  it('the glint on Kratos opens and is gone in a few ticks', () => {
    const at = (age: number): PixelBuffer => drawn((b) => drawOrbGlint(b, 'red', 20, 20, age));
    assert.ok(at(0).drawnBounds()!.w < at(4).drawnBounds()!.w);
    assert.equal(at(ORB_GLINT_TICKS).drawnBounds(), null);
    assert.equal(at(-1).drawnBounds(), null);
  });
});

describe('the red orb counter of the HUD', () => {
  const counter = (value: number, pulse = 0): PixelBuffer =>
    drawn((b) => drawOrbCounter(b, value, pulse), ORB_COUNTER_BOX.w, ORB_COUNTER_BOX.h);

  it('every number looks different and six digits fit in the box', () => {
    assert.equal(new Set([0, 5, 15, 20, 25, 120].map((n) => mask(counter(n)))).size, 6);
    const bounds = counter(999999).drawnBounds()!;
    assert.ok(bounds.x + bounds.w < ORB_COUNTER_BOX.w, 'not cut on the right');
    assert.ok(bounds.y + bounds.h <= ORB_COUNTER_BOX.h);
  });

  it('it lights up when an orb gets in', () => {
    assert.notDeepEqual(counter(20, ORB_COUNTER_PULSE_FRAMES).bytes, counter(20).bytes);
  });
});
