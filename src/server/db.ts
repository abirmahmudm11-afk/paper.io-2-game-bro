import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { STARTER_COSMETIC_IDS } from '../game/catalog.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const db = new DatabaseSync(path.join(DATA_DIR, 'loopbound.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'player', -- 'player' | 'owner'
    is_guest INTEGER NOT NULL DEFAULT 1,
    coins INTEGER NOT NULL DEFAULT 300,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    rank_rating INTEGER NOT NULL DEFAULT 1000,
    login_streak INTEGER NOT NULL DEFAULT 1,
    last_login_date TEXT NOT NULL DEFAULT '',
    last_daily_claim TEXT NOT NULL DEFAULT '',
    last_weekly_claim TEXT NOT NULL DEFAULT '',
    matches_played INTEGER NOT NULL DEFAULT 0,
    matches_won INTEGER NOT NULL DEFAULT 0,
    total_kills INTEGER NOT NULL DEFAULT 0,
    total_captures INTEGER NOT NULL DEFAULT 0,
    best_territory_pct REAL NOT NULL DEFAULT 0,
    equipped_skin TEXT NOT NULL DEFAULT 'skin_0',
    equipped_trail TEXT NOT NULL DEFAULT 'trail_0',
    equipped_pattern TEXT NOT NULL DEFAULT 'pat_0',
    equipped_victory TEXT NOT NULL DEFAULT 'vic_0',
    equipped_elim TEXT NOT NULL DEFAULT 'elim_0',
    equipped_marker TEXT NOT NULL DEFAULT 'mark_0',
    equipped_nameplate TEXT NOT NULL DEFAULT 'plate_0',
    equipped_frame TEXT NOT NULL DEFAULT 'frame_0',
    ad_free INTEGER NOT NULL DEFAULT 0,
    banned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS inventory (
    user_id TEXT NOT NULL,
    cosmetic_id TEXT NOT NULL,
    acquired_at TEXT NOT NULL,
    PRIMARY KEY (user_id, cosmetic_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS mission_progress (
    user_id TEXT NOT NULL,
    mission_id TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    claimed INTEGER NOT NULL DEFAULT 0,
    period_key TEXT NOT NULL DEFAULT 'career',
    PRIMARY KEY (user_id, mission_id, period_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS match_history (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    mode_id TEXT NOT NULL,
    arena_id TEXT NOT NULL,
    victory INTEGER NOT NULL,
    territory_pct REAL NOT NULL,
    peak_pct REAL NOT NULL,
    kills INTEGER NOT NULL,
    deaths INTEGER NOT NULL,
    captures INTEGER NOT NULL,
    duration_sec INTEGER NOT NULL,
    coins_earned INTEGER NOT NULL,
    xp_earned INTEGER NOT NULL,
    is_online INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS friendships (
    user_id TEXT NOT NULL,
    friend_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, friend_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tx_type TEXT NOT NULL, -- 'coin_spend' | 'coin_earn' | 'rewarded_ad_preview' | 'bundle_preview'
    item_id TEXT,
    amount_coins INTEGER NOT NULL DEFAULT 0,
    amount_usd_cents INTEGER NOT NULL DEFAULT 0,
    is_verified_real_money INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_id TEXT,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analytics_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    event_name TEXT NOT NULL,
    mode_id TEXT,
    arena_id TEXT,
    duration_sec INTEGER,
    meta_json TEXT,
    created_at TEXT NOT NULL
  );
`);

export function ensureStarterInventory(userId: string): void {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO inventory (user_id, cosmetic_id, acquired_at) VALUES (?, ?, ?)',
  );
  for (const cid of STARTER_COSMETIC_IDS) {
    stmt.run(userId, cid, now);
  }
}

export function getAdminConfig(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM admin_config WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setAdminConfig(key: string, value: string): void {
  db.prepare(
    'INSERT INTO admin_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1);
}
