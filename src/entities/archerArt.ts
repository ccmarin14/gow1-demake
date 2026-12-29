/**
 * Which of his drawings the archer shows at each moment and where his arrow is drawn, in whole pixels. The simulation says
 * his state; what it does not keep (how far he has walked, when he turned, landed or died) is remembered here. Without
 * Phaser, so node can test it.
 */
import ARCHER_ANCHORS from '../assets/archer-anchors.json' with { type: 'json' };
import { ARCHER_KEY } from '../assets/manifest';
import { CONFIG } from '../config';
import { drivenKey, ownFrame, tumbleFrame, victimPose } from '../scene/grabPose';
import { isOnPost, shotAt } from '../sim/archer';
import type { ArrowState, EntityState } from '../sim/types';

/** Ground he covers in each of the eight frames of his walk: the foot on the deck does not slide. */
export const STEP_PX = 3.5;
/** Ticks he takes to raise the bow towards a shot at an angle. */
const RAISE_TICKS = 5;
/** Ticks since he let go: the string still quivering, the arm following through, the bow coming down. */
const LOOSE_TICKS = [4, 14, 24] as const;
const TURN_FRAME_TICKS = 3;
/** A hit: thrown back for these ticks, doubled over, and straightening up in the last ones. */
const THROWN_BACK_TICKS = 6;
const STRAIGHTEN_TICKS = 5;
/** Tick of his death each frame of the fall starts at, and the one he starts at if he was falling already. */
const DEATH_FROM = [0, 6, 12, 18, 24, 31] as const;
const FALLING_FROM = 3;
/** Coming in he crouches as he lands, then rises. */
const LAND_TICKS = [5, 11] as const;
/** Upwards speed (px/s) over which he is still pushing off. */
const LEAP_VY = -90;
/** From here on he is thrown, not lifted, and tumbles (as the legionnaire). */
const TUMBLE_VX = 160;
const GLINT_TICKS = 9;

type Point = readonly [number, number];
const TIPS = ARCHER_ANCHORS as unknown as Record<string, { tip?: Point }>;

/** The name of the drawings for a shot along `vx`, `vy`: 15 degrees apart, up to 45, down (`d`) or up (`u`). */
export function pitchName(vx: number, vy: number): string {
  const steps = Math.min(3, Math.round(Math.abs(Math.atan2(vy, Math.abs(vx))) / (Math.PI / 12)));
  return steps === 0 ? '00' : `${vy > 0 ? 'd' : 'u'}${steps * 15}`;
}

export interface ArcherLook {
  readonly key: string;
  readonly flipX: boolean;
}

/** The archer as an actor: one per archer, asked once per picture. */
export class ArcherActor {
  private x: number | null = null;
  private walked = 0;
  private pitch = '00';
  private facing: number | null = null;
  private turnedAt = -Infinity;
  private leaping = false;
  private landedAt = -Infinity;
  private falling = false;
  private diedAt: number | null = null;

  /** What he shows at this `frame` of the world. */
  see(archer: Readonly<EntityState>, player: Readonly<EntityState> | null, frame: number): ArcherLook {
    const { aiState } = archer;
    const flipX = archer.facing === -1;
    const moved = Math.abs(archer.x - (this.x ?? archer.x));
    this.x = archer.x;
    const standing = aiState === 'idle' || aiState === 'reposition';
    if (this.facing !== archer.facing) this.turnedAt = standing && this.facing !== null ? frame : -Infinity;
    this.facing = archer.facing;
    if (aiState !== 'death') this.diedAt = null;
    if (aiState !== 'reposition') this.walked = 0;

    const held = player ? victimPose(player, archer) : null;
    if (held) {
      // from the deck, under the knee of Kratos, there is no fall left to act
      this.diedAt = held.textureKey === 'archer-death-05' ? -Infinity : null;
      return { key: held.textureKey, flipX: held.flipX };
    }
    if (!archer.grounded) return this.inTheAir(archer, flipX);

    switch (aiState) {
      case 'death': {
        this.diedAt ??= this.falling ? frame - DEATH_FROM[FALLING_FROM] : frame;
        const age = frame - this.diedAt;
        return { key: `archer-death-0${DEATH_FROM.filter((from) => age >= from).length - 1}`, flipX };
      }
      case 'hitstun': {
        const back = archer.aiTicks < THROWN_BACK_TICKS && !this.falling;
        return { key: `archer-hit-0${archer.hitstunTicks <= STRAIGHTEN_TICKS ? 2 : back ? 0 : 1}`, flipX };
      }
      case 'grabbed':
        return { key: 'archer-held-00', flipX };
      default:
        this.falling = false;
    }

    if (aiState === 'aim') {
      const shot = player && isOnPost(archer) ? shotAt(archer, player) : null;
      this.pitch = shot ? pitchName(shot.vx, shot.vy) : '00';
      return { key: shot && archer.aiTicks < RAISE_TICKS ? 'archer-draw-00' : `archer-aim-${this.pitch}`, flipX };
    }
    if (aiState === 'shoot' || aiState === 'recover') {
      const since = archer.aiTicks + (aiState === 'recover' ? CONFIG.enemy.archer.shootTicks : 0);
      const [quiver, through, lowered] = LOOSE_TICKS;
      if (since < through) return { key: `archer-loose-${since < quiver ? 'a' : 'b'}-${this.pitch}`, flipX };
      return { key: since < lowered ? 'archer-lower-00' : ARCHER_KEY, flipX };
    }

    if (this.leaping) this.landedAt = frame;
    this.leaping = false;
    const landed = frame - this.landedAt;
    if (landed < LAND_TICKS[1]) return { key: landed < LAND_TICKS[0] ? 'archer-spawn-02' : 'archer-spawn-03', flipX };
    const turning = Math.floor((frame - this.turnedAt) / TURN_FRAME_TICKS);
    if (turning < 3) return { key: turning === 1 ? 'archer-turn-00' : 'archer-turn-01', flipX: turning === 0 ? !flipX : flipX };
    if (aiState !== 'reposition' || Math.abs(archer.vx) < 1) {
      this.walked = 0;
      return { key: ARCHER_KEY, flipX };
    }
    this.walked += moved;
    const step = Math.floor(this.walked / STEP_PX) % 8;
    return { key: `archer-${archer.vx * archer.facing > 0 ? 'walk' : 'back'}-0${step}`, flipX };
  }

  private inTheAir(archer: Readonly<EntityState>, flipX: boolean): ArcherLook {
    if (archer.aiState === 'spawning') {
      this.leaping = true;
      return { key: archer.vy < LEAP_VY ? 'archer-spawn-00' : 'archer-spawn-01', flipX };
    }
    this.falling = true;
    if ((archer.aiState === 'juggle' || archer.thrownDead) && Math.abs(archer.vx) >= TUMBLE_VX) {
      return { key: tumbleFrame(archer), flipX: archer.vx < 0 };
    }
    if (archer.drivenDown) return { key: ownFrame(archer, drivenKey(archer)), flipX };
    return { key: archer.vy < 0 ? 'archer-air-00' : 'archer-air-01', flipX };
  }
}

/** Where the head of the arrow glints just before he lets go, if the drawing `key` has one (world px), or `null`. */
export function glintAt(archer: Readonly<EntityState>, key: string): Point | null {
  const tip = TIPS[key]?.tip;
  if (!tip || archer.aiState !== 'aim' || archer.aiTicks < CONFIG.enemy.archer.aimTicks - GLINT_TICKS) return null;
  return [Math.round(archer.x) + archer.facing * tip[0], Math.round(archer.y) + tip[1]];
}

/** Where the simulation lets the arrow go, from his feet; half the length of the drawn arrow; ticks it takes to settle. */
const RELEASE: Point = [16, -24];
const HALF_ARROW = 10;
const SETTLE_TICKS = 16;
const FLICKER_TICKS = 3;

/**
 * The picture of an arrow: it leaves the bow of the drawing and in a few ticks comes to where it really is, which is where
 * it hits. `x`, `y` is its middle.
 */
export function arrowSprite(arrow: Readonly<ArrowState>): ArcherLook & { x: number; y: number } {
  const { vx, vy, ageTicks } = arrow;
  const key = `archer-arrow-${pitchName(vx, vy)}-${Math.floor(ageTicks / FLICKER_TICKS) % 2 === 0 ? 1 : 0}`;
  // sent back by Kratos it flies the other way, but it left the bow the way it came
  const way = arrow.reflected ? -1 : 1;
  const [shotX, shotY] = [vx * way, vy * way];
  const tip = TIPS[`archer-aim-${pitchName(shotX, shotY)}`]?.tip;
  const left = Math.max(0, 1 - ageTicks / SETTLE_TICKS);
  if (!tip || left === 0) return { key, flipX: vx < 0, x: arrow.x, y: arrow.y };
  const speed = Math.hypot(shotX, shotY) || 1;
  return {
    key,
    flipX: vx < 0,
    x: arrow.x + left * Math.sign(shotX) * (tip[0] - (Math.abs(shotX) / speed) * HALF_ARROW - RELEASE[0]),
    y: arrow.y + left * (tip[1] - (shotY / speed) * HALF_ARROW - RELEASE[1]),
  };
}

/** Longest the light behind an arrow gets, along its flight (px). */
export const BEAM_PX = 58;
/** How far along the beam each layer goes (0 the arrow, 1 the end) and how many pixels high it is. */
const BEAM_LAYERS = [
  { tone: 'halo', until: 0.8, from: 9, to: 3 },
  { tone: 'edge', until: 1, from: 3, to: 1 },
  { tone: 'body', until: 0.72, from: 3, to: 1 },
  { tone: 'core', until: 0.42, from: 1, to: 1 },
] as const;
/** Over the last stretch the edge breaks into sparks: one pixel in three is missing, always the same ones of the deck. */
const BROKEN_FROM = 0.72;
/** Light lost from its end every tick once the arrow is gone (px). */
const FADE_PX = 9;

export type BeamTone = (typeof BEAM_LAYERS)[number]['tone'];
/** A column of light: `h` pixels down from `y`. */
export interface BeamSlice {
  readonly x: number;
  readonly y: number;
  readonly h: number;
  readonly tone: BeamTone;
}

/**
 * The light an arrow leaves behind: it follows the way the arrow was drawn, hot and thick at the arrow, thin and broken into
 * sparks at its end. Bottom layer first.
 */
export class ArrowBeam {
  /** Where the arrow has been drawn, newest first. */
  private path: { x: number; y: number }[] = [];
  private age = -1;
  private reflected = false;
  private length = BEAM_PX;

  follow(arrow: Readonly<ArrowState>): void {
    if (arrow.ageTicks === this.age) return;
    this.age = arrow.ageTicks;
    if (arrow.reflected !== this.reflected) this.path = [];
    this.reflected = arrow.reflected;
    const { x, y } = arrowSprite(arrow);
    this.path.unshift({ x, y });
    while (this.path.length > 2 && Math.abs(this.path[this.path.length - 2].x - x) > BEAM_PX) this.path.pop();
  }

  /** The arrow has ended on Kratos: its light reaches as far as its head did, and not only to its middle. */
  land(arrow: Readonly<ArrowState>): void {
    const { x, y } = arrowSprite(arrow);
    const speed = Math.hypot(arrow.vx, arrow.vy) || 1;
    this.path.unshift({ x: x + (arrow.vx / speed) * HALF_ARROW, y: y + (arrow.vy / speed) * HALF_ARROW });
  }

  /** One tick after the arrow is gone: the light runs into where it ended. False once there is none left. */
  fade(): boolean {
    this.length = Math.max(0, this.length - FADE_PX);
    return this.slices().length > 0;
  }

  slices(): BeamSlice[] {
    const columns: { x: number; y: number; at: number }[] = [];
    let run = 0;
    for (let i = 1; i < this.path.length && run < this.length; i += 1) {
      const [a, b] = [this.path[i - 1], this.path[i]];
      const [from, to] = [Math.round(a.x), Math.round(b.x)];
      const stretch = Math.hypot(b.x - a.x, b.y - a.y);
      for (let n = 0; n < Math.abs(to - from); n += 1) {
        const k = n / Math.abs(to - from);
        const at = (run + stretch * k) / BEAM_PX;
        if (at * BEAM_PX < this.length) columns.push({ x: from + Math.sign(to - from) * n, y: a.y + (b.y - a.y) * k, at });
      }
      run += stretch;
    }
    return BEAM_LAYERS.flatMap(({ tone, until, from, to }) =>
      columns
        .filter(({ x, at }) => at < until && !(tone === 'edge' && at > BROKEN_FROM && ((x % 3) + 3) % 3 === 0))
        .map(({ x, y, at }) => {
          // odd heights, so that it stays centred on the arrow
          const h = Math.round((from + (to - from) * (at / until) - 1) / 2) * 2 + 1;
          return { x, y: Math.round(y) - (h - 1) / 2, h, tone };
        }),
    );
  }
}
