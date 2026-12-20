import crypto from 'node:crypto';
import { getSessionSecret, getSessionTtlDays } from './config';
import type { Db } from './db';
import { COOKIE_NAME, parseCookies } from './http';

const SCRYPT_KEYLEN = 64;

export interface SessionUser {
  id: number;
  email: string;
  nickname: string;
}

interface UserRow {
  id: number;
  email: string;
  nickname: string;
  password_hash: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(hash, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** 数据库里只存 token 的 HMAC，不存明文 token */
function hashToken(token: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(token).digest('hex');
}

export function toPublicUser(row: Pick<UserRow, 'id' | 'email' | 'nickname'>): SessionUser {
  return { id: row.id, email: row.email, nickname: row.nickname };
}

export function findUserByEmail(db: Db, email: string): UserRow | undefined {
  return db
    .prepare('SELECT id, email, nickname, password_hash FROM users WHERE lower(email) = ?')
    .get(email.toLowerCase()) as UserRow | undefined;
}

export function createSession(db: Db, userId: number): { token: string; expiresAt: string } {
  const ttlDays = getSessionTtlDays();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    hashToken(token),
    expiresAt,
  );
  return { token, expiresAt };
}

export function getSessionMaxAgeSeconds(): number {
  return Math.floor(getSessionTtlDays() * 24 * 60 * 60);
}

/** 校验会话 token；过期会话顺手删除 */
export function getSessionUser(db: Db, token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT s.id AS sid, s.expires_at, u.id, u.email, u.nickname
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(hashToken(token)) as
    | (SessionUser & { sid: number; expires_at: string })
    | undefined;
  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.sid);
    return null;
  }
  return { id: row.id, email: row.email, nickname: row.nickname };
}

export function deleteSessionByToken(db: Db, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

/** 从标准 Request 的 Cookie 头解析会话用户（API 路由之外的场景也可用） */
export function getSessionUserFromRequest(db: Db, request: { headers: Headers }): SessionUser | null {
  const cookies = parseCookies(request.headers.get('cookie'));
  return getSessionUser(db, cookies[COOKIE_NAME]);
}
