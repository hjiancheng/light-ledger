import { checkDbHealth } from './db';

export interface HealthBody {
  status: 'ok' | 'error';
  db: 'ok' | 'fail';
  time: string;
}

/** 真实查询数据库并返回健康状态（路由与测试共用） */
export function getHealth(): { status: number; body: HealthBody } {
  const time = new Date().toISOString();
  try {
    const ok = checkDbHealth();
    if (!ok) throw new Error('db check returned false');
    return { status: 200, body: { status: 'ok', db: 'ok', time } };
  } catch {
    return { status: 503, body: { status: 'error', db: 'fail', time } };
  }
}
