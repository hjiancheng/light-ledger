-- 004：交易支付渠道 payment_channel（alipay / wechat / campus / bank / cash / other，空串=未记录）
-- 说明：SQLite 的 ALTER TABLE ADD COLUMN 不支持 IF NOT EXISTS，补列由 src/lib/schema-upgrades.ts
--       在 openDb() 时幂等完成（旧库自动加列、默认空串，不改写历史账单；全新库由 schema.ts 直接创建）。
--       本文件负责补齐按渠道查询/统计所需的索引，执行前已保证列存在。
CREATE INDEX IF NOT EXISTS idx_tx_user_channel ON transactions(user_id, payment_channel, occurred_at);
