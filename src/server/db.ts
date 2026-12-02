// SQLite persistence (Node's built-in node:sqlite). One row per room; written after every committed action.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { GameState } from '../shared/engine.ts';

export interface Secrets {
  tokens: Record<string, string>; // sha256(token) -> player id
  actionIds: string[]; // recently processed client action IDs (replay guard)
  forcedDice?: [number, number][]; // test hook only
}

export class Store {
  db: DatabaseSync;
  private upsert;
  private select;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(join(dir, 'mahalla.db'));
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY, state TEXT NOT NULL, secrets TEXT NOT NULL,
        seq INTEGER NOT NULL, phase TEXT NOT NULL, updated_at INTEGER NOT NULL)`);
    this.upsert = this.db.prepare(`INSERT INTO rooms (code, state, secrets, seq, phase, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET state = excluded.state, secrets = excluded.secrets, seq = excluded.seq, phase = excluded.phase, updated_at = excluded.updated_at`);
    this.select = this.db.prepare('SELECT state, secrets FROM rooms WHERE code = ?');
  }
  exists(code: string) { return !!this.db.prepare('SELECT 1 FROM rooms WHERE code = ?').get(code); }
  save(state: GameState, secrets: Secrets) {
    // One statement = one atomic write of state, seq and the replay-guard IDs together.
    this.upsert.run(state.code, JSON.stringify(state), JSON.stringify(secrets), state.seq, state.phase, state.updatedAt);
  }
  load(code: string): { state: GameState; secrets: Secrets } | null {
    const row = this.select.get(code) as { state: string; secrets: string } | undefined;
    return row ? { state: JSON.parse(row.state), secrets: JSON.parse(row.secrets) } : null;
  }
  close() { this.db.close(); }
}
