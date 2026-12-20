-- 003：默认分类稳定标识 system_key 与大模型调用开关 user_ai_settings.enabled
-- 说明：SQLite 的 ALTER TABLE ADD COLUMN 不支持 IF NOT EXISTS，两个新列的补列逻辑由
--       src/lib/schema-upgrades.ts 在 openDb() 时幂等完成（旧库升级/新库跳过）。
--       本文件负责幂等回填默认分类标识与补齐唯一索引，执行前已保证列存在。
UPDATE categories SET system_key = 'food'          WHERE type = 'expense' AND name = '餐饮' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'transport'     WHERE type = 'expense' AND name = '交通' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'shopping'      WHERE type = 'expense' AND name = '购物' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'study'         WHERE type = 'expense' AND name = '学习' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'entertainment' WHERE type = 'expense' AND name = '娱乐' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'other'         WHERE type = 'expense' AND name = '其他' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'living'        WHERE type = 'income'  AND name = '生活费' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'parttime'      WHERE type = 'income'  AND name = '兼职' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'scholarship'   WHERE type = 'income'  AND name = '奖学金' AND is_default = 1 AND system_key IS NULL;
UPDATE categories SET system_key = 'other'         WHERE type = 'income'  AND name = '其他' AND is_default = 1 AND system_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_system_key
  ON categories(user_id, type, system_key) WHERE system_key IS NOT NULL;
