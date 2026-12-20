import { defineConfig } from '@playwright/test';

/**
 * 端到端冒烟测试配置：
 * - 使用生产构建（先 npm run build）在 127.0.0.1:3100 启动独立实例与独立数据库 data/e2e.sqlite
 * - 默认使用 Playwright 自带 Chromium（CI 中 npx playwright install chromium）；
 *   本机无浏览器时可设置 PW_CHANNEL=chrome 或 PW_CHANNEL=msedge 使用已安装的浏览器
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3100',
    channel: process.env.PW_CHANNEL || undefined,
    headless: true,
    viewport: { width: 1280, height: 900 },
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node scripts/e2e-reset.mjs && npm run seed && npm run start:e2e',
    url: 'http://127.0.0.1:3100/health',
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      NODE_ENV: 'production',
      PORT: '3100',
      DATABASE_PATH: './data/e2e.sqlite',
      SESSION_SECRET: 'e2e-only-session-secret-0123456789abcdef',
      APP_URL: 'http://127.0.0.1:3100',
      LLM_MOCK: '1',
      AI_RATE_LIMIT_PER_HOUR: '100',
      AI_CUSTOM_API_HOSTS: '',
    },
  },
});
