// The recipes of everything that is not a blow (docs/direccion.md section 13), as in `recipes.mjs`: stacks of slices of real
// recordings, with no oscillators and no generated noise.
//
// A layer is [time (s), bank, index in it, level (dB), options of `slice` in `mixer.mjs`, pan].
// A recipe gives [seconds, layers, loudness (LUFS)] for take `i`. A light blow is at -20 LUFS and the blades in the air at -25.
import { MATERIAL } from './recipes.mjs';

const JITTER = [0, 0.012, -0.008, 0.018, -0.012, 0.006];
const jitter = (i) => JITTER[((i % 6) + 6) % 6];

const KRATOS = {
  // bare weight on boards: a heel, the hide of the sandal and a little of the deck
  stepRun: (i) => [0.3, [
    [0, 'boot', i, 0, { len: 0.2, st: -2 - (i % 3), hp: 60, lp: 2200, fadeOut: 0.7 }],
    [0.004, 'leather', i, -5, { len: 0.12, st: -1, hp: 300, lp: 5000 }],
    [0.012 + jitter(i) / 2, 'deckStep', i, -8, { len: 0.16, st: -3, hp: 150, lp: 4000 }],
    [0.02, 'gear', i, -21, { len: 0.12, st: -4, hp: 900, lp: 6000 }, 0.15]], -33],
  stepWalk: (i) => [0.32, [
    [0, 'boot', i + 1, 0, { len: 0.2, st: -3, hp: 60, lp: 1300, fadeOut: 0.7 }],
    [0.01, 'leather', i + 1, -4, { len: 0.14, st: -2, hp: 250, lp: 3500 }],
    ...(i % 3 === 2 ? [[0.03, 'creakStep', i, -10, { len: 0.24, st: -4, hp: 200, lp: 2500, fadeIn: 0.02 }]] : [])], -37.5],
  jump: (i) => [0.42, [
    [0, 'boot', i + 2, -5, { len: 0.14, st: 0, hp: 120, lp: 2500 }],
    [0.01, 'cape', i, 0, { len: 0.36, st: -1, glide: 5, hp: 260, lp: 5000, pre: 0.02, fadeIn: 0.04, fadeOut: 0.7 }],
    [0.02, 'cloth', i, -2, { len: 0.3, st: -1, hp: 300, lp: 6000, fadeIn: 0.02, fadeOut: 0.7 }],
    [0.03, 'gear', i + 2, -13, { len: 0.2, st: -3, hp: 700, lp: 6000 }, 0.2]], -29.5],
  jumpDouble: (i) => [0.5, [
    [0, 'swish', i, 0, { len: 0.36, st: -2, glide: 6, hp: 100, lp: 4000, pre: 0.09, fadeIn: 0.05, fadeOut: 0.7 }],
    [0.06, 'cloth', i + 1, -3, { len: 0.3, st: 0, hp: 250, lp: 5000, fadeIn: 0.02, fadeOut: 0.7 }],
    [0.08, 'chain', i, -13, { len: 0.16, st: 0, hp: 500, lp: 8000 }, 0.2]], -27.5],
  landSoft: (i) => [0.36, [
    [0, 'boot', i, 0, { len: 0.22, st: -4, hp: 45, lp: 1800, fadeOut: 0.7 }],
    [0.018 + jitter(i) / 2, 'boot', i + 3, -4, { len: 0.18, st: -2, hp: 60, lp: 1800 }],
    [0.004, 'thump', i, -5, { len: 0.2, st: -3, lp: 1400 }],
    [0.03, 'gear', i + 1, -15, { len: 0.18, st: -4, hp: 700, lp: 6000 }, -0.15]], -28],
  landHard: (i) => [0.6, [
    [0, 'thump', i + 1, 0, { len: 0.34, st: -6, lp: 1800 }],
    [0, 'ram', i, -1, { len: 0.3, st: -5, lp: 260, fadeOut: 0.75 }],
    [0.012, 'boot', i + 2, -3, { len: 0.24, st: -5, lp: 2200 }],
    [0.03, 'creakStep', i, -8, { len: 0.4, st: -6, hp: 150, lp: 2500, fadeIn: 0.02 }, 0.1],
    [0.03, 'gear', i + 3, -13, { len: 0.26, st: -4, hp: 600, lp: 6000 }, -0.2]], -23],
  roll: (i) => [0.62, [
    [0, 'cloth', i, 0, { len: 0.34, st: -3, hp: 200, lp: 4500, pre: 0.02, fadeIn: 0.03, fadeOut: 0.6 }],
    [0.07, 'thump', i + 2, -4, { len: 0.2, st: -2, lp: 1500 }],
    [0.19 + jitter(i), 'cloth', i + 2, -2, { len: 0.34, st: -4, hp: 200, lp: 4000, fadeIn: 0.03, fadeOut: 0.6 }],
    [0.17 + jitter(i), 'thump', i + 3, -7, { len: 0.2, st: -4, lp: 1200 }],
    [0.06, 'drag', i, -4, { len: 0.4, st: 0, hp: 250, lp: 5000, fadeIn: 0.06, fadeOut: 0.6 }],
    [0.1, 'gear', i + 1, -11, { len: 0.3, st: -4, hp: 600, lp: 6000, fadeIn: 0.02 }, 0.2],
    [0.38, 'boot', i + 1, -6, { len: 0.18, st: -2, hp: 60, lp: 1800 }]], -27],
  guardUp: (i) => [0.36, [
    [0, 'sheath', i, -3, { len: 0.2, st: -7, hp: 400, lp: 7000, fadeIn: 0.01, fadeOut: 0.7 }, 0.1],
    [0.045, 'plate', i, 0, { len: 0.12, st: -5, hp: 200, lp: 4500 }],
    [0.06, 'edge', i, -9, { len: 0.2, st: -7, hp: 500, lp: 7000, fadeOut: 0.8, decay: 0.05 }, -0.1],
    [0.02, 'chain', i, -6, { len: 0.16, st: -2, hp: 350, lp: 7000 }, 0.2]], -28],
  // under the steel of the counter (`recipes.mjs`), which stays as it is: a deep blow, two long rings and the air that drags
  parryClash: (i) => [1.5, [
    [0, 'ram', i, 4, { len: 0.55, st: -6, lp: 220, fadeOut: 0.85 }],
    [0, 'thump', i, 0, { len: 0.3, st: -6, lp: 1100 }],
    [0, 'clash', i + 2, 2, { len: 0.3, st: -5, hp: 150, lp: 8000, fadeOut: 0.8 }],
    [0.002, 'plate', i, -2, { len: 0.18, st: -7, hp: 120, lp: 4000 }],
    [0, 'anvil', i + 4, 3, { len: 1.3, st: -7, hp: 220, lp: 8000, fadeOut: 0.9, decay: 0.34 }],
    [0.004, 'anvil', i + 6, -3, { len: 1.1, st: 1, hp: 500, lp: 10000, fadeOut: 0.9, decay: 0.26 }],
    [0.08, 'whoosh', i, -5, { len: 1, st: -14, lp: 900, fadeIn: 0.3, fadeOut: 0.6 }]], -16],
  // one voice for him: low, short and through his teeth
  kratosHurt: (i) => [0.5, [
    [0, 'hurtMan', i, 0, { len: 0.42, st: -3, hp: 90, lp: 7000, fadeOut: 0.6 }],
    [0, 'hurtMan', i, -12, { len: 0.4, st: -7, hp: 60, lp: 1500, fadeOut: 0.6 }]], -21.5],
  kratosDeath: (i) => [1.9, [
    [0, 'dyingMan', i, 1, { len: 1.6, st: -3, glide: -1.5, hp: 80, lp: 7000, fadeOut: 0.5 }],
    [0, 'dyingMan', i, -11, { len: 1.5, st: -8, glide: -1.5, hp: 50, lp: 1500, fadeOut: 0.6 }],
    [0.82, 'thump', i, -5, { len: 0.4, st: -5, lp: 1600 }],
    [0.84, 'gear', i, -13, { len: 0.4, st: -4, hp: 500, lp: 6000 }, 0.2],
    [1, 'fall', i, -9, { len: 0.4, st: -4, lp: 2500 }]], -19.5],
  // an open hand: cloth and air, no steel
  grabLunge: (i) => [0.34, [
    [0, 'cape', i, -2, { len: 0.28, st: 2, glide: -4, hp: 350, lp: 6000, pre: 0.02, fadeIn: 0.03, fadeOut: 0.7 }],
    [0.01, 'whoosh', 4 + i, -2, { len: 0.26, st: -4, hp: 250, lp: 3500, fadeIn: 0.05, fadeOut: 0.6 }],
    [0.02, 'cloth', i + 2, -4, { len: 0.22, st: 1, hp: 400, lp: 6000 }]], -27],
  grabClamp: (i) => [0.42, [
    [0, 'dullPunch', i, 0, { len: 0.16, st: -1, hp: 80, lp: 2200, scoop: 5 }],
    [0.003, 'leather', i, -2, { len: 0.12, st: -4, hp: 300, lp: 4000 }],
    [0.02, 'crunch', i + 1, -5, { len: 0.16, st: -5, hp: 600, lp: 3500, fadeIn: 0.01 }],
    [0.05, 'growl', i, -7, { len: 0.28, st: -1, hp: 250, lp: 3000, fadeIn: 0.01, fadeOut: 0.7 }, 0.15],
    [0.01, 'gear', i, -11, { len: 0.2, st: -3, hp: 700, lp: 6000 }, -0.15]], -21.5],
  // a whole body going round on two chains
  tossTurn: (i) => [0.5, [
    [0, 'swish', 3 + i, 0, { len: 0.42, st: -5, glide: 5, hp: 60, lp: 3000, pre: 0.1, fadeIn: 0.06, fadeOut: 0.6 }],
    [0.02, 'cape', i, -3, { len: 0.36, st: -5, glide: 3, hp: 100, lp: 3000, fadeIn: 0.06, fadeOut: 0.7 }, -0.2],
    ...[0.03, 0.09, 0.16, 0.23].map((t, k) => [t + jitter(i + k) / 2, 'chain', i + k, -8 - k, { len: 0.13, st: -2 + k, hp: 350, lp: 7500 }, 0.3 - 0.2 * k])], -24],
};

const SOLDIERS = {
  stepSoldier: (i) => [0.28, [
    [0, 'quickStep', i, 0, { len: 0.18, st: -1, hp: 90, lp: 2600, fadeOut: 0.7 }],
    [0.012, 'gear', i, -7, { len: 0.18, st: -2, hp: 900, lp: 7000 }, 0.1]], -38],
  soldierSlash: (i) => [0.32, [
    [0, 'whoosh', 4 + i, 0, { len: 0.24, st: -3, glide: -2, hp: 200, lp: 6000, fadeIn: 0.05, fadeOut: 0.5 }],
    [0.03, 'swish', i + 2, -5, { len: 0.22, st: 0, hp: 150, lp: 3000, pre: 0.05, fadeIn: 0.03 }],
    [0.02, 'gear', i + 1, -11, { len: 0.2, st: -2, hp: 800, lp: 7000 }, 0.15]], -26],
  soldierHeavySlash: (i) => [0.46, [
    [0, 'whoosh', i, 0, { len: 0.34, st: -7, glide: -3, hp: 80, lp: 4500, fadeIn: 0.07, fadeOut: 0.5 }],
    [0.02, 'swish', 3 + i, -2, { len: 0.32, st: -4, hp: 60, lp: 2600, pre: 0.08, fadeIn: 0.04 }],
    [0, 'growl', i + 1, -8, { len: 0.36, st: -4, hp: 150, lp: 2500, fadeIn: 0.02, fadeOut: 0.6 }],
    [0.04, 'gear', i + 3, -11, { len: 0.26, st: -4, hp: 600, lp: 6000 }, 0.15]], -23],
  // a rusted edge that drags across him, not the clean bite of the Blades
  soldierWound: (i) => [0.5, [
    ...MATERIAL.flesh(0, i + 1, 1.3, 0),
    [0.002, 'thrust', i, -7, { len: 0.16, st: -7, hp: 500, lp: 5000, fadeOut: 0.8 }, 0.15],
    [0.004, 'plate', i, -10, { len: 0.08, st: -4, hp: 250, lp: 4000 }, -0.15]], -19],
  soldierGroan: (i) => [0.66, [
    [0, 'beast', i, 0, { len: 0.52, st: -1 - i, hp: 90, lp: 5000, fadeOut: 0.6 }],
    [0.01, 'whisper', i + 2, -2, { len: 0.5, st: 0, hp: 90, lp: 4000, fadeIn: 0.02, fadeOut: 0.6 }, 0.12],
    [0, 'growl', i, -8, { len: 0.4, st: -5, hp: 80, lp: 2500, fadeOut: 0.6 }]], -25],
  soldierDeath: (i) => [1.35, [
    [0, 'beast', i + 1, 0, { len: 1.1, st: -2 - (i % 3), glide: -4, hp: 80, lp: 5000, fadeOut: 0.6 }],
    [0.02, 'whisper', i, 0, { len: 1.1, st: -1, glide: -4, hp: 80, lp: 4000, fadeIn: 0.02, fadeOut: 0.6 }, 0.12],
    [0, 'longGrowl', i, -5, { len: 1, st: -4, glide: -4, hp: 70, lp: 2500, fadeOut: 0.65 }],
    [0.4 + jitter(i), 'thump', i, -10, { len: 0.26, st: -3, lp: 1800 }],
    [0.41, 'gear', i, -13, { len: 0.36, st: -4, hp: 400, lp: 6500 }, 0.15],
    [0.54, 'bone', i, -15, { len: 0.1, st: -4, hp: 300, lp: 5000 }, -0.2]], -23.5],
  soldierAppear: (i) => [1.1, [
    [0, 'whisper', i, 0, { len: 1.05, st: -2, hp: 90, lp: 5000, fadeIn: 0.05, fadeOut: 0.5 }],
    [0.05, 'longGrowl', i + 2, -4, { len: 0.9, st: -5, hp: 80, lp: 2500, fadeIn: 0.1, fadeOut: 0.6 }, 0.12],
    [0, 'torch', i, -9, { len: 0.7, st: -3, hp: 100, lp: 3000, fadeIn: 0.05, fadeOut: 0.7 }, -0.15],
    [0.3 + jitter(i), 'bone', i, -14, { len: 0.1, st: -5, hp: 250, lp: 5000 }, -0.2]], -27],
  archerDraw: (i) => [0.46, [
    [0, 'hull', i, 0, { len: 0.42, st: 8, glide: 4, hp: 250, lp: 6000, fadeIn: 0.04, fadeOut: 0.3 }],
    [0.02, 'creakStep', i + 1, -3, { len: 0.3, st: 3, glide: 5, hp: 500, lp: 7000, fadeIn: 0.04, fadeOut: 0.5 }],
    [0, 'bowLoad', i, -11, { len: 0.3, st: -5, hp: 500, lp: 6000, fadeIn: 0.02, fadeOut: 0.7 }]], -29],
  archerLoose: (i) => [0.4, [
    [0, 'bowThud', i, 0, { len: 0.16, st: 3, hp: 90, lp: 3500 }],
    [0, 'pluck', i, 1, { len: 0.22, st: -5, hp: 180, lp: 6000, fadeOut: 0.8, decay: 0.05 }],
    [0.004, 'swish', i, -3, { len: 0.2, st: 5, glide: -4, hp: 500, lp: 7000, pre: 0.03, fadeOut: 0.8 }]], -25],
  archerStep: (i) => [0.26, [
    [0, 'quickStep', i + 2, 0, { len: 0.16, st: 2, hp: 120, lp: 3000, fadeOut: 0.7 }],
    [0.01, 'cloth', i, -10, { len: 0.16, st: 2, hp: 500, lp: 5000, fadeIn: 0.02 }]], -39],
  archerBack: (i) => [0.3, [
    [0, 'quickStep', i + 1, 0, { len: 0.16, st: 1, hp: 120, lp: 2200, fadeOut: 0.7 }],
    [0.02, 'drag', i, -4, { len: 0.2, st: 3, hp: 400, lp: 4500, fadeIn: 0.05, fadeOut: 0.6 }]], -38],
  archerTurn: (i) => [0.3, [
    [0, 'cloth', i + 1, 0, { len: 0.2, st: 2, hp: 300, lp: 5000, fadeIn: 0.02 }],
    [0.04, 'quickStep', i, -2, { len: 0.16, st: 1, hp: 120, lp: 2600 }],
    [0.03, 'leather', i + 1, -5, { len: 0.12, st: 3, hp: 400, lp: 5000 }]], -36],
  // drier and higher than the soldier: a thin body and a bow that falls
  archerDeath: (i) => [1.2, [
    [0, 'grunt', i, 0, { len: 0.7, st: -4, glide: -2, hp: 100, lp: 5000, fadeOut: 0.6 }],
    [0.03, 'longGrowl', i + 1, -3, { len: 1, st: 0, glide: -4, hp: 100, lp: 4500, fadeIn: 0.03, fadeOut: 0.6 }],
    [0.42 + jitter(i), 'thump', i + 2, -11, { len: 0.22, st: 0, lp: 2000 }],
    [0.6, 'knock', i, -13, { len: 0.12, st: 6, hp: 300, lp: 4500 }, -0.2],
    [0.7 + jitter(i), 'knock', i + 1, -18, { len: 0.1, st: 7, hp: 300, lp: 4500 }, -0.25]], -23.5],
};

const ARROWS = {
  arrowFlight: (i) => [0.42, [
    [0, 'arrowPast', i, 0, { len: 0.38, st: 0, glide: -3, hp: 400, lp: 9000, pre: 0.14, fadeIn: 0.06, fadeOut: 0.5 }]], -28],
  // the fire at its head, thin and hissing
  arrowBeam: (i) => [0.7, [
    [0, 'torch', i, 0, { len: 0.66, st: 1, glide: -3, hp: 80, lp: 7000, fadeIn: 0.02, fadeOut: 0.7 }],
    [0, 'spark', i, -14, { len: 0.4, st: 0, hp: 2000, lp: 12000, fadeOut: 0.8 }]], -30],
  arrowHitKratos: (i) => [0.42, [
    [0, 'arrowBody', i, 0, { len: 0.2, st: -1, hp: 60, lp: 5000 }],
    [0, 'dullPunch', i, -1, { len: 0.16, st: -1, lp: 1600, scoop: 6 }],
    [0.004, 'crunch', i, -2, { len: 0.14, st: -2, hp: 800, lp: 4500, fadeIn: 0.004 }, 0.1],
    [0.012, 'wet', i, -5, { len: 0.14, st: -3, hp: 800, lp: 4000, fadeIn: 0.008 }, -0.1],
    [0.01, 'hiss', i, -13, { len: 0.3, st: 0, hp: 1500, lp: 8000, fadeOut: 0.8 }]], -20],
  arrowHitDeck: (i) => [0.4, [
    [0, 'arrowWood', i, 0, { len: 0.32, st: 0, hp: 80, lp: 6000, fadeOut: 0.7 }],
    [0, 'knock', i, -8, { len: 0.08, st: 5, hp: 300, lp: 4000 }],
    [0.01, 'hiss', i, -14, { len: 0.3, st: 0, hp: 1500, lp: 8000, fadeOut: 0.8 }]], -26],
};

const HYDRA = {
  hydraRoar: (i) => [1.9, [
    [0, 'monster', i, 0, { len: 1.6, st: -4, glide: -2, hp: 50, lp: 5000, fadeIn: 0.03, fadeOut: 0.5 }],
    [0.03, 'throat', i, 1, { len: 1.5, st: -5, glide: -2, lp: 1800, fadeIn: 0.05, fadeOut: 0.5 }],
    [0.05, 'dragon', i, -5, { len: 1.2, st: -7, hp: 200, lp: 5000, fadeIn: 0.05, fadeOut: 0.6 }, 0.2],
    [0.02, 'serpent', i, -10, { len: 1.3, st: -4, hp: 900, lp: 9000, fadeIn: 0.08, fadeOut: 0.6 }, -0.2]], -16.5],
  hydraSweep: (i) => [0.9, [
    [0, 'gust', 0, 0, { len: 0.7, st: -5 - i, hp: 40, lp: 2600, fadeIn: 0.12, fadeOut: 0.5 }],
    [0.06, 'swish', 4 + i, 0, { len: 0.5, st: -9, hp: 40, lp: 2000, pre: 0.08, fadeIn: 0.05, fadeOut: 0.6 }],
    [0.14, 'grind', i, -5, { len: 0.5, st: -3, hp: 80, lp: 2500, fadeIn: 0.06, fadeOut: 0.6 }],
    [0.2, 'splash', i, -5, { len: 0.6, st: -3, hp: 250, lp: 6000, fadeIn: 0.03, fadeOut: 0.7 }, 0.2],
    [0, 'serpent', i, -12, { len: 0.6, st: -3, hp: 900, lp: 8000, fadeIn: 0.05 }, -0.15]], -19],
  hydraSlam: (i) => [1.7, [
    ...MATERIAL.wood(0, i, 3, 1),
    [0, 'ram', i, 5, { len: 0.6, st: -8, lp: 220, fadeOut: 0.8 }],
    [0.005, 'wreck', 0, 0, { len: 1.2, st: -2 - i, hp: 60, lp: 5000, fadeOut: 0.7 }],
    [0.03, 'gate', i, -2, { len: 0.7, st: -5, lp: 2500, fadeOut: 0.7 }],
    [0.12, 'plank', i + 2, -5, { len: 0.2, st: -4, hp: 100, lp: 4500 }, -0.25],
    [0.21 + jitter(i), 'plank', i + 3, -9, { len: 0.2, st: -2, hp: 150, lp: 4500 }, 0.25],
    [0.1, 'splash', i, -5, { len: 1.3, st: -4, hp: 200, lp: 6500, fadeIn: 0.05, fadeOut: 0.7 }, 0.15]], -14.5],
  hydraHurt: (i) => [1.2, [
    [0, 'monster', i + 2, 0, { len: 0.95, st: 0, glide: -4, hp: 90, lp: 6000, fadeOut: 0.6 }],
    [0, 'dragon', i + 1, -2, { len: 0.9, st: -3, glide: -3, hp: 200, lp: 5500, fadeIn: 0.02, fadeOut: 0.6 }, 0.15],
    [0.02, 'throat', i + 1, -4, { len: 0.8, st: -3, lp: 1500, fadeIn: 0.02 }]], -18.5],
  hydraDefeat: (i) => [3.8, [
    [0, 'demon', i, -2, { len: 2.2, st: -7, glide: -4, hp: 60, lp: 4500, fadeOut: 0.6 }],
    [0.04, 'monster', 3 + i, 0, { len: 2.6, st: -4, glide: -7, hp: 45, lp: 4000, fadeOut: 0.65 }],
    [0.1, 'throat', i + 1, 0, { len: 2, st: -6, glide: -3, lp: 1500, fadeOut: 0.6 }],
    [1.5, 'gate', i, 1, { len: 0.9, st: -6, lp: 2200, fadeOut: 0.7 }],
    [1.5, 'ram', i, 5, { len: 0.6, st: -8, lp: 220, fadeOut: 0.8 }],
    [1.52, 'collapse', i, -4, { len: 1.3, st: -3, hp: 80, lp: 4000, fadeOut: 0.7 }, -0.15],
    [1.75, 'splash', i, 0, { len: 1.9, st: -5, hp: 100, lp: 6000, fadeIn: 0.05, fadeOut: 0.7 }, 0.1]], -15],
};

const MAGIC = {
  // the sky gathers: it rises until the bolt cuts it
  magicCharge: (i) => [0.42, [
    [0, 'arc', i, 0, { len: 0.38, st: 0, glide: 3, hp: 250, lp: 12000, fadeIn: 0.1, fadeOut: 0.15 }],
    [0, 'spark', i, -2, { len: 0.38, st: 0, glide: 2, hp: 300, lp: 12000, fadeIn: 0.05, fadeOut: 0.2 }, 0.15],
    [0, 'torch', i, -5, { len: 0.38, st: -3, glide: 7, hp: 60, lp: 2000, fadeIn: 0.16, fadeOut: 0.2 }]], -23],
  magicThunder: (i) => [2.8, [
    [0, 'bolt', i, 0, { len: 2.75, st: 0, hp: 35, lp: 18000, fadeOut: 0.6 }],
    [0, 'spark', i, -18, { len: 0.4, st: 0, hp: 1500, lp: 16000, fadeOut: 0.7 }, 0.2],
    [0.03, 'arc', i, -19, { len: 0.8, st: 0, hp: 1200, lp: 14000, fadeOut: 0.8 }, -0.25]], -15.5],
  magicCrackle: (i) => [0.42, [
    [0, 'spark', i, -1, { len: 0.36, st: i % 2 ? 1 : 0, hp: 200, lp: 14000, fadeOut: 0.6 }],
    [0, 'arc', i, 0, { len: 0.38, st: 0, hp: 200, lp: 14000, fadeOut: 0.6 }, i % 2 ? 0.25 : -0.25]], -26],
  // a spark that finds nothing to burn
  magicDenied: (i) => [0.5, [
    [0, 'spark', i, 0, { len: 0.36, st: -5, glide: -5, hp: 200, lp: 6000, fadeOut: 0.8 }, 0.1],
    [0.03, 'hiss', i, -4, { len: 0.42, st: -5, glide: -5, hp: 400, lp: 5000, fadeOut: 0.8 }, -0.1],
    [0, 'fist', i, -4, { len: 0.2, st: -9, lp: 400, fadeOut: 0.8 }]], -27],
  altarLight: (i) => [2.6, [
    [0, 'bowl', 0, 0, { len: 2.5, st: -5, hp: 80, lp: 9000, fadeOut: 0.6 }],
    [0.15, 'chimes', 0, -5, { len: 2.3, st: -5, hp: 200, lp: 9000, fadeIn: 0.15, fadeOut: 0.6 }, 0.2],
    [0, 'torch', 2, -7, { len: 1.1, st: 0, hp: 60, lp: 5000, fadeOut: 0.6 }, -0.1]], -24],
  // the sky gathers over him for half a second; the bolt that falls then is the one of the magic, and the bronze rings on
  altarGift: (i) => [2.6, [
    [0, 'bowl', 0, 0, { len: 2.5, st: -9, hp: 50, lp: 7000, fadeOut: 0.6 }],
    [0.02, 'chimes', 1, -3, { len: 2.4, st: -3, hp: 250, lp: 10000, fadeIn: 0.3, fadeOut: 0.6 }, -0.2],
    [0, 'torch', 2, -6, { len: 0.62, st: -5, glide: 9, hp: 50, lp: 3500, fadeIn: 0.25, fadeOut: 0.15 }]], -21],
};

const HORDES = {
  sealClose: (i) => [1.3, [
    [0, 'slab', i, -3, { len: 0.42, st: -4, glide: 4, hp: 60, lp: 3500, fadeIn: 0.05, fadeOut: 0.2 }],
    [0, 'flare', 0, -5, { len: 0.5, st: -6, lp: 2500, fadeOut: 0.6 }],
    [0.36, 'gate', i, 1, { len: 0.75, st: -4, lp: 3000, fadeOut: 0.7 }],
    [0.36, 'ram', i, 4, { len: 0.45, st: -6, lp: 220, fadeOut: 0.8 }],
    [0.36, 'rock', i, -3, { len: 0.12, st: -5, hp: 120, lp: 4000 }],
    [0.4, 'throat', i, -8, { len: 0.8, st: -3, lp: 1500, fadeIn: 0.06, fadeOut: 0.6 }, 0.1]], -19.5],
  sealOpen: (i) => [1.6, [
    [0, 'rock', i + 1, 1, { len: 0.12, st: -3, hp: 120, lp: 5000 }],
    [0, 'ram', i, 2, { len: 0.35, st: -5, lp: 240, fadeOut: 0.8 }],
    [0.01, 'collapse', i, 1, { len: 1.3, st: -1, hp: 100, lp: 6500, fadeOut: 0.7 }],
    [0.05, 'rubble', i, -4, { len: 0.5, st: -2, hp: 400, lp: 9000, fadeOut: 0.6 }, 0.25],
    [0.24, 'rubble', i + 2, -7, { len: 0.5, st: 0, hp: 500, lp: 9000, fadeIn: 0.02, fadeOut: 0.6 }, -0.25],
    [0.04, 'torch', i, -5, { len: 1.1, st: -4, glide: -5, hp: 60, lp: 3000, fadeIn: 0.03, fadeOut: 0.8 }]], -19.5],
  hordeStart: (i) => [2, [
    [0, 'horn', i, 0, { len: 1.6, st: -7, hp: 60, lp: 4000, fadeIn: 0.05, fadeOut: 0.5 }],
    [0.02, 'horn', i + 1, -5, { len: 1.5, st: -14, hp: 50, lp: 1400, fadeIn: 0.08, fadeOut: 0.5 }, 0.15],
    [0, 'drum', i, -5, { len: 0.5, st: -14, lp: 900, fadeOut: 0.8 }],
    [0.42, 'drum', i + 1, -8, { len: 0.5, st: -14, lp: 900, fadeOut: 0.8 }]], -21],
  hordeCleared: (i) => [2.2, [
    [0, 'drum', i, 0, { len: 0.6, st: -15, lp: 800, fadeOut: 0.8 }],
    [0, 'ram', i, -2, { len: 0.4, st: -7, lp: 220, fadeOut: 0.8 }],
    [0.02, 'gong', i, -7, { len: 2, st: -17, lp: 2500, fadeIn: 0.02, fadeOut: 0.85 }],
    [0.05, 'poof', 0, -6, { len: 0.7, st: -5, lp: 900, fadeOut: 0.8 }]], -22],
};

/** What reaches Kratos when the orbs do: one gust of air, with a soft body and no note. `st` places it and `air` (dB) is its hiss. */
const gust = (i, st, air) => [
  [0, 'torch', i, 3, { len: 0.5, st: st + 1, glide: -3, hp: 110, lp: 700, fadeIn: 0.04, fadeOut: 0.75 }],
  [0.01, 'gust', 0, 1, { len: 0.52, st: st + 9 + (i % 3), glide: -4, hp: 1100, lp: 1800, fadeIn: 0.05, fadeOut: 0.75 }],
  [0, 'hiss', i, air, { len: 0.6, st: st - 1 + (i % 2), glide: -2, hp: 3900, lp: 9000, fadeIn: 0.05, fadeOut: 0.8 }]];

const REWARDS = {
  // held while they are in the air: a breath that grows, one for them all
  orbFlight: (i) => [2.4, [
    [0, 'serpent', i, 0, { len: 2.4, st: -4, glide: 3, hp: 2300, lp: 5200, fadeIn: 0.7, fadeOut: 0.5 }],
    [0, 'gust', 0, -6, { len: 1.6, st: 4 + i, hp: 1000, lp: 3500, fadeIn: 0.5, fadeOut: 0.5 }]], -40],
  orbRed: (i) => [0.65, gust(i, 0, -2), -32],
  // life is a softer and lower breath; magic, one with a spark in it
  orbGreen: (i) => [0.75, [
    ...gust(i, -4, -9),
    [0.02, 'windBed', 1, -4, { len: 0.7, st: 5, glide: 3, hp: 450, lp: 1100, fadeIn: 0.12, fadeOut: 0.7 }]], -31.5],
  orbBlue: (i) => [0.7, [
    ...gust(i, 3, 0),
    [0.02, 'arc', i, -7, { len: 0.5, st: -3, glide: 2, hp: 1500, lp: 6500, fadeIn: 0.05, fadeOut: 0.8 }]], -31.5],
  // held for two seconds: he strains just before the lid gives
  chestForce: (i) => [2.05, [
    [1.02, 'grunt', i, 0, { len: 0.42, st: -3, hp: 120, lp: 2600, fadeIn: 0.03, fadeOut: 0.7 }]], -33],
  // the lid: one hard clank that rings, and the latch that drops after it
  chestOpen: (i) => [0.9, [
    [0, 'gate', i, 0, { len: 0.3, st: 3, hp: 70, lp: 2400, fadeOut: 0.8 }],
    [0, 'thump', i + 3, -3, { len: 0.2, st: 0, hp: 60, lp: 500, fadeOut: 0.8 }],
    [0, 'clash', i, -1, { len: 0.2, st: -2, hp: 500, lp: 12000, fadeOut: 0.8 }],
    [0, 'anvil', i, -4, { len: 0.7, st: 2, hp: 3500, lp: 12000, decay: 0.12, fadeOut: 0.8 }],
    [0.28, 'sheath', 2, -9, { len: 0.18, st: 2, glide: -5, hp: 2500, lp: 9000, fadeOut: 0.8 }, 0.12],
    [0.3, 'thump', i, -7, { len: 0.18, st: 0, hp: 70, lp: 900, fadeOut: 0.7 }]], -23],
  // what comes out of it: the air swells twice over a rumble, and then reaches him all at once
  chestOrbs: (i) => [3, [
    [0.4, 'roll', 2, -1, { len: 1.8, st: 2, hp: 55, lp: 190, fadeIn: 1.1, fadeOut: 0.25 }],
    [0.42, 'serpent', i, 0, { len: 0.8, st: -5, glide: 2, hp: 2300, lp: 5200, fadeIn: 0.4, fadeOut: 0.5 }, -0.1],
    [0.95, 'serpent', i + 1, 1, { len: 1, st: -4, glide: 3, hp: 2300, lp: 5600, fadeIn: 0.5, fadeOut: 0.4 }, 0.1],
    [0.45, 'windBed', 1, -6, { len: 1.5, st: 2, glide: 4, hp: 180, lp: 1500, fadeIn: 0.8, fadeOut: 0.3 }],
    ...gust(i, 0, -2).map(([at, bank, take, db, options]) => [1.85 + at, bank, take, db + 4, { ...options, len: options.len * 1.8 }])], -27],
};

const MOMENTS = {
  youDied: (i) => [4.2, [
    [0, 'gong', i, 0, { len: 4, st: -22, lp: 2200, fadeOut: 0.8 }],
    [0, 'ram', i, 4, { len: 0.6, st: -9, lp: 200, fadeOut: 0.8 }],
    [0, 'drum', i, 1, { len: 0.7, st: -17, lp: 700, fadeOut: 0.8 }],
    [0.25, 'roll', 1, -7, { len: 3.6, st: -5, lp: 500, fadeIn: 0.3, fadeOut: 0.6 }],
    [0.9, 'drum', i + 1, -5, { len: 0.7, st: -18, lp: 600, fadeOut: 0.8 }]], -17],
  restart: (i) => [1.1, [
    [0, 'swish', 4, 0, { len: 0.5, st: -8, glide: 8, hp: 50, lp: 2500, pre: 0.1, fadeIn: 0.15, fadeOut: 0.3 }],
    [0.3, 'drum', i, 1, { len: 0.6, st: -14, lp: 1000, fadeOut: 0.8 }],
    [0.3, 'sheath', i, -9, { len: 0.36, st: -5, hp: 400, lp: 8000, fadeIn: 0.02, fadeOut: 0.8 }, 0.1]], -23],
  checkpoint: (i) => [2.6, [
    [0, 'bowl', 0, 0, { len: 2.5, st: 0, hp: 80, lp: 9000, fadeOut: 0.6 }],
    [0.12, 'chimes', 1, -7, { len: 2.2, st: -3, hp: 250, lp: 9000, fadeIn: 0.1, fadeOut: 0.7 }, 0.2],
    [0, 'torch', 0, -9, { len: 0.7, st: 0, hp: 80, lp: 4000, fadeOut: 0.6 }]], -24],
  // horns over drums, without a tune
  victory: (i) => [5, [
    [0, 'drum', 0, 1, { len: 0.7, st: -14, lp: 1000, fadeOut: 0.8 }],
    [0.28, 'drum', 1, -2, { len: 0.6, st: -14, lp: 1000, fadeOut: 0.8 }],
    [0.56, 'drum', 2, 2, { len: 0.8, st: -15, lp: 1000, fadeOut: 0.8 }],
    [0.56, 'ram', i, 3, { len: 0.6, st: -7, lp: 220, fadeOut: 0.8 }],
    [0.56, 'horn', 2, 0, { len: 2.2, st: -7, hp: 60, lp: 3500, fadeIn: 0.04, fadeOut: 0.4 }, -0.1],
    [0.6, 'horn', 1, -4, { len: 2.2, st: -12, hp: 50, lp: 2000, fadeIn: 0.06, fadeOut: 0.5 }, 0.2],
    [2.3, 'horn', 0, -1, { len: 2.2, st: -7, hp: 60, lp: 3500, fadeIn: 0.05, fadeOut: 0.7 }, 0.1],
    [2.3, 'drum', 3, 1, { len: 0.8, st: -15, lp: 1000, fadeOut: 0.8 }],
    [0.58, 'gong', i, -8, { len: 4, st: -14, lp: 3500, fadeIn: 0.02, fadeOut: 0.85 }]], -17.5],
};

const MENUS = {
  menuMove: (i) => [0.14, [
    [0, 'sheath', i, 0, { len: 0.09, st: -4, hp: 500, lp: 6500, fadeOut: 0.8 }],
    [0, 'pebble', i, -4, { len: 0.05, st: -7, hp: 200, lp: 4000 }]], -34],
  menuChoose: (i) => [0.6, [
    [0, 'sheath', i, 0, { len: 0.34, st: -3, glide: 2, hp: 350, lp: 9000, fadeOut: 0.8 }],
    [0.03, 'edge', i, -7, { len: 0.4, st: -5, hp: 400, lp: 8000, fadeOut: 0.85, decay: 0.09 }],
    [0.02, 'drum', i, -1, { len: 0.36, st: -12, lp: 900, fadeOut: 0.8 }]], -25],
  menuBack: (i) => [0.32, [
    [0, 'sheath', i + 1, -2, { len: 0.2, st: -6, glide: -4, hp: 300, lp: 5500, fadeOut: 0.8 }],
    [0.05, 'leather', i, 0, { len: 0.14, st: -4, hp: 120, lp: 3000 }]], -30],
  menuRefuse: (i) => [0.32, [
    [0, 'plate', i, 0, { len: 0.1, st: -9, hp: 100, lp: 2200 }],
    [0.09, 'plate', i + 1, -2, { len: 0.12, st: -11, hp: 100, lp: 1800 }],
    [0, 'fist', i, -3, { len: 0.12, st: -7, lp: 500 }]], -28.5],
  menuTab: (i) => [0.24, [
    [0, 'cloth', i, -2, { len: 0.18, st: 3, hp: 350, lp: 6000, fadeIn: 0.01 }],
    [0.02, 'sheath', i + 2, 0, { len: 0.12, st: -2, hp: 500, lp: 7000, fadeOut: 0.8 }]], -31],
  menuThunder: (i) => [4.2, [
    [0, 'bolt', 3, 0, { len: 4, st: -1, lp: 9000, fadeOut: 0.5 }],
    [0.2, 'roll', 2, -8, { len: 3.8, st: -3, lp: 900, fadeIn: 0.3, fadeOut: 0.6 }]], -18],
};

const STORM = {
  // the flash is far: only the low end arrives, and it rolls
  stormThunder: (i) => [5, [
    [0, 'roll', i, 0, { len: 4.8, st: -2 - (i % 2), lp: [700, 900, 550, 800, 650][i], fadeIn: 0.12, fadeOut: 0.5 }, [-0.3, 0.25, 0, 0.35, -0.2][i]]], [-27, -29, -31, -28, -30][i]],
};

/** Beds that go on: seconds, layers, loudness, and seconds of crossfade between the end and the start. */
const LOOPS = {
  magicHum: [3, [
    [0, 'hum', 0, 0, { len: 3.5, st: -5, hp: 60, lp: 2500, fadeIn: 0.001, fadeOut: 0.001 }],
    [0, 'sparkBed', 0, -7, { len: 3.5, st: -1, hp: 900, lp: 9000, fadeIn: 0.001, fadeOut: 0.001 }, 0.1]], -27, 0.5],
  stormWind: [23, [
    [0, 'windBed', 0, 0, { len: 25, st: -1, hp: 70, lp: 2500, fadeIn: 0.001, fadeOut: 0.001 }],
    [0, 'windBed', 1, -6, { len: 25, st: -2, hp: 150, lp: 2000, fadeIn: 0.001, fadeOut: 0.001 }]], -40, 2],
  stormRain: [11, [
    [0, 'rainBed', 0, 0, { len: 12.5, st: -1, hp: 500, lp: 9000, fadeIn: 0.001, fadeOut: 0.001 }]], -43, 1.5],
  stormSea: [29, [
    [0, 'seaBed', 0, 0, { len: 31, st: 0, lp: 4000, fadeIn: 0.001, fadeOut: 0.001 }],
    [0, 'seaBed', 1, -2, { len: 31, st: 0, lp: 5000, fadeIn: 0.001, fadeOut: 0.001 }]], -40, 2],
};

/** Takes of each sound; the rest have 3. What is heard over and over has more, and what is heard once in a while, fewer. */
const TAKES = {
  stepRun: 6, stepWalk: 6, stepSoldier: 5, archerStep: 4, archerBack: 4, kratosHurt: 6, soldierGroan: 4, soldierDeath: 5, soldierWound: 4,
  arrowHitDeck: 6, magicCrackle: 4, orbRed: 4, menuMove: 4, stormThunder: 5,
  // of the cries only the first is plainly a man's
  kratosDeath: 1,
  hydraSweep: 2, hydraDefeat: 1, magicDenied: 2, altarLight: 1, altarGift: 1, sealClose: 2, sealOpen: 2, orbFlight: 2,
  chestForce: 2, chestOpen: 2, chestOrbs: 2, youDied: 1, restart: 2, checkpoint: 1, victory: 1, menuRefuse: 2, menuThunder: 1, magicThunder: 3,
};

const DRIVE = 1.25;

/** Every one of them: its name in `src/audio/worldSound.ts`, and its takes, or the loop it is. */
export const WORLD_SOUNDS = [
  ...Object.entries({ ...KRATOS, ...SOLDIERS, ...ARROWS, ...HYDRA, ...MAGIC, ...HORDES, ...REWARDS, ...MOMENTS, ...MENUS, ...STORM })
    .map(([name, recipe]) => ({ name, drive: DRIVE, takes: Array.from({ length: TAKES[name] ?? 3 }, (_, i) => recipe(i)) })),
  ...Object.entries(LOOPS).map(([name, [seconds, layers, level, fade]]) => ({ name, drive: DRIVE, loop: [seconds, layers, level], fade })),
];
