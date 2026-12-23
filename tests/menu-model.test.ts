import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PAUSE_TABS,
  armsItems,
  moveGroups,
  optionRows,
  pauseItems,
  titleItems,
  DEFAULT_SETTINGS,
  type MenuContext,
  type MenuItem,
} from '../src/ui/menu/menuModel';
import { STRIKES } from '../src/sim/strike';

const BARE: MenuContext = { hasSave: false, hasCheckpoint: false, optionsReady: false, hasMagic: true };
const byId = (items: readonly MenuItem[], id: string) => items.find((item) => item.id === id)!;

describe('main menu items', () => {
  it('lists the five agreed items in order', () => {
    assert.deepEqual(
      titleItems(BARE).map((item) => item.label),
      ['NUEVO JUEGO', 'CONTINUAR', 'OPCIONES', 'EXTRAS', 'CRÉDITOS'],
    );
  });

  it('starts a new game right away when there is nothing to lose', () => {
    const item = byId(titleItems(BARE), 'new-game');
    assert.ok(item.enabled);
    assert.equal(item.action, 'new-game');
    assert.equal(item.confirm, undefined);
  });

  it('asks before a new game erases a saved one', () => {
    const item = byId(titleItems({ ...BARE, hasSave: true }), 'new-game');
    assert.ok(item.enabled && item.confirm);
    assert.match(item.confirm.lines.join(' '), /partida guardada/);
  });

  it('enables Continuar only with a saved game and says why when there is none', () => {
    const without = byId(titleItems(BARE), 'continue');
    assert.ok(!without.enabled);
    assert.equal(without.reason, 'Sin partida guardada');
    const saved = byId(titleItems({ ...BARE, hasSave: true }), 'continue');
    assert.ok(saved.enabled);
    assert.equal(saved.action, 'continue');
  });

  it('keeps Opciones as coming soon until the settings do something', () => {
    const off = byId(titleItems(BARE), 'options');
    assert.ok(!off.enabled);
    assert.equal(off.reason, 'Próximamente');
    assert.ok(byId(titleItems({ ...BARE, optionsReady: true }), 'options').enabled);
  });

  it('keeps Extras and Créditos as coming soon', () => {
    for (const id of ['extras', 'credits']) {
      const item = byId(titleItems({ hasSave: true, hasCheckpoint: true, optionsReady: true, hasMagic: true }), id);
      assert.ok(!item.enabled, id);
      assert.equal(item.reason, 'Próximamente');
    }
  });
});

describe('pause', () => {
  it('has the three approved tabs in order', () => {
    assert.deepEqual(PAUSE_TABS.map((tab) => tab.label), ['PAUSA', 'ATAQUES', 'ARMAS Y MAGIA']);
  });

  it('offers resume, options, the checkpoint and the title', () => {
    assert.deepEqual(
      pauseItems({ ...BARE, hasCheckpoint: true }).map((item) => item.label),
      ['REANUDAR', 'OPCIONES', 'VOLVER AL PUNTO DE CONTROL', 'SALIR AL TÍTULO'],
    );
  });

  it('names what really happens without a checkpoint: the level restarts', () => {
    const without = byId(pauseItems(BARE), 'retry');
    assert.ok(without.enabled);
    assert.equal(without.label, 'REINICIAR NIVEL');
    assert.equal(without.action, 'restart-level');
    const reached = byId(pauseItems({ ...BARE, hasCheckpoint: true }), 'retry');
    assert.ok(reached.enabled);
    assert.equal(reached.action, 'respawn');
  });

  it('asks before losing progress, and never before resuming', () => {
    for (const hasCheckpoint of [false, true]) {
      const items = pauseItems({ ...BARE, hasCheckpoint });
      for (const id of ['retry', 'to-title']) {
        const item = byId(items, id);
        assert.ok(item.enabled && item.confirm, id);
      }
      const resume = byId(items, 'resume');
      assert.ok(resume.enabled && !resume.confirm);
    }
  });

  it('warns about the last checkpoint only when there is one', () => {
    const lines = (hasCheckpoint: boolean) => {
      const item = byId(pauseItems({ ...BARE, hasCheckpoint }), 'to-title');
      return item.enabled ? item.confirm!.lines.join(' ') : '';
    };
    assert.match(lines(true), /punto de control/);
    assert.doesNotMatch(lines(false), /punto de control/);
  });
});

describe('weapons and magic (D-64)', () => {
  it('shows both upgrades disabled in every situation, with the reason and no numbers', () => {
    for (const flag of [false, true]) {
      const items = armsItems({ hasSave: flag, hasCheckpoint: flag, optionsReady: flag, hasMagic: flag });
      assert.deepEqual(items.map((item) => item.label), ['ESPADAS DEL CAOS', 'IRA DE POSEIDÓN']);
      for (const item of items) {
        assert.ok(!item.enabled);
        assert.equal(item.reason, 'Próximamente');
        assert.doesNotMatch(item.label + item.reason + item.description, /\d/);
      }
    }
  });
});

describe('the Ira de Poseidón before the altar (D-63)', () => {
  it('is on its card, still to be found', () => {
    const item = byId(armsItems({ ...BARE, hasMagic: false }), 'upgrade-poseidon');
    assert.equal(item.description, 'Aún no la tienes.');
    assert.ok(!item.enabled);
  });
});

describe('disabled items', () => {
  it('carry a reason and nothing to run', () => {
    const all = [titleItems, pauseItems, armsItems].flatMap((list) => list(BARE));
    const disabled = all.filter((item) => !item.enabled);
    assert.ok(disabled.length >= 5);
    for (const item of disabled) {
      assert.ok(item.reason.length > 0, item.id);
      assert.ok(!('action' in item), item.id);
    }
  });
});

describe('moves', () => {
  it('has four groups of at most five moves', () => {
    assert.deepEqual(moveGroups(true).map((group) => group.label), ['SUELO', 'AGARRE', 'AIRE', 'DEFENSA']);
    for (const group of moveGroups(true)) assert.ok(group.moves.length > 0 && group.moves.length <= 5, group.label);
  });

  it('leaves out the Ira de Poseidón until Kratos has it (D-63)', () => {
    const names = (hasMagic: boolean) => moveGroups(hasMagic).flatMap((group) => group.moves).map((move) => move.name);
    assert.ok(names(true).includes('Ira de Poseidón'));
    assert.deepEqual(names(false), names(true).filter((name) => name !== 'Ira de Poseidón'));
  });

  it('lists only strikes the simulation has', () => {
    const strikes = moveGroups(true).flatMap((group) => group.moves).flatMap((move) => move.strikes ?? []);
    assert.ok(strikes.length >= 5);
    for (const id of strikes) assert.ok(id in STRIKES, id);
  });
});

describe('options', () => {
  it('shows the touch button size only on a touch screen', () => {
    assert.deepEqual(optionRows(false).map((row) => row.label), ['EFECTOS', 'AMBIENTE', 'SACUDIDA', 'DESTELLOS']);
    assert.deepEqual(optionRows(true).map((row) => row.label), ['EFECTOS', 'AMBIENTE', 'SACUDIDA', 'DESTELLOS', 'BOTONES']);
  });

  it('starts every option on a value it can show', () => {
    for (const row of optionRows(true)) {
      const value = DEFAULT_SETTINGS[row.id];
      assert.ok(value >= 0 && value <= row.max, row.id);
      if (row.values) assert.equal(row.values.length, row.max + 1);
    }
  });
});
