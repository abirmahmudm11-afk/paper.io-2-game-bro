import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, ensureStarterInventory, getAdminConfig, setAdminConfig } from './db.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface AuthSession {
  userId: string;
  role: 'player' | 'owner';
  expiresAt: number;
}

const activeSessions = new Map<string, AuthSession>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function createSessionToken(userId: string, role: 'player' | 'owner'): string {
  const raw = crypto.randomBytes(24).toString('hex');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(raw).digest('hex').slice(0, 16);
  const token = `${raw}.${sig}`;
  activeSessions.set(token, {
    userId,
    role,
    expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7,
  });
  return token;
}

export function verifySessionToken(token: string | undefined): AuthSession | null {
  if (!token) return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    activeSessions.delete(token);
    return null;
  }
  return session;
}

export function revokeSessionToken(token: string): void {
  activeSessions.delete(token);
}

export function extractBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim();
}

export interface AuthedRequest extends Request {
  auth?: AuthSession;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const user = db.prepare('SELECT id, banned, role FROM users WHERE id = ?').get(session.userId) as
    | { id: string; banned: number; role: string }
    | undefined;
  if (!user) {
    res.status(401).json({ error: 'Account not found' });
    return;
  }
  if (user.banned) {
    res.status(403).json({ error: 'Account suspended' });
    return;
  }
  req.auth = session;
  next();
}

export function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session || session.role !== 'owner') {
    res.status(403).json({ error: 'Owner authorization required' });
    return;
  }
  req.auth = session;
  next();
}

export function createGuestUser(requestedName?: string): {
  user: Record<string, unknown>;
  token: string;
} {
  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const cleanBase = (requestedName || 'Runner')
    .replace(/[^a-zA-Z0-9_ -]/g, '')
    .trim()
    .slice(0, 14) || 'Runner';
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  const username = `${cleanBase}_${suffix}`;
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  db.prepare(
    `INSERT INTO users (id, username, role, is_guest, coins, xp, level, last_login_date, created_at)
     VALUES (?, ?, 'player', 1, 350, 0, 1, ?, ?)`,
  ).run(id, username, today, now);

  ensureStarterInventory(id);
  const token = createSessionToken(id, 'player');
  const user = getUserProfile(id)!;
  return { user, token };
}

export function getUserProfile(userId: string): Record<string, unknown> | null {
  const row = db
    .prepare(
      `SELECT id, username, email, role, is_guest, coins, xp, level, rank_rating,
              login_streak, last_login_date, last_daily_claim, last_weekly_claim,
              matches_played, matches_won, total_kills, total_captures, best_territory_pct,
              equipped_skin, equipped_trail, equipped_pattern, equipped_victory,
              equipped_elim, equipped_marker, equipped_nameplate, equipped_frame,
              ad_free, created_at
       FROM users WHERE id = ?`,
    )
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const inventoryRows = db
    .prepare('SELECT cosmetic_id FROM inventory WHERE user_id = ?')
    .all(userId) as Array<{ cosmetic_id: string }>;

  const missionRows = db
    .prepare('SELECT mission_id, progress, claimed, period_key FROM mission_progress WHERE user_id = ?')
    .all(userId) as Array<{ mission_id: string; progress: number; claimed: number; period_key: string }>;

  const historyRows = db
    .prepare(
      `SELECT id, mode_id, arena_id, victory, territory_pct, peak_pct, kills, deaths, captures, duration_sec, coins_earned, xp_earned, is_online, created_at
       FROM match_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
    )
    .all(userId);

  const friendsRows = db
    .prepare(
      `SELECT u.id, u.username, u.level, u.rank_rating, u.best_territory_pct
       FROM friendships f JOIN users u ON u.id = f.friend_id
       WHERE f.user_id = ?`,
    )
    .all(userId);

  return {
    ...row,
    is_guest: Boolean(row.is_guest),
    ad_free: Boolean(row.ad_free),
    inventory: inventoryRows.map((r) => r.cosmetic_id),
    missions: missionRows,
    matchHistory: historyRows,
    friends: friendsRows,
  };
}

export function isOwnerClaimed(): boolean {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return true;
  }
  return getAdminConfig('owner_password_hash', '').length > 0;
}

export function verifyOwnerPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const stored = getAdminConfig('owner_password_hash', '');
  if (!stored) return false;
  return verifyPassword(passcode, stored);
}

export function claimOwnerPasscode(passcode: string): boolean {
  if (isOwnerClaimed()) return false;
  if (passcode.trim().length < 6) return false;
  const hash = hashPassword(passcode.trim());
  setAdminConfig('owner_password_hash', hash);
  return true;
}

export function recordAuditLog(actorId: string, action: string, targetId: string | null, details: string): void {
  const id = `aud_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    'INSERT INTO audit_logs (id, actor_id, action, target_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, actorId, action, targetId, details, new Date().toISOString());
}
