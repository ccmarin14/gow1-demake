import { CONFIG } from '../config';
import { parryGameTime, parryTimeAfterPress, parryTimeLength } from './parryTime';
import type { GameAction, InputTrace } from './types';
import { sortActions } from './types';
import { World } from './world';

/** What the player answers a parry with; the guard and walking are not an answer. */
const ANSWERS: ReadonlySet<GameAction> = new Set<GameAction>([
  'light-attack', 'heavy-attack', 'grab', 'jump', 'magic', 'counter', 'dodge', 'dodge-forward', 'dodge-back', 'dodge-left', 'dodge-right',
]);

export class Simulation {
  readonly world = new World();

  private accumulatorMicros = 0;
  /** Real time since the last parry (us), or `null` when time goes at its pace. */
  private parryClock: number | null = null;
  /** A button pressed too early to bring time back: it does as soon as it can. */
  private parryAnswered = false;
  private pace = 1;
  /** How much of the last tick has been shown. */
  private shown = 1;
  private parrySlowPlayer: object | undefined;
  private slowInputs: GameAction[][] = [];
  private lastSlowInput: GameAction[] = [];
  private recording: InputTrace | null = null;
  /**
   * Actions read in frames that ran no tick (a frame shorter than a tick):
   * they apply on the next tick instead of being lost, so a quick tap on a
   * button still counts.
   */
  private carried: readonly GameAction[] = [];

  fixedStep(actions: readonly GameAction[] = []): void {
    const canonical = sortActions(actions);
    const player = this.world.peekEntity('player');
    const contacts = player?.parryContacts ?? 0;
    this.world.step(canonical);
    if (player && player === this.world.peekEntity('player') && (player.parryContacts ?? 0) > contacts) {
      this.parryClock = 0;
      this.parryAnswered = false;
      this.parrySlowPlayer = player;
      this.lastSlowInput = [...canonical];
    }
    if (this.recording) {
      this.recording.push({ frame: this.world.frame, actions: canonical });
    }
  }

  advance(deltaMs: number, actions: readonly GameAction[] = []): number {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
      return 0;
    }
    if (this.parrySlowPlayer && this.parrySlowPlayer !== this.world.peekEntity('player')) {
      this.parryClock = null;
      this.parrySlowPlayer = undefined;
      this.slowInputs = [];
      this.lastSlowInput = [];
      this.carried = [];
    }
    const elapsed = Math.round(deltaMs * 1000);
    const slowed = this.parryClock !== null || this.world.finisherPace() < 1;
    const gained = this.passes(elapsed);
    this.pace = gained / elapsed;
    this.accumulatorMicros += gained;
    if (slowed || this.slowInputs.length > 0) {
      const current = sortActions(actions);
      if (current.join('|') !== this.lastSlowInput.join('|')) {
        if (current.some((action) => ANSWERS.has(action) && !this.lastSlowInput.includes(action))) this.parryAnswered = true;
        this.slowInputs.push([...current]);
        this.lastSlowInput = [...current];
      }
    }
    const first = this.carried.length > 0 ? [...new Set([...this.carried, ...actions])] : actions;
    let ticks = 0;
    while (
      this.accumulatorMicros >= CONFIG.sim.tickMicros &&
      ticks < CONFIG.sim.maxCatchUpTicks
    ) {
      const before = this.parryClock;
      this.fixedStep(this.slowInputs.shift() ?? (ticks === 0 ? first : actions));
      this.accumulatorMicros -= CONFIG.sim.tickMicros;
      // the blow was turned away on this tick: what is left of the frame is already slow
      if (this.parryClock === 0 && before !== 0) this.accumulatorMicros = this.passes(Math.max(0, this.accumulatorMicros));
      ticks += 1;
    }
    this.carried = ticks === 0 ? first : [];
    // at full speed a screen is a tick; when it goes slower, what is seen goes from one tick to the next
    const along = this.pace < 1 && !this.world.standsStill() ? Math.min(1, this.accumulatorMicros / CONFIG.sim.tickMicros) : 1;
    this.shown = ticks === 0 ? Math.max(this.shown, along) : along;
    if (this.accumulatorMicros > CONFIG.sim.maxAccumulatorMicros) {
      this.accumulatorMicros = CONFIG.sim.maxAccumulatorMicros;
    }
    return ticks;
  }

  /** How fast the game went on the last frame, from 0 (stopped) to 1: the scene slows what is only seen with it. */
  timeScale(): number {
    return this.pace;
  }

  /** In slow motion, how much of the way from the last tick to this one is on screen (0..1). */
  betweenTicks(): number {
    return this.shown;
  }

  /** Game time that goes by in `real` us. */
  private passes(real: number): number {
    if (this.parryClock === null) return Math.round(real * this.world.finisherPace());
    if (this.parryAnswered) this.parryClock = parryTimeAfterPress(this.parryClock);
    const end = parryTimeLength();
    const from = this.parryClock;
    const to = from + real;
    this.parryClock = to >= end ? null : to;
    return Math.round(parryGameTime(Math.min(to, end)) - parryGameTime(from)) + Math.max(0, to - end);
  }

  stepManual(frames: number, actions: readonly GameAction[] = []): void {
    const count = Math.max(0, Math.floor(frames));
    for (let i = 0; i < count; i += 1) {
      this.fixedStep(actions);
    }
  }

  startRecording(): void {
    this.recording = [];
  }

  stopRecording(): InputTrace {
    const trace = this.recording ?? [];
    this.recording = null;
    return trace;
  }

  isRecording(): boolean {
    return this.recording !== null;
  }

  replay(trace: InputTrace): void {
    this.recording = null;
    this.world.reset();
    this.resetClock();
    for (const frame of trace) {
      this.fixedStep(frame.actions);
    }
  }

  resetClock(): void {
    this.accumulatorMicros = 0;
    this.parryClock = null;
    this.pace = 1;
    this.shown = 1;
    this.parrySlowPlayer = undefined;
    this.slowInputs = [];
    this.lastSlowInput = [];
    this.carried = [];
  }
}
