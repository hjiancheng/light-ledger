/**
 * E2E 专用：本地 OpenAI 兼容桩服务（仅测试用，不接入真实外部模型）。
 * 特意模拟真实大模型的典型毛病：不知道今天日期，编造过期年份 2025-06-11。
 * 启动：node scripts/e2e-llm-stub.mjs（默认监听 127.0.0.1:9392）
 */
import http from "node:http";

const port = Number(process.env.LLM_STUB_PORT ?? 9392);

function shanghaiToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const pad = (n) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function draftFor(text) {
  const today = shanghaiToday();
  if (text.includes("支付宝")) {
    return {
      type: "expense",
      amount: "18",
      category: "餐饮",
      suggestNewCategory: "",
      occurredAt: "2025-06-11",
      note: "支付宝 午饭",
      confidence: 0.93,
      paymentChannel: "alipay",
    };
  }
  if (text.includes("微信")) {
    return {
      type: "expense",
      amount: "15",
      category: "餐饮",
      suggestNewCategory: "",
      occurredAt: "2025-06-11",
      note: "微信 午饭",
      confidence: 0.94,
      paymentChannel: "wechat",
    };
  }
  if (text.includes("健身")) {
    return {
      type: "expense",
      amount: "30",
      category: "其他",
      suggestNewCategory: "运动健身",
      occurredAt: "2025-06-11",
      note: "健身房 30",
      confidence: 0.9,
    };
  }
  if (text.includes("收入")) {
    return {
      type: "income",
      amount: "30",
      category: "其他",
      suggestNewCategory: "",
      occurredAt: "2025-06-11",
      note: "我今天收入了30块",
      confidence: 0.93,
    };
  }
  if (text.includes("昨天")) {
    return {
      type: "expense",
      amount: "9",
      category: "餐饮",
      suggestNewCategory: "",
      occurredAt: shiftDate(today, -1),
      note: "昨天 奶茶 9",
      confidence: 0.9,
    };
  }
  return {
    type: "expense",
    amount: "15",
    category: "餐饮",
    suggestNewCategory: "",
    occurredAt: "2025-06-11",
    note: "午饭",
    confidence: 0.95,
  };
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end('{"status":"ok"}');
    return;
  }
  let body = "";
  req.on("data", (chunk) => {
    body += chunk.toString("utf8");
  });
  req.on("end", () => {
    let text = "";
    try {
      const parsed = JSON.parse(body);
      const messages = Array.isArray(parsed.messages) ? parsed.messages : [];
      const user = messages.find((m) => m && m.role === "user");
      const content = typeof user?.content === "string" ? user.content : "";
      const idx = content.indexOf("用户输入：");
      text = idx >= 0 ? content.slice(idx + "用户输入：".length) : content;
    } catch {
      text = "";
    }
    const payload = {
      id: "chatcmpl-e2e-stub",
      object: "chat.completion",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: JSON.stringify(draftFor(text)),
          },
          finish_reason: "stop",
        },
      ],
    };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(payload));
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[e2e-llm-stub] listening on http://127.0.0.1:${port}`);
});
