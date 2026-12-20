import type { Db } from '../db';
import type { SessionUser } from '../auth';

export interface Ctx {
  request: Request;
  url: URL;
  params: Record<string, string>;
  db: Db;
  /** 需要鉴权的路由在进入 handler 前已保证非空 */
  user: SessionUser | null;
  /** 当前请求的原始会话 token（注销时使用） */
  token?: string;
  reqId: string;
}

export interface RouteDef {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  public?: boolean;
  handler: (ctx: Ctx) => Promise<Response> | Response;
}
