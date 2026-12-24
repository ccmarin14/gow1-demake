// Measures how the undead legionnaire presses Kratos, without a browser: bots play the simulation over many seeds.
// Usage: node --experimental-transform-types --no-warnings --import ./scripts/test/register.mjs scripts/verify/legionnaire-bots.mjs [seeds]
// env SRC=<folder with a `src/`>: measures another copy of the game (for example the version before a change); JSON=1 prints raw numbers;
// TUNE='{"standoffRange":60}': tries other numbers of CONFIG.enemy.legionnaire without editing them, ARCHER='{…}' of the archer;
// HORDES='[{"speed":60},{},…]': the same of `hordes`, horde by horde;
// ONLY=<text>: only the rows whose name holds it;
// LEVEL=1: instead of all that, `novice` (worse than `average` at everything), `average` and `good` play the whole level from its start, with its altar, orbs and archers, and there is
// a row for each block (`noIra`: the same without ever casting the magic).
// Bots: `still` (does nothing), `walker` (walks around), `pusher` (walks into the nearest soldier), `average` (late, distracted, makes
// mistakes) and `good`. The first three cannot die: they measure the pressure. The other two play until they win or die.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.env.SRC ?? '.');
const load = (path) => import(pathToFileURL(`${root}/src/${path}`).href);
const { CONFIG } = await load('config.ts');
const { World } = await load('sim/world.ts');
const { PLAYER_ID } = await load('sim/types.ts');
const AI = CONFIG.enemy.legionnaire;
if (process.env.HORDES) JSON.parse(process.env.HORDES).forEach((own, i) => Object.assign(AI.hordes[i], own));
Object.assign(AI, JSON.parse(process.env.TUNE ?? '{}'));
Object.assign(CONFIG.enemy.archer, JSON.parse(process.env.ARCHER ?? '{}'));
const SEEDS = Number(process.argv[2] ?? 40);
const MINUTE = 3600;

const LEVEL_LIVES = 4;

const RISING = ['windup', 'heavy_windup'];
const SWINGING = [...RISING, 'slash', 'heavy_slash'];
const STANDING = ['approach', 'guard', 'recover', ...SWINGING];

function random(seed) {
  let a = seed * 2654435761 >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const toward = (dx) => (dx >= 0 ? 'move-right' : 'move-left');

const FIGHTERS = {
  // reaction in ticks; `notice`: how often he sees the raised sword at all; `press`: ticks between two taps; `rest`: ticks he stops for
  // between combos; `lag`: how old is what he sees; `reach`: from how far he starts a combo (a new guess each time, some too far)
  novice: { reaction: [22, 38], notice: 0.45, press: [12, 26], rest: [35, 100], combo: [1, 4], answers: { guard: 0.4, roll: 0.25 }, parry: 0, lag: 20, reach: [30, 115] },
  average: { reaction: [17, 27], notice: 0.7, press: [9, 18], rest: [25, 70], combo: [2, 5], answers: { guard: 0.5, roll: 0.3 }, parry: 0, lag: 14, reach: [35, 100] },
  good: { reaction: [12, 18], notice: 0.95, press: [8, 13], rest: [10, 30], combo: [3, 6], answers: { guard: 0.5, roll: 0.35 }, parry: 0.5, lag: 9, reach: [35, 80] },
};

/**
 * A player who hits the nearest soldier and answers the raised swords he notices, late, once each. Against archers he guards or rolls
 * too, and jumps to the ones on a platform; with `ira` he casts the magic when three or more are around him.
 */
function fighter(skill, rnd, ira = false) {
  const between = ([a, b]) => Math.floor(a + rnd() * (b - a + 1));
  const seen = new Map();
  let act = null; // { until, actions(tick) }
  let nextTap = 0;
  let taps = between(skill.combo);
  let reach = between(skill.reach);
  const memory = [];
  return (world, me, foes, tick) => {
    for (const foe of foes) {
      if (foe.kind === 'archer') continue;
      const rising = RISING.includes(foe.aiState) && Math.abs(foe.x - me.x) < 60;
      if (!rising) { seen.delete(foe.id); continue; }
      if (!seen.has(foe.id)) seen.set(foe.id, rnd() < skill.notice ? tick + between(skill.reaction) : Infinity);
      if (tick < seen.get(foe.id) || (act && act.kind !== 'tap')) continue;
      seen.set(foe.id, Infinity);
      const dx = foe.x - me.x;
      const roll = rnd();
      const total = (foe.aiState === 'windup' ? AI.windupTicks : AI.heavyWindupTicks) + 2;
      const left = Math.max(0, total - foe.aiTicks);
      if (roll < skill.answers.guard) {
        // a good player sometimes waits for the last instant, to parry
        const wait = rnd() < skill.parry ? Math.max(0, left - 4 + Math.round((rnd() - 0.5) * 6)) : 0;
        const from = tick;
        act = { kind: 'guard', until: tick + left + 10, actions: (t) => (t - from < wait ? [] : t - from < wait + 2 ? [toward(dx), 'guard'] : ['guard']) };
      } else if (roll < skill.answers.guard + skill.answers.roll) {
        act = { kind: 'roll', until: tick + 22, actions: () => [toward(rnd() < 0.5 ? -dx : dx), 'dodge'] };
        const actions = act.actions();
        act.actions = () => actions;
      }
    }
    for (const foe of foes) {
      if (foe.kind !== 'archer') continue;
      if (!['aim', 'shoot'].includes(foe.aiState)) { seen.delete(foe.id); continue; }
      if (!seen.has(foe.id)) seen.set(foe.id, rnd() < skill.notice ? tick + between(skill.reaction) : Infinity);
      if (tick < seen.get(foe.id) || (act && act.kind !== 'tap')) continue;
      seen.set(foe.id, Infinity);
      const dx = foe.x - me.x;
      if (Math.abs(dx) < 50) continue; // he is on him: better hit
      const flight = (foe.aiState === 'aim' ? CONFIG.enemy.archer.aimTicks - foe.aiTicks : 0) + (Math.abs(dx) / CONFIG.enemy.archer.arrowSpeed) * 60;
      const roll = rnd();
      if (roll < skill.answers.guard) act = { kind: 'guard', until: tick + flight + 8, actions: () => (Math.sign(dx) === me.facing ? ['guard'] : [toward(dx)]) };
      else if (roll < skill.answers.guard + skill.answers.roll) act = { kind: 'roll', until: tick + flight + 8, actions: (t) => (t < tick + flight - 12 ? [toward(dx)] : [toward(dx), 'dodge']) };
    }
    if (ira && me.magicUnlocked !== false && me.mp >= CONFIG.player.magic.poseidonsRage.cost && me.grounded && !act) {
      const around = foes.filter((f) => f.aiState !== 'get_up' && Math.abs(f.x - me.x) < CONFIG.player.magic.poseidonsRage.radius - 10).length;
      // he does not think of it at once
      if (around >= 3 && rnd() < 0.05) act = { kind: 'magic', until: tick + 12, actions: () => ['magic'] };
    }
    if (act && tick >= act.until) act = null;
    if (act) return act.actions(tick);
    memory.push(foes.map(({ x, y, grounded }) => ({ x, y, grounded })));
    const old = memory.length > skill.lag ? memory.shift() : [];
    const near = old.sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
    if (near === undefined || tick < nextTap) return [];
    const dx = near.x - me.x;
    if (near.grounded && me.grounded && near.y < me.y - 20 && Math.abs(dx) < 60) {
      // up to him, hitting on the way
      act = { kind: 'jump', until: tick + 40, actions: (t) => [toward(dx), ...(t < tick + 14 ? ['jump'] : t % 12 < 3 ? ['light-attack'] : [])] };
      return act.actions(tick);
    }
    if (me.grounded && me.y < near.y - 20) {
      // down from the platform, over the nearest edge that the block leaves free
      const { x1, x2 } = CONFIG.map.level1.platforms.find((p) => p.yTop === me.y && me.x >= p.x1 && me.x <= p.x2) ?? { x1: 0, x2: 0 };
      const { minX, maxX } = world.peekArena() ?? { minX: 0, maxX: 1440 };
      return [x2 >= maxX || (x1 > minX && me.x - x1 < x2 - me.x) ? 'move-left' : 'move-right'];
    }
    if (Math.abs(dx) > reach || Math.sign(dx) !== me.facing) return [toward(dx)];
    taps -= 1;
    nextTap = tick + between(skill.press) + (taps <= 0 ? between(skill.rest) : 0);
    if (taps <= 0) { taps = between(skill.combo); reach = between(skill.reach); }
    const kind = rnd();
    const button = kind < 0.82 ? 'light-attack' : kind < 0.95 ? 'heavy-attack' : 'grab';
    act = { kind: 'tap', until: tick + 3, actions: () => [button] };
    return [button];
  };
}

const BOTS = {
  still: () => () => [],
  walker: (rnd) => {
    let until = 0; let dir = 0;
    return (world, me, foes, tick) => {
      if (tick >= until) { until = tick + 20 + Math.floor(rnd() * 100); dir = [-1, 0, 1][Math.floor(rnd() * 3)]; }
      return dir === 0 ? [] : [toward(dir)];
    };
  },
  pusher: () => (world, me, foes) => {
    const near = [...foes].sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
    return near ? [toward(near.x - me.x)] : [];
  },
  average: (rnd) => fighter(FIGHTERS.average, rnd),
  good: (rnd) => fighter(FIGHTERS.good, rnd),
};

/** `count` soldiers on the flat deck, on both sides, a little out of step. */
function crowd(count, rnd) {
  const world = new World();
  world.loadScenario('legionnaire');
  const me = world.peekEntity(PLAYER_ID);
  me.x = 240;
  const first = world.peekTargets()[0];
  const foes = [first];
  for (let i = 1; i < count; i += 1) foes.push(world.spawnEnemy('legionnaire', 240));
  foes.forEach((foe, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    foe.x = 240 + side * (100 + Math.floor(i / 2) * 34 + Math.floor(rnd() * 20));
    foe.facing = -side;
    foe.alertRange = 480;
  });
  return { world, over: () => foes.every((f) => f.isDead) };
}

function block(index) {
  const world = new World();
  world.loadScenario('level1');
  const fighting = () => (world.peekWave()?.phase ?? 'complete') !== 'complete';
  const go = () => { for (let i = 0; i < 900 && !fighting(); i += 1) world.step(['move-right']); };
  go();
  for (let done = 0; done < index; done += 1) {
    while (fighting()) {
      for (const t of world.peekTargets()) if (t.aiState !== 'death') Object.assign(t, { hp: 0, isDead: true, aiState: 'death', aiTicks: 0 });
      world.step([]);
    }
    go();
  }
  world.peekEntity(PLAYER_ID).hp = CONFIG.player.damage.maxHp;
  return { world, over: () => !fighting() };
}

function play({ world, over }, bot, immortal, limit, sums) {
  const me = world.peekEntity(PLAYER_ID);
  const past = new Map();
  let lastStart = null;
  let hp = me.hp;
  let tick = 0;
  let lost = 0;
  for (; tick < limit && !me.isDead && !(over() && !immortal); tick += 1) {
    const foes = world.peekTargets().filter((t) => t.kind === 'legionnaire' && !t.isDead && t.aiState !== 'spawning');
    world.step(bot(world, me, foes, tick));
    if (foes.length === 0) { lastStart = null; hp = me.hp; continue; }
    sums.ticks += 1;
    sums.foeTicks += foes.length;
    if (me.hp < hp) {
      sums.hits += 1;
      lost += hp - me.hp;
      const hitter = foes.find((f) => f.attackHits.includes(PLAYER_ID) && ['slash', 'heavy_slash'].includes(f.aiState));
      const own = hitter && past.get(hitter.id);
      if (own) { sums.freeTell.push(own.free); if (own.free < 12) sums.unfair += 1; }
    }
    if (immortal) me.hp = CONFIG.player.damage.maxHp;
    hp = me.hp;
    const swinging = foes.filter((f) => SWINGING.includes(f.aiState));
    sums.coming += swinging.length > 0;
    sums.most = Math.max(sums.most, swinging.length);
    for (const foe of foes) {
      const now = past.get(foe.id) ?? { state: foe.aiState, facing: foe.facing, flips: [], dir: 0, since: tick, side: Math.sign(foe.x - me.x), free: 0, start: 0 };
      const { state } = now;
      const rising = RISING.includes(foe.aiState);
      if (rising && !RISING.includes(state)) {
        sums.starts += 1;
        now.free = 0;
        if (lastStart !== null) sums.gaps.push(tick - lastStart);
        lastStart = tick;
        const scroll = world.cameraScrollX;
        if (foe.x < scroll || foe.x > scroll + 480) sums.offscreen += 1;
      }
      if (rising && me.hitstunTicks === 0) now.free += 1;
      if (RISING.includes(state) && !rising && !['slash', 'heavy_slash'].includes(foe.aiState)) {
        const why = foe.aiState === 'guard' || foe.aiState === 'approach' ? 'contact' : 'hit';
        sums.cancelled[why] += 1;
      }
      // still, waiting
      if (foe.aiState === 'guard' && Math.abs(foe.vx) < 1) sums.wait.push(Math.abs(foe.x - me.x));
      // walking towards Kratos on the still picture of the guard
      if (foe.aiState === 'guard' && foe.vx * foe.facing >= 10) sums.slide += 1;
      const dir = ['guard', 'approach'].includes(foe.aiState) ? Math.sign(Math.round(foe.vx)) : 0;
      const flip = (dir !== 0 && now.dir !== 0 && dir !== now.dir) || foe.facing !== now.facing;
      const toggled = foe.aiState !== state && ['guard', 'approach'].includes(foe.aiState) && ['guard', 'approach'].includes(state);
      if (flip || toggled) {
        if (now.flips.length > 0 && tick - now.flips.at(-1) <= 10) sums.jitter += 1;
        now.flips = [tick];
        now.dir = 0; // setting off after a change of state is part of it, not a second one
      }
      if (dir !== 0) now.dir = dir;
      now.facing = foe.facing;
      now.state = foe.aiState;
      past.set(foe.id, now);
    }
    const standing = foes.filter((f) => STANDING.includes(f.aiState) && f.grounded);
    for (let i = 0; i < standing.length; i += 1) for (let j = i + 1; j < standing.length; j += 1) {
      sums.pairs += 1;
      if (Math.abs(standing[i].x - standing[j].x) < 14 && Math.abs(standing[i].y - standing[j].y) <= 32) sums.overlap += 1;
    }
  }
  sums.runs += 1;
  sums.lost.push(lost);
  sums.dead += me.isDead ? 1 : 0;
  if (!me.isDead && !immortal && over()) sums.clear.push(tick / 60);
}

const mean = (list) => (list.length === 0 ? NaN : list.reduce((a, b) => a + b, 0) / list.length);
const quantile = (list, q) => (list.length === 0 ? NaN : [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))]);
const round = (value, digits = 1) => (Number.isNaN(value) ? null : Number(value.toFixed(digits)));

function measure(name, botName, setup, immortal, limit) {
  const sums = { ticks: 0, foeTicks: 0, hits: 0, unfair: 0, freeTell: [], coming: 0, most: 0, starts: 0, gaps: [], offscreen: 0, cancelled: { contact: 0, hit: 0 },
    wait: [], slide: 0, jitter: 0, overlap: 0, pairs: 0, runs: 0, lost: [], dead: 0, clear: [] };
  const seeds = immortal ? Math.ceil(SEEDS / 4) : SEEDS;
  for (let seed = 1; seed <= seeds; seed += 1) {
    const rnd = random(seed);
    play(setup(rnd), BOTS[botName](rnd), immortal, limit, sums);
  }
  return {
    name,
    gapS: round(mean(sums.gaps) / 60, 2),
    gapP90S: round(quantile(sums.gaps, 0.9) / 60, 2),
    coming: round((100 * sums.coming) / sums.ticks, 0),
    perMinFoe: round((MINUTE * sums.starts) / sums.foeTicks),
    hitsMin: round((MINUTE * sums.hits) / sums.ticks),
    wait: round(quantile(sums.wait, 0.5), 0),
    lost: round(mean(sums.lost), 0),
    deadPct: round((100 * sums.dead) / sums.runs, 0),
    clearS: round(mean(sums.clear), 0),
    cutContact: round((100 * sums.cancelled.contact) / sums.starts, 0),
    cutHit: round((100 * sums.cancelled.hit) / sums.starts, 0),
    unfairPct: round((100 * sums.unfair) / Math.max(1, sums.hits), 1),
    most: sums.most,
    offscreen: sums.offscreen,
    jitterMin: round((MINUTE * sums.jitter) / sums.foeTicks, 2),
    slidePct: round((100 * sums.slide) / sums.foeTicks, 1),
    overlapPct: sums.pairs === 0 ? 0 : round((100 * sums.overlap) / sums.pairs, 1),
  };
}

/**
 * One game of the level from its first step: he walks right when there is nobody, and comes back to the block when he dies.
 * Adds to `sums[block]` what happened from the moment it closes until it opens.
 */
function playLevel(rnd, skill, { ira }, sums) {
  const world = new World();
  world.loadScenario('level1');
  const bot = fighter(FIGHTERS[skill], rnd, ira);
  let lives = LEVEL_LIVES;
  let index = 0;
  let now = null;
  const fresh = () => ({ lost: 0, quiet: 0, longest: 0, far: 0, seen: 0, most: 0, ticks: 0, blows: 0, foeTicks: 0, waves: [0, 0, 0] });
  for (let tick = 0; tick < 12 * MINUTE; tick += 1) {
    const me = world.peekEntity(PLAYER_ID);
    if (world.getFlowState() === 'victory') { sums.won += 1; return; }
    if (me.isDead) {
      sums.blocks[index].died += 1;
      if (now?.first) sums.blocks[index].firstDied += 1;
      lives -= 1;
      if (lives === 0) return;
      world.respawnAtCheckpoint();
      now = null;
      continue;
    }
    const closed = world.peekArena()?.active === true;
    if (closed && !now) now = { ...fresh(), first: !sums.blocks[index].tries.has(sums.run) };
    if (closed) sums.blocks[index].tries.add(sums.run);
    if (!closed && now) {
      const block = sums.blocks[index];
      for (const key of ['lost', 'longest', 'far', 'seen', 'most', 'ticks', 'blows', 'foeTicks']) block[key].push(now[key]);
      if (now.first) block.firstLost.push(now.lost);
      block.left.push(me.hp);
      block.waves.push(now.waves);
      index += 1;
      now = null;
    }
    const foes = world.peekTargets().filter((t) => !t.isDead && t.aiState !== 'death');
    const hp = me.hp;
    const life = foes.reduce((sum, foe) => sum + foe.hp, 0);
    const raised = new Set(foes.filter((f) => RISING.includes(f.aiState)).map((f) => f.id));
    world.step(foes.length > 0 ? bot(world, me, foes, tick) : ['move-right']);
    if (!now) continue;
    // orbs heal: only what a blow takes counts
    if (me.hp < hp) now.lost += hp - me.hp;
    now.ticks += 1;
    const soldiers = foes.filter((f) => f.kind === 'legionnaire');
    now.foeTicks += soldiers.length;
    now.blows += soldiers.filter((f) => RISING.includes(f.aiState) && !raised.has(f.id)).length;
    now.waves[world.peekWave()?.waveIndex ?? 0] += 1;
    const scroll = world.cameraScrollX;
    const near = foes.filter((f) => Math.abs(f.x - me.x) < 120).length;
    const visible = foes.filter((f) => f.x >= scroll && f.x <= scroll + 480).length;
    now.far += near === 0;
    now.seen += visible;
    now.most = Math.max(now.most, visible);
    // quiet: nobody threatens him and nobody is being hurt
    const threat = foes.some((f) => SWINGING.includes(f.aiState) || f.aiState === 'aim' || f.aiState === 'shoot') || world.peekArrows().length > 0;
    const hurt = me.hp < hp || foes.reduce((sum, foe) => sum + foe.hp, 0) < life;
    now.quiet = threat || hurt ? 0 : now.quiet + 1;
    now.longest = Math.max(now.longest, now.quiet);
  }
  sums.stuck += 1;
}

function measureLevel(name, skill, options) {
  const block = () => ({ tries: new Set(), died: 0, firstDied: 0, lost: [], firstLost: [], longest: [], far: [], seen: [], most: [], ticks: [], blows: [], foeTicks: [], left: [], waves: [] });
  const sums = { run: 0, won: 0, stuck: 0, blocks: CONFIG.map.level1.blocks.map(block) };
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    sums.run = seed;
    playLevel(random(seed), skill, options, sums);
  }
  console.error(`${name}: ${sums.won} of ${SEEDS} finish with ${LEVEL_LIVES} lives, ${sums.stuck} stuck`);
  return sums.blocks.map((b, i) => ({
    name: `${name} ${i + 1}`,
    tries: b.tries.size,
    timeS: round(mean(b.ticks) / 60),
    timeP90S: round(quantile(b.ticks, 0.9) / 60),
    blowsMin: round((MINUTE * mean(b.blows)) / mean(b.ticks)),
    blowsMinFoe: round((MINUTE * mean(b.blows)) / mean(b.foeTicks)),
    lost: round(mean(b.firstLost), 0),
    leaves: round(mean(b.left), 0),
    deadPct: round((100 * b.firstDied) / b.tries.size, 0),
    deaths: b.died,
    quietS: round(mean(b.longest) / 60),
    quietP90S: round(quantile(b.longest, 0.9) / 60),
    onScreen: round(mean(b.seen.map((seen, k) => seen / b.ticks[k]))),
    most: Math.max(...b.most),
    nobodyNearPct: round(100 * mean(b.far.map((far, k) => far / b.ticks[k])), 0),
    wavesS: [0, 1, 2].map((w) => round(mean(b.waves.map((all) => all[w])) / 60, 0)).join('/'),
  }));
}

const rows = [];
const wanted = (name) => !process.env.ONLY || name.includes(process.env.ONLY);
if (process.env.LEVEL) {
  for (const skill of ['novice', 'average', 'good']) for (const [name, options] of [['', { ira: true }], [' noIra', {}]]) {
    if (wanted(`${skill}${name}`)) rows.push(...measureLevel(`${skill}${name}`, skill, options));
  }
} else for (const bot of ['still', 'walker', 'pusher']) for (const count of [1, 2, 3, 4, 5, 8]) {
  const name = `${bot} x${count}`;
  if (wanted(name)) rows.push(measure(name, bot, (rnd) => crowd(count, rnd), true, MINUTE));
}
if (!process.env.LEVEL) for (const bot of ['average', 'good']) {
  for (const count of [1, 2, 3, 4, 5, 8]) if (wanted(`${bot} x${count}`)) rows.push(measure(`${bot} x${count}`, bot, (rnd) => crowd(count, rnd), false, 2 * MINUTE));
  for (const index of [0, 1]) if (wanted(`${bot} block ${index + 1}`)) rows.push(measure(`${bot} block ${index + 1}`, bot, () => block(index), false, 3 * MINUTE));
}
if (process.env.JSON) console.log(JSON.stringify(rows));
else {
  const keys = Object.keys(rows[0]);
  const width = keys.map((k) => Math.max(k.length, ...rows.map((r) => String(r[k]).length)));
  for (const line of [keys, ...rows.map((r) => keys.map((k) => String(r[k])))]) console.log(line.map((cell, i) => cell.padStart(width[i])).join('  '));
}
