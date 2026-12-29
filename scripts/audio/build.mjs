#!/usr/bin/env node
// Builds the recorded sounds of the game: public/assets/audio/blows/<sound>.mp3 for the blows and world/<sound>.mp3 for the
// rest (every take of a sound in one file), the table src/audio/recordings.ts that says where each take is, and the list of sources and licences.
//
// Usage: node scripts/audio/build.mjs [folder with the original recordings]
// The folder (default docs/tmp/audio-sources, ignored by git) holds <collection>/<file>. What is missing is downloaded from
// archive.org without an account, about 800 MB, and every original is checked by its SHA-1. Needs ffmpeg with libmp3lame.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLE_RATE as SR, createMixer, readMono } from './mixer.mjs';
import { SOUNDS } from './recipes.mjs';
import { BANKS, RECORDINGS } from './sources.mjs';
import { WORLD_SOUNDS } from './worldRecipes.mjs';
import { WORLD_BANKS, WORLD_FREE, WORLD_RECORDINGS } from './worldSources.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SOURCES = process.argv[2] ?? join(ROOT, 'docs/tmp/audio-sources');
const AUDIO = join(ROOT, 'public/assets/audio');
const ORIGINALS = { ...RECORDINGS, ...WORLD_RECORDINGS };
/** Silence before each take and after it (s): a compressed file smears a little around a blow. */
const LEAD = 0.04;
const GAP = 0.06;
/** What a loop repeats of itself at each end of its file (s), so that it never reaches the silence a decoder adds. */
const WRAP = 0.1;
/** Quality of the variable bit rate, from 0 (best) to 9: the ring of steel is what a compressed file damages first, and the air, the last. */
const quality = (name) => (name.endsWith('-steel') ? 1 : name.startsWith('swing-') || name === 'harpoonChain' ? 5 : 4);
/** Of the other sounds: the beds go on under everything, and the low rolls have nothing up there to lose. */
const worldQuality = ({ name, loop }) => (loop || name.toLowerCase().includes('thunder') ? 6 : 5);
const FULL = 32767;

const fileOf = ({ collection, path }) => join(SOURCES, collection, basename(path));

async function fetchMissing() {
  for (const [id, recording] of Object.entries(ORIGINALS)) {
    const file = fileOf(recording);
    if (!existsSync(file)) {
      const url = `https://archive.org/download/${recording.collection}/${recording.path.split('/').map(encodeURIComponent).join('/')}`;
      console.log(`downloading ${id}`);
      const answer = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; generic-client/1.0)' } });
      if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
      mkdirSync(join(SOURCES, recording.collection), { recursive: true });
      writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
    }
    const sha1 = createHash('sha1').update(readFileSync(file)).digest('hex');
    if (sha1 !== recording.sha1) throw new Error(`${file} is not the original: ${sha1}`);
  }
}

const peakOf = (channels) => channels.reduce((most, x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), most), 0);
const round = (value, digits) => Number(value.toFixed(digits));

/** All the takes of a sound in a row, and the place of each one. */
function strip(takes) {
  const lead = Math.round(LEAD * SR);
  const gap = Math.round(GAP * SR);
  const channels = [0, 1].map(() => new Float32Array(takes.reduce((n, take) => n + lead + take[0].length + gap, 0)));
  const starts = [];
  let at = 0;
  for (const take of takes) {
    starts.push((at + lead) / SR);
    take.forEach((x, c) => channels[c].set(x, at + lead));
    at += lead + take[0].length + gap;
  }
  return { channels, starts };
}

function encode(folder, name, quality, [left, right]) {
  const pcm = Buffer.alloc(left.length * 4);
  for (let i = 0; i < left.length; i += 1) {
    pcm.writeInt16LE(Math.round(left[i] * FULL), i * 4);
    pcm.writeInt16LE(Math.round(right[i] * FULL), i * 4 + 2);
  }
  execFileSync(
    process.env.FFMPEG ?? 'ffmpeg',
    ['-v', 'error', '-y', '-f', 's16le', '-ar', String(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1',
      // the game places these on their side by itself; in one channel they take half the memory of a phone
      ...(folder === 'world' ? ['-ac', '1'] : []),
      '-c:a', 'libmp3lame', '-q:a', String(quality), '-compression_level', '0', '-id3v2_version', '0', join(AUDIO, folder, `${name}.mp3`)],
    { input: pcm },
  );
}

/** Both channels with the same: what one channel will hold. */
const middle = ([left, right]) => {
  const both = left.map((v, i) => (v + right[i]) / 2);
  return [both, both];
};

/** Makes the files of one folder and returns their rows of the table. */
function build(folder, sounds, qualityOf) {
  rmSync(join(AUDIO, folder), { recursive: true, force: true });
  mkdirSync(join(AUDIO, folder), { recursive: true });
  return sounds.map((sound) => {
    const { name, drive, takes, loop, fade } = sound;
    if (loop) {
      const channels = middle(mixer.loop(loop, drive, fade));
      const wrap = Math.round(WRAP * SR);
      encode(folder, name, qualityOf(sound), channels.map((x) => Float32Array.from({ length: x.length + 2 * wrap }, (_, i) => x[(i - wrap + x.length) % x.length])));
      return `  ${name}: { starts: [${WRAP}], seconds: ${channels[0].length / SR}, peaks: [${round(peakOf(channels), 3)}], onset: 0, loop: true },`;
    }
    const mixed = takes.map((recipe) => mixer.mix(recipe, drive)).map((take) => (folder === 'world' ? middle(take) : take));
    const { channels, starts } = strip(mixed);
    encode(folder, name, qualityOf(sound), channels);
    const loudest = peakOf(channels);
    const onset = channels[0].findIndex((_, i) => Math.max(Math.abs(channels[0][i]), Math.abs(channels[1][i])) >= loudest * 0.1) / SR;
    const key = folder === 'blows' ? `'${name}'` : name;
    return `  ${key}: { starts: [${starts.map((s) => round(s, 4)).join(', ')}], seconds: ${mixed[0][0].length / SR}, `
      + `peaks: [${mixed.map((take) => round(peakOf(take), 3)).join(', ')}], onset: ${round(onset, 5)} },`;
  });
}

await fetchMissing();
const mixer = createMixer({ ...BANKS, ...WORLD_BANKS }, (id) => readMono(fileOf(ORIGINALS[id])), WORLD_FREE);
const blows = build('blows', SOUNDS, ({ name }) => quality(name));
const world = build('world', WORLD_SOUNDS, worldQuality);

writeFileSync(join(ROOT, 'src/audio/recordings.ts'), `// Generated by scripts/audio/build.mjs: do not edit by hand.
import type { BlowSound, SwingSound } from './blowSound';
import type { WorldSound } from './worldSound';

export interface Recording {
  /** Second at which each take starts in the file. */
  readonly starts: readonly number[];
  /** Length of a take. */
  readonly seconds: number;
  /** Highest sample of each take, from 0 to 1. */
  readonly peaks: readonly number[];
  /** Second at which the file first reaches a tenth of its highest sample, to cancel the delay each decoder adds. */
  readonly onset: number;
  /** Whether it starts again where it ends. */
  readonly loop?: true;
}

/** The blows: \`public/assets/audio/blows/<sound>.mp3\`. */
export const BLOW_RECORDINGS: Readonly<Partial<Record<BlowSound | SwingSound, Recording>>> = {
${blows.join('\n')}
};

/** Everything else: \`public/assets/audio/world/<sound>.mp3\`. */
export const WORLD_RECORDINGS: Readonly<Record<WorldSound, Recording>> = {
${world.join('\n')}
};

export const RECORDINGS: Readonly<Partial<Record<BlowSound | SwingSound | WorldSound, Recording>>> = { ...BLOW_RECORDINGS, ...WORLD_RECORDINGS };
`);

const unused = Object.keys(ORIGINALS).filter((id) => !mixer.used.has(id));
if (unused.length > 0) throw new Error(`recordings nobody uses, take them out of the sources: ${unused}`);
const credits = Object.values(ORIGINALS)
  .toSorted((a, b) => (a.collection + a.path < b.collection + b.path ? -1 : 1))
  .map(({ collection, path, author }) => `- ${basename(path)}\n  ${author}. https://archive.org/details/${collection}`);
writeFileSync(join(AUDIO, 'FUENTES.txt'), `FUENTES Y LICENCIAS DE LOS SONIDOS GRABADOS (blows/*.mp3 y world/*.mp3)

Todos los sonidos salen de grabaciones reales, recortadas, afinadas y mezcladas por scripts/audio/build.mjs. No hay osciladores, ruido
generado ni audio de ningún juego.

Las ${credits.length} grabaciones usadas son CC0 1.0 (dominio público): https://creativecommons.org/publicdomain/zero/1.0/
Permite usarlas, modificarlas y publicarlas, también en un juego comercial, sin obligación de dar crédito.
La licencia es la que declara la ficha de cada colección en Internet Archive. Las de USC Cinema / Sunset Editorial las subió una
cuenta de Internet Archive; no se comprobó por otra vía la cesión de derechos.

${credits.join('\n')}
`);

const bytes = ['blows', 'world'].map((folder) => readdirSync(join(AUDIO, folder)).reduce((sum, file) => sum + statSync(join(AUDIO, folder, file)).size, 0));
console.log(`${blows.length} blows (${(bytes[0] / 1e6).toFixed(2)} MB) and ${world.length} other sounds (${(bytes[1] / 1e6).toFixed(2)} MB), ${mixer.used.size} recordings`);
