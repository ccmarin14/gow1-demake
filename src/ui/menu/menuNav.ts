/**
 * How the player moves through the title and pause menus: focus, tabs, choices, confirmations and options. A pure
 * step per tick: `stepMenu(state, input, context)` returns the next state and what the game has to do about it.
 */
import {
  DEFAULT_SETTINGS,
  PAUSE_TABS,
  armsItems,
  moveGroups,
  optionRows,
  pauseItems,
  titleItems,
  type MenuAction,
  type MenuConfirm,
  type MenuContext,
  type MenuItem,
  type MenuSettings,
  type SettingId,
} from './menuModel';

/** Ticks of the simulation clock (60 per second). */
export const MENU_TIMING = {
  /** A held direction moves again after this many ticks, then every `repeatEvery`. */
  repeatDelay: 18,
  repeatEvery: 6,
  /** Length of the shake of a disabled item. */
  refuse: 12,
  /** How long each thing takes to appear, and the menu to leave. */
  focus: 4,
  tab: 6,
  pauseIn: 8,
  titleIn: 20,
  out: 6,
  /** Lightning that answers the first gesture. */
  thunder: 21,
  /** A new game: the chosen item glows, the menu fades over the same deck, and then the HUD slides in. */
  titleOutFrom: 7,
  titleOutTo: 43,
  hudFrom: 45,
  hudTo: 66,
} as const;

export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'tab-prev' | 'tab-next' | 'start';

/** What a finger or the mouse can hit; `menuScreens.hitTest` finds it. */
export type MenuTarget =
  | { kind: 'gate' }
  | { kind: 'back' }
  | { kind: 'item' | 'tab' | 'dialog'; index: number }
  | { kind: 'setting'; index: number; step: -1 | 1 };

export interface MenuInput {
  held: ReadonlySet<MenuKey>;
  /** Something tapped on this tick. */
  tap?: MenuTarget;
  /** The device is a touch screen: it has one more option (button size). */
  touch?: boolean;
}

export type MenuCue = 'move' | 'choose' | 'back' | 'refuse' | 'tab' | 'thunder';

export type MenuEvent =
  | { type: 'run'; action: Exclude<MenuAction, 'open-options'> }
  | { type: 'setting'; id: SettingId; value: number }
  | { type: 'sound'; cue: MenuCue };

export interface MenuDialog {
  confirm: MenuConfirm;
  action: MenuAction;
  /** 0 is the safe answer. */
  focus: number;
}

export interface MenuState {
  /** `gate`: the title waiting for the first touch, without which a browser plays no sound. */
  screen: 'gate' | 'title' | 'pause' | 'options';
  /** Screen the options go back to. */
  optionsFrom: 'title' | 'pause';
  tab: number;
  focus: { title: number; tabs: readonly number[]; options: number };
  dialog: MenuDialog | null;
  settings: Readonly<MenuSettings>;
  /** Keys down on the last tick; `null` until the first one, whose keys were pressed before the menu existed. */
  held: ReadonlySet<MenuKey> | null;
  repeatTicks: number;
  /** Ticks since the screen appeared (or the menu closed), since the tab changed and since the focus moved. */
  screenTicks: number;
  tabTicks: number;
  focusTicks: number;
  /** Ticks left of the refusal shake. */
  refusedTicks: number;
  /** An action already ran: the menu takes nothing else. */
  closed: boolean;
}

function open(screen: MenuState['screen'], titleFocus: number, settings: Readonly<MenuSettings>): MenuState {
  return {
    screen,
    optionsFrom: screen === 'pause' ? 'pause' : 'title',
    tab: 0,
    focus: { title: titleFocus, tabs: PAUSE_TABS.map(() => 0), options: 0 },
    dialog: null,
    settings,
    held: null,
    repeatTicks: 0,
    screenTicks: 0,
    tabTicks: 0,
    focusTicks: 0,
    refusedTicks: 0,
    closed: false,
  };
}

/** The title, on Continuar when there is a game to continue. `gate` asks for the first touch before the items. */
export function openTitle(ctx: MenuContext, { gate, settings = DEFAULT_SETTINGS }: { gate: boolean; settings?: Readonly<MenuSettings> }): MenuState {
  const saved = titleItems(ctx).findIndex((item) => item.id === 'continue' && item.enabled);
  return open(gate ? 'gate' : 'title', Math.max(0, saved), settings);
}

export function openPause(settings: Readonly<MenuSettings> = DEFAULT_SETTINGS): MenuState {
  return open('pause', 0, settings);
}

/** Items of the list on screen; the moves tab is a list to look at and has none. */
export function currentItems(state: MenuState, ctx: MenuContext): readonly MenuItem[] {
  if (state.screen === 'title') return titleItems(ctx);
  if (state.screen !== 'pause') return [];
  const tab = PAUSE_TABS[state.tab].id;
  return tab === 'pause' ? pauseItems(ctx) : tab === 'arms' ? armsItems(ctx) : [];
}

export function currentFocus(state: MenuState): number {
  if (state.screen === 'options') return state.focus.options;
  return state.screen === 'pause' ? state.focus.tabs[state.tab] : state.focus.title;
}

/** Row of the options with the focus. Only touch has the last one: leaving the screen for a gamepad moves it up. */
export function optionFocus(state: MenuState, touch: boolean): number {
  return Math.min(state.focus.options, optionRows(touch).length - 1);
}

function listLength(state: MenuState, ctx: MenuContext, touch: boolean): number {
  if (state.screen === 'options') return optionRows(touch).length;
  if (state.screen === 'pause' && PAUSE_TABS[state.tab].id === 'moves') return moveGroups(ctx.hasMagic).length;
  return currentItems(state, ctx).length;
}

const REPEATING: readonly MenuKey[] = ['up', 'down', 'left', 'right'];
const wrap = (value: number, length: number): number => ((value % length) + length) % length;

export function stepMenu(previous: MenuState, input: MenuInput, ctx: MenuContext): { state: MenuState; events: MenuEvent[] } {
  const events: MenuEvent[] = [];
  const state: MenuState = {
    ...previous,
    held: new Set(input.held),
    screenTicks: previous.screenTicks + 1,
    tabTicks: previous.tabTicks + 1,
    focusTicks: previous.focusTicks + 1,
    refusedTicks: Math.max(0, previous.refusedTicks - 1),
  };
  if (state.closed) return { state, events };
  const touch = input.touch ?? false;
  if (state.screen === 'options') state.focus = { ...state.focus, options: optionFocus(state, touch) };
  const sound = (cue: MenuCue): void => {
    events.push({ type: 'sound', cue });
  };

  const setFocus = (index: number): void => {
    if (index === currentFocus(state)) return;
    if (state.screen === 'options') state.focus = { ...state.focus, options: index };
    else if (state.screen === 'title') state.focus = { ...state.focus, title: index };
    else state.focus = { ...state.focus, tabs: state.focus.tabs.map((value, tab) => (tab === state.tab ? index : value)) };
    state.focusTicks = 0;
    state.refusedTicks = 0;
  };
  const show = (screen: MenuState['screen']): void => {
    state.screen = screen;
    state.screenTicks = 0;
    state.focusTicks = 0;
    state.refusedTicks = 0;
  };
  const showTab = (index: number): void => {
    if (state.screen !== 'pause' || index === state.tab) return;
    state.tab = index;
    state.tabTicks = 0;
    state.focusTicks = 0;
    state.refusedTicks = 0;
    sound('tab');
  };
  const run = (action: MenuAction): void => {
    if (action === 'open-options') {
      state.optionsFrom = state.screen === 'pause' ? 'pause' : 'title';
      state.focus = { ...state.focus, options: 0 };
      show('options');
      return;
    }
    state.closed = true;
    state.screenTicks = 0;
    events.push({ type: 'run', action });
  };
  const choose = (): void => {
    const item = currentItems(state, ctx)[currentFocus(state)];
    if (!item) return;
    if (!item.enabled) {
      state.refusedTicks = MENU_TIMING.refuse;
      sound('refuse');
      return;
    }
    sound('choose');
    if (item.confirm) {
      state.dialog = { confirm: item.confirm, action: item.action, focus: 0 };
      state.focusTicks = 0;
    } else run(item.action);
  };
  const answer = (): void => {
    const dialog = state.dialog!;
    state.dialog = null;
    if (dialog.focus === 1) {
      sound('choose');
      run(dialog.action);
    } else sound('back');
  };
  const goBack = (): void => {
    if (state.screen === 'options') {
      sound('back');
      show(state.optionsFrom);
    } else if (state.screen === 'pause') {
      sound('back');
      run('resume');
    }
  };
  const change = (step: -1 | 1): void => {
    const row = optionRows(touch)[state.focus.options];
    const value = Math.min(row.max, Math.max(0, state.settings[row.id] + step));
    if (value === state.settings[row.id]) return;
    state.settings = { ...state.settings, [row.id]: value };
    events.push({ type: 'setting', id: row.id, value });
    sound('move');
  };

  const press = (key: MenuKey, repeated: boolean): void => {
    if (state.closed) return;
    if (state.screen === 'gate') {
      if (key === 'confirm' || key === 'start') wake();
      return;
    }
    if (state.dialog) {
      if (key === 'confirm') answer();
      else if (key === 'back') {
        state.dialog = null;
        sound('back');
      } else if (REPEATING.includes(key) && !repeated) {
        state.dialog = { ...state.dialog, focus: 1 - state.dialog.focus };
        state.focusTicks = 0;
        sound('move');
      }
      return;
    }
    switch (key) {
      case 'up':
      case 'down':
        setFocus(wrap(currentFocus(state) + (key === 'up' ? -1 : 1), listLength(state, ctx, touch)));
        sound('move');
        break;
      case 'left':
      case 'right':
        if (state.screen === 'options') change(key === 'left' ? -1 : 1);
        else if (!repeated) showTab(wrap(state.tab + (key === 'left' ? -1 : 1), PAUSE_TABS.length));
        break;
      case 'tab-prev':
      case 'tab-next':
        showTab(wrap(state.tab + (key === 'tab-prev' ? -1 : 1), PAUSE_TABS.length));
        break;
      case 'confirm':
        choose();
        break;
      case 'back':
        goBack();
        break;
      case 'start':
        if (state.screen === 'title') choose();
        else goBack();
        break;
    }
  };
  const wake = (): void => {
    show('title');
    sound('thunder');
  };
  const tap = (target: MenuTarget): void => {
    if (state.screen === 'gate') return wake();
    if (state.dialog) {
      if (target.kind === 'dialog' && (target.index === 0 || target.index === 1)) {
        state.dialog = { ...state.dialog, focus: target.index };
        answer();
      }
      return;
    }
    if (target.kind === 'back') goBack();
    else if (target.kind === 'tab' && target.index in PAUSE_TABS) showTab(target.index);
    else if (target.kind === 'setting' && state.screen === 'options' && target.index in optionRows(touch)) {
      setFocus(target.index);
      change(target.step);
    } else if (target.kind === 'item' && target.index >= 0 && target.index < listLength(state, ctx, touch)) {
      setFocus(target.index);
      choose();
    }
  };

  if (input.tap) tap(input.tap);
  // the keys of the first tick were pressed before the menu opened, and the first gesture only wakes the title:
  // neither counts until it is released
  const woke = previous.screen === 'gate' && input.tap !== undefined;
  if (previous.held && !woke) {
    const repeating = REPEATING.find((key) => input.held.has(key) && previous.held!.has(key));
    state.repeatTicks = repeating ? previous.repeatTicks + 1 : 0;
    for (const key of input.held) if (!previous.held.has(key)) press(key, false);
    const late = state.repeatTicks - MENU_TIMING.repeatDelay;
    if (repeating && late >= 0 && late % MENU_TIMING.repeatEvery === 0) press(repeating, true);
  }
  return { state, events };
}
