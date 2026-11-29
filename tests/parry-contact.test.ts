import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { stepArrows } from '../src/sim/archer';
import { applyDamageToPlayer } from '../src/sim/damage';
import { World } from '../src/sim/world';
import { parryFeedbackCount } from '../src/scene/parryFeedback';
import type { ArrowState } from '../src/sim/types';

function setup() {
  const world = new World();
  world.loadScenario('legionnaire');
  const player = world.snapshot().entities.find((entity) => entity.kind === 'player')!;
  const enemy = world.snapshot().entities.find((entity) => entity.kind === 'legionnaire')!;
  player.guardPhase = 'active';
  player.parryActive = true;
  return { player, enemy };
}

describe('parry contact feedback', () => {
  it('records contact only when a melee attack is parried', () => {
    const { player, enemy } = setup();
    assert.equal(player.parryContacts ?? 0, 0);
    assert.equal(applyDamageToPlayer(player, enemy, 10).parried, true);
    assert.equal(player.parryContacts, 1);
    player.parryActive = false;
    assert.equal(applyDamageToPlayer(player, enemy, 10).blocked, true);
    assert.equal(player.parryContacts, 1);
  });

  it('records reflected arrow contact without changing reflection behavior', () => {
    const { player } = setup();
    const arrow: ArrowState = {
      id: 'test', x: player.x, y: player.y - 26, vx: -30, vy: 0,
      reflected: false, ageTicks: 0, active: true,
    };
    stepArrows([arrow], player, [], 0);
    assert.equal(arrow.reflected, true);
    assert.equal(player.parryContacts, 1);
    stepArrows([arrow], player, [], 0);
    assert.equal(player.parryContacts, 1);
  });

  it('delivers each contact accumulated between render frames exactly once', () => {
    assert.equal(parryFeedbackCount(2, 0), 2);
    assert.equal(parryFeedbackCount(2, 2), 0);
    assert.equal(parryFeedbackCount(0, 2), 0);
  });
});
