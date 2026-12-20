import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const OUT_DIR = path.resolve('docs/evidence/responsive');

/**
 * 375 / 768 / 1280 三个宽度逐一过关键页面：
 * 断言无横向溢出，并把真实浏览器截图留档到 docs/evidence/responsive/。
 */
test('375 / 768 / 1280 三个宽度：页面无横向滚动并截图留档', async ({ browser }) => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  for (const width of [375, 768, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 375 ? 812 : 900 },
      locale: 'zh-CN',
    });
    const page = await context.newPage();

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: '轻记 LightLedger' })).toBeVisible();
    await page.screenshot({ path: path.join(OUT_DIR, `login-${width}.png`) });

    await page.getByRole('button', { name: '一键填入' }).click();
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/transactions$/);

    const pages: Array<{ name: string; url: string; heading: string }> = [
      { name: 'transactions', url: '/transactions', heading: '账单明细' },
      { name: 'add', url: '/add', heading: '记一笔' },
      { name: 'stats', url: '/stats', heading: '统计与预算' },
      { name: 'categories', url: '/categories', heading: '分类管理' },
      { name: 'settings', url: '/settings', heading: '设置' },
    ];

    for (const item of pages) {
      await page.goto(item.url);
      await expect(page.getByRole('heading', { name: item.heading, exact: true })).toBeVisible();
      // 等客户端数据渲染完成再截图（避免截到加载中）
      if (item.name === 'transactions') {
        await expect(page.getByText('食堂午饭')).toBeVisible();
      } else if (item.name === 'add') {
        await page.waitForFunction(() => document.querySelectorAll('#category option').length > 0);
      } else if (item.name === 'stats') {
        await expect(page.getByText('财务健康度')).toBeVisible({ timeout: 15_000 });
      } else if (item.name === 'categories') {
        await expect(page.getByText('餐饮').first()).toBeVisible();
      } else if (item.name === 'settings') {
        await expect(page.getByText('AI 大模型')).toBeVisible();
      }

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${item.name} 在 ${width}px 宽度出现横向滚动`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(OUT_DIR, `${item.name}-${width}.png`) });
    }

    await context.close();
  }
});
