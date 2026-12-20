import { z } from 'zod';
import {
  createSession,
  deleteSessionByToken,
  findUserByEmail,
  hashPassword,
  toPublicUser,
  verifyPassword,
  type SessionUser,
} from '../auth';
import { getSessionTtlDays } from '../config';
import { insertDefaultCategories } from '../default-categories';
import {
  AppError,
  clearSessionCookie,
  conflict,
  getClientIp,
  jsonResponse,
  readJsonBody,
  serializeSessionCookie,
} from '../http';
import { isLoginRateLimited, recordLoginFailure, resetLoginRateLimit } from '../login-rate-limit';
import type { Ctx, RouteDef } from './types';

const registerSchema = z.object({
  email: z
    .string({ required_error: '请输入邮箱' })
    .trim()
    .min(1, '请输入邮箱')
    .max(254, '邮箱过长')
    .email('邮箱格式不正确'),
  password: z
    .string({ required_error: '请输入密码' })
    .min(8, '密码至少 8 位')
    .max(72, '密码过长')
    .regex(/[A-Za-z]/, '密码需要包含字母')
    .regex(/\d/, '密码需要包含数字'),
  nickname: z.string().trim().max(20, '昵称最多 20 个字符').optional(),
});

const loginSchema = z.object({
  email: z.string({ required_error: '请输入邮箱' }).trim().min(1, '请输入邮箱').max(254, '邮箱过长'),
  password: z.string({ required_error: '请输入密码' }).min(1, '请输入密码').max(72, '密码过长'),
});

function isUniqueConstraintError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? '';
  return code.startsWith('SQLITE_CONSTRAINT');
}

function sessionCookie(token: string): Record<string, string> {
  const maxAge = Math.floor(getSessionTtlDays() * 24 * 60 * 60);
  return { 'Set-Cookie': serializeSessionCookie(token, maxAge) };
}

function requireUser(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', '请先登录');
  return user;
}

export const authRoutes: RouteDef[] = [
  {
    method: 'POST',
    path: '/api/auth/register',
    public: true,
    handler: async (ctx: Ctx) => {
      const body = registerSchema.parse(await readJsonBody(ctx.request));
      const email = body.email.toLowerCase();

      if (findUserByEmail(ctx.db, email)) {
        throw conflict('EMAIL_TAKEN', '该邮箱已注册');
      }

      const passwordHash = hashPassword(body.password);
      const nickname = body.nickname?.trim() || email.split('@')[0]!.slice(0, 20);

      let userId: number;
      try {
        const info = ctx.db
          .prepare('INSERT INTO users (email, password_hash, nickname) VALUES (?, ?, ?)')
          .run(email, passwordHash, nickname);
        userId = Number(info.lastInsertRowid);
        insertDefaultCategories(ctx.db, userId);
      } catch (error) {
        if (isUniqueConstraintError(error)) throw conflict('EMAIL_TAKEN', '该邮箱已注册');
        throw error;
      }

      const session = createSession(ctx.db, userId);
      return jsonResponse(
        { user: { id: userId, email, nickname } },
        { status: 201, headers: sessionCookie(session.token) },
      );
    },
  },
  {
    method: 'POST',
    path: '/api/auth/login',
    public: true,
    handler: async (ctx: Ctx) => {
      const body = loginSchema.parse(await readJsonBody(ctx.request));
      const email = body.email.toLowerCase();
      const rateKey = `${getClientIp(ctx.request)}:${email}`;

      if (isLoginRateLimited(rateKey)) {
        throw new AppError(429, 'RATE_LIMITED', '尝试过于频繁，请 1 分钟后再试');
      }

      const row = findUserByEmail(ctx.db, email);
      if (!row || !verifyPassword(body.password, row.password_hash)) {
        recordLoginFailure(rateKey);
        throw new AppError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
      }

      resetLoginRateLimit(rateKey);
      const session = createSession(ctx.db, row.id);
      return jsonResponse({ user: toPublicUser(row) }, { status: 200, headers: sessionCookie(session.token) });
    },
  },
  {
    method: 'POST',
    path: '/api/auth/logout',
    handler: async (ctx: Ctx) => {
      requireUser(ctx.user);
      if (ctx.token) deleteSessionByToken(ctx.db, ctx.token);
      return new Response(null, {
        status: 204,
        headers: { 'Set-Cookie': clearSessionCookie() },
      });
    },
  },
  {
    method: 'GET',
    path: '/api/auth/me',
    handler: async (ctx: Ctx) => jsonResponse({ user: requireUser(ctx.user) }),
  },
];
