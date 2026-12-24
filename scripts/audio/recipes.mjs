// The recipes of the blows (docs/direccion.md section 13): every sound is a stack of slices of real recordings, by attack
// (weight, speed, shape) and by the material it lands on.
//
// A layer is [time (s), bank of `sources.mjs`, index in it, level (dB), options of `slice` in `mixer.mjs`, pan].
// A recipe gives [seconds, layers, loudness (LUFS)].

/** Small shifts (s) that keep the takes of a blow from sounding stamped. */
const JITTER = [0, 0.012, -0.008, 0.018, -0.012, 0.006];
const jitter = (i) => JITTER[((i % 6) + 6) % 6];

/** The dry wooden knock under every blow, whole on wood. `p` is the weight, from 0 (air) to 3 (slam). */
const spine = (t, i, p, g, low = 0) => [
    [t + 0.001, 'knock', i, g, { len: 0.13 + 0.05 * p, st: 1 - 1.4 * p, hp: 170, lp: 1500 }],
    [t + 0.002, 'axe', i, g - 3, { len: 0.1 + 0.04 * p, st: -p, hp: 140, lp: 5000 }],
    ...(p > 0 ? [[t, 'ram', i, g - 3 + 2.5 * p + low, { len: 0.16 + 0.09 * p, st: -1.2 * p, lp: 260 + 40 * p, fadeOut: 0.7 }]] : [])];

/** On the other materials only its first 30 to 40 ms and its low end stay: from 20 ms on the material rules. */
const shortSpine = (t, i, p, g, length = 0.14 + 0.09 * p) => [
    [t + 0.001, 'knock', i, g - 3, { len: 0.032 + 0.003 * p, st: 1 - 1.4 * p, hp: 170, lp: 1500, fadeOut: 0.7 }],
    [t, 'axe', i, g - 4, { len: 0.03, st: -p, hp: 200, lp: 5000, fadeOut: 0.7 }],
    ...(p > 0 ? [[t, 'ram', i, g + 1 + 2 * p, { len: length, st: -1 - 1.2 * p, lp: 150 + 10 * p, fadeOut: 0.75 }]] : [])];

/** What the material adds at time `t`: `i` picks the recordings, `p` is the weight, `g` the level; a fist or a body has no `blade`. */
export const MATERIAL = {
  steel: (t, i, p, g = 0, tail = 1) => [
    [t, 'anvil', 2 * i + (i > 2 ? 1 : 0), g + 5, { len: (0.4 + 0.12 * p) * tail, st: -1 - 1.5 * p, hp: 350, lp: 10000, fadeOut: 0.75, decay: 0.08 + 0.03 * p }, 0.1],
    [t, 'edge', i, g + 4, { len: (0.22 + 0.05 * p) * tail, st: -1.3 * p, hp: 700, lp: 12000, fadeOut: 0.75, decay: 0.05 + 0.02 * p }, -0.1],
    [t, 'clash', i, g - 4, { len: (0.12 + 0.04 * p) * tail, st: 0.5 - 1.8 * p, hp: 260, lp: 9500, fadeOut: 0.8 }, 0.05],
    [t + 0.003, 'plate', i, g - 8 + 1.5 * p, { len: (0.08 + 0.03 * p) * tail, st: -1 - 1.6 * p, hp: 180, lp: 6000, fadeOut: 0.7 }, -0.12],
    ...shortSpine(t, i, p, g - 2.5, 0.055 + 0.006 * p)],
  flesh: (t, i, p, g = 0, tail = 1, blade = true) => [
    [t, 'bodyPunch', i, g + 2, { len: 0.15 + 0.05 * p, st: -1.3 * p, hp: p < 0.3 ? 120 : 0, lp: 1500, fadeIn: 0.004, scoop: 9 }],
    [t, 'dullPunch', i, g, { len: 0.14 + 0.05 * p, st: 0.5 - p, hp: p < 0.3 ? 120 : 0, lp: 1800, fadeIn: 0.004, scoop: 6 }],
    [t + 0.006, 'crunch', i, g + 0.5, { len: 0.15 + 0.04 * p, st: -3 - p, hp: 800, lp: 4200, fadeIn: 0.005, fadeOut: 0.7, scoop: 6 }, 0.1],
    [t + 0.012, 'wet', i, g - 1, { len: 0.15 + 0.06 * p, st: -4 - 0.8 * p, hp: 800, lp: 4000, fadeIn: 0.008, fadeOut: 0.7, scoop: 6 }, -0.12],
    [t + 0.07, 'wet', i + 1, g - 7, { len: 0.14 + 0.06 * p, st: -6 - 0.8 * p, hp: 700, lp: 3500, fadeIn: 0.015, fadeOut: 0.7, scoop: 6 }, 0.15],
    ...(blade ? [[t, 'cut', i, g - 5, { len: 0.07, st: -3 - p, hp: 900, lp: 6000 }]] : []),
    ...shortSpine(t, i, p, g - 9)],
  stone: (t, i, p, g = 0, tail = 1, blade = true) => [
    [t, 'rock', i, g + (blade ? -1 : 2), { len: 0.05 + 0.025 * p, st: 3 - 1.5 * p, hp: 250 - 40 * p, lp: 5000, fadeOut: 0.9 }],
    [t, 'chip', i, g + (blade ? 3 : -2), { len: 0.03, st: -1 - p, hp: 700, lp: 14000 }, 0.1],
    [t + 0.02, 'rubble', i, g + 2 + 0.8 * p, { len: 0.16 + 0.08 * p, st: 1 - p, hp: 500, lp: 9000, fadeIn: 0.006, fadeOut: 0.6 }, 0.2],
    [t + 0.075, 'rubble', i + 2, g + 0.8 * p, { len: 0.18 + 0.1 * p, st: 2 - p, hp: 500, lp: 9000, fadeIn: 0.006, fadeOut: 0.6 }, -0.25],
    [t + 0.06 + jitter(i), 'pebble', i, g - (blade ? 3 : 6), { len: 0.05, st: -8, hp: 400, lp: 9000, fadeOut: 0.8 }, -0.2],
    [t + 0.12 + jitter(i + 3), 'chip', i + 2, g - (blade ? 6 : 13), { len: 0.03, st: 1, hp: 700, lp: 12000 }, 0.25],
    [t + 0.17 + jitter(i + 1), 'pebble', i + 1, g - (blade ? 6 : 9), { len: 0.05, st: -6, hp: 400, lp: 9000, fadeOut: 0.8 }, 0.3],
    ...shortSpine(t, i, p, g - 7, 0.08 + 0.02 * p)],
  wood: (t, i, p, g = 0) => [
    [t, 'plank', i, g - 1, { len: 0.14 + 0.05 * p, st: -1 - 1.2 * p, hp: 120, lp: 3500 }],
    [t + 0.002, 'fall', i, g - 1, { len: 0.2 + 0.08 * p, st: -0.7 * p, lp: 4000 }],
    [t + 0.004, 'plank', i + 2, g - 6, { len: 0.12 + 0.05 * p, st: -4 - p, hp: 100, lp: 2500 }, 0.15],
    ...spine(t, i, p, g)] };
const against = (m, ...rest) => MATERIAL[m](...rest);

/** Moves only the steel layers of a blow, so that each attack has its own metal. */
const repitch = (L, st, hp = 0, g = 0) => L.map((c) => (['anvil', 'edge'].includes(c[1]) ? [c[0], c[1], c[2], c[3] + g, { ...c[4], st: (c[4].st ?? 0) + st, hp: Math.max(hp, c[4].hp ?? 0) }, ...c.slice(5)] : c));

/** The second blade: on steel only the metal rings, the first one already carried the weight. */
const second = (m, t, i, p, g = 0, ...r) => { const L = MATERIAL[m](t, i, p, g, ...r);
    return m === 'steel' ? L.filter((c) => c[1] === 'anvil' || c[1] === 'edge') : L; };

/** A short room. On steel it would mask the ring, so it is left out. */
const room = (i, g, len, m) => (m === 'steel' ? [] : [[0.02, 'hall', i, g, { len, st: -4, hp: 45, lp: m === 'wood' ? 900 : 220, pre: 0.01, fadeOut: 0.75 }]]);

/** The shape of each attack on material `m`. */
export const BLOWS = {
  light: (m, i) => { const w = 0.09 + jitter(i);
    return [0.5, [
      ...against(m, 0, i, 0.6),
      ...(m === 'steel' ? [[0, 'ram', i, -1, { len: 0.06, st: -2, lp: 170, fadeOut: 0.75 }]] : []),
      ...second(m, w, i + 3, 0.2, m === 'steel' ? -15 : -13),
      ...room(i, -9, 0.3, m)], -20]; },
  sixth: (m, i) => { const w = 0.075 + jitter(i) / 2, z = 0.2 + jitter(i + 2);
    return [0.8, [
      ...repitch(against(m, 0, i, m === 'steel' ? 1.6 : 1, m === 'steel' ? 0 : -2), 3),
      ...repitch(second(m, w, i + 2, 2.1, 2), 2),
      [m === 'steel' ? 0 : w, 'ram', i, m === 'steel' ? 5 : 3, { len: m === 'steel' ? 0.07 : 0.36, st: -3, lp: 300, fadeOut: 0.8 }],
      [z, 'blade', i, m === 'flesh' ? -17 : -11, { len: 0.42, st: -3, hp: 400, lp: 8000, fadeOut: 0.8 }, 0.25],
      [z + 0.02, 'chain', i, -13, { len: 0.2, st: -3, hp: 300, lp: 7000 }, -0.2],
      ...room(i, -6, 0.55, m)], -17]; },
  heavy: (m, i) => { const w = 0.17 + jitter(i);
    return [1, [
      ...repitch(against(m, 0, i + 1, m === 'stone' ? 1.7 : 2.4, 0), -3),
      ...(m === 'steel' ? [[0, 'ram', i, 7, { len: 0.075, st: -4, lp: 180, fadeOut: 0.75 }]] : []),
      ...repitch(second(m, w, i + 4, 2, -6), -3),
      [w + 0.02, 'greatsword', i, m === 'stone' ? -30 : m === 'flesh' ? -18 : -10, { len: 0.4, st: -7, hp: 180, lp: 6000, fadeOut: 0.8 }, -0.2],
      ...room(i, -4, 0.8, m)], -16.5]; },
  launcher: (m, i) => [0.85, [
      ...against(m, 0, i + 2, 0.5, -2, 0.7).filter((c) => m !== 'flesh' || c[1] !== 'ram'),
      [m === 'steel' ? 0.12 : 0.05, 'whoosh', 2 + (i % 2), m === 'steel' ? -3 : 4, { len: 0.5, st: -5, glide: 12, pre: 0, fadeIn: 0.16, fadeOut: 0.45 }, 0.1],
      [m === 'steel' ? 0.12 : 0.06, 'blade', i + 2, m === 'steel' ? -7 : -1, { len: 0.5, st: -7, glide: 12, hp: 350, lp: 8000, fadeIn: 0.12, fadeOut: 0.6 }, 0.15],
      [0.12, 'chain', i, -14, { len: 0.16, st: 0, hp: 400, lp: 8000 }, -0.2]], -18],
  air: (m, i) => [0.36, [
      ...repitch(against(m, 0, i + 3, 0, -1, 0.55), 3, 900).map((c) => (m === 'flesh' && ['bodyPunch', 'dullPunch', 'cut'].includes(c[1]) ? [c[0], c[1], c[2], c[3] - (c[1] === 'cut' ? 6 : 3), { ...c[4], st: 3 }] : c)),
      ...(m === 'flesh' ? [
      [0.01, 'wet', i + 2, 1, { len: 0.12, st: 1, hp: 900, lp: 4500, fadeIn: 0.006 }],
      [0.004, 'crunch', i + 3, 2, { len: 0.1, st: 2, hp: 800, lp: 4500, fadeIn: 0.004 }]] : []),
      [m === 'flesh' ? 0.05 : 0, 'whoosh', 4 + (i % 4), m === 'flesh' ? -9 : -3, { len: 0.2, st: 3, glide: -3, pre: 0, fadeIn: 0.004, fadeOut: 0.8 }, -0.15],
      [0.09 + jitter(i), 'chain', i, m === 'flesh' ? -19 : -11, { len: 0.12, st: 3, hp: 700, lp: 9000 }, 0.25]], -21],
  airHeavy: (m, i) => { const w = 0.12 + jitter(i);
    return [0.8, [
      ...against(m, 0, i + 4, 2.4, 0),
      ...second(m, w, i + 1, 2, -6),
      [0, 'ram', i + 1, 6, { len: m === 'steel' ? 0.075 : 0.5, st: -5, lp: 200, fadeOut: 0.8 }],
      [m === 'steel' ? 0.14 : 0.01, 'whoosh', i % 2, -10, { len: 0.4, st: -3, glide: -9, pre: 0, fadeIn: 0.01, fadeOut: 0.8 }],
      ...[0.1, 0.16, 0.24].map((t, k) => [t + jitter(i + k), 'chain', i + k, -11 - k, { len: 0.14, st: -3 - k, hp: 300, lp: 7000 }, 0.3 - 0.3 * k])], -16.5]; },
  plume: (m, i) => { const w = 0.14 + jitter(i);
    return [1.25, [
      ...against(m, 0, i, 2.6, 1),
      ...second(m, w, i + 1, 1.6, -8),
      ...(m === 'stone' ? [
      [0.016, 'chip', i + 3, 5, { len: 0.035, st: -5, hp: 500, lp: 12000 }, -0.3],
      [0.03, 'rubble', i + 3, 2, { len: 0.55, st: -3, hp: 300, lp: 8000, fadeIn: 0.01, fadeOut: 0.6 }, -0.2],
      [0.22, 'rubble', i + 1, -1, { len: 0.5, st: 0, hp: 400, lp: 9000, fadeIn: 0.02, fadeOut: 0.6 }, 0.3]] : [
      [0, 'edge', i, -8, { len: 0.06, st: -4, hp: 900, lp: 9000 }, 0.3],
      [0.016, 'plank', i + 3, 0, { len: 0.2, st: -6, hp: 90, lp: 3000 }, -0.3]]),
      ...[0.13, 0.2, 0.28, 0.37, 0.47, 0.6].map((t, k) => [t + jitter(i + k), 'chain', i + k, (m === 'stone' ? -14 : -11) - 1.5 * k, { len: 0.16, st: -3 - k, hp: 300, lp: 7000 }, 0.35 * (k % 2 ? -1 : 1)]),
      ...room(i, -3, 1.1, m)], -15.5]; },
  slam: (m, i) => { const w = 0.13 + jitter(i);
    return [0.95, [
      ...against(m, 0, i + 2, 3, 1, 0.8, false),
      [0, 'bodyPunch', i, 3, { len: 0.3, st: -4, lp: m === 'wood' ? 1200 : 400 }],
      ...(m === 'stone' ? [[0, 'ram', i, 5, { len: 0.4, st: -5, lp: 180, fadeOut: 0.8 }]] : []),
      [w + 0.01, 'bone', i, -11, { len: 0.13, st: -5, lp: 4000 }, 0.1],
      ...(m === 'wood' ? [
      [0.002, 'fall', i, 0, { len: 0.45, st: -2 }],
      [w, 'fall', i + 1, -8, { len: 0.4, st: -3 }],
      [w + 0.1, 'fall', i + 2, -10, { len: 0.3, st: -1 }, -0.15]] : [
      [w, 'rock', i + 1, -6, { len: 0.08, st: -3, hp: 150, lp: 3500 }, -0.15],
      [0.03, 'rubble', i + 1, 4, { len: 0.4, st: -3, hp: 350, lp: 7000, fadeIn: 0.006, fadeOut: 0.6 }, 0.2],
      [w + 0.03, 'rubble', i + 3, 1, { len: 0.4, st: -2, hp: 400, lp: 7000, fadeIn: 0.01, fadeOut: 0.7 }]]),
      ...room(i, -1, 0.8, m)], -15]; },
  harpoonChain: (m, i) => [0.45, [0, 0.035, 0.07, 0.11, 0.15, 0.2, 0.25, 0.3].map((t, k) => [t + jitter(i + k) / 3, 'chain', i + k, -6 - (k > 3 ? 3 : 0), { len: 0.1, st: -1 + (k % 3), hp: 350, lp: 8000 }, 0.3 - 0.08 * k]), -24],
  harpoonBite: (m, i) => [0.4, [
      ...against(m, 0, i, 0.8, 0),
      [0, 'thrust', i, -11, { len: 0.08, st: -4, hp: 900, lp: 6000 }],
      [0.05, 'chain', i + 1, -9, { len: 0.14, st: -2, hp: 350, lp: 7000 }, 0.2]], -20],
  harpoonSlam: (m, i) => [0.95, [
      ...against(m, 0, i + 1, 2.4, 1, 1, false),
      [0, 'bodyPunch', i, 0, { len: 0.25, st: -3, lp: 1500 }],
      ...[0.03, 0.1, 0.18].map((t, k) => [t + jitter(i + k) / 2, 'chain', i + k, -7 - 2 * k, { len: 0.18, st: -4, hp: 300, lp: 6000 }, k ? 0.2 : -0.2]),
      ...room(i, -4, 0.8, m)], -16.5],
  stab: (m, i) => { const w = 0.1 + jitter(i) / 2;
    return [0.45, [
      [0, 'thrust', i, -11, { len: 0.06, st: -3, hp: 900, lp: 6500 }],
      ...against('flesh', 0, i + 1, 0.7, 0),
      [0.012, 'crunch', i + 3, 1, { len: 0.12, st: -2, hp: 900, lp: 5000, fadeIn: 0.004 }, 0.1],
      [w, 'blade', i + 1, -11, { len: 0.18, st: -1, glide: 4, hp: 900, lp: 8500, fadeIn: 0.02 }, 0.15],
      [w + 0.03, 'wet', i + 2, -5, { len: 0.16, st: -3, hp: 700, lp: 4500, fadeIn: 0.02 }]], -18.5]; },
  rip: (m, i) => { const d = 0.17;
    return [1.25, [
      ...[0, 0.055, 0.1, 0.135].map((t, k) => [t, 'bone', i + k, -13 + 2 * k, { len: 0.07, st: -6 + k, hp: 200, lp: 5000 }, 0.2 * (k % 2 ? 1 : -1)]),
      [0.02, 'crunch', i, -9, { len: 0.2, st: -8, glide: 4, lp: 3000, fadeIn: 0.08 }],
      ...against('flesh', d, i, 2.4, 0, 1, false),
      [d, 'bone', i, -5, { len: 0.1, st: -4, hp: 900 }],
      [d + 0.05, 'bone', i + 2, -7, { len: 0.1, st: -6, hp: 900 }, 0.2],
      [d + 0.03, 'crunch', i + 2, -1, { len: 0.3, st: -6, lp: 5000 }, -0.1],
      [d + 0.14, 'crunch', i + 4, -4, { len: 0.28, st: -7, lp: 4500 }, 0.15],
      [d + 0.1, 'wet', i, -5, { len: 0.32, st: -6, lp: 5000, fadeIn: 0.02 }],
      [d + 0.3, 'wet', i + 1, -9, { len: 0.4, st: -7, lp: 4000, fadeIn: 0.02, fadeOut: 0.8 }, -0.2]], -16]; },
  punch: (m, i) => { const st = [0, -3, 2, -1.5, 3, -4][i % 6], n = i % 3;
    return [0.34, [
      [0, 'fist', i + 1, [1, -4, 0][n], { len: 0.2, st, lp: 3500, fadeIn: 0.002 }],
      [0, 'dullPunch', i + 2, [0, 3, -1][n], { len: 0.2, st: -st / 2, lp: 3000, fadeIn: 0.002 }],
      [0.004, 'crunch', i + 2, [-3, -5, -1][n], { len: 0.13, st: st - 2, hp: 700 }],
      ...shortSpine(0, i, 0.5, -9)], -19.5]; },
  counter: (m, i) => { const w = 0.13 + jitter(i);
    return [1.1, [
      ...against('steel', 0, i, 0.4, 2, 1.5),
      [0, 'anvil', i + 3, 4, { len: 0.8, st: -1, hp: 400, lp: 11000, fadeOut: 0.85, decay: 0.14 }, 0.2],
      [0.002, 'edge', i + 2, 2, { len: 0.4, st: -2, hp: 600, lp: 11000, fadeOut: 0.85 }, -0.2],
      [w, 'blade', i + 2, -7, { len: 0.5, st: -1, glide: 3, hp: 500, lp: 9000, fadeIn: 0.03, fadeOut: 0.8 }, 0.3],
      ...room(i, -14, 0.5, m)], -16.5]; },
  block: (m, i) => [0.34, [
      [0, 'anvil', i + 1, 4, { len: 0.24, st: -7, hp: 300, lp: 7500, fadeOut: 0.8, decay: 0.05 }],
      [0, 'edge', i + 2, 4, { len: 0.15, st: -6, hp: 500, lp: 9000, fadeOut: 0.8, decay: 0.04 }],
      [0.002, 'plate', i, -6, { len: 0.06, st: -6, hp: 200, lp: 3500 }],
      ...shortSpine(0, i + 2, 1.2, -5, 0.055)], -19] };

/** The blades or their chain cutting the air as an attack starts. */
const pass = (len, st, glide, k, links, g, blade = -14) => (i) => [len + 0.05, [
      [0, 'whoosh', k + (i % 2), 0, { len, st, glide, pre: 0, fadeIn: len * 0.3, fadeOut: 0.45 }, -0.1],
      ...links.map((t, n) => [t + jitter(i + n) / 2, 'chain', i + n, -13 + n, { len: 0.11, st: st - 1 + (n % 3), hp: 350, lp: 8000 }, 0.3 - 0.15 * n]),
      [len * 0.35, 'blade', i + 1, blade, { len: len * 0.55, st: st - 1, hp: 500, lp: 8500, fadeIn: 0.03 }, 0.1]], g];

export const SWINGS = {
  light: pass(0.2, 1, 2, 4, [0.03, 0.08], -28),
  sixth: pass(0.3, -1, 3, 6, [0.03, 0.08, 0.14, 0.2], -26),
  heavy: pass(0.34, -4, 2, 0, [0.03, 0.1, 0.17, 0.24], -25),
  launcher: pass(0.3, -2, 6, 2, [0.05, 0.13], -26),
  air: pass(0.13, 4, 3, 4, [0.03], -28),
  airHeavy: pass(0.38, 0, -8, 0, [0.06, 0.14, 0.22, 0.3], -25),
  plume: pass(0.42, -3, -5, 2, [0.05, 0.13, 0.21, 0.3], -25),
};

/** Takes of each sound; the rest have `DEFAULT_TAKES`. */
const TAKES = { light: 4, stab: 4 };
const DEFAULT_TAKES = 3;

/** Indexes chosen for the steel takes whose first choice rang like a tin can (one line more than 13 dB over the rest above 4 kHz). */
const STEEL_INDEX = { light: [0, 1, 2, 9], launcher: [0, 7, 2], air: [42, 7, 2], block: [18, 1, 8] };

/** The fist on armour: its own layers and, under them, the metal without a blade. */
const punchOnSteel = (i) => {
  const [seconds, layers, loudness] = BLOWS.punch('steel', i);
  return [seconds, [...layers, ...against('steel', 0, i, 0.4, -4, 0.7).filter((c) => c[1] !== 'edge')], loudness];
};

const ON = {
  light: ['flesh', 'steel', 'stone'], sixth: ['flesh', 'steel', 'stone'], heavy: ['flesh', 'steel', 'stone'],
  launcher: ['flesh', 'steel', 'stone'], air: ['flesh', 'steel', 'stone'], airHeavy: ['flesh', 'steel', 'stone'],
  plume: ['flesh', 'steel', 'stone', 'wood'], harpoonBite: ['flesh', 'steel', 'stone'], harpoonSlam: ['wood', 'stone'],
  slam: ['wood', 'stone'], stab: ['flesh'], rip: ['flesh'], punch: ['flesh', 'steel'], counter: ['steel'], block: ['steel'],
};

/** Every sound of the game: its name in `src/audio/blowSound.ts`, how hard the mix is driven, and the recipe of each take. */
export const SOUNDS = [
  ...Object.entries(ON).flatMap(([voice, materials]) => materials.map((material) => ({
    name: `${voice}-${material}`,
    drive: 1.25,
    takes: Array.from({ length: TAKES[voice] ?? DEFAULT_TAKES }, (_, take) => {
      if (voice === 'punch' && material === 'steel') return punchOnSteel(take);
      const i = material === 'steel' ? (STEEL_INDEX[voice]?.[take] ?? take) : take;
      return BLOWS[voice](material, i);
    }),
  }))),
  { name: 'harpoonChain', drive: 1.25, takes: [0, 1, 2].map((i) => BLOWS.harpoonChain('', i)) },
  ...Object.entries(SWINGS).map(([voice, recipe]) => ({
    name: `swing-${voice}`,
    drive: 1.3,
    takes: Array.from({ length: TAKES[voice] ?? DEFAULT_TAKES }, (_, i) => recipe(i)),
  })),
];
