/**
 * 幂等种子数据：演示账号 + 默认分类 + 当月示例收支 + 总预算。
 * 重复执行不会产生重复用户、重复交易或重复预算。
 *
 * 用法：npm run seed
 * 可通过环境变量覆盖：SEED_DEMO_EMAIL / SEED_DEMO_PASSWORD / SEED_DEMO_NICKNAME
 */
import { hashPassword } from "../src/lib/auth";
import { closeAllDbs, openDb } from "../src/lib/db";
import { insertDefaultCategories } from "../src/lib/default-categories";
import { todayInShanghai } from "../src/lib/dates";
import type { PaymentChannelId } from "../src/lib/payment-channels";

const DEMO_EMAIL = (process.env.SEED_DEMO_EMAIL ?? "demo@qingji.app")
  .trim()
  .toLowerCase();
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "Demo12345";
const DEMO_NICKNAME = process.env.SEED_DEMO_NICKNAME ?? "演示同学";

interface SampleTx {
  category: string;
  /** 默认分类稳定标识：即使分类被改名也能找到它 */
  systemKey: string;
  type: "expense" | "income";
  amountCents: number;
  note: string;
  daysAgo: number;
  /** 支付渠道；收入未记录留空 */
  paymentChannel: PaymentChannelId | "";
}

/** 当月示例数据；日期按 Asia/Shanghai 计算，不会落到下月 */
const SAMPLE_TRANSACTIONS: SampleTx[] = [
  {
    category: "生活费",
    systemKey: "living",
    type: "income",
    amountCents: 200000,
    note: "本月生活费",
    daysAgo: 9,
    paymentChannel: "",
  },
  {
    category: "餐饮",
    systemKey: "food",
    type: "expense",
    amountCents: 1500,
    note: "食堂午饭",
    daysAgo: 1,
    paymentChannel: "wechat",
  },
  {
    category: "交通",
    systemKey: "transport",
    type: "expense",
    amountCents: 400,
    note: "地铁",
    daysAgo: 1,
    paymentChannel: "alipay",
  },
  {
    category: "餐饮",
    systemKey: "food",
    type: "expense",
    amountCents: 1300,
    note: "奶茶",
    daysAgo: 2,
    paymentChannel: "wechat",
  },
  {
    category: "学习",
    systemKey: "study",
    type: "expense",
    amountCents: 5800,
    note: "教材",
    daysAgo: 5,
    paymentChannel: "campus",
  },
];

const MONTHLY_BUDGET_CENTS = 150000;

function main(): void {
  const db = openDb();
  const now = new Date();
  const today = todayInShanghai(now);
  const month = today.slice(0, 7);
  const todayDay = Number(today.slice(8, 10));
  const dateOf = (daysAgo: number): string => {
    const day = Math.max(1, todayDay - daysAgo);
    return `${month}-${String(day).padStart(2, "0")}`;
  };

  const existingUser = db
    .prepare("SELECT id FROM users WHERE lower(email) = ?")
    .get(DEMO_EMAIL) as { id: number } | undefined;

  let userId: number;
  let createdUser = false;

  if (existingUser) {
    userId = existingUser.id;
  } else {
    const info = db
      .prepare(
        "INSERT INTO users (email, password_hash, nickname) VALUES (?, ?, ?)",
      )
      .run(DEMO_EMAIL, hashPassword(DEMO_PASSWORD), DEMO_NICKNAME);
    userId = Number(info.lastInsertRowid);
    createdUser = true;
    insertDefaultCategories(db, userId);
    console.log(`[seed] 已创建演示账号：${DEMO_EMAIL}`);
  }

  const txCount = db
    .prepare("SELECT COUNT(*) AS n FROM transactions WHERE user_id = ?")
    .get(userId) as { n: number };

  if (txCount.n === 0) {
    const findCategory = db.prepare(
      "SELECT id FROM categories WHERE user_id = ? AND type = ? AND (system_key = ? OR name = ?) ORDER BY (system_key = ?) DESC, id ASC LIMIT 1",
    );
    const insertTx = db.prepare(
      `INSERT INTO transactions (user_id, category_id, type, amount_cents, note, payment_channel, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );

    const insertSamples = db.transaction(() => {
      for (const item of SAMPLE_TRANSACTIONS) {
        const cat = findCategory.get(
          userId,
          item.type,
          item.systemKey,
          item.category,
          item.systemKey,
        ) as { id: number } | undefined;
        if (!cat) continue;
        insertTx.run(
          userId,
          cat.id,
          item.type,
          item.amountCents,
          item.note,
          item.paymentChannel,
          dateOf(item.daysAgo),
        );
      }
    });
    insertSamples();
    console.log(`[seed] 已写入当月示例收支 ${SAMPLE_TRANSACTIONS.length} 笔`);
  }

  const budgetExists = db
    .prepare(
      "SELECT id FROM budgets WHERE user_id = ? AND month = ? AND category_id IS NULL",
    )
    .get(userId, month) as { id: number } | undefined;

  if (!budgetExists) {
    db.prepare(
      "INSERT INTO budgets (user_id, month, category_id, amount_cents) VALUES (?, ?, NULL, ?)",
    ).run(userId, month, MONTHLY_BUDGET_CENTS);
    console.log(
      `[seed] 已写入 ${month} 月总预算 ${(MONTHLY_BUDGET_CENTS / 100).toFixed(2)} 元`,
    );
  }

  console.log(
    `[seed] 完成：${DEMO_EMAIL}（${createdUser ? "新建" : "已存在"}），数据库见 .env 的 DATABASE_PATH`,
  );
  closeAllDbs();
}

main();
