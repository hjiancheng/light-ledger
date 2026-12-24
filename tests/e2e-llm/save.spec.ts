import { expect, test, type Page } from "@playwright/test";

async function loginAsDemo(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByRole("button", { name: "一键填入" }).click();
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(page.getByRole("heading", { name: "账单明细" })).toBeVisible();
}

function todayShanghai(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

test.describe("真实大模型模式（本地桩）记账闭环", () => {
  test("模型编造过期日期 2025-06-11 → 归一化为今天 → 「识别并保存」后当月账单可见", async ({
    page,
  }) => {
    const today = todayShanghai();
    await loginAsDemo(page);
    await page.goto("/add");

    // 服务端注入模式：首屏直接显示大模型徽标，不闪「本地规则识别」
    await expect(
      page.getByText("大模型识别 · 服务器默认", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("本地规则识别", { exact: true })).toHaveCount(
      0,
    );

    await page.getByLabel("一句话快记输入框").fill("午饭 15");
    await page.getByRole("button", { name: "识别并保存" }).click();

    await expect(page).toHaveURL(/\/transactions$/);
    // 当前月份列表里必须看得到这笔，而不是被存进 2025-06 后在账单里"消失"
    await expect(page.locator("#month")).toHaveValue(today.slice(0, 7));
    const row = page.locator("li").filter({ hasText: "午饭" }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText("餐饮");
    await expect(row).toContainText("-¥15.00");
    await expect(row).toContainText(today);
  });

  test("模型返回 category=其他 + suggestNewCategory → 一键自动新建分类并保存为收入正常入账", async ({
    page,
  }) => {
    await loginAsDemo(page);
    await page.goto("/add");
    await expect(
      page.getByText("大模型识别 · 服务器默认", { exact: true }),
    ).toBeVisible();

    await page.getByLabel("一句话快记输入框").fill("健身房 30");
    await page.getByRole("button", { name: "识别并保存" }).click();

    await expect(page).toHaveURL(/\/transactions$/);
    const gymRow = page.locator("li").filter({ hasText: "健身房 30" }).first();
    await expect(gymRow).toBeVisible();
    await expect(gymRow).toContainText("运动健身");
    await expect(gymRow).toContainText("-¥30.00");

    // 再记一笔收入：模型同样编造了旧日期，应纠正为今天并在当前月可见
    await page.goto("/add");
    await page.getByLabel("一句话快记输入框").fill("我今天收入了30块");
    await page.getByRole("button", { name: "识别并保存" }).click();
    await expect(page).toHaveURL(/\/transactions$/);
    const incomeRow = page
      .locator("li")
      .filter({ hasText: "我今天收入了30块" })
      .first();
    await expect(incomeRow).toBeVisible();
    await expect(incomeRow).toContainText("其他");
    await expect(incomeRow).toContainText("+¥30.00");
    await expect(incomeRow).toContainText(todayShanghai());
  });

  test("真实模型返回 paymentChannel=alipay → 保存后行显示支付宝徽标，可按支付方式筛选并在统计页看到分布", async ({
    page,
  }) => {
    await loginAsDemo(page);
    await page.goto("/add");
    await expect(
      page.getByText("大模型识别 · 服务器默认", { exact: true }),
    ).toBeVisible();

    await page.getByLabel("一句话快记输入框").fill("支付宝 午饭 18");
    await page.getByRole("button", { name: "识别并保存" }).click();

    await expect(page).toHaveURL(/\/transactions$/);
    const row = page.locator("li").filter({ hasText: "支付宝 午饭" }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText("餐饮");
    await expect(row).toContainText("-¥18.00");
    await expect(row.getByText("支付宝", { exact: true })).toBeVisible();
    await expect(row).toContainText(todayShanghai());

    // 账单页按支付方式筛选：选支付宝只剩支付宝渠道的记录
    await page.getByLabel("按支付方式筛选").selectOption("alipay");
    await expect(page.locator("li")).toHaveCount(2); // 种子里的支付宝地铁 + 新记的支付宝午饭
    await expect(
      page.locator("li").filter({ hasText: "支付宝 午饭" }).first(),
    ).toContainText("支付宝");
    await expect(
      page.locator("li").filter({ hasText: "食堂午饭" }),
    ).toHaveCount(0);

    await page.goto("/stats");
    await expect(
      page.getByRole("heading", { name: "支付方式分布" }),
    ).toBeVisible();
    await expect(page.getByText("支付宝").first()).toBeVisible();
    await expect(page.getByText("校园卡").first()).toBeVisible();
  });
});
