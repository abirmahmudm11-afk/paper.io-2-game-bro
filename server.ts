import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  ARENA_THEMES,
  COSMETICS_CATALOG,
  GAME_MODES,
  MISSIONS_CATALOG,
} from './src/game/catalog.ts';
import type { ArenaThemeId, GameModeId } from './src/game/types.ts';
import {
  type AuthedRequest,
  claimOwnerPasscode,
  createGuestUser,
  createSessionToken,
  extractBearerToken,
  getUserProfile,
  hashPassword,
  isOwnerClaimed,
  recordAuditLog,
  requireAuth,
  requireOwner,
  revokeSessionToken,
  verifyOwnerPasscode,
  verifyPassword,
} from './src/server/auth.ts';
import { computeLevelFromXp, db, ensureStarterInventory, getAdminConfig, setAdminConfig } from './src/server/db.ts';
import { AuthoritativeMultiplayerServer } from './src/server/multiplayer.ts';

dotenv.config();

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '512kb' }));

// Simple per-IP rate limiter for sensitive write routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMin: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMin) {
      res.status(429).json({ error: 'Too many requests, please wait a moment.' });
      return;
    }
    bucket.count++;
    next();
  };
}

// Public service status & maintenance info
app.get('/api/status', (_req, res) => {
  const maintenanceMode = getAdminConfig('maintenance_mode', 'false') === 'true';
  const announcement = getAdminConfig('announcement', '');
  res.json({
    ok: true,
    maintenanceMode,
    announcement,
    multiplayer: mpServer.getStats(),
    timestamp: new Date().toISOString(),
  });
});

// Guest play
app.post('/api/auth/guest', rateLimit(20), (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username : undefined;
  const created = createGuestUser(username);
  res.json(created);
});

// Register full account
app.post('/api/auth/register', rateLimit(15), (req, res) => {
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (username.length < 3 || username.length > 20) {
    res.status(400).json({ error: 'Username must be 3-20 characters.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .get(username, email);
  if (existing) {
    res.status(409).json({ error: 'Username or email is already registered.' });
    return;
  }

  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const hash = hashPassword(password);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, username, email, password_hash, role, is_guest, coins, last_login_date, created_at)
     VALUES (?, ?, ?, ?, 'player', 0, 350, ?, ?)`,
  ).run(id, username, email, hash, now.slice(0, 10), now);

  ensureStarterInventory(id);
  const token = createSessionToken(id, 'player');
  res.json({ user: getUserProfile(id), token });
});

// Upgrade existing guest account without losing progress
app.post('/api/auth/upgrade', requireAuth, rateLimit(10), (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (username.length < 3 || username.length > 20) {
    res.status(400).json({ error: 'Username must be 3-20 characters.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const conflict = db
    .prepare('SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?')
    .get(username, email, userId);
  if (conflict) {
    res.status(409).json({ error: 'Username or email already taken.' });
    return;
  }

  const hash = hashPassword(password);
  db.prepare(
    'UPDATE users SET username = ?, email = ?, password_hash = ?, is_guest = 0 WHERE id = ?',
  ).run(username, email, hash, userId);

  res.json({ user: getUserProfile(userId) });
});

// Login
app.post('/api/auth/login', rateLimit(20), (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');
  const row = db
    .prepare('SELECT id, password_hash, role, banned, last_login_date, login_streak FROM users WHERE email = ? OR username = ?')
    .get(identifier.toLowerCase(), identifier) as
    | {
        id: string;
        password_hash: string | null;
        role: 'player' | 'owner';
        banned: number;
        last_login_date: string;
        login_streak: number;
      }
    | undefined;

  if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }
  if (row.banned) {
    res.status(403).json({ error: 'Account suspended.' });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  if (row.last_login_date !== today) {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const nextStreak = row.last_login_date === yesterday ? row.login_streak + 1 : 1;
    db.prepare('UPDATE users SET last_login_date = ?, login_streak = ? WHERE id = ?').run(
      today,
      nextStreak,
      row.id,
    );
  }

  const token = createSessionToken(row.id, row.role);
  res.json({ user: getUserProfile(row.id), token });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) revokeSessionToken(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: getUserProfile(req.auth!.userId) });
});

app.get('/api/auth/export', requireAuth, (req: AuthedRequest, res) => {
  const profile = getUserProfile(req.auth!.userId);
  res.json({ exportedAt: new Date().toISOString(), profile });
});

app.delete('/api/auth/account', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  const token = extractBearerToken(req);
  if (token) revokeSessionToken(token);
  res.json({ ok: true });
});

// Submit match result with server-side validation & mission updates
app.post('/api/match/submit', requireAuth, rateLimit(30), (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const modeId = String(req.body?.modeId || 'classic') as GameModeId;
  const arenaId = String(req.body?.arenaId || 'ocean') as ArenaThemeId;
  if (!GAME_MODES[modeId] || !ARENA_THEMES[arenaId]) {
    res.status(400).json({ error: 'Invalid mode or arena' });
    return;
  }

  const victory = Boolean(req.body?.victory);
  const territoryPct = clampNumber(Number(req.body?.territoryPct ?? 0), 0, 100);
  const peakPct = clampNumber(Number(req.body?.peakPct ?? territoryPct), 0, 100);
  const kills = Math.min(50, Math.max(0, Math.floor(Number(req.body?.kills ?? 0))));
  const deaths = Math.min(50, Math.max(0, Math.floor(Number(req.body?.deaths ?? 0))));
  const captures = Math.min(200, Math.max(0, Math.floor(Number(req.body?.capturesCount ?? 0))));
  const durationSec = Math.min(3600, Math.max(1, Math.floor(Number(req.body?.durationSec ?? 1))));
  const powerUpsCollected = Math.min(50, Math.max(0, Math.floor(Number(req.body?.powerUpsCollected ?? 0))));
  const isOnline = Boolean(req.body?.isOnlineMatch);
  const isBonusRush = Boolean(req.body?.isBonusRush);
  const bonusCoins = Math.min(450, Math.max(0, Math.floor(Number(req.body?.bonusCoins ?? 0))));

  // Server computes fair reward bounds rather than trusting client-submitted coins/xp
  const rawCoins = isBonusRush
    ? Math.max(15, bonusCoins)
    : Math.round(peakPct * 2.2 + kills * 18 + (victory ? 75 : 20));
  const modeMul =
    !isBonusRush && modeId === 'daily_challenge'
      ? 2
      : !isBonusRush && modeId === 'weekly_challenge'
      ? 2.5
      : 1;
  const coinsEarned = Math.min(1200, Math.max(10, Math.round(rawCoins * modeMul)));
  const xpEarned = Math.min(1200, Math.max(15, Math.round(coinsEarned * 0.85)));

  const userRow = db
    .prepare('SELECT coins, xp, rank_rating, best_territory_pct FROM users WHERE id = ?')
    .get(userId) as { coins: number; xp: number; rank_rating: number; best_territory_pct: number };

  const newXp = userRow.xp + xpEarned;
  const newLevel = computeLevelFromXp(newXp);
  const rankDelta = GAME_MODES[modeId].isRanked ? (victory ? 24 : -14) : 0;
  const newRank = Math.max(100, userRow.rank_rating + rankDelta);
  const newBest = Math.max(userRow.best_territory_pct, peakPct);

  db.prepare(
    `UPDATE users SET
      coins = coins + ?,
      xp = ?,
      level = ?,
      rank_rating = ?,
      matches_played = matches_played + 1,
      matches_won = matches_won + ?,
      total_kills = total_kills + ?,
      total_captures = total_captures + ?,
      best_territory_pct = ?
     WHERE id = ?`,
  ).run(coinsEarned, newXp, newLevel, newRank, victory ? 1 : 0, kills, captures, newBest, userId);

  const matchId = `m_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO match_history (id, user_id, mode_id, arena_id, victory, territory_pct, peak_pct, kills, deaths, captures, duration_sec, coins_earned, xp_earned, is_online, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    matchId,
    userId,
    modeId,
    arenaId,
    victory ? 1 : 0,
    territoryPct,
    peakPct,
    kills,
    deaths,
    captures,
    durationSec,
    coinsEarned,
    xpEarned,
    isOnline ? 1 : 0,
    now,
  );

  db.prepare(
    `INSERT INTO transactions (id, user_id, tx_type, item_id, amount_coins, note, created_at)
     VALUES (?, ?, 'coin_earn', ?, ?, ?, ?)`,
  ).run(`tx_${crypto.randomBytes(5).toString('hex')}`, userId, modeId, coinsEarned, `Match ${matchId}`, now);

  // Update mission progress server-side
  const todayKey = now.slice(0, 10);
  const weekKey = `${now.slice(0, 4)}-W${getIsoWeek(new Date())}`;
  for (const m of MISSIONS_CATALOG) {
    const pKey =
      m.period === 'daily' ? todayKey : m.period === 'weekly' ? weekKey : 'career';
    let inc = 0;
    if (m.metric === 'captures') inc = captures;
    if (m.metric === 'kills') inc = kills;
    if (m.metric === 'matches') inc = 1;
    if (m.metric === 'wins') inc = victory ? 1 : 0;
    if (m.metric === 'powerups') inc = powerUpsCollected;

    if (m.metric === 'territory_peak') {
      const val = Math.floor(peakPct);
      db.prepare(
        `INSERT INTO mission_progress (user_id, mission_id, progress, claimed, period_key)
         VALUES (?, ?, ?, 0, ?)
         ON CONFLICT(user_id, mission_id, period_key) DO UPDATE SET progress = MAX(progress, excluded.progress)`,
      ).run(userId, m.id, val, pKey);
    } else if (inc > 0) {
      db.prepare(
        `INSERT INTO mission_progress (user_id, mission_id, progress, claimed, period_key)
         VALUES (?, ?, ?, 0, ?)
         ON CONFLICT(user_id, mission_id, period_key) DO UPDATE SET progress = progress + excluded.progress`,
      ).run(userId, m.id, inc, pKey);
    }
  }

  db.prepare(
    `INSERT INTO analytics_events (id, user_id, event_name, mode_id, arena_id, duration_sec, created_at)
     VALUES (?, ?, 'match_completed', ?, ?, ?, ?)`,
  ).run(`ev_${crypto.randomBytes(5).toString('hex')}`, userId, modeId, arenaId, durationSec, now);

  res.json({
    matchId,
    coinsEarned,
    xpEarned,
    user: getUserProfile(userId),
  });
});

// Shop purchase (server-validated coin deduction)
app.post('/api/shop/purchase', requireAuth, rateLimit(30), (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const cosmeticId = String(req.body?.cosmeticId || '');
  const item = COSMETICS_CATALOG.find((c) => c.id === cosmeticId);
  if (!item) {
    res.status(404).json({ error: 'Cosmetic item not found.' });
    return;
  }

  const owned = db
    .prepare('SELECT 1 FROM inventory WHERE user_id = ? AND cosmetic_id = ?')
    .get(userId, cosmeticId);
  if (owned) {
    res.status(409).json({ error: 'Item already owned.' });
    return;
  }

  const user = db.prepare('SELECT coins FROM users WHERE id = ?').get(userId) as { coins: number };
  if (user.coins < item.price) {
    res.status(400).json({ error: 'Not enough coins.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').run(item.price, userId);
  db.prepare('INSERT INTO inventory (user_id, cosmetic_id, acquired_at) VALUES (?, ?, ?)').run(
    userId,
    cosmeticId,
    now,
  );
  db.prepare(
    `INSERT INTO transactions (id, user_id, tx_type, item_id, amount_coins, note, created_at)
     VALUES (?, ?, 'coin_spend', ?, ?, ?, ?)`,
  ).run(`tx_${crypto.randomBytes(5).toString('hex')}`, userId, cosmeticId, -item.price, item.name, now);

  res.json({ user: getUserProfile(userId) });
});

// Equip owned cosmetic
app.post('/api/profile/equip', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const cosmeticId = String(req.body?.cosmeticId || '');
  const item = COSMETICS_CATALOG.find((c) => c.id === cosmeticId);
  if (!item) {
    res.status(404).json({ error: 'Cosmetic not found.' });
    return;
  }
  const owned = db
    .prepare('SELECT 1 FROM inventory WHERE user_id = ? AND cosmetic_id = ?')
    .get(userId, cosmeticId);
  if (!owned) {
    res.status(403).json({ error: 'You do not own this cosmetic yet.' });
    return;
  }

  const colMap: Record<string, string> = {
    player_skin: 'equipped_skin',
    trail_skin: 'equipped_trail',
    territory_pattern: 'equipped_pattern',
    victory_anim: 'equipped_victory',
    elimination_fx: 'equipped_elim',
    player_marker: 'equipped_marker',
    nameplate: 'equipped_nameplate',
    profile_frame: 'equipped_frame',
  };
  const col = colMap[item.category];
  db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(cosmeticId, userId);
  res.json({ user: getUserProfile(userId) });
});

// Claim mission / achievement reward
app.post('/api/missions/claim', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const missionId = String(req.body?.missionId || '');
  const def = MISSIONS_CATALOG.find((m) => m.id === missionId);
  if (!def) {
    res.status(404).json({ error: 'Mission not found.' });
    return;
  }

  const now = new Date();
  const iso = now.toISOString();
  const pKey =
    def.period === 'daily'
      ? iso.slice(0, 10)
      : def.period === 'weekly'
      ? `${iso.slice(0, 4)}-W${getIsoWeek(now)}`
      : 'career';

  const row = db
    .prepare('SELECT progress, claimed FROM mission_progress WHERE user_id = ? AND mission_id = ? AND period_key = ?')
    .get(userId, missionId, pKey) as { progress: number; claimed: number } | undefined;

  if (!row || row.progress < def.target) {
    res.status(400).json({ error: 'Mission target not completed yet.' });
    return;
  }
  if (row.claimed) {
    res.status(409).json({ error: 'Reward already claimed.' });
    return;
  }

  db.prepare(
    'UPDATE mission_progress SET claimed = 1 WHERE user_id = ? AND mission_id = ? AND period_key = ?',
  ).run(userId, missionId, pKey);

  const user = db.prepare('SELECT xp FROM users WHERE id = ?').get(userId) as { xp: number };
  const newXp = user.xp + def.rewardXp;
  db.prepare('UPDATE users SET coins = coins + ?, xp = ?, level = ? WHERE id = ?').run(
    def.rewardCoins,
    newXp,
    computeLevelFromXp(newXp),
    userId,
  );
  res.json({ user: getUserProfile(userId) });
});

// Daily & Weekly login rewards
app.post('/api/rewards/daily', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const today = new Date().toISOString().slice(0, 10);
  const row = db
    .prepare('SELECT last_daily_claim, login_streak, xp FROM users WHERE id = ?')
    .get(userId) as { last_daily_claim: string; login_streak: number; xp: number };

  if (row.last_daily_claim === today) {
    res.status(409).json({ error: 'Daily reward already claimed today.' });
    return;
  }
  const coins = 75 + Math.min(7, row.login_streak) * 15;
  const xp = 40;
  const newXp = row.xp + xp;
  db.prepare('UPDATE users SET coins = coins + ?, xp = ?, level = ?, last_daily_claim = ? WHERE id = ?').run(
    coins,
    newXp,
    computeLevelFromXp(newXp),
    today,
    userId,
  );
  res.json({ coins, xp, user: getUserProfile(userId) });
});

app.post('/api/rewards/weekly', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const now = new Date();
  const weekKey = `${now.getUTCFullYear()}-W${getIsoWeek(now)}`;
  const row = db
    .prepare('SELECT last_weekly_claim, xp, matches_played FROM users WHERE id = ?')
    .get(userId) as { last_weekly_claim: string; xp: number; matches_played: number };

  if (row.last_weekly_claim === weekKey) {
    res.status(409).json({ error: 'Weekly reward already claimed this week.' });
    return;
  }
  const coins = 250;
  const xp = 180;
  const newXp = row.xp + xp;
  db.prepare('UPDATE users SET coins = coins + ?, xp = ?, level = ?, last_weekly_claim = ? WHERE id = ?').run(
    coins,
    newXp,
    computeLevelFromXp(newXp),
    weekKey,
    userId,
  );
  res.json({ coins, xp, user: getUserProfile(userId) });
});

// Optional Rewarded Ad preview (explicitly flagged as non-production preview without AdMob/Billing SDK)
app.post('/api/monetization/rewarded-ad', requireAuth, rateLimit(6), (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const coins = 60;
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').run(coins, userId);
  db.prepare(
    `INSERT INTO transactions (id, user_id, tx_type, item_id, amount_coins, amount_usd_cents, is_verified_real_money, note, created_at)
     VALUES (?, ?, 'rewarded_ad_preview', 'ad_reward_60', ?, 0, 0, 'Preview rewarded ad completion (no live ad network connected)', ?)`,
  ).run(`tx_${crypto.randomBytes(5).toString('hex')}`, userId, coins, now);
  res.json({ coins, previewOnly: true, user: getUserProfile(userId) });
});

// Friends
app.post('/api/friends', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const friendUsername = String(req.body?.username || '').trim();
  const target = db.prepare('SELECT id FROM users WHERE username = ?').get(friendUsername) as
    | { id: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Player username not found.' });
    return;
  }
  if (target.id === userId) {
    res.status(400).json({ error: 'Cannot add yourself.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)').run(
    userId,
    target.id,
    new Date().toISOString(),
  );
  res.json({ user: getUserProfile(userId) });
});

// Real SQLite Leaderboard
app.get('/api/leaderboard', (_req, res) => {
  const topByTerritory = db
    .prepare(
      `SELECT id, username, level, rank_rating, best_territory_pct, total_kills, matches_won, matches_played
       FROM users WHERE banned = 0 AND matches_played > 0
       ORDER BY best_territory_pct DESC, matches_won DESC LIMIT 25`,
    )
    .all();
  const topByRank = db
    .prepare(
      `SELECT id, username, level, rank_rating, best_territory_pct, total_kills, matches_won, matches_played
       FROM users WHERE banned = 0
       ORDER BY rank_rating DESC, level DESC LIMIT 25`,
    )
    .all();
  res.json({ topByTerritory, topByRank });
});

// Support / Abuse reports
app.post('/api/reports', requireAuth, rateLimit(10), (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const category = String(req.body?.category || 'bug').slice(0, 40);
  const description = String(req.body?.description || '').trim().slice(0, 600);
  if (description.length < 5) {
    res.status(400).json({ error: 'Please enter a brief description (min 5 characters).' });
    return;
  }
  const id = `rep_${crypto.randomBytes(5).toString('hex')}`;
  db.prepare(
    'INSERT INTO reports (id, reporter_id, category, description, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, userId, category, description, 'open', new Date().toISOString());
  res.json({ ok: true, id });
});

// Privacy-conscious aggregated analytics event
app.post('/api/analytics/event', rateLimit(60), (req, res) => {
  const eventName = String(req.body?.eventName || '').slice(0, 50);
  if (!eventName) {
    res.status(400).json({ error: 'Missing eventName' });
    return;
  }
  db.prepare(
    `INSERT INTO analytics_events (id, user_id, event_name, mode_id, arena_id, duration_sec, meta_json, created_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `ev_${crypto.randomBytes(5).toString('hex')}`,
    eventName,
    typeof req.body?.modeId === 'string' ? req.body.modeId.slice(0, 40) : null,
    typeof req.body?.arenaId === 'string' ? req.body.arenaId.slice(0, 40) : null,
    Number.isFinite(Number(req.body?.durationSec)) ? Math.round(Number(req.body.durationSec)) : null,
    JSON.stringify(req.body?.meta || {}).slice(0, 300),
    new Date().toISOString(),
  );
  res.json({ ok: true });
});

// ---------------- OWNER-ONLY ADMIN API ----------------
app.get('/api/admin/status', (_req, res) => {
  res.json({
    claimed: isOwnerClaimed(),
    envConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
  });
});

app.post('/api/admin/claim', rateLimit(10), (req, res) => {
  if (isOwnerClaimed()) {
    res.status(409).json({ error: 'Owner passcode is already configured.' });
    return;
  }
  const passcode = String(req.body?.passcode || '');
  if (!claimOwnerPasscode(passcode)) {
    res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
    return;
  }
  const token = createSessionToken('owner_root', 'owner');
  recordAuditLog('owner_root', 'OWNER_PASSCODE_CLAIMED', null, 'Initial owner setup claimed');
  res.json({ token });
});

app.post('/api/admin/login', rateLimit(15), (req, res) => {
  const passcode = String(req.body?.passcode || '');
  if (!verifyOwnerPasscode(passcode)) {
    res.status(401).json({ error: 'Invalid owner passcode.' });
    return;
  }
  const token = createSessionToken('owner_root', 'owner');
  recordAuditLog('owner_root', 'OWNER_LOGIN', null, 'Owner logged into /admin');
  res.json({ token });
});

app.get('/api/admin/overview', requireOwner, (_req, res) => {
  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS totalUsers,
        SUM(CASE WHEN is_guest = 0 THEN 1 ELSE 0 END) AS registeredUsers,
        SUM(coins) AS totalCoinsInCirculation,
        SUM(matches_played) AS totalMatchesRecorded
       FROM users`,
    )
    .get() as Record<string, number>;

  const players = db
    .prepare(
      `SELECT id, username, email, is_guest, coins, level, rank_rating, matches_played, matches_won, banned, created_at
       FROM users ORDER BY created_at DESC LIMIT 50`,
    )
    .all();

  const recentMatches = db
    .prepare(
      `SELECT m.id, u.username, m.mode_id, m.arena_id, m.victory, m.territory_pct, m.duration_sec, m.coins_earned, m.created_at
       FROM match_history m LEFT JOIN users u ON u.id = m.user_id
       ORDER BY m.created_at DESC LIMIT 30`,
    )
    .all();

  const reports = db.prepare('SELECT * FROM reports ORDER BY created_at DESC LIMIT 30').all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 40').all();

  const txStats = db
    .prepare(
      `SELECT
        SUM(CASE WHEN tx_type = 'coin_earn' THEN amount_coins ELSE 0 END) AS coinsEarned,
        SUM(CASE WHEN tx_type = 'coin_spend' THEN ABS(amount_coins) ELSE 0 END) AS coinsSpent,
        SUM(CASE WHEN tx_type = 'rewarded_ad_preview' THEN 1 ELSE 0 END) AS rewardedAdPreviewCount,
        SUM(CASE WHEN is_verified_real_money = 1 THEN amount_usd_cents ELSE 0 END) AS verifiedRealUsdCents
       FROM transactions`,
    )
    .get() as Record<string, number>;

  const modeBreakdown = db
    .prepare(
      `SELECT mode_id, COUNT(*) AS plays, AVG(duration_sec) AS avgDuration
       FROM match_history GROUP BY mode_id ORDER BY plays DESC`,
    )
    .all();

  res.json({
    totals,
    players,
    recentMatches,
    reports,
    auditLogs,
    txStats,
    modeBreakdown,
    multiplayer: mpServer.getStats(),
    rooms: mpServer.getRoomSummaries(),
    config: {
      maintenanceMode: getAdminConfig('maintenance_mode', 'false') === 'true',
      announcement: getAdminConfig('announcement', ''),
    },
    billingHonestyNote:
      'Real-money Google Play / Stripe billing is not connected in this web preview; verified real-money payouts remain $0.00.',
  });
});

app.post('/api/admin/config', requireOwner, (req: AuthedRequest, res) => {
  const maintenanceMode = Boolean(req.body?.maintenanceMode);
  const announcement = String(req.body?.announcement || '').slice(0, 200);
  setAdminConfig('maintenance_mode', maintenanceMode ? 'true' : 'false');
  setAdminConfig('announcement', announcement);
  recordAuditLog(
    req.auth!.userId,
    'UPDATE_CONFIG',
    null,
    `maintenance=${maintenanceMode}, announcement="${announcement}"`,
  );
  res.json({ ok: true, maintenanceMode, announcement });
});

app.post('/api/admin/users/:id/ban', requireOwner, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const banned = Boolean(req.body?.banned);
  db.prepare('UPDATE users SET banned = ? WHERE id = ?').run(banned ? 1 : 0, targetId);
  recordAuditLog(req.auth!.userId, banned ? 'BAN_USER' : 'UNBAN_USER', targetId, `banned=${banned}`);
  res.json({ ok: true });
});

app.post('/api/admin/reports/:id/resolve', requireOwner, (req: AuthedRequest, res) => {
  const reportId = String(req.params.id);
  db.prepare("UPDATE reports SET status = 'resolved' WHERE id = ?").run(reportId);
  recordAuditLog(req.auth!.userId, 'RESOLVE_REPORT', reportId, 'Marked resolved');
  res.json({ ok: true });
});

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return val < min ? min : val > max ? max : val;
}

function getIsoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

const httpServer = http.createServer(app);
const mpServer = new AuthoritativeMultiplayerServer(httpServer);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build dist/index.html missing. Run npm run build.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`LOOPBOUND server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
