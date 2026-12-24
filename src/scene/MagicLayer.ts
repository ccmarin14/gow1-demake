import type Phaser from 'phaser';
import { CONFIG, PLAYER_SPRITE_HEIGHT } from '../config';
import {
  crackleSeed,
  drawArc,
  drawBolt,
  drawBurst,
  drawElectrocuted,
  drawFloorSparks,
  drawGlow,
  drawLeader,
  drawWave,
} from '../entities/magicArt';
import { PixelLayer } from '../entities/pixelLayer';
import { magicWaveRadiusAtTick } from '../sim/magic';
import type { EntityState } from '../sim/types';
import { lastShockAge, magicBoltEndY } from './magicPose';

const HALF_WIDTH = 124;
const ABOVE = 116;
const BELOW = 16;
/** Ticks the sparks on the deck outlive the cast, also when a press cuts it. */
const RESIDUE_TICKS = 12;
/** Ticks between two re-strikes of the bolt, and how long each one burns. */
const RESTRIKE_TICKS = 8;
const RESTRIKE_BURN_TICKS = 3;

/**
 * Poseidon's Rage on pixel layers, behind the fighters and in front of them, redrawn once per simulation tick. The light
 * around Kratos has its own: it is the widest shape and changes only with the pulse of the bolt.
 */
export class MagicLayer {
  private readonly glow: PixelLayer;
  private readonly back: PixelLayer;
  private readonly front: PixelLayer;
  private readonly glowAt = { x: 0, y: 0, radius: 0 };
  private frame = -1;
  private blank = true;
  /** Tick of the wave on which each enemy was first reached, in the order of `magicHitIds`. */
  private readonly reachedAt: number[] = [];
  private residue: { x: number; y: number; frame: number } | null = null;

  constructor(scene: Phaser.Scene) {
    const cfg = CONFIG.vfx.magicWave;
    const side = cfg.glowRadiusPx * 2 + 1;
    this.glow = new PixelLayer(scene, 'magic-glow-layer', cfg.groundDepth, side, side);
    this.back = new PixelLayer(scene, 'magic-back-layer', cfg.groundDepth, HALF_WIDTH * 2, ABOVE + BELOW);
    this.front = new PixelLayer(scene, 'magic-front-layer', cfg.boltDepth, HALF_WIDTH * 2, ABOVE + BELOW);
  }

  /** Draws the cast. Returns how many enemies the wave has reached for the first time since the last call. */
  update(player: Readonly<EntityState> | null, find: (id: string) => Readonly<EntityState> | null | undefined, frame: number): number {
    const phase = player?.magicPhase ?? 'none';
    if (frame === this.frame) return 0;
    this.frame = frame;
    if (phase === 'active' && player) {
      const last = this.residue ?? (this.residue = { x: 0, y: 0, frame: 0 });
      last.x = player.x;
      last.y = player.y;
      last.frame = frame;
    } else if (this.residue && (frame < this.residue.frame || frame - this.residue.frame >= RESIDUE_TICKS)) {
      this.residue = null;
    }
    const busy = phase === 'startup' || phase === 'active' || this.residue !== null;
    if (!busy && this.blank) return 0;
    this.back.clear();
    this.front.clear();
    if (phase !== 'active') this.light(0, 0, 0);
    let reached = 0;
    if (phase === 'startup' && player) {
      this.reachedAt.length = 0;
      this.aim(player.x, player.y);
      this.drawStartup(player);
    } else if (phase === 'active' && player) {
      this.aim(player.x, player.y);
      reached = this.drawActive(player, find);
    } else if (this.residue) {
      const age = frame - this.residue.frame;
      this.aim(this.residue.x, this.residue.y);
      drawFloorSparks(this.front, this.residue.x, this.residue.y, 46, Math.ceil((8 * (RESIDUE_TICKS - age)) / RESIDUE_TICKS), crackleSeed(age, 7));
    }
    this.back.flush();
    this.front.flush();
    this.blank = !busy;
    return reached;
  }

  private aim(x: number, y: number): void {
    this.back.setWindow(x - HALF_WIDTH, y - ABOVE);
    this.front.setWindow(x - HALF_WIDTH, y - ABOVE);
  }

  /** Lights the pool of light, or puts it out with radius 0; it is redrawn only when it changes. */
  private light(x: number, y: number, radius: number): void {
    const at = this.glowAt;
    if (at.x === x && at.y === y && at.radius === radius) return;
    at.x = x;
    at.y = y;
    at.radius = radius;
    this.glow.clear();
    this.glow.setWindow(x - CONFIG.vfx.magicWave.glowRadiusPx, y - CONFIG.vfx.magicWave.glowRadiusPx);
    if (radius > 0) drawGlow(this.glow, x, y, radius);
    this.glow.flush();
  }

  /** From the very press: the blades crackle, the deck answers and a thread looks for him from the sky. */
  private drawStartup(player: Readonly<EntityState>): void {
    const cfg = CONFIG.vfx.magicWave;
    const total = CONFIG.player.magic.poseidonsRage.startupTicks;
    const { x, y, magicTicks: tick } = player;
    const seed = crackleSeed(tick, 1);
    const charge = (tick + 1) / total;
    for (let i = 0; i < 3; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const hand = y - 14 - i * 7;
      drawArc(this.front, x + side * 6, hand, x + side * (12 + Math.round(charge * 6)), hand - 9, 3, seed + i, i === 0 || charge > 0.6);
    }
    drawFloorSparks(this.front, x, y, 34 - charge * 22, 4, seed);
    const leader = (tick - total / 2) / (total / 2);
    if (leader > 0) drawLeader(this.front, x, y - cfg.boltStartAbovePx, y - PLAYER_SPRITE_HEIGHT * cfg.boltStopAtBodyFraction, Math.min(1, leader), seed);
  }

  private drawActive(player: Readonly<EntityState>, find: (id: string) => Readonly<EntityState> | null | undefined): number {
    const cfg = CONFIG.vfx.magicWave;
    const { x, y, magicTicks: tick } = player;
    const seed = crackleSeed(tick, 2);
    const endY = Math.round(magicBoltEndY(player));
    const strikes = tick % RESTRIKE_TICKS < RESTRIKE_BURN_TICKS;

    this.light(Math.round(x), endY, strikes ? cfg.glowRadiusPx : cfg.glowRadiusPx - 6);
    const radius = magicWaveRadiusAtTick(tick);
    drawWave(this.back, x, y, radius, false, seed);

    // current grips him where the bolt ends and runs down to the deck
    for (const side of [-1, 1]) {
      drawArc(this.front, x, endY, x + side * (9 + ((seed + side) % 7)), endY + 8 + (seed % 9), 3, seed + 20 + side, strikes);
    }
    drawBolt(this.front, Math.round(x), y - cfg.boltStartAbovePx, endY, strikes ? 2 : 1, seed);
    drawBurst(this.front, x, endY, tick, 26);

    const ids = player.magicHitIds;
    const count = ids?.length ?? 0;
    const reached = Math.max(0, count - this.reachedAt.length);
    while (this.reachedAt.length < count) this.reachedAt.push(tick);
    for (let i = 0; i < count; i += 1) {
      const enemy = find(ids![i]);
      if (!enemy) continue;
      const hydra = enemy.kind === 'hydra';
      const ex = Math.round(hydra ? Math.max(enemy.x - 100, Math.min(enemy.x, x + 60)) : enemy.x);
      const ey = Math.round(enemy.y);
      const since = lastShockAge(player, enemy.id);
      if (since !== null) drawElectrocuted(this.front, ex, ey, enemy.aiState === 'death' ? 16 : hydra ? 70 : 44, since, crackleSeed(tick, 11 + i));
      drawBurst(this.front, ex, ey - 24, tick - this.reachedAt[i], 13);
    }
    drawWave(this.front, x, y, radius, true, seed);
    return reached;
  }

  clear(): void {
    this.residue = null;
    this.reachedAt.length = 0;
    this.frame = -1;
    this.blank = true;
    this.light(0, 0, 0);
    this.back.clear().flush();
    this.front.clear().flush();
  }

  destroy(): void {
    this.glow.destroy();
    this.back.destroy();
    this.front.destroy();
  }
}
