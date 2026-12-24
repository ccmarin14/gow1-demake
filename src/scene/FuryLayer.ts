import type Phaser from 'phaser';
import { FURY_MARGIN, FURY_STEPS, FURY_STEP_TICKS, paintFury } from '../entities/furyArt';

/**
 * The fire round one furious soldier, behind his sprite. Each drawing of the fire is made once from the frame he shows and
 * kept as a texture that all of them share.
 */
export class FuryLayer {
  private readonly scene: Phaser.Scene;
  private readonly image: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.image = scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1).setVisible(false);
  }

  /** `sprite` is the soldier as it is drawn on this frame. */
  update(sprite: Readonly<Phaser.GameObjects.Sprite>, lit: boolean, frame: number): void {
    this.image.setVisible(lit && sprite.visible);
    if (!this.image.visible) return;
    this.image
      .setTexture(this.fireOf(sprite.texture.key, Math.floor(frame / FURY_STEP_TICKS) % FURY_STEPS))
      .setPosition(sprite.x, sprite.y)
      .setFlipX(sprite.flipX)
      .setDepth(sprite.depth - 0.01);
  }

  private fireOf(key: string, step: number): string {
    const { textures } = this.scene;
    const fire = `fury-${key}-${step}`;
    if (textures.exists(fire)) return fire;
    const source = textures.get(key).getSourceImage() as HTMLImageElement;
    const { width: w, height: h } = source;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const reader = canvas.getContext('2d')!;
    reader.drawImage(source, 0, 0);
    const wide = w + FURY_MARGIN.side * 2;
    const texture = textures.createCanvas(fire, wide, h + FURY_MARGIN.top)!;
    const picture = texture.context.createImageData(wide, h + FURY_MARGIN.top);
    picture.data.set(paintFury(reader.getImageData(0, 0, w, h).data, w, h, step));
    texture.context.putImageData(picture, 0, 0);
    texture.refresh();
    return fire;
  }

  destroy(): void {
    this.image.destroy();
  }
}
