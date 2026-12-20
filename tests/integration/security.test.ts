import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';
import { errorResponse } from '@/lib/http';
import { api } from '../helpers/http';
import { setupTestDb } from '../helpers/env';

setupTestDb();

describe('统一错误处理与系统状态', () => {
  it('未知 API 返回 JSON 404，而不是 HTML 或 500', async () => {
    const res = await api('GET', '/api/not-exist');
    expect(res.status).toBe(404);
    expect(res.json).toEqual({ error: { code: 'API_NOT_FOUND', message: '接口不存在' } });
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });

  it('未捕获异常统一为 500，响应体不泄露内部错误信息与堆栈', () => {
    const res = errorResponse(new Error('sqlite: database password=topsecret at /opt/secret/path'));
    expect(res.status).toBe(500);
    return res.json().then((body: { error: { code: string; message: string } }) => {
      expect(body.error.code).toBe('INTERNAL_ERROR');
      const raw = JSON.stringify(body);
      expect(raw).not.toContain('topsecret');
      expect(raw).not.toContain('/opt/secret');
      expect(raw).not.toContain('at ');
      expect(raw).not.toContain('stack');
    });
  });

  it('/api/status 只返回版本与运行时长，不泄露环境变量', async () => {
    const res = await api('GET', '/api/status');
    expect(res.status).toBe(200);
    expect(res.json?.status).toBe('ok');
    expect(res.json?.version).toBeTruthy();
    expect(typeof res.json?.uptimeSeconds).toBe('number');
    expect(res.text).not.toContain('SESSION_SECRET');
    expect(res.text).not.toContain(process.env.SESSION_SECRET ?? 'never-match');
  });

  it('全局响应头包含基础安全头，且关闭 x-powered-by', async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    const headers = rules[0]!.headers;
    const map = Object.fromEntries(headers.map((h) => [h.key, h.value]));
    expect(map['X-Content-Type-Options']).toBe('nosniff');
    expect(map['X-Frame-Options']).toBe('DENY');
    expect(map['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(map['Permissions-Policy']).toContain('camera=()');
    expect(map['Permissions-Policy']).toContain('microphone=()');
  });
});
