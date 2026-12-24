import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { ArenaManager } from '../src/sim/arena';
import type { WaveState } from '../src/sim/types';

const COMBAT = { phase: 'combat' } as WaveState;
const DONE = { phase: 'complete' } as WaveState;
const sealed = () => new ArenaManager(504, 872, false, { left: 'open', right: 'dormant' });
const phases = (arena: ArenaManager) => [arena.getSeal('left')?.phase, arena.getSeal('right')?.phase];
const run = (arena: ArenaManager, wave: WaveState, ticks: number) => { for (let i = 0; i < ticks; i += 1) arena.step(wave); };

describe('an arena without seals', () => {
  it('keeps its limits, its fade and its 31 ticks to open', () => {
    const { barrierAlpha, dissipateDurationTicks } = CONFIG.combat.arena;
    const arena = new ArenaManager();
    assert.equal(arena.getSeal('left'), null);
    run(arena, COMBAT, 5);
    assert.deepEqual(arena.getState(), { active: true, minX: 70, maxX: 410, dissipateTicks: 0, alpha: barrierAlpha });
    run(arena, DONE, 16);
    assert.deepEqual(arena.getState(), { active: true, minX: 70, maxX: 410, dissipateTicks: 15, alpha: (15 / dissipateDurationTicks) * barrierAlpha });
    run(arena, DONE, 14);
    assert.equal(arena.isActive(), true);
    arena.step(DONE);
    assert.deepEqual(arena.getState(), { active: false, minX: 70, maxX: 410, dissipateTicks: 0, alpha: 0 });
  });
});

describe('an arena closed by seals', () => {
  it('shows the exit dormant and the entrance open before the fight', () => {
    const arena = sealed();
    run(arena, COMBAT, 100);
    assert.equal(arena.isActive(), false);
    assert.deepEqual(phases(arena), ['open', 'dormant']);
    assert.deepEqual([arena.getSeal('left')?.x, arena.getSeal('left')?.outward], [504, -1]);
    assert.deepEqual([arena.getSeal('right')?.x, arena.getSeal('right')?.outward], [872, 1]);
  });

  it('closes both sides from the tick the fight starts', () => {
    const arena = sealed();
    arena.activate();
    assert.equal(arena.isActive(), true);
    assert.deepEqual(phases(arena), ['appearing', 'active']);
    run(arena, COMBAT, 24);
    assert.deepEqual(phases(arena), ['active', 'active']);
  });

  it('breaks both seals when the last wave falls and opens when they are gone', () => {
    const arena = sealed();
    arena.activate();
    run(arena, COMBAT, 60);
    arena.step(DONE);
    assert.deepEqual(phases(arena), ['breaking', 'breaking']);
    assert.equal(arena.getState().dissipateTicks, 36);
    run(arena, DONE, 35);
    assert.deepEqual([arena.isActive(), arena.getState().dissipateTicks], [true, 1]);
    arena.step(DONE);
    assert.deepEqual([arena.isActive(), ...phases(arena)], [false, 'open', 'open']);
  });

  it('strikes only the seal of that side', () => {
    const arena = sealed();
    arena.activate();
    run(arena, COMBAT, 30);
    arena.strikeSeal('right', 220);
    assert.deepEqual(phases(arena), ['active', 'struck']);
    assert.equal(arena.getSeal('right')?.hitY, 220);
  });

  it('may have a seal on one side only, next to the edge of the ship', () => {
    const arena = new ArenaManager(0, 400, false, { right: 'dormant' });
    arena.activate();
    run(arena, COMBAT, 30);
    arena.strikeSeal('left', 220);
    assert.equal(arena.getSeal('left'), null);
    run(arena, DONE, 37);
    assert.equal(arena.isActive(), false);
  });

  it('goes back to how it stood before the fight when the block restarts', () => {
    const arena = sealed();
    arena.activate();
    run(arena, COMBAT, 40);
    run(arena, DONE, 10);
    arena.reset();
    assert.deepEqual([arena.isActive(), arena.getState().dissipateTicks, ...phases(arena)], [false, 0, 'open', 'dormant']);
  });
});
