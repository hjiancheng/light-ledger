import { logger } from './logger';

export const COOKIE_NAME = 'qj_session';

export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown): AppError =>
  new AppError(400, 'VALIDATION_ERROR', message, details);

export const unauthorized = (message = '请先登录'): AppError =>
  new AppError(401, 'UNAUTHENTICATED', message);

export const notFound = (code: string, message: string): AppError => new AppError(404, code, message);

export const conflict = (code: string, message: string): AppError => new AppError(409, code, message);

export function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, init);
}

export function errorResponse(err: unknown): Response {
  if (err instanceof AppError) {
    return Response.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details === undefined ? {} : { details: err.details }),
        },
      },
      { status: err.status },
    );
  }

  // zod v3: ZodError 有 name + issues
  if (err && typeof err === 'object' && (err as { name?: string }).name === 'ZodError') {
    const issues = (err as { issues?: Array<{ path?: unknown[]; message?: string }> }).issues ?? [];
    return Response.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: issues[0]?.message ?? '参数校验失败',
          details: issues.map((issue) => ({
            field: Array.isArray(issue.path) ? issue.path.join('.') : undefined,
            message: issue.message,
          })),
        },
      },
      { status: 400 },
    );
  }

  logger.error('unhandled error', { error: err instanceof Error ? err.stack ?? err.message : String(err) });
  return Response.json(
    { error: { code: 'INTERNAL_ERROR', message: '服务器开小差了，请稍后再试' } },
    { status: 500 },
  );
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export function isSecureCookie(): boolean {
  return process.env.NODE_ENV === 'production' && (process.env.APP_URL ?? '').startsWith('https://');
}

export function serializeSessionCookie(token: string, maxAgeSeconds: number): string {
  const secure = isSecureCookie() ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = isSecureCookie() ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

/** 兼容标准 Request 与 NextRequest */
type RequestLike = { headers: Headers };

export function getClientIp(request: RequestLike): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return request.headers.get('x-real-ip') ?? 'local';
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > 100 * 1024) {
    throw badRequest('请求体过大');
  }
  const text = await request.text();
  if (text.length > 100 * 1024) throw badRequest('请求体过大');
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw badRequest('请求体不是合法的 JSON');
  }
}
