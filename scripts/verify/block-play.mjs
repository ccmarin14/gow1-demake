// Plays the blocks of the level in headless Chrome with real keys, from the title. Easiest through block-play.sh.
// Usage: node scripts/verify/block-play.mjs <cdpPort> <url> <outDir> <retry|win|altar|touch|level> ; env CPU=6 slows the page, SHOTS=1 keeps pictures,
// RECORD=1 keeps a frame every 4 ticks (RECORD=block-2 or altar: only that part of the `altar` mode; block-3 or block-4: of `level`).
// `retry`: dies in the second wave and comes back with R, then again from the pause menu. `win`: beats the block and walks on.
// `altar`: beats blocks 1 and 2 (his health is topped up), presses the magic without having it, takes it from the altar and casts it.
// `level`: plays the four blocks to the victory screen with nothing given to him, coming back with R when he dies, and measures each one.
// `touch`: on a touch screen, dies with a finger down and comes back with a tap.
// Prints one JSON line with what happened, the largest camera step, the cost of the seals and the errors.
import { mkdirSync, writeFileSync } from 'node:fs';
const [port, url, outDir, mode] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i += 1) {
  try { target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch { await sleep(200); }
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = []; const failed = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
  if (m.method === 'Network.loadingFailed') failed.push(m.params.errorText);
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) failed.push(`${m.params.response.status} ${m.params.response.url}`);
});
const send = (method, params = {}) => new Promise((r) => { id += 1; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expression) => {
  const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result?.value;
};
for (const d of ['Runtime', 'Log', 'Network', 'Page']) await send(`${d}.enable`);
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
if (mode === 'touch') await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.navigate', { url });
for (let i = 0; i < 100 && !(await evalJs('!!window.__GOW8B')); i += 1) await sleep(100);
await evalJs(`(async () => {
  const src = document.querySelector('script[src*="src/main.ts"]').src.replace(/main\\.ts.*/, '');
  const { World } = await import(src + 'sim/world.ts');
  const { SealLayer } = await import(src + 'scene/SealLayer.ts');
  const log = window.__play = { world: null, camera: [], offscreen: 0, seals: [], frames: [], shots: [], events: [] };
  // each time a block is closed: seconds, health the blows took, longest quiet moment, enemies in the picture and time with nobody near
  log.blocks = [];
  let now = null; let last = null;
  const measure = (world) => {
    const me = world.peekEntity('player'); const foes = world.peekTargets().filter((t) => t.aiState !== 'death');
    const life = foes.reduce((sum, t) => sum + t.hp, 0);
    const closed = world.peekArena()?.active === true && world.getFlowState() !== 'title';
    if (closed && !now) log.blocks.push(now = { name: world.getActiveCheckpoint()?.name, ticks: 0, lost: 0, longest: 0, quiet: 0, seen: 0, most: 0, far: 0, died: false });
    if (now && (me.isDead || !closed)) { now.died = me.isDead; now = null; }
    if (now) {
      now.ticks += 1;
      if (last && me.hp < last.hp) now.lost += last.hp - me.hp;
      const threat = world.peekArrows().length > 0 || foes.some((t) => ['windup', 'heavy_windup', 'slash', 'heavy_slash', 'aim', 'shoot'].includes(t.aiState));
      now.quiet = threat || (last && (me.hp < last.hp || life < last.life)) ? 0 : now.quiet + 1;
      now.longest = Math.max(now.longest, now.quiet);
      const seen = foes.filter((t) => t.x >= world.cameraScrollX && t.x <= world.cameraScrollX + 480).length;
      now.seen += seen; now.most = Math.max(now.most, seen); now.far += foes.every((t) => Math.abs(t.x - me.x) >= 120);
    }
    last = { hp: me.hp, life };
  };
  const step = World.prototype.step;
  World.prototype.step = function (actions) {
    log.world = this; const from = this.cameraScrollX; const { x: before } = this.peekEntity('player');
    step.call(this, actions);
    const { x } = this.peekEntity('player');
    // a restart puts both in their place at once
    if (Math.abs(x - before) < 40) log.camera.push(Math.abs(this.cameraScrollX - from));
    if (x - this.cameraScrollX < 0 || x - this.cameraScrollX > 480) log.offscreen += 1;
    measure(this);
    const phase = this.peekSeals().map((s) => s.phase).join();
    if (phase !== log.phase) { log.phase = phase; log.events.push([this.frame, phase]); }
  };
  let sealMs = 0;
  for (const name of ['update', 'prepare']) {
    const own = SealLayer.prototype[name];
    SealLayer.prototype[name] = function (...args) {
      const { sys } = this.scene; // Phaser keeps its own reference to the update of the scene
      if (!sys.sceneUpdate.timed) {
        const update = sys.sceneUpdate;
        sys.sceneUpdate = function (time, delta) {
          const t = performance.now(); sealMs = 0; update.call(this, time, delta);
          log.frames.push(performance.now() - t); log.seals.push([log.world?.peekSeals()[0]?.phase ?? 'none', sealMs, log.world?.getFlowState()]);
        };
        sys.sceneUpdate.timed = true;
      }
      const t = performance.now(); own.apply(this, args); sealMs += performance.now() - t;
    };
  }
  return true; })()`);
await sleep(1200);
const KEYS = { a: ['KeyA', 65], d: ['KeyD', 68], e: ['KeyE', 69], j: ['KeyJ', 74], k: ['KeyK', 75], r: ['KeyR', 82], Escape: ['Escape', 27], Enter: ['Enter', 13], ArrowDown: ['ArrowDown', 40], ArrowRight: ['ArrowRight', 39] };
const down = new Set();
const press = async (key, on) => {
  if (down.has(key) === on) return;
  if (on) down.add(key); else down.delete(key);
  const [code, vk] = KEYS[key];
  await send('Input.dispatchKeyEvent', { type: on ? 'rawKeyDown' : 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
};
const tap = async (key, ms = 70) => { await press(key, true); await sleep(ms); await press(key, false); await sleep(120); };
const free = async () => { for (const key of [...down]) await press(key, false); };
const state = () => evalJs(`(() => { const w = window.__play.world; if (!w) return null; const p = w.peekEntity('player'); const wave = w.peekWave();
  return { x: p.x, facing: p.facing, hp: p.hp, dead: p.isDead, flow: w.getFlowState(), wave: wave && wave.waveIndex, phase: wave && wave.phase, seals: w.peekSeals().map((s) => s.phase).join(),
    foes: w.peekTargets().filter((t) => !t.isDead).map((t) => t.x), feet: p.y, high: w.peekTargets().filter((t) => t.aiState !== 'death' && t.grounded).map((t) => [t.x, t.y]), block: window.__play.blocks.at(-1)?.name, kills: w.getCombatStats().totalKills, checkpoint: w.getActiveCheckpoint()?.name ?? null, altar: w.peekAltar()?.phase ?? null, magic: p.magicUnlocked !== false, mp: p.mp, casting: p.magicPhase }; })()`);
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  mkdirSync(outDir, { recursive: true });
  const { result } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${outDir}/${mode}-${name}.png`, Buffer.from(result.data, 'base64'));
};
/** Plays until \`done\`; walks to the nearest enemy and hits him, or walks right when there is none. */
async function play(done, limitMs = 40000) {
  const end = Date.now() + limitMs;
  for (let turn = 0; Date.now() < end; turn += 1) {
    const s = await state();
    if (done(s)) { await free(); return s; }
    const foe = s.foes.sort((a, b) => Math.abs(a - s.x) - Math.abs(b - s.x))[0];
    const to = foe === undefined ? 1 : foe - s.x;
    const near = foe !== undefined && Math.abs(to) < 45 && Math.sign(to) === s.facing;
    await press('d', !near && to > 0);
    await press('a', !near && to < 0);
    await press('j', near && turn % 3 === 0);
    await sleep(25);
  }
  throw new Error(`nothing after ${limitMs} ms: ${JSON.stringify(await state())}`);
}
if (process.env.CPU) await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
await shot('title');
for (let i = 0; i < 12 && (await state())?.flow !== 'playing'; i += 1) { await tap('Enter'); await sleep(900); } // the gate, then the first item
/** Keeps frames from now on, if this part is asked for. */
const record = (part, on) => evalJs(`window.__play.recording = ${on && ['1', part].includes(process.env.RECORD)}`);
if (process.env.RECORD) {
  await record('all', true);
  await evalJs(`(() => { const c = document.querySelector('canvas'); let last = -9; const loop = () => { const f = window.__play.world?.frame ?? 0;
    if (window.__play.recording && (f - last >= 4 || f < last)) { last = f; window.__play.shots.push([f, c.toDataURL('image/png')]); } requestAnimationFrame(loop); }; requestAnimationFrame(loop); return true; })()`);
}
const seen = {};
await play((s) => s.wave !== null);
seen.closed = await state(); await shot('closed');
if (mode === 'retry') {
  await play((s) => s.wave === 1 && s.foes.length > 0);
  await evalJs(`(() => { const p = window.__play.world.peekEntity('player'); p.hp = 1; p.redOrbs = 77; return true; })()`);
  for (let i = 0; i < 1500 && !(await state()).dead; i += 1) {
    const s = await state(); const foe = s.foes.sort((a, b) => Math.abs(a - s.x) - Math.abs(b - s.x))[0];
    await press('d', foe - s.x > 30); await press('a', foe - s.x < -30); await sleep(25);
  }
  await free(); await sleep(700); seen.dead = await state(); await shot('dead');
  await tap('r', 250); seen.afterR = await state(); await shot('after-r');
  await play((s) => s.wave !== null); await sleep(500);
  await tap('Escape'); await sleep(500); await shot('pause');
  await tap('ArrowDown'); await tap('ArrowDown'); await tap('Enter'); await sleep(300); await shot('dialog');
  await tap('ArrowRight'); await tap('Enter'); await sleep(500);
  seen.afterPause = await state(); await shot('after-pause');
  seen.orbs = await evalJs(`window.__play.world.peekEntity('player').redOrbs`);
} else if (mode === 'touch') {
  const at = (selector) => evalJs(`(() => { const b = document.querySelector('${selector}').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  const finger = async (on, point) => { await send('Input.dispatchTouchEvent', { type: on ? 'touchStart' : 'touchEnd', touchPoints: on ? [point] : [] }); await sleep(200); };
  const canvas = await at('canvas');
  await finger(true, canvas);
  await evalJs(`(() => { window.__play.world.peekEntity('player').hp = 0; window.__play.world.peekEntity('player').isDead = true; return true; })()`);
  await sleep(600); await finger(false); seen.fingerDown = await state(); await shot('dead');
  await finger(true, await at('.action-jump')); await finger(false); seen.button = await state();
  await finger(true, canvas); seen.tap = await state(); await sleep(400); await finger(false); seen.after = await state(); await shot('back');
  await evalJs(`window.__play.world.setFlowState('victory')`); await sleep(400); await shot('victory');
  await finger(true, canvas); await finger(false); seen.replay = await state();
} else if (mode === 'altar') {
  await evalJs(`setInterval(() => { const p = window.__play.world.peekEntity('player'); if (!p.isDead) p.hp = Math.max(p.hp, 60); }, 100)`);
  await play((s) => s.seals.startsWith('breaking'), 60000);
  await tap('e'); seen.locked = await state(); await shot('locked');
  await record('block-2', true);
  await play((s) => s.wave !== null && s.x > 504); seen.closed2 = await state(); await sleep(300); await shot('closed-2');
  await play((s) => s.altar === 'lit', 90000); seen.won2 = await state(); await sleep(700);
  await record('block-2', false); await record('altar', true);
  await play((s) => s.x > 900); await shot('altar-lit');
  await play((s) => s.altar === 'giving'); await sleep(350); await shot('altar-taking');
  await sleep(300); await shot('altar-bolt'); await sleep(900); await shot('altar-words');
  for (let i = 0; i < 200 && (await state()).altar !== 'spent'; i += 1) await sleep(25);
  seen.given = await state(); await sleep(1100); await shot('altar-button');
  await tap('e'); await sleep(350); seen.cast = await state(); await shot('altar-cast');
  await sleep(1500); await record('altar', false);
} else if (mode === 'level') {
  const parts = { 'Mástil': 'block-3', Proa: 'block-4' };
  const pictured = new Set();
  const once = async (name) => { if (!pictured.has(name)) { pictured.add(name); await shot(name); } };
  await record('all', process.env.RECORD === '1');
  let part;
  for (const end = Date.now() + 480000; Date.now() < end;) {
    const s = await state();
    if (s.flow === 'victory') break;
    if (s.dead) { await free(); await sleep(700); await tap('r', 250); continue; }
    if (parts[s.block] && parts[s.block] !== part) { part = parts[s.block]; await record(part, true); }
    if (part === 'block-3') { await sleep(pictured.has('altar-six') ? 0 : 900); await once('altar-six'); }
    if (part === 'block-4' && s.high.some(([, y]) => y < 230)) await once('archer');
    const near = s.high.sort((a, b) => Math.abs(a[0] - s.x) - Math.abs(b[0] - s.x))[0];
    if (s.magic && s.mp >= 35 && s.foes.filter((x) => Math.abs(x - s.x) < 80).length >= 3) { await free(); await tap('e'); await sleep(500); await once('ira'); continue; }
    const up = near && near[1] < s.feet - 20 && Math.abs(near[0] - s.x) < 60;
    const below = near && near[1] > s.feet + 20;
    if (up) {
      const side = near[0] > s.x ? 'd' : 'a';
      await press(side === 'd' ? 'a' : 'd', false); await press(side, true); await tap('k', 220); await tap('j'); await press(side, false); continue;
    }
    const to = !near ? 1 : below ? (s.x > 1300 ? -100 : 100) : near[0] - s.x;
    const close = near && !below && Math.abs(to) < 45 && Math.sign(to) === s.facing;
    await press('d', !close && to > 0); await press('a', !close && to < 0);
    if (close) await tap('j', 40); else await sleep(25);
  }
  await free(); await sleep(600); seen.end = await state(); await shot('victory');
  seen.blocks = await evalJs(`window.__play.blocks.map((b) => ({ name: b.name, died: b.died, s: +(b.ticks / 60).toFixed(1), lost: b.lost, quietS: +(b.longest / 60).toFixed(1), onScreen: +(b.seen / b.ticks).toFixed(1), most: b.most, nobodyNearPct: Math.round(100 * b.far / b.ticks) }))`);
} else {
  await play((s) => s.seals.startsWith('breaking')); await shot('breaking');
  await play((s) => s.x > 510); seen.beyond = await state(); await shot('beyond');
}
const out = await evalJs(`(() => { const { camera, offscreen, seals, frames, events } = window.__play;
  const cost = {}; for (const [phase, ms, flow] of seals) { const k = flow === 'title' ? 'title' : phase; (cost[k] ??= []).push(ms); }
  const r = (v) => Math.round(v * 100) / 100; const sum = (d) => { const s = [...d].sort((a, b) => a - b); return { n: s.length, mean: r(s.reduce((a, b) => a + b, 0) / s.length), p99: r(s[Math.floor(s.length * 0.99)]), max: r(s.at(-1)) }; };
  return { cameraMax: Math.max(...camera), offscreen, events, frame: sum(frames), seals: Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, sum(v)])) }; })()`);
if (process.env.RECORD) {
  mkdirSync(`${outDir}/frames`, { recursive: true });
  const count = await evalJs('window.__play.shots.length');
  for (let i = 0; i < count; i += 20) {
    const part = await evalJs(`window.__play.shots.slice(${i}, ${i + 20})`);
    part.forEach(([, png], k) => writeFileSync(`${outDir}/frames/${String(i + k).padStart(4, '0')}.png`, Buffer.from(png.split(',')[1], 'base64')));
  }
}
console.log(JSON.stringify({ mode, cpu: Number(process.env.CPU ?? 1), errors: errors.length, failed: failed.length, ...out, seen }));
for (const line of [...errors, ...failed]) console.log(line);
ws.close(); process.exit(0);
