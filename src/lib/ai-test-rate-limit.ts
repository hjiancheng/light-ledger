/**
 * 「测试连接」限流：单实例内存滑动窗口（每用户 10 分钟最多 5 次）。
 * 与登录限流一样属于单进程计数：重启清零、多实例不共享；多实例部署需替换为 Redis 等共享存储。
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const attempts = new Map<number, number[]>();

export function checkAiTestRateLimit(userId: number, now = Date.now()): boolean {
  const cutoff = now - WINDOW_MS;
  const recent = (attempts.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= MAX_ATTEMPTS) {
    attempts.set(userId, recent);
    return false;
  }
  recent.push(now);
  attempts.set(userId, recent);
  return true;
}

export function resetAiTestRateLimit(): void {
  attempts.clear();
}
