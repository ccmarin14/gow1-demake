// Measures Kratos' blows in the simulation: which presses are lost and how long each one waits.
// Usage: node --experimental-transform-types --no-warnings --import ./scripts/test/register.mjs scripts/verify/attack-lab.mjs [srcRoot]
// `srcRoot` (default: this repository) lets the same measure run on another checkout, to compare before and after.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const load = (file) => import(pathToFileURL(`${root}/src/${file}.ts`).href);
const { World } = await load('sim/world');
const { STRIKES, strikeLength } = await load('sim/strike');

const KEY = { L: 'light-attack', H: 'heavy-attack', G: 'grab', J: 'jump', D: 'dodge', Q: 'guard', M: 'magic' };

export function arena({ dx = 230, facing = 1, hp = 9999 } = {}) {
  const world = new World();
  world.loadScenario('legionnaire');
  const kratos = world.peekEntity('player');
  const enemy = world.peekEntity('legionnaire-1');
  for (const other of world.peekTargets()) if (other.id !== enemy.id) other.x = facing > 0 ? 20 : 460;
  kratos.x = 240;
  kratos.facing = facing;
  Object.assign(enemy, { x: 240 + dx * facing, y: kratos.y, hp });
  return { world, kratos, enemy };
}
const strike = (world) => world.peekStrike();

/** Steps the presses that lead to each move; `null` means still going, true once it runs. */
const GROUND = {
  square1: 'L', square2: 'LL', square3: 'LLL', square4: 'LLLL', square5: 'LLLLL', square6: 'LLLLLL', triangle: 'H', plume: 'LLH', spirit: 'LLLLLH',
};
function reach(game, id) {
  const { world, kratos } = game;
  if (id === 'launcher') { for (let i = 0; i < 40 && strike(world)?.id !== 'launcher'; i += 1) world.step([KEY.H]); return; }
  if (id === 'ascension') { for (let i = 0; i < 90 && strike(world)?.id !== 'ascension'; i += 1) world.step([KEY.H]); return; }
  const air = { air1: 'L', air2: 'LL', air3: 'LLL', airTriangle: 'H' }[id];
  let presses = GROUND[id] ?? air;
  if (air) {
    world.step([KEY.J]);
    for (let i = 0; i < 14; i += 1) world.step([]);
  }
  for (let n = 0; n < 300 && strike(world)?.id !== id; n += 1) {
    const now = strike(world);
    const press = presses && (n === 0 || (now && !now.queued && n % 2 === 0));
    world.step(press ? [KEY[presses[0]]] : []);
    if (press) presses = presses.slice(1);
  }
  if (strike(world)?.id !== id) throw new Error(`never reached ${id}`);
}

function came(button, before, game) {
  const { world, kratos } = game;
  const now = strike(world);
  if (button === 'L' || button === 'H') return Boolean(now && now !== before && (now.id !== before?.id || now.tick < before.tick));
  if (button === 'G') return kratos.grabPhase !== 'none' || now?.id === 'harpoon';
  if (button === 'J') return kratos.vy < -200 && !kratos.grounded && !now;
  if (button === 'D') return kratos.rollPhase !== 'none';
  if (button === 'Q') return kratos.guardPhase !== 'none';
  return kratos.magicPhase !== 'none';
}

/** Presses `button` for `hold` ticks on tick `at` of the state `setup` leaves; ticks until it comes out, or -1. */
function wait(setup, at, button, hold = 3, limit = 60) {
  const game = arena();
  setup(game);
  for (let i = 0; i < at; i += 1) game.world.step([]);
  for (let i = 0; i < limit; i += 1) {
    const now = strike(game.world);
    const before = now ? { id: now.id, tick: now.tick } : null;
    game.world.step(i < hold ? [KEY[button]] : []);
    if (came(button, before, game)) return `${i}${button === 'L' || button === 'H' ? `:${strike(game.world).id}` : ''}`;
  }
  return -1;
}

function ranges(values) {
  const out = [];
  values.forEach((v, i) => {
    const text = v === -1 ? 'LOST' : String(v).includes(':') ? v.split(':')[1] : 'ok';
    const delay = v === -1 ? 0 : Number.parseInt(v, 10);
    const last = out[out.length - 1];
    if (last && last.text === text) { last.to = i; last.max = Math.max(last.max, delay); } else out.push({ text, from: i, to: i, max: delay });
  });
  return out.map((r) => `${r.from}-${r.to} ${r.text}${r.text === 'LOST' ? '' : ` (wait<=${r.max})`}`).join(' | ');
}

if (process.argv[1].endsWith('attack-lab.mjs')) {
  const moves = [...Object.keys(GROUND), 'launcher', 'ascension', 'air1', 'air2', 'air3', 'airTriangle'];
  for (const id of moves) {
    const game = arena();
    reach(game, id);
    let ticks = 0;
    while (strike(game.world)?.id === id) { game.world.step([]); ticks += 1; }
    console.log(`\n${id}: ${ticks} ticks (table ${strikeLength(STRIKES[id])})`);
    for (const button of Object.keys(KEY)) {
      const values = [];
      for (let at = 0; at < ticks; at += 1) values.push(wait((g) => reach(g, id), at, button));
      console.log(`  ${button}: ${ranges(values)}`);
    }
  }
  const states = {
    roll: [(g) => g.world.step([KEY.D]), 22],
    'guard (held 12, released)': [(g) => { for (let i = 0; i < 12; i += 1) g.world.step([KEY.Q]); }, 8],
    'air (jump, no blow)': [(g) => g.world.step([KEY.J]), 40],
    'after hurt': [(g) => { g.kratos.hitstunTicks = 14; }, 18],
  };
  for (const [name, [setup, ticks]] of Object.entries(states)) {
    console.log(`\n${name}`);
    for (const button of Object.keys(KEY)) {
      const values = [];
      for (let at = 0; at < ticks; at += 1) values.push(wait(setup, at, button));
      console.log(`  ${button}: ${ranges(values)}`);
    }
  }
}
