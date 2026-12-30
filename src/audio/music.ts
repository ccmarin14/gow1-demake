import type { EntityState, GameFlowState, WaveState } from '../sim/types';
import { MUSIC_FILE_GAIN, MUSIC_LOOP } from './musicTracks';

export const MUSIC_LAYERS = ['base', 'combat'] as const;
export type MusicLayer = (typeof MUSIC_LAYERS)[number];

/** How loud each layer has to be, from 0 to 1. */
export type MusicMix = Readonly<Record<MusicLayer, number>>;

const SILENCE: MusicMix = { base: 0, combat: 0 };
/** What a menu over the game, or the defeat, leaves of the music. */
const ASIDE = 0.45;

/** What the music does now: the base while Kratos walks the ship, and the combat on it for as long as a horde or its boss lasts. */
export function musicFor(flow: GameFlowState, wave: Readonly<Pick<WaveState, 'phase'>> | null, boss?: Readonly<EntityState>): MusicMix {
  if (flow === 'title') return SILENCE;
  // `cleared` is the breath between two waves of the same horde
  // and a boss comes when the waves of its block are over
  const fighting = (wave !== null && wave.phase !== 'complete') || (boss !== undefined && !boss.isDead);
  if (flow === 'paused') return { base: ASIDE, combat: fighting ? ASIDE : 0 };
  if (flow !== 'playing') return { base: ASIDE, combat: 0 };
  return { base: 1, combat: fighting ? 1 : 0 };
}

/** Seconds for a layer to come in and to go: the combat falls on Kratos and leaves him slowly. */
export const FADES: Readonly<Record<MusicLayer, { in: number; out: number }>> = {
  base: { in: 2.5, out: 1.2 },
  combat: { in: 0.9, out: 3.2 },
};
/** A blow presses the music down to this and lets it go (time constants in s). */
const PRESSED = 0.6;
const PRESS_SECONDS = 0.012;
const PRESS_HOLD = 0.12;
const RELEASE_SECONDS = 0.22;
/** Rate the music is kept at in memory: it has nothing over 12 kHz, and a phone keeps two thirds of the bytes. */
const MEMORY_RATE = 32000;

/** Two loops of the same length, started at the same instant on the same clock: they can never come apart. */
export class Music {
  private readonly press: GainNode;
  private readonly gains = new Map<MusicLayer, GainNode>();
  private wanted: MusicMix = SILENCE;
  private playing = false;

  constructor(private readonly ctx: AudioContext, output: AudioNode, private readonly designed: number) {
    this.press = ctx.createGain();
    this.press.connect(output);
  }

  get mix(): MusicMix {
    return this.wanted;
  }

  get ready(): boolean {
    return this.playing;
  }

  /** Fetches both layers, one after the other, and starts them. If one is missing there is no music at all. */
  async load(paths: Readonly<Record<MusicLayer, string>>): Promise<void> {
    if (this.playing) return;
    const buffers: AudioBuffer[] = [];
    try {
      for (const layer of MUSIC_LAYERS) {
        const answer = await fetch(paths[layer]);
        if (!answer.ok) return;
        buffers.push(await this.decode(await answer.arrayBuffer()));
      }
    } catch {
      return;
    }
    if (this.ctx.state === 'closed') return;
    const at = this.ctx.currentTime + 0.05;
    MUSIC_LAYERS.forEach((layer, i) => {
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, this.ctx.currentTime);
      gain.connect(this.press);
      this.gains.set(layer, gain);
      const source = this.ctx.createBufferSource();
      source.buffer = buffers[i];
      source.loop = true;
      // the file repeats the seam at both ends, so the silence a decoder adds is never inside
      source.loopStart = MUSIC_LOOP.start;
      source.loopEnd = MUSIC_LOOP.start + MUSIC_LOOP.seconds;
      source.connect(gain);
      source.start(at, MUSIC_LOOP.start);
    });
    this.playing = true;
    const { wanted } = this;
    this.wanted = SILENCE;
    this.set(wanted);
  }

  /** Decodes at `MEMORY_RATE`; a browser that cannot does it at the rate of the game. */
  private decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
    const by = (ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> => new Promise((done, fail) => {
      const promise = ctx.decodeAudioData(data, done, fail) as Promise<AudioBuffer> | undefined;
      promise?.catch(() => {});
    });
    if (typeof OfflineAudioContext === 'undefined') return by(this.ctx, bytes);
    try {
      return by(new OfflineAudioContext(2, 1, MEMORY_RATE), bytes.slice(0)).catch(() => by(this.ctx, bytes));
    } catch {
      return by(this.ctx, bytes);
    }
  }

  /** Takes each layer to its level; asking for the same again does nothing. */
  set(mix: MusicMix): void {
    const before = this.wanted;
    this.wanted = mix;
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    for (const layer of MUSIC_LAYERS) {
      if (mix[layer] === before[layer]) continue;
      const param = this.gains.get(layer)?.gain;
      const seconds = mix[layer] > before[layer] ? FADES[layer].in : FADES[layer].out;
      // it starts from wherever the last fade had got to
      param?.cancelScheduledValues(now);
      param?.setTargetAtTime((mix[layer] * this.designed) / MUSIC_FILE_GAIN, now, seconds / 3);
    }
  }

  /** A blow lands: the music gives way for an instant. */
  duck(): void {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    this.press.gain.cancelScheduledValues(now);
    this.press.gain.setTargetAtTime(PRESSED, now, PRESS_SECONDS);
    this.press.gain.setTargetAtTime(1, now + PRESS_HOLD, RELEASE_SECONDS);
  }
}
