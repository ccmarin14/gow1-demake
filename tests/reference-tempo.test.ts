import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STRIKES } from '../src/sim/strike';
import type { StrikeId } from '../src/sim/strike';

/**
 * The tempo of the first game (measured frame by frame on the showcase, 30 fps, `docs/direccion.md` §6), at the scale
 * of this one: 0.8 ticks for each tick of the video, which is what the approved square chain runs at.
 */
const SCALE = 0.8;
const TOLERANCE = 3;

function ticks(id: StrikeId, from: string | null, to: string | null): number {
  const { phases } = STRIKES[id];
  const at = (phase: string | null, otherwise: number): number => (phase === null ? otherwise : phases.findIndex((p) => p.id === phase));
  return phases.slice(at(from, 0), at(to, phases.length)).reduce((sum, phase) => sum + phase.ticks, 0);
}

function near(measured: number, video: number, name: string): void {
  assert.ok(Math.abs(measured - video * SCALE) <= TOLERANCE, `${name}: ${measured} ticks, ${(video * SCALE).toFixed(0)} on the reference`);
}

describe('tempo of the first game', () => {
  it('Plume of Prometheus: the blades reach the ground as long after triangle', () => {
    near(ticks('plume', null, 'slam'), 34, 'triangle to slam');
  });
});
