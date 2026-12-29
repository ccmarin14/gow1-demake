/**
 * What the title and pause menus contain (D-64): items, whether each one works today and, if not, why.
 * Pure data without Phaser: `menuNav.ts` moves through it and `menuScreens.ts` draws it.
 */
import type { StrikeId } from '../../sim/strike';

/** What choosing an item asks the game to do. */
export type MenuAction =
  | 'new-game'
  | 'continue'
  | 'open-options'
  | 'resume'
  | 'respawn'
  | 'restart-level'
  | 'to-title';

/** Question asked before an action that loses something; the focus starts on `cancel`. */
export interface MenuConfirm {
  title: string;
  lines: readonly string[];
  cancel: string;
  accept: string;
}

interface MenuItemBase {
  id: string;
  label: string;
  /** Line shown under the list while the item has the focus. */
  description: string;
}

/** A disabled item has a reason and no action at all: there is nothing it could run. */
export type MenuItem =
  | (MenuItemBase & { enabled: true; action: MenuAction; confirm?: MenuConfirm })
  | (MenuItemBase & { enabled: false; reason: string });

/** The facts of the game the menus depend on. */
export interface MenuContext {
  /** A game is saved on this device. */
  hasSave: boolean;
  /** Kratos has reached a checkpoint in the current level. */
  hasCheckpoint: boolean;
  /** The settings change something in the game; until then Opciones is coming soon. */
  optionsReady: boolean;
  /** Kratos has the *Ira de Poseidón* (D-63: he finds it at an altar). */
  hasMagic: boolean;
}

export const COMING_SOON = 'Próximamente';

function optionsItem(ctx: MenuContext): MenuItem {
  const base = { id: 'options', label: 'OPCIONES', description: 'Sonido, pantalla y controles.' };
  return ctx.optionsReady
    ? { ...base, enabled: true, action: 'open-options' }
    : { ...base, enabled: false, reason: COMING_SOON };
}

export function titleItems(ctx: MenuContext): readonly MenuItem[] {
  return [
    {
      id: 'new-game',
      label: 'NUEVO JUEGO',
      description: 'Empieza en la cubierta, bajo la tormenta.',
      enabled: true,
      action: 'new-game',
      confirm: ctx.hasSave
        ? {
            title: '¿NUEVO JUEGO?',
            lines: ['Se borrará la partida guardada', 'en este dispositivo.'],
            cancel: 'VOLVER',
            accept: 'EMPEZAR',
          }
        : undefined,
    },
    ctx.hasSave
      ? {
          id: 'continue',
          label: 'CONTINUAR',
          description: 'Sigue desde el último punto de control.',
          enabled: true,
          action: 'continue',
        }
      : {
          id: 'continue',
          label: 'CONTINUAR',
          description: 'Se activa al llegar a un punto de control.',
          enabled: false,
          reason: 'Sin partida guardada',
        },
    optionsItem(ctx),
    { id: 'extras', label: 'EXTRAS', description: 'Todavía no hay contenido.', enabled: false, reason: COMING_SOON },
    { id: 'credits', label: 'CRÉDITOS', description: 'Todavía no hay contenido.', enabled: false, reason: COMING_SOON },
  ];
}

export type PauseTabId = 'pause' | 'moves' | 'arms';

export const PAUSE_TABS: readonly { id: PauseTabId; label: string; locked: boolean }[] = [
  { id: 'pause', label: 'PAUSA', locked: false },
  { id: 'moves', label: 'ATAQUES', locked: false },
  { id: 'arms', label: 'ARMAS Y MAGIA', locked: true },
];

export function pauseItems(ctx: MenuContext): readonly MenuItem[] {
  return [
    {
      id: 'resume',
      label: 'REANUDAR',
      description: 'Vuelve al combate donde lo dejaste.',
      enabled: true,
      action: 'resume',
    },
    optionsItem(ctx),
    ctx.hasCheckpoint
      ? {
          id: 'retry',
          label: 'VOLVER AL PUNTO DE CONTROL',
          description: 'Repite desde el último punto de control.',
          enabled: true,
          action: 'respawn',
          confirm: {
            title: '¿VOLVER ATRÁS?',
            lines: ['Perderás lo hecho desde el último', 'punto de control.'],
            cancel: 'SEGUIR',
            accept: 'VOLVER',
          },
        }
      : {
          id: 'retry',
          label: 'REINICIAR NIVEL',
          description: 'Aún no llegas a un punto de control.',
          enabled: true,
          action: 'restart-level',
          confirm: {
            title: '¿REINICIAR NIVEL?',
            lines: ['Volverás al principio y perderás', 'lo hecho en este nivel.'],
            cancel: 'SEGUIR',
            accept: 'REINICIAR',
          },
        },
    {
      id: 'to-title',
      label: 'SALIR AL TÍTULO',
      description: 'Deja la partida y vuelve al menú de inicio.',
      enabled: true,
      action: 'to-title',
      confirm: {
        title: '¿SALIR AL TÍTULO?',
        lines: ctx.hasCheckpoint
          ? ['Perderás lo hecho desde el último', 'punto de control.']
          : ['Perderás lo hecho en este nivel.'],
        cancel: 'SEGUIR',
        accept: 'SALIR',
      },
    },
  ];
}

/** Weapons and magic: visible, with their upgrade disabled (D-64). No costs or levels until they are designed. */
export function armsItems(ctx: MenuContext): readonly MenuItem[] {
  return [
    {
      id: 'upgrade-blades',
      label: 'ESPADAS DEL CAOS',
      description: 'Tus dos hojas encadenadas.',
      enabled: false,
      reason: COMING_SOON,
    },
    {
      id: 'upgrade-poseidon',
      label: 'IRA DE POSEIDÓN',
      description: ctx.hasMagic ? 'Rayos y una onda a tu alrededor.' : 'Aún no la tienes.',
      enabled: false,
      reason: COMING_SOON,
    },
  ];
}

/** A button of the pad, whatever the device calls it. */
export type MenuButton =
  | 'square' | 'triangle' | 'circle' | 'cross'
  | 'l1' | 'l2' | 'r1' | 'r2'
  | 'down' | 'roll' | 'menu-back';

export interface Move {
  name: string;
  description: string;
  /** Buttons in order, each with an optional note such as `×6` or `mantén`. */
  combo: readonly { button: MenuButton; note?: string }[];
  /** Strikes of the simulation behind the entry (moves of other systems have none). */
  strikes?: readonly StrikeId[];
}

export interface MoveGroup {
  label: string;
  /** Texture of Kratos in a pose of the group. */
  pose: string;
  moves: readonly Move[];
}

const MAGIC_MOVE = 'Ira de Poseidón';

/** The moves that exist in the game today. */
const MOVE_GROUPS: readonly MoveGroup[] = [
  {
    label: 'SUELO',
    pose: 'kratos-sq3-f',
    moves: [
      {
        name: 'Combo de seis golpes',
        description: 'Cadena rápida al frente.',
        combo: [{ button: 'square', note: '×6' }],
        strikes: ['square1', 'square2', 'square3', 'square4', 'square5', 'square6'],
      },
      {
        name: 'Pluma de Prometeo',
        description: 'Remate que derriba.',
        combo: [{ button: 'square', note: '×2-4' }, { button: 'triangle' }],
        strikes: ['plume'],
      },
      {
        name: 'Espíritu de Hércules',
        description: 'El más fuerte: salta y deja fuego.',
        combo: [{ button: 'square', note: '×5' }, { button: 'triangle' }],
        strikes: ['spirit'],
      },
      {
        name: 'Tajo doble',
        description: 'Dos golpes pesados.',
        combo: [{ button: 'triangle' }],
        strikes: ['triangle'],
      },
      {
        name: 'Ascensión',
        description: 'Lo lanza; mantén más y saltas.',
        combo: [{ button: 'triangle', note: 'mantén' }],
        strikes: ['launcher', 'ascension'],
      },
    ],
  },
  {
    label: 'AGARRE',
    pose: 'kratos-grab-hold',
    moves: [
      { name: 'Agarrar', description: 'Sujeta al enemigo del cuello.', combo: [{ button: 'circle' }] },
      { name: 'Lanzar', description: 'Lo gira y lo arroja.', combo: [{ button: 'circle' }, { button: 'square' }] },
      { name: 'Desgarrar', description: 'Lo parte en dos.', combo: [{ button: 'circle' }, { button: 'triangle' }] },
      { name: 'Machacar', description: 'Puñetazos, azote y puñaladas.', combo: [{ button: 'circle', note: '×5' }] },
    ],
  },
  {
    label: 'AIRE',
    pose: 'kratos-aq2-b',
    moves: [
      { name: 'Doble salto', description: 'El segundo, ya en el aire.', combo: [{ button: 'cross', note: '×2' }] },
      {
        name: 'Combo aéreo',
        description: 'Mantiene arriba al enemigo.',
        combo: [{ button: 'square', note: '×3' }],
        strikes: ['air1', 'air2', 'air3'],
      },
      {
        name: 'Golpe vertical',
        description: 'Cae con fuerza sobre la cubierta.',
        combo: [{ button: 'triangle' }],
        strikes: ['airTriangle'],
      },
      { name: 'Agarre aéreo', description: 'Los dos en el aire, de cerca.', combo: [{ button: 'circle' }] },
      {
        name: 'Arpón de Orión',
        description: 'Con el enemigo ya lanzado.',
        combo: [{ button: 'circle' }],
        strikes: ['harpoon'],
      },
    ],
  },
  {
    label: 'DEFENSA',
    pose: 'kratos-guard-b',
    moves: [
      { name: 'Guardia', description: 'Gira con la dirección. Tocada, desvía.', combo: [{ button: 'l1', note: 'mantén' }] },
      { name: 'Desvío', description: 'Justo antes del golpe.', combo: [{ button: 'r1' }] },
      { name: 'Rodar', description: 'Encadena otra, salto o golpe.', combo: [{ button: 'roll' }] },
      { name: MAGIC_MOVE, description: 'Gasta magia.', combo: [{ button: 'l2' }] },
      {
        name: 'Bajar',
        description: 'Suelta la plataforma.',
        combo: [{ button: 'down', note: '+' }, { button: 'cross' }],
      },
    ],
  },
];

/** The moves Kratos has: without the magic, its entry is not there. */
export function moveGroups(hasMagic: boolean): readonly MoveGroup[] {
  if (hasMagic) return MOVE_GROUPS;
  return MOVE_GROUPS.map((group) => ({ ...group, moves: group.moves.filter((move) => move.name !== MAGIC_MOVE) }));
}

export type SettingId = 'effects' | 'ambience' | 'shake' | 'flashes' | 'buttons';

/** Every setting is a step from 0 to the `max` of its row. */
export type MenuSettings = Record<SettingId, number>;

/** `shake`: normal, soft, none. `flashes`: normal, soft. `buttons`: normal, large. */
export const DEFAULT_SETTINGS: Readonly<MenuSettings> = { effects: 8, ambience: 5, shake: 0, flashes: 0, buttons: 0 };

export interface OptionRow {
  id: SettingId;
  label: string;
  description: string;
  max: number;
  /** Written values; a row without them is a volume bar. */
  values?: readonly string[];
}

const OPTION_ROWS: readonly OptionRow[] = [
  { id: 'effects', label: 'EFECTOS', description: 'Volumen de golpes, voces y magia.', max: 10 },
  { id: 'ambience', label: 'AMBIENTE', description: 'Volumen de la música y la tormenta.', max: 10 },
  {
    id: 'shake',
    label: 'SACUDIDA',
    description: 'Cuánto tiembla la pantalla con los golpes.',
    max: 2,
    values: ['Normal', 'Suave', 'No'],
  },
  {
    id: 'flashes',
    label: 'DESTELLOS',
    description: 'Fuerza de relámpagos y destellos.',
    max: 1,
    values: ['Normales', 'Suaves'],
  },
  {
    id: 'buttons',
    label: 'BOTONES',
    description: 'Tamaño de los botones en pantalla.',
    max: 1,
    values: ['Normales', 'Grandes'],
  },
];

export function optionRows(touch: boolean): readonly OptionRow[] {
  return touch ? OPTION_ROWS : OPTION_ROWS.filter((row) => row.id !== 'buttons');
}
