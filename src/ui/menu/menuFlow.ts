/**
 * Joins the menus to the game: opens the title and the pause when the world is in them, moves them one step per tick
 * and does in the world what the player chooses. Without Phaser: `ShellScene` feeds it the controls and draws
 * `view()`.
 */
import { PLAYER_ID, type EntityState, type GameAction, type GameFlowState } from '../../sim/types';
import type { World } from '../../sim/world';
import { DEFAULT_SETTINGS, type MenuContext, type MenuSettings } from './menuModel';
import { MENU_TIMING, openPause, openTitle, stepMenu, type MenuEvent, type MenuInput, type MenuKey, type MenuState, type MenuTarget } from './menuNav';
import type { MenuStatus } from './menuScreens';
import { ReleaseGate } from './releaseGate';

const TICK_MS = 1000 / 60;
/** After a long stall the menu catches up this far and no further, like the simulation. */
const MAX_TICKS = 5;

export type MenuWorld = Pick<
  World,
  'getFlowState' | 'setFlowState' | 'reset' | 'respawnAtCheckpoint' | 'getActiveCheckpoint' | 'peekEntity'
>;

export interface FlowInput extends MenuInput {
  /** Any key, button or finger: enough for the first gesture. */
  wake?: boolean;
}

export interface FlowOptions {
  /** What the device remembers of Opciones. */
  settings?: Readonly<MenuSettings>;
  /** The menu took the controls, or gave them back. */
  onToggle?: (open: boolean) => void;
}

/** The part of a `MenuView` that comes from the game. */
export interface FlowView {
  state: MenuState;
  ctx: MenuContext;
  status: MenuStatus;
  ticks: number;
  /** Lightning of the first gesture: 1 when it strikes, 0 when it is gone. */
  flash: number;
}

/**
 * Whether Kratos owns the *Ira de Poseidón*, mana aside. He starts with it today; the lock of D-63 goes here, and
 * nowhere else in the menus.
 */
function ownsMagic(_player: Readonly<EntityState> | undefined): boolean {
  return true;
}

export class MenuFlow {
  private readonly world: MenuWorld;
  private readonly onToggle: (open: boolean) => void;
  /** Opciones as they stand: each menu opens with them. */
  settings: Readonly<MenuSettings>;
  private readonly gate = new ReleaseGate();
  private state: MenuState | null = null;
  /** Where the world was when the menu on screen opened. */
  private openedIn: GameFlowState = 'playing';
  private firstTouchDone = false;
  private wasOpen = false;
  private ticks = 0;
  private thunderTicks = 0;
  private clockMs = 0;
  /** What was pressed in frames too short to run a tick. */
  private waitingKeys = new Set<MenuKey>();
  private waitingTap: MenuTarget | undefined;

  constructor(world: MenuWorld, { settings = DEFAULT_SETTINGS, onToggle = () => {} }: FlowOptions = {}) {
    this.world = world;
    this.settings = settings;
    this.onToggle = onToggle;
    this.sync();
  }

  /** The menu has the controls (it lets go of them as soon as it starts to fade). */
  get open(): boolean {
    return this.state !== null && !this.state.closed;
  }

  /** Follows the world: it may have paused or ended, or a scenario may have been loaded over the menu (D-30). */
  sync(): void {
    const flow = this.world.getFlowState();
    const wanted = flow === 'title' || flow === 'paused';
    if (wanted && (!this.open || this.openedIn !== flow)) {
      this.state = flow === 'paused' ? openPause(this.settings) : openTitle(this.context(), { gate: !this.firstTouchDone, settings: this.settings });
      this.openedIn = flow;
      this.clockMs = 0;
      this.waitingKeys.clear();
      this.waitingTap = undefined;
    } else if (!wanted && this.open) {
      this.state = null;
    }
    if (this.open !== this.wasOpen) {
      this.wasOpen = this.open;
      this.onToggle(this.open);
    }
  }

  /** Call it once per screen frame, before the simulation. */
  update(deltaMs: number, input: FlowInput): MenuEvent[] {
    this.sync();
    const events: MenuEvent[] = [];
    if (!this.state) return events;
    for (const key of input.held) this.waitingKeys.add(key);
    this.waitingTap = input.tap ?? this.waitingTap;
    if (input.wake && this.state.screen === 'gate') this.waitingTap = { kind: 'gate' };
    this.clockMs = Math.min(this.clockMs + deltaMs, TICK_MS * MAX_TICKS);
    // a hair of tolerance: 16.666 ms frames are one tick each, not now and then none
    while (this.state && this.clockMs >= TICK_MS - 0.01) {
      this.clockMs -= TICK_MS;
      this.ticks += 1;
      this.thunderTicks = Math.max(0, this.thunderTicks - 1);
      const held = this.waitingKeys.size > 0 ? this.waitingKeys : input.held;
      const result = stepMenu(this.state, { held, tap: this.waitingTap, touch: input.touch }, this.context());
      this.waitingKeys = new Set();
      this.waitingTap = undefined;
      this.state = result.state;
      if (this.state.screen !== 'gate') this.firstTouchDone = true;
      for (const event of result.events) {
        events.push(event);
        if (event.type === 'sound' && event.cue === 'thunder') this.thunderTicks = MENU_TIMING.thunder;
        if (event.type === 'setting') this.settings = this.state.settings;
        if (event.type === 'run') this.run(event.action);
      }
      if (this.state.closed && this.state.screenTicks >= this.leavingTicks()) this.state = null;
    }
    this.sync();
    return events;
  }

  /** The actions of the game: none while a menu is open, and not the button that closed it until it is released. */
  filterActions(actions: readonly GameAction[]): GameAction[] {
    return this.open ? [] : this.gate.filter(actions);
  }

  view(): FlowView | null {
    if (!this.state) return null;
    const player = this.world.peekEntity(PLAYER_ID);
    return {
      state: this.state,
      ctx: this.context(),
      status: {
        redOrbs: player?.redOrbs ?? 0,
        gorgonEyes: player?.gorgonEyes ?? 0,
        phoenixFeathers: player?.phoenixFeathers ?? 0,
        checkpoint: this.world.getActiveCheckpoint()?.name ?? null,
      },
      ticks: this.ticks,
      flash: this.thunderTicks / MENU_TIMING.thunder,
    };
  }

  /** How much of the HUD has come in: 0 on the title, 1 in the game; in between while a new game starts. */
  get hudEntrance(): number {
    if (!this.state || this.openedIn !== 'title') return 1;
    if (!this.state.closed) return 0;
    const { hudFrom, hudTo } = MENU_TIMING;
    return Math.min(1, Math.max(0, (this.state.screenTicks - hudFrom) / (hudTo - hudFrom)));
  }

  private leavingTicks(): number {
    return this.openedIn === 'title' ? MENU_TIMING.hudTo : MENU_TIMING.out;
  }

  private context(): MenuContext {
    return {
      hasSave: false,
      hasCheckpoint: this.world.getActiveCheckpoint() !== undefined,
      optionsReady: true,
      hasMagic: ownsMagic(this.world.peekEntity(PLAYER_ID)),
    };
  }

  private run(action: Extract<MenuEvent, { type: 'run' }>['action']): void {
    switch (action) {
      case 'new-game':
      case 'continue':
        // the title is the start of the level itself: nothing to load, so nothing to cut
        break;
      case 'respawn':
        this.world.respawnAtCheckpoint();
        break;
      case 'restart-level':
        this.world.reset();
        break;
      case 'to-title':
        this.world.reset();
        this.world.setFlowState('title');
        return;
      case 'resume':
        break;
    }
    this.world.setFlowState('playing');
    this.gate.close();
  }
}
