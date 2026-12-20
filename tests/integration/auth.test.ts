import { describe, expect, it } from 'vitest';
import { api, cookieFrom, registerUser, TEST_PASSWORD } from '../helpers/http';
import { setupTestDb } from '../helpers/env';

setupTestDb();

describe('认证、会话与限流（FR-1）', () => {
  it('注册成功返回 201、种下 HttpOnly 会话 Cookie，且不泄露密码', async () => {
    const res = await api('POST', '/api/auth/register', {
      body: { email: '  Alice@Example.com ', password: TEST_PASSWORD, nickname: '小艾' },
    });
    expect(res.status).toBe(201);
    expect(res.json?.user).toMatchObject({ email: 'alice@example.com', nickname: '小艾' });
    expect(JSON.stringify(res.json)).not.toMatch(/password/i);
    expect(res.setCookie).toMatch(/^qj_session=/);
    expect(res.setCookie).toContain('HttpOnly');
    expect(res.setCookie).toContain('SameSite=Lax');

    const me = await api('GET', '/api/auth/me', { cookie: cookieFrom(res) });
    expect(me.status).toBe(200);
    expect(me.json?.user.email).toBe('alice@example.com');
  });

  it('拒绝非法邮箱与弱密码（400）', async () => {
    const badEmail = await api('POST', '/api/auth/register', {
      body: { email: 'not-an-email', password: TEST_PASSWORD },
    });
    expect(badEmail.status).toBe(400);
    expect(badEmail.json?.error.code).toBe('VALIDATION_ERROR');

    const shortPwd = await api('POST', '/api/auth/register', {
      body: { email: 'bob@example.com', password: '1234567' },
    });
    expect(shortPwd.status).toBe(400);

    const onlyLetters = await api('POST', '/api/auth/register', {
      body: { email: 'bob@example.com', password: 'abcdefgh' },
    });
    expect(onlyLetters.status).toBe(400);
    expect(onlyLetters.json?.error.code).toBe('VALIDATION_ERROR');
  });

  it('重复邮箱（不区分大小写）返回 409 EMAIL_TAKEN', async () => {
    await registerUser('carol@example.com');
    const dup = await api('POST', '/api/auth/register', {
      body: { email: 'CAROL@example.com', password: TEST_PASSWORD },
    });
    expect(dup.status).toBe(409);
    expect(dup.json?.error.code).toBe('EMAIL_TAKEN');
  });

  it('注册后自动拥有默认分类（支出 6 个、收入 4 个）', async () => {
    const { cookie } = await registerUser('cats@example.com');
    const res = await api('GET', '/api/categories', { cookie });
    expect(res.status).toBe(200);
    const list = res.json?.data as Array<{ name: string; type: string }>;
    expect(list.filter((c) => c.type === 'expense').map((c) => c.name)).toEqual([
      '餐饮',
      '交通',
      '购物',
      '学习',
      '娱乐',
      '其他',
    ]);
    expect(list.filter((c) => c.type === 'income').map((c) => c.name)).toEqual([
      '生活费',
      '兼职',
      '奖学金',
      '其他',
    ]);
  });

  it('登录：错误密码 401，正确密码 200；登出后旧 Cookie 失效', async () => {
    const { cookie } = await registerUser('dave@example.com');

    const wrong = await api('POST', '/api/auth/login', {
      body: { email: 'dave@example.com', password: 'WrongPass123' },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.json?.error.code).toBe('INVALID_CREDENTIALS');

    const ok = await api('POST', '/api/auth/login', {
      body: { email: 'DAVE@example.com', password: TEST_PASSWORD },
    });
    expect(ok.status).toBe(200);
    expect(ok.json?.user.email).toBe('dave@example.com');
    const loginCookie = cookieFrom(ok);

    const logout = await api('POST', '/api/auth/logout', { cookie: loginCookie });
    expect(logout.status).toBe(204);
    expect(logout.setCookie).toMatch(/Max-Age=0/);

    const meAfter = await api('GET', '/api/auth/me', { cookie: loginCookie });
    expect(meAfter.status).toBe(401);

    // 重新注册的那个旧会话也仍然有效，说明登出只销毁当前会话
    const meOld = await api('GET', '/api/auth/me', { cookie });
    expect(meOld.status).toBe(200);
  });

  it('未登录访问受保护接口返回 401 UNAUTHENTICATED', async () => {
    const me = await api('GET', '/api/auth/me');
    expect(me.status).toBe(401);
    expect(me.json?.error.code).toBe('UNAUTHENTICATED');

    const protectedRes = await api('GET', '/api/categories');
    expect(protectedRes.status).toBe(401);
  });

  it('登录失败 5 次后第 6 次即便密码正确也返回 429 RATE_LIMITED', async () => {
    await registerUser('erin@example.com');
    for (let i = 0; i < 5; i += 1) {
      const fail = await api('POST', '/api/auth/login', {
        body: { email: 'erin@example.com', password: 'WrongPass123' },
        headers: { 'x-forwarded-for': '203.0.113.9' },
      });
      expect(fail.status).toBe(401);
    }
    const blocked = await api('POST', '/api/auth/login', {
      body: { email: 'erin@example.com', password: TEST_PASSWORD },
      headers: { 'x-forwarded-for': '203.0.113.9' },
    });
    expect(blocked.status).toBe(429);
    expect(blocked.json?.error.code).toBe('RATE_LIMITED');
  });

  it('非法 JSON 请求体返回 400', async () => {
    const res = await api('POST', '/api/auth/login', { rawBody: '{bad json' });
    expect(res.status).toBe(400);
    expect(res.json?.error.code).toBe('VALIDATION_ERROR');
  });
});
