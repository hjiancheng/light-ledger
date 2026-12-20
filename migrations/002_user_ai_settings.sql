-- 用户自定义大模型 API Key 设置（每个用户至多一条；Key 只保存 AES-256-GCM 密文与末 4 位）
CREATE TABLE IF NOT EXISTS user_ai_settings (
  user_id            INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider           TEXT    NOT NULL CHECK (provider IN ('deepseek','qwen','zhipu','kimi','custom')),
  base_url           TEXT    NOT NULL,
  model              TEXT    NOT NULL,
  api_key_ciphertext TEXT    NOT NULL,
  api_key_last4      TEXT    NOT NULL DEFAULT '',
  created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
