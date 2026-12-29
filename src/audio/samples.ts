import { CONFIG } from '../config';
import type { AssetEntry } from '../assets/manifest';
import type { Sound } from './blowSound';
import { RECORDINGS, WORLD_RECORDINGS, type Recording } from './recordings';
import { isStorm } from './worldSound';

const isWorldSound = (sound: Sound): boolean => sound in WORLD_RECORDINGS;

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
  /** Of a sound that is not a blow: how loud what is left of it still gets, from each `STEP` on. */
  rest?: { from: number; peaks: Float32Array };
  /** Level that no blow takes it under. */
  floor: number;
}

/** A sound that lasts until it is let go. */
export interface Held {
  stop(seconds: number): void;
}

interface Loaded {
  buffer: AudioBuffer;
  /** Seconds that the decoder has added at the start of the file. */
  shift: number;
  rests?: Float32Array[];
}

/** Files that are fetched and decoded at the same time. */
const LOADS = 4;
/** What a new blow leaves of the ones before it, and the time constant of the fall (s). */
const DUCKED = 0.5;
const DUCK_SECONDS = 0.012;
/** Detail (s) with which the end of a sound is known. */
const STEP = 0.05;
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

/** The highest that `data` reaches from each `STEP` to its end. */
function restOf(data: Float32Array, rate: number, start: number, seconds: number): Float32Array {
  const peaks = new Float32Array(Math.ceil(seconds / STEP) + 1);
  for (let step = peaks.length - 2; step >= 0; step -= 1) {
    let top = peaks[step + 1];
    const end = Math.min(data.length, Math.round((start + Math.min(seconds, (step + 1) * STEP)) * rate));
    for (let i = Math.max(0, Math.round((start + step * STEP) * rate)); i < end; i += 1) top = Math.max(top, Math.abs(data[i]));
    peaks[step] = top;
  }
  return peaks;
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
    private readonly ambience: AudioNode,
  ) {}

  /** Fetches and decodes a few files at a time. One that fails is left out: a blow keeps its synthesised sound. */
  async load(entries: readonly AssetEntry[], onReady: (sound: Sound) => void = () => {}): Promise<void> {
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
          const shift = recording.loop ? 0 : delayOf(buffer, recording);
          const rests = isWorldSound(sound) && !recording.loop
            ? recording.starts.map((start) => restOf(buffer.getChannelData(0), buffer.sampleRate, start + shift, recording.seconds))
            : undefined;
          this.loaded.set(sound, { buffer, shift, rests });
        } catch {
          continue; // no recording: a blow has its synthesised sound, and the rest is silent
        }
        onReady(sound);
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
  play(sound: Sound, cue: Cue = {}): boolean {
    return this.start(sound, cue) !== null;
  }

  /** Plays `sound` until it is let go: it goes round if its recording does. */
  hold(sound: Sound, fadeIn: number): Held | null {
    const loaded = this.loaded.get(sound);
    const recording = RECORDINGS[sound];
    if (!loaded || !recording) return null;
    if (!recording.loop) return this.start(sound);
    const { ctx } = this;
    const storm = isStorm(sound);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(this.designed(storm), ctx.currentTime + fadeIn);
    const source = ctx.createBufferSource();
    source.buffer = loaded.buffer;
    source.loop = true;
    // the file repeats the seam at both ends, so the silence a decoder adds is never inside
    source.loopStart = recording.starts[0];
    source.loopEnd = recording.starts[0] + recording.seconds;
    source.connect(gain);
    gain.connect(storm ? this.ambience : this.output);
    source.start(ctx.currentTime, recording.starts[0]);
    return this.held(source, gain.gain);
  }

  private held(source: AudioBufferSourceNode, gain: AudioParam): Held {
    return {
      stop: (seconds) => {
        const now = this.ctx.currentTime;
        gain.cancelScheduledValues(now);
        gain.setTargetAtTime(0, now, seconds / 4);
        source.stop(now + seconds * 1.5);
      },
    };
  }

  /** The mix is made at the output; the volumes of the game are taken away here and put back by its gain nodes. */
  private designed(storm: boolean): number {
    return 1 / (CONFIG.audio.masterVolume * (storm ? 1 : CONFIG.audio.sfxVolume));
  }

  private start(sound: Sound, { db = 0, pan = 0, delay = 0, ducks = false }: Cue = {}): Held | null {
    const loaded = this.loaded.get(sound);
    const recording = RECORDINGS[sound];
    if (!loaded || !recording) return null;

    const { ctx } = this;
    const start = ctx.currentTime + delay;
    const take = nextTake(recording.starts.length, this.lastTake.get(sound));
    this.lastTake.set(sound, take);
    const peak = recording.peaks[take];

    this.voices = this.voices.filter((voice) => voice.ends > ctx.currentTime);
    if (ducks) {
      for (const voice of this.voices) {
        voice.level = Math.max(voice.floor, voice.level * DUCKED);
        voice.gain.setTargetAtTime(voice.level, start, DUCK_SECONDS);
      }
    }
    // The storm is far under the ceiling and has its own volume: it neither takes room nor needs it
    const storm = isStorm(sound);
    const designed = this.designed(storm);
    const left = ({ rest, peak: top }: Voice): number => (rest ? rest.peaks[Math.max(0, Math.floor((start - rest.from) / STEP))] ?? 0 : top);
    const others = storm ? 0 : this.voices.reduce((sum, voice) => sum + voice.level * left(voice), 0) / designed;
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
      if (loaded.buffer.numberOfChannels === 1) source.connect(node);
      else split.connect(node, channel);
      node.connect(merge, 0, channel);
    });
    if (loaded.buffer.numberOfChannels > 1) source.connect(split);
    merge.connect(gain);
    gain.connect(storm ? this.ambience : this.output);
    source.start(start, Math.max(0, recording.starts[take] + loaded.shift), recording.seconds);
    if (!storm) {
      const peaks = loaded.rests?.[take];
      this.voices.push({
        gain: gain.gain, level, peak, ends: start + recording.seconds,
        rest: peaks && { from: start, peaks },
        // a fast combo must not erase a roar or the thunder of the magic: one blow or ten leave them at half
        floor: peaks ? level * DUCKED : 0,
      });
    }
    return this.held(source, gain.gain);
  }
}
