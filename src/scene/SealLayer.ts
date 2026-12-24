import type Phaser from 'phaser';
import { SEAL_LION_KEYS } from '../assets/manifest';
import { paintVeil, SEAL_HEIGHT, sealLook, standingLook, VEIL_LOOP_FRAMES, type SealLook } from '../entities/sealArt';
import { SEAL_WIDTH, type SealState } from '../sim/seal';

/** Over the platforms and the far rain, under the shadows and the fighters: a seal never covers them. */
const DEPTH_VEIL = -0.9;
const DEPTH_FACE = -0.89;
const FACE_WIDTH = 64;
const DORMANT_FACE_ALPHA = 0.84;

/** Columns of the sheet that keeps the frames of a standing veil. */
const SHEET_COLUMNS = 8;

/**
 * One seal on screen: an image for the face and another for the veil. The frames of a veil that just stands are
 * painted once into a sheet and only shown after that; the passing states are painted as they come.
 */
class SealView {
  private readonly scene: Phaser.Scene;
  private readonly key: string;
  private readonly passing: Phaser.Textures.CanvasTexture;
  private readonly standing: Phaser.Textures.CanvasTexture;
  private readonly imageData: ImageData;
  private readonly words: Uint32Array;
  private readonly veil: Phaser.GameObjects.Image;
  private readonly face: Phaser.GameObjects.Image;
  /** Frames already in the sheet, and the side they were painted for. */
  private readonly kept = new Set<number>();
  private keptSide: SealState['outward'] | 0 = 0;
  private painted = '';

  constructor(scene: Phaser.Scene, key: string) {
    this.scene = scene;
    this.key = key;
    this.passing = this.createCanvas(key, SEAL_WIDTH, SEAL_HEIGHT);
    this.standing = this.createCanvas(`${key}-loop`, SEAL_WIDTH * SHEET_COLUMNS, SEAL_HEIGHT * (VEIL_LOOP_FRAMES / SHEET_COLUMNS));
    for (let i = 0; i < VEIL_LOOP_FRAMES; i += 1) {
      const [x, y] = sheetCell(i);
      this.standing.add(i, 0, x, y, SEAL_WIDTH, SEAL_HEIGHT);
    }
    this.imageData = this.passing.context.createImageData(SEAL_WIDTH, SEAL_HEIGHT);
    this.words = new Uint32Array(this.imageData.data.buffer);
    this.veil = scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(DEPTH_VEIL).setVisible(false);
    this.face = scene.add.image(0, 0, SEAL_LION_KEYS.awake).setOrigin(0, 0).setDepth(DEPTH_FACE).setVisible(false);
  }

  private createCanvas(key: string, width: number, height: number): Phaser.Textures.CanvasTexture {
    const { textures } = this.scene;
    if (textures.exists(key)) textures.remove(key);
    return textures.createCanvas(key, width, height)!;
  }

  draw(seal: SealState, look: SealLook): void {
    if (look.face === 'awake' && look.burn === 0) this.showStanding(seal, look);
    else this.showPassing(seal, look);
    const left = seal.outward === 1 ? seal.x : seal.x - SEAL_WIDTH;
    this.veil.setPosition(left, 0).setVisible(true);
    this.face.setVisible(look.face !== null);
    if (look.face === null) return;
    this.face
      .setTexture(SEAL_LION_KEYS[look.face])
      .setAlpha(look.face === 'dormant' ? DORMANT_FACE_ALPHA : 1)
      .setPosition(left + (SEAL_WIDTH - FACE_WIDTH) / 2, look.faceY);
  }

  private showStanding(seal: SealState, look: SealLook): void {
    this.keep(seal, look);
    this.veil.setTexture(`${this.key}-loop`, look.loop);
  }

  /** Paints that frame of the standing veil into the sheet, if it is not there yet. */
  private keep(seal: SealState, look: SealLook): void {
    if (this.keptSide !== seal.outward) this.kept.clear();
    this.keptSide = seal.outward;
    if (this.kept.has(look.loop)) return;
    this.kept.add(look.loop);
    this.paint(this.standing, seal, look, ...sheetCell(look.loop));
  }

  /** Paints the next frame of the sheet that is missing; `false` when there is none. */
  prepareNext(seal: SealState): boolean {
    for (let loop = 0; loop < VEIL_LOOP_FRAMES; loop += 1) {
      if (this.keptSide === seal.outward && this.kept.has(loop)) continue;
      this.keep(seal, standingLook(loop));
      return true;
    }
    return false;
  }

  private showPassing(seal: SealState, look: SealLook): void {
    const { loop, strength, rise, burn, close, hitY, hitAge } = look;
    const wanted = [seal.outward, loop, strength, rise, burn, close, hitAge < 0 ? -1 : hitY, hitAge].join(' ');
    if (wanted !== this.painted) {
      this.painted = wanted;
      this.paint(this.passing, seal, look, 0, 0);
    }
    this.veil.setTexture(this.key);
  }

  private paint(target: Phaser.Textures.CanvasTexture, seal: SealState, look: SealLook, x: number, y: number): void {
    paintVeil(this.words, look, seal.outward);
    target.context.putImageData(this.imageData, x, y);
    target.refresh();
  }

  hide(): void {
    this.veil.setVisible(false);
    this.face.setVisible(false);
  }

  destroy(): void {
    this.veil.destroy();
    this.face.destroy();
    this.passing.destroy();
    this.standing.destroy();
  }
}

/** Top-left pixel of a frame in the sheet. */
function sheetCell(frame: number): [number, number] {
  return [(frame % SHEET_COLUMNS) * SEAL_WIDTH, Math.floor(frame / SHEET_COLUMNS) * SEAL_HEIGHT];
}

/** Half a picture beyond its edge: at a run it leaves two seconds to paint a seal. */
const NEAR_PX = 480;

/** Draws the magic seals of the horde blocks from their state. */
export class SealLayer {
  private readonly scene: Phaser.Scene;
  private readonly views: (SealView | undefined)[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Call once per rendered frame with the seals near the camera and the frame of the simulation. */
  update(seals: readonly SealState[], frame: number): void {
    seals.forEach((seal, i) => {
      const look = sealLook(seal, frame);
      if (look) (this.views[i] ??= this.createView(i)).draw(seal, look);
      else this.views[i]?.hide();
    });
    for (let i = seals.length; i < this.views.length; i += 1) this.views[i]?.hide();
  }

  /**
   * Call it after `update`, every frame: it does one small step (a view or a frame of a veil) of what the seals will
   * need, so that nothing has to be made when a fight begins. Each seal takes 3 MB, so the ones far from `x`, the middle of
   * the picture, wait or are let go.
   */
  prepare(seals: readonly SealState[], x?: number): void {
    for (let i = 0; i < seals.length; i += 1) {
      if (x !== undefined && Math.abs(seals[i].x - x) > NEAR_PX) {
        this.views[i]?.destroy();
        this.views[i] = undefined;
        continue;
      }
      const view = this.views[i];
      if (!view) {
        this.views[i] = this.createView(i);
        return;
      }
      if (view.prepareNext(seals[i])) return;
    }
  }

  private createView(index: number): SealView {
    return new SealView(this.scene, `seal-veil-${index}`);
  }

  destroy(): void {
    for (const view of this.views) view?.destroy();
    this.views.length = 0;
  }
}
