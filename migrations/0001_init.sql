-- 用户数据持久化：按 CF Access 身份存储各类本地数据快照
-- user_id  : Access JWT 的 email（或 sub）
-- ns       : 数据命名空间（drill / practice / wrongbook / favorites / exam / prefs）
-- key      : 命名空间内的键（通常为 "versionId:bank" 或完整 storageKey）
-- value    : JSON 快照字符串
-- updated_at: 客户端时间戳（ms），用于多端 last-write-wins 合并
CREATE TABLE IF NOT EXISTS user_kv (
  user_id    TEXT NOT NULL,
  ns         TEXT NOT NULL,
  key        TEXT NOT NULL,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, ns, key)
);

CREATE INDEX IF NOT EXISTS idx_user_kv_updated ON user_kv (user_id, updated_at);
