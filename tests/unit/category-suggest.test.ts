import { describe, expect, it } from 'vitest';
import { parseWithRules, sanitizeSuggestedCategoryName, type RuleCategory } from '@/lib/llm';

const CATS: RuleCategory[] = [
  { id: 1, name: '餐饮', type: 'expense' },
  { id: 2, name: '交通', type: 'expense' },
  { id: 3, name: '购物', type: 'expense' },
  { id: 4, name: '学习', type: 'expense' },
  { id: 5, name: '娱乐', type: 'expense' },
  { id: 6, name: '其他', type: 'expense' },
  { id: 7, name: '生活费', type: 'income' },
  { id: 8, name: '兼职', type: 'income' },
  { id: 9, name: '奖学金', type: 'income' },
  { id: 10, name: '其他', type: 'income' },
];

const TODAY = '2026-12-20';

describe('AI 快记 —— 分类建议（规则桩）', () => {
  it('「健身房 30」：没有对应分类时落到「其他」，并建议新建「运动健身」', () => {
    const res = parseWithRules('健身房 30', CATS, TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.amountCents).toBe(3000);
      expect(res.draft.categoryName).toBe('其他');
      expect(res.draft.suggestedCategory).toEqual({ name: '运动健身', type: 'expense' });
    }
  });

  it('更多场景：药店 → 医疗健康、话费 → 通讯网络、猫粮 → 宠物', () => {
    const cases: Array<[string, string]> = [
      ['药店 25', '医疗健康'],
      ['话费 50', '通讯网络'],
      ['猫粮 45', '宠物'],
      ['寄快递 12', '快递物流'],
    ];
    for (const [text, expected] of cases) {
      const res = parseWithRules(text, CATS, TODAY);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.draft.categoryName).toBe('其他');
        expect(res.draft.suggestedCategory).toEqual({ name: expected, type: 'expense' });
      }
    }
  });

  it('用户已建「运动健身」分类后直接使用它，不再重复建议', () => {
    const cats: RuleCategory[] = [...CATS, { id: 11, name: '运动健身', type: 'expense' }];
    const res = parseWithRules('健身房 30', cats, TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.categoryName).toBe('运动健身');
      expect(res.draft.categoryId).toBe(11);
      expect(res.draft.suggestedCategory).toBeUndefined();
    }
  });

  it('输入里直接出现用户名下的自定义分类名时，优先命中该分类', () => {
    const cats: RuleCategory[] = [...CATS, { id: 12, name: '咖啡', type: 'expense' }];
    const res = parseWithRules('咖啡 18', cats, TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.categoryName).toBe('咖啡');
      expect(res.draft.categoryId).toBe(12);
      expect(res.draft.suggestedCategory).toBeUndefined();
    }
  });

  it('已有规则能覆盖的输入不会多余建议新分类', () => {
    const lunch = parseWithRules('午饭 15', CATS, TODAY);
    expect(lunch.ok).toBe(true);
    if (lunch.ok) expect(lunch.draft.suggestedCategory).toBeUndefined();

    const taxi = parseWithRules('打车 12.5', CATS, TODAY);
    expect(taxi.ok).toBe(true);
    if (taxi.ok) expect(taxi.draft.suggestedCategory).toBeUndefined();
  });

  it('默认分类被重命名后（systemKey 仍为 food），规则仍命中改名后的分类、不再建议新建原名称', () => {
    const cats: RuleCategory[] = CATS.map((c) =>
      c.id === 1 ? { ...c, name: '吃饭', systemKey: 'food' } : c,
    );
    const res = parseWithRules('午饭 15', cats, TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.categoryId).toBe(1);
      expect(res.draft.categoryName).toBe('吃饭');
      expect(res.draft.suggestedCategory).toBeUndefined();
    }
  });

  it('输入直接出现改名后的默认分类名（吃饭）时也能直接命中', () => {
    const cats: RuleCategory[] = CATS.map((c) =>
      c.id === 1 ? { ...c, name: '吃饭', systemKey: 'food' } : c,
    );
    const res = parseWithRules('吃饭 20', cats, TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.categoryId).toBe(1);
      expect(res.draft.categoryName).toBe('吃饭');
    }
  });

  it('默认分类被用户删除后，规则命中的分类改为「其他」并建议新建同名分类', () => {
    const cats = CATS.filter((c) => !(c.name === '交通' && c.type === 'expense'));
    const res = parseWithRules('打车 12.5', cats, TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draft.categoryName).toBe('其他');
      expect(res.draft.suggestedCategory).toEqual({ name: '交通', type: 'expense' });
    }
  });
});

describe('分类建议名称清洗', () => {
  it('接受正常中文/英文名称并去除首尾空白', () => {
    expect(sanitizeSuggestedCategoryName('  运动健身 ')).toBe('运动健身');
    expect(sanitizeSuggestedCategoryName('Pet Care')).toBe('Pet Care');
  });

  it('拒绝空值、非字符串、过长、含特殊字符和「其他」', () => {
    expect(sanitizeSuggestedCategoryName(undefined)).toBeNull();
    expect(sanitizeSuggestedCategoryName('')).toBeNull();
    expect(sanitizeSuggestedCategoryName('   ')).toBeNull();
    expect(sanitizeSuggestedCategoryName('其他')).toBeNull();
    expect(sanitizeSuggestedCategoryName('这'.repeat(13))).toBeNull();
    expect(sanitizeSuggestedCategoryName('运动<健身>')).toBeNull();
    expect(sanitizeSuggestedCategoryName('a\nb')).toBeNull();
    expect(sanitizeSuggestedCategoryName(123)).toBeNull();
  });
});
