// Chain matrix of Kratos' movements in the simulation: from each move and moment, which button comes out, after how many ticks, or if it is lost.
// Usage: node --experimental-transform-types --no-warnings --import ./scripts/test/register.mjs scripts/verify/move-lab.mjs [srcRoot]
// A number is the ticks the press waited; `-` means it never came out in 90 ticks. The guard is held; the rest are one-tick taps.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const load = (file) => import(pathToFileURL(`${root}/src/${file}.ts`).href);
const { World } = await load('sim/world');

const BUTTONS = {
  square: 'light-attack', triangle: 'heavy-attack', circle: 'grab', jump: 'jump', roll: 'dodge-right', guard: 'guard', R1: 'counter', magic: 'magic',
};
const LIMIT = 90;

function arena() {
  const world = new World();
  world.loadScenario('legionnaire');
  for (const other of world.peekTargets()) Object.assign(other, { x: 20, hp: 9999 });
  const kratos = world.peekEntity('player');
  Object.assign(kratos, { x: 200, facing: 1, mp: 100 });
  return { world, kratos };
}
const times = (n, ...actions) => Array.from({ length: n }, () => actions);
const RUN = times(20, 'move-right');
/** What Kratos has been doing when the button is pressed. */
const FROM = {
  'idle': times(3),
  'walk': times(20, 'move-right', 'walk'),
  'run': RUN,
  'turn': [...RUN, ['move-left']],
  'jump rising': [['jump'], ...times(6)],
  'jump top': [['jump'], ...times(17)],
  'jump falling': [['jump'], ...times(26)],
  'just before landing': [['jump'], ...times(31)],
  'double jump': [['jump'], ...times(12), ['jump'], ...times(6)],
  'landing': [['jump'], ...times(36)],
  'roll start': [['dodge-right'], []],
  'roll middle': [['dodge-right'], ...times(9)],
  'roll end': [['dodge-right'], ...times(17)],
  'just out of a roll': [['dodge-right'], ...times(20)],
  'guard raising': times(1, 'guard'),
  'guard held': times(20, 'guard'),
  'guard lowering': [...times(20, 'guard'), [], []],
  'square 1': [['light-attack'], ...times(4)],
  'triangle': [['heavy-attack'], ...times(4)],
  'air square': [['jump'], ...times(8), ['light-attack'], ...times(3)],
  'air triangle': [['jump'], ...times(8), ['heavy-attack'], ...times(3)],
  'grab whiff': [['grab'], ...times(6)],
  'R1 window': [['counter'], ...times(3)],
  'R1 failed': [['counter'], ...times(14)],
  'magic': [['magic'], ...times(20)],
};

function came(button, world, kratos, before) {
  const strike = world.peekStrike();
  if (button === 'square' || button === 'triangle') return Boolean(strike && (strike.id !== before.strike || strike.tick < before.tick));
  if (button === 'circle') return kratos.grabPhase !== 'none' && (before.grab === 'none' || kratos.grabTicks < before.grabTicks);
  if (button === 'jump') return kratos.jumpsUsed > before.jumps && !strike;
  if (button === 'roll') return kratos.rollPhase !== 'none' && (before.roll === 'none' || kratos.rollTicks < before.rollTicks);
  if (button === 'guard') return kratos.guardPhase === 'startup' || kratos.guardPhase === 'active';
  if (button === 'R1') return kratos.counterFrom !== undefined && before.counter === undefined;
  return kratos.magicPhase !== 'none' && before.magic === 'none';
}
const look = (world, k) => ({
  strike: world.peekStrike()?.id, tick: world.peekStrike()?.tick ?? 0, grab: k.grabPhase, grabTicks: k.grabTicks, jumps: k.jumpsUsed, roll: k.rollPhase,
  rollTicks: k.rollTicks, counter: k.counterFrom, magic: k.magicPhase,
});

const rows = {};
for (const [name, script] of Object.entries(FROM)) {
  rows[name] = {};
  for (const [button, action] of Object.entries(BUTTONS)) {
    const { world, kratos } = arena();
    for (const actions of script) world.step(actions);
    let answer = '-';
    for (let n = 0; n < LIMIT; n += 1) {
      const before = look(world, kratos);
      world.step(n === 0 || button === 'guard' ? [action] : []);
      if (came(button, world, kratos, before)) { answer = n; break; }
    }
    rows[name][button] = String(answer);
  }
}
const columns = Object.keys(BUTTONS);
console.log('from'.padEnd(22) + columns.map((c) => c.padStart(9)).join(''));
for (const [name, row] of Object.entries(rows)) console.log(name.padEnd(22) + columns.map((c) => row[c].padStart(9)).join(''));
