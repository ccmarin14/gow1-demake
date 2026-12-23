import { CONFIG } from '../config';
import { crescentBands, fillPixelPolygon } from '../entities/strikeArt';
import type { PixelSink } from '../entities/pixelBuffer';
import { tossSide } from '../sim/grab';
import type { EntityState } from '../sim/types';
import { tossBehindKratos, tossChainLines, tossFirePath, tossHookWorld } from './grabPose';

/**
 * The chains of the Toss (user: the dashed white line was ugly and the stretch did not read). As in GoW 1, two iron
 * chains end in the burning Blades of Chaos stuck in the soldier. Kratos swings him round at the end of them, and
 * when he is let go they leave rippling, snap tight when he reaches
 * the end of them, and the blades are torn out and fly back to Kratos' hands, on fire, with the chain bunching up
 * behind them. `TossChainMotion` decides where everything is (no Phaser: tests run it) and `drawTossChain` draws it.
 */

type Point = readonly [number, number];

export interface TossChainView {
  /** Center line of each chain from the hands to its blade (world px, one point per px or so): back one first. */
  strands: Point[][];
  blades: Array<{ pos: Point; deg: number }>;
  /** Where the flame of the blades streams to (unit vector) and how long it is (px). */
  flame: { dir: Point; lengthPx: number };
  /** 0..1 along the chain: where the glint of the snap runs, or null. */
  glint: number | null;
  /** True while the soldier passes behind Kratos: the chains go under him too. */
  behind: boolean;
}

export interface TossChainInput {
  player: Readonly<EntityState>;
  victim: Readonly<EntityState> | undefined;
  /** Texture key of the frame Kratos shows (his hands hold the chains). */
  frameKey: string;
  /** World tick, to reel back after the player cut the Toss short. */
  frame: number;
}

/** Middle of the tumbling body above his feet anchor (px). */
const BODY_CENTER_PX = 20;
/** Ripple of the chains as they leave: amplitude (px), and ticks until they are straight. */
const RIPPLE_PX = 6;
const RIPPLE_TICKS = 10;
/** Shudder of the tight chains (px) and how long before the pull it starts (ticks). */
const SHUDDER_PX = 2;
const TIGHT_TICKS = 5;
/** Height of the arc the blades fly back on, and the bunching of the chain behind them (px). */
const RETURN_ARC_PX = 12;
const RETURN_BUNCH_PX = 5;

interface Motion {
  phase: 'out' | 'back' | 'done';
  hook: Point;
  /** Where the blades were torn out, and how far through the return they are (ticks). */
  from: Point;
  progress: number;
  ticks: number;
  grabTicks: number;
  frame: number;
}

export class TossChainMotion {
  private motion: Motion | null = null;

  update({ player, victim, frameKey, frame }: TossChainInput): TossChainView | null {
    const toss = CONFIG.player.grab.toss;
    const t = player.grabTicks;
    const out = player.grabPhase === 'throw' && t >= toss.liftFrom;
    const last = this.motion;
    if (player.isDead || player.hitstunTicks > 0 || (last && frame < last.frame) || (!out && !last)) {
      this.motion = null;
      return null;
    }
    const m: Motion =
      last && !(out && t < last.grabTicks)
        ? last
        : { phase: 'out', hook: [player.x, player.y], from: [player.x, player.y], progress: 0, ticks: 1, grabTicks: t, frame };
    this.motion = m;
    const since = t - toss.releaseTick;
    // the hitstop freezes `grabTicks` but not the world tick: the return only follows the latter once the Toss is over
    const elapsed = out ? t - m.grabTicks : frame - m.frame;
    const startReturn = (ticks: number): void => {
      m.phase = 'back';
      m.from = m.hook;
      m.progress = 0;
      m.ticks = ticks;
    };
    if (m.phase === 'back') m.progress += elapsed;
    else if (m.phase === 'out') {
      const pullAt = toss.chainTicks - toss.chainReturnTicks;
      if (!out) startReturn(toss.cancelReelTicks);
      else if (since < 0 || (since === 0 && victim?.aiState === 'grabbed')) m.hook = tossHookWorld(player, t);
      else if (victim && since < pullAt && (since === 0 || !victim.grounded)) m.hook = [victim.x, victim.y - BODY_CENTER_PX];
      else startReturn(toss.chainReturnTicks);
    }
    if (out) m.grabTicks = t;
    m.frame = frame;
    if (m.phase === 'back' && m.progress >= m.ticks) m.phase = 'done';
    if (m.phase === 'done') {
      if (!out) this.motion = null;
      return null;
    }
    return m.phase === 'out' ? this.outward(player, frameKey, m, since) : this.returning(player, frameKey, m);
  }

  private outward(player: Readonly<EntityState>, frameKey: string, m: Motion, since: number): TossChainView | null {
    const toss = CONFIG.player.grab.toss;
    const grip = tossChainLines(player, frameKey, m.hook)[0]?.[0];
    if (!grip) return null;
    const tightFrom = toss.chainTicks - toss.chainReturnTicks - TIGHT_TICKS;
    const tight = since - tightFrom;
    const ripple = since < 0 ? 0 : RIPPLE_PX * Math.max(0, 1 - since / RIPPLE_TICKS);
    const shudder = tight >= 0 ? SHUDDER_PX * (1 - tight / TIGHT_TICKS) * (since % 2 === 0 ? 1 : -1) : 0;
    const wave = (side: number) => (u: number): number =>
      side * ripple * Math.sin(Math.PI * (side > 0 ? 2.5 : 1.7) * u - since * 0.9) + shudder * Math.sin(Math.PI * 3 * u);
    return {
      strands: [strand(grip, m.hook, wave(-0.7), player.y), strand(grip, m.hook, wave(1), player.y)],
      blades: bladesAt(m.hook, grip),
      // stuck in the soldier, the fire is blown back along the chain
      flame: { dir: unit(m.hook, grip), lengthPx: since < 0 ? 6 : 9 + (since % 3) * 2 },
      glint: tight >= 0 ? (tight + 1) / TIGHT_TICKS : null,
      behind: tossBehindKratos(player),
    };
  }

  private returning(player: Readonly<EntityState>, frameKey: string, m: Motion): TossChainView | null {
    const grip = tossChainLines(player, frameKey, m.from)[0]?.[0];
    if (!grip) return null;
    const k = m.progress / m.ticks;
    // torn out slowly, then faster and faster into his hands
    const e = k ** 1.6;
    const height = Math.min(RETURN_ARC_PX, Math.hypot(m.from[0] - grip[0], m.from[1] - grip[1]) / 6);
    const at: Point = [
      m.from[0] + (grip[0] - m.from[0]) * e,
      m.from[1] + (grip[1] - m.from[1]) * e - Math.sin(Math.PI * e) * height,
    ];
    m.hook = at;
    const bunch = Math.min(RETURN_BUNCH_PX, Math.hypot(at[0] - grip[0], at[1] - grip[1]) / 8) * Math.sin(Math.PI * Math.min(1, k + 0.15));
    // each chain bunches up its own way: the same wave mirrored looked like a braid
    const wave = (size: number, humps: number, shift: number) => (u: number): number =>
      size * bunch * Math.sin(Math.PI * humps * u + m.progress * 1.3 + shift);
    return {
      strands: [strand(grip, at, wave(0.6, 1.8, 2), player.y), strand(grip, at, wave(1, 2.6, 0), player.y)],
      blades: bladesAt(at, grip),
      // pulled by the hilt: the fire streams away from Kratos, longer as they speed up
      flame: { dir: unit(grip, at), lengthPx: 10 + Math.round(10 * k) + (Math.floor(m.progress) % 2) * 2 },
      glint: null,
      behind: false,
    };
  }
}

function unit(a: Point, b: Point): Point {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

/** Both blades point away from Kratos, open like a fork so that each one reads. */
function bladesAt(hook: Point, grip: Point): TossChainView['blades'] {
  const deg = (Math.atan2(hook[1] - grip[1], hook[0] - grip[0]) * 180) / Math.PI;
  return [
    { pos: [hook[0], hook[1] + 4], deg: deg + 22.5 },
    { pos: [hook[0], hook[1] - 2], deg: deg - 22.5 },
  ];
}

/** The chain's center line: straight from `a` to `b`, moved across by `wave` (px at 0..1) and never under the deck. */
function strand(a: Point, b: Point, wave: (u: number) => number, floorY: number): Point[] {
  const steps = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
  const [dx, dy] = unit(a, b);
  const points: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    // tied at both ends
    const across = wave(u) * Math.min(1, 4 * u, 4 * (1 - u));
    points.push([a[0] + (b[0] - a[0]) * u - dy * across, Math.min(floorY - 2, a[1] + (b[1] - a[1]) * u + dx * across)]);
  }
  return points;
}

/** Iron of a link: lit edge, body, shaded edge and the dark inside it. */
interface LinkColors {
  light: number;
  mid: number;
  dark: number;
  hole: number;
}

/**
 * Links along `points`, every other one seen face-on (a ring 5 px long and 3 px wide) and edge-on (a bar), like a
 * real chain. The last px before the blade glow with its heat, and `glint` lights the links it runs over.
 */
export function drawLinks(g: PixelSink, points: readonly Point[], iron: LinkColors, hot: LinkColors, glint: number | null): void {
  const { pitchPx, hotPx, glintColor } = CONFIG.presentation.tossChain;
  const along: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = along[along.length - 1];
  let k = 1;
  // counted from the blade, so the links do not crawl along the chain while it pays out
  const count = Math.floor(total / pitchPx);
  for (let link = count; link >= 0; link -= 1) {
    const s = total - link * pitchPx;
    while (k < along.length - 1 && along[k] < s) k += 1;
    const [a, b] = [points[k - 1], points[k]];
    const f = Math.min(1, Math.max(0, (s - along[k - 1]) / Math.max(1e-6, along[k] - along[k - 1])));
    const [cos, sin] = unit(a, b);
    const cx = Math.round(a[0] + (b[0] - a[0]) * f);
    const cy = Math.round(a[1] + (b[1] - a[1]) * f);
    const lit = glint !== null && Math.abs(s / Math.max(1, total) - glint) < 0.12;
    const colors = total - s < hotPx ? hot : iron;
    const face = link % 2 === 0;
    for (let dy = -3; dy <= 3; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        const u = Math.abs(dx * cos + dy * sin);
        const v = -dx * sin + dy * cos;
        const inside = face ? u <= 2.5 && Math.abs(v) <= (u > 1.5 ? 0.5 : 1.5) : u <= 1.6 && Math.abs(v) <= 0.5;
        if (!inside) continue;
        const hole = face && u <= 1.5 && Math.abs(v) <= 0.5;
        // the light comes from above whatever side the chain leaves to
        const up = v * (cos < 0 ? -1 : 1);
        const color = hole ? colors.hole : lit ? glintColor : !face ? colors.mid : up < -0.5 ? colors.light : up > 0.5 ? colors.dark : colors.mid;
        g.fillStyle(color, 1);
        g.fillRect(cx + dx, cy + dy, 1, 1);
      }
    }
  }
}

/** A flame that streams from the blades: four flat bands, like the fire of the other strikes. */
function drawFlame(g: PixelSink, at: Point, dir: Point, lengthPx: number): void {
  const { edge, red, orange, white } = CONFIG.presentation.strikeArt.trail;
  const layers: Array<[number, number, number]> = [
    [edge, 1, 4],
    [red, 0.85, 3],
    [orange, 0.6, 2],
    [white, 0.3, 1],
  ];
  for (const [color, reach, half] of layers) {
    const tip: Point = [at[0] + dir[0] * lengthPx * reach, at[1] + dir[1] * lengthPx * reach];
    const nose: Point = [at[0] - dir[0] * half, at[1] - dir[1] * half];
    fillPixelPolygon(g, [nose, [at[0] - dir[1] * half, at[1] + dir[0] * half], tip, [at[0] + dir[1] * half, at[1] - dir[0] * half]], color);
  }
}

/** The fire and both chains (the blades themselves are images, placed by the layer over this). */
export function drawTossChain(g: PixelSink, view: TossChainView): void {
  const { iron, backIron, hot } = CONFIG.presentation.tossChain;
  const [a, b] = view.blades;
  const at: Point = [(a.pos[0] + b.pos[0]) / 2, (a.pos[1] + b.pos[1]) / 2];
  drawFlame(g, at, view.flame.dir, view.flame.lengthPx);
  drawLinks(g, view.strands[0].map(([x, y]): Point => [x, y + 2]), backIron, hot, null);
  drawLinks(g, view.strands[1], iron, hot, view.glint);
}

/** Ticks after the release in which the arc of the whip burns out. */
export const WHIP_FIRE_FADE_TICKS = 5;

/** The fire behind the soldier as he is swung; after the release it burns out from its tail. */
export function drawWhipFire(g: PixelSink, player: Readonly<EntityState>): void {
  const { releaseTick, snapTicks } = CONFIG.player.grab.toss;
  const { trail } = CONFIG.presentation.strikeArt;
  const { whipWidthPx, swingWidthPx } = CONFIG.presentation.tossChain;
  const since = player.grabTicks - releaseTick;
  if (player.grabPhase !== 'throw' || since >= WHIP_FIRE_FADE_TICKS) return;
  const gone = Math.max(0, since) / WHIP_FIRE_FADE_TICKS;
  const width = since >= -snapTicks ? whipWidthPx : swingWidthPx;
  // built as if he were let go to the right, then mirrored
  const path = tossFirePath(player);
  const burning = path.slice(Math.floor(gone * (path.length - 3)));
  const side = tossSide(player);
  for (const band of crescentBands(burning, width * (1 - gone * 0.6), trail)) {
    fillPixelPolygon(g, band.points.map(([x, y]): [number, number] => [player.x + side * x, player.y + Math.min(-1, y)]), band.color);
  }
}
