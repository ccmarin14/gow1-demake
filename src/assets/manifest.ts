import { BLOW_RECORDINGS } from '../audio/recordings';
import { WORLD_SOUND_NAMES, soundsAtTheTitle, type WorldSound } from '../audio/worldSound';
import { PLAYER_SPRITE_HEIGHT, PLAYER_SPRITE_WIDTH } from '../config';
import { STRIKES } from '../sim/strike';
import { SHEET_KEYS } from '../ui/menu/menuArt';

export type AssetDomain =
  | 'characters'
  | 'environment'
  | 'ui'
  | 'fx'
  | 'audio'
  | 'data';

export interface AssetEntry {
  key: string;
  path: string;
  /** `audio` does not go through Phaser: `SoundManager` loads it behind the game. */
  type?: 'image' | 'spritesheet' | 'audio';
  frameWidth?: number;
  frameHeight?: number;
}

export const CHARACTER_FRAME_WIDTH = PLAYER_SPRITE_WIDTH;
export const CHARACTER_FRAME_HEIGHT = PLAYER_SPRITE_HEIGHT;

function characterSheet(key: string, path: string): AssetEntry {
  return {
    key,
    path,
    type: 'spritesheet',
    frameWidth: CHARACTER_FRAME_WIDTH,
    frameHeight: CHARACTER_FRAME_HEIGHT,
  };
}

/** Blade of Chaos sprite (grid `grids/blades/blade.txt`), drawn by `WeaponLayer`. */
export const BLADE_KEY = 'blade-of-chaos';

/** Static fallback pose for every state that has no drawn frames yet. */
const STATIC_KEY = 'kratos-idle-00';

/**
 * Idle loop: hunched wide stance panting like GoW 1 (D-34 blockout). Three
 * poses, exhale -> mid -> inhale, played back and forth.
 */
const IDLE_POSES = ['kratos-idle-00', 'kratos-idle-01', 'kratos-idle-02'] as const;
export const IDLE_KEYS: readonly string[] = [...IDLE_POSES, IDLE_POSES[1]];
/** Run cycle: a long stride with a flight in it (`scripts/pose_render/gait.py`). `kratos-run-0N` is the previous one. */
export const RUN_KEYS: readonly string[] = Array.from({ length: 8 }, (_, i) => `kratos-run-long-0${i}`);
/** Walk cycle, step by step with the run: the same foot comes down in the same frame of both. */
export const WALK_KEYS: readonly string[] = Array.from({ length: 8 }, (_, i) => `kratos-walk-0${i}`);
/** Airborne blockout poses (D-34): knees tucked while rising, open while falling. */
export const AIR_RISE_KEY = 'kratos-air-00';
export const AIR_FALL_KEY = 'kratos-air-01';
/** Crouched as he lands from a jump or a fall. */
export const LAND_KEY = 'kratos-land-a';
/** Double jump: arms thrust down, knees tucked, as if pushing off the air. */
export const AIR_DOUBLE_KEY = 'kratos-air-02';
/** Poseidon's Rage frame: Ki-like arms raised while he resists the shock. */
export const MAGIC_TENSION_KEY = 'kratos-magic-tension';
/** Roll blockout (D-34): crouch, dive, hands down, curled, recover; spread over the roll. */
export const ROLL_KEYS: readonly string[] = Array.from({ length: 5 }, (_, i) => `kratos-roll-0${i}`);

/** Texture of a strike body pose (`StrikePhase.pose`). */
export function strikeFrameKey(pose: string): string {
  return `kratos-${pose}`;
}
/** Body poses of every strike (D-37 blockouts, `grids/kratos/sq1-*.txt`). */
export const STRIKE_KEYS: readonly string[] = [
  ...new Set(Object.values(STRIKES).flatMap((strike) => strike.phases.map((phase) => strikeFrameKey(phase.pose)))),
];

/** Body poses of the Circle grab and its three follow-ups (□ throw, △ break, ○ slam). */
export const GRAB_KEYS: readonly string[] = [
  'kratos-grab-lunge',
  'kratos-grab-hold',
  'kratos-grab-spin-a',
  'kratos-grab-spin-b',
  'kratos-grab-throw-a',
  'kratos-grab-throw-b',
  'kratos-grab-break-a',
  'kratos-grab-break-b',
  'kratos-grab-slam-a',
  'kratos-grab-slam-b',
  'kratos-grab-slam-c',
  'kratos-grab-punch-a',
  'kratos-grab-punch-b',
  'kratos-grab-stab-a',
  'kratos-grab-stab-b',
  'kratos-grab-stab-up',
  'kratos-grab-whiff-recover',
  'kratos-grab-toss-stab',
  'kratos-grab-toss-raise',
  // the finisher of the Hydra
  ...['grip', 'raise', 'plunge', 'wrench', 'haul-a', 'haul-b', 'nail', 'call'].map((name) => `kratos-hydra-${name}`),
];

/** Body poses of the block (L1): raising and held with the blades crossed in front. */
export const GUARD_KEYS: readonly string[] = ['kratos-guard-a', 'kratos-guard-b'];

/** Additional grid-derived frames, one PNG each, drawn in full. */
export const PLAYER_FRAME_KEYS: readonly string[] = [
  ...IDLE_POSES.slice(1),
  ...RUN_KEYS,
  ...WALK_KEYS,
  AIR_RISE_KEY,
  AIR_FALL_KEY,
  AIR_DOUBLE_KEY,
  LAND_KEY,
  ...ROLL_KEYS,
  ...STRIKE_KEYS,
  ...GRAB_KEYS,
  ...GUARD_KEYS,
  MAGIC_TENSION_KEY,
];

/** All 27 approved legionnaire frames (64x56, ground anchor at 55). */
export const LEGIONNAIRE_FRAME_KEYS: readonly string[] = [
  'legionnaire-idle-00',
  ...Array.from({ length: 8 }, (_, i) => `legionnaire-walk-0${i}`),
  ...Array.from({ length: 4 }, (_, i) => `legionnaire-windup-0${i}`),
  ...Array.from({ length: 4 }, (_, i) => `legionnaire-slash-0${i}`),
  ...Array.from({ length: 3 }, (_, i) => `legionnaire-recover-0${i}`),
  'legionnaire-hitstun-00',
  'legionnaire-hitstun-01',
  'legionnaire-held-00',
  'legionnaire-held-01',
  'legionnaire-flip-00',
  'legionnaire-flip-01',
  'legionnaire-flip-02',
  'legionnaire-tumble-00',
  'legionnaire-tumble-01',
  'legionnaire-tumble-02',
  'legionnaire-tumble-03',
  'legionnaire-juggle-00',
  'legionnaire-juggle-01',
  'legionnaire-death-00',
  'legionnaire-death-01',
  'legionnaire-death-02',
];

/** The archer: at rest, and drawing his bow for a level shot. */
export const ARCHER_KEY = 'archer-idle-00';
export const ARCHER_AIM_KEY = 'archer-aim-00';
/** The angles he shoots at from his platform, down and up, by the name of their drawings. */
const ARCHER_TILTS = ['d15', 'd30', 'd45', 'u15', 'u30', 'u45'];
const numbered = (name: string, count: number): string[] => Array.from({ length: count }, (_, i) => `${name}-0${i}`);
/** Every drawing of the archer (grids `grids/archer/`, D-34). */
export const ARCHER_FRAME_KEYS: readonly string[] = [
  'idle-00',
  'draw-00',
  'lower-00',
  ...['00', ...ARCHER_TILTS].flatMap((tilt) => [`aim-${tilt}`, `loose-a-${tilt}`, `loose-b-${tilt}`, `arrow-${tilt}-0`, `arrow-${tilt}-1`]),
  ...numbered('walk', 8),
  ...numbered('back', 8),
  ...numbered('turn', 2),
  ...numbered('hit', 3),
  ...numbered('air', 2),
  ...numbered('held', 2),
  ...numbered('flip', 3),
  ...numbered('tumble', 4),
  ...numbered('death', 6),
  ...numbered('spawn', 4),
].map((name) => `archer-${name}`);

/** The head of the Hydra in her finisher (grids `grids/hydra/`), and where on their canvas the deck under it is. */
export const HYDRA_FRAME_KEYS: readonly string[] = [
  // as she fights
  'idle', 'idle-b', 'rise', 'warn-bite', 'coil', 'bite', 'spent', 'warn-slam', 'slam', 'stuck', 'warn-sweep', 'sweep', 'dazed', 'hurt', 'hurt-low',
  // in her finisher
  'fall', 'down', 'jolt', 'bound', 'struck', 'dead', 'rear',
].map((name) => `hydra-${name}`);
/** Column of every drawing that falls under her head: they are as wide as the neck of each one needs. */
export const HYDRA_CANVAS = { feetX: 110 } as const;

/** The altar of Poseidon, dark and with its light. */
export const ALTAR_KEYS = { asleep: 'altar', lit: 'altar-lit' } as const;

/** Face of the magic seal (grids `grids/seal/lion*.txt`): asleep, awake and at the moment of a blow. */
export const SEAL_LION_KEYS = {
  dormant: 'seal-lion-dormant',
  awake: 'seal-lion',
  struck: 'seal-lion-struck',
} as const;

const worldEntry = (key: WorldSound) => ({ key, path: `assets/audio/world/${key}.mp3`, type: 'audio' as const });

export const ASSETS: Record<AssetDomain, readonly AssetEntry[]> = {
  characters: [
    characterSheet(STATIC_KEY, `assets/characters/${STATIC_KEY}.png`),
    ...PLAYER_FRAME_KEYS.map((key) => ({
      key,
      path: `assets/characters/${key}.png`,
    })),
    { key: BLADE_KEY, path: `assets/characters/${BLADE_KEY}.png` },
    ...ARCHER_FRAME_KEYS.map((key) => ({
      key,
      path: `assets/characters/${key}.png`,
    })),
    ...HYDRA_FRAME_KEYS.map((key) => ({ key, path: `assets/characters/${key}.png` })),
    ...LEGIONNAIRE_FRAME_KEYS.map((key) => ({
      key,
      path: `assets/characters/${key}.png`,
    })),
  ],
  environment: [
    { key: 'egeo-fondo', path: 'assets/environment/egeo-fondo.png' },
  ],
  ui: [
    { key: 'hud-sword-pixel', path: 'assets/ui/hud-sword-pixel.png' },
    { key: 'hud-sword-faithful', path: 'assets/ui/hud-sword-faithful.png' },
    ...SHEET_KEYS.map((key) => ({ key, path: `assets/ui/${key}.png` })),
  ],
  fx: [...Object.values(SEAL_LION_KEYS), ...Object.values(ALTAR_KEYS)].map((key) => ({ key, path: `assets/fx/${key}.png` })),
  // The recorded sounds (`scripts/audio/build.mjs`), by the names of `src/audio/blowSound.ts` and `worldSound.ts`; they load
  // in this order: what the title needs, the blows and the rest
  audio: [
    ...WORLD_SOUND_NAMES.filter(soundsAtTheTitle).map(worldEntry),
    ...Object.keys(BLOW_RECORDINGS).map((key) => ({ key, path: `assets/audio/blows/${key}.mp3`, type: 'audio' as const })),
    ...WORLD_SOUND_NAMES.filter((name) => !soundsAtTheTitle(name)).map(worldEntry),
  ],
  data: [],
};

export const ASSET_DOMAINS = Object.keys(ASSETS) as AssetDomain[];

export const BACKGROUND_KEY = ASSETS.environment[0].key;
export const PLAYER_KEY = STATIC_KEY;

export const IDLE_KEY = 'kratos-idle';
export const RUN_KEY = 'kratos-run';
export const WALK_KEY = 'kratos-walk';
