// Plays RECORDED instruments: picks the nearest take of a note, tunes it by its measured pitch and lays it on a loop.
import { execFileSync } from 'node:child_process';
import { SAMPLE_RATE as SR, filter, pass } from '../mixer.mjs';

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** `F#3`, `Bb2` or `As2` as a MIDI number. */
export function midi(name) {
  const [, letter, accidental, octave] = name.match(/^([A-G])([#sb]?)(-?\d)$/);
  return NAMES[letter] + (accidental === 'b' ? -1 : accidental ? 1 : 0) + 12 * (Number(octave) + 1);
}

export function readStereo(input, options = {}) {
  const raw = execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-i', '-', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-'], { input, maxBuffer: 1 << 30, ...options });
  const both = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  return [0, 1].map((c) => Float32Array.from({ length: both.length / 2 }, (_, i) => both[i * 2 + c]));
}

const mono = ([l, r]) => l.map((v, i) => (v + r[i]) / 2);

/** Semitones between the pitch heard in `x` and the MIDI number it should have, looked for within `range` of it. */
export function detune(x, from, expected, range = 0.7) {
  const step = 4;
  const rate = SR / step;
  const width = Math.min(Math.round(rate * 0.35), Math.floor((x.length - from) / step / 2));
  const low = pass(x.slice(from, from + width * 2 * step), 'lowpass', 2500, 0.7);
  const y = Float32Array.from({ length: width * 2 }, (_, i) => low[i * step] ?? 0);
  const at = (lag) => {
    const whole = Math.floor(lag);
    const u = lag - whole;
    let sum = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i < width; i += 1) {
      const v = y[i + whole] * (1 - u) + (y[i + whole + 1] ?? 0) * u;
      sum += y[i] * v;
      a += y[i] ** 2;
      b += v ** 2;
    }
    return sum / Math.sqrt(a * b || 1);
  };
  let best = [-1, 0];
  for (let d = -range; d <= range + 1e-9; d += 0.04) {
    // several periods, so that a few cents show
    const period = rate / (440 * 2 ** ((expected + d - 69) / 12));
    const turns = Math.max(1, Math.floor((width * 0.45) / period));
    let score = 0;
    for (const n of new Set([1, Math.ceil(turns / 2), turns])) score += at(period * n);
    score /= new Set([1, Math.ceil(turns / 2), turns]).size;
    if (score > best[0]) best = [score, d];
  }
  return { cents: best[1] * 100, sure: best[0] };
}

/** First sample where the take speaks, a little before it reaches a tenth of its peak. */
function onset(x, share) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const i = x.findIndex((v) => Math.abs(v) >= peak * share);
  return Math.max(0, i - Math.round(SR * 0.004));
}

function rms(x, from, to) {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += x[i] ** 2;
  return Math.sqrt(sum / Math.max(1, to - from));
}

/** A take ready to play: where it starts, how loud it is and which note it holds. */
export function take(channels, note, { sustained, pitched }) {
  const x = mono(channels);
  const start = onset(x, sustained ? 0.12 : 0.06);
  const settled = start + Math.round(SR * (sustained ? 0.45 : 0.03));
  let level = 0;
  if (sustained) level = rms(x, settled, Math.min(x.length, settled + SR));
  else for (let i = start; i + 2400 < x.length && i < start + SR / 2; i += 480) level = Math.max(level, rms(x, i, i + 2400));
  const tuning = pitched ? detune(x, settled, note) : { cents: 0, sure: 1 };
  // a take that does not hold a clear pitch is trusted to its name
  const cents = tuning.sure > 0.6 ? tuning.cents : 0;
  let end = x.length;
  while (end > settled && Math.abs(x[end - 1]) < level * 0.05) end -= 1;
  return { channels, note: note + cents / 100, start, end, level, tuning };
}

export class Loop {
  /** A loop of `length` samples: what passes its end comes in at its start. */
  constructor(length) {
    this.length = length;
    this.dry = [0, 1].map(() => new Float32Array(length));
    this.wet = [0, 1].map(() => new Float32Array(length));
  }

  /**
   * Lays `sound` at sample `at`: `semitones` over its own pitch, `length` samples long and then `release`, with its level
   * going from `from` to `to` and back to `end` of `gain`. `pan` goes from -1 to 1, and `send` is what goes to the hall.
   */
  play(sound, { at, semitones = 0, length = Infinity, attack = 0.004, release = 0.15, gain, from = 1, to = 1, end = 1, peakAt = 0.6, pan = 0, send = 0.3 }) {
    const speed = 2 ** (semitones / 12);
    const own = (sound.end - sound.start) / speed;
    const whole = Math.round(Math.min(length === Infinity ? own : length + release * SR, 60 * SR));
    const rise = Math.max(1, attack * SR);
    const fall = Math.max(1, release * SR);
    // a note longer than its take goes on with another pass over its middle
    const fade = Math.round(0.35 * SR);
    const settle = Math.round(0.5 * SR);
    const passes = [{ offset: 0, skip: 0 }];
    if (length !== Infinity) {
      let covered = own;
      while (covered - fade < whole && own > settle + 2 * fade) {
        passes.push({ offset: covered - fade, skip: settle });
        covered += own - settle - fade;
      }
    }
    const angle = ((pan + 1) * Math.PI) / 4;
    const sides = [Math.cos(angle) * Math.SQRT2, Math.sin(angle) * Math.SQRT2];
    const level = gain / (sound.level || 1);
    passes.forEach(({ offset, skip }, n) => {
      const first = Math.max(0, Math.round(offset));
      const span = Math.floor(Math.min(whole - first, own - skip - 3));
      const last = n === passes.length - 1;
      for (let k = 0; k < span; k += 1) {
        const i = first + k;
        const j = sound.start + (k + skip) * speed;
        const p = Math.floor(j);
        const u = j - p;
        let g = level * Math.min(1, i / rise);
        if (n > 0 && k < fade) g *= Math.sin(((Math.PI / 2) * k) / fade);
        if (!last && k > span - fade) g *= Math.sin(((Math.PI / 2) * (span - k)) / fade);
        if (length !== Infinity) {
          const t = Math.min(1, i / length);
          g *= t < peakAt ? from + (to - from) * Math.sin(((Math.PI / 2) * t) / peakAt) ** 2 : to + (end - to) * Math.sin(((Math.PI / 2) * (t - peakAt)) / (1 - peakAt)) ** 2;
          if (i > length) g *= Math.cos(((Math.PI / 2) * Math.min(1, (i - length) / fall))) ** 2;
        } else if (k > span - 960) g *= (span - k) / 960;
        const slot = (((Math.round(at) + i) % this.length) + this.length) % this.length;
        for (let c = 0; c < 2; c += 1) {
          const x = sound.channels[c];
          const [a, b, d, e] = [x[p - 1] ?? 0, x[p] ?? 0, x[p + 1] ?? 0, x[p + 2] ?? 0];
          const v = (b + 0.5 * u * (d - a + u * (2 * a - 5 * b + 4 * d - e + u * (3 * (b - d) + e - a)))) * g * sides[c];
          this.dry[c][slot] += v;
          this.wet[c][slot] += v * send;
        }
      }
    });
  }

  /** The dry sound with its hall. It goes round twice and keeps the second, so the tail of the end is in the start. */
  render({ seconds, damp }) {
    const lines = [1733, 1951, 2203, 2477, 2719, 3011, 3299, 3607].map((n) => Math.round((n * SR) / 48000 * 1.35));
    const store = lines.map((n) => new Float32Array(n));
    const gains = lines.map((n) => 10 ** ((-3 * n) / SR / seconds));
    const held = new Float64Array(lines.length);
    const pre = Math.round(0.022 * SR);
    const out = this.dry.map((x) => new Float32Array(x.length));
    const input = this.wet.map((x) => pass(x, 'highpass', 90, 0.7));
    const at = lines.map(() => 0);
    const v = new Float64Array(lines.length);
    for (let i = 0; i < this.length * 2; i += 1) {
      const slot = (i - pre + this.length * 2) % this.length;
      let sum = 0;
      for (let n = 0; n < lines.length; n += 1) {
        const y = store[n][at[n]];
        held[n] = y * (1 - damp) + held[n] * damp;
        v[n] = held[n] * gains[n];
        sum += v[n];
      }
      sum *= 2 / lines.length;
      for (let n = 0; n < lines.length; n += 1) {
        store[n][at[n]] = v[n] - sum + input[n % 2][slot] * 0.5;
        at[n] = at[n] + 1 === lines[n] ? 0 : at[n] + 1;
      }
      if (i < this.length) continue;
      const k = i - this.length;
      out[0][k] = this.dry[0][k] + 0.5 * (v[0] + v[2] - v[4] + v[6]);
      out[1][k] = this.dry[1][k] + 0.5 * (v[1] - v[3] + v[5] + v[7]);
    }
    return out;
  }
}

/** Runs a filter over a loop as if it had been going round for ever. */
export function around(x, run) {
  const lead = Math.min(x.length, SR * 2);
  const y = new Float32Array(x.length + lead);
  y.set(x.subarray(x.length - lead));
  y.set(x, lead);
  return run(y).slice(lead);
}

/** A bell of `db` around `hz`. */
export function bell(x, hz, db, q) {
  const A = 10 ** (db / 40);
  const w = (2 * Math.PI * hz) / SR;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / 2 / q;
  return filter(x, 1 + alpha * A, -2 * c, 1 - alpha * A, -2 * c, 1 - alpha / A, 1 + alpha / A);
}
