interface RateEntry {
  failures: number[];
  blockedUntil?: number;
}

const WINDOW_MS = 60 * 1000;
const MAX_FAILURES = 5;
const BLOCK_MS = 60 * 1000;

const entries = new Map<string, RateEntry>();

function prune(entry: RateEntry, now: number): RateEntry {
  const failures = entry.failures.filter((t) => now - t < WINDOW_MS);
  return { failures, blockedUntil: entry.blockedUntil };
}

/** 同一 IP + 邮箱 1 分钟内失败 5 次后进入封禁，第 6 次即便密码正确也拒绝 */
export function isLoginRateLimited(key: string, now: number = Date.now()): boolean {
  const entry = entries.get(key);
  if (!entry) return false;
  if (entry.blockedUntil && now < entry.blockedUntil) return true;
  const pruned = prune(entry, now);
  entries.set(key, pruned);
  return false;
}

export function recordLoginFailure(key: string, now: number = Date.now()): void {
  const entry = entries.get(key) ?? { failures: [] };
  const pruned = prune(entry, now);
  pruned.failures.push(now);
  if (pruned.failures.length >= MAX_FAILURES) {
    pruned.blockedUntil = now + BLOCK_MS;
  }
  entries.set(key, pruned);
}

export function resetLoginRateLimit(key?: string): void {
  if (key === undefined) entries.clear();
  else entries.delete(key);
}
