#!/usr/bin/env node
// Builds the music: public/assets/audio/music/{base,combat}.mp3, two loops of the same length that sound together, the table
// src/audio/musicTracks.ts and the credits. Every note is a RECORDING of a player or a singer; the hall is a reverb.
//
// Usage: node scripts/audio/music/build.mjs [folder with the recordings] [folder for WAV previews]
// The folder (default docs/tmp/audio-sources/music, ignored by git) holds `vsco/` and `choir/`. What is missing is
// downloaded without an account, and every file is checked. Needs ffmpeg with libmp3lame, and unzip.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLE_RATE as SR, loudness, pass } from '../mixer.mjs';
import { PLAYERS } from './orchestra.mjs';
import { Loop, around, bell, midi, readStereo, take } from './sampler.mjs';
import { BARS, EIGHTHS, EIGHTH_SECONDS, LAYERS } from './score.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SOURCES = process.argv[2] ?? join(ROOT, 'docs/tmp/audio-sources/music');
const PREVIEWS = process.argv[3];
const OUT = join(ROOT, 'public/assets/audio/music');
const AGENT = { 'User-Agent': 'Mozilla/5.0 (compatible; generic-client/1.0)' };
const VSCO_COMMIT = '52ceb8232052f43e60090dbdccc6eff7d0252ac2';
const CHOIR = {
  B: '3f78e9b59018dc2ef45bb30d1b57cb68f22768d15e1f1c1a4f93d0b5e4b3002f',
  T: '72a8cbe9e7ee8e99a49ad0e771c70b4bcd0b7ac6f23cfd75bf8376c03257a26f',
};
/** What a loop repeats of itself at each end of its file (s), so that it never reaches the silence a decoder adds. */
const WRAP = 0.1;
/** Loudest 400 ms of each layer alone (LUFS). A light blow is at -20 and each bed of the storm at -40. */
const LEVELS = { base: -33, combat: -29 };
/** How each part grows: A, B and A again. */
const SHAPE = { base: [0.95, 1, 1], combat: [0.8, 0.85, 1] };
const HALL = { seconds: 2.7, damp: 0.42 };

async function download(url, file) {
  const answer = await fetch(url, { headers: AGENT });
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
}

/** Path and git hash of every recording of VSCO 2 CE at `VSCO_COMMIT`. */
async function vscoTree() {
  const file = join(SOURCES, 'vsco-tree.json');
  if (!existsSync(file)) await download(`https://api.github.com/repos/sgossner/VSCO-2-CE/git/trees/${VSCO_COMMIT}?recursive=1`, file);
  return new Map(JSON.parse(readFileSync(file, 'utf8')).tree.map(({ path, sha }) => [path, sha]));
}

async function fetchChoir() {
  for (const [part, sha256] of Object.entries(CHOIR)) {
    if (existsSync(join(SOURCES, 'choir/samples', part))) continue;
    const zip = join(SOURCES, `choir/${part}.zip`);
    if (!existsSync(zip)) await download(`https://github.com/thepok/epic-choir/releases/download/v1.0/epic-choir-v1.0-${part}.zip`, zip);
    if (createHash('sha256').update(readFileSync(zip)).digest('hex') !== sha256) throw new Error(`${zip} is not the original`);
    execFileSync('unzip', ['-qn', zip, '-d', join(SOURCES, 'choir')]);
  }
}

const tree = await vscoTree();
await fetchChoir();
const used = new Set();
const takes = new Map();

async function read(root, path) {
  const file = join(SOURCES, root, path);
  if (root === 'vsco') {
    if (!existsSync(file)) await download(`https://raw.githubusercontent.com/sgossner/VSCO-2-CE/${VSCO_COMMIT}/${path.split('/').map(encodeURIComponent).join('/')}`, file);
    const bytes = readFileSync(file);
    const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    if (sha !== tree.get(path)) throw new Error(`${file} is not the original`);
  }
  used.add(`${root}/${path}`);
  return readStereo(readFileSync(file));
}

/** Every file a player has, by dynamic, with the note of its name. */
const shelves = new Map(Object.entries(PLAYERS).map(([name, player]) => {
  const { root, folder, files, dynamics, octave, drums, notes, takes: chosen } = player;
  if (chosen) return [name, chosen.map((list) => list.map((file) => ({ file })))];
  const all = root === 'vsco'
    ? [...tree.keys()].filter((path) => path.startsWith(`${folder}/`) && !path.slice(folder.length + 1).includes('/')).map((path) => path.slice(folder.length + 1))
    : readdirSync(join(SOURCES, root, folder)).filter((file) => new RegExp(files).test(file));
  const noteOf = (file) => {
    if (drums) return notes[Number(file.match(/^Timpani(\d)/)?.[1]) - 1];
    const found = file.match(player.name)?.[1];
    return found && midi(found) + 12 * octave;
  };
  return [name, dynamics.map((mark) => all.filter((file) => file.endsWith('.wav') && file.includes(mark)).toSorted().map((file) => ({ file, note: noteOf(file) })).filter(({ note }) => note !== undefined))];
}));

const turns = new Map();
/** The take that `name` plays for `note` at `level`: the nearest pitch, in turns if there are several. */
async function pick(name, note, level) {
  const player = PLAYERS[name];
  const shelf = shelves.get(name);
  for (let tries = 0; tries < 6; tries += 1) {
    const list = shelf[Math.min(shelf.length - 1, Math.floor(level * shelf.length))];
    const nearest = note === null ? list : list.filter((t) => Math.abs(t.note - note) === Math.min(...list.map((o) => Math.abs(o.note - note))));
    const turn = turns.get(name) ?? 0;
    turns.set(name, turn + 1);
    const chosen = nearest[turn % nearest.length];
    const key = `${name}/${chosen.file}`;
    if (!takes.has(key)) {
      const pitched = chosen.note !== undefined && !player.drums;
      const sustained = player.sustained ?? !(player.short || player.takes || player.drums);
      takes.set(key, take(await read(player.root, `${player.folder}/${chosen.file}`), chosen.note ?? 0, { sustained, pitched }));
    }
    const sound = takes.get(key);
    // one that is half a semitone away from its name, or too short to hold, is not played
    if (chosen.note === undefined || (Math.abs(sound.note - chosen.note) < 0.4 && (player.short || player.drums || sound.end - sound.start > SR * 1.6))) return sound;
    shelf.forEach((l) => l.includes(chosen) && l.splice(l.indexOf(chosen), 1));
  }
  throw new Error(`${name} has nothing for ${note}`);
}

const length = Math.round(BARS * EIGHTHS * EIGHTH_SECONDS * SR);
/** Players are not a machine: a few ms and tenths of dB, always the same ones. */
function* chance(seed) {
  let x = seed;
  while (true) {
    x = (x * 1103515245 + 12345) % 2147483648;
    yield (x / 2147483648) * 2 - 1;
  }
}

async function perform(layer) {
  const events = [];
  LAYERS[layer]((...event) => events.push(event));
  const loop = new Loop(length);
  const human = chance(layer.length * 977);
  for (const [name, bar, eighth, eighths, written, level, options = {}] of events) {
    const player = PLAYERS[name];
    let note = written === null ? null : midi(written) + (options.up ?? 0);
    if (player.drums) while (note < 40) note += 12;
    const sound = await pick(name, note, Math.min(0.99, level));
    const semitones = (player.down ?? 0) + (note === null ? 0 : note - sound.note);
    let at = (bar * EIGHTHS + eighth) * EIGHTH_SECONDS * SR;
    if (options.endsAt) at -= (3.8 * SR - sound.start) / 2 ** (semitones / 12);
    else at += human.next().value * SR * 0.006;
    const { up, endsAt, ...shape } = options;
    loop.play(sound, {
      at, semitones, ...shape,
      length: eighths === 0 ? Infinity : eighths * EIGHTH_SECONDS * SR,
      ...(player.short ? { release: 0.12 } : {}),
      gain: SHAPE[layer][Math.floor(bar / 8)] * 0.3 * 10 ** ((player.level + human.next().value * 0.7) / 20) * level ** 1.4,
      pan: player.pan, send: player.hall,
    });
  }
  console.log(`${layer}: ${events.length} notes`);
  const channels = loop.render(HALL).map((x) => around(x, (y) => {
    // room for the blows: no rumble under the drums, and a hollow where steel and voices cut through
    const z = bell(bell(pass(y, 'highpass', 34, 0.7), 2900, -4, 0.6), 320, -2, 0.8);
    return z.map((v) => Math.tanh(v));
  }));
  const gain = 10 ** ((LEVELS[layer] - loudness(channels)) / 20);
  return channels.map((x) => x.map((v) => v * gain));
}

function pcm([left, right], gain = 1) {
  const bytes = Buffer.alloc(left.length * 4);
  for (let i = 0; i < left.length; i += 1) {
    bytes.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(left[i] * gain * 32767))), i * 4);
    bytes.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(right[i] * gain * 32767))), i * 4 + 2);
  }
  return bytes;
}
const ffmpeg = (input, args) => execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', String(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', ...args], { input });

const layers = {};
mkdirSync(OUT, { recursive: true });
for (const layer of Object.keys(LAYERS)) {
  layers[layer] = await perform(layer);
  const wrap = Math.round(WRAP * SR);
  // quiet on purpose: the file is louder than it sounds, so that the compression has something to hold on to
  const file = layers[layer].map((x) => Float32Array.from({ length: length + 2 * wrap }, (_, i) => x[(i - wrap + length) % length]));
  ffmpeg(pcm(file, 4), ['-c:a', 'libmp3lame', '-q:a', '5', '-compression_level', '0', '-id3v2_version', '0', join(OUT, `${layer}.mp3`)]);
}
const both = layers.base.map((x, c) => x.map((v, i) => v + layers.combat[c][i]));
const peak = (channels) => Math.max(...channels.map((x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
console.log(`peaks: base ${peak(layers.base).toFixed(3)}, combat ${peak(layers.combat).toFixed(3)}, both ${peak(both).toFixed(3)}; both at ${loudness(both).toFixed(1)} LUFS`);
if (PREVIEWS) {
  mkdirSync(PREVIEWS, { recursive: true });
  for (const [name, channels] of [['base', layers.base], ['both', both]]) ffmpeg(pcm(channels), [join(PREVIEWS, `${name}.wav`)]);
}

writeFileSync(join(ROOT, 'src/audio/musicTracks.ts'), `// Generated by scripts/audio/music/build.mjs: do not edit by hand.

/** Where the loop starts in each file, and how long it is (s). Both layers are the same, so they stay together. */
export const MUSIC_LOOP = { start: ${WRAP}, seconds: ${length / SR} } as const;
/** The files are this many times louder than they have to sound. */
export const MUSIC_FILE_GAIN = 4;
`);
writeFileSync(join(OUT, 'FUENTES.txt'), `FUENTES Y LICENCIAS DE LA MÚSICA (base.mp3 y combat.mp3)

La pieza es original de este juego: su partitura está en scripts/audio/music/score.mjs. La tocan grabaciones de instrumentos y voces
reales (${used.size} tomas); no hay osciladores ni audio de ningún juego ni de ninguna otra obra.

- Orquesta: VSCO 2 Community Edition, de Versilian Studios. CC0 1.0 (dominio público).
  https://github.com/sgossner/VSCO-2-CE · https://creativecommons.org/publicdomain/zero/1.0/
- Coro: epic-choir v1.0. CC BY 4.0, que obliga a este crédito:
  Choir samples derived from VocalSet (Wilkins, Seetharaman, Wahl, Pardo 2018), CC BY 4.0,
  https://doi.org/10.5281/zenodo.1442513 · https://github.com/thepok/epic-choir · https://creativecommons.org/licenses/by/4.0/
  Cambios: voces elegidas, afinadas, recortadas y mezcladas con la orquesta.
`);
console.log(['base', 'combat'].map((name) => `${name}.mp3 ${(statSync(join(OUT, `${name}.mp3`)).size / 1e6).toFixed(2)} MB`).join(', '), `${used.size} recordings`);
