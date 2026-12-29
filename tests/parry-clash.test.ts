import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';

import { CONFIG, setFlashScale } from '../src/config';
import { PixelBuffer } from '../src/entities/pixelBuffer';
import { ParryClash, parryDim } from '../src/scene/parryClash';

const FRAME = 1000 / 60;
const FLOOR = 262;
/** What is drawn after `frames` screens at `pace`: how many pixels, and how far to each side of the clash. */
function drawn(frames: number, pace: number, toward: 1 | -1 = 1): { count: number; left: number; right: number; low: number; bytes: string } {
  const clash = new ParryClash();
  clash.strike(200, FLOOR - 29, toward, FLOOR);
  for (let i = 0; i < frames; i += 1) clash.update(FRAME, pace);
  const g = new PixelBuffer(400, 300);
  clash.draw(g);
  let [count, left, right, low] = [0, 0, 0, 0];
  for (let i = 3; i < g.bytes.length; i += 4) {
    if (g.bytes[i] === 0) continue;
    const x = ((i - 3) / 4) % 400;
    count += 1;
    low = Math.max(low, Math.floor((i - 3) / 4 / 400));
    if (x < 200) left += 1; else right += 1;
  }
  return { count, left, right, low, bytes: Buffer.from(g.bytes).toString('base64') };
}

afterEach(() => setFlashScale(1));

it('the sparks fly back at the attacker, to either side', () => {
  const [east, west] = [drawn(26, 0.5), drawn(26, 0.5, -1)];
  assert.ok(east.right > east.left * 1.5, `${east.right} against ${east.left}`);
  assert.ok(west.left > west.right * 1.5, `${west.left} against ${west.right}`);
});

it('the sparks hang while the world is stopped and are gone soon after it goes on', () => {
  assert.ok(drawn(60, 0).count > 40);
  assert.equal(drawn(60, 0).bytes, drawn(90, 0).bytes);
  assert.equal(drawn(60, 1).count, 0);
});

it('nothing is drawn under the deck', () => {
  for (const frames of [0, 6, 14, 24]) assert.ok(drawn(frames, 0.6).low < FLOOR);
});

it('without flashes only the sparks are left', () => {
  const full = drawn(4, 0).count;
  setFlashScale(0);
  const calm = drawn(4, 0).count;
  assert.ok(calm > 0 && calm < full / 2, `${calm} of ${full}`);
});

it('the world is darkest while time crawls and clear at its pace', () => {
  assert.equal(parryDim(1), 0);
  assert.equal(parryDim(CONFIG.sim.parryTime.speed), CONFIG.vfx.parryClash.dimAlpha);
  assert.equal(parryDim(0), CONFIG.vfx.parryClash.dimAlpha);
});
