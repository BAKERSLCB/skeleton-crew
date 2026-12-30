/**
 * One saved thing in local storage, shared politely between tabs. `mine` is the save as this tab last knew it. If it
 * has changed since, another tab has moved on and keeps it. With storage blocked the game plays on without a save.
 */
export class Keep {
  private mine: string | null = null;
  constructor(private key: string, private storage: () => Storage = () => localStorage) {}
  read(): string | null {
    try { return this.mine = this.storage().getItem(this.key); } catch { return this.mine = null; }
  }
  /** Looks without taking it over. */
  peek(): string | null { try { return this.storage().getItem(this.key); } catch { return null; } }
  /** Whether this tab still holds the latest version. */
  get current(): boolean { try { return this.storage().getItem(this.key) === this.mine; } catch { return true; } }
  write(value: string | null): boolean {
    if (!this.current) return false;
    try { if (value === null) this.storage().removeItem(this.key); else this.storage().setItem(this.key, value); this.mine = value; } catch { /* Play on. */ }
    return true;
  }
  /** The captain chose to start over in this tab. */
  claim() { this.read(); }
}
