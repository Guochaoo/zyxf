-- Cloudflare D1 初始建表脚本（纯 OAuth 统一账号模型）
-- 执行方式：wrangler d1 execute <DB_NAME> --file=./schema.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'user',
  display_name TEXT,
  avatar_url TEXT,
  email TEXT,
  token_epoch INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  parent_id INTEGER,
  created_at INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE,
  UNIQUE (parent_id, name)
);
CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_folders_sort ON folders(parent_id, sort_order);

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  folder_id INTEGER,
  name TEXT NOT NULL,
  oss_key TEXT NOT NULL UNIQUE,
  preview_key TEXT,
  size INTEGER NOT NULL,
  mime_type TEXT,
  ext TEXT,
  uploader TEXT,
  created_at INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_files_folder ON files(folder_id);
CREATE INDEX IF NOT EXISTS idx_files_created ON files(created_at);
CREATE INDEX IF NOT EXISTS idx_files_sort ON files(folder_id, sort_order);

CREATE TABLE IF NOT EXISTS download_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER,
  file_name TEXT NOT NULL,
  oss_key TEXT,
  downloaded_at INTEGER NOT NULL,
  ip TEXT,
  ua TEXT,
  FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_download_logs_at ON download_logs(downloaded_at);
CREATE INDEX IF NOT EXISTS idx_download_logs_file ON download_logs(file_id, downloaded_at DESC);

CREATE TABLE IF NOT EXISTS user_identities (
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
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_identities_union
  ON user_identities(provider, union_id)
  WHERE union_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS oauth_exchange_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_oauth_codes_exp ON oauth_exchange_codes(expires_at);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT,
  kind TEXT NOT NULL DEFAULT 'department',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (parent_id) REFERENCES departments(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_departments_parent ON departments(parent_id, sort_order);

CREATE TABLE IF NOT EXISTS user_org_roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  position TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, department_id, position),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_org_roles_user ON user_org_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_org_roles_dept ON user_org_roles(department_id);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_user_id TEXT,
  detail_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_at ON admin_audit_logs(created_at DESC);

INSERT OR IGNORE INTO departments (id, name, parent_id, kind, sort_order, created_at) VALUES
  ('root', '仲英学辅', NULL, 'root', 0, 1766361600000),
  ('office', '办公室', 'root', 'department', 10, 1766361600000),
  ('ops', '运营部', 'root', 'department', 20, 1766361600000),
  ('pub', '宣传部', 'root', 'department', 30, 1766361600000),
  ('fin', '财务处', 'root', 'department', 40, 1766361600000),
  ('vol', '志愿者部', 'root', 'department', 50, 1766361600000),
  ('vol_write', '资料编写组', 'vol', 'group', 51, 1766361600000),
  ('vol_lecture', '讲座组', 'vol', 'group', 52, 1766361600000),
  ('vol_qa', '答疑组', 'vol', 'group', 53, 1766361600000);
