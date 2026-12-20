import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { closeAllDbs } from '@/lib/db';
import { resetLoginRateLimit } from '@/lib/login-rate-limit';
import { resetAiTestRateLimit } from '@/lib/ai-test-rate-limit';

/** 每个用例独立的临时 SQLite 数据库 + 测试环境变量 */
export function setupTestDb(): void {
  let tmpDir = '';
  let prev: Record<string, string | undefined> = {};

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightledger-'));
    prev = {
      DATABASE_PATH: process.env.DATABASE_PATH,
      SESSION_SECRET: process.env.SESSION_SECRET,
      LLM_MOCK: process.env.LLM_MOCK,
      LLM_API_KEY: process.env.LLM_API_KEY,
      LLM_BASE_URL: process.env.LLM_BASE_URL,
      LLM_TIMEOUT_MS: process.env.LLM_TIMEOUT_MS,
      AI_RATE_LIMIT_PER_HOUR: process.env.AI_RATE_LIMIT_PER_HOUR,
      AI_CUSTOM_API_HOSTS: process.env.AI_CUSTOM_API_HOSTS,
      APP_URL: process.env.APP_URL,
      TRUSTED_ORIGINS: process.env.TRUSTED_ORIGINS,
    };
    process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite');
    process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef';
    process.env.LLM_MOCK = '1';
    delete process.env.LLM_API_KEY;
    delete process.env.AI_CUSTOM_API_HOSTS;
    delete process.env.APP_URL;
    delete process.env.TRUSTED_ORIGINS;
    closeAllDbs();
    resetLoginRateLimit();
    resetAiTestRateLimit();
  });

  afterEach(() => {
    closeAllDbs();
    resetLoginRateLimit();
    resetAiTestRateLimit();
    for (const [key, value] of Object.entries(prev)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
}
