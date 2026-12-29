import { strict as assert } from 'node:assert';
import { it } from 'node:test';
import { Simulation } from '../src/sim/engine';
import { parryGameTime, parryTimeLength } from '../src/sim/parryTime';
import type { EntityState, GameAction } from '../src/sim/types';

function ready(): Simulation {
  const sim = new Simulation();
  sim.world.loadScenario('legionnaire');
  sim.fixedStep(['jump']);
  const player = sim.world.peekEntity('player')!;
  player.grounded = true;
  player.vy = 0;
  player.guardPhase = 'active';
  player.parryActive = true;
  sim.world.spawnArrow(player.x, player.y - 26, 0);
  return sim;
}

it('slows immediately after contact regardless of frame subdivision', () => {
  const single = ready();
  const split = ready();
  const one = single.advance(100, ['guard']);
  let many = 0;
  for (let i = 0; i < 6; i += 1) many += split.advance(100 / 6, ['guard']);
  assert.ok(one <= 3 && Math.abs(one - many) <= 1, `${one} vs ${many} ticks`);
});

it('preserves releases and subsequent presses during slow motion', () => {
  const sim = ready();
  sim.fixedStep(['guard']);
  sim.startRecording();
  sim.advance(67, ['light-attack']);
  sim.advance(20, []);
  sim.advance(20, ['light-attack']);
  for (let i = 0; i < 8; i += 1) sim.advance(67, ['light-attack']);
  const frames = sim.stopRecording().map((frame) => frame.actions);
  const first = frames.findIndex((actions) => actions.includes('light-attack'));
  const release = frames.findIndex((actions, i) => i > first && !actions.includes('light-attack'));
  assert.ok(first >= 0 && release > first);
  assert.ok(frames.slice(release + 1).some((actions) => actions.includes('light-attack')));
});

it('retains normal timing without parries and resets slow motion on scenario change', () => {
  assert.equal(new Simulation().advance(100, []), 5);
  const sim = ready();
  sim.fixedStep(['guard']);
  sim.world.loadScenario('legionnaire');
  assert.equal(sim.advance(100, []), 5);
});

it('does not replay pre-reset input after a slow-motion parry', () => {
  const sim = ready();
  sim.fixedStep(['guard']);
  sim.advance(20, ['light-attack']);
  sim.world.reset();
  sim.startRecording();
  sim.advance(100, []);
  assert.ok(sim.stopRecording().every((frame) => frame.actions.length === 0));
});

const FRAME = 1000 / 60;
/** Ticks that go by in each of the `count` screen frames after the blow is turned away. */
function ticksAfterParry(sim: Simulation, count: number, input: (frame: number) => GameAction[] = () => ['guard']): number[] {
  while (!sim.world.peekEntity('player')!.parryContacts) sim.advance(FRAME, ['guard']);
  return Array.from({ length: count }, (_, frame) => sim.advance(FRAME, input(frame)));
}
const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

it('stops, crawls and picks up the pace little by little', () => {
  const sim = ready();
  const ticks = ticksAfterParry(sim, 60);
  assert.equal(sum(ticks.slice(0, 4)), 0, 'the clash holds the world still');
  const crawl = sum(ticks.slice(4, 30));
  assert.ok(crawl >= 4 && crawl <= 7, `${crawl} ticks while it crawls`);
  const back = sum(ticks.slice(30, 45));
  assert.ok(back > 15 * 0.35 && back < 15 * 0.9, `${back} ticks on the way back`);
  assert.equal(sum(ticks.slice(45)), 15, 'its own pace again, with no jump to make up for the time lost');
  assert.equal(sim.timeScale(), 1);
});

it('never goes backwards and adds up the same however the time is cut', () => {
  let before = 0;
  for (let us = 0; us <= parryTimeLength(); us += 5_000) {
    const now = parryGameTime(us);
    assert.ok(now >= before && now - before <= 5_000);
    before = now;
  }
});

it('a real sword blow turned away slows the game as an arrow does', () => {
  const sim = new Simulation();
  sim.world.loadScenario('legionnaire');
  const player = (): EntityState => sim.world.peekEntity('player')!;
  for (let i = 0; i < 1200 && !player().parryContacts; i += 1) {
    const slash = sim.world.peekTargets().some(({ aiState, aiTicks }) => aiState === 'slash' && (aiTicks ?? 0) <= 1);
    sim.advance(FRAME, slash ? ['counter'] : []);
  }
  assert.ok(player().parryContacts, 'he turned a blow away');
  assert.ok(sum(Array.from({ length: 30 }, () => sim.advance(FRAME, []))) <= 8);
});

it('an answer brings time back early, and the guard held does not', () => {
  const frames = 24;
  const held = sum(ticksAfterParry(ready(), frames));
  const answered = sum(ticksAfterParry(ready(), frames, (frame) => (frame === 2 || frame === 3 ? ['light-attack'] : [])));
  assert.ok(answered >= held + 4, `${answered} ticks against ${held}`);
});

it('the answer pressed while the world is stopped comes out within a third of a second', () => {
  const sim = ready();
  while (!sim.world.peekEntity('player')!.parryContacts) sim.advance(FRAME, ['guard']);
  sim.startRecording();
  let frame = 0;
  const pressed = (): boolean => sim.stopRecording().some(({ actions }) => actions.includes('light-attack'));
  for (;; frame += 1) {
    assert.ok(frame < 20, 'it waited too long');
    sim.startRecording();
    sim.advance(FRAME, frame < 3 ? ['light-attack'] : []);
    if (pressed()) break;
  }
});
