import Phaser from 'phaser';
import {
  ASSET_DOMAINS,
  ASSETS,
  BACKGROUND_KEY,
} from '../assets/manifest';
import { CONFIG, setFlashScale } from '../config';
import {
  attachScaleReferenceOverlay,
  updateScaleReference,
} from '../dev/scaleOverlay';
import { EndScreen, endPrompts } from '../input/endScreen';
import { InputManager } from '../input/InputManager';
import { counterX } from '../entities/sealArt';
import { HIT_COUNTER_X, HudLayer } from '../ui/HudLayer';
import { GameFlowOverlay } from '../ui/GameFlowOverlay';
import { applied, loadSettings, saveSettings, type AppliedSettings } from '../settings';
import { MenuFlow } from '../ui/menu/menuFlow';
import { MenuLayer } from '../ui/menu/MenuLayer';
import { DEFAULT_SETTINGS } from '../ui/menu/menuModel';
import type { MenuEvent, MenuTarget } from '../ui/menu/menuNav';
import { buttonLabel } from '../ui/menu/menuScreens';
import { posedByAltar } from '../entities/altarArt';
import { AltarLayer } from './AltarLayer';
import { PlayerView } from './PlayerView';
import { TossChainLayer } from './TossChainLayer';
import { ArcherView, ArrowView, EnemyView } from './EnemyView';
import { MagicLayer } from './MagicLayer';
import { OrbLayer } from './OrbLayer';
import { SealLayer } from './SealLayer';
import { grabImpactPoint, kratosGrabFrameKey, ripHalvesOrigin, tossHookWorld } from './grabPose';
import { RipHalves } from './RipHalves';
import { VfxLayer } from './VfxLayer';
import { FinisherLayer, type ButtonView } from './FinisherLayer';
import { HydraLayer } from './HydraLayer';
import { FinisherScreen, FinisherZoom } from './finisherCamera';
import { hydraStage, posedOnHydra, type HydraStage } from './hydraStage';
import { ridesHydra, type FinisherEvent } from '../sim/hydraFinisher';
import { ParryClashLayer } from './ParryClashLayer';
import { parryFeedbackCount } from './parryFeedback';
import { RELEASE_LEAD_TICKS, RIP_LEAD_TICKS } from '../audio/blowSound';
import { SoundManager } from '../audio/SoundManager';
import { WorldCues } from '../audio/worldCues';
import { MENU_SOUND } from '../audio/worldSound';
import { isLastStab } from '../sim/grab';
import { isCastingMagic } from '../sim/magic';
import { STRIKES } from '../sim/strike';
import type { FrameMetrics } from '../metrics';
import type { Simulation } from '../sim/engine';
import type { EntityState } from '../sim/types';
import { PLAYER_ID } from '../sim/types';
import { HarpoonUpMotion } from './harpoonUp';

export class ShellScene extends Phaser.Scene {
  private inputManager!: InputManager;
  private readonly endScreen = new EndScreen();
  private bg: Phaser.GameObjects.TileSprite | null = null;
  private debugText: Phaser.GameObjects.Text | null = null;
  private lastDebugText = '';
  private playerView: PlayerView | null = null;
  private platformRects: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Graphics)[] = [];
  private renderedScenario = '';
  private targetRects = new Map<string, Phaser.GameObjects.Rectangle>();
  private readonly enemyViews = new Map<string, EnemyView | ArcherView>();
  private arrowViews = new Map<string, ArrowView>();
  private orbLayer!: OrbLayer;
  private sealLayer!: SealLayer;
  private altarLayer!: AltarLayer;
  private magicLayer!: MagicLayer;
  private readonly findEntity = (id: string): Readonly<EntityState> | null => this.simulation.world.peekEntity(id) ?? null;
  private readonly chestGfx = new Map<
    string,
    {
      body: Phaser.GameObjects.Graphics;
      prompt: Phaser.GameObjects.Text;
      eyeOuter?: Phaser.GameObjects.Arc;
      eyeCore?: Phaser.GameObjects.Arc;
      eyeHighlight?: Phaser.GameObjects.Arc;
      eyeY?: number;
      eyeX?: number;
    }
  >();
  private defeatText: Phaser.GameObjects.Text | null = null;
  private waveBannerText: Phaser.GameObjects.Text | null = null;
  private checkpointBannerText: Phaser.GameObjects.Text | null = null;
  private checkpointBannerTimer: number = 0;
  private hydraVictoryBannerText: Phaser.GameObjects.Text | null = null;
  private hydraVictoryTimer: number = 0;
  private barrierGraphics: Phaser.GameObjects.Graphics | null = null;
  private checkpointGraphics: Phaser.GameObjects.Graphics | null = null;
  hudLayer!: HudLayer;
  flowOverlay!: GameFlowOverlay;
  /** The title and the pause (D-64): what they do in the game, and how they are drawn. */
  private menuFlow!: MenuFlow;
  private menuLayer!: MenuLayer;
  private menuTap: MenuTarget | undefined;
  private readonly calmMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** The menu took the screen or left it (`main.ts` hides the touch buttons and resizes the game). */
  onMenuToggle: (open: boolean) => void = () => {};
  /** What Opciones changes in the game, and who applies the part that lives on the page (`main.ts`). */
  private settings: AppliedSettings = applied(DEFAULT_SETTINGS);
  onSettings: (settings: AppliedSettings) => void = () => {};
  vfxLayer!: VfxLayer;
  /** The chains and blades that tether the thrown soldier to Kratos for a moment after the Toss. */
  private tossChain!: TossChainLayer;
  private readonly harpoonUp = new HarpoonUpMotion();
  private parryClash!: ParryClashLayer;
  private finisherLayer!: FinisherLayer;
  private hydraLayer!: HydraLayer;
  private finisherZoom = new FinisherZoom();
  private finisherScreen!: FinisherScreen;
  /** The two halves of a soldier torn in two by the Rip. */
  private ripHalves!: RipHalves;
  soundManager!: SoundManager;
  private prevParryContacts = 0;
  private prevLegionnaireBlocks = 0;
  private prevParryPlayer: object | null = null;
  private prevMagicPhase = 'none';
  private readonly worldCues = new WorldCues();
  private prevLightning = false;
  private prevStrike: object | null = null;
  /** Last grab phase and tick the impact effects saw: they fire on the tick that CROSSES the impact tick, once. */
  private prevFxPhase = 'none';
  private prevFxTicks = 0;
  private prevFxFrame: string | null = null;

  constructor(
    private readonly simulation: Simulation,
    private readonly metrics: FrameMetrics,
  ) {
    super('shell');
  }

  preload(): void {
    for (const domain of ASSET_DOMAINS) {
      for (const asset of ASSETS[domain]) {
        if (asset.type === 'audio') continue; // the sound manager loads it once the game has started
        if (asset.type === 'spritesheet') {
          this.load.spritesheet(asset.key, asset.path, {
            frameWidth: asset.frameWidth!,
            frameHeight: asset.frameHeight!,
          });
        } else {
          this.load.image(asset.key, asset.path);
        }
      }
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor(CONFIG.presentation.background);
    if (this.simulation.world.currentMap) {
      this.cameras.main.setBounds(0, 0, CONFIG.map.level1.width, CONFIG.map.level1.height);
    } else {
      this.cameras.main.setBounds(0, 0, CONFIG.internal.width, CONFIG.internal.height);
    }
    this.inputManager = new InputManager(this);

    this.bg = this.add
      .tileSprite(0, 0, CONFIG.internal.width, CONFIG.internal.height, BACKGROUND_KEY)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(-3);

    this.redrawPlatforms();

    this.playerView = new PlayerView(this, this.simulation.world.peekEntity(PLAYER_ID));
    this.hudLayer = new HudLayer(this);
    this.flowOverlay = new GameFlowOverlay(this);
    this.menuLayer = new MenuLayer(this, { veil: CONFIG.presentation.hud.depth - 1, menu: 160 });
    this.menuFlow = new MenuFlow(this.simulation.world, {
      settings: loadSettings(),
      onToggle: (open) => this.onMenuToggle(open),
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.menuTap = this.menuLayer.targetAt(pointer.x, pointer.y);
    });
    this.vfxLayer = new VfxLayer(this);
    this.tossChain = new TossChainLayer(this);
    this.parryClash = new ParryClashLayer(this);
    this.finisherLayer = new FinisherLayer(this);
    this.hydraLayer = new HydraLayer(this);
    this.finisherZoom = new FinisherZoom();
    this.finisherScreen = new FinisherScreen(this);
    this.orbLayer = new OrbLayer(this);
    this.sealLayer = new SealLayer(this);
    this.altarLayer = new AltarLayer(this);
    this.magicLayer = new MagicLayer(this);
    this.ripHalves = new RipHalves(
      this,
      (x, y) => this.vfxLayer.emitBloodBurst(x, y - 6, 14),
      (x, y) => this.vfxLayer.emitBloodBurst(x, y, 2),
    );
    this.soundManager = new SoundManager();
    void this.soundManager.loadRecordings(ASSETS.audio);
    this.applySettings();

    this.input.keyboard?.on('keydown-M', () => {
      this.soundManager.toggleMute();
    });

    this.defeatText = this.add
      .text(
        CONFIG.internal.width / 2,
        CONFIG.internal.height / 2 - 10,
        'DERROTA - PULSA R PARA REINTENTAR',
        {
          color: '#ff4444',
          fontFamily: 'monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          backgroundColor: '#000000bb',
          padding: { x: 8, y: 4 },
        },
      )
      .setOrigin(0.5)
      .setDepth(20)
      .setScrollFactor(0)
      .setVisible(false);

    this.waveBannerText = this.add
      .text(CONFIG.internal.width / 2, 40, '', {
        color: '#facc15',
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        backgroundColor: '#000000aa',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(25)
      .setScrollFactor(0)
      .setVisible(false);

    this.checkpointBannerText = this.add
      .text(CONFIG.internal.width / 2, 45, 'PUNTO DE CONTROL ALCANZADO', {
        color: '#fef08a',
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        backgroundColor: '#000000cc',
        padding: { x: 10, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(27)
      .setScrollFactor(0)
      .setAlpha(0)
      .setVisible(true);

    this.hydraVictoryBannerText = this.add
      .text(CONFIG.internal.width / 2, 75, '¡HIDRA DERROTADA!', {
        color: '#facc15',
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        backgroundColor: '#000000cc',
        padding: { x: 12, y: 5 },
      })
      .setOrigin(0.5)
      .setDepth(28)
      .setScrollFactor(0)
      .setAlpha(0)
      .setVisible(true);

    this.checkpointGraphics = this.add.graphics().setDepth(CONFIG.presentation.checkpoint.depth ?? 1);

    if (import.meta.env.DEV) {
      this.lastDebugText = 'tick 0';
      this.debugText = this.add.text(155, 6, this.lastDebugText, {
        color: CONFIG.presentation.debugText,
        fontFamily: 'monospace',
        fontSize: '8px',
      });
      this.debugText.setDepth(10).setScrollFactor(0);
      attachScaleReferenceOverlay(this);

      // Atajos de teclado para pruebas rápidas
      this.input.keyboard?.on('keydown-R', () => {
        if (!this.menuFlow.open) this.restartScene();
      });
      this.input.keyboard?.on('keydown-P', () => {
        if (!this.menuFlow.open) this.spawnDebugEnemy('legionnaire');
      });
    }
  }

  /** The restart button: back to the last checkpoint or block for a dead Kratos, else the whole level. */
  restartScene(): void {
    const { world } = this.simulation;
    if (world.peekEntity(PLAYER_ID)?.isDead && world.respawnAtCheckpoint()) world.setFlowState('playing');
    else world.reset();
    this.redrawPlatforms();
  }

  spawnDebugEnemy(kind: 'legionnaire' | 'archer' = 'legionnaire'): EntityState | null {
    const player = this.simulation.world.peekEntity(PLAYER_ID);
    const facing = player ? (player.facing === 1 ? -1 : 1) : -1;
    const spawnX = player ? player.x + (player.facing === 1 ? 55 : -55) : 300;
    return this.simulation.world.spawnEnemy(kind, spawnX, facing);
  }

  update(_time: number, delta: number): void {
    this.metrics.record(delta);
    this.updateMenus(delta);
    const ended = !this.menuFlow.open && ['gameover', 'victory'].includes(this.simulation.world.getFlowState());
    if (this.endScreen.restarts(ended, this.inputManager.consumeTouch())) this.restartScene();
    const actions = this.menuFlow.open ? [] : this.menuFlow.filterActions(this.inputManager.poll());
    this.simulation.advance(delta, actions);
    const pace = this.simulation.timeScale();
    this.anims.globalTimeScale = pace;
    const reset = this.simulation.world.consumeResetNotice() || this.simulation.world.scenarioName !== this.renderedScenario;
    if (reset) this.redrawPlatforms();
    this.menuFlow.sync(); // the pause opens on the frame it is pressed
    const flowState = this.simulation.world.getFlowState();
    const menuView = this.menuFlow.view();
    this.menuLayer.render(
      menuView && {
        ...menuView,
        flash: menuView.flash * this.settings.flash,
        device: this.inputManager.device,
        reducedMotion: this.calmMotion.matches,
      },
    );

    this.playerView?.setPaused(flowState === 'paused');
    const player = this.simulation.world.peekEntity(PLAYER_ID) ?? null;
    if (player !== this.prevParryPlayer) {
      this.prevParryPlayer = player;
      this.prevParryContacts = 0;
      this.prevLegionnaireBlocks = 0;
    }
    const parryContact = parryFeedbackCount(player?.parryContacts ?? 0, this.prevParryContacts);
    this.prevParryContacts = player?.parryContacts ?? 0;
    const guardClashes = parryFeedbackCount(player?.legionnaireBlocks ?? 0, this.prevLegionnaireBlocks);
    this.prevLegionnaireBlocks = player?.legionnaireBlocks ?? 0;
    // the altar casts the magic on him: what is seen and heard of it is that of his own
    const altar = this.simulation.world.peekAltar();
    const fallen = this.simulation.world.getHydra();
    const hydraScene = hydraStage(player ?? undefined, fallen, this.simulation.betweenTicks());
    this.hydraLayer.update(hydraScene, this.simulation.world.currentMap ? this.simulation.world.cameraScrollX : 0, this.simulation.world.frame);
    const caster = player && posedOnHydra(posedByAltar(player, altar), hydraScene);
    if (caster && this.playerView) {
      const isOpeningChest = this.simulation.world.peekChests().some((c) => c.state === 'opening');
      this.playerView.update(caster, isOpeningChest, this.simulation.world.peekStrike());
    }

    if (this.defeatText) {
      const isDead = Boolean(player && player.isDead);
      this.defeatText.setVisible(isDead);
      if (isDead) {
        const hasChk = Boolean(this.simulation.world.getActiveCheckpoint());
        this.defeatText.setText(endPrompts(this.inputManager.device, hasChk).respawnNotice);
      }
    }

    if (this.waveBannerText) {
      const wave = this.simulation.world.peekWave ? this.simulation.world.peekWave() : null;
      // where the seals close the fight they already tell when it is over
      if (!wave || flowState === 'title' || this.simulation.world.peekSeals().length > 0) {
        this.waveBannerText.setVisible(false);
      } else {
        this.waveBannerText.setVisible(true);
        if (wave.phase === 'complete') {
          this.waveBannerText.setText('¡ZONA DESPEJADA!');
          this.waveBannerText.setColor('#ffd700');
        } else if (wave.phase === 'cleared') {
          this.waveBannerText.setText(`OLEADA ${wave.waveIndex + 1}/${wave.totalWaves} DESPEJADA`);
          this.waveBannerText.setColor('#4ade80');
        } else {
          this.waveBannerText.setText(`OLEADA ${wave.waveIndex + 1}/${wave.totalWaves} · ENEMIGOS: ${wave.enemiesRemaining}`);
          this.waveBannerText.setColor('#facc15');
        }
      }
    }

    // No HUD on the title screen; the boss bar shows only once the hydra is
    // within one screen of the player.
    const hydra = this.simulation.world.getHydra();
    const bossInRange = Boolean(
      hydra && player && Math.abs(hydra.x - player.x) <= CONFIG.internal.width,
    );
    const entrance = this.menuFlow.hudEntrance;
    this.hudLayer.setHidden(entrance === 0 || (this.menuFlow.open && !this.menuLayer.showsHud));
    this.hudLayer.setEntrance(this.calmMotion.matches ? 1 : entrance);
    this.hudLayer.setHitCounterX(counterX(HIT_COUNTER_X, this.simulation.world.peekSeals(), this.simulation.world.cameraScrollX));
    const combatStats = this.simulation.world.getCombatStats();
    this.hudLayer.update(
      player ?? undefined,
      delta / 1000,
      hydra && bossInRange ? { hp: hydra.hp, maxHp: hydra.maxHp, name: CONFIG.presentation.hud.boss.name } : null,
      combatStats,
      actions,
    );

    if (this.flowOverlay) {
      const stats = this.simulation.world.getCombatStats();
      const hasChk = Boolean(this.simulation.world.getActiveCheckpoint());
      this.flowOverlay.update(
        flowState,
        stats,
        hasChk,
        delta / 1000,
        this.inputManager.device,
        this.simulation.world.peekSeals().length > 0,
        hydra !== undefined,
      );
    }

    const bitten = this.simulation.world.consumeHydraBlow();
    if (bitten) {
      const { x, y, end } = bitten;
      this.shakeCamera(end === 'hurt' ? 190 : 120, end === 'hurt' ? 0.011 : 0.006, true);
      if (end === 'hurt') this.vfxLayer?.emitBloodBurst(x, y, 18);
      else if (end === 'blocked') {
        this.vfxLayer?.emitCombatSparks(x, y, 16, true);
        for (const dx of [0, 8]) this.vfxLayer?.emitDust((player?.x ?? x) + dx, CONFIG.map.level1.groundY);
      }
    }
    if (this.simulation.world.consumeHydraSlamNotice()) {
      this.shakeCamera(150, 0.012);
      if (this.vfxLayer) {
        this.vfxLayer.emitCombatSparks(hydra?.x ?? 380, 262, 12);
        if (hydra) for (const dx of [-24, 0, 24]) this.vfxLayer.emitDust(hydra.x + dx, 262);
      }
      this.soundManager.playWorld([{ sound: 'hydraSlam', x: hydra?.x }]);
    }

    this.soundManager?.setView(this.cameras.main.scrollX);
    const activeStrike = this.simulation.world.peekStrike();
    // By the blow itself and not by its tick 0: a screen frame can cover several ticks, and triangle can follow triangle.
    if (activeStrike && activeStrike !== this.prevStrike) {
      const def = STRIKES[activeStrike.id];
      const profile = def.air
        ? 'air'
        : (def.heavy || def.damage >= CONFIG.combat.feel.heavyDamage)
          ? 'heavy'
          : 'light';
      this.soundManager?.playSwing(activeStrike.id, profile, this.simulation.world.peekEntity(PLAYER_ID)?.x);
    }
    this.prevStrike = activeStrike;

    const strikeImpact = this.simulation.world.consumeStrikeImpactNotice();
    if (strikeImpact) {
      // The strike's one-shot effects (flash and fire line are drawn by the weapon layer).
      if (strikeImpact.shake) {
        const { width } = CONFIG.internal;
        this.shakeCamera((strikeImpact.shake.ticks * 1000) / 60, strikeImpact.shake.px / width);
      }
      for (const x of strikeImpact.dust) {
        this.vfxLayer?.emitDust(x, strikeImpact.y);
        // Sparks where the blades bite the ground.
        this.vfxLayer?.emitCombatSparks(x, strikeImpact.y - 2, 8, true);
      }
    }

    const strikeHit = this.simulation.world.consumeStrikeHitNotice();
    if (strikeHit) {
      // A heavy blow (triangle, plume, the finisher) sparks more, shakes the screen harder and thuds deeper.
      const heavy = strikeHit.kind === 'heavy';
      for (const { x, y } of strikeHit.bodies) this.vfxLayer?.emitCombatSparks(x, y, heavy ? 16 : 8, true);
      this.shakeCamera(heavy ? 140 : 70, heavy ? 0.006 : 0.0025);
    }
    // What each blow sounds like depends on the attack and on what it met
    const contacts = this.simulation.world.consumeContacts();
    if (contacts.length > 0) this.soundManager?.playBlows(contacts);

    if (player && caster) {
      // The screen shakes when the bolt lands, not while Kratos is charging.
      if (caster.magicPhase === 'active' && this.prevMagicPhase !== 'active') {
        const { ms, px } = CONFIG.vfx.magicWave.landingShake;
        this.shakeCamera(ms, px / CONFIG.internal.width, true);
      }
      this.prevMagicPhase = caster.magicPhase;

      const { x, y } = player;
      if (parryContact > 0) {
        // the steel of the counter (D-66) and, under it, the weight of the clash
        this.soundManager.playBlows([{ blow: 'counter', material: 'steel', x, y }]);
        this.soundManager.playWorld([{ sound: 'parryClash', x }]);
        const { ms, px } = CONFIG.vfx.parryClash.shake;
        this.shakeCamera(ms, px / CONFIG.internal.width, true);
        this.parryClash.strike(player);
      }
      if (guardClashes > 0) this.soundManager.playBlows([{ blow: 'guard', material: 'steel', x, y }]);
    } else {
      this.prevMagicPhase = 'none';
    }

    if (this.vfxLayer) {
      if (player) {
        // Feedback visceral de impacto en los agarres clásicos de GoW 1 (○ Pummel, △ Break, □ Throw, ○ Slam)
        const grabVictim = player.grabTargetId ? this.simulation.world.peekEntity(player.grabTargetId) : undefined;
        const impactAt = (
          kind: 'punch' | 'toss-stab' | 'floor-stab' | 'slam',
          fallbackDx: number,
          fallbackDy: number,
        ): readonly [number, number] =>
          (grabVictim ? grabImpactPoint(player, grabVictim, kind) : null) ?? [
            player.x + player.facing * fallbackDx,
            player.y + fallbackDy,
          ];
        // The sim ticks at 60 Hz but this runs once per screen frame: on a 120 Hz screen the same tick lasts two
        // frames and the blow would bleed, shake and sound twice; at 30 fps it could be skipped. Each effect fires
        // on the frame that crosses its tick (and the hitstop, which freezes the tick, does not repeat it).
        const freshTick = player.grabPhase !== this.prevFxPhase || player.grabTicks < this.prevFxTicks;
        const crosses = (phases: readonly string[], tick: number): boolean =>
          phases.includes(player.grabPhase) && player.grabTicks >= tick && (freshTick || this.prevFxTicks < tick);
        // One impact grammar for every circle blow (CONFIG.player.grab.shake / hitstop): the shake is forced so a
        // weaker one still running never swallows it, and it fires on the tick of the contact with its sound.
        const grab = CONFIG.player.grab;
        // These two swell before the blow, so their sound starts before it
        if (crosses(['break'], grab.ripTick - RIP_LEAD_TICKS)) {
          this.soundManager?.playBlows([{ blow: 'rip', material: 'flesh', x: player.x + player.facing * 18, y: player.y - 22 }]);
        }
        if (crosses(['throw'], grab.toss.releaseTick - RELEASE_LEAD_TICKS)) this.soundManager?.playTossRelease(player.x);
        const shake = (kind: keyof typeof grab.shake): void => {
          const { ms, px } = grab.shake[kind];
          this.shakeCamera(ms, px / CONFIG.internal.width, true);
        };
        const lastStab = isLastStab(player);
        const ripTension = grab.ripTick - grab.ripStretchTicks;
        if (
          player.grabPhase !== 'none' &&
          player.grabPhase !== 'whiff' &&
          kratosGrabFrameKey(player) !== 'kratos-grab-lunge' &&
          this.prevFxFrame === 'kratos-grab-lunge' &&
          this.prevFxPhase !== 'whiff'
        ) {
          // The latch: the hand closes on the neck when Kratos arrives (it used to sound on tick 2, mid-lunge), also
          // when a choice made during the lunge starts its blow on that very tick
          shake('latch');
          this.soundManager.playWorld([{ sound: 'grabClamp', x: player.x }]);
        } else if (crosses(['airgrab'], grab.air.reachTicks)) {
          // The air grab: hand on the neck, blade in the chest, out on the chains and the fist that sends him down
          // (the deck is a slam of the simulation, like the harpoon's)
          shake('latch');
          this.soundManager.playWorld([{ sound: 'grabClamp', x: player.x }]);
        } else if (crosses(['airgrab'], grab.air.stabTick)) {
          shake('stab');
          const [ix, iy] = impactAt('punch', 18, -20);
          this.vfxLayer.emitBloodSpurt(ix, iy, player.facing, 16);
          this.vfxLayer.emitCombatSparks(ix, iy, 4, true);
          this.soundManager.playBlows([{ blow: 'stab', material: 'flesh', x: ix, y: iy }]);
        } else if (crosses(['airgrab'], grab.air.swingTick)) {
          this.soundManager.playSwing('harpoon', 'light', player.x);
        } else if (crosses(['airgrab'], grab.air.punchTick)) {
          shake('toss');
          const [ix, iy] = [player.x + player.facing * 14, player.y - 20];
          this.vfxLayer.emitParryFlash(ix, iy);
          this.vfxLayer.emitBloodSpurt(ix, iy, player.facing, 14);
          this.soundManager.playBlows([{ blow: 'punch', material: 'flesh', x: ix, y: iy }]);
        } else if (crosses(['pummel'], 4)) {
          // Puñetazo con la víctima sujeta en alto (Grab 1 - TAP ○ REPEATEDLY)
          shake('punch');
          const [ix, iy] = impactAt('punch', 18, -20);
          this.vfxLayer.emitBloodSpurt(ix, iy, player.facing, 8);
          this.soundManager?.playBlows([{ blow: 'punch', material: 'flesh', x: ix, y: iy }]);
        } else if (crosses(['stab'], grab.chain.stabImpactTick)) {
          // Puñalada con la Espada del Caos sobre la víctima caída (Grab 1); la última, la que mata, pesa más
          shake(lastStab ? 'lastStab' : 'stab');
          // a burst of fury: every stab spits a column of blood and a spark where the blade goes in
          const [ix, iy] = impactAt('floor-stab', 20, -6);
          this.vfxLayer.emitBloodGeyser(ix, iy - 2, player.facing, lastStab ? 26 : 14);
          this.vfxLayer.emitBloodSpurt(ix, iy, player.facing, lastStab ? 34 : 12);
          this.vfxLayer.emitCombatSparks(ix, iy - 3, lastStab ? 8 : 4, true);
          if (lastStab) {
            this.vfxLayer.emitBloodBurst(ix, iy - 2, 16);
            this.vfxLayer.emitParryFlash(ix, iy - 4);
          }
          const stab = { blow: 'stab', material: 'flesh', x: ix, y: iy } as const;
          // the last one lands with the weight of a triangle
          this.soundManager?.playBlows(lastStab ? [stab, { ...stab, blow: 'triangle' }] : [stab]);
        } else if (crosses(['break'], ripTension)) {
          // The Rip's stretch: a low rumble that grows into the tear
          this.shakeCamera((grab.ripStretchTicks * 1000) / 60, 1 / CONFIG.internal.width, true);
        } else if (crosses(['break'], grab.ripTick)) {
          // Quiebre brutal (Grab 2 - △ Rip): lo parte en dos; las mitades salen despedidas y la sangre sale en abanico
          shake('rip');
          const origin = grabVictim ? ripHalvesOrigin(player, grabVictim) : null;
          const mx = origin ? origin.x : player.x + player.facing * 18;
          const my = origin ? origin.y - 22 : player.y - 22;
          // the halves stay frozen (white) with the world for the hitstop, then fly
          if (origin) this.ripHalves.spawn(origin, player.facing, player.y, grab.hitstop.rip / 60);
          this.vfxLayer.emitParryFlash(mx, my);
          this.vfxLayer.emitBloodBurst(mx, my, 70);
          this.vfxLayer.emitBloodSpurt(mx, my, player.facing, 28);
          this.vfxLayer.emitBloodSpurt(mx, my, player.facing === 1 ? -1 : 1, 28);
          this.vfxLayer.emitDust(player.x + player.facing * 8, player.y);
        } else if (crosses(['throw'], grab.toss.stabTick) && player.grabTicks < grab.toss.releaseTick) {
          // Espada hundida en el soldado sujeto de lado (Toss)
          shake('toss');
          const [ix, iy] = impactAt('toss-stab', 14, -14);
          this.vfxLayer.emitBloodSpurt(ix, iy, player.facing, 18);
          this.soundManager?.playBlows([{ blow: 'stab', material: 'flesh', x: ix, y: iy }]);
        } else if (player.grabTicks < grab.toss.releaseTick && [grab.toss.liftFrom, ...grab.toss.turnTicks].some((tick) => crosses(['throw'], tick))) {
          // the air cut by the soldier at the start of the heave and of every half turn, and Kratos' feet as he pivots
          this.soundManager.playWorld([{ sound: 'tossTurn', x: player.x }]);
          if (player.grabTicks >= grab.toss.turnTicks[0]) this.vfxLayer.emitDust(player.x - player.facing * 8, player.y);
        } else if (crosses(['throw'], grab.toss.releaseTick)) {
          // Impulso y despegue del proyectil humano (Grab 3 - □ Throw): el chasquido del látigo, donde lo suelta
          shake('release');
          const [nx, ny] = tossHookWorld(player, grab.toss.releaseTick);
          this.vfxLayer.emitParryFlash(nx, ny);
          this.vfxLayer.emitCombatSparks(nx, ny, 12, true);
          this.vfxLayer.emitDust(player.x - player.facing * 6, player.y);
          this.vfxLayer.emitDust(player.x + player.facing * 10, player.y);
        } else if (crosses(['slam', 'finisher_slam'], grab.slamImpactTick)) {
          // Azote brutal contra las tablas de cubierta (○ Slam): el golpe más pesado de la escala
          shake('slam');
          const [sx, sy] = impactAt('slam', 18, -6);
          this.vfxLayer.emitParryFlash(sx, sy - 4);
          this.vfxLayer.emitBloodBurst(sx, sy - 2, 24);
          this.vfxLayer.emitDust(sx, player.y);
          this.vfxLayer.emitDust(sx + player.facing * 14, player.y);
          this.vfxLayer.emitCombatSparks(sx, player.y - 2, 12, true);
          const material = this.simulation.world.floorMaterialAt(sx, player.y);
          this.soundManager?.playBlows([{ blow: 'slam', material, x: sx, y: player.y }]);
        }
        // The Rip's stretch also drips blood from the waist every 3 ticks (the original bleeds before the tear)
        if (player.grabPhase === 'break' && player.grabTicks >= ripTension && player.grabTicks < grab.ripTick) {
          for (let tick = ripTension; tick < grab.ripTick; tick += 3) {
            if (crosses(['break'], tick) && player.grabTicks < tick + 1) {
              const at = grabVictim ? ripHalvesOrigin(player, grabVictim) : null;
              if (at) this.vfxLayer.emitBloodBurst(at.x, at.y - 22, 3);
            }
          }
        }
        this.prevFxFrame = kratosGrabFrameKey(player);
        this.prevFxPhase = player.grabPhase;
        this.prevFxTicks = player.grabTicks;
      }

      // what is only seen slows down with the game after a parry
      if (flowState !== 'paused') this.ripHalves.update((delta / 1000) * pace);
      this.vfxLayer.update((delta / 1000) * pace, flowState === 'paused', pace);
      this.parryClash.update(delta, pace, flowState === 'paused');
    }

    const finisher = this.simulation.world.consumeFinisherEvent();
    if (finisher && hydra) this.feelHydraFinisher(finisher, hydra, hydraScene);
    const asked = flowState === 'playing' || flowState === 'paused' ? this.simulation.world.peekFinisherPrompt() : null;
    if (flowState !== 'paused') {
      const shot = hydraScene?.shot;
      this.finisherZoom.step(shot ? { active: true, x: shot[0], y: shot[1] } : { active: false, x: 0, y: 0 }, delta);
    }
    this.applyCamera();
    this.finisherScreen.update(this.cameras.main.zoom, flowState === 'paused' ? 0 : delta);
    this.finisherLayer.update(asked, finisher, this.inputManager.device, delta, flowState === 'paused', this.buttonView(player !== null && ridesHydra(player)));

    if (this.simulation.world.consumeHydraDefeatNotice()) {
      this.hydraVictoryTimer = 4.0;
    }
    // said once the camera is back from the last blow
    if (this.hydraVictoryTimer > 0 && player?.grabPhase !== 'hydra') {
      this.hydraVictoryTimer = Math.max(0, this.hydraVictoryTimer - delta / 1000);
      this.hydraVictoryBannerText?.setAlpha(Math.min(1, this.hydraVictoryTimer * 1.5));
    } else {
      this.hydraVictoryBannerText?.setAlpha(0);
    }

    if (this.bg) {
      this.bg.tilePositionX = this.cameras.main.scrollX * (CONFIG.map.level1.camera.parallaxFactor ?? 0.25);
    }

    const isPlayerAlive = Boolean(player && !player.isDead);
    const world = this.simulation.world;
    const strike = world.peekStrike();
    this.tossChain.update(player ?? null, (id) => world.peekEntity(id), this.playerView?.frameKey ?? '', world.frame, strike !== null);
    const harpoonUp = this.harpoonUp.update(player ?? null, strike, world.peekTargets(), this.playerView?.frameKey ?? '');
    this.playerView?.updateWeapon(isPlayerAlive ? caster : null, strike, this.tossChain.bladesOut, harpoonUp, hydraScene?.bladesOff);
    this.playerView?.updateGroundFires(this.simulation.world.peekGroundFires());
    this.updateTargets(player);
    this.updateOrbs(player);
    this.updateArrows();
    this.updateArenaBarriers();
    this.updateSeals();
    if (world.consumeMagicDenied()) {
      this.altarLayer.deny();
      this.soundManager.playWorld([{ sound: 'magicDenied', x: player?.x }]);
    }
    this.altarLayer.update(altar, CONFIG.map.level1.groundY, world.frame, flowState === 'playing' ? delta : 0, this.inputManager.device, player !== null && isCastingMagic(player));
    this.updateMagic(caster);
    this.updateChests(player);
    this.updateCheckpoints();
    this.updateSounds(player, caster?.magicPhase ?? 'none', reset);

    // Banner de punto de control alcanzado
    const chkNotice = this.simulation.world.consumeCheckpointNotice();
    if (chkNotice) {
      this.checkpointBannerTimer = 2.0;
      this.checkpointBannerText?.setText('PUNTO DE CONTROL ALCANZADO');
    }
    if (this.checkpointBannerTimer > 0) {
      this.checkpointBannerTimer = Math.max(0, this.checkpointBannerTimer - delta / 1000);
      const alpha = Math.min(1.0, this.checkpointBannerTimer);
      this.checkpointBannerText?.setAlpha(alpha);
    } else {
      this.checkpointBannerText?.setAlpha(0);
    }
    // `import.meta.env.DEV` is statically false in a production build, so the
    // overlay module is dropped from the shipped bundle.
    if (import.meta.env.DEV && player) {
      updateScaleReference(player.x, player.y, player.facing);
    }
    this.debugText?.setVisible(menuView === null);
    if (this.debugText) {
      const grd = player && player.guardPhase !== 'none' ? ` grd=${player.guardPhase}:${player.guardTicks}${player.parryActive ? '(P)' : ''}` : '';
      const hpInfo = player ? ` hp=${player.hp}` : '';
      const hurtInfo = player && player.hurtInvulTicks > 0 ? ` hurtInv=${player.hurtInvulTicks}` : '';
      const deadInfo = player && player.isDead ? ' [DEAD]' : '';
      const nextText = `tick ${this.simulation.world.frame} x=${player ? player.x.toFixed(1) : '-'}${hpInfo}${hurtInfo}${deadInfo}${grd}`;
      if (nextText !== this.lastDebugText) {
        this.lastDebugText = nextText;
        this.debugText.setText(nextText);
      }
    }
  }

  /** What each blow of her finisher shakes, spills and sounds like. */
  private feelHydraFinisher(event: NonNullable<FinisherEvent>, hydra: Readonly<EntityState>, stage: Readonly<HydraStage> | null): void {
    const { x } = hydra;
    const wound = stage?.blades[0] ?? { x, y: hydra.y - CONFIG.enemy.hydra.finisher.ridePx };
    const nail = stage?.blades[1] ?? wound;
    const { feel } = CONFIG.presentation.finisher;
    const { white, whiteMs, shakeMs, shake } = event === 'right' ? feel.right : event === 'pull' || event === 'leap' ? feel.pull : event === 'wrench' || event === 'call' ? feel.last : feel.blow;
    if (event !== 'fail') {
      if (white > 0) this.finisherScreen.flash(white, whiteMs);
      if (shakeMs > 0) this.shakeCamera(shakeMs, shake, true);
    }
    switch (event) {
      case 'right':
        // the answer is heard as steel, whatever comes next
        this.soundManager.playBlows([{ blow: 'counter', material: 'steel', x, y: wound.y }]);
        return;
      case 'leap':
        for (const dx of [-10, 6]) this.vfxLayer.emitDust((stage?.kratos?.x ?? x) + dx, stage?.kratos?.y ?? wound.y);
        this.soundManager.playBlows([{ blow: 'stab', material: 'flesh', x, y: wound.y }]);
        return;
      case 'pull':
        // the blade gives a little, or the chain goes taut
        this.vfxLayer.emitBloodBurst(wound.x, wound.y, 7);
        if (stage?.chain) this.vfxLayer.emitDust(stage.chain.from[0] - 6, CONFIG.map.level1.groundY);
        this.soundManager.playBlows([{ blow: stage?.chain ? 'counter' : 'stab', material: stage?.chain ? 'steel' : 'flesh', x, y: wound.y }]);
        return;
      case 'plunge':
      case 'wrench':
        this.vfxLayer.emitBloodGeyser(wound.x, wound.y, 1, event === 'wrench' ? 44 : 20);
        this.vfxLayer.emitBloodBurst(wound.x, wound.y, event === 'wrench' ? 34 : 14);
        this.soundManager.playBlows([{ blow: 'stab', material: 'flesh', x, y: wound.y }]);
        if (event === 'wrench') this.soundManager.playWorld([{ sound: 'hydraRoar', x }]);
        return;
      case 'heave':
        // her jaw on the deck
        for (const dx of [-44, -20, 8]) this.vfxLayer.emitDust(x + dx, hydra.y);
        this.vfxLayer.emitBloodBurst(wound.x, wound.y, 10);
        this.soundManager.playWorld([{ sound: 'hydraSlam', x }]);
        return;
      case 'nail':
        this.vfxLayer.emitCombatSparks(nail.x, nail.y, 14, true);
        this.soundManager.playBlows([{ blow: 'counter', material: 'steel', x: nail.x, y: nail.y }]);
        return;
      case 'call':
        this.vfxLayer.emitCombatSparks(wound.x, wound.y, 40, true);
        this.vfxLayer.emitBloodBurst(wound.x, wound.y, 24);
        for (const dx of [-60, -30, 0, 30]) this.vfxLayer.emitDust(x + dx, CONFIG.map.level1.groundY);
        this.soundManager.playWorld([{ sound: 'hydraRoar', x }]);
        this.soundManager.playWorld([{ sound: 'magicThunder', x }]);
        return;
      case 'fail':
        this.shakeCamera(220, 0.014, true);
        this.soundManager.playWorld([{ sound: 'hydraRoar', x }]);
    }
  }

  /** Every shake of the camera goes through here: Opciones softens it or takes it away. */
  private shakeCamera(ms: number, intensity: number, force = false): void {
    if (this.settings.shake > 0) this.cameras.main.shake(ms, intensity * this.settings.shake, force);
  }

  private applySettings(): void {
    this.settings = applied(this.menuFlow.settings);
    this.soundManager.setVolumes(this.settings);
    setFlashScale(this.settings.flash);
    this.onSettings(this.settings);
  }

  /** Moves the menu, if there is one, with the controls it takes from the game. */
  private updateMenus(delta: number): void {
    const open = this.menuFlow.open;
    const events: MenuEvent[] = this.menuFlow.update(delta, {
      held: open ? this.inputManager.pollMenu() : new Set(),
      tap: open ? this.menuTap : undefined,
      touch: this.inputManager.device === 'touch',
      wake: this.inputManager.consumeWake(),
    });
    this.menuTap = undefined;
    for (const event of events) {
      if (event.type !== 'sound') continue;
      if (event.cue === 'thunder') this.soundManager.unlock(); // the storm wakes with the first gesture
      this.soundManager.playWorld([{ sound: MENU_SOUND[event.cue] }]);
    }
    if (events.some((event) => event.type === 'setting')) {
      saveSettings(this.menuFlow.settings);
      this.applySettings();
    }
  }

  /** What is heard of what has changed since the last frame; the blows and what the simulation notifies go apart. */
  private updateSounds(player: Readonly<EntityState> | null, magicPhase: EntityState['magicPhase'], reset: boolean): void {
    const { world } = this.simulation;
    const flow = this.menuFlow.open && world.getFlowState() !== 'title' ? 'paused' : world.getFlowState();
    this.soundManager.playWorld(this.worldCues.update({
      tick: world.frame,
      flow,
      reset,
      player,
      magicPhase,
      playerFrame: this.playerView?.frameKey ?? '',
      strike: world.peekStrike()?.id ?? null,
      targets: world.peekTargets(),
      frameOf: (id) => this.enemyViews.get(id)?.frameKey,
      arrows: world.peekArrows(),
      orbs: world.peekOrbs(),
      collected: world.peekOrbsCollected(),
      chests: world.peekChests(),
      altar: world.peekAltar(),
      seals: world.peekSeals(),
      groundY: CONFIG.map.level1.groundY,
      centerX: this.cameras.main.scrollX + CONFIG.internal.width / 2,
    }));
    this.soundManager.holdWorld(this.worldCues.held);

    // the storm answers its own lightning, from afar: each one takes a little more or less to arrive
    const lightning = this.vfxLayer.isLightningActive();
    if (lightning && !this.prevLightning && !this.menuFlow.open) {
      this.soundManager.playWorld([{ sound: 'stormThunder', delay: 0.4 + ((world.frame * 7) % 10) * 0.07 }]);
    }
    this.prevLightning = lightning;
  }

  private updateTargets(player: Readonly<EntityState> | null): void {
    const targets = this.simulation.world.peekTargets();
    const halfW = CONFIG.combat.target.halfWidth;
    const halfH = CONFIG.combat.target.halfHeight;
    const enemy = CONFIG.presentation.enemyPlaceholder;

    for (const [id, view] of this.enemyViews.entries()) {
      if (!targets.some((t) => t.id === id)) {
        view.destroy();
        this.enemyViews.delete(id);
      }
    }
    for (const [id, rect] of this.targetRects.entries()) {
      if (!targets.some((t) => t.id === id)) {
        rect.destroy();
        this.targetRects.delete(id);
      }
    }

    // Every target is a placeholder box the size of its hit area until its art
    // is drawn; legionnaires use EnemyView with their 27 approved frames and
    // archers ArcherView with theirs.
    for (const target of targets) {
      if (target.kind === 'legionnaire' || target.kind === 'archer') {
        const oldRect = this.targetRects.get(target.id);
        if (oldRect) {
          oldRect.destroy();
          this.targetRects.delete(target.id);
        }
        let view = this.enemyViews.get(target.id);
        if (!view) {
          view = target.kind === 'archer' ? new ArcherView(this) : new EnemyView(this, target.x, target.y);
          this.enemyViews.set(target.id, view);
        }
        view.update(target, player, this.simulation.world.frame);
        continue;
      }

      // drawn by `HydraLayer`
      if (target.kind === 'hydra') continue;
      let rect = this.targetRects.get(target.id);
      if (!rect) {
        rect = this.add.rectangle(0, 0, halfW * 2, halfH * 2, CONFIG.presentation.targetColor);
        rect.setOrigin(0.5, 0.5).setDepth(1);
        this.targetRects.set(target.id, rect);
      }
      const shakeX = target.hitstunTicks > 0 && target.hitstunTicks % 2 === 1 ? 1 : 0;
      rect.setVisible(true).setPosition(target.x + shakeX, target.y - halfH);

      const telegraphing = ['windup', 'aim'].includes(target.aiState);
      let color: number = CONFIG.presentation.targetColor;
      if (telegraphing) color = enemy.telegraphColor;
      if (target.hitstunTicks > 0) {
        color = player && player.magicPhase === 'active' ? 0x67e8f9 : CONFIG.presentation.targetHitColor;
      }
      rect.setFillStyle(color);
      rect.setAlpha(target.aiState === 'death' ? enemy.deadAlpha : 1);
    }
  }

  /**
   * The single place that sets the camera scroll each frame: horizontal
   * scroll from the simulation (level1 only), no vertical offset (CAM-01),
   * except in the finisher of the Hydra, that closes in on the two of them.
   */
  private applyCamera(): void {
    const scrollX = this.simulation.world.currentMap ? this.simulation.world.cameraScrollX : 0;
    const { zoom, scrollX: x, scrollY: y } = this.finisherZoom.camera(scrollX);
    this.cameras.main.setZoom(zoom).setScroll(zoom === 1 ? scrollX : x, zoom === 1 ? 0 : y);
  }

  /** What the camera shows, for whatever has to stay on screen as it closes in. */
  private buttonView(rides: boolean): ButtonView {
    const { zoom, scrollX, scrollY } = this.cameras.main;
    const { width, height } = CONFIG.internal;
    const [x, y] = [scrollX + width / 2, scrollY + height / 2];
    return { left: x - width / 2 / zoom, right: x + width / 2 / zoom, top: y - height / 2 / zoom, bottom: y + height / 2 / zoom, zoom, rides };
  }

  private redrawPlatforms(): void {
    if (this.simulation.world.currentMap) {
      this.cameras.main.setBounds(0, 0, CONFIG.map.level1.width, CONFIG.map.level1.height);
    } else {
      this.cameras.main.setBounds(0, 0, CONFIG.internal.width, CONFIG.internal.height);
      this.cameras.main.scrollX = 0;
    }
    for (const rect of this.platformRects) {
      rect.destroy();
    }
    this.platformRects = [];
    for (const view of this.enemyViews.values()) {
      view.destroy();
    }
    this.enemyViews.clear();
    for (const rect of this.targetRects.values()) {
      rect.destroy();
    }
    this.targetRects.clear();
    for (const rect of this.arrowViews.values()) {
      rect.destroy();
    }
    this.arrowViews.clear();
    for (const gfx of this.chestGfx.values()) {
      gfx.body.destroy();
      gfx.prompt.destroy();
      gfx.eyeOuter?.destroy();
      gfx.eyeCore?.destroy();
      gfx.eyeHighlight?.destroy();
    }
    this.chestGfx.clear();
    this.checkpointBannerTimer = 0;
    this.checkpointBannerText?.setAlpha(0);
    if (this.checkpointGraphics) {
      this.checkpointGraphics.clear();
    }
    if (this.barrierGraphics) {
      this.barrierGraphics.clear();
    }
    this.magicLayer?.clear();
    const {
      platformColor,
      platformHighlightColor,
      platformEdgeColor,
      platformThickness,
    } = CONFIG.presentation;
    for (const platform of this.simulation.world.surfacePlatforms) {
      const width = platform.x2 - platform.x1;
      this.platformRects.push(
        this.add
          .rectangle(
            platform.x1,
            platform.yTop,
            width,
            platformThickness,
            platformColor,
          )
          .setOrigin(0, 0)
          .setDepth(-2),
      );
      this.platformRects.push(
        this.add
          .rectangle(
            platform.x1,
            platform.yTop,
            width,
            1,
            platformHighlightColor,
          )
          .setOrigin(0, 0)
          .setDepth(-2),
      );
      this.platformRects.push(
        this.add
          .rectangle(
            platform.x1,
            platform.yTop + platformThickness - 1,
            width,
            1,
            platformEdgeColor,
          )
          .setOrigin(0, 0)
          .setDepth(-2),
      );
      for (let seamX = platform.x1 + 32; seamX < platform.x2; seamX += 32) {
        this.platformRects.push(
          this.add
            .rectangle(
              seamX,
              platform.yTop,
              1,
              platformThickness,
              platformEdgeColor,
            )
            .setOrigin(0, 0)
            .setDepth(-2),
        );
      }
    }

    if (this.simulation.world.currentMap) {
      const g = this.add.graphics().setDepth(-2);
      this.platformRects.push(g);

      // 1. Cajas de pertrechos de Popa (x: 200..290, y: 226..262)
      g.fillStyle(0x4a3219, 1.0);
      g.fillRect(200, 226, 90, 36);
      g.lineStyle(1, 0x2e1f0e, 1.0);
      g.strokeRect(200, 226, 90, 36);
      // Tablas y tablones verticales/horizontales
      g.lineBetween(245, 226, 245, 262);
      g.lineBetween(200, 244, 290, 244);
      // Sogas / cinchas en aspa (X)
      g.lineStyle(1, 0x8c6d46, 0.8);
      g.lineBetween(204, 228, 241, 260);
      g.lineBetween(241, 228, 204, 260);
      g.lineBetween(249, 228, 286, 260);
      g.lineBetween(286, 228, 249, 260);
      // Refuerzos de esquinas
      g.fillStyle(0x734d26, 1.0);
      g.fillRect(200, 226, 4, 4);
      g.fillRect(286, 226, 4, 4);
      g.fillRect(200, 258, 4, 4);
      g.fillRect(286, 258, 4, 4);

      // 2. Mástil y vigas de Proa (centro en x=1170)
      // Mástil vertical de pino (x=1163..1177, y=110..262)
      g.fillStyle(0x3e2b14, 1.0);
      g.fillRect(1163, 110, 14, 152);
      g.fillStyle(0x614420, 1.0);
      g.fillRect(1165, 110, 3, 152); // Brillo/hilera de luz
      g.fillStyle(0x2a1c0c, 1.0);
      g.fillRect(1175, 110, 2, 152); // Sombra lateral
      // Abrazaderas de bronce en el mástil
      g.fillStyle(0x8c673a, 1.0);
      g.fillRect(1162, 134, 16, 4);
      g.fillRect(1162, 196, 16, 4);
      g.fillRect(1162, 256, 16, 6);

      // Puntales diagonales de la viga inferior (y=200, x=1040..1180)
      g.lineStyle(2, 0x3e2b14, 1.0);
      g.lineBetween(1163, 230, 1080, 204);
      g.lineBetween(1177, 230, 1150, 204);

      // Barandilla del nido de cuervos (y=138, x=1100..1240)
      g.lineStyle(1, 0x614420, 1.0);
      g.lineBetween(1100, 126, 1240, 126); // pasamanos superior
      for (let bx = 1104; bx <= 1236; bx += 12) {
        g.lineBetween(bx, 126, bx, 138); // balaustres
      }

      // Jarcias / cabos tensores hacia la cubierta
      g.lineStyle(1, 0x221a10, 0.6);
      g.lineBetween(1163, 120, 1000, 262);
      g.lineBetween(1163, 120, 1030, 262);
      g.lineBetween(1177, 120, 1280, 262);
      g.lineBetween(1177, 120, 1300, 262);

      // 3. Castillo elevado de Proa (x=1310..1440, y=218..262)
      g.fillStyle(0x3e2b14, 1.0);
      g.fillRect(1310, 218, 130, 44);
      // Entablado horizontal del mamparo de proa
      g.lineStyle(1, 0x2a1c0c, 1.0);
      for (let py = 226; py <= 258; py += 8) {
        g.lineBetween(1310, py, 1440, py);
      }
      // Rampa / puntal angular en el mamparo
      g.lineStyle(2, 0x5c401f, 1.0);
      g.lineBetween(1310, 262, 1310, 218);
      // Barandilla de proa
      g.lineStyle(1, 0x8c673a, 1.0);
      g.lineBetween(1310, 210, 1440, 210);
      for (let rx = 1320; rx < 1440; rx += 16) {
        g.lineBetween(rx, 210, rx, 218);
      }
    }

    this.renderedScenario = this.simulation.world.scenarioName;
  }

  /** The orbs, the glint they leave on Kratos and the sound of the ones that got to him. */
  private updateOrbs(player: Readonly<EntityState> | null): void {
    const { world } = this.simulation;
    this.orbLayer.update(world.peekOrbs(), world.peekOrbsCollected(), player, this.cameras.main.scrollX, world.frame);
  }

  private updateArrows(): void {
    const simArrows = this.simulation.world.peekArrows();
    // one that has just ended on Kratos is still shown there, for that tick
    const shown = simArrows.filter((a) => a.active || a.touched);
    const shownIds = new Set(shown.map((a) => a.id));

    const { frame } = this.simulation.world;
    for (const [id, view] of this.arrowViews.entries()) {
      if (!shownIds.has(id) && !view.fade(frame)) {
        view.destroy();
        this.arrowViews.delete(id);
      }
    }

    for (const arrow of shown) {
      let view = this.arrowViews.get(arrow.id);
      if (!view) {
        view = new ArrowView(this);
        this.arrowViews.set(arrow.id, view);
      }
      view.update(arrow, frame);
    }
  }

  /** The seals of the horde blocks (D-63). */
  private updateSeals(): void {
    const { world } = this.simulation;
    const seals = world.peekSeals();
    this.sealLayer.update(seals, world.frame);
    this.sealLayer.prepare(seals, world.cameraScrollX + CONFIG.internal.width / 2);
    for (const { kind, x, y } of world.consumeSealStrikes()) {
      const body = kind === 'body';
      this.vfxLayer?.emitCombatSparks(x, y, body ? 16 : 8, true);
      if (body) this.shakeCamera(140, 0.006);
    }
  }

  /** The barriers of an arena without seals (the `arena` scenario). */
  private updateArenaBarriers(): void {
    const { world } = this.simulation;
    const arena = world.peekSeals().length > 0 ? null : world.peekArena();
    if (!arena || arena.alpha <= 0) {
      if (this.barrierGraphics) {
        this.barrierGraphics.clear();
        this.barrierGraphics.setVisible(false);
      }
      return;
    }

    if (!this.barrierGraphics) {
      this.barrierGraphics = this.add.graphics().setDepth(4);
    }

    this.barrierGraphics.clear();
    this.barrierGraphics.setVisible(true);

    const { minX, maxX, alpha } = arena;
    const groundY = 220; // desde y=0 hasta la plataforma en y=220
    const width = CONFIG.combat.arena.barrierWidth;
    const color = CONFIG.combat.arena.barrierColor;
    const glowColor = CONFIG.combat.arena.barrierGlowColor;

    // Sutil oscilación ígnea / pulsación de niebla mágica
    const pulse = 0.9 + 0.1 * Math.sin(this.simulation.world.frame * 0.25);
    const effAlpha = alpha * pulse;

    const drawBarrierPillar = (x: number) => {
      // 1. Halo difuso exterior (niebla de sangre de Ares)
      this.barrierGraphics!.fillStyle(glowColor, effAlpha * 0.3);
      this.barrierGraphics!.fillRect(x - width * 1.5, 0, width * 3, groundY);

      // 2. Columna mágica intermedia
      this.barrierGraphics!.fillStyle(glowColor, effAlpha * 0.55);
      this.barrierGraphics!.fillRect(x - width, 0, width * 2, groundY);

      // 3. Núcleo denso de la barrera
      this.barrierGraphics!.fillStyle(color, effAlpha * 0.85);
      this.barrierGraphics!.fillRect(x - width / 2, 0, width, groundY);

      // 4. Filamento ígneo incandescente central
      this.barrierGraphics!.fillStyle(0xfff0f0, effAlpha * 0.95);
      this.barrierGraphics!.fillRect(x - 1, 0, 2, groundY);
    };

    drawBarrierPillar(minX);
    drawBarrierPillar(maxX);
  }

  private updateMagic(player: Readonly<EntityState> | null): void {
    const { world } = this.simulation;
    const reached = this.magicLayer.update(player, this.findEntity, world.frame);
    if (reached > 0) {
      this.soundManager.playWorld([{ sound: 'magicCrackle', x: player?.x }]);
      const { ms, px } = CONFIG.vfx.magicWave.reachShake;
      this.shakeCamera(ms, px / CONFIG.internal.width);
    }
  }

  private updateChests(player: Readonly<EntityState> | null): void {
    const simChests = this.simulation.world.peekChests();
    const activeIds = new Set(simChests.map((c) => c.id));

    // Destruir cofres que ya no existan en la simulación
    for (const [id, gfx] of this.chestGfx.entries()) {
      if (!activeIds.has(id)) {
        gfx.body.destroy();
        gfx.prompt.destroy();
        gfx.eyeOuter?.destroy();
        gfx.eyeCore?.destroy();
        gfx.eyeHighlight?.destroy();
        this.chestGfx.delete(id);
      }
    }

    const {
      width,
      height,
      stoneColor,
      stoneHighlightColor,
      stoneShadowColor,
      bronzeColor,
      bronzeHighlightColor,
      emeraldColor,
      emeraldGlowColor,
      sapphireColor,
      sapphireGlowColor,
      redOrbsColor,
      redOrbsGlowColor,
      depth,
    } = CONFIG.presentation.chest;

    const interactionRadius = CONFIG.economy.chests.interactionRadius;
    const verticalTolerance = CONFIG.economy.chests.verticalTolerance;

    for (let i = 0; i < simChests.length; i += 1) {
      const chest = simChests[i];
      let gfx = this.chestGfx.get(chest.id);
      const isFeather = chest.type === 'phoenix_feather';
      const isRedOrbs = chest.type === 'red_orbs';
      const gemColor = isFeather
        ? sapphireColor
        : isRedOrbs
          ? redOrbsColor
          : emeraldColor;
      const gemGlow = isFeather
        ? sapphireGlowColor
        : isRedOrbs
          ? redOrbsGlowColor
          : emeraldGlowColor;
      const hlColor = isFeather ? 0xe0f2fe : isRedOrbs ? 0xfecaca : 0xdcfce7;
      const magnetSpeed = isFeather ? CONFIG.economy.chests.featherMagnetSpeed : CONFIG.economy.chests.eyeMagnetSpeed;

      if (!gfx) {
        const body = this.add.graphics().setDepth(depth);
        const prompt = this.add
          .text(chest.x, chest.y - height - 8, '', {
            fontFamily: 'monospace',
            fontSize: '7px',
            color: '#fef08a',
          })
          .setOrigin(0.5, 1.0)
          .setDepth(depth + 10)
          .setShadow(1, 1, '#000000', 1)
          .setVisible(false);

        gfx = { body, prompt };
        this.chestGfx.set(chest.id, gfx);
      }

      // Comprobar proximidad para mostrar el aviso con el botón de interactuar (R2)
      const inRange = Boolean(
        player &&
          !player.isDead &&
          Math.abs(player.x - chest.x) <= interactionRadius &&
          Math.abs(player.y - chest.y) <= verticalTolerance,
      );
      gfx.prompt.setVisible(chest.state === 'closed' && inRange).setText(`MANTÉN [${buttonLabel('r2', this.inputManager.device)}]`);

      const g = gfx.body;
      g.clear();

      const cx = chest.x;
      const cy = chest.y; // cota de plataforma
      const halfW = width / 2; // 12
      const xLeft = cx - halfW;
      const yBottom = cy;
      const yBodyTop = cy - 12;

      // 1. Cuerpo de piedra cincelada griega (xLeft, yBodyTop, 24, 12)
      g.fillStyle(stoneColor, 1.0);
      g.fillRect(xLeft, yBodyTop, width, 12);

      // Sombra inferior y bisel derecho
      g.fillStyle(stoneShadowColor, 1.0);
      g.fillRect(xLeft, yBottom - 2, width, 2);
      g.fillRect(xLeft + width - 2, yBodyTop, 2, 12);

      // Resalte de luz izquierdo
      g.fillStyle(stoneHighlightColor, 1.0);
      g.fillRect(xLeft, yBodyTop, 2, 12);

      // Moldura ornamental de bronce
      g.fillStyle(bronzeColor, 1.0);
      g.fillRect(xLeft + 2, yBodyTop + 5, width - 4, 2);
      g.fillStyle(bronzeHighlightColor, 1.0);
      g.fillRect(xLeft + 2, yBodyTop + 5, width - 4, 1);

      // Placa central de bronce con emblema
      g.fillStyle(bronzeHighlightColor, 1.0);
      g.fillRect(cx - 3, yBodyTop + 3, 6, 6);
      g.fillStyle(bronzeColor, 1.0);
      g.strokeRect(cx - 3, yBodyTop + 3, 6, 6);

      // Emblema místico central (ojo esmeralda o pluma zafiro con pulsación)
      const pulse = 0.75 + 0.25 * Math.sin(this.simulation.world.frame * 0.2);
      g.fillStyle(gemColor, pulse);
      g.fillRect(cx - 2, yBodyTop + 4, 4, 4);
      g.fillStyle(gemGlow, 1.0);
      g.fillRect(cx - 1, yBodyTop + 5, 2, 2);

      // 2. Tapa del cofre y animación de apertura
      if (chest.state === 'closed') {
        const yLidTop = yBodyTop - 6;
        g.fillStyle(stoneHighlightColor, 1.0);
        g.fillRect(xLeft - 1, yLidTop, width + 2, 6);
        g.fillStyle(bronzeColor, 1.0);
        g.fillRect(xLeft + 2, yLidTop, 3, 6);
        g.fillRect(xLeft + width - 5, yLidTop, 3, 6);
        g.fillStyle(bronzeHighlightColor, 1.0);
        g.fillRect(xLeft + 2, yLidTop, 1, 6);
        g.fillRect(xLeft + width - 5, yLidTop, 1, 6);
        g.fillStyle(stoneShadowColor, 1.0);
        g.fillRect(xLeft - 1, yBodyTop - 1, width + 2, 1);
      } else if (chest.state === 'opening') {
        const progress = Math.min(1, chest.openProgressTicks / CONFIG.economy.chests.openDurationTicks);
        const lidLift = Math.round(progress * 8);
        const yLidTop = yBodyTop - 6 - lidLift;

        // Haz de luz brotando de la hendidura (esmeralda o zafiro)
        g.fillStyle(gemGlow, 0.45 * progress);
        g.fillRect(xLeft, yBodyTop - lidLift, width, lidLift);
        g.fillStyle(0xffffff, 0.75 * progress);
        g.fillRect(xLeft + 4, yBodyTop - Math.round(lidLift / 2), width - 8, 2);

        // Tapa levantándose
        g.fillStyle(stoneHighlightColor, 1.0);
        g.fillRect(xLeft - 1, yLidTop, width + 2, 5);
        g.fillStyle(bronzeColor, 1.0);
        g.fillRect(xLeft + 2, yLidTop, 3, 5);
        g.fillRect(xLeft + width - 5, yLidTop, 3, 5);
      } else {
        // 'open'
        // Cavidad interior oscura
        g.fillStyle(0x1c1917, 1.0);
        g.fillRect(xLeft + 2, yBodyTop, width - 4, 8);

        // Tapa abierta hacia atrás
        const yLidTop = yBodyTop - 10;
        g.fillStyle(stoneShadowColor, 1.0);
        g.fillRect(xLeft - 1, yLidTop, width + 2, 4);
        g.fillStyle(bronzeColor, 1.0);
        g.fillRect(xLeft + 2, yLidTop, 3, 4);
        g.fillRect(xLeft + width - 5, yLidTop, 3, 4);

        // Ítem místico (Ojo de Górgona o Pluma de Fénix) ascendente y atraído magnéticamente hacia Kratos
        if (!gfx.eyeOuter) {
          const eyeOuter = this.add.circle(cx, cy - 14, 5, gemColor, 0.5).setDepth(depth + 20);
          const eyeCore = this.add.circle(cx, cy - 14, 3, gemGlow, 0.95).setDepth(depth + 21);
          const eyeHighlight = this.add.circle(cx - 1, cy - 15, 1.2, hlColor, 1.0).setDepth(depth + 22);
          gfx.eyeOuter = eyeOuter;
          gfx.eyeCore = eyeCore;
          gfx.eyeHighlight = eyeHighlight;
          gfx.eyeX = cx;
          gfx.eyeY = cy - 14;
        }

        if (gfx.eyeOuter && gfx.eyeCore && gfx.eyeHighlight && gfx.eyeX !== undefined && gfx.eyeY !== undefined) {
          const targetX = player ? player.x : cx;
          const targetY = player ? player.y - 18 : cy - 30;
          const dx = targetX - gfx.eyeX;
          const dy = targetY - gfx.eyeY;
          const dist = Math.hypot(dx, dy);

          if (dist > 3) {
            const speed = magnetSpeed / 60;
            gfx.eyeX += (dx / dist) * Math.min(speed, dist);
            gfx.eyeY += (dy / dist) * Math.min(speed, dist);
            gfx.eyeOuter.setPosition(gfx.eyeX, gfx.eyeY);
            gfx.eyeCore.setPosition(gfx.eyeX, gfx.eyeY);
            gfx.eyeHighlight.setPosition(gfx.eyeX - 1, gfx.eyeY - 1);
          } else {
            // Absorbido en el torso de Kratos
            gfx.eyeOuter.setVisible(false);
            gfx.eyeCore.setVisible(false);
            gfx.eyeHighlight.setVisible(false);
          }
        }
      }
    }
  }

  private updateCheckpoints(): void {
    if (!this.checkpointGraphics) {
      return;
    }
    this.checkpointGraphics.clear();

    const checkpoints = this.simulation.world.peekCheckpoints();
    if (checkpoints.length === 0) {
      return;
    }

    const {
      pillarColor,
      glowColor,
      coreColor,
      baseRuneColor,
      baseRuneGlow,
    } = CONFIG.presentation.checkpoint;

    const pillarW = CONFIG.checkpoints.lightPillarWidth;
    const pillarH = CONFIG.checkpoints.lightPillarHeight;
    const time = this.simulation.world.frame * 0.08;

    for (let i = 0; i < checkpoints.length; i += 1) {
      const chk = checkpoints[i];
      const cx = chk.x;
      const cy = chk.y; // deck line

      const pulse = 0.8 + 0.2 * Math.sin(time + i * 2);
      const baseAlpha = chk.active ? 0.45 : 0.28;

      // 1. Runas concéntricas en la madera de la cubierta
      this.checkpointGraphics.fillStyle(baseRuneGlow, (baseAlpha + 0.1) * pulse);
      this.checkpointGraphics.fillEllipse(cx, cy, pillarW + 8, 8);

      this.checkpointGraphics.fillStyle(baseRuneColor, (baseAlpha + 0.25) * pulse);
      this.checkpointGraphics.fillEllipse(cx, cy, pillarW - 4, 5);

      this.checkpointGraphics.fillStyle(chk.active ? glowColor : 0x78350f, 0.8 * pulse);
      this.checkpointGraphics.fillEllipse(cx, cy, 8, 3);

      // 2. Columna vertical de luz sagrada
      const halfW = pillarW / 2;
      const xLeft = cx - halfW;
      const yTop = cy - pillarH;

      // Halo exterior
      this.checkpointGraphics.fillStyle(glowColor, 0.12 * pulse);
      this.checkpointGraphics.fillRect(xLeft - 4, yTop, pillarW + 8, pillarH);

      // Columna principal
      this.checkpointGraphics.fillStyle(pillarColor, (chk.active ? 0.28 : 0.18) * pulse);
      this.checkpointGraphics.fillRect(xLeft, yTop, pillarW, pillarH);

      // Filamento central incandescente
      this.checkpointGraphics.fillStyle(coreColor, (chk.active ? 0.45 : 0.25) * pulse);
      this.checkpointGraphics.fillRect(cx - 2, yTop, 4, pillarH);
    }
  }

  shutdown(): void {
    this.hudLayer?.destroy();
    for (const view of this.enemyViews.values()) {
      view.destroy();
    }
    this.enemyViews.clear();
    this.orbLayer?.destroy();
    this.sealLayer?.destroy();
    this.altarLayer?.destroy();
    for (const rect of this.arrowViews.values()) {
      rect.destroy();
    }
    this.arrowViews.clear();
    for (const gfx of this.chestGfx.values()) {
      gfx.body.destroy();
      gfx.prompt.destroy();
      gfx.eyeOuter?.destroy();
      gfx.eyeCore?.destroy();
      gfx.eyeHighlight?.destroy();
    }
    this.chestGfx.clear();
    this.checkpointBannerTimer = 0;
    this.checkpointBannerText?.setAlpha(0);
    if (this.checkpointGraphics) {
      this.checkpointGraphics.clear();
    }
    if (this.barrierGraphics) {
      this.barrierGraphics.destroy();
      this.barrierGraphics = null;
    }
    this.magicLayer?.destroy();
    this.checkpointBannerText?.destroy();
    this.checkpointBannerText = null;
    this.hydraVictoryBannerText?.destroy();
    this.hydraVictoryBannerText = null;
    this.checkpointGraphics?.destroy();
    this.checkpointGraphics = null;
  }
}
