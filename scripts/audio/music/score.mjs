// "Egeo negro" (working title): the original piece of the game, in two layers that share harmony, tempo and length.
// Written for this game. It takes no melody, motif or progression from any other work.
//
// 12/8 at 75 dotted quarters a minute: a bar is 3.2 s and an eighth, 0.2667 s. 24 bars: A (8), B (8), A again (8).
// The base rows in 3+3+3+3, like the oars of a galley; the combat beats 3+3+2+2+2 over it. The mode is E with its second
// lowered, and the chords move by thirds and by the tritone E - Bb instead of resolving.

export const BARS = 24;
export const EIGHTHS = 12;
export const EIGHTH_SECONDS = 4 / 15;

/** One chord a bar: the bass, the choir (three voices), the tremolo of violas and violins, and the semitones that the run of the strings adds to the bass. */
export const CHORDS = [
  { bass: 'E2', choir: ['B2', 'E3', 'G3'], high: ['E4', 'B4'], run: [1, 7] },
  { bass: 'E2', choir: ['B2', 'F3', 'G3'], high: ['F4', 'B4'], run: [1, 7] },
  { bass: 'E2', choir: ['C3', 'F3', 'A3'], high: ['F4', 'C5'], run: [1, 8] },
  { bass: 'E2', choir: ['B2', 'E3', 'G3'], high: ['E4', 'B4'], run: [1, 7] },
  { bass: 'G2', choir: ['D3', 'G3', 'Bb3'], high: ['G4', 'D5'], run: [1, 7] },
  { bass: 'Bb1', choir: ['Db3', 'G3', 'Bb3'], high: ['G4', 'Db5'], run: [3, 9] },
  { bass: 'A1', choir: ['C3', 'Eb3', 'A3'], high: ['A4', 'Eb5'], run: [1, 6] },
  { bass: 'B1', choir: ['B2', 'F#3', 'B3'], high: ['F#4', 'C5'], run: [1, 7] },

  { bass: 'A1', choir: ['C3', 'E3', 'A3'], high: ['E4', 'C5'], run: [1, 7] },
  { bass: 'A1', choir: ['C3', 'F3', 'A3'], high: ['F4', 'C5'], run: [1, 8] },
  { bass: 'Bb1', choir: ['D3', 'F3', 'Bb3'], high: ['F4', 'D5'], run: [2, 7] },
  { bass: 'Bb1', choir: ['D3', 'E3', 'Bb3'], high: ['E4', 'D5'], run: [2, 6] },
  { bass: 'D2', choir: ['D3', 'F3', 'A3'], high: ['F4', 'D5'], run: [1, 7] },
  { bass: 'G1', choir: ['D3', 'G3', 'Bb3'], high: ['G4', 'D5'], run: [1, 7] },
  { bass: 'C2', choir: ['C3', 'F#3', 'A3'], high: ['F#4', 'C5'], run: [2, 6] },
  { bass: 'B1', choir: ['B2', 'F#3', 'A3'], high: ['F#4', 'D#5'], run: [1, 7] },

  { bass: 'E2', choir: ['B2', 'E3', 'G3'], high: ['E4', 'B4'], run: [1, 7] },
  { bass: 'E2', choir: ['B2', 'F3', 'G3'], high: ['F4', 'B4'], run: [1, 7] },
  { bass: 'E2', choir: ['C3', 'F3', 'A3'], high: ['F4', 'C5'], run: [1, 8] },
  { bass: 'E2', choir: ['B2', 'E3', 'G3'], high: ['E4', 'B4'], run: [1, 7] },
  { bass: 'G2', choir: ['D3', 'G3', 'Bb3'], high: ['G4', 'D5'], run: [1, 7] },
  { bass: 'Eb2', choir: ['Bb2', 'Eb3', 'G3'], high: ['G4', 'Eb5'], run: [2, 7] },
  { bass: 'F2', choir: ['C3', 'F3', 'A3'], high: ['A4', 'F5'], run: [2, 7] },
  { bass: 'B1', choir: ['B2', 'D#3', 'F#3'], high: ['F#4', 'C5'], run: [1, 7] },
];

/** The wave: it swells by a semitone, leaps and comes down by steps. By bar: [note, eighths]. */
export const THEME = {
  0: [['E3', 5], ['F3', 1], ['B3', 6]],
  1: [['Bb3', 3], ['A3', 2], ['G3', 1], ['E3', 6]],
  2: [['F3', 5], ['G3', 1], ['C4', 6]],
  3: [['B3', 3], ['A3', 2], ['F3', 1], ['E3', 6]],
  4: [['G3', 5], ['A3', 1], ['D4', 6]],
  5: [['Db4', 3], ['C4', 2], ['Bb3', 1], ['G3', 6]],
  6: [['A3', 3], ['C4', 3], ['Eb4', 4], ['D4', 2]],
  7: [['C4', 3], ['B3', 9]],
  16: [['E3', 5], ['F3', 1], ['B3', 6]],
  17: [['Bb3', 3], ['A3', 2], ['G3', 1], ['E3', 6]],
  18: [['F3', 5], ['G3', 1], ['C4', 6]],
  19: [['B3', 3], ['A3', 2], ['F3', 1], ['E3', 6]],
  20: [['G3', 5], ['A3', 1], ['D4', 6]],
  21: [['Eb4', 3], ['D4', 2], ['Bb3', 1], ['G3', 6]],
  22: [['A3', 3], ['C4', 3], ['F4', 6]],
  23: [['F#4', 3], ['D#4', 3], ['B3', 6]],
};

/** The lament of the choir in B. */
export const LAMENT = {
  8: [['E4', 6], ['C4', 6]],
  9: [['A3', 9], ['C4', 3]],
  10: [['D4', 6], ['Bb3', 6]],
  11: [['D4', 3], ['E4', 9]],
  12: [['F4', 6], ['D4', 3], ['A3', 3]],
  13: [['Bb3', 6], ['D4', 6]],
  14: [['C4', 6], ['A3', 6]],
  15: [['D#4', 3], ['B3', 9]],
};

/** Where the combat strikes: 3+3+2+2+2. */
const STRIKES = [0, 3, 6, 8, 10];
/** The run of the strings over each bar, by degree: r root, s and f the two notes of `run`, o the octave. */
const RUN = ['r', 'r', 's', 'r', 'r', 'f', 'r', 'o', 'r', 's', 'r', 'f'];
const RUN_B = ['r', 'f', 'r', 'o', 'f', 'r', 'r', 's', 'o', 's', 'r', 'f'];

/** Gives every note of a layer to `play(instrument, bar, eighth, eighths, note or null, level 0..1, options)`. */
export const LAYERS = {
  base(play) {
    CHORDS.forEach(({ bass, choir, high }, bar) => {
      const b = bar >= 8 && bar < 16;
      const even = bar % 2 === 0;
      // the deep: it breathes once a bar
      play('contrabass', bar, 0, 12, bass, 0.6, { from: 0.7, to: 1, end: 0.75, attack: 0.25, release: 0.7 });
      play('cello', bar, 0, 12, bass, 0.42, { from: 0.6, to: 1, end: 0.6, attack: 0.3, release: 0.7, up: 12 });
      if (b) play('cello', bar, 0, 12, choir[1], 0.36, { from: 0.5, to: 1, end: 0.5, attack: 0.4, release: 0.8 });
      // the choir, far away and with its mouth closed
      const vowel = b ? 'choirOh' : 'choirOo';
      choir.forEach((note, voice) => play(voice < 2 ? `${vowel}B` : `${vowel}T`, bar, 0, 12, note, 0.5 - voice * 0.05, { from: even ? 0.45 : 0.95, to: 1, end: even ? 0.9 : 0.4, attack: 0.5, release: 0.9 }));
      if (!b) play('choirOoB', bar, 0, 12, bass, 0.42, { from: 0.6, to: 1, end: 0.6, attack: 0.5, release: 0.9, up: /1$/.test(bass) ? 12 : 0 });
      // the strings that never settle
      play('violaTrem', bar, 0, 12, high[0], b ? 0.34 : 0.26, { from: even ? 0.35 : 1, to: 1, end: even ? 1 : 0.35, attack: 0.3, release: 0.6 });
      if (bar % 8 >= 4) play('violinTrem', bar, 0, 12, high[1], 0.2, { from: 0.4 + (bar % 4) * 0.15, to: 1, end: 0.8, attack: 0.4, release: 0.6 });
      // the oars
      play('bassDrum', bar, 0, 0, null, even ? 0.62 : 0.5);
      play('bassDrum', bar, 6, 0, null, 0.36);
      if (even) play('timpani', bar, 9, 0, bass, 0.26);
      if (bar % 4 === 3) for (const [k, level] of [[9, 0.3], [10, 0.34], [11, 0.42]]) play('bassDrum', bar, k, 0, null, level);
    });
    // a horn that calls from the storm: only the head of the wave
    for (const bar of [2, 18]) play('horn', bar, 0, 5, 'F3', 0.3, { from: 0.5, to: 1, end: 0.8, attack: 0.12, release: 0.3 });
    for (const bar of [2, 18]) play('horn', bar, 5, 7, 'C4', 0.34, { from: 0.8, to: 1, end: 0.3, attack: 0.1, release: 1 });
    play('horn', 6, 0, 6, 'Eb3', 0.3, { from: 0.4, to: 1, end: 0.8, attack: 0.2, release: 0.4 });
    play('horn', 6, 6, 6, 'A3', 0.3, { from: 0.8, to: 1, end: 0.3, attack: 0.15, release: 0.9 });
    for (const bar of [10, 11]) play('horn', bar, 0, 12, bar === 10 ? 'Bb2' : 'E3', 0.3, { from: 0.5, to: 1, end: 0.5, attack: 0.3, release: 0.8 });
    play('timpaniRoll', 7, 0, 12, 'B2', 0.3, { from: 0.15, to: 0.8, end: 1, attack: 0.4, release: 0.4, peakAt: 0.9 });
    play('timpaniRoll', 15, 0, 12, 'B2', 0.34, { from: 0.15, to: 0.8, end: 1, attack: 0.4, release: 0.4, peakAt: 0.9 });
    play('gong', 0, 0, 0, null, 0.3);
    play('gong', 8, 0, 0, null, 0.24);
  },

  combat(play) {
    CHORDS.forEach(({ bass, choir, run: [step, fifth] }, bar) => {
      const b = bar >= 8 && bar < 16;
      const last = bar >= 16;
      const turn = bar % 4 === 3;
      // the run
      const run = b ? RUN_B : RUN;
      run.forEach((degree, k) => {
        const over = { r: 0, s: step, f: fifth, o: 12 }[degree];
        const strong = STRIKES.includes(k);
        play('celloSpic', bar, k, 1, bass, strong ? 0.62 : 0.4, { up: 12 + over });
        play('violaSpic', bar, k, 1, bass, strong ? 0.46 : 0.28, { up: 24 + over });
        if (strong) play('bassSpic', bar, k, 1, bass, 0.62, { up: 0 });
      });
      // the drums of war
      STRIKES.forEach((k, n) => {
        play('warDrum', bar, k, 0, null, [1, 0.72, 0.86, 0.62, 0.74][n]);
        if (n === 0 || n === 2) play('bassDrum', bar, k, 0, null, n === 0 ? 0.95 : 0.7);
      });
      for (const [k, level] of turn ? [[5, 0.4], [7, 0.5], [8, 0.55], [9, 0.62], [10, 0.72], [11, 0.85]] : [[2, 0.3], [5, 0.38], [7, 0.34], [11, 0.42]]) play('tenorDrum', bar, k, 0, null, level);
      if (turn) for (const k of [9, 10, 11]) play('warDrum', bar, k, 0, null, 0.55 + (k - 9) * 0.15);
      play('timpani', bar, 0, 0, bass, 0.6);
      play('timpani', bar, 8, 0, bass, 0.42);

      // the low brass: a floor under the theme, and blows of its own in B
      const floor = { attack: 0.05, release: 0.35 };
      if (b) {
        for (const [k, n] of [[0, 2], [3, 2], [6, 4]]) {
          play('tuba', bar, k, n, bass, 0.6, { from: 1, to: 0.8, end: 0.5, ...floor });
          play('trombone', bar, k, n, choir[0], 0.42, { from: 1, to: 0.8, end: 0.5, ...floor });
          play('trombone', bar, k, n, choir[1], 0.38, { from: 1, to: 0.8, end: 0.5, ...floor });
        }
      } else {
        play('tuba', bar, 0, 11, bass, 0.52, { from: 1, to: 0.75, end: 0.9, ...floor });
        play('cello', bar, 0, 12, choir[0], 0.34, { from: 0.8, to: 1, end: 0.8, attack: 0.1, release: 0.4 });
      }

      // the choir of men: it holds the chord open-mouthed, and on every other bar it hammers the end of the measure
      if (!b) {
        choir.forEach((note, voice) => {
          const who = voice < 2 ? 'choirAhB' : 'choirAhT';
          const level = (last ? 0.62 : 0.5) - voice * 0.04;
          if (bar % 2 === 0) play(who, bar, 0, 11, note, level, { from: 0.8, to: 1, end: 0.7, attack: 0.08, release: 0.4 });
          else {
            play(who, bar, 0, 5, note, level, { from: 0.9, to: 1, end: 0.6, attack: 0.06, release: 0.25 });
            for (const k of [6, 8, 10]) play(voice < 2 ? 'choirEhB' : 'choirEhT', bar, k, 1.1, note, level * 1.15, { attack: 0.02, release: 0.16 });
          }
        });
      } else {
        play('choirAhB', bar, 0, 12, choir[0], 0.46, { from: 0.7, to: 1, end: 0.7, attack: 0.15, release: 0.5 });
        play('choirAhB', bar, 0, 12, choir[1], 0.42, { from: 0.7, to: 1, end: 0.7, attack: 0.15, release: 0.5 });
      }
    });

    for (const [bar, notes] of Object.entries(THEME)) {
      let at = 0;
      const last = Number(bar) >= 16;
      for (const [note, eighths] of notes) {
        const long = eighths >= 5;
        const shape = { from: 1, to: long ? 1.12 : 1, end: long ? 0.7 : 0.9, attack: 0.03, release: 0.18 };
        play('trombone', Number(bar), at, eighths, note, last ? 0.74 : 0.7, shape);
        play('horn', Number(bar), at, eighths, note, last ? 0.66 : 0.46, shape);
        play('trombone', Number(bar), at, eighths, note, 0.36, { ...shape, up: -12 });
        if (last) play('choirAhT', Number(bar), at, eighths, note, 0.52, { ...shape, attack: 0.06, release: 0.3 });
        at += eighths;
      }
    }
    for (const [bar, notes] of Object.entries(LAMENT)) {
      let at = 0;
      for (const [note, eighths] of notes) {
        play('choirAhT', Number(bar), at, eighths, note, 0.72, { from: 0.8, to: 1.1, end: 0.75, attack: 0.09, release: 0.35 });
        play('horn', Number(bar), at, eighths, note, 0.42, { from: 0.8, to: 1, end: 0.7, attack: 0.08, release: 0.3 });
        play('cello', Number(bar), at, eighths, note, 0.4, { from: 0.8, to: 1, end: 0.8, attack: 0.08, release: 0.3 });
        at += eighths;
      }
    }
    for (const bar of [7, 15, 23]) play('cymbalSwell', bar, 12, 0, null, 0.34, { endsAt: true });
    play('timpaniRoll', 23, 0, 12, 'B2', 0.5, { from: 0.2, to: 0.8, end: 1, attack: 0.2, release: 0.25, peakAt: 0.9 });
    play('gong', 0, 0, 0, null, 0.42);
    play('gong', 16, 0, 0, null, 0.4);
  },
};
