import { strict as assert } from 'node:assert';
import { it } from 'node:test';
import { Simulation } from '../src/sim/engine';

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
