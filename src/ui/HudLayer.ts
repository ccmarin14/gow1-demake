import Phaser from 'phaser';
import { CONFIG } from '../config';
import { emptyMagicSlot, MAGIC_SLOT } from '../entities/altarArt';
import { PixelLayer } from '../entities/pixelLayer';
import { ownsMagic } from '../sim/magic';
import type { CombatStats, EntityState, GameAction } from '../sim/types';
import { createHudSkin } from './hudSkin/createHudSkin';
import { resolveHudSkin } from './hudSkin/hudSkin';
import { drawOrbCounter, ORB_COUNTER_BOX, ORB_COUNTER_PULSE_FRAMES } from './hudSkin/orbCounter';
import { advanceMagicSelector, INITIAL_MAGIC_SELECTOR_STATE, type MagicSelectorState } from './magicSelector';

export interface HudMetrics {
  currentHp: number;
  ghostHp: number;
  maxHp: number;
  currentMp: number;
  maxMp: number;
  manaWidth: number;
  currentWidth: number;
  ghostWidth: number;
  ratio: number;
  ghostRatio: number;
  isCritical: boolean;
  isDead: boolean;
  ghostPauseTimer: number;
  redOrbs: number;
  points: number;
  gorgonEyes: number;
  gorgonUpgrades: number;
  phoenixFeathers: number;
  phoenixUpgrades: number;
  bossHp?: number;
  bossMaxHp?: number;
}

/** Middle of the hit counter on the screen. */
export const HIT_COUNTER_X = CONFIG.internal.width - 60;
const EMPTY_SLOT_KEY = 'hud-empty-magic-slot';
/** Seconds the mana bar takes to fill when Kratos is given the magic. */
const MANA_FILL_S = 0.7;

/** Width of the blade and its medallion. */
const HUD_ENTRANCE_PX = 184;

/**
 * Capa de interfaz de usuario en pantalla (HUD) del lienzo de 480×270:
 *
 * - Marco decorativo de la Espada del Caos en la esquina superior izquierda: lo dibuja la
 *   variante elegida (src/ui/hudSkin/, `?hud=pixel|faithful`). La lógica de barras es la misma.
 * - Canal acanalado oscuro de 110 px de longitud máxima con bisel de bronce.
 * - Barra fantasma (Ghost Health) carmesí lisa que retiene el daño recibido durante
 *   12 ticks (200 ms) antes de drenar suavemente hacia la vida viva actual.
 * - Barras frontales sencillas y lisas de salud (`0x08a82c`) y maná (`0x127de4`), sin muescas
 *   verticales ni rayas internas, fieles al HUD original de GoW 1.
 * - Pulso de advertencia carmesí cuando la salud desciende al nivel crítico (<= 25%).
 * - Reseteo instantáneo al 100% al pulsar 'R' (reinicio determinista).
 * - Elementos fijados a la pantalla con setScrollFactor(0) y alta profundidad (depth >= 100).
 */
export class HudLayer {
  private readonly elements: Phaser.GameObjects.GameObject[] = [];
  // Arte del marco de la variante elegida: sigue el estado oculto/visible en cada frame
  private readonly skinObjects: Phaser.GameObjects.GameObject[] = [];
  private readonly barsOff = typeof window !== 'undefined' && /(?:^|[?&])hudbars=0(?:&|$)/.test(window.location.search);
  private readonly scene: Phaser.Scene;
  private hidden = false;
  /** How far left of its place the blade is while the HUD comes in (0: in place). */
  private slide = 0;
  private lastImpactCount = 0;
  private hitCounterX = HIT_COUNTER_X;
  // Selector del HUD: las flechas recorren los huecos del icono ya dibujado, sin añadir feedback visual.
  private magicSelector: MagicSelectorState = INITIAL_MAGIC_SELECTOR_STATE;

  // Barra fantasma (Ghost Health, cápsula redondeada de 3 px)
  private readonly ghostBarOuter: Phaser.GameObjects.Rectangle;
  private readonly ghostBarCore: Phaser.GameObjects.Rectangle;

  // Barra verde frontal (cápsula esbelta de 3 px con puntas redondeadas y brillo cilíndrico suave, sin muescas)
  private readonly greenBarOuter: Phaser.GameObjects.Rectangle;
  private readonly greenBarBody: Phaser.GameObjects.Rectangle;
  private readonly greenBarCore: Phaser.GameObjects.Rectangle;

  // Barra de maná azul (cápsula esbelta de 3 px con puntas redondeadas y brillo cilíndrico suave)
  private readonly manaBarOuter: Phaser.GameObjects.Rectangle;
  private readonly manaBarBody: Phaser.GameObjects.Rectangle;
  private readonly manaBarCore: Phaser.GameObjects.Rectangle;

  // Hueco gris sobre el icono de la magia mientras Kratos no la tiene (D-63), y cuánto se ha llenado la barra al recibirla
  private readonly emptySlot: Phaser.GameObjects.Image;
  private manaFill = 1;

  // Alerta de salud crítica
  private readonly criticalGlow: Phaser.GameObjects.Rectangle;
  private criticalPulseTimer = 0;

  // Texto numérico
  private readonly hpText: Phaser.GameObjects.Text;

  // Contador de orbes rojos: se redibuja solo cuando cambia el número o su destello
  private readonly orbCounter: PixelLayer;
  private orbCounterShown = '';
  private orbCounterPulse = 0;
  private lastRedOrbs: number | null = null;
  private readonly pointsText: Phaser.GameObjects.Text;

  // Cadena de impactos estilo GoW 1
  private readonly impactCountText: Phaser.GameObjects.Text;
  private readonly orbMultiplierText: Phaser.GameObjects.Text;
  private readonly impactThresholdText: Phaser.GameObjects.Text;
  private readonly impactEffectText: Phaser.GameObjects.Text;

  // Ranuras ornamentales de Ojos de Górgona bajo el medallón
  private readonly gorgonEyeSlots: Phaser.GameObjects.Rectangle[] = [];
  private readonly gorgonEyeGems: Phaser.GameObjects.Rectangle[] = [];

  // Ranuras ornamentales de Plumas de Fénix bajo los ojos
  private readonly phoenixFeatherSlots: Phaser.GameObjects.Rectangle[] = [];
  private readonly phoenixFeatherGems: Phaser.GameObjects.Rectangle[] = [];

  // Barra de salud monumental de Jefe
  private readonly bossElements: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text)[] = [];
  private readonly bossFrameBg: Phaser.GameObjects.Rectangle;
  private readonly bossFrameTopBevel: Phaser.GameObjects.Rectangle;
  private readonly bossFrameBottomShadow: Phaser.GameObjects.Rectangle;
  private readonly bossChannelTrough: Phaser.GameObjects.Rectangle;
  private readonly bossGhostBar: Phaser.GameObjects.Rectangle;
  private readonly bossGhostHighlight: Phaser.GameObjects.Rectangle;
  private readonly bossHealthBar: Phaser.GameObjects.Rectangle;
  private readonly bossHealthHighlight: Phaser.GameObjects.Rectangle;
  private readonly bossTitleText: Phaser.GameObjects.Text;
  private bossGhostHp = 300;
  private bossPrevHp = 300;
  private bossGhostPauseTimer = 0;

  // Estado del drenaje fantasma
  private prevHp = 100;
  private ghostHp = 100;
  private ghostPauseTimer = 0; // segundos
  private lastMetrics: HudMetrics = {
    currentHp: 100,
    ghostHp: 100,
    maxHp: 100,
    currentMp: 100,
    maxMp: 100,
    manaWidth: 52,
    currentWidth: 62,
    ghostWidth: 62,
    ratio: 1,
    ghostRatio: 1,
    isCritical: false,
    isDead: false,
    ghostPauseTimer: 0,
    redOrbs: 0,
    points: 0,
    gorgonEyes: 0,
    gorgonUpgrades: 0,
    phoenixFeathers: 0,
    phoenixUpgrades: 0,
  };

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const { x, y, barWidth, barHeight, depth } = CONFIG.presentation.hud;

    // Coordenadas calculadas
    const barX = x + 32;
    const barY = y;

    // 1. Marco decorativo (Espada del Caos) con los canales biselados y redondeados ya esculpidos
    // en el acero (sin rectángulos opacos sueltos que tapen el metal entre barras).
    const skinId = resolveHudSkin(typeof window === 'undefined' ? '' : window.location.search);
    for (const art of createHudSkin(scene, skinId, depth)) {
      this.elements.push(art);
      this.skinObjects.push(art);
    }

    this.emptySlot = this.addEmptySlot((this.skinObjects[0] as Phaser.GameObjects.Image).texture.key, depth);
    this.elements.push(this.emptySlot);

    // 2. Barra fantasma (Ghost Health, cápsula de 3 px con puntas redondeadas)
    this.ghostBarOuter = scene.add
      .rectangle(barX + 1, barY, Math.max(0, barWidth - 2), barHeight, 0x991b1b)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 1);
    this.elements.push(this.ghostBarOuter);

    this.ghostBarCore = scene.add
      .rectangle(barX, barY + 1, barWidth, Math.max(1, barHeight - 2), 0xdc2626)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 1);
    this.elements.push(this.ghostBarCore);

    // 3. Barra frontal verde esbelta (3 px): puntas en cápsula redondeada + brillo cilíndrico suave como en GoW 1
    this.greenBarOuter = scene.add
      .rectangle(barX, barY, barWidth, barHeight, 0x055a18)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 2);
    this.elements.push(this.greenBarOuter);

    this.greenBarBody = scene.add
      .rectangle(barX + 1, barY, Math.max(0, barWidth - 2), barHeight, 0x079928)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 2);
    this.elements.push(this.greenBarBody);

    this.greenBarCore = scene.add
      .rectangle(barX, barY + 1, barWidth, Math.max(1, barHeight - 2), 0x16c93b)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 2);
    this.elements.push(this.greenBarCore);

    // 4. Barra de maná azul esbelta (3 px): puntas en cápsula redondeada + brillo cilíndrico suave
    const { manaBarWidth, manaBarHeight, manaBarYOffset } = CONFIG.presentation.hud;
    const manaX = barX;
    const manaY = barY + manaBarYOffset;

    this.manaBarOuter = scene.add
      .rectangle(manaX, manaY, manaBarWidth, manaBarHeight, 0x083878)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 2);
    this.elements.push(this.manaBarOuter);

    this.manaBarBody = scene.add
      .rectangle(manaX + 1, manaY, Math.max(0, manaBarWidth - 2), manaBarHeight, 0x1068cc)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 2);
    this.elements.push(this.manaBarBody);

    this.manaBarCore = scene.add
      .rectangle(manaX, manaY + 1, manaBarWidth, Math.max(1, manaBarHeight - 2), 0x2994ff)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 2);
    this.elements.push(this.manaBarCore);

    // 5. Alerta de salud crítica
    this.criticalGlow = scene.add
      .rectangle(barX, barY, barWidth, barHeight, 0xef4444, 0.4)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 4)
      .setVisible(false);
    this.elements.push(this.criticalGlow);

    // 7. Texto numérico pixel-art
    this.hpText = scene.add
      .text(barX, CONFIG.presentation.hud.infoY, 'HP: 100/100', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#cbd5e1',
      })
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 6)
      .setShadow(1, 1, '#000000', 1)
      .setVisible(false);
    this.elements.push(this.hpText);

    // 8. Contador de orbes rojos, bajo la hoja
    this.orbCounter = new PixelLayer(scene, 'hud-orb-counter', depth + 6, ORB_COUNTER_BOX.w, ORB_COUNTER_BOX.h);
    this.orbCounter.setScrollFactor(0);
    const orbIconY = CONFIG.presentation.hud.infoY + 10;

    this.pointsText = scene.add
      .text(barX + 56, orbIconY - 4, 'PUNTOS: 0', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#fde68a',
      })
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 6)
      .setShadow(1, 1, '#000000', 1);
    this.elements.push(this.pointsText);

    const chainX = HIT_COUNTER_X;
    this.impactCountText = scene.add
      .text(chainX, 158, '0', {
        fontFamily: 'Georgia, Times New Roman, serif',
        fontSize: '18px',
        color: '#f8f1d6',
        fontStyle: 'bold',
        stroke: '#2a1608',
        strokeThickness: 2,
      })
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(depth + 7)
      .setShadow(1, 1, '#000000', 2)
      .setVisible(false);
    this.elements.push(this.impactCountText);

    this.orbMultiplierText = scene.add
      .text(chainX, 164, 'IMPACTOS', {
        fontFamily: 'Georgia, Times New Roman, serif',
        fontSize: '9px',
        color: '#f8f1d6',
        fontStyle: 'bold',
        stroke: '#2a1608',
        strokeThickness: 1,
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(depth + 7)
      .setShadow(1, 1, '#000000', 2)
      .setVisible(false);
    this.elements.push(this.orbMultiplierText);

    this.impactThresholdText = scene.add
      .text(chainX, 178, '', {
        fontFamily: 'Georgia, Times New Roman, serif',
        fontSize: '10px',
        color: '#ef4444',
        fontStyle: 'bold',
        stroke: '#3f0d0d',
        strokeThickness: 1,
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(depth + 8)
      .setShadow(1, 1, '#000000', 2)
      .setVisible(false);
    this.elements.push(this.impactThresholdText);

    this.impactEffectText = scene.add
      .text(chainX, 190, '', {
        fontFamily: 'Georgia, Times New Roman, serif',
        fontSize: '10px',
        color: '#ef4444',
        fontStyle: 'bold',
        stroke: '#3f0d0d',
        strokeThickness: 1,
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(depth + 8)
      .setShadow(1, 1, '#000000', 2)
      .setVisible(false);
    this.elements.push(this.impactEffectText);

    // 9. Ranuras ornamentales de Ojos de Górgona bajo el medallón (6 casillas)
    const eyeSlotY = CONFIG.presentation.hud.infoY + 22;
    const startSlotX = x - 10;
    for (let i = 0; i < 6; i += 1) {
      const sx = startSlotX + i * 4;
      const slotBg = scene.add
        .rectangle(sx, eyeSlotY, 3, 3, 0x18100c)
        .setOrigin(0.5, 0.5)
        .setScrollFactor(0)
        .setDepth(depth + 6);
      this.gorgonEyeSlots.push(slotBg);
      this.elements.push(slotBg);

      const gem = scene.add
        .rectangle(sx, eyeSlotY, 2, 2, 0x064e3b, 0.35)
        .setOrigin(0.5, 0.5)
        .setScrollFactor(0)
        .setDepth(depth + 7);
      this.gorgonEyeGems.push(gem);
      this.elements.push(gem);
    }

    // 10. Ranuras ornamentales de Plumas de Fénix bajo los ojos (6 casillas zafiro)
    const featherSlotY = eyeSlotY + 5;
    for (let i = 0; i < 6; i += 1) {
      const sx = startSlotX + i * 4;
      const slotBg = scene.add
        .rectangle(sx, featherSlotY, 3, 3, 0x18100c)
        .setOrigin(0.5, 0.5)
        .setScrollFactor(0)
        .setDepth(depth + 6);
      this.phoenixFeatherSlots.push(slotBg);
      this.elements.push(slotBg);

      const gem = scene.add
        .rectangle(sx, featherSlotY, 2, 2, 0x0c4a6e, 0.35)
        .setOrigin(0.5, 0.5)
        .setScrollFactor(0)
        .setDepth(depth + 7);
      this.phoenixFeatherGems.push(gem);
      this.elements.push(gem);
    }

    // 11. Barra de salud ornamental de Jefe (La Hidra de Lerna)
    const bossCfg = CONFIG.presentation.hud.boss ?? {
      x: 140,
      y: 252,
      barWidth: 200,
      barHeight: 7,
      name: 'LA HIDRA DE LERNA',
    };
    const bx = bossCfg.x;
    const by = bossCfg.y;
    const bw = bossCfg.barWidth;
    const bh = bossCfg.barHeight;

    this.bossFrameBg = scene.add
      .rectangle(bx - 2, by - 2, bw + 4, bh + 4, 0x18100c)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 10)
      .setVisible(false);
    this.bossElements.push(this.bossFrameBg);
    this.elements.push(this.bossFrameBg);

    this.bossFrameTopBevel = scene.add
      .rectangle(bx - 2, by - 2, bw + 4, 1, 0xc49a45)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 12)
      .setVisible(false);
    this.bossElements.push(this.bossFrameTopBevel);
    this.elements.push(this.bossFrameTopBevel);

    this.bossFrameBottomShadow = scene.add
      .rectangle(bx - 2, by + bh + 1, bw + 4, 1, 0x0c0705)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 12)
      .setVisible(false);
    this.bossElements.push(this.bossFrameBottomShadow);
    this.elements.push(this.bossFrameBottomShadow);

    this.bossChannelTrough = scene.add
      .rectangle(bx, by, bw, bh, 0x120c09)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 10)
      .setVisible(false);
    this.bossElements.push(this.bossChannelTrough);
    this.elements.push(this.bossChannelTrough);

    this.bossGhostBar = scene.add
      .rectangle(bx, by, bw, bh, 0xfca5a5)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 11)
      .setVisible(false);
    this.bossElements.push(this.bossGhostBar);
    this.elements.push(this.bossGhostBar);

    this.bossGhostHighlight = scene.add
      .rectangle(bx, by, bw, 2, 0xfecaca)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 11)
      .setVisible(false);
    this.bossElements.push(this.bossGhostHighlight);
    this.elements.push(this.bossGhostHighlight);

    this.bossHealthBar = scene.add
      .rectangle(bx, by, bw, bh, 0xdc2626)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 12)
      .setVisible(false);
    this.bossElements.push(this.bossHealthBar);
    this.elements.push(this.bossHealthBar);

    this.bossHealthHighlight = scene.add
      .rectangle(bx, by, bw, 2, 0xf87171)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(depth + 12)
      .setVisible(false);
    this.bossElements.push(this.bossHealthHighlight);
    this.elements.push(this.bossHealthHighlight);

    this.bossTitleText = scene.add
      .text(bx + bw / 2, by - 4, bossCfg.name, {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#facc15',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(depth + 13)
      .setShadow(1, 1, '#000000', 1)
      .setVisible(false);
    this.bossElements.push(this.bossTitleText);
    this.elements.push(this.bossTitleText);
  }

  /** The icon of the magic, grey, cut from the blade that is being shown. */
  private addEmptySlot(skinKey: string, depth: number): Phaser.GameObjects.Image {
    const { x, y, w, h } = MAGIC_SLOT;
    const { textures } = this.scene;
    if (textures.exists(EMPTY_SLOT_KEY)) textures.remove(EMPTY_SLOT_KEY);
    const texture = textures.createCanvas(EMPTY_SLOT_KEY, w, h)!;
    texture.context.drawImage(textures.get(skinKey).getSourceImage() as CanvasImageSource, x, y, w, h, 0, 0, w, h);
    const icon = texture.context.getImageData(0, 0, w, h);
    emptyMagicSlot(icon.data);
    texture.context.putImageData(icon, 0, 0);
    texture.refresh();
    return this.scene.add.image(x, y, EMPTY_SLOT_KEY).setOrigin(0, 0).setScrollFactor(0).setDepth(depth).setVisible(false);
  }

  /** Hides the whole HUD (title screen); applied at the end of every `update`. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
  }

  /** Moves the hit counter; during a chain it only gives way to the left, so that it does not jump back and forth. */
  setHitCounterX(x: number): void {
    this.hitCounterX = this.lastImpactCount > 0 ? Math.min(this.hitCounterX, x) : x;
    for (const text of [this.impactCountText, this.orbMultiplierText, this.impactThresholdText, this.impactEffectText]) {
      text.setX(this.hitCounterX + this.slide);
    }
  }

  /** The HUD comes in from the left when a new game starts: 0 is off the screen, 1 in place. */
  setEntrance(progress: number): void {
    const slide = Math.round(-HUD_ENTRANCE_PX * (1 - Math.min(1, Math.max(0, progress))) ** 2);
    if (slide === this.slide) return;
    for (const element of this.elements) {
      (element as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform).x += slide - this.slide;
    }
    this.slide = slide;
  }

  update(
    player: EntityState | undefined,
    dt: number,
    boss?: { hp: number; maxHp: number; name?: string } | null,
    combatStats?: Pick<CombatStats, 'impactCount' | 'orbMultiplier' | 'points'>,
    actions: readonly GameAction[] = [],
  ): void {
    this.magicSelector = advanceMagicSelector(this.magicSelector, actions);
    this.render(player, dt, boss, combatStats);
    this.renderOrbCounter(player ? player.redOrbs ?? 0 : null);
    // render() solo enciende sus propias barras; el arte del marco vuelve a visible aquí.
    for (const art of this.skinObjects) {
      (art as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible).setVisible(!this.hidden);
    }
    // Depuración: ?hudbars=0 deja solo la espada (sin barras ni texto) para revisar el arte.
    if (this.barsOff) {
      for (const elem of this.elements) {
        if (!this.skinObjects.includes(elem)) (elem as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible).setVisible(false);
      }
    }
    if (this.hidden) {
      for (const elem of this.elements) {
        (elem as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible).setVisible(false);
      }
      for (const elem of this.bossElements) {
        elem.setVisible(false);
      }
    }
  }

  /** El número sube con cada orbe que llega a Kratos y se enciende unos cuadros. */
  private renderOrbCounter(redOrbs: number | null): void {
    if (this.orbCounterPulse > 0) this.orbCounterPulse -= 1;
    if (redOrbs !== null && this.lastRedOrbs !== null && redOrbs > this.lastRedOrbs) {
      this.orbCounterPulse = ORB_COUNTER_PULSE_FRAMES;
    }
    this.lastRedOrbs = redOrbs;
    const shown = this.hidden || this.barsOff || redOrbs === null ? '' : `${redOrbs}/${this.orbCounterPulse}/${this.slide}`;
    if (shown === this.orbCounterShown) return;
    this.orbCounterShown = shown;
    this.orbCounter.clear();
    if (shown !== '' && redOrbs !== null) {
      // el dibujo trabaja en coordenadas de la caja: la ventana se coloca al volcarla
      this.orbCounter.setWindow(0, 0);
      drawOrbCounter(this.orbCounter, redOrbs, this.orbCounterPulse);
      this.orbCounter.setWindow(ORB_COUNTER_BOX.x + this.slide, ORB_COUNTER_BOX.y);
    }
    this.orbCounter.flush();
  }

  private render(
    player: EntityState | undefined,
    dt: number,
    boss?: { hp: number; maxHp: number; name?: string } | null,
    combatStats?: Pick<CombatStats, 'impactCount' | 'orbMultiplier' | 'points'>,
  ): void {
    const magic = player !== undefined && ownsMagic(player);
    this.emptySlot.setVisible(player !== undefined && !magic);
    if (player) this.manaFill = magic ? Math.min(1, this.manaFill + dt / MANA_FILL_S) : 0;
    if (!player) {
      this.greenBarOuter.setVisible(false);
      this.greenBarBody.setVisible(false);
      this.greenBarCore.setVisible(false);
      this.ghostBarOuter.setVisible(false);
      this.ghostBarCore.setVisible(false);
      this.manaBarOuter.setVisible(false);
      this.manaBarBody.setVisible(false);
      this.manaBarCore.setVisible(false);
      this.criticalGlow.setVisible(false);
      this.hpText.setText('HP: -/-');
      this.pointsText.setText('PUNTOS: -');
      this.impactCountText.setVisible(false);
      this.orbMultiplierText.setVisible(false);
      this.impactThresholdText.setVisible(false);
      this.impactEffectText.setVisible(false);
      return;
    }

    const maxHp = player.maxHp > 0 ? player.maxHp : 100;
    const currentHp = player.isDead ? 0 : Math.max(0, player.hp);
    const { barHeight, manaBarHeight, ghostDrainSpeed, ghostPauseMs, criticalHpThreshold } =
      CONFIG.presentation.hud;
    const targetBarWidth = maxHp >= 120 ? (CONFIG.presentation.hud.upgradedBarWidth ?? 132) : CONFIG.presentation.hud.barWidth;

    // Detección de reinicio, curación o daño
    if (currentHp > this.prevHp) {
      // Curación o reinicio instantáneo (tecla R / reset)
      this.ghostHp = currentHp;
      this.ghostPauseTimer = 0;
      this.prevHp = currentHp;
    } else if (currentHp < this.prevHp) {
      // Impacto recibido: iniciar pausa antes de drenar ghost bar
      this.ghostPauseTimer = ghostPauseMs / 1000;
      this.prevHp = currentHp;
    } else {
      // Salud sin cambios en este frame
      if (this.ghostPauseTimer > 0) {
        this.ghostPauseTimer = Math.max(0, this.ghostPauseTimer - dt);
      } else if (this.ghostHp > currentHp) {
        // Drenaje suave tras expirar la pausa
        this.ghostHp = Math.max(currentHp, this.ghostHp - ghostDrainSpeed * dt);
      } else {
        this.ghostHp = currentHp;
      }
    }

    // Si el jugador murió, el ghost bar drena inmediatamente a 0 si la pausa venció
    if (player.isDead && this.ghostPauseTimer <= 0) {
      this.ghostHp = Math.max(0, this.ghostHp - ghostDrainSpeed * 1.5 * dt);
    }

    // Cálculo de anchos en píxeles enteros
    const ratio = Math.max(0, Math.min(1, currentHp / maxHp));
    const ghostRatio = Math.max(0, Math.min(1, this.ghostHp / maxHp));
    const currentWidth = Math.round(targetBarWidth * ratio);
    const ghostWidth = Math.round(targetBarWidth * ghostRatio);

    // 1. Barra frontal verde en cápsula de 3 px
    if (currentWidth > 0) {
      this.greenBarOuter.setSize(currentWidth, barHeight).setVisible(true);
      if (currentWidth > 2) {
        this.greenBarBody.setSize(currentWidth - 2, barHeight).setVisible(true);
      } else {
        this.greenBarBody.setVisible(false);
      }
      this.greenBarCore.setSize(currentWidth, Math.max(1, barHeight - 2)).setVisible(true);
    } else {
      this.greenBarOuter.setVisible(false);
      this.greenBarBody.setVisible(false);
      this.greenBarCore.setVisible(false);
    }

    // 2. Barra fantasma carmesí en cápsula de 3 px
    if (ghostWidth > 0 && ghostWidth >= currentWidth) {
      if (ghostWidth > 2) {
        this.ghostBarOuter.setSize(ghostWidth - 2, barHeight).setVisible(true);
      } else {
        this.ghostBarOuter.setVisible(false);
      }
      this.ghostBarCore.setSize(ghostWidth, Math.max(1, barHeight - 2)).setVisible(true);
    } else {
      this.ghostBarOuter.setVisible(false);
      this.ghostBarCore.setVisible(false);
    }

    // 3. Alerta de salud crítica
    const isCritical = currentHp > 0 && currentHp <= criticalHpThreshold && !player.isDead;
    if (isCritical) {
      this.criticalPulseTimer += dt * 6;
      const pulseAlpha = 0.2 + 0.3 * Math.abs(Math.sin(this.criticalPulseTimer));
      this.criticalGlow
        .setSize(currentWidth > 0 ? currentWidth : targetBarWidth, barHeight)
        .setAlpha(pulseAlpha)
        .setVisible(true);
    } else {
      this.criticalGlow.setVisible(false);
    }

    // 4. Barra de maná azul en cápsula de 3 px
    const maxMp = player.maxMp > 0 ? player.maxMp : 100;
    const currentMp = Math.max(0, player.mp ?? 100);
    const targetManaBarWidth = maxMp >= 120 ? (CONFIG.presentation.hud.upgradedManaBarWidth ?? 96) : CONFIG.presentation.hud.manaBarWidth;

    const manaRatio = Math.max(0, Math.min(1, currentMp / maxMp));
    const manaWidth = Math.round(targetManaBarWidth * Math.min(manaRatio, this.manaFill));

    if (manaWidth > 0) {
      this.manaBarOuter.setSize(manaWidth, manaBarHeight).setVisible(true);
      if (manaWidth > 2) {
        this.manaBarBody.setSize(manaWidth - 2, manaBarHeight).setVisible(true);
      } else {
        this.manaBarBody.setVisible(false);
      }
      this.manaBarCore.setSize(manaWidth, Math.max(1, manaBarHeight - 2)).setVisible(true);
    } else {
      this.manaBarOuter.setVisible(false);
      this.manaBarBody.setVisible(false);
      this.manaBarCore.setVisible(false);
    }

    // 6. Texto numérico
    this.hpText.setText(`HP: ${currentHp}/${maxHp}${magic ? `  MP: ${currentMp}/${maxMp}` : ''}`);

    // 7. Puntos (el saldo de orbes rojos lo dibuja `renderOrbCounter`)
    const redOrbs = player.redOrbs ?? 0;
    const points = combatStats?.points ?? 0;
    this.pointsText.setText(`PUNTOS: ${points}`);

    const impactCount = combatStats?.impactCount ?? 0;
    const orbMultiplier = combatStats?.orbMultiplier ?? 1;
    if (impactCount <= 0) {
      this.impactCountText.setVisible(false);
      this.orbMultiplierText.setVisible(false);
      this.impactThresholdText.setVisible(false);
      this.impactEffectText.setVisible(false);
    } else {
      this.impactCountText
        .setText(`${impactCount}`)
        .setVisible(true);
      this.orbMultiplierText
        .setText('IMPACTOS')
        .setVisible(true);

      if (impactCount >= 10) {
        const threshold = `×${Number.isInteger(orbMultiplier)
          ? orbMultiplier
          : orbMultiplier.toFixed(1).replace('.', ',')}`;
        this.impactThresholdText
          .setText(threshold)
          .setVisible(true);
        this.impactEffectText
          .setText('¡BRUTAL!')
          .setVisible(true);
      } else {
        this.impactThresholdText.setVisible(false);
        this.impactEffectText.setVisible(false);
      }
      if (impactCount !== this.lastImpactCount) {
        this.scene.tweens.add({
          targets: [this.impactCountText, this.orbMultiplierText],
          scaleX: 1.12,
          scaleY: 1.12,
          duration: 55,
          yoyo: true,
          ease: 'Sine.Out',
        });
      }
    }
    this.lastImpactCount = impactCount;

    // 8. Iluminación de ranuras de Ojos de Górgona
    const gorgonEyes = player.gorgonEyes ?? 0;
    const gorgonUpgrades = player.gorgonUpgrades ?? 0;
    for (let i = 0; i < 6; i += 1) {
      const isLit = i < gorgonEyes;
      this.gorgonEyeGems[i].setFillStyle(isLit ? 0x22c55e : 0x064e3b, isLit ? 1.0 : 0.35);
    }

    // 9. Iluminación de ranuras de Plumas de Fénix (azul zafiro)
    const phoenixFeathers = player.phoenixFeathers ?? 0;
    const phoenixUpgrades = player.phoenixUpgrades ?? 0;
    for (let i = 0; i < 6; i += 1) {
      const isLit = i < phoenixFeathers;
      this.phoenixFeatherGems[i].setFillStyle(isLit ? 0x38bdf8 : 0x0c4a6e, isLit ? 1.0 : 0.35);
    }

    // 10. Actualización de la barra ornamental de Jefe (La Hidra de Lerna)
    if (boss && boss.maxHp > 0) {
      const bHp = Math.max(0, boss.hp);
      const bMax = boss.maxHp;
      const bw = CONFIG.presentation.hud.boss?.barWidth ?? 200;
      const bh = CONFIG.presentation.hud.boss?.barHeight ?? 7;

      if (bHp > this.bossPrevHp) {
        this.bossGhostHp = bHp;
        this.bossPrevHp = bHp;
        this.bossGhostPauseTimer = 0;
      } else if (bHp < this.bossPrevHp) {
        this.bossGhostPauseTimer = 0.2;
        this.bossPrevHp = bHp;
      } else {
        if (this.bossGhostPauseTimer > 0) {
          this.bossGhostPauseTimer = Math.max(0, this.bossGhostPauseTimer - dt);
        } else if (this.bossGhostHp > bHp) {
          this.bossGhostHp = Math.max(bHp, this.bossGhostHp - 50 * dt);
        } else {
          this.bossGhostHp = bHp;
        }
      }

      const bRatio = Math.max(0, Math.min(1, bHp / bMax));
      const bGhostRatio = Math.max(0, Math.min(1, this.bossGhostHp / bMax));
      const bCurW = Math.round(bw * bRatio);
      const bGhostW = Math.round(bw * bGhostRatio);

      const isVisible = bHp > 0 || bGhostW > 0;
      this.bossFrameBg.setVisible(isVisible);
      this.bossFrameTopBevel.setVisible(isVisible);
      this.bossFrameBottomShadow.setVisible(isVisible);
      this.bossChannelTrough.setVisible(isVisible);
      this.bossTitleText.setVisible(isVisible);

      if (isVisible && bCurW > 0) {
        this.bossHealthBar.setSize(bCurW, bh).setVisible(true);
        this.bossHealthHighlight.setSize(bCurW, 2).setVisible(true);
      } else {
        this.bossHealthBar.setVisible(false);
        this.bossHealthHighlight.setVisible(false);
      }

      if (isVisible && bGhostW > 0) {
        this.bossGhostBar.setSize(bGhostW, bh).setVisible(true);
        this.bossGhostHighlight.setSize(bGhostW, 2).setVisible(true);
      } else {
        this.bossGhostBar.setVisible(false);
        this.bossGhostHighlight.setVisible(false);
      }
    } else {
      for (const elem of this.bossElements) {
        elem.setVisible(false);
      }
    }

    // Registro de métricas para introspección y tests CDP
    this.lastMetrics = {
      currentHp,
      ghostHp: Number(this.ghostHp.toFixed(2)),
      maxHp,
      currentMp,
      maxMp,
      manaWidth,
      currentWidth,
      ghostWidth,
      ratio: Number(ratio.toFixed(3)),
      ghostRatio: Number(ghostRatio.toFixed(3)),
      isCritical,
      isDead: Boolean(player.isDead),
      ghostPauseTimer: Number(this.ghostPauseTimer.toFixed(3)),
      redOrbs,
      points,
      gorgonEyes,
      gorgonUpgrades,
      phoenixFeathers,
      phoenixUpgrades,
      ...(boss ? { bossHp: boss.hp, bossMaxHp: boss.maxHp } : {}),
    };
  }

  getMetrics(): HudMetrics {
    return { ...this.lastMetrics };
  }

  destroy(): void {
    this.orbCounter.destroy();
    for (const elem of this.elements) {
      elem.destroy();
    }
    this.elements.length = 0;
    this.gorgonEyeSlots.length = 0;
    this.gorgonEyeGems.length = 0;
    this.phoenixFeatherSlots.length = 0;
    this.phoenixFeatherGems.length = 0;
  }
}
