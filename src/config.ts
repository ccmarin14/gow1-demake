import { deriveScaleReference } from './scale';

export const TICK_RATE = 60;
export const TICK_MICROS = Math.floor(1_000_000 / TICK_RATE);

const INTERNAL_WIDTH = 480;
const INTERNAL_HEIGHT = 270;
/** Character canvas (px). Single source: the manifest and the scale reference read it. */
export const PLAYER_SPRITE_WIDTH = 64;
export const PLAYER_SPRITE_HEIGHT = 56;
/**
 * Physical bounds of the player, deliberately independent of the sprite canvas:
 * redrawing the art with a different canvas must not move walls or the jump
 * ceiling. `marginX` covers the half width of Kratos' body (the idle stance
 * spans 16 px each side of the anchor), so the body stops before the edge.
 */
const PLAYER_BOUNDS = {
  /** Distance kept from the screen edge, the level edges and arena barriers. */
  marginX: 20,
  /** Highest `y` the feet may reach (jump ceiling). */
  ceilingY: 59,
} as const;

// Kept as a named constant so CONFIG.player and CONFIG.scale read the same
// source: the reference scale is derived, never hand-copied.
const PLAYER = {
// The original runs 4 of his heights a second (3.7 to 4.3 on the video): 176 to 204 px/s here, by his running and by his
// standing height. The low end, because our stride is drawn half as long as his and the legs keep the pace of the ground.
maxSpeed: 176,
// With the stick only lightly tilted. There is no footage of it to measure.
walkSpeed: 60,
accel: 1050,
brake: 1650,
minX: PLAYER_BOUNDS.marginX,
maxX: INTERNAL_WIDTH - PLAYER_BOUNDS.marginX,
bounds: PLAYER_BOUNDS,
/**
 * Air control (px/s^2): weaker than on the ground so a jump keeps its
 * momentum. Releasing the input drifts to a stop instead of halting in place.
 */
airControl: {
  accel: 700,
  brake: 350,
},
sprite: {
  width: PLAYER_SPRITE_WIDTH,
  height: PLAYER_SPRITE_HEIGHT,
  anchorX: 0.5,
  anchorY: 1,
},
run: {
  // The frame count comes from `RUN_KEYS` (src/assets/manifest.ts); it is not
  // repeated here so cadence cannot drift from the clip.
  // Cadence is derived from stride, never hand-tuned. `frameRate` is the
  // cadence the clip was drawn for, `stridePx` is how far the body travels
  // in one full cycle. Playing at `speed / stridePx` cycles per second is the
  // no-slide rule: one loop must cover one stride of ground.
  // The 8 frames sample the jog clip of the model with its whole swing of the legs (scripts/pose_render/gait.py).
  frameRate: 15,
  // The planted foot goes back 15.5 px from one frame to the next, times eight: the flight covers the rest of the ground.
  stridePx: 124,
  // Under 58 px/s, the first instants of a run, the legs no longer slow down with him.
  minTimeScale: 0.25,
  maxTimeScale: 2,
  idleSpeedThreshold: 1,
},
/** His own walk, 8 frames (`WALK_KEYS`), always with a foot on the deck. */
walk: {
  // The planted foot goes back 5.5 px from one frame to the next, times eight.
  stridePx: 44,
},
idle: {
  // Tired panting: one breath (exhale, mid, inhale, mid) per second.
  frameRate: 4,
},
air: {
  frameRate: 6,
},
vertical: {
  gravity: 1000,
  jumpSpeed: 291.2,
  airJumpSpeed: 273,
  maxFallSpeed: 560,
  coyoteMs: 80,
  /** Ticks Kratos is drawn crouched as he lands, if nothing is pressed: it holds back no button. */
  landingPoseTicks: 9,
  jumpBufferMs: 100,
  // Total upward impulses available before touching ground again. `2` keeps
  // the ground jump and adds one air jump (double jump) on a fresh press.
  maxJumps: 2,
  topY: PLAYER_BOUNDS.ceilingY,
},
/** Weapon identity. */
weapon: {
  id: 'blades-of-chaos',
  name: 'Cuchillas del Caos',
},
dodge: {
  // Roll impulse speed. The roll *duration* is not declared here: it lives in
  // `ROLL_TICKS` / `ROLL_INVUL_TICKS` below, which are the single source of
  // truth consumed by `src/sim/roll.ts` and `src/main.ts`.
  //
  // 300 px/s * (19/60) s = 95 px, 2.4 times his fighting height. The original
  // covers 2.4 to 3.2 in 22 ticks (one take): the low end, to go with the run.
  rollSpeed: 300,
},
guard: {
  startupTicks: 2,
  parryWindowTicks: 6,
  recoveryTicks: 4,
  /**
   * R1, the counter (D-65). It turns blows away from the press on, for a little longer than the guard tapped in time,
   * but it does not block after that: with no blow to turn away, Kratos stays open and stuck for `missTicks`.
   */
  counter: { windowTicks: 8, missTicks: 18 },
},
grab: {
  /** Maximum forward reach to latch onto an enemy (px). */
  reachPx: 64,
  /** Forward lunge velocity when initiating grab or on whiff (px/s). */
  lungeSpeedPx: 95,
  /**
   * Maximum forward advance during grab-lunge step (px): `reachPx - holdDistancePx`, so Kratos covers the whole gap
   * from any distance in reach (it was 26: beyond 48 px the victim was pulled up to 16 px towards him in one tick).
   */
  lungeMaxAdvancePx: 42,
  /** Number of ticks spent physically lunging forward during grab start (~33 ms). */
  lungeTicks: 2,
  /** Maximum vertical alignment offset to allow grab (px). */
  verticalReachPx: 20,
  /** Ticks a follow-up pressed during a punch waits for the hold (a press ~12 ticks into a punch used to be lost). */
  followUpBufferTicks: 24,
  /** Px per tick Kratos covers while he closes the gap to the victim after the grab connects (the lunge). */
  lungeStepPx: 6,
  /** Where the victim lies under Kratos' knee, in front of his feet (px): the floor stabs land on the middle of the body. */
  lyingOffsetPx: 0,
  /** Fixed horizontal separation between Kratos and the victim during hold (px). */
  holdDistancePx: 22,
  /** Total recovery ticks when grab whiffs with no target in reach (~530 ms at 60 Hz). */
  whiffTicks: 32,
  /** Ticks spent physically stepping forward during whiff before braking (~200 ms). */
  whiffLungeTicks: 12,
  /** Ticks spent holding the victim while waiting for player decision □ / △ / ○ (~2.0 s at 60 Hz). */
  holdTicks: 120,
  /** Ticks the victim spends forcing Kratos away before resuming guard. */
  breakFreeTicks: 4,
  /** Backward impulse applied to Kratos when the victim breaks free (px/s). */
  breakFreePlayerVx: 150,
  /** Forward impulse applied to the victim while breaking free (px/s). */
  breakFreeEnemyVx: 90,
  /**
   * Grab 1 (Circle tapped repeatedly), as the user remembers it from GoW 1: Kratos holds the
   * victim up with one hand and punches him 3 times, throws him to the floor (the deck slam,
   * `damage` below), then stabs him 4 times with the blade; the last stab always kills.
   * One tap per blow. The damage split is the team's choice (3x5 + 25 + 4x5 = 60, one legionnaire), but
   * the last stab kills whatever the victim's HP, so the chain always ends the grab.
   */
  chain: {
    punches: 3,
    punchDamage: 5,
    punchTicks: 14,
    stabs: 4,
    stabDamage: 5,
    /**
     * A furious burst (the user: "con rabia, con fuerza, chan, chan, chan"; it was 21 ticks per stab and read as a
     * chore): the blade goes down in one tick and goes in at `stabImpactTick`, stays in for `stabImpactTick + 1`
     * and is ripped out while it rises again, all in `stabTicks`. No rest with the blade up between stabs.
     */
    stabTicks: 6,
    stabImpactTick: 2,
    /** Ticks Kratos takes to get up from his knee after the last stab (or after nobody follows the chain). */
    getUpTicks: 12,
    /**
     * After the deck slam Kratos stabs the fallen victim on his own (the user: "no debo presionar círculo muchas
     * veces"): before each of the four stabs he raises the blade for this many ticks. The burst speeds up (the
     * first one a bit slower, then faster) and the fourth (killing) one is the accent: the blade is held overhead
     * a beat longer (ta, ta-ta, TAAA). With the stab and its hitstop that is 12, 11 and 14 ticks between impacts
     * (it was 21, 21 and 29). A ○ tap after the first ticks of the wait only makes him go in sooner.
     */
    stabDelayTicks: [6, 3, 2, 5],
    /** The killing stab stays in this many ticks longer (Kratos leans on it, the blood keeps coming) before he gets up. */
    lastStabHoldTicks: 6,
  },
  /**
   * The deck slam (audit: it was a 10-tick teleport): Kratos lifts the soldier over his head (ticks 4 to 9), holds him
   * there, dives (the last 5 ticks) and smashes him at `slamImpactTick`; the whole slam lasts `slamTicks`. Game feel:
   * the original goes from the lift to the impact in ~16 ticks, so the wind-up was cut from 24 to 22 ticks and the
   * frozen impact grew (`hitstop.slam`): slow, slow, FAST, still.
   */
  slamTicks: 38,
  slamImpactTick: 22,
  /** Ticks of the Toss and of the Rip (the follow-ups that share the generic end of a grab execution). */
  throwTicks: 80,
  breakTicks: 64,
  /**
   * The Rip: he is lifted overhead (ticks 4 to 16), pulled to Kratos' chest and stretched between his hands for the
   * last `ripStretchTicks` before `ripTick`, where he is torn. Game feel (original: ~34 ticks of growing tension, then
   * the tear in ~6): the stretch went from 6 to 10 ticks and the tear from 36 to 40.
   */
  ripTick: 40,
  ripStretchTicks: 10,
  /** Follow-through: Kratos stays low with his hands apart after the tear and rises in the last `ripRiseTicks`. */
  ripRiseTicks: 8,
  /**
   * Ticks after the tear from which □, △, ○, a dodge or a jump cut the follow-through short, like `toss.cancelTicks`
   * (it used to lock Kratos for ~31 ticks and drop every press). A press made from the tear on is kept until then.
   */
  ripCancelTicks: 12,
  /** Ticks recovering from the slam animation (~130 ms). */
  recoveryTicks: 8,
  /** Direct damage dealt to the victim on ground slam (○ / K / L). */
  damage: 25,
  /**
   * Toss (Circle then Square), as seen in the GoW 1 showcase video and the Supercheats guide: Kratos holds
   * the soldier at his side, runs a sword through him (`stabTick`) and then heaves him aside (`releaseTick`).
   */
  toss: {
    raiseFrom: 6,
    stabTick: 14,
    stabDamage: 8,
    /**
     * The spin (GoW 1; user: "da un giro al rededor y luego lo manda a donde apunta", from side to side in 2D). At
     * `liftFrom` he is heaved over Kratos' head on the blades to the end of the chains behind him. `turnTicks` are
     * the ends of each side: behind; ahead, passing in front of Kratos; behind again, passing behind him. Then the
     * whip (`snapTicks`) lets him go at `releaseTick`, `releaseAheadPx` ahead. Every half turn is faster than the last.
     * The direction held at `turnTicks[1]`, when he is ahead, is the aim: pointing back, the whip starts right there
     * and he goes to the other side.
     */
    liftFrom: 20,
    turnTicks: [32, 41, 48] as readonly [number, number, number],
    releaseTick: 52,
    snapTicks: 4,
    releaseAheadPx: 30,
    /** How far from Kratos the soldier's waist gets on each side (px). */
    swingRadiusPx: 50,
    /**
     * As in GoW 1 (guide: he "swings the enemy against others"), the soldier hits whoever is within `sweepReachPx` of
     * his waist while he goes round: `collateralDamage`, like in the flight, once per Toss, and he is flung outwards
     * (px/s).
     */
    sweepReachPx: 20,
    sweepVx: 130,
    sweepVy: -170,
    /** Ticks the two chains are out, from the release until the blades are back in his hands. */
    chainTicks: 26,
    /** The last of those ticks: the blades are torn out of the soldier and fly back. */
    chainReturnTicks: 9,
    /**
     * Ticks after the release from which □, △, ○, a dodge or a jump cut the follow-through short (it used to lock
     * Kratos for ~35 ticks and drop every press). A press made from the whip on is kept until then.
     */
    cancelTicks: 12,
    /** Ticks the chains take to reel back to his hands when the follow-through is cut short. */
    cancelReelTicks: 5,
  },

  /** Direct damage dealt to the victim when thrown as a projectile (□ / J). */
  throwDamage: 15,
  /** Collateral damage dealt to other enemies hit by a thrown victim. */
  collateralDamage: 20,
  /** Horizontal projectile speed of a thrown victim (px/s): he lands ~150 px away (~22 ticks of flight), the range where the other undead stand. */
  throwVx: 480,
  /** Life a soldier in flight loses when he crashes into a closed seal. */
  sealCrashDamage: 10,
  /** Slight upward arc impulse of a thrown victim (px/s). */
  throwVy: -125,
  /** Direct damage dealt to the victim on brutal snap/break (△ / I). */
  breakDamage: 35,
  /**
   * Upward speed (px/s) of the bounce after Orion's Harpoon slams an enemy onto the deck (the guide's
   * "Death Bounce"): high enough to leave the ground for the window in which Circle slams him again.
   */
  harpoonBounceVy: 200,
  /**
   * The air grab, with both in the air (`src/sim/airGrab.ts`): caught, stabbed in the chest, swung away on the chains,
   * pulled back and punched down. What happens and in which order is the original's; the ticks, the distances and the
   * damage are the team's choice. The stab, the punch and the deck add up to what the harpoon and the deck did.
   */
  air: {
    /** Who his hand reaches: ahead, a little behind (he may have gone past him) and above or below (px). */
    reachPx: 52,
    behindPx: 12,
    verticalReachPx: 44,
    /** Longest a Circle waits for who has just bounced off the deck, until the two meet (ticks). */
    bounceWaitTicks: 24,
    /** Ticks until his hand closes on the neck, and how far ahead of Kratos he holds him (px). */
    reachTicks: 5,
    holdPx: 22,
    stabTick: 11,
    stabDamage: 6,
    /** The swing: from `swingTick` until the fist meets him, `swingPx` away and back on an oval this high (px). */
    swingTick: 17,
    swingPx: 56,
    swingHeightPx: 9,
    punchTick: 35,
    punchDamage: 4,
    /** Speed he is punched down at (px/s); the deck takes `slamDamage` and bounces him. */
    driveVy: 520,
    slamDamage: 15,
    /** Ticks after the punch from which a press cuts the follow-through, and the whole length without one. */
    cancelTicks: 5,
    ticks: 47,
    /** Gravity on Kratos after the punch: he starts to drop slowly. */
    fallGravity: 0.5,
  },
  /**
   * The impact grammar of the circle blows (game feel): every blow freezes the world (`hitstop`, ticks) and shakes the
   * camera (`shake`: ms and px of a 480 px screen) on the tick of the contact, on one scale shared by all of them,
   * punch < stab < Toss < Rip < slam (the killing stab is the accent of the pummel, between the Toss and the Rip).
   * `latch` is the grab connecting with the neck; `release` is the end of the Toss' spin, between the Toss and the Rip.
   */
  hitstop: { punch: 2, stab: 3, lastStab: 5, toss: 4, release: 6, rip: 7, slam: 8 },
  shake: {
    latch: { ms: 40, px: 1 },
    punch: { ms: 60, px: 1.5 },
    stab: { ms: 70, px: 2 },
    lastStab: { ms: 110, px: 3.5 },
    toss: { ms: 90, px: 3 },
    release: { ms: 130, px: 4.5 },
    rip: { ms: 160, px: 5 },
    slam: { ms: 180, px: 6 },
  },
  /** Total invulnerability window granted to Kratos during grab hold & execution. */
  invulTicks: 125,
  /**
   * Red orbs paid by each Circle grab ending. GoW 1 ranks them Pummel (most) > Rip
   * (medium) > Toss (least) and pays orbs on every Pummel punch; the amounts are the
   * team's choice (docs/direccion.md 6.1). They burst out of the victim as red orbs worth
   * 1 each, on top of the normal drop when he dies.
   */
  orbs: {
    /** Per hit of the Circle chain: each punch, the throw to the floor and each stab. */
    pummelPerHit: 2,
    /** Paid once when Triangle rips the victim in half. */
    rip: 5,
    /** Paid once when Square throws the victim. */
    toss: 2,
  },
},
damage: {
  maxHp: 100,
  hurtHitstunTicks: 14,
  hurtInvulTicks: 45,
  knockbackVx: 140,
  guardMitigationRatio: 0.85,
},
magic: {
  maxMp: 100,
  poseidonsRage: {
    cost: 35,
    // 8/40/12 scaled by 1.4 -> 11/56/17 (84 ticks total, BL-32).
    startupTicks: 11,
    activeTicks: 56,
    recoveryTicks: 17,
    radius: 90,
    /**
     * 4 is the original's level-1 ratio: 2.5 damage on a ~40 HP soldier is
     * ~6%, and 6% of our 60 HP legionnaire is 3.6 -> 4 (see
     * docs/archivo/investigacion-magia-gow1.md).
     */
    damagePerHit: 4,
    /** Ticks between two shocks on the same enemy while it stays inside the wave. */
    hitIntervalTicks: 4,
    stunTicksPerHit: 24,
    /**
     * The early exit, like the one of the Toss and the Rip: from this tick of the recovery (Kratos is back on the deck,
     * `vfx.magicWave.liftOutTicks`) a press cuts what is left of it. Without a press the cast keeps its 84 ticks.
     */
    exitRecoveryTick: 4,
    /** Last ticks of the wave from which a press is remembered for that moment; earlier ones are the player mashing. */
    exitKeepTicks: 16,
  },
},
} as const;

/** How much of a flash is left (Opciones, `src/settings.ts`): the only value here that changes while playing. */
let flashScale = 1;
export function setFlashScale(scale: number): void {
  flashScale = scale;
}

export const CONFIG = {
  internal: {
    width: INTERNAL_WIDTH,
    height: INTERNAL_HEIGHT,
  },
  sim: {
    /**
     * What a blow turned away does to time (D-71): the world stops for `freezeMs`, goes on at `speed` for `slowMs` and
     * comes back to its pace over `easeMs`. An attack, a jump or a roll pressed brings it back early, from `holdMs` on.
     */
    parryTime: { freezeMs: 70, speed: 0.22, slowMs: 430, easeMs: 240, holdMs: 200 },
    tickRate: TICK_RATE,
    tickMicros: TICK_MICROS,
    maxCatchUpTicks: 5,
    maxAccumulatorMicros: 5 * TICK_MICROS,
  },
  player: PLAYER,
  enemy: {
    legionnaire: {
      maxHp: 60,
      aggroRange: 160,
      /**
       * How hard they press in each horde of the level; the last one is the cap, and outside the level they are as in the first.
       * `speed`: walking to Kratos (px/s). `holdTicksMin` plus a per-enemy share of `holdTicksSpan`: guard hold before
       * committing. `cooldownTicks`: least wait between the end of a blow (or a parry or a block) and the next one.
       * The warning of a blow, its damage, who strikes at once and the gap between two blows never change: they are what
       * lets him answer.
       */
      hordes: [
        { speed: 65, holdTicksMin: 8, holdTicksSpan: 14, cooldownTicks: 20 },
        { speed: 69, holdTicksMin: 7, holdTicksSpan: 13, cooldownTicks: 17 },
        { speed: 75, holdTicksMin: 6, holdTicksSpan: 10, cooldownTicks: 13 },
        { speed: 81, holdTicksMin: 5, holdTicksSpan: 8, cooldownTicks: 9 },
      ],
      /** Farthest he starts a blow from: within what both reach with their lunge, so a Kratos who stays is hit. */
      attackRange: 42,
      windupTicks: 24,
      activeSlashTicks: 8,
      /** Forward lunge speed during the active slash swing (px/s). */
      slashLungeSpeed: 150,
      recoveryTicks: 16,
      slashDamage: 12,
      slashReach: 32,
      /** Heavy break-guard attack telegraph ticks (36 ticks = 600 ms, ESE-04). */
      heavyWindupTicks: 36,
      /** Active ticks for heavy break-guard slash (ESE-04). */
      heavyActiveTicks: 10,
      /** Forward lunge speed during heavy slash (px/s). */
      heavySlashLungeSpeed: 95,
      /** Heavy break-guard attack damage (ESE-04). */
      heavyDamage: 18,
      /** Reach of heavy attack (px). */
      heavyReach: 36,
      parryStunTicks: 32,
      /** Ticks spent lying knocked down on the floor (~500 ms at 60 Hz, ESE-07). */
      knockdownTicks: 30,
      /** Ticks spent getting up from the ground (~250 ms at 60 Hz, ESE-07). */
      getUpTicks: 15,
      /** How long one who rises from the deck takes to be on his feet (the six of the altar). */
      riseTicks: 45,
      /** Autonomous patrol pace when outside player aggro range (px/s). */
      patrolSpeed: 30,
      /** Duration of patrol walk in one direction before pausing (~1.16 s). */
      patrolWalkTicks: 70,
      /** Duration of idle observation before turning and pacing (~0.83 s). */
      patrolIdleTicks: 50,
      /** Distance at which it stops chasing and holds in guard before committing: a step away from its blow. */
      standoffRange: 46,
      /** Minimum center spacing at body contact (feet-space; no damage or player displacement). */
      contactGapPx: 28,
      /** Height difference his blows, his body and his queue still reach (px). */
      verticalReachPx: 32,
      /** Small numerical overlap still considered part of a connected slash after contact resolution. */
      contactAttackOverlapPx: 4,
      /** Extra distance Kratos must open before a guarding legionnaire chases again. */
      standoffSlack: 16,
      /** Legionnaires in `windup` or `slash` at once; the rest wait their turn in guard. */
      maxAttackers: 2,
      /** Least time between the blows of two legionnaires falling: enough to answer one and turn to the other. */
      impactGapTicks: 24,
      /** Spacing they keep in the queue on each side of Kratos (feet-space). */
      allyGapPx: 22,
      /** Below this spacing, or inside Kratos, he steps back, at this pace (px/s) and only after standing this long. */
      crowdedPx: 14,
      stepBackSpeed: 30,
      stepBackDelayTicks: 8,
      /** Room he needs ahead before he starts walking again, so that he does not tremble behind another. */
      walkRoomPx: 12,
      /** HP threshold at or below which the legionnaire is weakened and vulnerable to finisher (BL-07, ESE-01). */
      weakenedThresholdHp: 20,
      /** Stagger pace when groggy in weakened state (px/s). */
      weakenedSpeed: 25,
      /** Duration of QTE input window in ticks (45 ticks = 750 ms at 60 Hz, BL-07). */
      qteWindowTicks: 45,
      /** Counterattack damage dealt to Kratos if finisher QTE fails or expires (ESE-01). */
      qteFailDamage: 16,
      /** Health restored to Kratos upon successful brutal finisher (GoW 1 green orbs recovery). */
      finisherHealAmount: 25,
      /** Bonus red orbs granted on brutal finisher execution. */
      finisherBonusRedOrbs: 5,
    },
    archer: {
      maxHp: 40,
      preferredDistanceMin: 110,
      preferredDistanceMax: 180,
      retreatSpeed: 50,
      advanceSpeed: 40,
      aggroRange: 260,
      aimTicks: 24,
      shootTicks: 8,
      recoveryTicks: 24,
      cooldownTicks: 70,
      /** The same up on a platform, where he is harder to reach. */
      postCooldownTicks: 210,
      /** px/s. With the lifetime it sets the reach: about 305 px. */
      arrowSpeed: 340,
      arrowDamage: 10,
      arrowLifetimeTicks: 54,
      parryReflectSpeedMult: 1.5,
      parryStunTicks: 36,
    },
    /**
     * The boss of the hordes (`src/sim/hydra.ts`): a single head. Ticks at 60 Hz; distances from where the head waits
     * (`x`, `y` of a warning: how far it moves back and up from there).
     */
    hydra: {
      maxHp: 300,
      /** Fraction of her health at which she collapses the first time; from there on she is furious. */
      halfAt: 0.5,
      /** The head: what the blades reach. */
      body: { halfWidth: 36, halfHeight: 36 },
      kratosHalfWidth: 10,
      /** How near her neck Kratos can get, and how far from it she reaches: the corner he comes in by is out of it. */
      keepOutPx: 50,
      reachPx: 145,
      /** Every state goes through its poses (`hydraTracks.ts`) in these ticks; the wait is one whole breath. */
      riseTicks: 80,
      idleTicks: 120,
      idleTicksFury: 84,
      telegraphTicks: 42,
      telegraphTicksFury: 32,
      /** Where she can be struck: after one bite, after two, and turned away with R1. */
      spentTicks: 44,
      doubleSpentTicks: 84,
      /** Back to the middle, from the first bite of two to the second. */
      coilTicks: 28,
      dazedTicks: 90,
      /** Back to where she waits, and rearing free of Kratos after a finisher. */
      backTicks: 30,
      looseTicks: 30,
      /** Where her teeth close: this far before him, and up to this high when he is in the air. */
      aimPx: 5,
      liftPx: 74,
      /**
       * One bite in an arc, and the two of a double: one that goes past over his head and one from the front. `reach`: how near
       * to the middle of him her teeth have to be, across and up; `fromTick`: since when. `thrown`: how he goes off.
       */
      bite: { ticks: 20, damage: 15, reach: [17, 32], thrown: { vx: 215, vy: -150 } },
      pass: { ticks: 20, fromTick: 7, damage: 15, reach: [28, 30], thrown: { vx: 215, vy: -150 } },
      gulp: { ticks: 18, fromTick: 9, damage: 25, reach: [22, 34], thrown: { vx: 250, vy: -200 } },
      /** He slides back behind his guard, and ticks he is stunned when it is down. */
      blockedVx: 200,
      slideFade: 0.88,
      hurtTicks: 30,
      /** The world stops when her blow meets him. */
      hitstop: { hurt: 8, blocked: 6, parried: 0 },
      /** What a blow of his does to her body: pixels it bends her, and ticks she is lit up; on the neck it takes less health. */
      give: { perDamage: 0.8, least: 9, most: 26 },
      flashTicks: 3,
      neckShare: 0.5,
      fallTicks: 30,
      deathTicks: 128,
      shockTicks: 40,
      finisher: {
        /** She lies there waiting for Circle until 4 s after she collapses, this far from where she waits; from this tick on her head is on the deck. */
        promptTicks: 240,
        openTick: 22,
        fallPx: 84,
        reachPx: 80,
        /** Real time for each button: two at half her health, four to kill her. */
        windowsMs: { half: [1000, 700], last: [1000, 900, 800, 700] },
        /** Pace of the game while a button is asked for, and for some ticks after the blow that ends the finisher. */
        speed: 0.3,
        impactSpeed: 0.2,
        impactTicks: 10,
        /** The buttons are the same four, but what Kratos does with each is always the next of these. */
        half: ['plunge', 'wrench'],
        last: ['plunge', 'heave', 'nail', 'call'],
        /** How long each one lasts, and the tick on which she feels it. The next button shows once it is over. */
        moves: {
          leap: { ticks: 44, impact: 30 },
          plunge: { ticks: 74, impact: 34 },
          wrench: { ticks: 96, impact: 54 },
          heave: { ticks: 104, impact: 71 },
          nail: { ticks: 64, impact: 36 },
          call: { ticks: 116, impact: 54 },
        },
        /** Where he leaves her head (tick of the move), and how long he is in the air until the deck. */
        off: { wrench: 58, heave: 4 },
        fallTicks: { wrench: 26, heave: 22 },
        /** Pulls that do not bring it out yet: ticks of the wrench and of the haul on the chain. */
        pulls: { wrench: [22, 40], heave: [42] },
        /** Ticks that a change of pace takes. */
        easeTicks: 8,
        /** How far from her head he is on the deck, and how high over it as he rides her. */
        deckPx: 92,
        ridePx: 48,
        /** The last blow of each finisher is already slowed down (`impactSpeed`). */
        hitstop: { pull: 3, plunge: 9, wrench: 4, heave: 10, nail: 8, call: 4 },
        /** Orbs she lets go of as the blade is wrenched out of her: the ones Kratos needs most (`orbsForNeed`). */
        needOrbs: 6,
        woundDamage: 15,
        failDamage: 16,
        throwVx: 190,
        throwVy: -190,
        recoverFraction: 1 / 3,
      },
      dropOrbs: { red: 15, need: 6 },
    },
  },
  combat: {
    impactChain: {
      resetTicks: 120,
      thresholds: [10, 25, 50] as const,
      multipliers: [1, 2, 3, 4] as const,
    },
    feel: {
      comboTurnMinTicks: 4,
      comboGraceTicks: 16,
      jumpQueueTicks: 10,
      /** Ticks a roll or magic pressed during a strike that cannot be cut yet is remembered. */
      escapeQueueTicks: 10,
      /** Ticks a blow pressed as another one ends, before landing, in a roll or with the guard up waits for Kratos to be free. */
      attackQueueTicks: 12,
      hoverStrikes: ['air1', 'air2', 'air3', 'airTriangle'] as const,
      hoverVyMin: -140,
      hoverVyMax: 40,
      /**
       * The air triangle pins Kratos at the height it starts from (GoW 1), or lets him rise to `minAirHeavyAltitudePx`
       * when he has just jumped: rising on, its blades went round over everybody's head. The gravity (px/s2) is the mean
       * one of its loop.
       */
      airHeavyHangGravity: 200,
      graceAirGravity: 0.5,
      /** How hard Kratos goes up as an air square starts under a soldier (px/s2): enough to be level with him as it lashes. */
      airChaseGravity: 1000,
      /** Height (px over the deck) a launched soldier tops out at when Kratos leaps after him with Ascension. */
      ascensionCarryPx: 100,
      /** An air square holds a soldier in the air up to this far over Kratos' feet (px), pushing him at most this fast. */
      airHoldAbovePx: 12,
      airHoldMaxVy: 150,
      minAirHeavyAltitudePx: 32,
      landingAttackBufferTicks: 8,
      /**
       * The step Kratos takes in a combo after a soldier who was driven out of reach: at most this far, until he is this
       * far inside the reach of the next blow (px).
       */
      chainStepMaxPx: 18,
      chainReachMarginPx: 4,
      /** On the way down and this close to the deck (px), a press waits for it as long as the fall takes. */
      landingPressPx: 20,
      heavyDamage: 20,
      heavyExtraHitstop: 3,
      knockbackLight: 90,
      knockbackHeavy: 220,
    },
    /**
     * Body of scenario targets and enemies: half extents of their hurt box,
     * ground friction when knocked back, and the X clamp of scenarios without
     * a level map.
     */
    target: {
      halfWidth: 14,
      halfHeight: 24,
      groundFriction: 600,
      minX: 14,
      maxX: INTERNAL_WIDTH - 14,
    },
    /** What each kind is made of and, in pixels over his feet, where the bronze of his helmet starts in the drawing. */
    materials: {
      legionnaire: { body: 'flesh', helmetFromPx: 40 },
      archer: { body: 'flesh', helmetFromPx: 40 },
      dummy: { body: 'flesh', helmetFromPx: Infinity },
      hydra: { body: 'flesh', helmetFromPx: Infinity },
    },
    arena: {
      minX: 70,
      maxX: 410,
      barrierWidth: 8,
      barrierColor: 0xff2020,
      barrierGlowColor: 0xff6644,
      barrierAlpha: 0.8,
      dissipateDurationTicks: 30,
    },
    waves: {
      /**
       * Spawn `offsetX` is measured from the left edge of the arena that hosts
       * the encounter (`WaveManager` origin). These are the ones of the `waves`
       * and `arena` scenarios; the level has its own in `map.level1.blocks`.
       */
      transitionDelayTicks: 60,
      encounters: [
        {
          name: 'Vanguardia',
          spawns: [
            { kind: 'legionnaire' as const, offsetX: 250, delayTicks: 0, facing: -1 as const },
            { kind: 'legionnaire' as const, offsetX: 310, delayTicks: 15, facing: -1 as const },
          ],
        },
        {
          name: 'Fuerza Mixta',
          spawns: [
            { kind: 'legionnaire' as const, offsetX: 50, delayTicks: 5, facing: 1 as const },
            { kind: 'legionnaire' as const, offsetX: 270, delayTicks: 15, facing: -1 as const },
            { kind: 'archer' as const, offsetX: 360, delayTicks: 25, facing: -1 as const },
          ],
        },
      ],
    },
  },
  economy: {
    orbs: {
      greenOrbHeal: 15,
      redOrbValue: 5,
      blueOrbMana: 20,
      dropPerLegionnaire: { red: 4, green: 1, blue: 1 },
      dropPerArcher: { red: 3, green: 1, blue: 1 },
      /** What is dropped by need fills his health first, but this many are kept for the magic if he is short of it. */
      needMinBlue: 2,
      /** The burst: a fan `fanDeg` wide at most (`fanStepDeg` between two orbs), thrown at `burstSpeed` px/s and braked. */
      fanDeg: 170,
      fanStepDeg: 28,
      burstSpeed: 165,
      burstDrag: 0.84,
      /** Strength of the burst of what a blow pays (Toss, stabs, Rip), next to that of what the victim drops. */
      awardBurst: 0.86,
      /**
       * Ticks of the burst and of the instant they hang before flying (user, GoW 1: they come to Kratos by themselves).
       * Each one leaves `staggerTicks` after the last, `maxStaggerTicks` in all, so the counter climbs in steps.
       */
      burstTicks: 12,
      hangTicks: 8,
      staggerTicks: 3,
      maxStaggerTicks: 36,
      /** The flight (px/s): it always speeds up and ends faster than anything Kratos does, so every orb arrives. */
      flightStartSpeed: 70,
      flightAccelPerTick: 20,
      flightMaxSpeed: 960,
      /** The curve: how much it leans to a side as it leaves, and what is left of that after each tick. */
      swingDeg: 70,
      swingDecay: 0.9,
      /** Collected this close to Kratos' chest, `chestPx` over his feet. */
      collectPx: 8,
      chestPx: 26,
    },
    chests: {
      interactionRadius: 28,
      verticalTolerance: 16,
      // Held down all along: 1.95 to 2.25 s in the four chests of the video.
      openDurationTicks: 120,
      gorgonEyesPerUpgrade: 6,
      healthUpgradeBonus: 20,
      eyeMagnetSpeed: 260,
      phoenixFeathersPerUpgrade: 6,
      manaUpgradeBonus: 20,
      featherMagnetSpeed: 260,
      redOrbsChestValue: 50,
    },
  },
  checkpoints: {
    activationRadius: 32,
    lightPillarWidth: 28,
    lightPillarHeight: 270,
    level1: [
      { id: 'chk-popa', x: 140, y: 262, name: 'Popa de la Nave' },
      { id: 'chk-proa', x: 980, y: 262, name: 'Umbral de Proa' },
    ],
  },
  // Reference scale for map/level stages; every field is computed from the
  // values above (see `src/scale.ts`).
  scale: deriveScaleReference({
    tickRate: TICK_RATE,
    canvas: { width: INTERNAL_WIDTH, height: INTERNAL_HEIGHT },
    sprite: PLAYER.sprite,
    movement: { maxSpeed: PLAYER.maxSpeed },
    jump: PLAYER.vertical,
  }),
  map: {
    level1: {
      width: 1440,
      height: 270,
      groundY: 262,
      segments: {
        poopDeck: {
          id: 1,
          name: 'Popa',
          xStart: 0,
          xEnd: 480,
        },
        centralArena: {
          id: 2,
          name: 'Arena Central',
          xStart: 480,
          xEnd: 960,
        },
        bowDeck: {
          id: 3,
          name: 'Proa',
          xStart: 960,
          xEnd: 1440,
        },
      },
      camera: {
        deadzoneX: 32,
        scrollMinX: 0,
        scrollMaxX: 960,
        parallaxFactor: 0.25,
        /** Most it moves in a tick (300 px/s): over a roll (260 px/s), so it only lags when a fight locks or frees it. */
        maxStepPx: 5,
      },
      /**
       * Blocks of hordes (D-63) in the order they are played, with x in level pixels: where Kratos comes back to when it
       * restarts, its limits, where he closes it, and the camera while he fights in it. After the last one the deck is open and empty.
       */
      blocks: [
        {
          name: 'Popa de la Nave',
          entryX: 100,
          minX: 0,
          maxX: 400,
          triggerX: 170,
          scrollX: 0,
          // Its other side is the edge of the ship, so it needs no seal.
          seals: { right: 'dormant' as const },
          encounters: [
            {
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 250, delayTicks: 0, facing: -1 as const },
                { kind: 'legionnaire' as const, offsetX: 310, delayTicks: 40, facing: -1 as const },
              ],
            },
            {
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 40, delayTicks: 0, facing: 1 as const },
                { kind: 'legionnaire' as const, offsetX: 300, delayTicks: 0, facing: -1 as const },
                { kind: 'legionnaire' as const, offsetX: 340, delayTicks: 60, facing: -1 as const },
              ],
            },
          ],
        },
        {
          name: 'Cubierta Central',
          entryX: 520,
          minX: 504,
          maxX: 872,
          triggerX: 560,
          scrollX: 448,
          seals: { left: 'open' as const, right: 'dormant' as const },
          encounters: [
            {
              // two in a row, for the Toss, and one behind
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 300, delayTicks: 0, facing: -1 as const },
                { kind: 'legionnaire' as const, offsetX: 340, delayTicks: 0, facing: -1 as const },
                { kind: 'legionnaire' as const, offsetX: 40, delayTicks: 90, facing: 1 as const },
              ],
            },
            {
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 40, delayTicks: 0, facing: 1 as const },
                { kind: 'legionnaire' as const, offsetX: 330, delayTicks: 0, facing: -1 as const },
                { kind: 'legionnaire' as const, offsetX: 60, delayTicks: 120, facing: 1 as const },
                { kind: 'legionnaire' as const, offsetX: 300, delayTicks: 120, facing: -1 as const },
              ],
            },
          ],
        },
        {
          name: 'Mástil',
          entryX: 900,
          minX: 872,
          maxX: 1240,
          // he crosses it on his way to the altar, and the block waits until he has the magic
          triggerX: 948,
          needsMagic: true,
          scrollX: 816,
          seals: { left: 'open' as const, right: 'dormant' as const },
          encounters: [
            {
              // around the altar: within reach of the Ira, and none where Kratos stands
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 16, delayTicks: 0, facing: 1 as const, rising: true },
                { kind: 'legionnaire' as const, offsetX: 36, delayTicks: 0, facing: 1 as const, rising: true },
                { kind: 'legionnaire' as const, offsetX: 56, delayTicks: 0, facing: 1 as const, rising: true },
                { kind: 'legionnaire' as const, offsetX: 120, delayTicks: 0, facing: -1 as const, rising: true },
                { kind: 'legionnaire' as const, offsetX: 140, delayTicks: 0, facing: -1 as const, rising: true },
                { kind: 'legionnaire' as const, offsetX: 160, delayTicks: 0, facing: -1 as const, rising: true },
              ],
            },
            {
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 40, delayTicks: 0, facing: 1 as const },
                { kind: 'legionnaire' as const, offsetX: 330, delayTicks: 0, facing: -1 as const },
                { kind: 'archer' as const, offsetX: 250, delayTicks: 30, facing: -1 as const, y: 224 },
              ],
            },
          ],
        },
        {
          name: 'Proa',
          entryX: 1250,
          minX: 1072,
          maxX: 1440,
          triggerX: 1300,
          scrollX: 960,
          // Ahead of him is the edge of the ship.
          seals: { left: 'open' as const },
          /** Once the waves are over she comes out of the sea over the edge of the ship; the block is won when she falls. */
          boss: { kind: 'hydra' as const, x: 1290, delayTicks: 90, endTicks: 110 },
          // An archer in each wave, on one side and the other: no platform is a safe place to stay.
          encounters: [
            {
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 60, delayTicks: 0, facing: 1 as const },
                { kind: 'legionnaire' as const, offsetX: 340, delayTicks: 0, facing: -1 as const },
                { kind: 'archer' as const, offsetX: 48, delayTicks: 150, facing: 1 as const, y: 224 },
                { kind: 'legionnaire' as const, offsetX: 320, delayTicks: 90, facing: -1 as const },
              ],
            },
            {
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 40, delayTicks: 0, facing: 1 as const },
                { kind: 'legionnaire' as const, offsetX: 330, delayTicks: 0, facing: -1 as const },
                { kind: 'archer' as const, offsetX: 310, delayTicks: 150, facing: -1 as const, y: 218 },
                { kind: 'legionnaire' as const, offsetX: 60, delayTicks: 90, facing: 1 as const },
              ],
            },
            {
              spawns: [
                { kind: 'legionnaire' as const, offsetX: 40, delayTicks: 0, facing: 1 as const },
                { kind: 'legionnaire' as const, offsetX: 340, delayTicks: 0, facing: -1 as const },
                { kind: 'archer' as const, offsetX: 48, delayTicks: 150, facing: 1 as const, y: 224 },
                { kind: 'legionnaire' as const, offsetX: 320, delayTicks: 90, facing: -1 as const },
              ],
            },
          ],
        },
      ],
      /** From the moment the last seal is gone to the victory screen: time for the last orbs. */
      endDelayTicks: 120,
      /** The altar where Kratos is given the *Ira de Poseidón* (D-63), lit once that many blocks are won. */
      altar: {
        x: 960,
        afterBlocks: 2,
        /** How near its middle he has to be, and how much he is drawn to it per tick once he touches it. */
        reachPx: 10,
        drawPx: 1,
        /** It holds him this long; from `skipFromTick` a new press of any button of the fight cuts it short. */
        givingTicks: 150,
        skipFromTick: 24,
      },
      // The ship is all wood
      platforms: [
        { x1: 0, x2: 1440, yTop: 262, material: 'wood' as const },
        { x1: 200, x2: 290, yTop: 226, material: 'wood' as const },
        { x1: 1040, x2: 1180, yTop: 224, material: 'wood' as const },
        { x1: 1100, x2: 1240, yTop: 186, material: 'wood' as const },
        { x1: 1310, x2: 1440, yTop: 218, material: 'wood' as const },
      ],
    },
  },
  presentation: {
    /**
     * Contact shadow drawn by the scene under the player (D-26/D-29). Keep it
     * off while the character grid still has a baked shadow, and switch it on
     * together with the first grid drawn without one.
     */
    /**
     * Blades of Chaos carried on the back, as in GoW 1.
     * Each blade hangs from the upper back of the frame being shown
     * (`src/assets/kratos-anchors.json`, exported from the 3D skeleton) and
     * follows its spine: `dx`/`dy` shift it from that point (sprite pixels,
     * facing right) and `deg` turns it from the spine direction toward the
     * back, so the two blades cross.
     */
    backBlades: [
      { dx: -2, dy: 0, deg: 24 },
      { dx: 0, dy: -1, deg: 6 },
    ],
    /**
     * Strike art drawn by `WeaponLayer` from the strike track (D-37): the
     * blade shrunk to `bladeSize` in 16 pre-rotated directions, the chain
     * (`chainLinks.ts`: iron of `tossChain`, lighter links), the fire
     * crescent's four flat bands (edge, red, orange from 25 % of its length, white from 65 %) and the impact glint.
     */
    strikeArt: {
      bladeSize: { w: 12, h: 5 },
      /** The last `hotPx` of the chain are red-hot; the blade itself covers about half of them. */
      chain: { hotPx: 12 },
      trail: { edge: 0x5c0e12, red: 0xb22218, orange: 0xe86c24, white: 0xffe2aa },
      glintColor: 0xffe2aa,
      /** The glint shows during the first `glintFraction` of the hold phase. */
      glintFraction: 0.15,
    },
    /**
     * The chains of the Toss (`tossChain.ts`): iron links `pitchPx` apart, the second chain darker behind the first,
     * the last `hotPx` red-hot from the blade. `swingWidthPx` and `whipWidthPx` are the widest
     * part of the fire behind the soldier while he is swung round and in the final whip.
     */
    tossChain: {
      pitchPx: 3,
      hotPx: 16,
      whipWidthPx: 7,
      swingWidthPx: 4,
      glintColor: 0xfff4d8,
      iron: { light: 0xd8ccb8, mid: 0xa09488, dark: 0x7c7074, hole: 0x140f14 },
      backIron: { light: 0x837870, mid: 0x5e5456, dark: 0x453c44, hole: 0x140f14 },
      hot: { light: 0xffc266, mid: 0xe86c24, dark: 0x9c2416, hole: 0x3c0c10 },
    },
    /**
     * `weaponArt` draws the Blades of Chaos on Kratos' back (`WeaponLayer`).
     * `landingSquash`
     * (inherited, undecided) stretches the sprite for a few ticks after landing.
     */
    weaponArt: true,
    landingSquash: false,
    /** Placeholder box for the hydra until its art is drawn (px). */
    /**
     * Enemies are neutral boxes the size of their hit area until their art is
     * drawn. A box turns `telegraphColor` while it winds up or aims, so the
     * attack stays readable.
     */
    enemyPlaceholder: {
      legionnaireColor: 0x8a9bb0,
      telegraphColor: 0xfacc15,
      deadAlpha: 0.35,
    },
    playerShadow: { enabled: true, width: 36, height: 6, color: 0x000000, alpha: 0.35 },
    background: '#111827',
    debugText: '#d1d5db',
    metricsWindowFrames: 60,
    platformColor: 0x6b4f2a,
    platformHighlightColor: 0x8c673a,
    platformEdgeColor: 0x3f2e18,
    platformThickness: 4,
    targetColor: 0x8a9bb0,
    targetHitColor: 0xff5533,
    scaleFeetColor: 0x22d3ee,
    scaleSilhouetteColor: 0xfacc15,
    scaleJumpColor: 0x4ade80,
    scaleReferenceAlpha: 0.9,
    scaleReferenceThickness: 1,
    hud: {
      x: 24,
      y: 20,
      infoY: 76,
      barWidth: 62,
      upgradedBarWidth: 76,
      barHeight: 3,
      manaBarWidth: 52,
      upgradedManaBarWidth: 62,
      manaBarHeight: 3,
      manaBarYOffset: 7,
      ghostDrainSpeed: 45,
      ghostPauseMs: 200,
      criticalHpThreshold: 25,
      depth: 100,
      /** At the top, clear of the HUD of Kratos: on the floor it covered him and the sweep he has to jump over. */
      boss: {
        x: 210,
        y: 30,
        barWidth: 200,
        barHeight: 7,
        name: 'LA HIDRA DE CORAL',
      },
    },
    /** The button of the Hydra's finisher (`FinisherLayer`). */
    finisher: {
      depth: 26, radius: 18, abovePx: 46, ringPx: 24, lateFrom: 0.35, ringColor: 0xffd76a, lateColor: 0xe5342b,
      /** The button comes in this many times bigger, and settles in this time. */
      popScale: 1.7,
      popMs: 160,
      /** Where the button goes, from the middle of the picture (parts of its width and height): sky, off both of them. */
      place: { ride: [-0.3, -0.2], deck: [-0.02, -0.24] },
      /** One shot: how near (twice, so that the pixels stay square), real time to get there and back, and to follow him. */
      camera: { zoom: 2, inMs: 650, outMs: 800, panMs: 400, barPx: 12 },
      /** Of a right answer, of each pull and blow and of the one that ends it: white and its time, shake. */
      feel: {
        right: { white: 0.22, whiteMs: 130, shakeMs: 0, shake: 0 },
        pull: { white: 0, whiteMs: 0, shakeMs: 110, shake: 0.003 },
        blow: { white: 0.3, whiteMs: 120, shakeMs: 220, shake: 0.007 },
        last: { white: 0.75, whiteMs: 240, shakeMs: 560, shake: 0.012 },
      },
    },
    chest: {
      width: 24,
      height: 18,
      stoneColor: 0x57534e,
      stoneHighlightColor: 0x78716c,
      stoneShadowColor: 0x292524,
      bronzeColor: 0x92662c,
      bronzeHighlightColor: 0xc49a45,
      emeraldColor: 0x22c55e,
      emeraldGlowColor: 0x4ade80,
      sapphireColor: 0x38bdf8,
      sapphireGlowColor: 0x60a5fa,
      redOrbsColor: 0xef4444,
      redOrbsGlowColor: 0xf87171,
      depth: 2,
    },
    checkpoint: {
      pillarColor: 0xfde047,
      glowColor: 0xfacc15,
      coreColor: 0xffffff,
      baseRuneColor: 0xca8a04,
      baseRuneGlow: 0x78350f,
      depth: 1,
    },
  },
  ui: {
    fontFamily: 'monospace',
    colors: {
      gold: '#facc15',
      goldBright: '#fde047',
      crimson: '#ef4444',
      crimsonDark: '#7f1d1d',
      bronze: '#92662c',
      stone: '#1f140e',
      panelBg: 0x18100c,
      panelBevel: 0xc49a45,
      panelShadow: 0x0c0705,
      overlayBg: 0x000000,
    },
    depth: 150,
  },
  vfx: {
    rain: {
      dropCount: 60,
      fallSpeed: 320,
      driftSpeed: 70,
      dropThickness: 1,
      color: 0x94a3b8,
      alphaBack: 0.25,
      alphaFront: 0.38,
      splashDurationTicks: 6,
      splashRadius: 3,
      backDepth: -1,
      frontDepth: 40,
    },
    lightning: {
      intervalTicksMin: 360,
      intervalTicksMax: 600,
      get flashAlpha() {
        return 0.3 * flashScale;
      },
      color: 0xe0f2fe,
      depth: -2,
    },
    /**
     * Dust of a strike's ground impact (D-37; the flash, fire line and shake
     * are declared on the strike's phase).
     */
    groundImpact: {
      dustCount: 6,
      dustSpeedMin: 30,
      dustSpeedMax: 70,
      dustLifeTicks: 16,
      dustColors: [0x8a7a62, 0xb8a888, 0x5c4c3a],
    },
    combatSparks: {
      /** Inherited effect, off until the user decides on it. */
      enabled: false,
      sparkCount: 6,
      lifetimeTicks: 8,
      colors: [0xfde047, 0xf97316, 0xef4444],
      speedMin: 60,
      speedMax: 180,
      depth: 35,
    },
    /** What is seen where the blades meet when a blow is turned away (D-71). */
    parryClash: {
      /** Where the blades meet, from Kratos' feet (px). */
      ahead: 17,
      up: 29,
      sparks: 34,
      starPx: 26,
      ringPx: 46,
      shake: { ms: 190, px: 4.5 },
      /** The world goes dark behind the fighters while time is slow, and white for an instant at the clash. */
      dimAlpha: 0.5,
      flashAlpha: 0.32,
      get flashScale() {
        return flashScale;
      },
      colors: { core: 0xffffff, hot: 0xffe9a8, gold: 0xffb938, ember: 0xe0561b, edge: 0x7a1d10 },
      dimDepth: -0.08,
      depth: 36,
    },
    parryFlash: {
      durationTicks: 8,
      get radius() {
        return 12 * flashScale;
      },
      color: 0xfef08a,
      depth: 36,
    },
    /** The altar of Poseidon: over the deck, behind the seals and the fighters. */
    altar: {
      depth: -0.95,
      get flashAlpha() {
        return 0.85 * flashScale;
      },
    },
    /** Poseidon's Rage: sky bolt on Kratos plus a flattened ground wave (BL-32). */
    magicWave: {
      groundDepth: -1,
      boltDepth: 15,
      /** The bolt starts above Kratos, not at the top edge of the screen. */
      boltStartAbovePx: 80,
      glowRadiusPx: 36,
      waveHeightPx: 8,
      /** The drawn ellipse grows taller with the wave; damage uses the same band. */
      waveHeightGrowthPerPx: 0.08,
      /** Visual-only lift: the simulation stays on the deck. */
      liftPx: 6,
      liftInTicks: 4,
      liftOutTicks: 4,
      /** The bolt stops at half the sprite, over the ground wave. */
      boltStopAtBodyFraction: 0.5,
      /** One shared bracing frame bridges into and out of the tense pose. */
      poseTransitionTicks: 2,
      /**
       * Camera kicks, on the scale of the grab (`player.grab.shake`): the landing weighs what letting go of the Toss
       * does and each enemy the wave reaches what a punch does. There is no hitstop: freezing the world would lengthen
       * a cast whose duration is fixed.
       */
      landingShake: { ms: 130, px: 4.5 },
      reachShake: { ms: 60, px: 1.5 },
    },
  },
  audio: {
    masterVolume: 0.70,
    sfxVolume: 0.85,
    enabled: true,
    profiles: {
      parry: { harmonics: [880, 1320, 1760], durationMs: 350 },
      magic: { baseFreq: 60, durationMs: 400 },
      roar: { baseFreq: 55, durationMs: 600 },
      orb: { frequencies: [523.25, 659.25, 783.99], durationMs: 150 },
      chest: { startFreq: 150, endFreq: 400, durationMs: 300 },
    },
  },
} as const;

/**
 * Roll timing, declared in ticks, and the SINGLE source of truth for the roll
 * duration and its i-frame window. Consumed by `src/sim/roll.ts` (duration +
 * i-frames) and `src/main.ts` (animation frameRate).
 *
 * The tick that closes the roll is not observable: `stepRoll` increments the
 * counter and checks the threshold in the same tick, so a roll declared as
 * `ROLL_TICKS = N` reports `rollTicks` 1..N-1 (N-1 active ticks) before closing.
 *
 * `ROLL_TICKS` and `ROLL_INVUL_TICKS` are deliberately DIFFERENT concepts and
 * must not be kept in lockstep:
 *   - `ROLL_TICKS` is how long the roll animation and the committed movement
 *     last. It is a feel/presentation knob.
 *   - `ROLL_INVUL_TICKS` is how long the roll protects the player. It is a
 *     balance/justice knob.
 * Setting them equal makes the roll a full-length i-frame escape: every danger
 * has the same optimal answer (roll) and the mechanic stops asking for timing.
 * Here the i-frame window covers the first 15 of 20 ticks (250 ms), leaving a
 * 5-tick vulnerable recovery tail so the player must commit to WHEN to roll.
 */
export const ROLL_TICKS = 20;
export const ROLL_INVUL_TICKS = 15;
/** Attack input buffered during a roll remains valid through its short recovery window. */
export const ROLL_ATTACK_BUFFER_TICKS = 8;
export const METRICS_WINDOW_FRAMES = CONFIG.presentation.metricsWindowFrames;

export type GameConfig = typeof CONFIG;
