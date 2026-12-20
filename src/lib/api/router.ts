import { randomUUID } from 'node:crypto';
import { getSessionUser } from '../auth';
import { openDb } from '../db';
import { COOKIE_NAME, errorResponse, notFound, parseCookies, unauthorized } from '../http';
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
  } catch {
    // 某些不可变响应头场景：忽略，不影响主流程
  }
  return res;
}
