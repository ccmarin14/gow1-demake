import type { MenuCue } from '../ui/menu/menuNav';

/** Everything that has a recording and is not a blow, by who or what makes it. */
export const WORLD_SOUND_NAMES = [
  'menuMove', 'menuChoose', 'menuBack', 'menuRefuse', 'menuTab', 'menuThunder',
  'stormWind', 'stormRain', 'stormSea', 'stormThunder',
  'stepRun', 'stepWalk', 'jump', 'jumpDouble', 'landSoft', 'landHard', 'roll', 'guardUp', 'parryClash', 'kratosHurt', 'kratosDeath',
  'grabLunge', 'grabClamp', 'tossTurn',
  'stepSoldier', 'soldierSlash', 'soldierHeavySlash', 'soldierWound', 'soldierGroan', 'soldierDeath', 'soldierAppear',
  'archerDraw', 'archerLoose', 'archerStep', 'archerBack', 'archerTurn', 'archerDeath',
  'arrowFlight', 'arrowBeam', 'arrowHitKratos', 'arrowHitDeck',
  'hydraRoar', 'hydraSweep', 'hydraSlam', 'hydraHurt', 'hydraDefeat',
  'magicCharge', 'magicThunder', 'magicHum', 'magicCrackle', 'magicDenied', 'altarLight', 'altarGift',
  'sealClose', 'sealOpen', 'hordeStart', 'hordeCleared',
  'orbFlight', 'orbRed', 'orbGreen', 'orbBlue', 'chestForce', 'chestOpen', 'chestOrbs',
  'youDied', 'restart', 'checkpoint', 'victory',
] as const;

export type WorldSound = (typeof WORLD_SOUND_NAMES)[number];

/** The storm: it goes through the volume of the ambience, not through the one of the effects. */
export const STORM_BEDS = ['stormWind', 'stormRain', 'stormSea'] as const satisfies readonly WorldSound[];
export const isStorm = (sound: string): boolean => sound.startsWith('storm');
export const soundsAtTheTitle = (sound: string): boolean => sound.startsWith('menu') || isStorm(sound);

/** What sounds for as long as something lasts, and the seconds it takes to go when it ends. */
export const HELD_SOUNDS = { magicHum: 0.18, chestForce: 0.1, orbFlight: 0.25 } as const satisfies Partial<Record<WorldSound, number>>;
export type HeldSound = keyof typeof HELD_SOUNDS;

/** One sound to play now. */
export interface WorldCue {
  sound: WorldSound;
  /** World x it comes from; without it, the middle. */
  x?: number;
  /** Level over the mix of the sound (dB). */
  db?: number;
  /** Seconds until it starts. */
  delay?: number;
}

export const MENU_SOUND: Readonly<Record<MenuCue, WorldSound>> = {
  move: 'menuMove', choose: 'menuChoose', back: 'menuBack', refuse: 'menuRefuse', tab: 'menuTab', thunder: 'menuThunder',
};
