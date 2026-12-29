import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { kratosFrameKey, NO_ACTS } from '../src/sim/kratosPose';
import { PLAYER_ID, type EntityState, type GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

const LAND = 'kratos-land-a';
const TICKS = CONFIG.player.vertical.landingPoseTicks;

function standing(): { world: World; kratos: EntityState; frame: () => string | null } {
  const world = new World();
  world.loadScenario('movement');
  for (let i = 0; i < 60; i += 1) world.step([]);
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  return { world, kratos, frame: () => kratosFrameKey(kratos, { ...NO_ACTS, strike: world.peekStrike() }) };
}

/** Jumps (again on `secondAt`) and returns, for each tick from the one he lands on, whether he is drawn crouched. */
function landing(secondAt: number | null, input: (sinceLanding: number) => GameAction[] = () => []): boolean[] {
  const { world, kratos, frame } = standing();
  const shows: boolean[] = [];
  world.step(['jump']);
  for (let tick = 1; tick < 200 && shows.length < 40; tick += 1) {
    world.step(shows.length > 0 ? input(shows.length) : tick === secondAt ? ['jump'] : []);
    if (shows.length > 0 || kratos.grounded) shows.push(frame() === LAND);
    else assert.notEqual(frame(), LAND, 'not in the air');
  }
  return shows;
}

describe('the crouched landing', () => {
  it('shows for its ticks when he lands from a jump and from a double jump', () => {
    for (const secondAt of [null, 17]) {
      const shows = landing(secondAt);
      assert.deepEqual(shows, shows.map((_, i) => i < TICKS), `second jump on ${secondAt}`);
    }
  });

  it('shows when he falls off a platform too, and never just by standing', () => {
    const { world, kratos, frame } = standing();
    assert.equal(frame(), null);
    Object.assign(kratos, { y: kratos.y - 40, grounded: false });
    let crouched = 0;
    for (let i = 0; i < 80; i += 1) {
      world.step([]);
      if (frame() === LAND) crouched += 1;
    }
    assert.equal(crouched, TICKS);
  });

  it('is cut for good by whatever he does, which comes out on the same tick as before', () => {
    const cuts: [GameAction, (k: EntityState, world: World) => boolean][] = [
      ['move-right', (k) => k.vx > 0],
      ['guard', (k) => k.guardPhase !== 'none'],
      ['dodge-back', (k) => k.rollPhase !== 'none'],
      ['jump', (k) => !k.grounded],
      ['light-attack', (_, world) => world.peekStrike()?.id === 'square1'],
      ['grab', (k) => k.grabPhase !== 'none'],
    ];
    for (const [action, out] of cuts) {
      const { world, kratos, frame } = standing();
      world.step(['jump']);
      while (!kratos.grounded) world.step([]);
      world.step([]);
      assert.equal(frame(), LAND);
      world.step([action]);
      assert.ok(out(kratos, world), `${action} did not come out at once`);
      if (action === 'move-right') world.step([action]);
      assert.notEqual(frame(), LAND, action);
      while (!kratos.grounded) world.step([]);
      if (action === 'jump') continue;
      for (let i = 0; i < TICKS; i += 1) {
        world.step([]);
        assert.notEqual(frame(), LAND, `${action}: it came back`);
      }
    }
  });

  it('does not show when he lands running, nor from an air blow', () => {
    const { world, kratos, frame } = standing();
    world.step(['jump', 'move-right']);
    while (!kratos.grounded) world.step(['move-right']);
    for (let i = 0; i < 12; i += 1) {
      assert.notEqual(frame(), LAND);
      world.step(['move-right']);
    }
    const air = standing();
    air.world.step(['jump']);
    for (let i = 0; i < 14; i += 1) air.world.step([]);
    air.world.step(['heavy-attack']);
    for (let i = 0; i < 90; i += 1) {
      air.world.step([]);
      if (air.world.peekStrike()) assert.notEqual(air.frame(), LAND);
    }
  });
});
