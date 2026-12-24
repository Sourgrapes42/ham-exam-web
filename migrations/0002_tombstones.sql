-- 墓碑表：记录键级删除，使「清空错题本 / 重新开始练习」等删除操作跨设备传播
-- 本地数据时间戳晚于墓碑的设备回推数据时，墓碑会被清除
CREATE TABLE IF NOT EXISTS user_kv_tombstones (
  user_id    TEXT NOT NULL,
  ns         TEXT NOT NULL,
  key        TEXT NOT NULL,
  deleted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, ns, key)
);

CREATE INDEX IF NOT EXISTS idx_user_kv_tombstones_deleted ON user_kv_tombstones (user_id, deleted_at);
