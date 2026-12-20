import { handleApiRequest } from '@/lib/api/router';

export interface ApiCallOptions {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
  rawBody?: string;
}

export interface ApiResult {
  status: number;
  json: Record<string, any> | null;
  text: string;
  bytes: Uint8Array;
  setCookie: string | null;
  headers: Headers;
}

/** 直接调用 API 路由入口（不启动 HTTP 服务），测试真实的路由+中间件+业务逻辑 */
export async function api(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  options: ApiCallOptions = {},
): Promise<ApiResult> {
  const headers = new Headers(options.headers ?? {});
  if (options.cookie) headers.set('cookie', options.cookie);
  let body: string | undefined;
  if (options.rawBody !== undefined) {
    headers.set('content-type', 'application/json');
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.body);
  }

  const request = new Request(`http://localhost${path}`, {
    method,
    headers,
    body: method === 'GET' ? undefined : body,
  });
  const response = await handleApiRequest(request);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // 注意：TextDecoder 默认会剥离 UTF-8 BOM，与 fetch 的 res.text() 行为一致；需要检查 BOM 请用 bytes
  const text = new TextDecoder('utf-8').decode(bytes);
  let json: Record<string, any> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, any>;
    } catch {
      json = null;
    }
  }
  return {
    status: response.status,
    json,
    text,
    bytes,
    setCookie: response.headers.get('set-cookie'),
    headers: response.headers,
  };
}

/** 从响应头提取 cookie 名=值，供后续请求的 cookie 头使用 */
export function cookieFrom(result: ApiResult): string {
  if (!result.setCookie) throw new Error('响应中没有 Set-Cookie');
  return result.setCookie.split(';')[0]!;
}

export const TEST_PASSWORD = 'Passw0rd123';

export async function registerUser(
  email: string,
  password = TEST_PASSWORD,
  nickname = '',
): Promise<{ cookie: string; userId: number; result: ApiResult }> {
  const result = await api('POST', '/api/auth/register', { body: { email, password, nickname } });
  if (result.status !== 201) throw new Error(`register failed: ${result.status} ${result.text}`);
  return { cookie: cookieFrom(result), userId: result.json!.user.id as number, result };
}
