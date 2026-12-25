-- 增量迁移：新增部门树、用户组织任职（支持多部长/一人多岗）与管理操作审计日志。
-- 本脚本幂等，可安全在已有 D1 上重复执行。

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

-- 升级存量资料管理员角色名：admin -> doc_admin（负责资料文件管理，便于后续扩展其他专职管理员角色）
UPDATE users SET role = 'doc_admin' WHERE role = 'admin';

-- 初始化默认部门架构（与 worker/src/roles.js DEFAULT_DEPARTMENTS 保持一致）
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
