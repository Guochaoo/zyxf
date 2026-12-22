-- 一次性迁移脚本：从旧版「自增 INTEGER users.id + 密码登录」迁移到「usr_<ULID/随机ID> 纯 OAuth 模型」。
-- 注意：
--   1. 执行前先备份 D1，并确认所有管理员 GitHub 账号均已在 xjtu-zyxf/web-admin 团队内；
--   2. 仅迁移至少绑定了一个 user_identities 的账号（旧纯密码账号将被丢弃）；
--   3. folders / files / download_logs 不引用 users.id，无需变动；
--   4. 执行后旧 JWT 会自动失效，用户点一次 GitHub 登录即可拿到新 ID 令牌。

PRAGMA foreign_keys = OFF;

DROP TABLE IF EXISTS _user_id_map;
CREATE TEMP TABLE _user_id_map (
  old_id INTEGER PRIMARY KEY,
  new_id TEXT NOT NULL UNIQUE
);

-- SQLite 内无原生 Base32 ULID 函数：存量迁移生成 usr_ + 26 位十六进制随机串（同样不可枚举）；
-- 迁移后所有新注册账号均由 Worker 端 generateUserId() 生成标准 usr_<ULID>。
INSERT INTO _user_id_map (old_id, new_id)
SELECT u.id, 'usr_' || upper(hex(randomblob(13)))
FROM users u
WHERE EXISTS (SELECT 1 FROM user_identities ui WHERE ui.user_id = u.id);

DROP TABLE IF EXISTS users_v2;
CREATE TABLE users_v2 (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'user',
  display_name TEXT,
  avatar_url TEXT,
  email TEXT,
  token_epoch INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO users_v2 (id, role, display_name, avatar_url, email, token_epoch, created_at, updated_at)
SELECT
  m.new_id,
  u.role,
  (SELECT ui.display_name FROM user_identities ui WHERE ui.user_id = u.id ORDER BY ui.updated_at DESC LIMIT 1),
  (SELECT ui.avatar_url FROM user_identities ui WHERE ui.user_id = u.id ORDER BY ui.updated_at DESC LIMIT 1),
  COALESCE(
    u.email,
    (SELECT ui.email FROM user_identities ui WHERE ui.user_id = u.id ORDER BY ui.updated_at DESC LIMIT 1)
  ),
  u.token_epoch,
  u.created_at,
  COALESCE(
    (SELECT MAX(ui.updated_at) FROM user_identities ui WHERE ui.user_id = u.id),
    u.created_at
  )
FROM users u
JOIN _user_id_map m ON m.old_id = u.id;

DROP TABLE IF EXISTS user_identities_v2;
CREATE TABLE user_identities_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_uid TEXT NOT NULL,
  union_id TEXT,
  login TEXT,
  display_name TEXT,
  avatar_url TEXT,
  email TEXT,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (provider, provider_uid),
  FOREIGN KEY (user_id) REFERENCES users_v2(id) ON DELETE CASCADE
);

INSERT INTO user_identities_v2 (
  id, user_id, provider, provider_uid, union_id, login, display_name, avatar_url, email, last_login_at, created_at, updated_at
)
SELECT
  ui.id,
  m.new_id,
  ui.provider,
  ui.provider_uid,
  ui.union_id,
  NULL,
  ui.display_name,
  ui.avatar_url,
  ui.email,
  ui.updated_at,
  ui.created_at,
  ui.updated_at
FROM user_identities ui
JOIN _user_id_map m ON m.old_id = ui.user_id;

DROP TABLE IF EXISTS oauth_exchange_codes_v2;
CREATE TABLE oauth_exchange_codes_v2 (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users_v2(id) ON DELETE CASCADE
);

DROP TABLE IF EXISTS oauth_exchange_codes;
DROP TABLE IF EXISTS user_identities;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS email_codes;

ALTER TABLE users_v2 RENAME TO users;
ALTER TABLE user_identities_v2 RENAME TO user_identities;
ALTER TABLE oauth_exchange_codes_v2 RENAME TO oauth_exchange_codes;

CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_identities_union
  ON user_identities(provider, union_id)
  WHERE union_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_oauth_codes_exp ON oauth_exchange_codes(expires_at);

DROP TABLE IF EXISTS _user_id_map;
PRAGMA foreign_keys = ON;
