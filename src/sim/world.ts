import { CONFIG, ROLL_ATTACK_BUFFER_TICKS } from '../config';
import { checksumOf } from './checksum';
import { stepHorizontal } from './movement';
import type { HordeBlock, Platform } from './scenarios';
import { cloneCheckpoints, cloneChests, cloneEntities, DEFAULT_SCENARIO, getScenario, archerAt, legionnaireAt } from './scenarios';
import type { CheckpointState, ChestState, CombatStats, EntityState, GameAction, GroundFireState, GameFlowState, OrbState, SealStrikeNotice, ArrowState, ContactNotice, Material, SavedPlayerData, WaveState, ArenaState, SimulationSnapshot } from './types';
import { PLAYER_ID, sortActions } from './types';
import { stepVertical, type VerticalParams } from './vertical';
import { burstOrbs, collectAllOrbs, orbsForNeed, stepOrbs, type OrbCounts } from './orbs';
import { type ArcherPlace, stepArcher, stepArrows } from './archer';
import { stepChests, collectGorgonEye, collectPhoenixFeather } from './chests';
import { capturePlayerData, respawnAtCheckpoint, stepCheckpoints } from './checkpoint';
import { type SpawnTraits, WaveManager } from './waves';
import { createAltar, enterAltarPhase, stepAltar, touchesAltar, type AltarPlace, type AltarState } from './altar';
import { ArenaManager, type ArenaSide } from './arena';
import { SEAL_MATERIAL, blockBySeal, type SealState } from './seal';
import { stepLandingPose } from './landingPose';
import { isRolling, startRoll, stepRoll } from './roll';
import { isCounterCommitted, isGuarding, startCounter, startGuard, stepGuard } from './guard';
import { stepLegionnaire } from './legionnaire';
import { holdBeforeHydra, type HydraBlow, risingHydra, stepHydra } from './hydra';
import { canFinishHydra, finisherPace, finisherPrompt, type FinisherEvent, type FinisherPrompt, startHydraFinisher, stepHydraFinisher } from './hydraFinisher';
import { bufferMagicExit, canStartMagic, isCastingMagic, leaveMagic, ownsMagic, stepMagic } from './magic';
import { startAirGrab } from './airGrab';
import { bufferGrabExit, bufferGrabInput, isGrabbing, isLastStab, leaveGrab, releaseVictims, startGrab, stepGrab, tossSide } from './grab';
import { tossCircle } from './tossSpin';
import { damageEnemy } from './damage';
import { STRIKES, branchStrike, carryIntoAscension, strikeHeightAt, chainStrike, materialAt, holdForNextBlow, stepGroundFires, strikeChainTicks, strikeGravityAt, queueChain, startStrike, stepStrike, strikeCancellable, strikeEvadable, strikeLanded, strikeLength, strikePhaseAt, stepAfterHim, strikeHasCut, strikeTakes, type HeldDirection, type StrikeId, type StrikeImpactNotice, type StrikeState } from './strike';
import { buildLevel1Map, computeCameraScrollX, floorMaterialAt, getSegmentAtX, type LevelMapData } from './map';

const TICK_DT = 1 / CONFIG.sim.tickRate;

const VERTICAL_PARAMS: VerticalParams = {
  gravity: CONFIG.player.vertical.gravity,
  jumpSpeed: CONFIG.player.vertical.jumpSpeed,
  airJumpSpeed: CONFIG.player.vertical.airJumpSpeed,
  maxFallSpeed: CONFIG.player.vertical.maxFallSpeed,
  coyoteTicks: Math.round(
    (CONFIG.player.vertical.coyoteMs * CONFIG.sim.tickRate) / 1000,
  ),
  jumpBufferTicks: Math.round(
    (CONFIG.player.vertical.jumpBufferMs * CONFIG.sim.tickRate) / 1000,
  ),
  maxJumps: CONFIG.player.vertical.maxJumps,
  groundY: CONFIG.map.level1.groundY,
  topY: CONFIG.player.vertical.topY,
};

/** Speed (px/s) from which a body in the air is a projectile, not somebody who falls. */
const THROWN_SPEED = 180;

/** Closest (px) the centre of an enemy gets to a limit on the ship. */
const BLOCK_BODY_MARGIN = 16;

export function orbMultiplierForImpactCount(impactCount: number): number {
  const { thresholds, multipliers } = CONFIG.combat.impactChain;
  let multiplierIndex = 0;
  for (let i = 0; i < thresholds.length; i += 1) {
    if (impactCount >= thresholds[i]) {
      multiplierIndex = i + 1;
    }
  }
  return multipliers[multiplierIndex];
}

/** A blow that landed this tick: the point of each body it touched, and how hard it hits. */
export interface StrikeHitNotice {
  bodies: { x: number; y: number }[];
  power: number;
  kind: 'light' | 'heavy' | 'air';
}

export class World {
  private tick = 0;
  private entities: EntityState[] = [];
  private targets: EntityState[] = [];
  private platforms: readonly Platform[] = [];
  private input: GameAction[] = [];
  private jumpHeld = false;
  private counterHeld = false;
  /** R1 pressed while a blow froze the world: it comes out as it thaws. */
  private counterQueued = false;
  /** Ticks left to an R1 pressed in the air to find the deck. */
  private counterQueuedTicks = 0;
  private dodgeHeld = new Set<GameAction>();
  private magicHeld = false;
  private grabHeld = false;
  private lightAttackHeld = false;
  /**
   * Triangle: held on the previous tick, and for how many ticks in a row.
   * The tap fires on the press for now; Ascension (hold triangle) will fire
   * once `heavyHeldTicks` passes a threshold and the tap will move to the
   * release.
   */
  private heavyAttackHeld = false;
  private heavyHeldTicks = 0;
  /** A ground attack pressed during a roll waits until the roll releases control. */
  private rollAttackBuffer: { button: 'light' | 'heavy'; ticks: number } | null = null;
  private landingAttackBuffer: { button: 'light' | 'heavy'; ticks: number } | null = null;
  /** A blow pressed while nothing could take it (see `rememberBlow`): it comes out as soon as Kratos is free. */
  private queuedBlow: { button: 'light' | 'heavy' | 'grab'; ticks: number; afterJump?: true } | null = null;
  /** Ticks left to a Circle pressed over a bouncing enemy: it catches him when the bounce brings him to Kratos' hand. */
  private bounceWait = 0;
  /** The last button pressed while a hit or a missed R1 holds Kratos: he answers it as soon as he is free. */
  private lockedPress: { action: GameAction; ticks: number } | null = null;
  /** Kratos' strike in progress (`null` when not striking). */
  private strike: StrikeState | null = null;
  /** Left/right held on this tick and for how many ticks in a row (a combo turns only on a steady hold). */
  private direction: HeldDirection = 0;
  private directionTicks = 0;
  /** Ticks the whole world stays frozen after a strike connects. */
  private hitstopTicks = 0;
  /** The last tick went by with the world stopped. */
  private stood = false;
  /** Current connected-hit chain and the ticks left before it resets. */
  private impactCount = 0;
  private impactResetTicks = 0;
  private playerLastHp = 100;
  private strikeHitNotice: StrikeHitNotice | null = null;
  /** What has landed on the seals of the fight since the view last asked. */
  private sealStrikes: SealStrikeNotice[] = [];
  /** Every blow that has landed since the view last asked, and on what: what it sounds like. */
  private contacts: ContactNotice[] = [];
  /** A jump pressed during a ground strike, remembered for a few ticks (it fires once the strike ends). */
  private jumpQueuedTicks = 0;
  /** A roll or magic pressed while the world is frozen or a finisher commits, remembered for a few ticks. */
  private escapeQueued: { action: GameAction; ticks: number } | null = null;
  /** A ground grab pressed during a strike's slash/hold/recall, fired once its chain window opens. */
  private grabQueuedTicks = 0;
  /** The strike that just ended, for a few ticks: a press then still carries the combo on. */
  private comboGrace: { state: StrikeState; ticks: number } | null = null;
  /** A strike's ground impact on the last tick (the view adds flash, dust and a shake). */
  private strikeImpactNotice: StrikeImpactNotice | null = null;
  /** Fire left burning on the ground by strikes (Plume), outliving them. */
  private groundFires: GroundFireState[] = [];
  private activeScenario: string = DEFAULT_SCENARIO;
  private targetPhysics = false;
  private orbs: OrbState[] = [];
  private orbIdCounter = 0;
  /** Orbs that reached Kratos since the scenario started, for the view (its flash and its sound fire when they rise). */
  private orbsCollected: OrbCounts = { red: 0, green: 0, blue: 0 };
  private arrows: ArrowState[] = [];
  private arrowIdCounter = 0;
  private chests: ChestState[] = [];
  private checkpoints: CheckpointState[] = [];
  private activeCheckpointId: string | null = null;
  private savedPlayerData: SavedPlayerData | null = null;
  private savedOpenedChestIds: Set<string> = new Set();
  private checkpointActivatedNotice: string | null = null;
  private waveManager: WaveManager | null = null;
  private waveEnemyIdCounter = 0;
  private arenaManager: ArenaManager | null = null;
  private mapData: LevelMapData | null = null;
  private cameraX = 0;
  /** The blocks of the level, with the arena of each one; `arenaManager` is the one that comes next or is being fought. */
  private blocks: readonly HordeBlock[] = [];
  private blockArenas: ArenaManager[] = [];
  private blockIndex = 0;
  /** The last block Kratos closed: where he comes back to. */
  private enteredBlock: number | null = null;
  private altarPlace: AltarPlace | null = null;
  private altar: AltarState | null = null;
  private magicDenied = false;
  /** Ticks left until the victory screen once every block is won. */
  private endTicks: number | null = null;
  /** The restart button already took him back: until it is let go it does not also restart the level. */
  private restartSpent = false;
  private hydraSlamImpactNotice = false;
  private hydraBlowNotice: HydraBlow | null = null;
  private finisherEvent: FinisherEvent = null;
  private hydraDefeatedNotice = false;
  /** The boss of the block is out: if Kratos dies now, the game starts over (`getActiveCheckpoint`). */
  private bossReached = false;
  private resetNotice = false;
  private flowState: GameFlowState = 'playing';
  private pauseHeld = false;
  private totalKills = 0;
  private combatPoints = 0;

  constructor() {
    this.loadScenario(DEFAULT_SCENARIO);
    // The game boots on the title screen; scenarios loaded later start playing.
    this.flowState = 'title';
  }

  get frame(): number {
    return this.tick;
  }

  get scenarioName(): string {
    return this.activeScenario;
  }

  get timeMs(): number {
    return (this.tick * 1000) / CONFIG.sim.tickRate;
  }

  get entityCount(): number {
    return this.entities.length;
  }

  get surfacePlatforms(): readonly Platform[] {
    return this.platforms;
  }

  getFlowState(): GameFlowState {
    return this.flowState;
  }

  setFlowState(state: GameFlowState): void {
    this.flowState = state;
  }

  triggerVictory(): void {
    const player = this.entities.find((entity) => entity.id === PLAYER_ID);
    if (player) collectAllOrbs(this.orbs, player, this.orbsCollected);
    this.orbs = [];
    this.flowState = 'victory';
  }

  getCombatStats(): CombatStats {
    const player = this.peekEntity(PLAYER_ID);
    const waveKills = this.waveManager ? this.waveManager.getState(this.targets).totalKills : 0;
    const kills = Math.max(this.totalKills, waveKills);
    const chestsOpened = this.chests.filter((c) => c.state === 'open').length;
    const redOrbs = player?.redOrbs ?? 0;
    let rank = 'GUERRERO ESPARTANO';
    if (kills >= 10 || redOrbs >= 100) rank = 'HÉROE DEL OLIMPO';
    if (kills >= 15) rank = 'DIOS DE LA GUERRA';
    return {
      totalKills: kills,
      redOrbs,
      points: this.combatPoints,
      chestsOpened,
      totalChests: this.chests.length,
      rank,
      impactCount: this.impactCount,
      orbMultiplier: orbMultiplierForImpactCount(this.impactCount),
    };
  }

  private registerImpacts(count = 1): void {
    if (count <= 0) return;
    this.impactCount += count;
    this.combatPoints += count * 10;
    this.impactResetTicks = CONFIG.combat.impactChain.resetTicks;
  }

  private resetImpactChain(): void {
    this.impactCount = 0;
    this.impactResetTicks = 0;
  }

  peekEntity(id: string): Readonly<EntityState> | undefined {
    return this.entities.find((candidate) => candidate.id === id);
  }

  peekTargets(): readonly Readonly<EntityState>[] {
    return this.targets;
  }

  peekOrbs(): readonly OrbState[] {
    return this.orbs;
  }

  peekOrbsCollected(): Readonly<OrbCounts> {
    return this.orbsCollected;
  }

  peekArrows(): readonly ArrowState[] {
    return this.arrows;
  }

  peekChests(): readonly ChestState[] {
    return this.chests;
  }

  collectGorgonEye(target?: EntityState): boolean {
    const p = target ?? this.peekEntity(PLAYER_ID);
    if (!p) return false;
    const ok = collectGorgonEye(p);
    if (this.activeCheckpointId) {
      this.savedPlayerData = capturePlayerData(p);
    }
    return ok;
  }

  collectPhoenixFeather(target?: EntityState): boolean {
    const p = target ?? this.peekEntity(PLAYER_ID);
    if (!p) return false;
    const ok = collectPhoenixFeather(p);
    if (this.activeCheckpointId) {
      this.savedPlayerData = capturePlayerData(p);
    }
    return ok;
  }

  /** `body`, a soldier swung or thrown by the Toss, crashes into `other`. Returns true when it kills him. */
  private hitWithBody(other: EntityState, body: EntityState, blow: 'stab' | 'toss'): boolean {
    const { collateralDamage, hitstop, shake } = CONFIG.player.grab;
    body.attackHits.push(other.id);
    this.contacts.push({ blow: 'body', material: materialAt(other, other.y - 14), x: other.x, y: other.y - 14 });
    const killed = damageEnemy(other, collateralDamage, CONFIG.enemy.legionnaire.knockdownTicks);
    this.registerImpacts(1);
    this.hitstopTicks = Math.max(this.hitstopTicks, hitstop[blow]);
    this.strikeHitNotice = { bodies: [{ x: other.x, y: other.y - 14 }], power: 20, kind: 'heavy' };
    this.strikeImpactNotice = {
      x: other.x,
      y: other.y,
      dust: [other.x - 8, other.x + 8],
      shake: { px: shake[blow].px, ticks: Math.round((shake[blow].ms * 60) / 1000) },
    };
    return killed;
  }

  /** The soldier Kratos swings round in the Toss hits everyone on the stretch he covered in this tick. */
  private sweepWithToss(player: EntityState): void {
    if (player.grabPhase !== 'throw') return;
    const { releaseTick, sweepReachPx, sweepVx, sweepVy } = CONFIG.player.grab.toss;
    const now = player.grabTicks <= releaseTick ? tossCircle(player.grabTicks) : null;
    const body = this.targets.find((t) => t.id === player.grabTargetId);
    if (!now || !body) return;
    const before = tossCircle(player.grabTicks - 1) ?? now;
    const side = tossSide(player);
    for (const other of this.targets) {
      if (!canBeBowledOver(other, body) || other.aiState === 'knockdown') continue;
      const dx = (other.x - player.x) * side;
      if (dx < Math.min(before.x, now.x) - sweepReachPx || dx > Math.max(before.x, now.x) + sweepReachPx) continue;
      if (Math.abs(other.y - player.y) > 28) continue;
      if (this.hitWithBody(other, body, 'stab')) continue;
      other.aiState = 'juggle';
      other.aiTicks = 0;
      other.grounded = false;
      other.vx = (other.x < player.x ? -1 : 1) * sweepVx;
      other.vy = sweepVy;
    }
  }

  spawnEnemy(kind: 'legionnaire' | 'archer', x: number, facing: -1 | 1 = -1, immediate = true): EntityState {
    const enemy = this.spawnWaveEnemy(kind, x, facing);
    if (immediate) {
      enemy.aiState = kind === 'archer' ? 'idle' : 'approach';
      enemy.vy = 0;
      enemy.grounded = true;
    }
    return enemy;
  }

  peekCheckpoints(): readonly CheckpointState[] {
    return this.checkpoints;
  }

  /** Where Kratos comes back to: the entrance of the last block he closed or, in a scenario without blocks, a checkpoint. */
  getActiveCheckpoint(): CheckpointState | undefined {
    // killed by the Hydra he loses the whole run (D-74)
    if (this.bossReached && this.peekEntity(PLAYER_ID)?.isDead) return undefined;
    if (this.enteredBlock !== null) {
      const { name, entryX } = this.blocks[this.enteredBlock];
      return { id: `block-${this.enteredBlock + 1}`, x: entryX, y: CONFIG.map.level1.groundY, name, active: true };
    }
    return this.checkpoints.find((c) => c.id === this.activeCheckpointId);
  }

  consumeCheckpointNotice(): string | null {
    const notice = this.checkpointActivatedNotice;
    this.checkpointActivatedNotice = null;
    return notice;
  }

  activateCheckpoint(id: string): boolean {
    const chk = this.checkpoints.find((c) => c.id === id);
    if (!chk) return false;
    chk.active = true;
    this.activeCheckpointId = id;
    const player = this.peekEntity(PLAYER_ID);
    if (player) {
      this.savedPlayerData = capturePlayerData(player);
    }
    for (const chest of this.chests) {
      if (chest.state === 'open') {
        this.savedOpenedChestIds.add(chest.id);
      }
    }
    this.checkpointActivatedNotice = chk.name;
    return true;
  }

  /** Takes Kratos back to `getActiveCheckpoint()`, dead or alive; `false`, and nothing changes, when there is none. */
  respawnAtCheckpoint(): boolean {
    const player = this.entities.find((e) => e.id === PLAYER_ID);
    const checkpoint = this.getActiveCheckpoint();
    if (!player || !checkpoint) {
      return false;
    }

    this.restartSpent = true;
    if (this.enteredBlock !== null) {
      this.restartBlock(this.enteredBlock, player, checkpoint);
      return true;
    }

    releaseVictims(this.targets);
    this.arrows = [];
    respawnAtCheckpoint(player, checkpoint, this.savedPlayerData);
    // he may come back from the middle of a blow (from the pause): nothing of it follows him
    this.dropBlow();

    // Restore opened chests state
    for (const chest of this.chests) {
      if (this.savedOpenedChestIds.has(chest.id)) {
        chest.state = 'open';
        chest.itemAbsorbed = true;
        chest.openProgressTicks = CONFIG.economy.chests.openDurationTicks;
      }
    }

    // Refocus camera if in map scenario
    if (this.mapData) {
      this.cameraX = computeCameraScrollX(
        player.x,
        this.cameraX,
        null,
        this.mapData.camera,
        Infinity,
      );
    }

    return true;
  }

  /** Ends Kratos' blow and forgets the presses that waited for it. */
  private dropBlow(): void {
    this.strike = null;
    this.comboGrace = null;
    this.rollAttackBuffer = null;
    this.landingAttackBuffer = null;
    this.queuedBlow = null;
    this.bounceWait = 0;
    this.jumpQueuedTicks = 0;
    this.escapeQueued = null;
    this.grabQueuedTicks = 0;
    this.hitstopTicks = 0;
  }

  /**
   * The block starts over with Kratos at its entrance: a new Kratos who only keeps his orbs and upgrades, so nothing
   * of the fight comes with him. The blocks before it stay open.
   */
  private restartBlock(index: number, player: EntityState, { x, y }: CheckpointState): void {
    // the red orbs are his for good, also the ones on their way (D-63); the others would only refill what starts full
    collectAllOrbs(this.orbs.filter((orb) => orb.type === 'red'), player, this.orbsCollected);
    const [fresh] = cloneEntities(getScenario(this.activeScenario).entities.filter(({ id }) => id === PLAYER_ID));
    const kratos = { ...fresh, ...capturePlayerData(player), x, y };
    this.clearFight();
    this.entities = [kratos];
    this.targets = [];
    this.playerLastHp = kratos.hp;
    this.bossReached = false;
    this.blockIndex = index;
    this.endTicks = null;
    this.arenaManager = this.blockArenas[index];
    this.arenaManager.reset();
    this.waveManager = null;
    // won again, the block only lights the altar if it still has something to give
    if (this.altarPlace && index < this.altarPlace.afterBlocks) this.altar = createAltar(this.altarPlace.x);
    if (this.mapData) this.cameraX = computeCameraScrollX(x, this.cameraX, null, this.mapData.camera, Infinity);
    this.resetNotice = true;
  }

  /** Forgets everything in progress: what is pressed, Kratos' blow, and what flies or burns. */
  private clearFight(): void {
    this.input = [];
    this.jumpHeld = false;
    this.counterHeld = false;
    this.counterQueued = false;
    this.dodgeHeld.clear();
    this.magicHeld = false;
    this.grabHeld = false;
    this.lightAttackHeld = false;
    this.heavyAttackHeld = false;
    this.heavyHeldTicks = 0;
    this.strikeImpactNotice = null;
    this.groundFires = [];
    this.dropBlow();
    this.direction = 0;
    this.directionTicks = 0;
    this.strikeHitNotice = null;
    this.magicDenied = false;
    this.sealStrikes = [];
    this.contacts = [];
    this.impactCount = 0;
    this.impactResetTicks = 0;
    this.orbs = [];
    this.arrows = [];
  }

  peekWave(): WaveState | null {
    return this.waveManager ? this.waveManager.getState(this.targets) : null;
  }

  peekArena(): ArenaState | null {
    return this.arenaManager ? this.arenaManager.getState() : null;
  }

  completeWaveEncounter(): void {
    if (this.waveManager) {
      this.waveManager.completeEncounter();
    }
  }

  /** The seals of every block, in order: always as many, whatever their phase. */
  peekSeals(): SealState[] {
    const seals: SealState[] = [];
    for (const arena of this.blockArenas) {
      for (const side of ['left', 'right'] as const) {
        const seal = arena.getSeal(side);
        if (seal) seals.push(seal);
      }
    }
    return seals;
  }

  /** The block comes next and Kratos has gone in: its seals close and its waves start. */
  private closeBlock(player: EntityState): void {
    const block = this.blocks[this.blockIndex];
    if (!block || !this.arenaManager || this.arenaManager.isActive() || player.x < block.triggerX) return;
    if (block.needsMagic && !ownsMagic(player)) return;
    this.arenaManager.activate();
    this.waveManager = new WaveManager(block.minX, block.encounters);
    this.enteredBlock = this.blockIndex;
  }

  /** Moves every seal one tick; once those of the block are gone, the next block takes its place, or the level ends. */
  private stepBlocks(waveState: WaveState | null): void {
    // An arrow still in the air can kill him after the last enemy falls: then the block is not won.
    if (this.peekEntity(PLAYER_ID)?.isDead) this.endTicks = null;
    if (this.endTicks !== null) {
      this.endTicks -= 1;
      if (this.endTicks <= 0) this.triggerVictory();
    }
    const fighting = this.arenaManager?.isActive() ?? false;
    const fight = fighting ? this.stepBoss(waveState) : waveState;
    for (const arena of this.blockArenas) arena.step(arena === this.arenaManager ? fight : null);
    if (fighting && !this.arenaManager?.isActive()) {
      this.blockIndex += 1;
      this.bossReached = false;
      if (this.blockIndex === this.blocks.length) this.endTicks = CONFIG.map.level1.endDelayTicks;
      this.arenaManager = this.blockArenas[this.blockIndex] ?? null;
      this.waveManager = null;
      const kratos = this.peekEntity(PLAYER_ID);
      if (this.altar && this.blockIndex === this.altarPlace?.afterBlocks && kratos && !ownsMagic(kratos)) {
        this.altar = enterAltarPhase(this.altar, 'lit');
      }
    }
  }

  /** The waves of a block with a boss are over: it comes, and the block goes on until it has fallen. */
  private stepBoss(waveState: WaveState | null): WaveState | null {
    const boss = this.blocks[this.blockIndex]?.boss;
    if (!boss || waveState?.phase !== 'complete') return waveState;
    const hydra = this.getHydra();
    if (hydra?.isDead && hydra.aiTicks >= boss.endTicks) return waveState;
    if (!hydra && waveState.phaseTicks >= boss.delayTicks) {
      const risen = risingHydra('hydra-boss', boss.x, CONFIG.map.level1.groundY);
      this.entities.push(risen);
      this.targets.push(risen);
      this.bossReached = true;
    }
    return { ...waveState, phase: 'cleared' };
  }

  /** The Circle prompt over the fallen Hydra, or the button her finisher asks for. */
  peekFinisherPrompt(): FinisherPrompt | null {
    return finisherPrompt(this.peekEntity(PLAYER_ID), this.getHydra());
  }

  /** Whether a blow held the world still on the last tick. */
  standsStill(): boolean {
    return this.stood;
  }

  /** How fast the game goes in the finisher of the Hydra. */
  finisherPace(): number {
    return this.flowState === 'playing' ? finisherPace(this.peekEntity(PLAYER_ID), this.getHydra()) : 1;
  }

  /** What went on in the finisher since the last call, for the view. */
  consumeFinisherEvent(): FinisherEvent {
    const event = this.finisherEvent;
    this.finisherEvent = null;
    return event;
  }

  /** The weight of each stab of the finisher, and of the head that throws him off. */
  private feelFinisher(event: FinisherEvent): void {
    if (!event) return;
    this.finisherEvent = event;
    if (event === 'fail' || event === 'right' || event === 'leap') return;
    const { hitstop, needOrbs, ridePx } = CONFIG.enemy.hydra.finisher;
    this.hitstopTicks = hitstop[event];
    if (event === 'pull') return;
    this.registerImpacts(1);
    const hydra = this.getHydra();
    if (event === 'wrench' && hydra) this.dropNeededOrbs(hydra.x, hydra.y - ridePx, 0, needOrbs);
  }

  /**
   * One tick of the altar. While it gives Kratos the magic it holds him, with everything else stopped but the orbs on
   * their way to him, and this returns `true`: the tick is over.
   */
  private holdAtAltar(pressed: readonly GameAction[]): boolean {
    const player = this.entities.find((entity) => entity.id === PLAYER_ID);
    if (!this.altar || !this.altarPlace || !player) return false;
    const { reachPx, drawPx, givingTicks, skipFromTick } = this.altarPlace;
    if (this.altar.phase === 'lit' && touchesAltar(this.altar, player, reachPx)) {
      this.altar = enterAltarPhase(this.altar, 'giving');
      this.dropBlow();
      Object.assign(player, { vx: 0, vy: 0, rollPhase: 'none', rollTicks: 0, guardPhase: 'none', guardTicks: 0, parryActive: false });
    } else {
      this.altar = stepAltar(this.altar);
    }
    if (this.altar.phase !== 'giving') return false;

    const { ticks, x } = this.altar;
    player.x += Math.max(-drawPx, Math.min(drawPx, x - player.x));
    stepOrbs(this.orbs, player, TICK_DT, this.orbsCollected);
    if (this.mapData) this.cameraX = computeCameraScrollX(player.x, this.cameraX, null, this.mapData.camera);
    if (ticks >= givingTicks || (ticks >= skipFromTick && pressed.length > 0)) {
      player.x = x;
      player.magicUnlocked = true;
      player.mp = player.maxMp;
      this.altar = enterAltarPhase(this.altar, 'spent');
    }
    this.tick += 1;
    return true;
  }

  /** Something of the fight lands on the seal of that side; `false` when it has none awake. */
  private hitSeal(side: ArenaSide, blow: StrikeId | 'body' | 'arrow', y: number): boolean {
    const arena = this.arenaManager;
    if (!arena?.isActive() || !arena.strikeSeal(side, y)) return false;
    const x = side === 'left' ? arena.getMinX() : arena.getMaxX();
    this.sealStrikes.push({ side, kind: blow === 'body' || blow === 'arrow' ? blow : 'blade', x, y });
    this.contacts.push({ blow, material: SEAL_MATERIAL, x, y });
    return true;
  }

  /** The blades strike a seal once per attack, however long they stay on it. */
  private strikeSeals(strike: StrikeState, player: EntityState): void {
    if (!this.arenaManager?.isActive()) return;
    for (const side of ['left', 'right'] as const) {
      const key = `seal:${side}`;
      if (strike.hits.includes(key)) continue;
      const y = strikeHeightAt(strike, player, side === 'left' ? this.arenaManager.getMinX() : this.arenaManager.getMaxX());
      if (y !== null && this.hitSeal(side, strike.id, y)) strike.hits.push(key);
    }
  }

  /**
   * `body` has been stopped at the limit of that side with `vx` of speed. One that was flying from a throw crashes into
   * the seal: it strikes it, hurts him, and he falls at its foot.
   */
  private crashIntoSeal(side: ArenaSide, body: EntityState, vx: number): void {
    const flying = body.aiState === 'juggle' || (body.thrownDead === true && !body.grounded);
    if (!flying || Math.abs(vx) < THROWN_SPEED) return;
    if (!this.hitSeal(side, 'body', body.y - CONFIG.combat.target.halfHeight) || body.isDead) return;
    // killed here, he goes on falling like one the throw killed
    body.thrownDead = damageEnemy(body, CONFIG.player.grab.sealCrashDamage, CONFIG.enemy.legionnaire.knockdownTicks);
  }

  /**
   * Whether there is an enemy in the air ahead for Circle. From the deck the chain goes up only for one Kratos has put
   * there (`juggle`: launched, thrown, or on the bounce of a slam), never for one who jumps, falls or is pushed.
   */
  private airborneAhead(player: Readonly<EntityState>): boolean {
    return this.targets.some((t) => {
      const ahead = (t.x - player.x) * player.facing;
      return t.id !== player.id && !t.isDead && t.drivenDown !== 'falling' && ahead >= -12 && ahead <= 110 &&
        (t.aiState === 'juggle' || (!player.grounded && !t.grounded));
    });
  }

  /** Whether the enemy he has just punched down is on the bounce under him, still out of reach of his hand. */
  private bouncesBelow(player: EntityState): boolean {
    const { reachPx, behindPx } = CONFIG.player.grab.air;
    return this.targets.some((t) => {
      const ahead = (t.x - player.x) * player.facing;
      return !t.isDead && t.drivenDown === 'bounced' && t.aiState === 'juggle' && t.y > player.y && ahead >= -behindPx && ahead <= reachPx;
    });
  }

  /** With his back to a seal there is no room for the soldier at arm's length: Kratos steps back until there is. */
  private makeRoomAtSeal(player: EntityState): void {
    const arena = this.arenaManager;
    const victim = this.targets.find((t) => t.id === player.grabTargetId);
    if (!arena?.isActive() || victim?.aiState !== 'grabbed') return;
    const right = victim.x > player.x;
    if (!arena.getSeal(right ? 'right' : 'left')) return;
    const limit = right ? arena.getMaxX() - BLOCK_BODY_MARGIN : arena.getMinX() + BLOCK_BODY_MARGIN;
    const over = right ? victim.x - limit : limit - victim.x;
    if (over > 0) player.x -= (right ? 1 : -1) * Math.min(over, CONFIG.player.grab.lungeStepPx);
  }

  /** Outside a fight, the seals that still stand keep a body from going through. */
  private holdAtSeals(body: EntityState, fromX: number, halfWidth: number): void {
    if (this.arenaManager?.isActive()) return;
    const wantedX = body.x;
    for (const seal of this.peekSeals()) body.x = blockBySeal(seal, fromX, body.x, halfWidth);
    if (body.x !== wantedX) body.vx = 0;
  }

  getHydra(): EntityState | undefined {
    return this.entities.find((e) => e.kind === 'hydra');
  }

  /** Her last blow that met Kratos. */
  consumeHydraBlow(): HydraBlow | null {
    const blow = this.hydraBlowNotice;
    this.hydraBlowNotice = null;
    return blow;
  }

  consumeHydraSlamNotice(): boolean {
    const val = this.hydraSlamImpactNotice;
    this.hydraSlamImpactNotice = false;
    return val;
  }

  /** Fire burning on the ground, read by the view. */
  peekGroundFires(): readonly GroundFireState[] {
    return this.groundFires;
  }

  /** Kratos' strike in progress, read by the view (`null` when not striking). */
  peekStrike(): Readonly<StrikeState> | null {
    return this.strike;
  }

  /** Where the blade last connected, once (for the hit sound and sparks). */
  /** The last strike ground impact, once (for the view's flash, dust and shake). */
  consumeStrikeImpactNotice(): StrikeImpactNotice | null {
    const notice = this.strikeImpactNotice;
    this.strikeImpactNotice = null;
    return notice;
  }

  consumeStrikeHitNotice(): StrikeHitNotice | null {
    const notice = this.strikeHitNotice;
    this.strikeHitNotice = null;
    return notice;
  }

  /** Every blow a closed seal has taken, once each. */
  consumeSealStrikes(): SealStrikeNotice[] {
    return this.sealStrikes.splice(0);
  }

  /** Every blow that has landed, once each, in order. */
  consumeContacts(): ContactNotice[] {
    return this.contacts.splice(0);
  }

  /** What the floor under (x, y) is made of. */
  floorMaterialAt(x: number, y: number): Material {
    return floorMaterialAt(this.platforms, x, y);
  }

  peekAltar(): AltarState | null {
    return this.altar;
  }

  /** Whether Kratos has pressed the magic, without having it, since the last call. */
  consumeMagicDenied(): boolean {
    const denied = this.magicDenied;
    this.magicDenied = false;
    return denied;
  }

  consumeHydraDefeatNotice(): boolean {
    const val = this.hydraDefeatedNotice;
    this.hydraDefeatedNotice = false;
    return val;
  }

  consumeResetNotice(): boolean {
    const val = this.resetNotice;
    this.resetNotice = false;
    return val;
  }

  get cameraScrollX(): number {
    return this.cameraX;
  }

  get currentMap(): LevelMapData | null {
    return this.mapData;
  }

  private altitudeAboveGround(player: EntityState): number {
    let groundY = Infinity;
    for (const p of this.platforms) {
      if (player.dropThroughTicks > 0 && p.yTop < VERTICAL_PARAMS.groundY) {
        continue;
      }
      if (player.x >= p.x1 && player.x <= p.x2 && p.yTop >= player.y) {
        if (p.yTop < groundY) groundY = p.yTop;
      }
    }
    return groundY === Infinity ? Infinity : groundY - player.y;
  }

  /**
   * A blow pressed when neither Kratos nor the strike in progress can take it: at the end of a finisher, in the air
   * before landing, with the guard up, or circle in a roll. The last button pressed is the one that counts.
   */
  private rememberBlow(player: EntityState, light: boolean, heavy: boolean, grab: boolean, escapes: boolean): void {
    const { strike } = this;
    // (a jump that waits for the launcher and the blow after it are one order: he throws it in the air)
    const afterJump = !grab && this.jumpQueuedTicks > 0 && strike?.id === 'launcher';
    if (escapes || player.isDead) this.queuedBlow = null;
    if ((light || heavy) && strike) this.grabQueuedTicks = 0;
    if (!light && !heavy && !grab) return;
    this.queuedBlow = null;
    const guarding = isGuarding(player);
    const button = grab ? 'grab' : heavy ? 'heavy' : 'light';
    const waits = button === 'grab'
      ? guarding || isRolling(player)
      : guarding || (strike !== null && !strikeTakes(strike, button) && (strike.id === 'launcher' || strikeHasCut(strike)));
    if (waits) this.queuedBlow = { button, ticks: CONFIG.combat.feel.attackQueueTicks, ...(afterJump ? { afterJump } : {}) };
    if (button === 'grab' && isRolling(player)) this.rollAttackBuffer = null;
  }

  /** The last button pressed in a roll, or in a blow that commits Kratos, is the one that comes out of it. */
  private keepLastPress(blow: boolean, grab: boolean, jump: boolean, escape: boolean, counter: boolean): void {
    if (!blow && !grab && !jump && !escape && !counter) return;
    if (!blow && !grab) this.rollAttackBuffer = this.queuedBlow = null;
    if (!grab) this.grabQueuedTicks = 0;
    if (!jump && !(blow && this.strike?.id === 'launcher')) this.jumpQueuedTicks = 0;
    if (!escape) this.escapeQueued = null;
    if (!counter) this.counterQueued = false;
  }

  /** Whether the blow in progress holds Kratos until its closing window: no roll, jump, guard nor magic cuts it. */
  private committed(): boolean {
    const { strike } = this;
    return strike !== null && STRIKES[strike.id].air !== true && !strikeEvadable(STRIKES[strike.id], strike.tick);
  }

  /** Whether Kratos is about to touch the deck: what is pressed now is meant for it, however slowly he comes down. */
  private aboutToLand(player: EntityState): boolean {
    return !player.grounded && player.vy >= 0 && this.altitudeAboveGround(player) <= CONFIG.combat.feel.landingPressPx;
  }

  /** Whether R1 is his to answer on this tick: in a roll it waits for its end, and in the air for a deck close by. */
  private takeCounter(player: EntityState | undefined): boolean {
    if (!this.counterQueued) return false;
    if (player && isRolling(player)) return false;
    if (player && !player.grounded && this.counterQueuedTicks > 0) {
      this.counterQueuedTicks -= 1;
      return false;
    }
    this.counterQueued = false;
    return true;
  }

  private tooLowForAirHeavy(player: EntityState): boolean {
    return player.vy >= 0 && this.altitudeAboveGround(player) < CONFIG.combat.feel.minAirHeavyAltitudePx;
  }

  /** Fastest rise left to Kratos as the air triangle starts: none, or what takes him to its lowest height. */
  private airHeavyVyMin(player: EntityState): number {
    const { minAirHeavyAltitudePx, airHeavyHangGravity } = CONFIG.combat.feel;
    return -Math.sqrt(2 * airHeavyHangGravity * Math.max(0, minAirHeavyAltitudePx - this.altitudeAboveGround(player)));
  }

  /**
   * Fastest rise left to Kratos as an air square starts: he floats, but with a soldier thrown up ahead and still over
   * him he goes on up until he is level with him. Lashing as he left the deck, the first two passed under his feet.
   */
  private airSquareVyMin(player: EntityState): number {
    const { hoverVyMin, airHoldAbovePx, airChaseGravity } = CONFIG.combat.feel;
    let rise = 0;
    for (const target of this.targets) {
      const ahead = (target.x - player.x) * player.facing;
      if (target.isDead || target.aiState !== 'juggle' || ahead < -12 || ahead > 110) continue;
      const top = target.vy < 0 ? target.vy ** 2 / (2 * CONFIG.player.vertical.gravity) : 0;
      rise = Math.max(rise, player.y - target.y + top - airHoldAbovePx);
    }
    return Math.min(hoverVyMin, -Math.sqrt(2 * airChaseGravity * rise));
  }

  /** What an archer has to know of the others and of the block; `undefined` outside the blocks. */
  private archerPlace(archer: EntityState): ArcherPlace | undefined {
    if (this.blocks.length === 0 || !this.arenaManager?.isActive()) return undefined;
    const mayAim = !this.targets.some((other) => other !== archer && other.kind === 'archer' && other.aiState === 'aim');
    return { minX: this.arenaManager.getMinX(), maxX: this.arenaManager.getMaxX(), mayAim };
  }

  private spawnWaveEnemy(kind: 'legionnaire' | 'archer', x: number, facing: -1 | 1, traits: SpawnTraits = {}): EntityState {
    const id = `wave-enemy-${this.waveEnemyIdCounter++}`;
    const groundY = traits.y ?? this.platforms[0]?.yTop ?? 236;
    let spawnX = x;
    if (this.arenaManager && this.arenaManager.isActive()) {
      const minX = this.arenaManager.getMinX() + CONFIG.combat.target.halfWidth;
      const maxX = this.arenaManager.getMaxX() - CONFIG.combat.target.halfWidth;
      spawnX = Math.max(minX, Math.min(maxX, x));
    }
    const enemy = kind === 'archer'
      ? archerAt(id, spawnX, groundY, facing)
      : legionnaireAt(id, spawnX, groundY, facing);
    enemy.aiState = 'spawning';
    enemy.aiTicks = 0;
    enemy.vy = -160;
    enemy.grounded = false;
    if (traits.rising) {
      const { getUpTicks, riseTicks } = CONFIG.enemy.legionnaire;
      Object.assign(enemy, { aiState: 'get_up', aiTicks: getUpTicks - riseTicks, vy: 0, grounded: true });
    }
    if (traits.y !== undefined && kind === 'archer') enemy.post = traits.y;
    // nobody waits at the far end of a block that lets nobody out
    const block = this.arenaManager?.isActive() ? this.blocks[this.blockIndex] : undefined;
    if (block) {
      enemy.alertRange = block.maxX - block.minX;
      if (kind === 'legionnaire') enemy.horde = this.blockIndex;
    }
    this.entities.push(enemy);
    this.targets.push(enemy);
    return enemy;
  }

  spawnArrow(x: number, y: number, vx: number, vy = 0): ArrowState {
    const arrow: ArrowState = {
      id: `arrow-${this.arrowIdCounter++}`,
      x,
      y,
      vx,
      vy,
      reflected: false,
      ageTicks: 0,
      active: true,
    };
    this.arrows.push(arrow);
    return arrow;
  }

  spawnOrbs(x: number, y: number, redCount: number, greenCount: number, blueCount: number = 0, redValue?: number): OrbState[] {
    const newOrbs = burstOrbs(x, y, { red: redCount, green: greenCount, blue: blueCount }, this.orbIdCounter, redValue);
    this.orbIdCounter += newOrbs.length;
    this.orbs.push(...newOrbs);
    return newOrbs;
  }

  /** What an enemy leaves when he dies: the hit chain multiplies the red orbs (D-49), and the blue ones wait for the magic (D-63). */
  private dropOrbs(x: number, y: number, drop: Readonly<OrbCounts>): void {
    const player = this.peekEntity(PLAYER_ID);
    const blue = !player || ownsMagic(player) ? drop.blue : 0;
    this.spawnOrbs(x, y, drop.red * orbMultiplierForImpactCount(this.impactCount), drop.green, blue);
  }

  /** What the Hydra leaves: `red` orbs, and `count` of health and magic, the ones Kratos is short of (D-74). */
  private dropNeededOrbs(x: number, y: number, red: number, count: number): void {
    const player = this.peekEntity(PLAYER_ID);
    if (player) this.dropOrbs(x, y, { red, ...orbsForNeed(player, this.orbs, count) });
  }

  getEntity(id: string): EntityState | undefined {
    const entity = this.peekEntity(id);
    return entity ? { ...entity } : undefined;
  }

  loadScenario(name: string): void {
    const scenario = getScenario(name);
    this.activeScenario = name;
    this.tick = 0;
    this.flowState = 'playing';
    this.pauseHeld = false;
    this.totalKills = 0;
    this.combatPoints = 0;
    this.clearFight();
    this.platforms = scenario.platforms;
    this.targetPhysics = Boolean(scenario.targetPhysics);
    this.entities = cloneEntities(scenario.entities);
    this.targets = this.entities.filter((entity) => entity.id !== PLAYER_ID);
    this.playerLastHp = this.peekEntity(PLAYER_ID)?.hp ?? 100;
    this.orbIdCounter = 0;
    this.orbsCollected = { red: 0, green: 0, blue: 0 };
    this.arrowIdCounter = 0;
    this.chests = cloneChests(scenario.chests ?? []);
    this.checkpoints = cloneCheckpoints(scenario.checkpoints ?? []);
    this.activeCheckpointId = null;
    this.savedPlayerData = null;
    this.savedOpenedChestIds.clear();
    this.checkpointActivatedNotice = null;
    this.hydraSlamImpactNotice = false;
    this.hydraBlowNotice = null;
    this.hydraDefeatedNotice = false;
    this.blocks = [];
    this.blockArenas = [];
    this.blockIndex = 0;
    this.enteredBlock = null;
    this.bossReached = false;
    this.finisherEvent = null;
    this.altarPlace = scenario.altar ?? null;
    this.endTicks = null;
    this.altar = this.altarPlace && createAltar(this.altarPlace.x);
    if (name === 'waves') {
      this.waveManager = new WaveManager();
      this.waveEnemyIdCounter = 0;
      this.arenaManager = null;
      this.mapData = null;
      this.cameraX = 0;
    } else if (name === 'arena') {
      this.waveManager = new WaveManager();
      this.waveEnemyIdCounter = 0;
      this.arenaManager = new ArenaManager();
      this.mapData = null;
      this.cameraX = 0;
    } else if (scenario.onShip) {
      this.mapData = buildLevel1Map();
      this.waveEnemyIdCounter = 0;
      this.cameraX = 0;
      this.blocks = scenario.blocks ?? [];
      this.blockArenas = this.blocks.map(({ minX, maxX, seals }) => new ArenaManager(minX, maxX, false, seals));
      this.waveManager = null;
      this.arenaManager = this.blockArenas[0] ?? null;
    } else {
      this.waveManager = null;
      this.arenaManager = null;
      this.mapData = null;
      this.cameraX = 0;
    }
  }

  targetEntities(): EntityState[] {
    return this.targets.map((entity) => ({ ...entity }));
  }

  reset(): void {
    this.loadScenario(this.activeScenario);
    this.resetNotice = true;
  }

  step(actions: readonly GameAction[] = []): void {
    this.input = sortActions(actions);
    const playerBeforeHp = this.peekEntity(PLAYER_ID)?.hp;
    if (playerBeforeHp !== undefined && playerBeforeHp < this.playerLastHp) {
      this.resetImpactChain();
    }

    if (this.impactResetTicks > 0) {
      this.impactResetTicks -= 1;
      if (this.impactResetTicks === 0) {
        this.resetImpactChain();
      }
    }

    const wantsPause = this.input.includes('pause');
    const pauseEdge = wantsPause && !this.pauseHeld;
    this.pauseHeld = wantsPause;

    if (pauseEdge) {
      if (this.flowState === 'playing') {
        this.flowState = 'paused';
        return;
      } else if (this.flowState === 'paused') {
        this.flowState = 'playing';
        return;
      }
    }

    // both belong to the menus (`src/ui/menu/menuFlow.ts`): no button of the game starts, restarts or respawns here
    if (this.flowState === 'paused' || this.flowState === 'title') return;

    if (this.flowState === 'victory') {
      if (this.input.includes('restart')) {
        this.reset();
        this.flowState = 'playing';
      } else if (this.input.includes('pause')) {
        this.reset();
        this.flowState = 'title';
      }
      return;
    }

    const wantsRestart = this.input.includes('restart');
    if (!wantsRestart) this.restartSpent = false;
    if (wantsRestart && !this.restartSpent) {
      if (this.peekEntity(PLAYER_ID)?.isDead && this.respawnAtCheckpoint()) {
        this.flowState = 'playing';
        return;
      }
      this.reset();
      this.flowState = 'playing';
      return;
    }

    this.orbs = this.orbs.filter((orb) => !orb.absorbed);
    this.arrows = this.arrows.filter((arrow) => arrow.active);

    const wantsJump = this.input.includes('jump');
    let jumpEdge = wantsJump && !this.jumpHeld;
    this.jumpHeld = wantsJump;

    const dodgeActions = this.input.filter(action => action === 'dodge' || action === 'dodge-forward'
      || action === 'dodge-back' || action === 'dodge-left' || action === 'dodge-right');
    let dodgePressed: GameAction | undefined = dodgeActions.find(action => !this.dodgeHeld.has(action));
    let dodgeEdge = dodgePressed !== undefined;
    this.dodgeHeld = new Set(dodgeActions);

    const wantsGuard = this.input.includes('guard');
    const wantsCounter = this.input.includes('counter');
    const counterPressed = wantsCounter && !this.counterHeld;
    if (counterPressed) {
      this.counterQueued = true;
      this.counterQueuedTicks = CONFIG.combat.feel.landingAttackBufferTicks;
    }
    this.counterHeld = wantsCounter;
    const wantsGrab = this.input.includes('grab');
    let grabEdge = wantsGrab && !this.grabHeld;
    this.grabHeld = wantsGrab;

    const wantsMagic = this.input.includes('magic');
    let magicEdge = wantsMagic && !this.magicHeld;
    this.magicHeld = wantsMagic;

    const wantsLightAttack = this.input.includes('light-attack');
    let lightAttackEdge = wantsLightAttack && !this.lightAttackHeld;
    this.lightAttackHeld = wantsLightAttack;

    const wantsHeavyAttack = this.input.includes('heavy-attack');
    let heavyAttackPress = wantsHeavyAttack && !this.heavyAttackHeld;
    this.heavyAttackHeld = wantsHeavyAttack;
    this.heavyHeldTicks = wantsHeavyAttack ? this.heavyHeldTicks + 1 : 0;

    // A combo turns around only on a direction held for a few ticks, so a
    // touch stick grazed sideways does not flip it.
    const direction = heldDirection(this.input);
    this.directionTicks = direction !== 0 && direction === this.direction ? this.directionTicks + 1 : 1;
    this.direction = direction;
    const steadyDirection: HeldDirection =
      direction !== 0 && this.directionTicks >= CONFIG.combat.feel.comboTurnMinTicks ? direction : 0;

    const pressedNow: GameAction[] = [];
    if (lightAttackEdge) pressedNow.push('light-attack');
    if (heavyAttackPress) pressedNow.push('heavy-attack');
    if (grabEdge) pressedNow.push('grab');
    if (jumpEdge) pressedNow.push('jump');
    if (dodgePressed) pressedNow.push(dodgePressed);
    if (magicEdge) pressedNow.push('magic');

    if (this.holdAtAltar(pressedNow)) {
      this.counterQueued = false;
      return;
    }

    const caster = this.peekEntity(PLAYER_ID);
    // Without the magic its button does nothing at all, not even wait for the end of a blow.
    if (magicEdge && caster && !ownsMagic(caster)) {
      this.magicDenied = !caster.isDead;
      magicEdge = false;
      pressedNow.pop();
    }

    // A hit, or an R1 with nothing turned away yet: no button gets him out of it. The last one waits for him to be free.
    // (another R1 does not wait for the end of a missed one: pressing it over and over has to cost)
    const missedCounter = caster !== undefined && isCounterCommitted(caster);
    if (playerBeforeHp !== undefined && playerBeforeHp < this.playerLastHp) this.lockedPress = null;
    if (caster && !caster.isDead && (missedCounter || caster.hitstunTicks > 1)) {
      const action = pressedNow.at(-1) ?? (counterPressed && !missedCounter ? 'counter' : undefined);
      if (action) this.lockedPress = { action, ticks: CONFIG.combat.feel.attackQueueTicks };
      lightAttackEdge = heavyAttackPress = grabEdge = jumpEdge = dodgeEdge = magicEdge = false;
      dodgePressed = undefined;
      pressedNow.length = 0;
      if (!missedCounter) this.counterQueued = false;
    }

    if (caster && (isRolling(caster) || this.committed())) {
      this.keepLastPress(lightAttackEdge || heavyAttackPress, grabEdge, jumpEdge, dodgeEdge || magicEdge, counterPressed);
    }

    // A roll or magic pressed during a strike waits until the strike lets it out; a roll pressed in the air, for the deck;
    // in another roll, for its end.
    if ((this.strike && (dodgePressed || magicEdge)) || (dodgePressed && caster && (!caster.grounded || isRolling(caster)))) {
      this.escapeQueued = { action: dodgePressed ?? 'magic', ticks: CONFIG.combat.feel.escapeQueueTicks };
    }

    if (caster) this.rememberBlow(caster, lightAttackEdge, heavyAttackPress, grabEdge, jumpEdge || dodgeEdge || magicEdge);

    // A strike that connects freezes the whole world for a few ticks; a press
    // made meanwhile still queues the next strike of the combo.
    this.stood = this.hitstopTicks > 0;
    if (this.hitstopTicks > 0) {
      const frozenPlayer = this.entities.find((entity) => entity.id === PLAYER_ID);
      if (frozenPlayer) {
        bufferGrabInput(frozenPlayer, pressedNow);
        bufferGrabExit(frozenPlayer, pressedNow);
        bufferMagicExit(frozenPlayer, pressedNow);
      }
      if (this.strike && lightAttackEdge) {
        queueChain(this.strike, steadyDirection);
      }
      if (this.strike && heavyAttackPress) {
        queueChain(this.strike, steadyDirection, 'heavy');
      }
      if (this.strike && grabEdge) {
        const playerNow = this.entities.find((entity) => entity.id === PLAYER_ID);
        const juggledNow = playerNow !== undefined && this.airborneAhead(playerNow);
        if (juggledNow || this.strike.id === 'launcher' || this.strike.id === 'ascension') {
          queueChain(this.strike, steadyDirection, 'grab');
        } else if (!STRIKES[this.strike.id].air) {
          this.grabQueuedTicks = 16;
        } else {
          this.queuedBlow = { button: 'grab', ticks: CONFIG.combat.feel.landingAttackBufferTicks };
        }
      }
      if (this.strike && jumpEdge) {
        this.jumpQueuedTicks = CONFIG.combat.feel.jumpQueueTicks;
      }
      this.hitstopTicks -= 1;
      this.tick += 1;
      return;
    }

    const newFires: GroundFireState[] = [];
    const player = this.entities.find((entity) => entity.id === PLAYER_ID);
    let counterEdge = this.takeCounter(player);
    const playerFromX = player?.x ?? 0;
    if (player) {
      if (player.hurtInvulTicks > 0) {
        player.hurtInvulTicks -= 1;
      }
      if (player.hitstunTicks > 0) {
        player.hitstunTicks -= 1;
      }
      if (player.reelTicks !== undefined) {
        player.reelTicks += 1;
        if (player.hitstunTicks === 0 || player.isDead) delete player.reelTicks;
      }

      if (player.isDead) {
        this.flowState = 'gameover';
        if (player.grabPhase !== 'none') releaseVictims(this.targets);
        player.vx = 0;
        player.guardPhase = 'none';
        player.guardTicks = 0;
        player.parryActive = false;
        player.rollPhase = 'none';
        player.rollTicks = 0;
        player.invulTicks = 0;
        player.magicPhase = 'none';
        player.magicTicks = 0;
        player.grabPhase = 'none';
        player.grabTicks = 0;
        player.grabTargetId = null;
        this.strike = null;

        stepVertical(
          player,
          VERTICAL_PARAMS,
          TICK_DT,
          false,
          this.platforms,
          false,
          1.0,
        );
      } else {
        if (this.flowState === 'gameover') {
          this.flowState = 'playing';
        }
        const inHitstun = player.hitstunTicks > 0;
        const isOpeningChest = this.chests.some((c) => c.state === 'opening');

        // The follow-through of the Toss, of the Rip and of the magic gives control back early: the action pressed (now
        // or since the blow) runs on this same tick as if it had just been pressed.
        bufferGrabExit(player, pressedNow);
        bufferMagicExit(player, pressedNow);
        const magicExit = inHitstun ? null : leaveMagic(player, wantsGuard);
        const earlyExit = magicExit ?? (inHitstun ? null : leaveGrab(player, pressedNow));
        if (earlyExit) {
          lightAttackEdge = earlyExit === 'light-attack';
          heavyAttackPress = earlyExit === 'heavy-attack';
          grabEdge = earlyExit === 'grab';
          jumpEdge = earlyExit === 'jump';
          dodgePressed = earlyExit.startsWith('dodge') ? earlyExit : undefined;
          dodgeEdge = dodgePressed !== undefined;
        }
        if (magicExit) magicEdge = magicExit === 'magic';
        if (this.bounceWait > 0) {
          this.bounceWait = pressedNow.length > 0 || inHitstun ? 0 : this.bounceWait - 1;
          if (this.bounceWait > 0) grabEdge = true;
        }
        // What was pressed while a hit or a missed R1 held him runs now, unless something newer was.
        if (this.lockedPress && !inHitstun && !isCounterCommitted(player)) {
          const { action } = this.lockedPress;
          this.lockedPress = null;
          if (pressedNow.length === 0 && !counterEdge) {
            if (action === 'light-attack' || action === 'heavy-attack' || action === 'grab') {
              const button = action === 'grab' ? 'grab' : action === 'heavy-attack' ? 'heavy' : 'light';
              this.queuedBlow = { button, ticks: CONFIG.combat.feel.attackQueueTicks };
            } else if (action === 'jump') jumpEdge = true;
            else if (action === 'magic') magicEdge = true;
            else if (action === 'counter') counterEdge = true;
            else {
              dodgePressed = action;
              dodgeEdge = true;
            }
          }
        } else if (this.lockedPress && inHitstun) {
          this.lockedPress.ticks -= 1;
          if (this.lockedPress.ticks <= 0) this.lockedPress = null;
        }

        // Taking a hit or leaving the ground cuts the strike short; so do
        // guarding or jumping in its cancel window (the guard or jump then
        // starts below as usual). Phases with leapVy or waiting to land are allowed airborne.
        if (this.strike) {
          const def = STRIKES[this.strike.id];
          const phase = strikePhaseAt(def, this.strike.tick).phase;
          const airborneOk = def.air || phase.airborne || phase.leapVy !== undefined || phase.until?.event === 'grounded';
          if (inHitstun || (!player.grounded && !airborneOk)) {
            this.strike = null;
          }
        }
        // Landing from an air strike: if Kratos is on the ground, pressing an attack or having a buffered landing attack cuts recovery to start a ground attack.
        if (this.strike && strikeLanded(this.strike, player) && (lightAttackEdge || heavyAttackPress || grabEdge || this.landingAttackBuffer || this.queuedBlow)) {
          this.strike = null;
        }
        // Defence always wins over a basic blow: a roll, a jump, a guard or magic cuts it on the spot.
        // On the deck any of them also cuts the landing of an air blow, and in the air magic cuts the blow itself.
        const escape = this.escapeQueued?.action;
        const airBlow = this.strike !== null && STRIKES[this.strike.id].air === true;
        if (
          this.strike && player.grounded &&
          (airBlow ? strikeLanded(this.strike, player) : strikeEvadable(STRIKES[this.strike.id], this.strike.tick))
        ) {
          const casts = escape === 'magic' && canStartMagic(player);
          if (casts) {
            magicEdge = true;
          } else if (escape && escape !== 'magic') {
            dodgePressed = escape;
            dodgeEdge = true;
          }
          if (casts || dodgeEdge || wantsGuard || counterEdge || jumpEdge || this.jumpQueuedTicks > 0) {
            this.strike = null;
          }
        } else if (this.strike && airBlow && !player.grounded && this.strike.id !== 'harpoon' && escape === 'magic' && canStartMagic(player)) {
          magicEdge = true;
          this.strike = null;
        } else if (!this.strike && player.grounded && escape && escape !== 'magic') {
          dodgePressed = escape;
          dodgeEdge = true;
        }
        if (this.escapeQueued) {
          const inRoll = isRolling(player);
          if (!inRoll && !this.committed() && !this.aboutToLand(player)) this.escapeQueued.ticks -= 1;
          const waits = this.escapeQueued.action !== 'magic' && (inRoll || !player.grounded);
          if ((this.strike === null && !waits) || this.escapeQueued.ticks <= 0) this.escapeQueued = null;
        }
        // A jump pressed during a ground strike or a roll waits for it to end instead of being lost.
        const jumpWaits = isRolling(player);
        if ((this.strike || jumpWaits) && jumpEdge) {
          this.jumpQueuedTicks = CONFIG.combat.feel.jumpQueueTicks;
        }
        const jumpNow = !jumpWaits && this.strike === null && (jumpEdge || this.jumpQueuedTicks > 0);
        // A blow pressed on the very tick a jump that was waiting goes off comes after it, not instead of it.
        if (jumpNow && !jumpEdge && (lightAttackEdge || heavyAttackPress)) {
          this.queuedBlow = { button: heavyAttackPress ? 'heavy' : 'light', ticks: CONFIG.combat.feel.attackQueueTicks, afterJump: true };
          lightAttackEdge = heavyAttackPress = false;
        }
        // (in the air it is already spent, so it only waits for a deck he is about to touch)
        if (!jumpWaits && (this.strike === null || airBlow)) {
          this.jumpQueuedTicks = jumpNow ? 0 : Math.max(0, this.jumpQueuedTicks - (this.aboutToLand(player) ? 0 : 1));
        }
        // The blow that was waiting comes out now that Kratos is free, as if it had just been pressed: it cuts the end of
        // the one before it, once that one has had its weight, like the end of a Toss or a Rip.
        if (inHitstun) this.queuedBlow = this.landingAttackBuffer = null;
        if (this.queuedBlow && this.strike && !airBlow && player.grounded && strikeCancellable(STRIKES[this.strike.id], this.strike.tick)) {
          this.strike = null;
        }
        const blowReady = player.grounded ? !jumpNow : this.queuedBlow?.afterJump === true;
        if (this.queuedBlow && this.strike === null && !isRolling(player) && !wantsGuard && blowReady && !isCounterCommitted(player)) {
          const { button } = this.queuedBlow;
          this.queuedBlow = null;
          player.guardPhase = 'none';
          player.guardTicks = 0;
          lightAttackEdge = button === 'light';
          heavyAttackPress = button === 'heavy';
          grabEdge = button === 'grab';
        } else if (this.queuedBlow && this.queuedBlow.button !== 'grab' && this.strike && strikeTakes(this.strike, this.queuedBlow.button)) {
          // Pressed in the launcher, it is Ascension's to take: the first blow of the air combo.
          queueChain(this.strike, 0, this.queuedBlow.button);
          this.queuedBlow = null;
        } else if (this.queuedBlow && !isRolling(player) && !jumpNow && !(this.strike && strikeHasCut(this.strike)) && !this.aboutToLand(player)) {
          this.queuedBlow.ticks -= 1;
          if (this.queuedBlow.ticks <= 0) this.queuedBlow = null;
        }
        let striking = this.strike !== null;

        // Invocación y ejecución de magia 'Ira de Poseidón'
        if (magicEdge && !inHitstun && !isOpeningChest && !striking) {
          const magicResult = stepMagic(player, true, this.targets);
          this.registerImpacts(magicResult.hitTargets.length);
        } else if (player.magicPhase !== 'none') {
          const magicResult = stepMagic(player, false, this.targets);
          this.registerImpacts(magicResult.hitTargets.length);
        }
        const nowCastingMagic = isCastingMagic(player);
        const rolling = isRolling(player);
        const guarding = isGuarding(player);

        // Invocación y ejecución de agarre (○ / tecla K o L, BL-06, D-42)
        if (inHitstun && player.grabPhase !== 'none') {
          player.grabPhase = 'none';
          player.grabTicks = 0;
          player.grabTargetId = null;
        }
        const hasJuggledAhead = this.airborneAhead(player);
        // Circle on the head of the fallen Hydra: her finisher, whatever blow he is in the middle of.
        const hydra = this.getHydra();
        const wantsCircle = grabEdge || this.grabQueuedTicks > 0 || this.queuedBlow?.button === 'grab';
        if (hydra && wantsCircle && !inHitstun && !rolling && !nowCastingMagic && player.grabPhase === 'none' && canFinishHydra(player, hydra)) {
          this.dropBlow();
          striking = false;
          grabEdge = lightAttackEdge = heavyAttackPress = false;
          startHydraFinisher(player, hydra, this.tick);
        }
        // Circle just before landing grabs on the deck (with an enemy in the air it is the harpoon's).
        if (grabEdge && (!striking || airBlow) && !rolling && !player.grounded && !hasJuggledAhead && player.grabPhase === 'none') {
          this.queuedBlow = { button: 'grab', ticks: CONFIG.combat.feel.landingAttackBufferTicks };
        }
        // Pulsar ○ durante un golpe terrestre recuerda el agarre para encadenarlo al abrir la ventana
        if (grabEdge && this.strike && !STRIKES[this.strike.id].air && this.strike.id !== 'launcher' && !hasJuggledAhead) {
          this.grabQueuedTicks = 16;
        }
        const strikeChainWindow = this.strike ? strikeChainTicks(STRIKES[this.strike.id]) : null;
        const canCancelStrikeToGrab = Boolean(
          this.strike &&
            !STRIKES[this.strike.id].air &&
            this.strike.id !== 'launcher' &&
            ((strikeChainWindow && this.strike.tick >= strikeChainWindow.opens) ||
              strikeCancellable(STRIKES[this.strike.id], this.strike.tick)),
        );
        const wantsGroundGrabNow =
          (grabEdge && (!striking || canCancelStrikeToGrab)) ||
          (this.grabQueuedTicks > 0 && (!striking || canCancelStrikeToGrab));
        if (!striking || canCancelStrikeToGrab) {
          this.grabQueuedTicks = wantsGroundGrabNow ? 0 : Math.max(0, this.grabQueuedTicks - 1);
        }
        let grabStartedNow = false;
        if (
          wantsGroundGrabNow &&
          player.grounded &&
          !inHitstun &&
          !isOpeningChest &&
          (!striking || canCancelStrikeToGrab) &&
          !nowCastingMagic &&
          !rolling &&
          !guarding &&
          player.grabPhase === 'none' &&
          !hasJuggledAhead
        ) {
          if (!striking && direction !== 0) player.facing = direction;
          this.strike = null;
          striking = false;
          this.comboGrace = null;
          grabStartedNow = startGrab(player, this.targets);
        }
        const finishing = hydra !== undefined && player.grabPhase !== 'none' && player.grabTargetId === hydra.id;
        if (finishing) {
          this.feelFinisher(stepHydraFinisher(player, hydra, pressedNow));
          // what is pressed here is an answer: it does nothing else, not even as she throws him off
          lightAttackEdge = heavyAttackPress = grabEdge = jumpEdge = dodgeEdge = false;
          dodgePressed = undefined;
        } else if (player.grabPhase !== 'none') {
          const followUpEdges: GameAction[] = [];
          if (!grabStartedNow) {
            if (lightAttackEdge) followUpEdges.push('light-attack');
            if (heavyAttackPress) followUpEdges.push('heavy-attack');
            if (grabEdge) followUpEdges.push('grab');
            if (jumpEdge) followUpEdges.push('jump');
            if (dodgeEdge) followUpEdges.push('dodge');
          }
          const victim = this.targets.find((t) => t.id === player.grabTargetId);
          const { redOrbs } = stepGrab(player, this.targets, followUpEdges, undefined, steadyDirection);
          this.makeRoomAtSeal(player);
          if (victim && redOrbs > 0) this.spawnOrbs(victim.x, victim.y - (victim.heldLying ? 8 : 18), redOrbs, 0, 0, 1);
          // Only the freeze is simulation: the shake, blood, sparks and sound of each circle blow are fired once by the
          // scene on the tick of the contact, from the same scale (`CONFIG.player.grab.shake`). These blows used to
          // also raise the strike notices, so the punch and the slam sounded twice and the first, weaker shake won.
          const grabHitstop = CONFIG.player.grab.hitstop;
          this.sweepWithToss(player);
          const { air } = CONFIG.player.grab;
          if (player.grabPhase === 'airgrab' && (player.grabTicks === air.stabTick || player.grabTicks === air.punchTick)) {
            // the punch that drives him down weighs as much as the blade of the Toss
            this.hitstopTicks = player.grabTicks === air.stabTick ? grabHitstop.stab : grabHitstop.toss;
            this.registerImpacts(1);
          } else if (player.grabPhase === 'pummel' && player.grabTicks === 4) {
            this.hitstopTicks = grabHitstop.punch;
            this.registerImpacts(1);
          } else if (player.grabPhase === 'stab' && player.grabTicks === CONFIG.player.grab.chain.stabImpactTick) {
            this.hitstopTicks = isLastStab(player) ? grabHitstop.lastStab : grabHitstop.stab;
            this.registerImpacts(1);
          } else if (player.grabPhase === 'throw' && player.grabTicks === CONFIG.player.grab.toss.stabTick) {
            this.hitstopTicks = grabHitstop.toss;
            this.registerImpacts(1);
          } else if (player.grabPhase === 'throw' && player.grabTicks === CONFIG.player.grab.toss.releaseTick) {
            this.hitstopTicks = grabHitstop.release;
            this.registerImpacts(1);
          } else if (player.grabPhase === 'break' && player.grabTicks === CONFIG.player.grab.ripTick) {
            this.hitstopTicks = grabHitstop.rip;
            this.registerImpacts(1);
          } else if ((player.grabPhase === 'slam' || player.grabPhase === 'finisher_slam') && player.grabTicks === CONFIG.player.grab.slamImpactTick) {
            this.hitstopTicks = grabHitstop.slam;
            this.registerImpacts(1);
          }
        }
        let nowGrabbing = isGrabbing(player);
        const grabBreakFreeRelease = player.grabPhase === 'recovery' && player.grabTicks === 0;

        if (rolling && (lightAttackEdge || heavyAttackPress)) {
          this.rollAttackBuffer = {
            button: heavyAttackPress ? 'heavy' : 'light',
            ticks: ROLL_ATTACK_BUFFER_TICKS,
          };
        }

        // Square 1: on the J edge, on the ground and free. Mid-strike, J
        // queues the next strike of the combo, which starts once the chain
        // window opens (from the strike's pose, not from the guard).
        let startedNow = false;
        let bufferedNow = false;
        const free = player.grounded && !rolling && !guarding && !nowCastingMagic && !nowGrabbing && !inHitstun && !isOpeningChest;
        // In the air, square starts the air square and triangle the air triangle.
        const airFree = !player.grounded && !rolling && !guarding && !nowCastingMagic && !nowGrabbing && !inHitstun && !isOpeningChest;
        // A press just after a strike ended still carries the combo on, from
        // that strike's last pose: the chain does not close the instant the
        // animation does (a finger on a phone is not frame-exact).
        let graceChained = false;
        const grace = this.comboGrace;
        const grabAllowedForHarpoon =
          grabEdge && (hasJuggledAhead || this.strike?.id === 'launcher' || this.strike?.id === 'ascension');
        if (grace && !striking && (lightAttackEdge || heavyAttackPress || grabAllowedForHarpoon)) {
          const usable = STRIKES[grace.state.id].air ? airFree : free;
          if (usable) {
            const state: StrikeState = { ...grace.state, tick: strikeLength(STRIKES[grace.state.id]) - 1, queued: false };
            delete state.queuedHeavy;
            delete state.queuedGrab;
            delete state.queuedDirection;
            queueChain(state, steadyDirection, grabAllowedForHarpoon ? 'grab' : heavyAttackPress ? 'heavy' : 'light');
            const next = chainStrike(state, player, steadyDirection);
            // (too low for the air triangle, it waits for the deck below like any other)
            if (next && !(next.id === 'airTriangle' && this.tooLowForAirHeavy(player))) {
              holdForNextBlow(state, next, this.targets);
              stepAfterHim(state, next, player, this.targets);
              this.strike = next;
              startedNow = true;
              graceChained = true;
            }
          }
        }
        if (graceChained) {
          this.comboGrace = null;
        } else if (!striking && grabAllowedForHarpoon && free) {
          // Orion's Harpoon from the ground ONLY when an enemy is airborne in front of Kratos.
          this.strike = startStrike(player, 'harpoon');
          startedNow = true;
        } else if (!striking && heavyAttackPress && free) {
          // Triangle from the ground, on the press (see `heavyHeldTicks`). It does
          // not chain (triangle triangle is a level-3 combo).
          if (direction !== 0) player.facing = direction;
          this.strike = startStrike(player, 'triangle');
          startedNow = true;
        } else if (!striking && lightAttackEdge && free) {
          // A direction pressed with the button aims every blow that starts from nothing, on the ground and in the air.
          if (direction !== 0) player.facing = direction;
          this.strike = startStrike(player, 'square1');
          startedNow = true;
        } else if (!striking && this.landingAttackBuffer && free) {
          const buffered = this.landingAttackBuffer;
          this.landingAttackBuffer = null;
          if (direction !== 0) player.facing = direction;
          this.strike = startStrike(player, buffered.button === 'heavy' ? 'triangle' : 'square1');
          startedNow = true;
        } else if (!striking && airFree && (lightAttackEdge || heavyAttackPress || grabAllowedForHarpoon)) {
          if (grabAllowedForHarpoon) {
            this.strike = startStrike(player, 'harpoon');
            startedNow = true;
          } else if (heavyAttackPress && this.tooLowForAirHeavy(player)) {
            this.landingAttackBuffer = {
              button: 'heavy',
              ticks: CONFIG.combat.feel.landingAttackBufferTicks,
            };
            bufferedNow = true;
          } else {
            if (direction !== 0) player.facing = direction;
            this.strike = startStrike(player, heavyAttackPress ? 'airTriangle' : 'air1');
            startedNow = true;
          }
        } else if (this.strike) {
          if (this.strike.id === 'ascension' && grabEdge && hasJuggledAhead && !player.grounded) {
            this.strike = startStrike(player, 'harpoon');
            startedNow = true;
          } else {
            // Triangle held through its windup branches (Ascension), unless Circle was already queued for Harpoon.
            const branched = this.strike.queuedGrab ? null : branchStrike(this.strike, player, this.heavyHeldTicks);
            if (branched) {
              if (branched.id === 'ascension') carryIntoAscension(this.strike, player, this.targets);
              this.strike = branched;
              startedNow = true;
            }
            if (lightAttackEdge) {
              queueChain(this.strike, steadyDirection);
            }
            // Triangle in a square's chain window starts the plain triangle.
            if (heavyAttackPress) {
              queueChain(this.strike, steadyDirection, 'heavy');
            }
            // Circle in launcher or air combo chain window starts Orion's Harpoon.
            if (grabAllowedForHarpoon) {
              queueChain(this.strike, steadyDirection, 'grab');
            }
            // The launcher threw nobody up: there is nobody to spear, and Circle waits to be the plain grab.
            const opens = strikeChainTicks(STRIKES[this.strike.id])?.opens ?? Infinity;
            if (this.strike.id === 'launcher' && this.strike.queuedGrab && player.grounded && !hasJuggledAhead && this.strike.tick >= opens) {
              this.strike.queued = false;
              delete this.strike.queuedGrab;
              this.grabQueuedTicks = 16;
            }
            const next = chainStrike(this.strike, player, steadyDirection);
            if (next) {
              if (next.id === 'airTriangle' && this.tooLowForAirHeavy(player)) {
                this.landingAttackBuffer = {
                  button: 'heavy',
                  ticks: CONFIG.combat.feel.landingAttackBufferTicks,
                };
                bufferedNow = true;
              } else {
                holdForNextBlow(this.strike, next, this.targets);
                stepAfterHim(this.strike, next, player, this.targets);
                this.strike = next;
                startedNow = true;
              }
            }
          }
        }
        // With both in the air Circle is not the chain grab: Kratos catches him with his hand (if he is within its reach).
        const caught = this.strike?.id === 'harpoon' && startedNow && startAirGrab(player, this.targets);
        const waits = !caught && this.strike?.id === 'harpoon' && startedNow && !player.grounded && this.bouncesBelow(player);
        if (waits) {
          if (this.bounceWait === 0) this.bounceWait = CONFIG.player.grab.air.bounceWaitTicks;
        } else if (startedNow) {
          this.bounceWait = 0;
        }
        if (this.strike?.id === 'harpoon' && startedNow && player.grounded) this.strike.fromDeck = true;
        if (caught || waits) {
          this.strike = null;
          this.comboGrace = null;
          startedNow = false;
          nowGrabbing = caught;
          player.jumpsUsed = VERTICAL_PARAMS.maxJumps;
        }
        // Attacking in the air spends the double jump: no more jumps until he lands.
        if (this.strike && startedNow && STRIKES[this.strike.id].air && !player.grounded) {
          player.jumpsUsed = VERTICAL_PARAMS.maxJumps;
        }
        // The air lashes and the air triangle's loop hang Kratos: a fall already
        // under way is cut to a crawl as the strike starts (GoW 1 keeps him
        // floating through the whole air combo).
        if (
          this.strike &&
          startedNow &&
          (this.strike.id === 'harpoon' ||
            CONFIG.combat.feel.hoverStrikes.includes(this.strike.id as typeof CONFIG.combat.feel.hoverStrikes[number]))
        ) {
          player.vy =
            this.strike.id === 'harpoon'
              ? Math.max(-40, Math.min(20, player.vy))
              : Math.max(
                  this.strike.id === 'airTriangle' ? this.airHeavyVyMin(player) : this.airSquareVyMin(player),
                  Math.min(CONFIG.combat.feel.hoverVyMax, player.vy),
                );
        }
        let nowStriking = this.strike !== null;
        if (this.comboGrace) {
          this.comboGrace.ticks -= 1;
          if (nowStriking || this.comboGrace.ticks <= 0) this.comboGrace = null;
        }
        // (a triangle pressed too low for the air one waits as long as the fall takes)
        if (this.landingAttackBuffer && !bufferedNow && player.grounded) {
          this.landingAttackBuffer.ticks -= 1;
          if (this.landingAttackBuffer.ticks <= 0) this.landingAttackBuffer = null;
        }

        // Dodge cancels guard immediately
        if (guarding && dodgeEdge && player.grounded && !inHitstun && !nowStriking) {
          player.guardPhase = 'none';
          player.guardTicks = 0;
          player.parryActive = false;
        }

        // Dodge: only on ground, consume action on new flank (edge), uninterruptible while active
        if (!rolling && !nowCastingMagic && !nowGrabbing && !isOpeningChest && !nowStriking && dodgeEdge && player.grounded && !inHitstun) {
          const wantsLeft = this.input.includes('move-left');
          const wantsRight = this.input.includes('move-right');
          const rollDirection = dodgePressed === 'dodge-forward' ? player.facing
            : dodgePressed === 'dodge-back' ? -player.facing
              : dodgePressed === 'dodge-left' ? -1
                : dodgePressed === 'dodge-right' ? 1
                  : wantsLeft === wantsRight ? 0 : wantsRight ? 1 : -1;
          startRoll(player, rollDirection as -1 | 0 | 1, dodgePressed === 'dodge-back');
        }
        stepRoll(player);
        const nowRolling = isRolling(player);
        if (!nowRolling && this.strike === null && this.rollAttackBuffer) {
          const buffered = this.rollAttackBuffer;
          this.rollAttackBuffer = null;
          if (player.grounded && !guarding && !nowCastingMagic && !nowGrabbing && !inHitstun && !isOpeningChest) {
            if (direction !== 0) player.facing = direction;
            this.strike = startStrike(player, buffered.button === 'heavy' ? 'triangle' : 'square1');
            startedNow = true;
          }
        } else if (!nowRolling && this.rollAttackBuffer) {
          this.rollAttackBuffer.ticks -= 1;
          if (this.rollAttackBuffer.ticks <= 0) this.rollAttackBuffer = null;
        }
        nowStriking = this.strike !== null;

        // Jump cancels guard (jump out of guard)
        if (isGuarding(player) && jumpEdge && !inHitstun) {
          player.guardPhase = 'none';
          player.guardTicks = 0;
          player.parryActive = false;
        }

        // R1: on the ground with nothing else in hand, or out of the guard.
        if (counterEdge && !nowRolling && !nowCastingMagic && !nowGrabbing && !isOpeningChest && !nowStriking && player.grounded && !inHitstun && player.counterFrom === undefined) {
          if (direction !== 0) player.facing = direction;
          startCounter(player);
        }
        // Guard: only on ground, not rolling, not casting, not in hitstun, not opening chest
        if (!nowRolling && !nowCastingMagic && !nowGrabbing && !isOpeningChest && !nowStriking && wantsGuard && player.grounded && player.guardPhase === 'none' && !inHitstun) {
          startGuard(player);
        }
        stepGuard(player, wantsGuard && !nowRolling && !nowCastingMagic && !nowGrabbing && !inHitstun && !isOpeningChest && !nowStriking);
        const nowGuarding = isGuarding(player);
        // Behind the blades he turns to where the stick is held, to meet the blow; his back stays open.
        if (nowGuarding && steadyDirection !== 0 && player.counterFrom === undefined && !inHitstun) player.facing = steadyDirection;

        // Decelerate knockback during hitstun
        if (inHitstun && player.grounded) {
          const brakeAmount = CONFIG.player.brake * TICK_DT;
          if (player.vx > 0) {
            player.vx = Math.max(0, player.vx - brakeAmount);
          } else if (player.vx < 0) {
            player.vx = Math.min(0, player.vx + brakeAmount);
          }
        }

        // Lock horizontal control/facing during rolls, guard, magic, hitstun, and chest opening
        if (
          nowGuarding ||
          nowCastingMagic ||
          (nowGrabbing && player.grabPhase !== 'whiff' && !grabBreakFreeRelease) ||
          isOpeningChest ||
          nowStriking
        ) {
          player.vx = 0;
        }
        // behind his guard, the head of the Hydra pushes him along the deck until his feet hold
        if (player.slideVx !== undefined) {
          if (nowGuarding) player.vx = player.slideVx;
          player.slideVx *= CONFIG.enemy.hydra.slideFade;
          if (!nowGuarding || Math.abs(player.slideVx) < 12) delete player.slideVx;
        }
        this.closeBlock(player);
        const horizontalLocked =
          nowRolling ||
          nowGuarding ||
          inHitstun ||
          nowCastingMagic ||
          (nowGrabbing && !grabBreakFreeRelease) ||
          isOpeningChest ||
          nowStriking;
        const marginX = CONFIG.player.bounds.marginX;
        const playerMinX = (this.arenaManager && this.arenaManager.isActive())
          ? this.arenaManager.getMinX() + marginX
          : (this.mapData ? marginX : CONFIG.player.minX);
        const playerMaxX = (this.arenaManager && this.arenaManager.isActive())
          ? this.arenaManager.getMaxX() - marginX
          : (this.mapData ? this.mapData.width - marginX : CONFIG.player.maxX);
        const walks = direction !== 0 ? this.input.includes('walk') : player.walking && player.vx !== 0;
        if (walks) player.walking = true;
        else delete player.walking;
        const playerMovementParams = {
          ...CONFIG.player,
          settleSpeed: player.walking ? CONFIG.player.walkSpeed : undefined,
          minX: playerMinX,
          maxX: playerMaxX,
        };
        const canJumpEdge = jumpNow && !nowRolling && !nowGuarding && !inHitstun && !nowCastingMagic && !nowGrabbing && !isOpeningChest && !nowStriking;
        const walkStartX = player.x;
        const recoil = player.guardRecoilPx ?? 0;
        const recoilStep = player.guardPhase === 'active' && !inHitstun
          ? Math.sign(recoil) * Math.min(1.5, Math.abs(recoil))
          : 0;
        if (recoil !== 0) player.guardRecoilPx = undefined;
        if (recoilStep !== 0) player.vx = recoilStep / TICK_DT;
        stepHorizontal(
          player,
          this.input.includes('move-left'),
          this.input.includes('move-right'),
          TICK_DT,
          playerMovementParams,
          horizontalLocked,
        );
        if ((recoilStep !== 0 || (!horizontalLocked && !canJumpEdge)) && player.grounded && this.targetPhysics) {
          const gap = CONFIG.enemy.legionnaire.contactGapPx;
          const walkEndX = player.x;
          for (const target of this.targets) {
            if (hasLegionnaireBodyContact(target, player)) {
              player.x = limitContactAdvance(walkStartX, player.x, target.x, gap);
            }
          }
          if (player.x !== walkEndX) player.vx = 0;
        }
        if (recoilStep !== 0) {
          player.vx = 0;
          const remaining = recoil - recoilStep;
          if (remaining !== 0 && Math.abs(player.x - walkStartX - recoilStep) < 1e-6) {
            player.guardRecoilPx = remaining;
          }
        }
        const wantsDown = this.input.includes('move-down');
        // An air strike sets how fast Kratos falls for its next tick (hang time, a drop).
        // Between air lashes (the combo grace window) he keeps floating too.
        const graceGravity = !this.strike && this.comboGrace
          && CONFIG.combat.feel.hoverStrikes.includes(this.comboGrace.state.id as typeof CONFIG.combat.feel.hoverStrikes[number])
          ? CONFIG.combat.feel.graceAirGravity
          : 1;
        const airGrabGravity = player.grabPhase !== 'airgrab' ? null
          : player.grabTicks < CONFIG.player.grab.air.punchTick ? 0 : CONFIG.player.grab.air.fallGravity;
        const strikeGravity = airGrabGravity !== null ? airGrabGravity : this.strike && !startedNow ? strikeGravityAt(STRIKES[this.strike.id], this.strike.tick + 1) : graceGravity;
        const wasGrounded = player.grounded;
        stepVertical(
          player,
          VERTICAL_PARAMS,
          TICK_DT,
          canJumpEdge,
          this.platforms,
          nowRolling,
          nowCastingMagic && !player.grounded ? 0 : strikeGravity,
          wantsDown,
        );
        stepLandingPose(player, wasGrounded, this.strike !== null, isOpeningChest);
        // The strike started this tick stays on tick 0; later ticks step it.
        if (this.strike && !startedNow) {
          const result = stepStrike(this.strike, player, this.targets, playerMinX, playerMaxX);
          if (result.impact) {
            this.strikeImpactNotice = result.impact;
          }
          if (result.fires) {
            // Added after this tick's burn: a fire hits from the tick after it appears.
            newFires.push(...result.fires);
          }
          const blow = this.strike.id;
          this.contacts.push(...result.hits.map(({ x, y, material }) => ({ blow, material, x, y })));
          if (result.ground) this.contacts.push({ blow, material: this.floorMaterialAt(result.ground.x, result.ground.y), ...result.ground });
          if (result.done) {
            this.comboGrace = STRIKES[this.strike.id].chain ? { state: { ...this.strike }, ticks: CONFIG.combat.feel.comboGraceTicks } : null;
            this.strike = null;
          } else {
            this.strikeSeals(this.strike, player);
          }
          if (this.strike && result.hits.length > 0) {
            const def = STRIKES[this.strike.id];
            this.registerImpacts(result.hits.length);
            // A heavy blow holds the world a little longer and throws the target back.
            const isHeavy = Boolean(def.heavy || def.damage >= CONFIG.combat.feel.heavyDamage);
            this.hitstopTicks = def.hitstopTicks + (isHeavy ? CONFIG.combat.feel.heavyExtraHitstop : 0);
            const kind = isHeavy ? 'heavy' : def.air ? 'air' : 'light';
            this.strikeHitNotice = { bodies: result.hits.map(({ x, y }) => ({ x, y })), power: def.damage, kind };
            if (this.targetPhysics && !def.launch) {
              const knock = isHeavy
                ? CONFIG.combat.feel.knockbackHeavy
                : CONFIG.combat.feel.knockbackLight;
              for (const hit of result.hits) {
                // Only the last cut of a blow throws him, and away from Kratos: the earlier ones keep him in its reach.
                if (hit.last && hit.target.kind !== 'hydra' && !hit.target.isDead && hit.target.grounded && hit.target.aiState !== 'juggle') {
                  hit.target.vx = (Math.sign(hit.target.x - player.x) || this.strike.facing) * knock;
                }
              }
            }
          }
        }
        if (this.arenaManager && this.arenaManager.isActive()) {
          if (player.x < playerMinX) {
            player.x = playerMinX;
            player.vx = 0;
          } else if (player.x > playerMaxX) {
            player.x = playerMaxX;
            player.vx = 0;
          }
        }
        this.holdAtSeals(player, playerFromX, marginX);
        const boss = this.getHydra();
        if (boss) holdBeforeHydra(player, boss, playerFromX);
      }
    }

    // Fire left on the ground keeps burning, even after the strike.
    if (this.groundFires.length > 0) {
      this.groundFires = stepGroundFires(this.groundFires, this.targets, this.targetPhysics).fires;
    }
    this.groundFires.push(...newFires);

    if (this.waveManager) {
      this.waveManager.step(this.targets, this.spawnWaveEnemy.bind(this));
    }

    if (this.targetPhysics) {
      const gravity = CONFIG.player.vertical.gravity;
      const maxFallSpeed = CONFIG.player.vertical.maxFallSpeed;
      const friction = CONFIG.combat.target.groundFriction;
      const targetMargin = this.mapData ? BLOCK_BODY_MARGIN : CONFIG.combat.target.halfWidth;
      const minX = (this.arenaManager && this.arenaManager.isActive())
        ? this.arenaManager.getMinX() + targetMargin
        : (this.mapData ? 16 : CONFIG.combat.target.minX);
      const maxX = (this.arenaManager && this.arenaManager.isActive())
        ? this.arenaManager.getMaxX() - targetMargin
        : (this.mapData ? this.mapData.width - 16 : CONFIG.combat.target.maxX);

      for (let i = 0; i < this.targets.length; i += 1) {
        const target = this.targets[i];
        const fromX = target.x;
        if (target.kind === 'legionnaire') {
          stepLegionnaire(target, player, this.platforms, TICK_DT, this.targets);
          if (target.aiState === 'death' && target.aiTicks === 0) {
            this.totalKills += 1;
            this.combatPoints += 250;
            this.dropOrbs(target.x, target.y - 18, CONFIG.economy.orbs.dropPerLegionnaire);
            target.aiTicks = 1;
            if (this.waveManager) {
              this.waveManager.recordKill();
            }
          }
        } else if (target.kind === 'archer') {
          stepArcher(target, player, this.platforms, TICK_DT, this.spawnArrow.bind(this), this.archerPlace(target));
          if (target.aiState === 'death' && target.aiTicks === 0) {
            this.totalKills += 1;
            this.combatPoints += 250;
            this.dropOrbs(target.x, target.y - 18, CONFIG.economy.orbs.dropPerArcher);
            target.aiTicks = 1;
            if (this.waveManager) {
              this.waveManager.recordKill();
            }
          }
        } else if (target.kind === 'hydra') {
          const hydraRes = stepHydra(target, player, TICK_DT);
          if (hydraRes.blow) {
            this.hydraBlowNotice = hydraRes.blow;
            // whatever he was doing, he is not doing it any more
            if (hydraRes.blow.end === 'hurt') this.dropBlow();
            this.hitstopTicks = CONFIG.enemy.hydra.hitstop[hydraRes.blow.end];
          }
          if (hydraRes.slamImpact) {
            this.hydraSlamImpactNotice = true;
          }
          if (hydraRes.orbsSpawned) {
            this.totalKills += 1;
            this.combatPoints += 250;
            const { red, need } = CONFIG.enemy.hydra.dropOrbs;
            this.dropNeededOrbs(target.x, target.y - 30, red, need);
            this.hydraDefeatedNotice = true;
          }
        }

        if (target.hitstunTicks > 0) {
          target.hitstunTicks -= 1;
        }

        if (target.kind !== 'hydra') {
          const nextX = target.x + target.vx * TICK_DT;
          target.x = player
            ? limitLegionnaireMotionAtPlayer(
                target,
                player,
                nextX,
                CONFIG.enemy.legionnaire.contactGapPx,
              )
            : nextX;
          if (target.x !== nextX) target.vx = 0;
          // Si el enemigo fue arponeado hacia Kratos (Orion's Harpoon), frena su tracción frente a Kratos para estrellarse a sus pies
          if (
            player &&
            target.aiState === 'juggle' &&
            target.vy > 100 &&
            target.vx * player.facing < 0 &&
            (target.x - player.x) * player.facing <= 18 &&
            // (not whoever the Toss flung away behind Kratos)
            (target.x - player.x) * player.facing > -18
          ) {
            target.x = player.x + player.facing * 18;
            target.vx = 0;
          }
          // Si el enemigo fue lanzado como proyectil humano (□ en agarre), derriba a otros enemigos en su trayectoria
          const thrownBody = target.thrownDead === true && !target.grounded;
          if ((target.aiState === 'juggle' || thrownBody) && Math.abs(target.vx) >= THROWN_SPEED) {
            for (let j = 0; j < this.targets.length; j += 1) {
              const other = this.targets[j];
              if (!canBeBowledOver(other, target)) continue;
              if (Math.abs(other.x - target.x) <= 24 && Math.abs(other.y - target.y) <= 28) {
                // a soldier thrown by the Toss knocks another one down: a Toss blow of the circle grammar
                if (!this.hitWithBody(other, target, 'toss')) {
                  other.aiState = 'knockdown';
                  other.aiTicks = 0;
                  other.grounded = true;
                  other.vx = Math.sign(target.vx) * 60;
                  other.vy = 0;
                }
              }
            }
          }
          if (target.grounded) {
            if (target.vx > 0) {
              target.vx = Math.max(0, target.vx - friction * TICK_DT);
            } else if (target.vx < 0) {
              target.vx = Math.min(0, target.vx + friction * TICK_DT);
            }
          }
          this.holdAtSeals(target, fromX, targetMargin);
          if (target.x < minX) {
            const { vx } = target;
            target.x = minX;
            target.vx = 0;
            this.crashIntoSeal('left', target, vx);
          } else if (target.x > maxX) {
            const { vx } = target;
            target.x = maxX;
            target.vx = 0;
            this.crashIntoSeal('right', target, vx);
          }

          // An archer past the edge of his platform, pushed or dead, has nothing under his feet (in a hold, Kratos has him).
          // A legionnaire finds it out by himself (`stepLegionnaire`).
          if (target.kind === 'archer' && target.grounded && target.aiState !== 'grabbed' && this.platforms.length > 0
            && !this.platforms.some((p) => p.yTop === target.y && target.x >= p.x1 && target.x <= p.x2)) {
            target.grounded = false;
          }
          if (!target.grounded) {
            target.vy = Math.min(target.vy + gravity * TICK_DT, maxFallSpeed);
            const fromY = target.y;
            target.y += target.vy * TICK_DT;
            for (let p = 0; p < this.platforms.length; p += 1) {
              const platform = this.platforms[p];
              if (target.x >= platform.x1 && target.x <= platform.x2) {
                if (target.vy >= 0 && fromY <= platform.yTop && target.y >= platform.yTop) {
                  const wasHarpoonSlam =
                    target.aiState === 'juggle' &&
                    target.vy >= 280 &&
                    player !== undefined &&
                    (target.vx * player.facing < 0 || Math.abs((target.x - player.x) * player.facing - 18) < 1);
                  const wasDrivenDown = target.drivenDown === 'falling' && target.aiState === 'juggle';
                  delete target.drivenDown;
                  target.y = platform.yTop;
                  target.vy = 0;
                  target.grounded = true;
                  if (target.aiState === 'spawning') {
                    target.aiState = target.kind === 'archer' ? 'reposition' : 'approach';
                    target.aiTicks = 0;
                  } else if (target.thrownDead && target.isDead) {
                    target.vx = 0;
                    this.strikeImpactNotice = {
                      x: target.x,
                      y: target.y,
                      dust: [target.x - 12, target.x + 12],
                      shake: { px: 3, ticks: 5 },
                    };
                  } else if (target.aiState === 'juggle' && (target.kind === 'legionnaire' || wasDrivenDown)) {
                    const wasThrownFlight = Math.abs(target.vx) >= 120;
                    target.aiState = 'knockdown';
                    target.aiTicks = 0;
                    target.vx = 0;
                    if ((wasHarpoonSlam || wasDrivenDown) && !target.isDead) {
                      const killedBySlam = damageEnemy(target, CONFIG.player.grab.air.slamDamage, CONFIG.enemy.legionnaire.knockdownTicks);
                      this.registerImpacts(1);
                      if (killedBySlam) {
                        target.aiState = 'death';
                        target.aiTicks = 0;
                        target.isDead = true;
                      } else {
                        // Death Bounce (GoW 1 guide): the slammed enemy bounces back up, so Circle
                        // can grab and slam him again; left alone he falls and goes down as usual.
                        target.aiState = 'juggle';
                        target.aiTicks = 0;
                        target.grounded = false;
                        target.vy = -CONFIG.player.grab.harpoonBounceVy;
                        target.vx = 0;
                      }
                      // (killed by it, he stays as he landed)
                      if (wasDrivenDown) target.drivenDown = 'bounced';
                      // the Harpoon's deck slam is a slam of the circle grammar: same freeze and shake as the grab's slam
                      const slamShake = CONFIG.player.grab.shake.slam;
                      this.hitstopTicks = Math.max(this.hitstopTicks, CONFIG.player.grab.hitstop.slam);
                      this.strikeImpactNotice = {
                        x: target.x,
                        y: target.y,
                        dust: [target.x - 10, target.x + 10],
                        shake: { px: slamShake.px, ticks: Math.round((slamShake.ms * 60) / 1000) },
                      };
                      this.strikeHitNotice = { bodies: [{ x: target.x, y: target.y - 10 }], power: 25, kind: 'heavy' };
                      this.contacts.push({ blow: 'harpoonSlam', material: this.floorMaterialAt(target.x, target.y), x: target.x, y: target.y });
                    } else if (wasThrownFlight) {
                      this.strikeImpactNotice = {
                        x: target.x,
                        y: target.y,
                        dust: [target.x - 12, target.x + 12],
                        shake: { px: 3, ticks: 5 },
                      };
                    }
                  } else if (target.kind === 'archer' && target.aiState === 'juggle') {
                    target.aiState = 'hitstun';
                    target.hitstunTicks = 12;
                    target.aiTicks = 0;
                  }
                  break;
                }
              }
            }
          }
        }
      }
    }

    const acts = { strike: this.strike, openingChest: this.chests.some((c) => c.state === 'opening') };
    this.contacts.push(...stepArrows(this.arrows, player, this.targets, TICK_DT, this.mapData?.width, this.mapData?.groundY, acts));
    if (this.arenaManager && this.arenaManager.isActive()) {
      const minX = this.arenaManager.getMinX();
      const maxX = this.arenaManager.getMaxX();
      for (let i = 0; i < this.arrows.length; i += 1) {
        const arrow = this.arrows[i];
        if (arrow.active && (arrow.x <= minX || arrow.x >= maxX)) {
          arrow.active = false;
          const side = arrow.x <= minX ? 'left' : 'right';
          if (this.hitSeal(side, 'arrow', arrow.y)) arrow.x = side === 'left' ? minX : maxX;
        }
      }
    }
    // Damage is read before the orbs arrive: a green one healing on the same tick must not hide it from the hit chain.
    const playerAfterHp = player?.hp;
    stepOrbs(this.orbs, player, TICK_DT, this.orbsCollected);
    stepChests(this.chests, player, this.input);

    const activatedChk = stepCheckpoints(this.checkpoints, player, this.activeCheckpointId);
    if (activatedChk) {
      this.activeCheckpointId = activatedChk.id;
      if (player) {
        this.savedPlayerData = capturePlayerData(player);
      }
      for (const chest of this.chests) {
        if (chest.state === 'open') {
          this.savedOpenedChestIds.add(chest.id);
        }
      }
      this.checkpointActivatedNotice = activatedChk.name;
    }

    const waveState = this.waveManager ? this.waveManager.getState(this.targets) : null;
    if (this.blocks.length > 0) this.stepBlocks(waveState);
    else this.arenaManager?.step(waveState);

    if (this.mapData && player) {
      const fightScrollX = this.arenaManager?.isActive() ? this.blocks[this.blockIndex].scrollX : null;
      this.cameraX = computeCameraScrollX(player.x, this.cameraX, fightScrollX, this.mapData.camera);
    } else {
      this.cameraX = 0;
    }

    if (this.flowState === 'playing') {
      const hydra = this.entities.find((e) => e.kind === 'hydra');
      // The level is won once the Hydra has fallen and her last orb has reached Kratos.
      // (as the boss of a block, the block is the one that ends)
      if (this.mapData && this.blocks.length === 0 && hydra && hydra.isDead && player && this.orbs.length === 0 && (player.x >= 1280 || hydra.aiTicks >= 30)) {
        this.triggerVictory();
      }
    }

    if (playerBeforeHp !== undefined && playerAfterHp !== undefined && playerAfterHp < playerBeforeHp) {
      this.resetImpactChain();
    }
    if (player) {
      this.playerLastHp = player.hp;
    }

    this.tick += 1;
  }

  snapshot(): SimulationSnapshot {
    const waveState = this.waveManager ? this.waveManager.getState(this.targets) : undefined;
    const arenaState = this.arenaManager ? this.arenaManager.getState() : undefined;
    const player = this.peekEntity(PLAYER_ID);
    const qtePrompt =
      player && player.grabTargetId && player.qteAction
        ? {
            targetId: player.grabTargetId,
            action: player.qteAction,
            ticksRemaining: player.qteTicksLeft,
            maxTicks: player.qteMaxTicks,
          }
        : null;
    const currentSegment = this.mapData
      ? getSegmentAtX(this.mapData, player?.x ?? 0)
      : undefined;
    const hydra = this.entities.find((e) => e.kind === 'hydra');
    const bossPayload = hydra
      ? {
          bossHp: hydra.hp,
          bossMaxHp: hydra.maxHp,
          bossState: hydra.aiState,
          bossName: CONFIG.presentation.hud.boss.name,
        }
      : {};
    const payload = {
      frame: this.tick,
      timeMs: this.timeMs,
      flowState: this.flowState,
      entities: this.entities.map((entity) => ({ ...entity })),
      orbs: this.orbs.map((orb) => ({ ...orb })),
      arrows: this.arrows.map((arrow) => ({ ...arrow })),
      chests: this.chests.map((chest) => ({ ...chest })),
      checkpoints: this.checkpoints.map((chk) => ({ ...chk })),
      activeCheckpointId: this.activeCheckpointId,
      ...(waveState ? { wave: waveState } : {}),
      ...(arenaState ? { arena: arenaState } : {}),
      ...(this.blockArenas.length > 0 ? { seals: this.peekSeals() } : {}),
      ...(this.altar ? { altar: this.altar } : {}),
      ...(this.mapData
        ? {
            cameraX: this.cameraX,
            segmentId: currentSegment?.id,
            segmentName: currentSegment?.name,
          }
        : {}),
      ...bossPayload,
      stats: this.getCombatStats(),
      ...(this.strike ? { strike: { ...this.strike, hits: [...this.strike.hits] } } : {}),
      ...(this.groundFires.length > 0 ? { groundFires: this.groundFires.map((f) => ({ ...f, hits: [...f.hits] })) } : {}),
      hitstopTicks: this.hitstopTicks,
      ...(qtePrompt ? { qtePrompt } : {}),
      input: [...this.input],
    };
    return {
      ...payload,
      checksum: checksumOf(payload),
    };
  }
}

function limitLegionnaireMotionAtPlayer(
  enemy: EntityState,
  player: EntityState,
  nextX: number,
  gap: number,
): number {
  return hasLegionnaireBodyContact(enemy, player)
    ? limitContactAdvance(enemy.x, nextX, player.x, gap)
    : nextX;
}

function hasLegionnaireBodyContact(enemy: EntityState, player: EntityState): boolean {
  return enemy.kind === 'legionnaire' && enemy.grounded && player.grounded &&
    !enemy.isDead && !player.isDead && player.grabPhase === 'none' &&
    player.magicPhase === 'none' && Math.abs(enemy.y - player.y) <= 32 &&
    !['death', 'juggle', 'knockdown', 'get_up', 'grabbed', 'hitstun'].includes(enemy.aiState);
}

/** Clip only the mover's advance. An existing overlap can be exited, not deepened. */
function limitContactAdvance(startX: number, nextX: number, otherX: number, gap: number): number {
  const side = Math.sign(startX - otherX);
  const distance = Math.abs(startX - otherX);
  const limit = Math.min(distance, gap);
  return side !== 0 && (nextX - otherX) * side < limit
    ? otherX + side * limit
    : nextX;
}

/** Ticks a direction must be held before a combo link turns toward it. */
/** Whether `body`, swung or thrown by the Toss, can still crash into `other` (once per Toss; the hydra is too big). */
function canBeBowledOver(other: Readonly<EntityState>, body: Readonly<EntityState>): boolean {
  return (
    other.id !== body.id &&
    other.id !== PLAYER_ID &&
    !other.isDead &&
    other.aiState !== 'death' &&
    other.kind !== 'hydra' &&
    !body.attackHits.includes(other.id)
  );
}

/** Left or right held (-1 / 1), or neither or both (0). */
function heldDirection(input: readonly GameAction[]): HeldDirection {
  const left = input.includes('move-left');
  const right = input.includes('move-right');
  return left === right ? 0 : right ? 1 : -1;
}
