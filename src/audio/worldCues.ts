import { CONFIG } from '../config';
import type { AltarState } from '../sim/altar';
import type { OrbCounts } from '../sim/orbs';
import type { SealState } from '../sim/seal';
import type { StrikeId } from '../sim/strike';
import type { ArrowState, ChestState, EntityState, GameFlowState, OrbState, WaveState } from '../sim/types';
import type { HeldSound, WorldCue, WorldSound } from './worldSound';

/** What there is to hear on one screen frame: the state of the world and what each one is drawn with. */
export interface WorldView {
  tick: number;
  flow: GameFlowState;
  /** The world has just been loaded again: nothing in it has *happened*. */
  reset: boolean;
  player: Readonly<EntityState> | null;
  /** Phase of the magic Kratos is drawn with: at the altar it is not his own. */
  magicPhase: EntityState['magicPhase'];
  /** Texture he shows. */
  playerFrame: string;
  strike: StrikeId | null;
  targets: readonly Readonly<EntityState>[];
  /** Texture an enemy shows. */
  frameOf: (id: string) => string | undefined;
  arrows: readonly Readonly<ArrowState>[];
  orbs: readonly Readonly<OrbState>[];
  /** Orbs that have reached Kratos since the start, by colour. */
  collected: Readonly<OrbCounts>;
  chests: readonly Readonly<ChestState>[];
  altar: Readonly<AltarState> | null;
  seals: readonly Readonly<SealState>[];
  wave: Readonly<WaveState> | null;
  groundY: number;
  /** World x of the middle of the screen. */
  centerX: number;
}

/** Fall (px/s) from which a landing weighs: over that of a jump from the ground, under that of a double one. */
const HARD_LANDING = 330;
const SOFT_LANDING = 60;
/** An arrow is heard going by when it is this near Kratos (px): its hiss peaks as it reaches him. */
const ARROW_NEAR = 60;
/** Ticks before the same sound may start again, for what many do at once. */
const GAPS: Partial<Record<WorldSound, number>> = {
  stepSoldier: 5, archerStep: 5, archerBack: 5, soldierGroan: 9, soldierDeath: 5, soldierAppear: 12, hydraHurt: 90, arrowBeam: 4,
  // a group of orbs comes in within this: it is one gust, not one for each
  orbRed: 45, orbGreen: 45, orbBlue: 45,
};
const ORB_SOUND = { red: 'orbRed', green: 'orbGreen', blue: 'orbBlue' } as const;
/** The voice comes just after the blow that causes it. */
const VOICE_DELAY = 0.04;
/** His last cry is heard before the defeat. */
const DEFEAT_DELAY = 0.5;
/** Farther than this from the middle of the screen (px) nobody's feet are heard, and voices are fainter. */
const IN_SIGHT = CONFIG.internal.width / 2 + 20;
const OUT_OF_SIGHT_DB = -5;
/** Feet meet the deck on frames 0 and 4 of every gait. */
const FRAMES_PER_STEP = 4;

interface Seen {
  aiState: EntityState['aiState'];
  hp: number;
  dead: boolean;
  step: string | null;
  turning: boolean;
}

/** `kratos-run-long-05` → `kratos-run-long:1`: which foot of which gait is down; null if he is not walking. */
export function stepOf(frame: string | undefined): string | null {
  const match = frame?.match(/^(.+-(?:run|run-long|walk|back))-(\d+)$/);
  return match ? `${match[1]}:${Math.floor(Number(match[2]) / FRAMES_PER_STEP)}` : null;
}

/**
 * Listens to the world: compares what it sees with what it saw on the last screen frame and says what has to sound. Every
 * sound comes from a change, never from a tick, because a screen frame can cover several ticks or none.
 */
export class WorldCues {
  private player: Readonly<EntityState> | null = null;
  private playerStep: string | null = null;
  private fall = 0;
  private flow: GameFlowState = 'title';
  private magicPhase: EntityState['magicPhase'] = 'none';
  private enemies = new Map<string, Seen>();
  private arrows = new Map<string, { arrow: ArrowState; heard: boolean }>();
  private collected: Readonly<OrbCounts> = { red: 0, green: 0, blue: 0 };
  private chests = new Map<string, ChestState['state']>();
  private altar: AltarState['phase'] | null = null;
  private seals: SealState['phase'][] = [];
  private wave: { index: number; phase: WaveState['phase'] } | null = null;
  private readonly lastAt = new Map<WorldSound, number>();
  private cues: WorldCue[] = [];
  /** What has to be sounding now. */
  readonly held = new Set<HeldSound>();

  update(view: WorldView): WorldCue[] {
    this.cues = [];
    if (view.reset) this.lastAt.clear();
    else if (view.flow !== 'title') {
      this.hearPlayer(view);
      this.hearEnemies(view);
      this.hearArrows(view);
      this.hearPlace(view);
    }
    this.hearFlow(view);
    this.hold(view);
    this.remember(view);
    return this.cues;
  }

  private say(view: WorldView, sound: WorldSound, x?: number, more: Omit<WorldCue, 'sound' | 'x'> = {}): void {
    if (this.cues.some((cue) => cue.sound === sound)) return;
    const gap = GAPS[sound];
    const last = this.lastAt.get(sound);
    if (gap && last !== undefined && view.tick - last < gap) return;
    this.lastAt.set(sound, view.tick);
    this.cues.push({ sound, ...(x === undefined ? {} : { x }), ...more });
  }

  private hearPlayer(view: WorldView): void {
    const { player } = view;
    const before = this.player;
    if (!player || !before) return;
    const { x } = player;

    const step = player.grounded && !player.isDead ? stepOf(view.playerFrame) : null;
    if (step && step !== this.playerStep) this.say(view, step.startsWith('kratos-walk') ? 'stepWalk' : 'stepRun', x);

    if (player.jumpsUsed > before.jumpsUsed && !player.isDead) this.say(view, player.jumpsUsed > 1 ? 'jumpDouble' : 'jump', x);
    // the blow of an aerial strike on the deck is already the sound of its landing
    const landed = player.grounded && !before.grounded && !player.isDead && view.strike !== 'airTriangle' && view.strike !== 'spirit';
    if (landed && this.fall >= SOFT_LANDING) this.say(view, this.fall >= HARD_LANDING ? 'landHard' : 'landSoft', x);

    if (player.rollPhase === 'active' && before.rollPhase !== 'active') this.say(view, 'roll', x);
    if (player.guardPhase !== 'none' && (before.guardPhase === 'none' || before.guardPhase === 'recovery') && player.guardPhase !== 'recovery') {
      this.say(view, 'guardUp', x);
    }
    if (player.grabPhase !== before.grabPhase) {
      const reaches = player.grabPhase === 'whiff' || player.grabPhase === 'finisher_qte' || ((player.grabPhase === 'hold' || player.grabPhase === 'airgrab') && before.grabPhase === 'none');
      if (reaches) this.say(view, 'grabLunge', x);
    }

    const died = player.isDead && !before.isDead;
    if (player.hp < before.hp || died) {
      const shot = this.shotBy(view, player);
      const bitten = view.targets.some((t) => t.kind === 'hydra' && (t.aiState === 'hydra_slam' || t.aiState === 'hydra_sweep'));
      if (shot) this.say(view, 'arrowHitKratos', x);
      else if (!bitten) this.say(view, 'soldierWound', x);
      this.say(view, died ? 'kratosDeath' : 'kratosHurt', x, { delay: VOICE_DELAY });
    }

    if (view.magicPhase === 'startup' && this.magicPhase === 'none') this.say(view, 'magicCharge', x);
    // the thunder falls with the bolt, not while Kratos is charging
    if (view.magicPhase === 'active' && this.magicPhase !== 'active') this.say(view, 'magicThunder', x);
  }

  /** Whether an arrow has ended on him since the last screen: still there, or already gone if several ticks went by. */
  private shotBy({ arrows }: WorldView, { x }: Readonly<EntityState>): boolean {
    if (arrows.some((arrow) => arrow.touched && this.arrows.get(arrow.id)?.arrow.active !== false)) return true;
    return [...this.arrows.values()].some(({ arrow }) => arrow.active && !arrow.reflected && Math.abs(arrow.x - x) <= ARROW_NEAR
      && !arrows.some(({ id }) => id === arrow.id));
  }

  private hearEnemies(view: WorldView): void {
    for (const enemy of view.targets) {
      const { id, kind, x, aiState } = enemy;
      const before = this.enemies.get(id);
      const seen = Math.abs(x - view.centerX) <= IN_SIGHT;
      const far = seen ? {} : { db: OUT_OF_SIGHT_DB };
      if (kind === 'hydra') {
        if (before) this.hearHydra(view, enemy, before);
        continue;
      }
      if (kind !== 'legionnaire' && kind !== 'archer') continue;
      if (!before) {
        this.say(view, 'soldierAppear', x, far);
        continue;
      }
      const archer = kind === 'archer';
      const frame = view.frameOf(id);
      const step = enemy.grounded ? stepOf(frame) : null;
      if (seen && step && step !== before.step) this.say(view, archer ? (step.includes('back') ? 'archerBack' : 'archerStep') : 'stepSoldier', x);
      if (seen && !before.turning && isTurning(frame)) this.say(view, 'archerTurn', x);

      const dead = isDead(enemy);
      // the Rip leaves him no voice
      if (dead && !before.dead) {
        if (!enemy.ripped) this.say(view, archer ? 'archerDeath' : 'soldierDeath', x, { ...far, delay: VOICE_DELAY });
      } else if (!dead && enemy.hp < before.hp) this.say(view, 'soldierGroan', x, { ...far, delay: VOICE_DELAY });

      if (aiState === before.aiState) continue;
      if (aiState === 'slash') this.say(view, 'soldierSlash', x);
      if (aiState === 'heavy_slash') this.say(view, 'soldierHeavySlash', x);
      if (aiState === 'aim') this.say(view, 'archerDraw', x, far);
      if (aiState === 'shoot') this.say(view, 'archerLoose', x, far);
    }
  }

  private hearHydra(view: WorldView, { x, hp, aiState }: Readonly<EntityState>, before: Seen): void {
    const turned = aiState !== before.aiState;
    if (turned && aiState === 'hydra_roar') this.say(view, 'hydraRoar', x);
    if (turned && aiState === 'hydra_sweep') this.say(view, 'hydraSweep', x);
    if (turned && aiState === 'hydra_defeat') this.say(view, 'hydraDefeat', x);
    if (turned && aiState === 'hydra_stagger') {
      this.lastAt.delete('hydraHurt');
      this.say(view, 'hydraHurt', x);
    } else if (hp < before.hp && aiState !== 'hydra_defeat' && aiState !== 'hydra_roar') this.say(view, 'hydraHurt', x, { db: -6 });
  }

  private hearArrows(view: WorldView): void {
    const flying = new Set(view.arrows.filter((arrow) => arrow.active).map((arrow) => arrow.id));
    for (const arrow of view.arrows) {
      const known = this.arrows.get(arrow.id);
      if (!known && arrow.active) this.say(view, 'arrowBeam', arrow.x);
      const { player } = view;
      if (!known || known.heard || !player || arrow.reflected || !arrow.active) continue;
      const ahead = (player.x - arrow.x) * Math.sign(arrow.vx);
      if (ahead >= 0 && ahead <= ARROW_NEAR) {
        known.heard = true;
        this.say(view, 'arrowFlight', arrow.x);
      }
    }
    // One shot downwards that is gone without touching anybody has gone into the deck, a tick or two under where it was
    for (const { arrow } of this.arrows.values()) {
      if (flying.has(arrow.id) || !arrow.active || arrow.reflected || arrow.vy <= 0) continue;
      const now = view.arrows.find(({ id }) => id === arrow.id);
      const last = now ?? { ...arrow, x: arrow.x + arrow.vx / 30, y: arrow.y + arrow.vy / 30 };
      if (!now?.touched && last.y > view.groundY - 4) this.say(view, 'arrowHitDeck', last.x);
    }
  }

  private hearPlace(view: WorldView): void {
    const playerX = view.player?.x ?? view.centerX;
    const nearest = (changed: (now: SealState['phase'], before: SealState['phase'] | undefined) => boolean): SealState | undefined => view.seals
      .filter((seal, i) => seal.phase !== this.seals[i] && changed(seal.phase, this.seals[i]))
      .sort((a, b) => Math.abs(a.x - playerX) - Math.abs(b.x - playerX))[0];
    // one grows from the floor, or was standing asleep and wakes up
    const closing = nearest((now, before) => now === 'appearing' || (now === 'active' && before === 'dormant'));
    const opening = nearest((now) => now === 'breaking');
    if (closing) this.say(view, 'sealClose', closing.x);
    if (opening) this.say(view, 'sealOpen', opening.x);

    const { wave } = view;
    const over = (phase: WaveState['phase'] | undefined): boolean => phase === 'cleared' || phase === 'complete';
    if (wave && !over(wave.phase) && (!this.wave || this.wave.index !== wave.waveIndex || over(this.wave.phase))) {
      this.say(view, 'hordeStart', undefined, { delay: closing ? 0.55 : 0 });
    }
    if (wave && this.wave && over(wave.phase) && !over(this.wave.phase)) this.say(view, 'hordeCleared');

    if (view.altar?.phase === 'lit' && this.altar === 'asleep') this.say(view, 'altarLight', view.altar.x);
    if (view.altar?.phase === 'giving' && this.altar === 'lit') this.say(view, 'altarGift', view.altar.x);

    for (const type of ['red', 'green', 'blue'] as const) {
      if (view.collected[type] > this.collected[type]) this.say(view, ORB_SOUND[type], playerX);
    }

    const opened = view.chests.find((chest) => chest.state === 'open' && this.chests.has(chest.id) && this.chests.get(chest.id) !== 'open');
    if (opened) {
      this.say(view, 'chestOpen', opened.x);
      if (opened.type === 'red_orbs') this.say(view, 'chestOrbs', opened.x);
    }
  }

  private hearFlow(view: WorldView): void {
    const ended = this.flow === 'gameover' || this.flow === 'victory';
    if (view.flow === 'gameover' && this.flow !== 'gameover') this.say(view, 'youDied', undefined, { delay: DEFEAT_DELAY });
    if (view.flow === 'victory' && this.flow !== 'victory') this.say(view, 'victory');
    if (view.flow === 'playing' && (ended || (view.reset && this.flow !== 'title'))) this.say(view, 'restart');
  }

  private hold(view: WorldView): void {
    const playing = view.flow === 'playing';
    const set = (sound: HeldSound, on: boolean): void => void (on ? this.held.add(sound) : this.held.delete(sound));
    set('magicHum', playing && view.player !== null && view.magicPhase === 'active');
    set('chestForce', playing && view.chests.some((chest) => chest.state === 'opening'));
    set('orbFlight', playing && view.player?.isDead === false && view.orbs.some((orb) => !orb.absorbed));
  }

  private remember(view: WorldView): void {
    const { player } = view;
    // in the air it keeps the fastest of the fall, for the landing
    this.fall = player && !player.grounded ? Math.max(this.player?.grounded === false ? this.fall : 0, player.vy) : 0;
    this.player = player && { ...player };
    this.playerStep = player?.grounded ? stepOf(view.playerFrame) : null;
    this.magicPhase = view.magicPhase;
    this.flow = view.flow;
    this.enemies = new Map(view.targets.map((enemy) => {
      const frame = view.frameOf(enemy.id);
      return [enemy.id, { aiState: enemy.aiState, hp: enemy.hp, dead: isDead(enemy), step: stepOf(frame), turning: isTurning(frame) }];
    }));
    this.arrows = new Map(view.arrows.map((arrow) => [arrow.id, { arrow: { ...arrow }, heard: this.arrows.get(arrow.id)?.heard ?? false }]));
    this.collected = { ...view.collected };
    this.chests = new Map(view.chests.map((chest) => [chest.id, chest.state]));
    this.altar = view.altar?.phase ?? null;
    this.seals = view.seals.map((seal) => seal.phase);
    this.wave = view.wave && { index: view.wave.waveIndex, phase: view.wave.phase };
  }
}

const isDead = (enemy: Readonly<EntityState>): boolean => enemy.isDead || enemy.aiState === 'death';
const isTurning = (frame: string | undefined): boolean => frame?.startsWith('archer-turn') ?? false;
