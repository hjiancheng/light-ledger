import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSessionUser, type SessionUser } from './auth';
import { openDb } from './db';
import { COOKIE_NAME } from './http';

/** 服务端页面读取当前登录用户（Server Component 用） */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return getSessionUser(openDb(), token);
}

/** 受保护页面入口：未登录直接跳转登录页 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}
