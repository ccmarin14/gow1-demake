import type { Blow, ContactNotice, Material } from '../sim/types';
import type { StrikeId } from '../sim/strike';
import type { WorldSound } from './worldSound';

/** The voice of an attack: its weight and its shape. */
export type SwingVoice = 'light' | 'sixth' | 'heavy' | 'launcher' | 'air' | 'airHeavy' | 'plume';
export type BlowVoice = SwingVoice | 'harpoonBite' | 'harpoonSlam' | 'slam' | 'stab' | 'rip' | 'punch' | 'counter' | 'block';

/** What sounds when a blow lands: attack and material. */
export type BlowSound = `${BlowVoice}-${Material}`;
/** What sounds when an attack starts. */
export type SwingSound = `swing-${SwingVoice}` | 'harpoonChain';

/** Everything that has a recording. */
export type Sound = BlowSound | SwingSound | WorldSound;

/** Most blows that sound on the same frame. */
export const MAX_VOICES = 3;

/** Ticks that a rip needs to stretch before it tears, and that the whoosh of a throw needs to reach its peak: their sound starts that much before the blow. */
export const RIP_LEAD_TICKS = 10;
export const RELEASE_LEAD_TICKS = 3;

/** Levels (dB) over the mix of each sound. */
const SECOND_MATERIAL_DB = -4;
const SEAL_DB = -1;
const ARROW_ON_SEAL_DB = -9;

const STRIKE_VOICE: Readonly<Record<Exclude<StrikeId, 'harpoon'>, SwingVoice>> = {
  square1: 'light', square2: 'light', square3: 'light', square4: 'light', square5: 'light', square6: 'sixth',
  triangle: 'heavy', plume: 'plume', spirit: 'plume', launcher: 'launcher', ascension: 'launcher',
  air1: 'air', air2: 'air', air3: 'air', airTriangle: 'airHeavy',
};

/** The sound of `blow` against `material`. */
export function blowSound(blow: Blow, material: Material): BlowSound {
  switch (blow) {
    case 'counter': return 'counter-steel';
    case 'guard': return 'block-steel';
    case 'stab':
    case 'rip': return `${blow}-flesh`;
    case 'punch': return material === 'steel' ? 'punch-steel' : 'punch-flesh';
    // against the place he is slammed; against another body, one more blow
    case 'body': return material === 'stone' || material === 'wood' ? `slam-${material}` : blowSound('punch', material);
    case 'arrow': return `light-${material}`;
    case 'harpoon': return `harpoonBite-${material}`;
    case 'harpoonSlam':
    case 'slam': return `${blow}-${material}`;
    default: return `${STRIKE_VOICE[blow]}-${material}`;
  }
}

/** The sound of a strike as it starts. */
export function swingSound(id: StrikeId): SwingSound {
  return id === 'harpoon' ? 'harpoonChain' : `swing-${STRIKE_VOICE[id]}`;
}

export interface PlayedBlow {
  sound: BlowSound;
  /** Level over the mix of the sound (dB). */
  db: number;
  x: number;
  /** Whether it is the one that carries its strike: the other materials of the same strike go under it. */
  leads: boolean;
}

/** What sounds when all of `contacts` land on the same frame: each pair once, and no more than `MAX_VOICES`. */
export function playedBlows(contacts: readonly ContactNotice[]): PlayedBlow[] {
  const played = new Map<BlowSound, PlayedBlow>();
  const voices = new Set<string>();
  for (const { blow, material, x } of contacts) {
    const sound = blowSound(blow, material);
    if (played.has(sound)) continue;
    const [voice] = sound.split('-');
    const leads = !voices.has(voice);
    voices.add(voice);
    const seal = material !== 'stone' ? 0 : blow === 'arrow' ? ARROW_ON_SEAL_DB : SEAL_DB;
    played.set(sound, { sound, db: seal + (leads ? 0 : SECOND_MATERIAL_DB), x, leads });
  }
  return [...played.values()].slice(0, MAX_VOICES);
}

export function soundsOf(contacts: readonly ContactNotice[]): BlowSound[] {
  return playedBlows(contacts).map(({ sound }) => sound);
}
