import type Phaser from 'phaser';
import { BLADE_KEY } from '../assets/manifest';
import { PixelLayer } from '../entities/pixelLayer';
import { bladeDirection } from '../entities/strikeArt';
import type { EntityState } from '../sim/types';
import { drawTossChain, drawWhipFire, TossChainMotion } from './tossChain';

/** World window of the pixel layers: the throw reaches ~150 px ahead of Kratos and the spin goes 50 px behind him. */
const WINDOW_W = 440;
const WINDOW_H = 120;
const WINDOW_ABOVE = 100;

/** Over Kratos (0), under the soldier (1): the fire of the whip. Over both: the chains, then the blades. */
const DEPTH_WHIP = 0.5;
const DEPTH_CHAIN = 1.1;
const DEPTH_BLADE = 1.11;
/** While the soldier (-0.01) passes behind Kratos, the three keep their order under him. */
const DEPTH_WHIP_BEHIND = -0.02;
const DEPTH_CHAIN_BEHIND = -0.008;
const DEPTH_BLADE_BEHIND = -0.006;

/** Draws the Toss: the fire of the whip, the two chains and the blades at their end. */
export class TossChainLayer {
  private readonly motion = new TossChainMotion();
  private readonly whip: PixelLayer;
  private readonly chain: PixelLayer;
  private readonly blades: Phaser.GameObjects.Image[];
  private out = false;

  constructor(scene: Phaser.Scene) {
    this.whip = new PixelLayer(scene, 'toss-layer-whip', DEPTH_WHIP, WINDOW_W, WINDOW_H);
    this.chain = new PixelLayer(scene, 'toss-layer-chain', DEPTH_CHAIN, WINDOW_W, WINDOW_H);
    this.blades = [0, 1].map((i) => scene.add.image(0, 0, BLADE_KEY).setDepth(DEPTH_BLADE + i * 0.001).setVisible(false));
  }

  /** True while the Blades of Chaos are at the end of the chains (so they are not on Kratos' back). */
  get bladesOut(): boolean {
    return this.out;
  }

  update(
    player: Readonly<EntityState> | null,
    victimOf: (id: string) => Readonly<EntityState> | undefined,
    frameKey: string,
    frame: number,
    striking: boolean,
  ): void {
    this.whip.clear();
    this.chain.clear();
    // after the grab the target is cleared, but by then the blades are already on their way back
    const victim = player?.grabTargetId ? victimOf(player.grabTargetId) : undefined;
    const view = player ? this.motion.update({ player, victim, frameKey, frame }) : null;
    this.out = view !== null;
    const behind = view?.behind ?? false;
    this.whip.setDepth(behind ? DEPTH_WHIP_BEHIND : DEPTH_WHIP);
    this.chain.setDepth(behind ? DEPTH_CHAIN_BEHIND : DEPTH_CHAIN);
    if (player) {
      const x = Math.round(player.x) - WINDOW_W / 2;
      const y = Math.round(player.y) - WINDOW_ABOVE;
      this.whip.setWindow(x, y);
      this.chain.setWindow(x, y);
      drawWhipFire(this.whip, player);
      if (view) drawTossChain(this.chain, view);
    }
    this.blades.forEach((image, i) => {
      const blade = view?.blades[i];
      // a strike that cut the Toss short already draws both blades in Kratos' hands
      image.setVisible(blade !== undefined && !striking);
      if (!blade) return;
      // thrown to the left the blade is mirrored, not turned upside down
      const left = Math.cos((blade.deg * Math.PI) / 180) < 0;
      image
        .setTexture(`${BLADE_KEY}-dir-${bladeDirection(left ? 180 - blade.deg : blade.deg)}`)
        .setFlipX(left)
        .setDepth((behind ? DEPTH_BLADE_BEHIND : DEPTH_BLADE) + i * 0.001)
        .setPosition(Math.round(blade.pos[0]), Math.round(blade.pos[1]));
    });
    this.whip.flush();
    this.chain.flush();
  }
}
