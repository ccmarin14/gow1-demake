import { CONFIG } from '../config';
import type { AssetEntry } from '../assets/manifest';
import type { Sound } from './blowSound';
import { RECORDINGS, type Recording } from './recordings';

/** How a recorded sound is asked for. */
export interface Cue {
  /** Level over the one it was mixed at (dB). */
  db?: number;
  /** From -1 (left) to 1 (right). */
  pan?: number;
  /** Seconds until it starts. */
  delay?: number;
  /** Whether it halves what was already sounding, so that a new blow reads over the tail of the last one. */
  ducks?: boolean;
}

interface Voice {
  gain: AudioParam;
  /** Linear level at which it was left. */
  level: number;
  peak: number;
  ends: number;
}

interface Loaded {
  buffer: AudioBuffer;
  /** Seconds that the decoder has added at the start of the file. */
  shift: number;
}

/** Files that are fetched and decoded at the same time. */
const LOADS = 4;
/** What a new blow leaves of the ones before it, and the time constant of the fall (s). */
const DUCKED = 0.5;
const DUCK_SECONDS = 0.012;
/** Highest the recordings may add up to at the output: what is left is for the storm and the other effects. */
const CEILING = 0.9;
/** Farthest a blow goes to one side: a fight is in front, never at one ear. */
const WIDEST = 0.5;

/** The take after `last`: they go round, so none sounds twice in a row. */
export function nextTake(takes: number, last: number | undefined): number {
  return last === undefined ? 0 : (last + 1) % takes;
}

/** The side of the screen at which `x` of the level is, with the camera at `scrollX`. */
export function panAt(x: number, scrollX: number): number {
  const half = CONFIG.internal.width / 2;
  return Math.max(-WIDEST, Math.min(WIDEST, ((x - scrollX - half) / half) * 0.6));
}

/** Seconds the decoder has added: each browser leaves a different silence at the start of an MP3. */
function delayOf(buffer: AudioBuffer, { peaks, onset }: Recording): number {
  const threshold = Math.max(...peaks) * 0.1;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const end = Math.min(buffer.length, Math.round((onset + 0.1) * buffer.sampleRate));
  for (let i = 0; i < end; i += 1) {
    if (channels.some((x) => Math.abs(x[i]) >= threshold)) {
      return Math.max(-0.005, Math.min(0.08, i / buffer.sampleRate - onset));
    }
  }
  return 0;
}

/** The recorded sounds: they load behind the game, and until one is ready `play` says no. */
export class SampleBank {
  private readonly loaded = new Map<Sound, Loaded>();
  private readonly lastTake = new Map<Sound, number>();
  private voices: Voice[] = [];
  /** Volume of the effects over the designed mix. */
  volume = 1;

  constructor(
    private readonly ctx: AudioContext,
    private readonly output: AudioNode,
  ) {}

  /** Fetches and decodes a few files at a time. One that fails is left out: its synthesised sound stays. */
  async load(entries: readonly AssetEntry[]): Promise<void> {
    const queue = [...entries];
    const work = async (): Promise<void> => {
      for (let entry = queue.shift(); entry && this.ctx.state !== 'closed'; entry = queue.shift()) {
        const sound = entry.key as Sound;
        const recording = RECORDINGS[sound];
        if (!recording) continue;
        try {
          const answer = await fetch(entry.path);
          if (!answer.ok) continue;
          const buffer = await this.decode(await answer.arrayBuffer());
          this.loaded.set(sound, { buffer, shift: delayOf(buffer, recording) });
        } catch {
          // no recording: the synthesised sound plays
        }
      }
    };
    await Promise.all(Array.from({ length: LOADS }, work));
  }

  /** By callbacks, the only form old Safari has; where it also gives a promise, its rejection is the same one. */
  private decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
    return new Promise((done, fail) => {
      const promise = this.ctx.decodeAudioData(bytes, done, fail) as Promise<AudioBuffer> | undefined;
      promise?.catch(() => {});
    });
  }

  has(sound: Sound): boolean {
    return this.loaded.has(sound);
  }

  /** Plays the next take of `sound`; false if its recording is not there. */
  play(sound: Sound, { db = 0, pan = 0, delay = 0, ducks = false }: Cue = {}): boolean {
    const loaded = this.loaded.get(sound);
    const recording = RECORDINGS[sound];
    if (!loaded || !recording) return false;

    const { ctx } = this;
    const start = ctx.currentTime + delay;
    const take = nextTake(recording.starts.length, this.lastTake.get(sound));
    this.lastTake.set(sound, take);
    const peak = recording.peaks[take];

    this.voices = this.voices.filter((voice) => voice.ends > ctx.currentTime);
    if (ducks) {
      for (const voice of this.voices) {
        voice.level *= DUCKED;
        voice.gain.setTargetAtTime(voice.level, start, DUCK_SECONDS);
      }
    }
    // The mix was approved at the output; the volumes of the game are taken away here and put back by its gain nodes
    const designed = 1 / (CONFIG.audio.masterVolume * CONFIG.audio.sfxVolume);
    const others = this.voices.reduce((sum, voice) => sum + voice.level * voice.peak, 0) / designed;
    const room = Math.max(0.1, CEILING / Math.max(1, this.volume) - others);
    const level = Math.min(10 ** (db / 20), room / peak) * designed;

    const source = ctx.createBufferSource();
    source.buffer = loaded.buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, ctx.currentTime);
    // Each channel by its own gain, as it was mixed
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    const angle = ((pan + 1) * Math.PI) / 4;
    [Math.cos(angle), Math.sin(angle)].forEach((side, channel) => {
      const node = ctx.createGain();
      node.gain.setValueAtTime(side * Math.SQRT2, ctx.currentTime);
      split.connect(node, channel);
      node.connect(merge, 0, channel);
    });
    source.connect(split);
    merge.connect(gain);
    gain.connect(this.output);
    source.start(start, Math.max(0, recording.starts[take] + loaded.shift), recording.seconds);
    this.voices.push({ gain: gain.gain, level, peak, ends: start + recording.seconds });
    return true;
  }
}
