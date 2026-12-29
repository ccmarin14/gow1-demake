import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG } from '../src/config';
import { archerAt, getScenario, registerScenario } from '../src/sim/scenarios';
import { PLAYER_ID, type EntityState, type GameAction } from '../src/sim/types';
import { World } from '../src/sim/world';

const LEDGE = CONFIG.map.level1.platforms[1];
const DECK = CONFIG.map.level1.groundY;

registerScenario({ ...getScenario('deck'), name: 'archer-ledge', entities: getScenario('deck').entities.filter((e) => e.id === PLAYER_ID).concat(archerAt('archer', 280, LEDGE.yTop)) });

function load(archerX: number, kratosX: number): { world: World; kratos: EntityState; archer: EntityState } {
  const world = new World();
  world.loadScenario('archer-ledge');
  const kratos = world.peekEntity(PLAYER_ID) as EntityState;
  const archer = world.peekTargets().find((t) => t.kind === 'archer') as EntityState;
  Object.assign(kratos, { x: kratosX, y: LEDGE.yTop, facing: 1, hp: 100_000, maxHp: 100_000 });
  Object.assign(archer, { x: archerX, y: LEDGE.yTop });
  return { world, kratos, archer };
}

/** Whether his feet are on something, at the height he is drawn. */
const supported = ({ x, y }: EntityState): boolean => CONFIG.map.level1.platforms.some((p) => p.yTop === y && x >= p.x1 && x <= p.x2);

/** Steps the world and fails if he stands on nothing for more than the tick he takes to notice (a blow freezes everybody). */
function run(world: World, archer: EntityState, ticks: number, actions: (tick: number) => GameAction[] = () => []): void {
  let floating = 0;
  for (let tick = 0; tick < ticks; tick += 1) {
    const { aiTicks, hitstunTicks } = archer;
    world.step(actions(tick));
    if (archer.aiTicks === aiTicks && archer.hitstunTicks === hitstunTicks && archer.aiState === 'hitstun') continue;
    floating = archer.grounded && !supported(archer) ? floating + 1 : 0;
    assert.ok(floating <= 1, `tick ${tick}: ${archer.aiState} standing on nothing at x ${archer.x.toFixed(0)}, y ${archer.y}`);
  }
}

describe('an archer past the edge of his platform (BL-61)', () => {
  it('falls to the deck when the blows of Kratos push him off, and does not shoot on the way down', () => {
    const { world, archer } = load(280, 255);
    archer.hp = archer.maxHp = 100_000;
    let inTheAir = 0;
    run(world, archer, 240, (tick) => {
      if (archer.y > LEDGE.yTop && archer.y < DECK) {
        inTheAir += 1;
        assert.ok(!['aim', 'shoot'].includes(archer.aiState), archer.aiState);
      }
      return tick % 20 === 0 && archer.x <= LEDGE.x2 ? ['heavy-attack'] : [];
    });
    assert.ok(archer.x > LEDGE.x2, `still at x ${archer.x}`);
    assert.ok(inTheAir > 5, 'he falls, he does not jump to the deck');
    assert.equal(archer.y, DECK);
  });

  it('shoots again from the deck, as any archer down there', () => {
    const { world, archer } = load(LEDGE.x2 + 5, 100);
    let shots = 0;
    run(world, archer, 400, () => {
      if (archer.aiState === 'shoot' && archer.aiTicks === 0) shots += 1;
      return [];
    });
    assert.equal(archer.y, DECK);
    assert.ok(shots > 0);
  });

  it('falls too when he is sent up to shoot from there, and it stops being his post', () => {
    const { world, archer } = load(LEDGE.x2 + 5, 100);
    archer.post = LEDGE.yTop;
    run(world, archer, 60);
    assert.equal(archer.y, DECK);
  });

  it('falls dead when the blow that pushes him off kills him', () => {
    const { world, archer } = load(LEDGE.x2 + 5, 100);
    Object.assign(archer, { hp: 0, isDead: true, aiState: 'death', aiTicks: 0 });
    run(world, archer, 60);
    assert.equal(archer.y, DECK);
    assert.equal(archer.aiState, 'death');
  });

  it('stays up while there is platform under him, right to the edge', () => {
    for (const x of [LEDGE.x1, 250, LEDGE.x2]) {
      const { world, archer } = load(x, 100);
      archer.post = LEDGE.yTop;
      run(world, archer, 200);
      assert.equal(archer.y, LEDGE.yTop, `x ${x}`);
    }
  });

  it('does not drop out of the hand of Kratos when he is held over the edge', () => {
    const { world, archer } = load(LEDGE.x2 - 1, LEDGE.x2 - 8);
    archer.hp = archer.maxHp = 100_000;
    let over = 0;
    for (let tick = 0; tick < 90; tick += 1) {
      world.step(tick === 0 ? ['grab'] : []);
      if (archer.aiState !== 'grabbed') continue;
      if (archer.x > LEDGE.x2) over += 1;
      assert.equal(archer.y, LEDGE.yTop, `tick ${tick}`);
      assert.equal(archer.grounded, true);
    }
    assert.ok(over > 0, 'he was never held over the edge');
  });
});
