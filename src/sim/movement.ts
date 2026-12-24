import type { EntityState } from './types';

export interface MovementParams {
  maxSpeed: number;
  /** Set while he walks: the speed he settles at instead of `maxSpeed`. */
  settleSpeed?: number;
  accel: number;
  brake: number;
  minX: number;
  maxX: number;
  /** Weaker control while airborne (px/s^2). */
  airControl: { accel: number; brake: number };
}

function brakeTowardZero(vx: number, delta: number): number {
  if (vx > 0) {
    return Math.max(0, vx - delta);
  }
  if (vx < 0) {
    return Math.min(0, vx + delta);
  }
  return 0;
}

function clampSpeed(vx: number, maxSpeed: number): number {
  if (vx > maxSpeed) {
    return maxSpeed;
  }
  if (vx < -maxSpeed) {
    return -maxSpeed;
  }
  return vx;
}

/**
 * One tick of steering: brake with no input (or both), brake
 * while the input opposes the motion, otherwise accelerate up to `maxSpeed`
 * (or down to `settleSpeed`, coming from a run).
 */
function steer(
  entity: EntityState,
  vx: number,
  inputDir: -1 | 0 | 1,
  accel: number,
  brake: number,
  maxSpeed: number,
  settleSpeed: number | undefined,
  dtSeconds: number,
): number {
  if (inputDir === 0) {
    return brakeTowardZero(vx, brake * dtSeconds);
  }
  entity.facing = inputDir;
  if (vx * inputDir < 0) {
    return brakeTowardZero(vx, brake * dtSeconds);
  }
  if (settleSpeed !== undefined && Math.abs(vx) > settleSpeed) {
    return inputDir * Math.max(settleSpeed, Math.abs(vx) - brake * dtSeconds);
  }
  return clampSpeed(vx + inputDir * accel * dtSeconds, settleSpeed ?? maxSpeed);
}

export function stepHorizontal(
  entity: EntityState,
  wantsLeft: boolean,
  wantsRight: boolean,
  dtSeconds: number,
  params: MovementParams,
  locked: boolean = false,
): void {
  const { maxSpeed, settleSpeed, accel, brake, minX, maxX, airControl } = params;
  const inputDir: -1 | 0 | 1 = wantsLeft === wantsRight ? 0 : wantsRight ? 1 : -1;
  let vx = entity.vx;

  // No skid (GoW 1 has none): a turnaround faces the new way at once, brakes
  // with `brake` and then accelerates back.
  if (!locked) {
    vx = entity.grounded
      ? steer(entity, vx, inputDir, accel, brake, maxSpeed, settleSpeed, dtSeconds)
      : steer(entity, vx, inputDir, airControl.accel, airControl.brake, maxSpeed, settleSpeed, dtSeconds);
  }

  entity.vx = vx;

  let x = entity.x + vx * dtSeconds;
  if (x < minX) {
    x = minX;
    entity.vx = 0;
  } else if (x > maxX) {
    x = maxX;
    entity.vx = 0;
  }
  entity.x = x;
}
