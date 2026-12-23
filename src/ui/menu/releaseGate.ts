import type { GameAction } from '../../sim/types';

/**
 * Keeps the button that closed a menu away from the game until it is let go: ✕ chooses Reanudar and also jumps.
 * Call `close()` when the menu closes and pass every poll through `filter()`.
 */
export class ReleaseGate {
  private blocked: Set<GameAction> | null = null;
  private justClosed = false;

  close(): void {
    this.justClosed = true;
  }

  filter(actions: readonly GameAction[]): GameAction[] {
    if (this.justClosed) {
      this.justClosed = false;
      this.blocked = new Set(actions);
    } else if (this.blocked) {
      for (const action of [...this.blocked]) if (!actions.includes(action)) this.blocked.delete(action);
      if (this.blocked.size === 0) this.blocked = null;
    }
    const blocked = this.blocked;
    return blocked ? actions.filter((action) => !blocked.has(action)) : [...actions];
  }
}
