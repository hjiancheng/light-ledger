import { describe, expect, it } from "vitest";
import {
  isAcceptableLlmDate,
  normalizeLlmOutput,
  type RuleCategory,
} from "@/lib/llm";

const CATS: RuleCategory[] = [
  { id: 1, name: "餐饮", type: "expense", systemKey: "food" },
  { id: 2, name: "其他", type: "expense", systemKey: "other" },
  { id: 3, name: "生活费", type: "income", systemKey: "living" },
  { id: 4, name: "其他", type: "income", systemKey: "other" },
];
const TODAY = "2026-12-20";

function llmRaw(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type: "expense",
    amount: "15",
    category: "餐饮",
    occurredAt: TODAY,
    note: "午饭",
    confidence: 0.95,
    ...overrides,
  };
}

describe("真实大模型输出归一化", () => {
  it("模型编造过期年份（2025-06-11）回落为今天；区间内的昨天 / 明天保留", () => {
    expect(isAcceptableLlmDate("2026-12-19", TODAY)).toBe(true);
    expect(isAcceptableLlmDate(TODAY, TODAY)).toBe(true);
    expect(isAcceptableLlmDate("2026-12-21", TODAY)).toBe(true);
    expect(isAcceptableLlmDate("2025-06-11", TODAY)).toBe(false);
    expect(isAcceptableLlmDate("2027-02-01", TODAY)).toBe(false);
    expect(isAcceptableLlmDate("2026-13-40", TODAY)).toBe(false);

    const stale = normalizeLlmOutput(
      llmRaw({ occurredAt: "2025-06-11" }),
      "午饭 15",
      CATS,
      TODAY,
    );
    expect(stale.ok).toBe(true);
    if (stale.ok) expect(stale.draft.occurredAt).toBe(TODAY);

    const yesterday = normalizeLlmOutput(
      llmRaw({ occurredAt: "2026-12-19" }),
      "昨天 午饭 15",
      CATS,
      TODAY,
    );
    expect(yesterday.ok && yesterday.draft.occurredAt).toBe("2026-12-19");

    const missing = normalizeLlmOutput(
      llmRaw({ occurredAt: undefined }),
      "午饭 15",
      CATS,
      TODAY,
    );
    expect(missing.ok && missing.draft.occurredAt).toBe(TODAY);
  });

  it("category 为「其他」且给出 suggestNewCategory → 附带建议新分类；已有同名分类则直接选中", () => {
    const res = normalizeLlmOutput(
      llmRaw({ category: "其他", suggestNewCategory: "运动健身" }),
      "健身房 30",
      CATS,
      TODAY,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.categoryName).toBe("其他");
      expect(res.draft.categoryId).toBe(2);
      expect(res.draft.suggestedCategory).toEqual({
        name: "运动健身",
        type: "expense",
      });
    }

    const catsWithGym: RuleCategory[] = [
      ...CATS,
      { id: 9, name: "运动健身", type: "expense", systemKey: null },
    ];
    const reuse = normalizeLlmOutput(
      llmRaw({ category: "其他", suggestNewCategory: "运动健身" }),
      "健身房 30",
      catsWithGym,
      TODAY,
    );
    expect(reuse.ok).toBe(true);
    if (reuse.ok) {
      expect(reuse.draft.categoryId).toBe(9);
      expect(reuse.draft.categoryName).toBe("运动健身");
      expect(reuse.draft.suggestedCategory).toBeUndefined();
    }
  });

  it("已精确命中现有分类时忽略 suggestNewCategory；非法建议名忽略", () => {
    const exact = normalizeLlmOutput(
      llmRaw({ category: "餐饮", suggestNewCategory: "运动健身" }),
      "午饭 15",
      CATS,
      TODAY,
    );
    expect(exact.ok && exact.draft.categoryId).toBe(1);
    expect(exact.ok && exact.draft.suggestedCategory).toBeUndefined();

    const bad = normalizeLlmOutput(
      llmRaw({ category: "其他", suggestNewCategory: "其他" }),
      "买了 30",
      CATS,
      TODAY,
    );
    expect(bad.ok && bad.draft.categoryName).toBe("其他");
    expect(bad.ok && bad.draft.suggestedCategory).toBeUndefined();
  });
});
