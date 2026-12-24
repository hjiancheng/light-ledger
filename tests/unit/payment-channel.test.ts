import { describe, expect, it } from 'vitest';
import {
  PAYMENT_CHANNEL_IDS,
  detectPaymentChannel,
  normalizePaymentChannel,
  paymentChannelLabel,
} from '@/lib/payment-channels';

describe('支付方式关键词识别', () => {
  it('识别常见支付渠道关键词', () => {
    const cases: Array<[string, string]> = [
      ['微信 午饭 15', 'wechat'],
      ['微信支付 奶茶 9', 'wechat'],
      ['wx 打车 12.5', 'wechat'],
      ['零钱 买水果 8', 'wechat'],
      ['支付宝 午饭 20', 'alipay'],
      ['zfb 打车 12', 'alipay'],
      ['花呗 买书 45', 'alipay'],
      ['余额宝 收益', 'alipay'],
      ['校园卡 食堂 12', 'campus'],
      ['饭卡 超市 30', 'campus'],
      ['银行卡 交学费 3000', 'bank'],
      ['云闪付 地铁 4', 'bank'],
      ['现金 理发 35', 'cash'],
      ['美团支付 外卖 22', 'other'],
      ['京东白条 买耳机 199', 'other'],
    ];
    for (const [text, expected] of cases) {
      expect(detectPaymentChannel(text), text).toBe(expected);
    }
  });

  it('未提到渠道或英文缩写不在词边界内时不误判', () => {
    expect(detectPaymentChannel('午饭 15')).toBeNull();
    expect(detectPaymentChannel('打车 12.5')).toBeNull();
    expect(detectPaymentChannel('wxid_abc 转账 20')).toBeNull();
    expect(detectPaymentChannel('alipayx 30')).toBeNull();
    expect(detectPaymentChannel('')).toBeNull();
  });

  it('多个渠道词同时出现时按更具体的渠道优先（花呗→支付宝优先于微信）', () => {
    // 关键词优先级：支付宝（含花呗/余额宝）先于微信
    expect(detectPaymentChannel('用微信里的花呗? 不对，是支付宝花呗 30')).toBe('alipay');
    expect(detectPaymentChannel('微信支付 30')).toBe('wechat');
  });

  it('normalizePaymentChannel 接受 id 与中文名称，未知值回落为空字符串', () => {
    expect(normalizePaymentChannel('wechat')).toBe('wechat');
    expect(normalizePaymentChannel('微信支付')).toBe('wechat');
    expect(normalizePaymentChannel('支付宝')).toBe('alipay');
    expect(normalizePaymentChannel('花呗')).toBe('alipay');
    expect(normalizePaymentChannel(' 校园卡 ')).toBe('campus');
    expect(normalizePaymentChannel('')).toBe('');
    expect(normalizePaymentChannel(null)).toBe('');
    expect(normalizePaymentChannel('paypal')).toBe('');
    expect(normalizePaymentChannel('不存在的支付方式')).toBe('');
    expect(PAYMENT_CHANNEL_IDS).toEqual(['alipay', 'wechat', 'campus', 'bank', 'cash', 'other']);
  });

  it('paymentChannelLabel 返回中文名称，空值与渠道外值显示未记录', () => {
    expect(paymentChannelLabel('wechat')).toBe('微信支付');
    expect(paymentChannelLabel('alipay')).toBe('支付宝');
    expect(paymentChannelLabel('campus')).toBe('校园卡');
    expect(paymentChannelLabel('bank')).toBe('银行卡');
    expect(paymentChannelLabel('cash')).toBe('现金');
    expect(paymentChannelLabel('other')).toBe('其他支付');
    expect(paymentChannelLabel('')).toBe('未记录');
    expect(paymentChannelLabel(null)).toBe('未记录');
    expect(paymentChannelLabel('unknown')).toBe('未记录');
  });
});
