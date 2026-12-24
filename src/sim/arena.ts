import { CONFIG } from '../config';
import { breakSeal, createSeal, raiseSeal, SEAL_TICKS, sealBlocks, stepSeal, strikeSeal, type SealState } from './seal';
import type { ArenaState, WaveState } from './types';

export type ArenaSide = 'left' | 'right';

/**
 * Sides closed by a magic seal and how each one stands before the fight: the exit `dormant`, the entrance `open`.
 * A side left out has no seal (the edge of the ship).
 */
export type ArenaSeals = Readonly<Partial<Record<ArenaSide, 'dormant' | 'open'>>>;

/**
 * Gestor determinista de la delimitación de arenas de combate (Arena Manager).
 *
 * Confinamiento físico mediante barreras mágicas de Ares:
 * - Durante el combate (`wave.phase !== 'complete'`), las barreras están activas (`active = true`, `alpha = 0.8`).
 * - Delimitan el espacio horizontal en `[minX .. maxX]`.
 * - Al superarse el encuentro (`wave.phase === 'complete'`), se inicia la disipación:
 *   un desvanecimiento gradual de 30 ticks donde `alpha` decae linealmente a 0.
 * - Una vez disipada (`dissipateTicks === 0`), `active = false` y los límites se abren al mapa completo.
 *
 * With `seals`, its sides are magic seals (D-63) instead: they rise when it is activated, break when the encounter is
 * complete, and the arena stays active until they are gone.
 */
export class ArenaManager {
  private active = true;
  private dissipating = false;
  private dissipateTicks = 0;
  private alpha: number = CONFIG.combat.arena.barrierAlpha;
  private readonly minX: number;
  private readonly maxX: number;
  private readonly initialSeals: ArenaSeals | null;
  private seals: Partial<Record<ArenaSide, SealState>> = {};

  constructor(
    minX: number = CONFIG.combat.arena.minX,
    maxX: number = CONFIG.combat.arena.maxX,
    startActive: boolean = true,
    seals: ArenaSeals | null = null,
  ) {
    this.minX = minX;
    this.maxX = maxX;
    this.active = startActive;
    this.alpha = startActive ? CONFIG.combat.arena.barrierAlpha : 0;
    this.initialSeals = seals;
    this.placeSeals();
    if (startActive) this.mapSeals(raiseSeal);
  }

  /** Starts over: active again, or, with seals, waiting for the fight as it was built. */
  reset(): void {
    if (this.initialSeals) {
      this.placeSeals();
      this.active = false;
      this.dissipateTicks = 0;
      this.alpha = 0;
      return;
    }
    this.active = true;
    this.dissipating = false;
    this.dissipateTicks = 0;
    this.alpha = CONFIG.combat.arena.barrierAlpha;
  }

  activate(): void {
    this.mapSeals(raiseSeal);
    this.active = true;
    this.dissipating = false;
    this.dissipateTicks = 0;
    this.alpha = CONFIG.combat.arena.barrierAlpha;
  }

  step(waveState?: WaveState | null): void {
    if (this.initialSeals) {
      this.stepSeals(waveState?.phase === 'complete');
      return;
    }
    if (!this.active && !this.dissipating) {
      return;
    }

    if (waveState && waveState.phase === 'complete') {
      if (!this.dissipating) {
        this.dissipating = true;
        this.dissipateTicks = CONFIG.combat.arena.dissipateDurationTicks;
        return;
      }

      if (this.dissipateTicks > 0) {
        this.dissipateTicks -= 1;
        this.alpha =
          (this.dissipateTicks / CONFIG.combat.arena.dissipateDurationTicks) *
          CONFIG.combat.arena.barrierAlpha;

        if (this.dissipateTicks === 0) {
          this.active = false;
          this.dissipating = false;
          this.alpha = 0;
        }
      }
    }
  }

  private placeSeals(): void {
    const { left, right } = this.initialSeals ?? {};
    this.seals = {
      ...(left ? { left: createSeal(this.minX, -1, left) } : {}),
      ...(right ? { right: createSeal(this.maxX, 1, right) } : {}),
    };
  }

  private mapSeals(change: (seal: SealState) => SealState): void {
    for (const side of ['left', 'right'] as const) {
      const seal = this.seals[side];
      if (seal) this.seals[side] = change(seal);
    }
  }

  private stepSeals(complete: boolean): void {
    this.mapSeals(stepSeal);
    if (!this.active) return;
    if (complete) this.mapSeals(breakSeal);
    const standing = Object.values(this.seals);
    const breaking = standing.filter((seal) => seal.phase === 'breaking');
    this.dissipateTicks = Math.max(0, ...breaking.map((seal) => SEAL_TICKS.breaking - seal.ticks));
    if (complete && !standing.some(sealBlocks)) {
      this.active = false;
      this.alpha = 0;
    }
  }

  /** The seal of that side, or `null` when it has none. */
  getSeal(side: ArenaSide): SealState | null {
    return this.seals[side] ?? null;
  }

  /** Something lands on the seal of that side at world height `y`; `false` when there is no awake seal to answer. */
  strikeSeal(side: ArenaSide, y: number): boolean {
    const seal = this.seals[side];
    const struck = seal && strikeSeal(seal, y);
    if (!struck || struck === seal) return false;
    this.seals[side] = struck;
    return true;
  }

  getState(): ArenaState {
    return {
      active: this.active,
      minX: this.minX,
      maxX: this.maxX,
      dissipateTicks: this.dissipateTicks,
      alpha: this.alpha,
    };
  }

  isActive(): boolean {
    return this.active;
  }

  getMinX(): number {
    return this.minX;
  }

  getMaxX(): number {
    return this.maxX;
  }
}
