import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config, quota } from './config.js';
import { all, get, nowIso, newId, run } from './db.js';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  plan: 'free' | 'premium';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
      guestId?: string;
    }
  }
}

const SESSION_COOKIE = 'vm_session';
const GUEST_COOKIE = 'vm_guest';

/* ------------------------------- passwords ------------------------------- */

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$16384$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, nRaw, salt, hash] = stored.split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const N = Number(nRaw) || 16384;
    const derived = crypto.scryptSync(password, salt, 64, { N, r: 8, p: 1 });
    const expected = Buffer.from(hash, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/* -------------------------------- sessions -------------------------------- */

interface TokenPayload {
  sub: string;
  exp: number;
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signToken(userId: string, days = config.sessionDays): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: TokenPayload = {
    sub: userId,
    exp: Math.floor(Date.now() / 1000) + days * 86400,
  };
  const body = b64url(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(`${header}.${body}`)
    .digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.sub || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, userId: string) {
  res.cookie(SESSION_COOKIE, signToken(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction && process.env.COOKIE_INSECURE !== 'true',
    maxAge: config.sessionDays * 86400 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/* ------------------------------ user loading ------------------------------ */

export function loadUser(userId: string): SessionUser | null {
  const row = get<{
    id: string;
    email: string;
    name: string;
    role: string;
    plan: string | null;
  }>(
    `SELECT u.id, u.email, u.name, u.role, p.plan
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.id = ?`,
    [userId],
  );
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === 'admin' ? 'admin' : 'user',
    plan: row.plan === 'premium' ? 'premium' : 'free',
  };
}

/** Resolves the session cookie (and a stable guest id) for every request. */
export function sessionMiddleware(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string') {
    const payload = verifyToken(token);
    if (payload) {
      const user = loadUser(payload.sub);
      if (user) req.user = user;
    }
  }
  if (!req.user) {
    let guestId = req.cookies?.[GUEST_COOKIE];
    if (typeof guestId !== 'string' || !/^[a-f0-9-]{16,64}$/i.test(guestId)) {
      guestId = crypto.randomUUID();
      res.cookie(GUEST_COOKIE, guestId, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 365 * 86400 * 1000,
        path: '/',
      });
    }
    req.guestId = guestId;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'auth_required', message: 'Please sign in to continue.' });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'auth_required', message: 'Please sign in to continue.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'forbidden', message: 'Administrator access is required.' });
    return;
  }
  next();
}

/* ------------------------------- user records ------------------------------ */

export function createUser(email: string, password: string, name: string, role: 'user' | 'admin' = 'user') {
  const id = newId();
  const createdAt = nowIso();
  run('INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    id,
    email.toLowerCase(),
    hashPassword(password),
    name,
    role,
    createdAt,
  ]);
  run(
    'INSERT INTO profiles (id, user_id, display_name, plan, plan_status, locale, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [newId(), id, name, 'free', 'active', 'te-IN', createdAt],
  );
  run('INSERT INTO subscriptions (id, user_id, plan, status, started_at, note) VALUES (?, ?, ?, ?, ?, ?)', [
    newId(),
    id,
    'free',
    'active',
    createdAt,
    'Default free plan. Payment processing is not configured.',
  ]);
  return loadUser(id)!;
}

/** First registered account becomes admin when no ADMIN_EMAILS allowlist is set. */
export function resolveRole(email: string): 'user' | 'admin' {
  const lower = email.toLowerCase();
  if (config.adminEmails.length > 0) {
    return config.adminEmails.includes(lower) ? 'admin' : 'user';
  }
  const count = get<{ c: number }>('SELECT COUNT(*) as c FROM users');
  return (count?.c ?? 0) === 0 ? 'admin' : 'user';
}

export function usageToday(user: SessionUser | undefined, guestId: string | undefined) {
  const plan = user?.plan === 'premium' ? quota.premium : quota.free;
  const since = new Date(Date.now() - 86400 * 1000).toISOString();
  const rows = all<{ chars: number }>(
    user
      ? "SELECT chars FROM usage_records WHERE user_id = ? AND kind = 'generation' AND created_at > ?"
      : "SELECT chars FROM usage_records WHERE guest_id = ? AND kind = 'generation' AND created_at > ?",
    [user ? user.id : guestId ?? '', since],
  );
  const generations = rows.length;
  const chars = rows.reduce((sum, r) => sum + (r.chars || 0), 0);
  if (user) {
    return {
      generationsToday: generations,
      charsToday: chars,
      dailyGenerations: plan.dailyGenerations,
      dailyChars: plan.dailyChars,
      maxCharsPerGeneration: plan.maxCharsPerGeneration,
    };
  }
  return {
    generationsToday: generations,
    charsToday: chars,
    dailyGenerations: config.guest.dailyGenerations,
    dailyChars: config.guest.maxChars,
    maxCharsPerGeneration: config.guest.maxChars,
  };
}

export function recordUsage(
  user: SessionUser | undefined,
  guestId: string | undefined,
  chars: number,
  kind = 'generation',
) {
  run('INSERT INTO usage_records (id, user_id, guest_id, kind, chars, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    newId(),
    user ? user.id : null,
    user ? null : guestId ?? null,
    kind,
    chars,
    nowIso(),
  ]);
}

export const cookies = { SESSION_COOKIE, GUEST_COOKIE };
