/**
 * What the player chose in Opciones, remembered on this device, and what each choice does. The record is only a
 * convenience: without a storage, or with a damaged one, the game plays with the defaults.
 */
import { DEFAULT_SETTINGS, optionRows, type MenuSettings } from './ui/menu/menuModel';

export const SETTINGS_KEY = 'gow-8b.settings';
/** Raise it when a value changes meaning: older records are then ignored. */
const VERSION = 1;

export type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The value of each row, or its default when the stored one is not a step of that row. */
function valid(values: Record<string, unknown>): MenuSettings {
  const settings = { ...DEFAULT_SETTINGS };
  for (const { id, max } of optionRows(true)) {
    const value = values[id];
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max) settings[id] = value;
  }
  return settings;
}

export function loadSettings(storage?: SettingsStorage): MenuSettings {
  try {
    // a blocked storage throws when it is named, not only when it is used
    const record: unknown = JSON.parse((storage ?? localStorage).getItem(SETTINGS_KEY) ?? 'null');
    const { version, values } = (record ?? {}) as { version?: unknown; values?: unknown };
    if (version === VERSION && typeof values === 'object' && values) return valid(values as Record<string, unknown>);
  } catch {
    // blocked or damaged: the defaults
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(values: Readonly<MenuSettings>, storage?: SettingsStorage): void {
  try {
    (storage ?? localStorage).setItem(SETTINGS_KEY, JSON.stringify({ version: VERSION, values }));
  } catch {
    // blocked or full: the choice lasts until the page closes
  }
}

/** Every setting as the game uses it; with the defaults all of them leave the game as it was designed. */
export interface AppliedSettings {
  /** Volumes over the designed mix: 0 is silence, 1 the mix. */
  effects: number;
  ambience: number;
  /** How much of a camera shake is left. */
  shake: number;
  /** How much of a flash is left; never none, because a parry flash is information. */
  flash: number;
  largeButtons: boolean;
}

const SHAKE = [1, 0.5, 0] as const;
const FLASH = [1, 0.5] as const;

export function applied(settings: Readonly<MenuSettings>): AppliedSettings {
  return {
    effects: settings.effects / DEFAULT_SETTINGS.effects,
    ambience: settings.ambience / DEFAULT_SETTINGS.ambience,
    shake: SHAKE[settings.shake],
    flash: FLASH[settings.flashes],
    largeButtons: settings.buttons === 1,
  };
}
