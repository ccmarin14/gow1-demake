import { CONFIG } from '../config';
import { fillPixelPolygon } from '../entities/strikeArt';
import type { PixelSink } from '../entities/pixelBuffer';

/**
 * What is seen where the blades meet as Kratos turns a blow away (D-71): a star of steel, a ring that opens and a spray
 * of sparks thrown back at the attacker. The star and the ring go by the clock of the screen; the sparks by the one of the
 * game, so they hang in the air while time crawls and shoot off as it comes back. No Phaser here: tests run it directly.
 */

type Point = readonly [number, number];

interface ClashSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds of game time lived, and to live. */
  age: number;
  life: number;
}

/** How long the star and the ring last on the screen (ms). */
const STAR_MS = 330;
const RING_MS = 420;
/** The star tilts with the blades, and turns a little as it dies (degrees). */
const STAR_DEG = -24;
const STAR_TURN_DEG = 16;
const GRAVITY = 420;
/** Flight a spark has already behind it as it is born (s), and the length of its tail (s of flight). */
const BORN_AT = 0.03;
const TAIL = 0.026;

export class ParryClash {
  private x = 0;
  private y = 0;
  private floorY = 0;
  private toward: 1 | -1 = 1;
  private ms = Infinity;
  private seed = 7;
  private sparks: ClashSpark[] = [];

  /** The blades meet at (x, y); `toward` is the side the blow came from. */
  strike(x: number, y: number, toward: 1 | -1, floorY: number): void {
    Object.assign(this, { x, y, toward, floorY, ms: 0 });
    for (let i = 0; i < CONFIG.vfx.parryClash.sparks; i += 1) {
      // most of them back at him and up; one in five the other way
      const back = i % 5 === 4;
      const angle = (back ? Math.PI : 0) - (back ? -1 : 1) * (0.15 + this.random() * 1.05) + (this.random() - 0.5) * 0.5;
      const speed = 90 + this.random() ** 1.6 * 300;
      const [vx, vy] = [Math.cos(angle) * speed * toward, Math.sin(angle) * speed - 20];
      this.sparks.push({ x: x + vx * BORN_AT, y: y + vy * BORN_AT, vx, vy, age: 0, life: 0.22 + this.random() * 0.4 });
    }
  }

  get visible(): boolean {
    return this.ms < Math.max(STAR_MS, RING_MS) || this.sparks.length > 0;
  }

  /** `deltaMs` on the screen, of which the game went on at `pace` (0 to 1). */
  update(deltaMs: number, pace: number): void {
    this.ms += deltaMs;
    const dt = (deltaMs / 1000) * pace;
    for (const spark of this.sparks) {
      spark.age += dt;
      spark.vy += GRAVITY * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      if (spark.y > this.floorY - 1 && spark.vy > 0) Object.assign(spark, { y: this.floorY - 1, vy: -spark.vy * 0.4, vx: spark.vx * 0.6 });
    }
    this.sparks = this.sparks.filter(({ age, life }) => age < life);
  }

  draw(g: PixelSink): void {
    this.drawRing(g);
    this.drawSparks(g);
    this.drawStar(g);
  }

  private drawStar(g: PixelSink): void {
    if (this.ms >= STAR_MS) return;
    const { starPx, flashScale, colors } = CONFIG.vfx.parryClash;
    // open at once, whole while the world is stopped, then it closes
    const closing = Math.max(0, (this.ms - 90) / (STAR_MS - 90));
    const size = starPx * flashScale * Math.min(1, 0.6 + this.ms / 80) * (1 - closing) ** 1.4;
    if (size < 1.5) return;
    const deg = (STAR_DEG + STAR_TURN_DEG * closing) * this.toward;
    for (const [color, reach, half] of [[colors.edge, 1.12, 4], [colors.ember, 1, 3.2], [colors.gold, 0.84, 2.5], [colors.core, 0.62, 1.8]] as const) {
      for (let i = 0; i < 8; i += 1) {
        // the two long rays lie along the blow, the short ones cross it
        const length = size * reach * (i % 4 === 0 ? 1.35 : i % 2 === 0 ? 0.8 : 0.42);
        const a = ((deg + i * 45) * Math.PI) / 180;
        const [dx, dy] = [Math.cos(a), Math.sin(a)];
        const w = Math.max(0.8, half * (size / starPx));
        fillPixelPolygon(g, [[this.x + dx * length, this.y + dy * length], [this.x - dy * w, this.y + dx * w], [this.x + dy * w, this.y - dx * w]], color);
      }
    }
  }

  private drawRing(g: PixelSink): void {
    if (this.ms >= RING_MS) return;
    const { ringPx, flashScale, colors } = CONFIG.vfx.parryClash;
    const k = this.ms / RING_MS;
    const radius = 5 + (ringPx * flashScale - 5) * (1 - (1 - k) ** 3);
    if (radius < 6) return;
    const steps = Math.ceil(radius * 2 * Math.PI);
    const thick = k < 0.3 ? 2 : 1;
    g.fillStyle(k < 0.25 ? colors.hot : k < 0.6 ? colors.gold : colors.ember);
    for (let i = 0; i < steps; i += 1) {
      const turn = i / steps;
      // it breaks into arcs as it opens
      if (((turn * 9 + 0.35) % 1) < k * 0.95) continue;
      const a = turn * 2 * Math.PI;
      const y = Math.round(this.y + Math.sin(a) * radius);
      if (y + thick > this.floorY) continue;
      g.fillRect(Math.round(this.x + Math.cos(a) * radius), y, thick, thick);
    }
  }

  private drawSparks(g: PixelSink): void {
    const { colors } = CONFIG.vfx.parryClash;
    for (const { x, y, vx, vy, age, life } of this.sparks) {
      const k = age / life;
      const tail = Math.max(1, Math.round(Math.hypot(vx, vy) * TAIL * (1 - k * 0.6)));
      const [ux, uy] = unit(vx, vy);
      for (let i = tail; i >= 0; i -= 1) {
        g.fillStyle(i === 0 ? (k < 0.5 ? colors.core : colors.hot) : i < tail / 2 ? (k < 0.6 ? colors.hot : colors.gold) : k < 0.6 ? colors.gold : colors.ember);
        const [px, py] = [Math.round(x - ux * i), Math.round(y - uy * i)];
        if (py < this.floorY) g.fillRect(px, py, 1, 1);
      }
    }
  }

  private random(): number {
    this.seed = (this.seed * 9301 + 49297) % 233280;
    return this.seed / 233280;
  }
}

const unit = (x: number, y: number): Point => {
  const length = Math.hypot(x, y) || 1;
  return [x / length, y / length];
};

/** How dark the world behind the fighters is at `pace` (0 to 1 of the pace of the game): most while time crawls. */
export function parryDim(pace: number): number {
  const slowest = 1 - CONFIG.sim.parryTime.speed;
  return CONFIG.vfx.parryClash.dimAlpha * Math.min(1, Math.max(0, (1 - pace) / slowest));
}
