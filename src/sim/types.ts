import type { AltarState } from './altar';
import type { HydraBody } from './hydraBody';
import type { SealState } from './seal';
import type { StrikeEntry, StrikeId } from './strike';

export type GameAction =
  | 'move-left'
  | 'move-right'
  | 'move-down'
  /** The stick only lightly tilted: with a direction, Kratos walks. */
  | 'walk'
  | 'jump'
  | 'light-attack'
  | 'heavy-attack'
  | 'grab'
  | 'magic'
  | 'dodge'
  | 'dodge-forward'
  | 'dodge-back'
  | 'dodge-left'
  | 'dodge-right'
  | 'guard'
  | 'counter'
  | 'context-action'
  | 'pause'
  | 'restart';

export const DOMAIN_ACTIONS: readonly GameAction[] = [
  'move-left',
  'move-right',
  'move-down',
  'walk',
  'jump',
  'light-attack',
  'heavy-attack',
  'grab',
  'magic',
  'dodge',
  'dodge-forward',
  'dodge-back',
  'dodge-left',
  'dodge-right',
  'guard',
  'counter',
  'context-action',
  'pause',
  'restart',
];

const ACTION_ORDER: Record<GameAction, number> = DOMAIN_ACTIONS.reduce(
  (acc, action, index) => {
    acc[action] = index;
    return acc;
  },
  {} as Record<GameAction, number>,
);

export function sortActions(actions: readonly GameAction[]): GameAction[] {
  const len = actions.length;
  if (len === 0) {
    return [];
  }
  if (len === 1) {
    return [actions[0]];
  }
  let strictlyOrdered = true;
  let prevOrder = ACTION_ORDER[actions[0]];
  for (let i = 1; i < len; i += 1) {
    const order = ACTION_ORDER[actions[i]];
    if (order <= prevOrder) {
      strictlyOrdered = false;
      break;
    }
    prevOrder = order;
  }
  if (strictlyOrdered) {
    return [...actions];
  }
  return [...new Set(actions)].sort((a, b) => ACTION_ORDER[a] - ACTION_ORDER[b]);
}

export const PLAYER_ID = 'player';

/**
 * Fire burning on the ground from world x `x0` to `x1` at ground `y`,
 * `heightPx` tall, for `ticks` (it has burned `age`). Enemies standing in it
 * are hit once each (and lifted when targets have physics); `hits` are the
 * ids already hit.
 */
export interface GroundFireState {
  x0: number;
  x1: number;
  y: number;
  heightPx: number;
  ticks: number;
  age: number;
  damage: number;
  hitstunTicks: number;
  liftVy: number;
  hits: string[];
}

/** Kratos' strike in progress (`src/sim/strike.ts`), as the view reads it. */
export interface StrikeSnapshot {
  id: StrikeId;
  /** Ticks since the strike started (0 on its first tick). */
  tick: number;
  /** World x of the feet at the strike's start, kept in step with the body. */
  originX: number;
  facing: -1 | 1;
  /** Ids already hit by this strike. */
  hits: string[];
  /** Harpoon only: Kratos threw it up from the deck. */
  fromDeck?: true;
  /** The attack was pressed again early: the chained strike starts when its window opens. */
  queued: boolean;
  /** Direction held with the queued press: the next strike turns that way. */
  queuedDirection?: -1 | 1;
  /** How far Kratos steps in, over the blow, after a soldier the previous one drove out of reach (px). */
  stepPx?: number;
  /** The queued press was triangle: the chain's `heavy` strike starts. */
  queuedHeavy?: boolean;
  /** Squares pressed since the combo began, also the ones that have not come out: they decide what triangle gives. */
  squaresPressed?: number;
  /** The queued press was circle (grab): the chain's `grab` strike starts (Orion's Harpoon). */
  queuedGrab?: boolean;
  /** The strike this one chained from (absent when it started on its own). */
  entry?: StrikeEntry;
}

export interface EntityState {
  id: string;
  kind: 'player' | 'legionnaire' | 'dummy' | 'archer' | 'hydra';
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: -1 | 1;
  grounded: boolean;
  coyoteTicks: number;
  jumpBufferTicks: number;
  /**
   * Upward impulses applied since the entity last touched a surface. `0` means
   * the ground jump is still available; the air jump needs a fresh `jump`
   * press while airborne.
   */
  jumpsUsed: number;
  /** Enemy-only: ids already hit by the current legionnaire slash. */
  attackHits: string[];
  /** Facing fixed when a legionnaire commits to its current slash. */
  attackFacing?: -1 | 1;
  blockedSlash?: boolean;
  /** Legionnaire-only: his wait is over and he walks in to strike, instead of stopping at the stand-off distance. */
  closingIn?: boolean;
  /** Enemy-only: hydra attack cycle (`ATTACKS` of `hydra.ts`). */
  attackChain: number;
  /** Enemy-only: hydra HP at its last stagger. */
  heavyHoldTicks: number;
  /** Ticks left of the entity's hit reaction. */
  hitstunTicks: number;
  /**
   * Roll (dodge) state. Active when rollPhase !== 'none'; ticks count from
   * phase start. invulTicks counts down while entity is invulnerable.
   */
  rollPhase: 'none' | 'active' | 'recovery';
  rollTicks: number;
  invulTicks: number;
  guardPhase: 'none' | 'startup' | 'active' | 'recovery';
  guardTicks: number;
  parryActive: boolean;
  /** Successful contacts, independent of the parry input window. */
  parryContacts?: number;
  /** While R1 (the counter) is out: `parryContacts` as it was pressed. Missing the rest of the time. */
  counterFrom?: number;
  /** Set while he walks (light tilt of the stick): he plays the walk instead of the run. */
  walking?: true;
  /** Signed guard recoil distance still to travel, in logical pixels. */
  guardRecoilPx?: number;
  /** Successful normal blocks against legionnaires, for presentation. */
  legionnaireBlocks?: number;
  /** Ticks left of elastic landing impact absorption; 0 = normal presentation. */
  landingTicks: number;
  /** Ticks left of Kratos drawn crouched after landing (`stepLandingPose`). */
  crouchTicks?: number;
  aiState:
    | 'idle'
    | 'patrol'
    | 'approach'
    | 'guard'
    | 'windup'
    | 'slash'
    | 'heavy_windup'
    | 'heavy_slash'
    | 'recover'
    | 'hitstun'
    /** In the air because of Kratos: only his blows and throws set it, and Circle from the deck looks for it. */
    | 'juggle'
    | 'knockdown'
    | 'get_up'
    | 'grabbed'
    | 'weakened'
    | 'death'
    | 'reposition'
    | 'aim'
    | 'shoot'
    | 'spawning'
    | 'hydra_rise'
    | 'hydra_idle'
    | 'hydra_roar'
    | 'hydra_bite'
    | 'hydra_coil'
    | 'hydra_slam'
    | 'hydra_stuck'
    | 'hydra_back'
    | 'hydra_loose'
    | 'hydra_spent'
    | 'hydra_dazed'
    | 'hydra_stagger'
    | 'hydra_held'
    | 'hydra_defeat';
  aiTicks: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  magicPhase: 'none' | 'startup' | 'active' | 'recovery';
  magicTicks: number;
  /** Enemy IDs already reached by the expanding ground wave of the current cast. */
  magicHitIds?: string[];
  /** Active tick at which each enemy can be shocked again by the current cast. */
  magicNextHitTick?: Record<string, number>;
  /** Kratos-only: `false` until the altar gives him the *Ira de Poseidón*; without it, he has it from the start. */
  magicUnlocked?: boolean;
  /** Last press made as the wave dies: it runs as soon as the recovery can be cut (`leaveMagic`). */
  magicBuffer?: GameAction;
  grabPhase: 'none' | 'whiff' | 'hold' | 'pummel' | 'floorhold' | 'stab' | 'slam' | 'throw' | 'break' | 'recovery' | 'finisher_qte' | 'finisher_slam' | 'airgrab' | 'hydra';
  /** What Kratos is doing in the finisher of the Hydra (`grabPhase` 'hydra'), and where he was as it began. */
  finisherMove?: 'leap' | 'plunge' | 'wrench' | 'heave' | 'nail' | 'call';
  finisherFromX?: number;
  /** Where the wound of the Hydra was as he let go of her head, and how the head leaned. */
  finisherOff?: { x: number; y: number; tilt: number };
  /** Kratos, thrown by a blow of the Hydra: ticks since then; gone once he is back on his feet. */
  reelTicks?: number;
  /** Kratos, pushed along the deck behind his guard (px/s). */
  slideVx?: number;
  grabTicks: number;
  grabTargetId: string | null;
  /** Taps of the Circle chain so far: 1..3 punches, 4 the throw to the floor, 5..8 the stabs. */
  grabPummelCount?: number;
  grabAdvancePx?: number;
  /** A follow-up pressed while a punch was landing (or frozen by its hitstop): it is used as soon as he holds the victim again. */
  grabBuffer?: GameAction | null;
  grabBufferTicks?: number;
  /** Side (1 right, -1 left) the spin of the Toss lets the soldier go on; Kratos' `facing` turns with the soldier. */
  grabTossSide?: 1 | -1;
  /** True in the recovery that ends a Toss or a Rip: unlike the other recoveries, a press cuts it short. */
  grabOpenRecovery?: boolean;
  /** Ticks since Kratos arrived at the victim in the lunge (the soldier is lifted over the next few ticks). */
  grabLiftTicks?: number;
  /** Remaining ticks of the enemy's break-free push after a grab expires. */
  grabBreakFreeTicks?: number;
  /** The victim of a Circle grab lies on the floor under Kratos (after the throw to the floor). */
  heldLying?: boolean;
  /** Killed by the throw of the Toss: the body keeps flying until it lands. */
  thrownDead?: boolean;
  /** Punched down out of the air grab: until he hits the deck nothing catches him again; then he bounces, lying. */
  drivenDown?: 'falling' | 'bounced';
  /** Enemy-only: how far he notices Kratos while the block that sent him is closed; without it, as his kind does. */
  alertRange?: number;
  /** Archers: height of the platform they shoot from; up there they do not walk. */
  post?: number;
  /** Foot soldiers of the level: the horde he came with, from 0. Each one presses harder (`temperOf`). */
  horde?: number;
  /** Torn in two by the Rip (○ then △): the presentation draws the two halves instead of the body. */
  ripped?: boolean;
  qteAction: GameAction | null;
  qteTicksLeft: number;
  qteMaxTicks: number;
  /** Kratos, in the finisher of the Hydra: which of its buttons is next. */
  qteStep?: number;
  /** Hydra: where her head waits, on the deck. */
  homeX?: number;
  homeY?: number;
  /** Hydra: where a blow takes the joint of her head, from `homeX`, `homeY`; what she does after it stays there. */
  aim?: { x: number; y: number };
  /** Hydra: her neck and her head on this tick and on the last one (`hydraBody.ts`). */
  body?: HydraBody;
  /** Hydra: what she did before, when a state has a track for each. */
  cameFrom?: 'high' | 'low' | 'bite' | 'slam';
  bitesLeft?: number;
  /** Hydra: furious, since the first finisher. */
  fury?: boolean;
  /** Blows do not take a boss below this: from there on it is the finisher's. */
  hpFloor?: number;
  /** Hydra: stabs of the finisher taken, and the buttons of the last one. */
  wounds?: number;
  finisherOrder?: readonly GameAction[];
  dropThroughTicks: number;
  attackCooldownTicks: number;
  hurtInvulTicks: number;
  isDead: boolean;
  redOrbs: number;
  gorgonEyes: number;
  gorgonUpgrades: number;
  phoenixFeathers: number;
  phoenixUpgrades: number;
}

/** What something is made of, for the sound of a blow on it. */
export type Material = 'flesh' | 'steel' | 'stone' | 'wood';

/** What lands: one of Kratos' strikes, his hands, his guard, or a body or an arrow in flight. */
export type Blow =
  | StrikeId | 'harpoonSlam' | 'punch' | 'stab' | 'rip' | 'slam' | 'counter' | 'guard' | 'body' | 'arrow';

/** A blow that has landed at (x, y), and on what. */
export interface ContactNotice {
  blow: Blow;
  material: Material;
  x: number;
  y: number;
}

/** Something of the fight has landed on the closed seal of that side, at (x, y): the view adds sparks, a shake and a sound. */
export interface SealStrikeNotice {
  side: 'left' | 'right';
  kind: 'blade' | 'body' | 'arrow';
  x: number;
  y: number;
}

export interface ArrowState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  reflected: boolean;
  ageTicks: number;
  active: boolean;
  /** It ended on Kratos (hit, guard or dodge): `x`, `y` is where, with its head just inside the drawing of him. */
  touched?: true;
}

export interface OrbState {
  id: string;
  type: 'red' | 'green' | 'blue';
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  ageTicks: number;
  /** Age at which it stops hanging in the air and flies to Kratos. */
  hangTicks: number;
  /** How far its flight still leans to one side of the straight line to Kratos (radians); it dies down as it flies. */
  swing: number;
  absorbed: boolean;
}

export interface WaveState {
  waveIndex: number;
  totalWaves: number;
  phase: 'spawning' | 'combat' | 'cleared' | 'complete';
  phaseTicks: number;
  enemiesRemaining: number;
  totalKills: number;
}

export interface ArenaState {
  active: boolean;
  minX: number;
  maxX: number;
  dissipateTicks: number;
  alpha: number;
}

export interface ChestState {
  id: string;
  type: 'gorgon_eye' | 'phoenix_feather' | 'red_orbs' | 'green_health';
  x: number;
  y: number;
  state: 'closed' | 'opening' | 'open';
  openProgressTicks: number;
  itemAbsorbed: boolean;
}

export interface CheckpointState {
  id: string;
  x: number;
  y: number;
  name: string;
  active: boolean;
}

export interface SavedPlayerData {
  maxHp: number;
  hp: number;
  maxMp: number;
  mp: number;
  redOrbs: number;
  gorgonEyes: number;
  gorgonUpgrades: number;
  phoenixFeathers: number;
  phoenixUpgrades: number;
  magicUnlocked?: boolean;
}

export type GameFlowState = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export interface CombatStats {
  totalKills: number;
  redOrbs: number;
  points: number;
  chestsOpened: number;
  totalChests: number;
  rank: string;
  impactCount: number;
  orbMultiplier: number;
}

export interface QtePromptState {
  targetId: string;
  action: GameAction;
  ticksRemaining: number;
  maxTicks: number;
}

export interface SimulationSnapshot {
  frame: number;
  timeMs: number;
  flowState: GameFlowState;
  entities: EntityState[];
  orbs: OrbState[];
  arrows: ArrowState[];
  chests: ChestState[];
  checkpoints?: CheckpointState[];
  activeCheckpointId?: string | null;
  wave?: WaveState;
  arena?: ArenaState;
  /** The seals of every block, in order; absent in a scenario without blocks. */
  seals?: SealState[];
  /** The altar of Poseidon; absent in a scenario without one. */
  altar?: AltarState;
  cameraX?: number;
  segmentId?: number;
  segmentName?: string;
  bossHp?: number;
  bossMaxHp?: number;
  bossState?: string;
  bossName?: string;
  stats?: CombatStats;
  /** Kratos' strike in progress, absent when he is not striking. */
  strike?: StrikeSnapshot;
  /** Fire left burning on the ground by strikes (Plume), outliving them. */
  groundFires?: GroundFireState[];
  /** Ticks the world stays frozen after a strike connects (0 = running). */
  hitstopTicks: number;
  /** Active QTE prompt during contextual finisher, absent when not in QTE. */
  qtePrompt?: QtePromptState | null;
  input: GameAction[];
  checksum: string;
}

export interface TraceFrame {
  frame: number;
  actions: GameAction[];
}

export type InputTrace = TraceFrame[];

export interface PresentationMetrics {
  fps: number;
  frameDeltaMs: number;
  displayObjects: number;
}

export interface HarnessMetrics extends PresentationMetrics {
  ticks: number;
  simulationTimeMs: number;
  entities: number;
  activeEffects: number;
}
