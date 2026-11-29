/** Preserve every simulation contact when several ticks precede a render. */
export function parryFeedbackCount(current: number, previous: number): number {
  return Math.max(0, current - previous);
}
