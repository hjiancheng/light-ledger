import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';
import { errorResponse } from '@/lib/http';
import { api, registerUser } from '../helpers/http';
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
    expect(map['Strict-Transport-Security']).toBe('max-age=31536000; includeSubDomains');
  });
});

describe('CSRF 来源校验（写请求）', () => {
  it('跨站 Origin / cross-site Fetch Metadata 的写请求返回 403，同源与无 Origin 客户端正常；GET 不受影响', async () => {
    const { cookie } = await registerUser('csrf1@example.com');

    const cross = await api('POST', '/api/categories', {
      cookie,
      headers: { origin: 'https://evil.example.com' },
      body: { name: '跨站分类', type: 'expense' },
    });
    expect(cross.status).toBe(403);
    expect(cross.json?.error.code).toBe('CSRF_ORIGIN_MISMATCH');

    const metadata = await api('POST', '/api/categories', {
      cookie,
      headers: { 'sec-fetch-site': 'cross-site' },
      body: { name: '跨站分类2', type: 'expense' },
    });
    expect(metadata.status).toBe(403);
    expect(metadata.json?.error.code).toBe('CSRF_ORIGIN_MISMATCH');

    const sameOrigin = await api('POST', '/api/categories', {
      cookie,
      headers: { origin: 'http://localhost' },
      body: { name: '同源分类', type: 'expense' },
    });
    expect(sameOrigin.status).toBe(201);

    const noOrigin = await api('POST', '/api/categories', {
      cookie,
      body: { name: '无Origin客户端', type: 'expense' },
    });
    expect(noOrigin.status).toBe(201);

    const safeGet = await api('GET', '/api/categories', {
      cookie,
      headers: { origin: 'https://evil.example.com' },
    });
    expect(safeGet.status).toBe(200);
  });

  it('反向代理场景：Fetch Metadata same-origin 或配置 APP_URL / TRUSTED_ORIGINS 时放行同源写请求，同站跨源仍拒绝', async () => {
    const body = { email: 'proxy@example.com', password: 'Passw0rd123' };
    const headers = { origin: 'https://preview.example.com', 'sec-fetch-site': 'same-origin' };
    const viaFetchMetadata = await api('POST', '/api/auth/login', { headers, body });
    expect(viaFetchMetadata.status).toBe(401); // 已通过 CSRF 校验，进入登录校验

    process.env.APP_URL = 'https://preview.example.com';
    const viaAppUrl = await api('POST', '/api/auth/login', {
      headers: { origin: 'https://preview.example.com' },
      body,
    });
    expect(viaAppUrl.status).toBe(401);

    process.env.TRUSTED_ORIGINS = 'https://app.example.com, https://www.example.com';
    const viaTrusted = await api('POST', '/api/auth/login', {
      headers: { origin: 'https://app.example.com' },
      body,
    });
    expect(viaTrusted.status).toBe(401);

    const sameSiteCrossOrigin = await api('POST', '/api/auth/login', {
      headers: { origin: 'https://evil.example.com', 'sec-fetch-site': 'same-site' },
      body,
    });
    expect(sameSiteCrossOrigin.status).toBe(403);
    expect(sameSiteCrossOrigin.json?.error.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('登录接口同样阻止跨站提交（防止登录 CSRF）', async () => {
    const res = await api('POST', '/api/auth/login', {
      headers: { origin: 'https://evil.example.com' },
      body: { email: 'demo@qingji.app', password: 'whatever' },
    });
    expect(res.status).toBe(403);
    expect(res.json?.error.code).toBe('CSRF_ORIGIN_MISMATCH');
  });
});
