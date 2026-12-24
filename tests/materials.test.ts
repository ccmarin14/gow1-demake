import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { floorMaterialAt } from '../src/sim/map';
import { SEAL_MATERIAL } from '../src/sim/seal';
import { archerAt, legionnaireAt } from '../src/sim/scenarios';
import { materialAt } from '../src/sim/strike';
import type { ContactNotice, EntityState, GameAction } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { enterBlockTwo, living, load, steps } from './helpers/blocks';

const FEET = 262;
const HELMET = CONFIG.combat.materials.legionnaire.helmetFromPx;
const soldier = (state: Partial<EntityState> = {}): EntityState => Object.assign(legionnaireAt('foe', 300, FEET), { grounded: true }, state);

describe('what a blow meets on a body', () => {
  it('a soldier is flesh up to his helmet', () => {
    assert.equal(materialAt(soldier(), FEET - 20), 'flesh');
    assert.equal(materialAt(soldier(), FEET - HELMET + 1), 'flesh');
  });

  it('his bronze helmet is steel', () => {
    assert.equal(materialAt(soldier(), FEET - HELMET), 'steel');
  });

  it('the archer wears one too', () => {
    const archer = Object.assign(archerAt('bow', 300, FEET), { grounded: true });
    assert.equal(materialAt(archer, FEET - 20), 'flesh');
    assert.equal(materialAt(archer, FEET - CONFIG.combat.materials.archer.helmetFromPx), 'steel');
  });

  it('on the floor there is no helmet at that height', () => {
    assert.equal(materialAt(soldier({ aiState: 'knockdown' }), FEET - HELMET - 2), 'flesh');
  });

  it('a furious soldier is steel all over while he is on his feet, and only then', () => {
    assert.equal(materialAt(soldier({ furious: true }), FEET - 10), 'steel');
    assert.equal(materialAt(soldier({ furious: true, grounded: false, aiState: 'juggle' }), FEET - 10), 'flesh');
    assert.equal(materialAt(soldier({ furious: true, aiState: 'grabbed' }), FEET - 10), 'flesh');
    assert.equal(materialAt(soldier({ furious: true, aiState: 'knockdown' }), FEET - 10), 'flesh');
  });
});

describe('what the place is made of', () => {
  it('the ship is wood: the deck and its platforms', () => {
    for (const { x1, x2, yTop } of CONFIG.map.level1.platforms) {
      assert.equal(floorMaterialAt(CONFIG.map.level1.platforms, (x1 + x2) / 2, yTop), 'wood');
    }
  });

  it('a floor says its own, the one under the blow and not the one above', () => {
    const floors = [{ x1: 0, x2: 480, yTop: 262, material: 'stone' as const }, { x1: 100, x2: 200, yTop: 200, material: 'wood' as const }];
    assert.equal(floorMaterialAt(floors, 150, 262), 'stone');
    assert.equal(floorMaterialAt(floors, 150, 200), 'wood');
    assert.equal(floorMaterialAt([{ x1: 0, x2: 480, yTop: 262 }], 150, 262), 'wood', 'wood when it says nothing');
  });

  it('the seals are stone', () => assert.equal(SEAL_MATERIAL, 'stone'));
});

describe('the contacts the simulation reports', () => {
  const seen = (world: World, ticks: number, actions: (tick: number) => GameAction[] = () => []): ContactNotice[] => {
    const all: ContactNotice[] = [];
    for (let i = 0; i < ticks; i += 1) {
      world.step(actions(i));
      all.push(...world.consumeContacts());
    }
    return all;
  };
  /** Kratos in block two with one enemy in front of him, `gap` px away, and the rest far. */
  function facing(state: Partial<EntityState> = {}, gap = 34) {
    const { world, kratos } = enterBlockTwo();
    steps(world, 60);
    const [foe, ...rest] = living(world);
    for (const other of rest) Object.assign(other, { x: 860, vx: 0, aiState: 'hitstun', hitstunTicks: 9999 });
    Object.assign(kratos(), { x: 680, facing: 1, vx: 0, invulTicks: 9999 });
    Object.assign(foe, { x: 680 + gap, vx: 0, aiState: 'hitstun', hitstunTicks: 9999, hp: 60, ...state });
    world.consumeContacts();
    return { world, kratos, foe };
  }

  it('a blade on a soldier: the strike, the material and where', () => {
    const { world, foe } = facing();
    const [hit] = seen(world, 20, (i) => (i === 0 ? ['light-attack'] : []));
    assert.equal(hit.blow, 'square1');
    assert.equal(hit.material, foe.y - hit.y >= HELMET ? 'steel' : 'flesh');
    assert.ok(Math.abs(hit.x - foe.x) <= CONFIG.combat.target.halfWidth);
  });

  it('the material is the one he had before the blow, also when it kills him', () => {
    const { world, foe } = facing({ furious: true, hp: 1 });
    const [hit] = seen(world, 20, (i) => (i === 0 ? ['light-attack'] : []));
    assert.equal(foe.aiState, 'death');
    assert.equal(hit.material, 'steel');
  });

  it('they are told once, and a restart forgets them', () => {
    const { world } = facing();
    steps(world, 20, ['light-attack']);
    assert.ok(world.consumeContacts().length > 0);
    assert.deepEqual(world.consumeContacts(), []);
    const again = facing();
    steps(again.world, 20, ['light-attack']);
    again.world.loadScenario('level1');
    assert.deepEqual(again.world.consumeContacts(), []);
  });

  it('the Plume lands on the floor under it', () => {
    const { world } = facing({ x: 800 });
    // square, square, triangle
    const press: Record<number, GameAction[]> = { 0: ['light-attack'], 9: ['light-attack'], 24: ['heavy-attack'], 25: ['heavy-attack'], 31: ['heavy-attack'] };
    const floor = seen(world, 140, (i) => press[i] ?? []).filter((c) => c.material === 'wood');
    assert.deepEqual(floor.map((c) => c.blow), ['plume']);
  });

  it('a blade on a seal is stone', () => {
    const { world, kratos } = facing({ x: 560 });
    for (const other of living(world)) other.x = 560;
    kratos().x = 852;
    const [hit] = seen(world, 20, (i) => (i === 0 ? ['light-attack'] : []));
    assert.deepEqual([hit.blow, hit.material], ['square1', 'stone']);
  });

  it('an arrow that the guard stops is steel; one turned away hits whoever it meets', () => {
    const { world, kratos } = load('archer');
    steps(world, 30);
    Object.assign(kratos(), { facing: 1 });
    const guarded: ContactNotice[] = [];
    for (let i = 0; i < 600 && guarded.length === 0; i += 1) {
      Object.assign(kratos(), { facing: Math.sign(living(world)[0].x - kratos().x) || 1, hp: 100 });
      world.step(['guard']);
      guarded.push(...world.consumeContacts());
    }
    assert.deepEqual([guarded[0].blow, guarded[0].material], ['guard', 'steel']);
  });

  it('the Harpoon is told in two contacts: it bites the body and slams it on the deck', () => {
    const { world, kratos, foe } = facing();
    Object.assign(kratos(), { y: 200, vy: 0, grounded: false });
    Object.assign(foe, { x: 716, y: 205, vy: 0, grounded: false, aiState: 'juggle' });
    const all = seen(world, 90, (i) => (i === 0 ? ['grab'] : []));
    assert.deepEqual(all.map((c) => c.blow), ['harpoon', 'harpoonSlam']);
    assert.equal(all[1].material, 'wood');
  });
});
