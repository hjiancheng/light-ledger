import { expect, test, type Page } from '@playwright/test';

async function loginAsDemo(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: '一键填入' }).click();
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(page.getByRole('heading', { name: '账单明细' })).toBeVisible();
}

async function expectWhiteBackground(page: Page, label: string): Promise<void> {
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg, `${label} body 背景应为纯白`).toBe('rgb(255, 255, 255)');
}

test.describe('轻记端到端冒烟', () => {
  test('登录 → 白底简约页面可访问，统计页旧的规则提示已移除，键盘 Tab 焦点可见', async ({ page }) => {
    await page.goto('/login');
    await expectWhiteBackground(page, '登录页');
    await loginAsDemo(page);

    await page.goto('/transactions');
    await expectWhiteBackground(page, '账单页');
    await expect(page.getByText('食堂午饭')).toBeVisible();

    await page.goto('/stats');
    await expect(page.getByRole('heading', { name: '统计与预算' })).toBeVisible();
    await expect(page.getByText('AI 账单分析')).toBeVisible();
    await expect(page.getByRole('heading', { name: '支付方式分布' })).toBeVisible();
    await expect(page.getByText('微信支付').first()).toBeVisible();
    await expect(page.getByText('当前为本地规则分析模式', { exact: false })).toHaveCount(0);
    await expect(page.getByRole('link', { name: '模型设置' })).toBeVisible();
    await expect(page.getByText('财务健康度')).toBeVisible({ timeout: 15_000 });
    await expectWhiteBackground(page, '统计页');

    await page.goto('/categories');
    await expect(page.getByRole('heading', { name: '分类管理' })).toBeVisible();
    await expect(page.getByText('餐饮').first()).toBeVisible();
    await expectWhiteBackground(page, '分类页');

    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: '设置', exact: true })).toBeVisible();
    await expect(page.getByText('AI 大模型')).toBeVisible();
    await expect(page.getByText('设置加载中')).toHaveCount(0);
    await expectWhiteBackground(page, '设置页');

    // 键盘 Tab 焦点可见性（冒烟级检查）
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      return { tag: el.tagName, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
    });
    expect(focus).not.toBeNull();
    expect(focus!.outlineStyle).toBe('solid');
    expect(parseFloat(focus!.outlineWidth)).toBeGreaterThanOrEqual(2);
  });

  test('AI 快记 → 建议新建分类 → 一键添加并使用 → 保存后进入账单', async ({ page }) => {
    await loginAsDemo(page);
    await page.goto('/add');
    await expect(page.getByRole('heading', { name: '记一笔' })).toBeVisible();

    await page.getByLabel('一句话快记输入框').fill('健身房 30');
    await page.getByRole('button', { name: 'AI 识别' }).click();

    await expect(page.getByText('现有分类都不太贴切，建议新建')).toBeVisible();
    await expect(page.getByText('运动健身').first()).toBeVisible();
    await page.getByRole('button', { name: '＋ 添加并使用' }).click();

    const categorySelect = page.locator('#category');
    await expect(categorySelect.locator('option:checked')).toHaveText('运动健身');
    await expect(page.locator('#amount')).toHaveValue('30.00');

    await page.getByRole('button', { name: '保存记录' }).click();
    await expect(page).toHaveURL(/\/transactions$/);
    const newRow = page.locator('li').filter({ hasText: '健身房 30' }).first();
    await expect(newRow).toBeVisible();
    await expect(newRow).toContainText('运动健身');
  });

  test('懒人模式：一句话点「识别并保存」直接填好并入账，默认显示本地规则识别徽标', async ({ page }) => {
    await loginAsDemo(page);
    await page.goto('/add');
    await expect(page.getByText('本地规则识别', { exact: true })).toBeVisible();

    await page.getByLabel('一句话快记输入框').fill('微信 昨天 奶茶 9');
    await page.getByRole('button', { name: '识别并保存' }).click();

    await expect(page).toHaveURL(/\/transactions$/);
    const row = page.locator('li').filter({ hasText: '昨天 奶茶 9' }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText('餐饮');
    await expect(row).toContainText('-¥9.00');
    await expect(row.getByText('微信支付', { exact: true })).toBeVisible();
  });

  test('设置页：保存 Key → 暂停大模型调用 → 重新开启 → 清除 Key', async ({ page }) => {
    await loginAsDemo(page);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: '设置', exact: true })).toBeVisible();
    await expect(page.getByText('本地规则模式', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'DeepSeek', exact: true }).click();
    await page.locator('#ai-api-key').fill('sk-e2e-fake-key-12345678');
    await page.getByRole('button', { name: '保存并启用' }).click();

    await expect(page.getByText('已接入我的大模型')).toBeVisible();
    await expect(page.getByText('••••••••5678')).toBeVisible();
    await expect(page.getByRole('button', { name: '暂停大模型调用' })).toBeVisible();

    await page.getByRole('button', { name: '暂停大模型调用' }).click();
    await expect(page.getByText('已暂停大模型调用', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '开启大模型调用' })).toBeVisible();
    await expect(page.getByText('当前已暂停：不会调用任何大模型')).toBeVisible();
    await expect(page.getByRole('button', { name: '测试连接' })).toBeDisabled();

    // 暂停后「记一笔」仍可用本地规则一键代填，并明确标注模式
    await page.goto('/add');
    await expect(page.getByText('本地规则 · 已暂停大模型', { exact: true })).toBeVisible();
    await expect(page.getByText('仍可用本地规则一键代填', { exact: false })).toBeVisible();
    await page.goto('/settings');

    await page.getByRole('button', { name: '开启大模型调用' }).click();
    await expect(page.getByText('已接入我的大模型')).toBeVisible();
    await expect(page.getByRole('button', { name: '测试连接' })).toBeEnabled();

    await page.getByRole('button', { name: '清除我的 Key' }).click();
    await page.getByRole('button', { name: '确认清除' }).click();
    await expect(page.getByText('本地规则模式', { exact: true })).toBeVisible();
    await expect(page.getByText('••••••••5678')).toHaveCount(0);
  });
});
