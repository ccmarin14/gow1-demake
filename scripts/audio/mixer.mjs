// Cuts, filters, tunes, stacks and saturates RECORDINGS. There are no oscillators and no generated noise in here.
import { execFileSync } from 'node:child_process';

export const SAMPLE_RATE = 48000;
const SR = SAMPLE_RATE;

/** A sound file as mono floats at 48 kHz, read with ffmpeg (from the PATH, or the one in `FFMPEG`). */
export function readMono(path) {
  const raw = execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-i', path, '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
}

/** Runs a second-order filter with normalised coefficients. */
export function filter(x, b0, b1, b2, a1, a2, a0 = 1) {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i += 1) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

export function pass(x, type, hz, q) {
  const w = (2 * Math.PI * hz) / SR;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / 2 / q;
  const b1 = type === 'highpass' ? -(1 + c) : 1 - c;
  const b0 = Math.abs(b1) / 2;
  return filter(x, b0, b1, b0, -2 * c, 1 - alpha, 1 + alpha);
}

/** Fourth-order pass. */
const steep = (x, type, hz) => pass(pass(x, type, hz, 0.54), type, hz, 1.31);

/** Takes `db` away around 520 Hz, where a blow starts to sound like wood. */
function scoopMids(x, db) {
  const A = 10 ** (-db / 40);
  const w = (2 * Math.PI * 520) / SR;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / 2 / 0.6;
  return filter(x, 1 + alpha * A, -2 * c, 1 - alpha * A, -2 * c, 1 - alpha / A, 1 + alpha / A);
}

/** RMS of 5 ms, every millisecond. */
function envelope(x) {
  const step = SR / 1000;
  const width = Math.round(5 * step);
  const sums = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i += 1) sums[i + 1] = sums[i] + x[i] ** 2;
  return Float64Array.from({ length: Math.floor(x.length / step) }, (_, k) => {
    const from = Math.round(k * step);
    return Math.sqrt((sums[Math.min(x.length, from + width)] - sums[from]) / width);
  });
}

/** Loudest momentary loudness (LUFS over 400 ms, K weighting) of some channels. */
export function loudness(channels) {
  const width = Math.round(SR * 0.4);
  const weighted = channels.map((x) => {
    const A = 10 ** (4 / 40);
    const w = (2 * Math.PI * 1681) / SR;
    const c = Math.cos(w);
    const r = 2 * Math.sqrt(A) * (Math.sin(w) / 2 / 0.7072);
    const shelf = filter(
      x,
      A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r),
      2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r, (A + 1) - (A - 1) * c + r,
    );
    return pass(shelf, 'highpass', 38, 0.5);
  });
  let sum = 0;
  let most = 0;
  for (let i = 0; i < weighted[0].length; i += 1) {
    for (const x of weighted) {
      sum += x[i] ** 2;
      if (i >= width) sum -= x[i - width] ** 2;
    }
    if (sum > most) most = sum;
  }
  return -0.691 + 10 * Math.log10(Math.max(most / width, 1e-12));
}

/** Banks with no contact to line up with. */
const FREE = ['whoosh'];

/** Mixes recipes with the recordings that `read(id)` gives; `free` names more banks without a contact, and `used` gathers the recordings it needed. */
export function createMixer(banks, read, free = []) {
  const used = new Set();
  const recordings = new Map();
  const slices = new Map();

  const recording = (id) => {
    used.add(id);
    if (!recordings.has(id)) recordings.set(id, read(id));
    return recordings.get(id);
  };

  /**
   * A cut lined up with its contact and levelled by its loudest 10 ms: `len` (s), `st` (semitones), `glide` (semitones more
   * by the end), `hp` and `lp` (Hz), `pre` (s kept before the contact), `fadeIn` (s), `fadeOut` (fraction of the length),
   * `decay` (s the blow takes to give way to its tail) and `scoop` (dB out of the woody mids).
   */
  function slice(bank, index, options = {}) {
    const { len = 0.25, st = 0, glide = 0, hp = 0, lp = 0, pre = 0.002, fadeOut = 0.5, fadeIn = 0, decay = 0, scoop = 0 } = options;
    const cuts = banks[bank];
    const [id, second] = cuts[((index % cuts.length) + cuts.length) % cuts.length];
    const x = recording(id);
    const key = [bank, id, second, len, st, glide, hp, lp, pre, fadeOut, fadeIn, decay, scoop].join();
    if (slices.has(key)) return slices.get(key);

    const from = Math.round((second - 0.01) * SR);
    let contact = 0;
    if (!FREE.includes(bank) && !free.includes(bank)) {
      const e = envelope(x.slice(from, from + 0.09 * SR));
      let steepest = -1;
      for (let k = 5; k < e.length - 6; k += 1) {
        const rise = e[k + 4] - e[k - 4];
        if (rise > steepest) {
          steepest = rise;
          contact = k - 3;
        }
      }
    }

    const n = Math.round(len * SR);
    let y = new Float32Array(n);
    let at = from + (contact * SR) / 1000 - pre * SR * 2 ** (st / 12);
    for (let k = 0; k < n; k += 1) {
      const j = Math.floor(at);
      const u = at - j;
      const [p0, p1, p2, p3] = [x[j - 1] ?? 0, x[j] ?? 0, x[j + 1] ?? 0, x[j + 2] ?? 0];
      y[k] = p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
      at += 2 ** ((st + (glide * k) / n) / 12);
    }
    if (hp) y = steep(y, 'highpass', hp);
    if (lp) y = steep(y, 'lowpass', lp);
    if (scoop) y = scoopMids(y, scoop);

    const rise = Math.max(24, fadeIn * SR, pre * SR * 0.7);
    const fall = n * fadeOut;
    for (let k = 0; k < n; k += 1) {
      y[k] *= Math.min(1, k / rise) * (k > n - fall ? Math.cos(((Math.PI / 2) * (k - n + fall)) / fall) ** 1.5 : 1);
    }
    if (decay) for (let k = 0; k < n; k += 1) y[k] *= 0.4 + 0.6 * Math.exp(-Math.max(0, k / SR - 0.012) / decay);

    const e = envelope(y);
    let loudest = 0;
    for (let k = 0; k + 1 < e.length; k += 1) loudest = Math.max(loudest, Math.hypot(e[k], e[k + 1]) / Math.SQRT2);
    y = y.map((v) => (v * 0.25) / loudest);
    slices.set(key, y);
    return y;
  }

  /** A recipe as stereo floats, at its loudness. */
  function mix([seconds, layers, level], drive) {
    const left = new Float32Array(Math.round(seconds * SR));
    const right = new Float32Array(left.length);
    for (const [time, bank, index, db, options = {}, pan = 0] of layers) {
      const cut = slice(bank, index, options);
      const start = Math.round(time * SR);
      const gain = 10 ** (db / 20);
      const angle = ((pan + 1) * Math.PI) / 4;
      const l = gain * Math.cos(angle) * Math.SQRT2;
      const r = gain * Math.sin(angle) * Math.SQRT2;
      for (let k = 0; k < cut.length && start + k < left.length; k += 1) {
        left[start + k] += cut[k] * l;
        right[start + k] += cut[k] * r;
      }
    }
    const channels = [left, right].map((x) => {
      const y = pass(x, 'highpass', 32, 0.7);
      for (let k = 0; k < y.length; k += 1) {
        const end = k > y.length - 480 ? (y.length - k) / 480 : 1;
        y[k] = (Math.tanh(y[k] * drive) / drive) * end;
      }
      return y;
    });
    const gain = 10 ** ((level - loudness(channels)) / 20);
    return channels.map((x) => x.map((v) => v * gain));
  }

  /** A recipe that starts again where it ends: its last `fade` seconds, mixed past the end, come in under its start. */
  function loop([seconds, layers, level], drive, fade) {
    const n = Math.round(seconds * SR);
    const over = Math.round(fade * SR);
    return mix([seconds + fade, layers, level], drive).map((x) => Float32Array.from({ length: n }, (_, k) => {
      if (k >= over) return x[k];
      const angle = ((k / over) * Math.PI) / 2;
      return x[k] * Math.sin(angle) + x[n + k] * Math.cos(angle);
    }));
  }

  return { mix, loop, used };
}
