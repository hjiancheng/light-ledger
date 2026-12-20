import { defineConfig } from "@playwright/test";

/**
 * 真实大模型模式端到端测试配置（本地 OpenAI 兼容桩，不访问外部网络）：
 * - 独立端口 3101 + 独立数据库 data/e2e-llm.sqlite
 * - 应用以 LLM_MOCK=0 + LLM_BASE_URL 指向本地桩（脚本 scripts/e2e-llm-stub.mjs，9392 端口）
 * - 运行前需已有构建产物：npm run build（或 npm run test:e2e:llm 会先构建）
 * - 本机无 Playwright Chromium 时可设置 PW_CHANNEL=chrome / msedge
 */
export default defineConfig({
  testDir: "./tests/e2e-llm",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  outputDir: "test-results-llm",
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3101",
    channel: process.env.PW_CHANNEL || undefined,
    headless: true,
    viewport: { width: 1280, height: 900 },
    locale: "zh-CN",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node scripts/e2e-llm-stub.mjs",
      url: "http://127.0.0.1:9392/health",
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
    },
    {
      command:
        "node scripts/e2e-reset.mjs && npm run seed && npm run start:e2e:llm",
      url: "http://127.0.0.1:3101/health",
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        NODE_ENV: "production",
        PORT: "3101",
        DATABASE_PATH: "./data/e2e-llm.sqlite",
        SESSION_SECRET: "e2e-llm-session-secret-0123456789abcdef",
        APP_URL: "http://127.0.0.1:3101",
        LLM_MOCK: "0",
        LLM_API_KEY: "test-e2e-llm-key-0123456789abcdef",
        LLM_BASE_URL: "http://127.0.0.1:9392",
        LLM_MODEL: "stub-model",
        LLM_TIMEOUT_MS: "5000",
        AI_RATE_LIMIT_PER_HOUR: "100",
        AI_CUSTOM_API_HOSTS: "",
      },
    },
  ],
});
