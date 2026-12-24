import type Phaser from 'phaser';
import { CONFIG } from '../config';
import { drawOrb, drawOrbGlint, drawOrbTail, ORB_GLINT_TICKS } from '../entities/orbArt';
import { PixelLayer } from '../entities/pixelLayer';
import type { OrbCounts } from '../sim/orbs';
import type { EntityState, OrbState } from '../sim/types';
import { magicLiftPx } from './magicPose';

/** Over the fighters and the weapons, under the HUD. */
const DEPTH_ORBS = 50;

/** Draws every orb on one screen-sized pixel layer: sixty of them cost one upload and one image. */
export class OrbLayer {
  private readonly layer: PixelLayer;
  private readonly seen: OrbCounts = { red: 0, green: 0, blue: 0 };
  private glint: { type: OrbState['type']; frame: number } | null = null;

  constructor(scene: Phaser.Scene) {
    this.layer = new PixelLayer(scene, 'orb-layer', DEPTH_ORBS, CONFIG.internal.width, CONFIG.internal.height);
  }

  /**
   * Draws the orbs around the camera. Returns the colour of the orb that got to Kratos since the last call (for its
   * sound), or null: health and mana before red when several came together.
   */
  update(
    orbs: readonly Readonly<OrbState>[],
    collected: Readonly<OrbCounts>,
    player: Readonly<EntityState> | null,
    cameraX: number,
    frame: number,
  ): OrbState['type'] | null {
    let arrived: OrbState['type'] | null = null;
    for (const type of ['red', 'blue', 'green'] as const) {
      if (collected[type] > this.seen[type]) arrived = type;
      this.seen[type] = collected[type];
    }
    if (arrived) this.glint = { type: arrived, frame };
    this.layer.clear();
    this.layer.setWindow(cameraX, 0);
    for (const orb of orbs) if (!orb.absorbed) drawOrbTail(this.layer, orb);
    for (const orb of orbs) if (!orb.absorbed) drawOrb(this.layer, orb.type, orb.x, orb.y);
    if (this.glint && player) {
      const age = frame - this.glint.frame;
      if (age < 0 || age >= ORB_GLINT_TICKS) this.glint = null;
      else drawOrbGlint(this.layer, this.glint.type, player.x, player.y - magicLiftPx(player) - CONFIG.economy.orbs.chestPx, age);
    }
    this.layer.flush();
    return arrived;
  }

  destroy(): void {
    this.layer.destroy();
  }
}
