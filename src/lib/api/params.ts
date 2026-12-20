import { notFound } from '../http';

/** 解析路径参数中的数字 ID；非法则按该资源「不存在」返回 404 */
export function parseId(raw: string | undefined, code: string, message: string): number {
  if (!raw || !/^\d+$/.test(raw)) throw notFound(code, message);
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound(code, message);
  return id;
}
