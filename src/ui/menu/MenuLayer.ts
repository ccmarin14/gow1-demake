import Phaser from 'phaser';
import { COLORS } from './menuArt';
import type { MenuTarget } from './menuNav';
import { MenuPainter } from './menuPainter';
import { MENU_HEIGHT, MENU_WIDTH, drawMenu, hitTest, menuBackdrop, type MenuView } from './menuScreens';

const TEXTURE_KEY = 'menu-screen';

/**
 * Puts the menu on the game's screen: one image with everything `drawMenu` draws, and the veil that darkens the
 * world on its own layer, because the HUD stays lit between the two.
 */
export class MenuLayer {
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly image: Phaser.GameObjects.Image;
  private readonly veil: Phaser.GameObjects.Rectangle;
  private readonly painter: MenuPainter;
  private view: MenuView | null = null;

  /** `veil` goes over the world and under the HUD; `menu` over the HUD. */
  constructor(scene: Phaser.Scene, depth: { veil: number; menu: number }) {
    if (scene.textures.exists(TEXTURE_KEY)) scene.textures.remove(TEXTURE_KEY);
    this.texture = scene.textures.createCanvas(TEXTURE_KEY, MENU_WIDTH, MENU_HEIGHT)!;
    this.image = scene.add.image(0, 0, TEXTURE_KEY).setOrigin(0, 0).setScrollFactor(0).setDepth(depth.menu).setVisible(false);
    this.veil = scene.add
      .rectangle(0, 0, MENU_WIDTH, MENU_HEIGHT, Phaser.Display.Color.HexStringToColor(COLORS.veil).color)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth.veil)
      .setVisible(false);
    this.painter = new MenuPainter(this.texture.context, (key) => scene.textures.get(key).getSourceImage() as CanvasImageSource);
  }

  /** Draws the menu; `null` hides it. Call it once per screen frame. */
  render(view: MenuView | null): void {
    this.view = view;
    this.image.setVisible(view !== null);
    this.veil.setVisible(view !== null);
    if (!view) return;
    this.texture.context.globalAlpha = 1;
    this.texture.context.clearRect(0, 0, MENU_WIDTH, MENU_HEIGHT);
    drawMenu(this.painter, view);
    this.texture.refresh();
    this.veil.setFillStyle(this.veil.fillColor, menuBackdrop(view).alpha);
  }

  /** Whether the HUD belongs on the screen now: always in the game, and only over the tabs in the menus. */
  get showsHud(): boolean {
    return this.view === null || menuBackdrop(this.view).hud;
  }

  /** What is under a pointer (`pointer.x`, `pointer.y`). */
  targetAt(x: number, y: number): MenuTarget | undefined {
    return this.view ? hitTest(this.view, x, y) : undefined;
  }

  destroy(): void {
    this.image.destroy();
    this.veil.destroy();
    this.texture.destroy();
  }
}
