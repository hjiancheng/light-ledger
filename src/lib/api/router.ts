import { randomUUID } from 'node:crypto';
import { getSessionUser } from '../auth';
import { openDb } from '../db';
import { AppError, COOKIE_NAME, errorResponse, notFound, parseCookies, unauthorized } from '../http';
import { logger } from '../logger';
import { aiRoutes } from './ai-routes';
import { aiSettingsRoutes } from './ai-settings-routes';
import { authRoutes } from './auth-routes';
import { budgetRoutes } from './budget-routes';
import { categoryRoutes } from './category-routes';
import { statsRoutes } from './stats-routes';
import { systemRoutes } from './system-routes';
import { transactionRoutes } from './transaction-routes';
import type { Ctx, RouteDef } from './types';

const routeDefs: RouteDef[] = [
  ...authRoutes,
  ...categoryRoutes,
  ...transactionRoutes,
  ...budgetRoutes,
  ...statsRoutes,
  ...aiRoutes,
  ...aiSettingsRoutes,
  ...systemRoutes,
];


function isSameOriginRequest(request: Request, url: URL): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    // 部分浏览器跨站写请求可能不带 Origin：以后退的 Fetch Metadata 兜底
    return request.headers.get('sec-fetch-site') !== 'cross-site';
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const hosts = [request.headers.get('x-forwarded-host'), request.headers.get('host'), url.host]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().toLowerCase());
  if (hosts.includes(parsed.host.toLowerCase())) return true;
  const appUrl = process.env.APP_URL;
  if (appUrl) {
    try {
      if (new URL(appUrl).origin === parsed.origin) return true;
    } catch {
      // APP_URL 配置非法时忽略，仅按同源 Host 判断
    }
  }
  return false;
}

interface CompiledRoute extends RouteDef {
  regex: RegExp;
  keys: string[];
}

function compile(route: RouteDef): CompiledRoute {
  const keys: string[] = [];
  const pattern = route.path
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        keys.push(segment.slice(1));
        return '([^/]+)';
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { ...route, regex: new RegExp(`^${pattern}$`), keys };
}

const compiledRoutes = routeDefs.map(compile);

/**
 * 所有 /api/* 请求的统一入口：
 * 路由匹配 → 会话鉴权 → 业务处理 → 统一错误格式 → 结构化请求日志
 */
export async function handleApiRequest(request: Request): Promise<Response> {
  const startedAt = Date.now();
  const reqId = randomUUID();
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  let status = 500;
  let uid: number | null = null;

  try {
    // CSRF 防护：所有写方法（POST/PUT/PATCH/DELETE）校验 Origin / Fetch Metadata，跨站请求直接 403
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !isSameOriginRequest(request, url)) {
      const res = errorResponse(new AppError(403, 'CSRF_ORIGIN_MISMATCH', '请求来源校验失败'));
      status = res.status;
      return tagResponse(res, reqId);
    }

    const match = compiledRoutes.find(
      (route) => route.method === method && route.regex.test(url.pathname),
    );
    if (!match) {
      const res = errorResponse(notFound('API_NOT_FOUND', '接口不存在'));
      status = res.status;
      return tagResponse(res, reqId);
    }

    const execResult = match.regex.exec(url.pathname) as RegExpExecArray;
    const params: Record<string, string> = {};
    match.keys.forEach((key, index) => {
      params[key] = decodeURIComponent(execResult[index + 1] ?? '');
    });

    const db = openDb();
    let user = null;
    let token: string | undefined;

    if (!match.public) {
      const cookies = parseCookies(request.headers.get('cookie'));
      token = cookies[COOKIE_NAME];
      user = getSessionUser(db, token);
      if (!user) {
        const res = errorResponse(unauthorized());
        status = res.status;
        return tagResponse(res, reqId);
      }
      uid = user.id;
    }

    const ctx: Ctx = { request, url, params, db, user, token, reqId };
    const res = await match.handler(ctx);
    status = res.status;
    return tagResponse(res, reqId);
  } catch (error) {
    const res = errorResponse(error);
    status = res.status;
    return tagResponse(res, reqId);
  } finally {
    logger.info('api_request', {
      reqId,
      method,
      path: url.pathname,
      status,
      uid,
      ms: Date.now() - startedAt,
    });
  }
}

function tagResponse(res: Response, reqId: string): Response {
  try {
    res.headers.set('x-request-id', reqId);
    res.headers.set('X-Content-Type-Options', 'nosniff');
    if (process.env.NODE_ENV === 'production') {
      res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
  } catch {
    // 某些不可变响应头场景：忽略，不影响主流程
  }
  return res;
}
