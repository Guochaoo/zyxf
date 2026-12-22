import { Hono } from 'hono';
import { requireSuperAdmin } from '../auth.js';
import { dbAll, dbGet, dbRun } from '../db.js';
import { isValidSystemRole } from '../roles.js';
import {
  assignOrgRole,
  listAuditLogs,
  listDepartmentsWithCounts,
  removeOrgRole,
  updateOrgRole,
  writeAuditLog,
} from '../org.js';

const app = new Hono();

app.use('*', requireSuperAdmin);

// 统计概览（管理页顶部摘要卡片用）
async function getAdminSummary(db) {
  const counts = await dbGet(
    db,
    `SELECT
       COUNT(*) AS total_users,
       SUM(CASE WHEN role = 'super_admin' THEN 1 ELSE 0 END) AS super_admin_count,
       SUM(CASE WHEN role = 'doc_admin' THEN 1 ELSE 0 END) AS doc_admin_count
     FROM users`
  );
  const orgMemberRow = await dbGet(
    db,
    'SELECT COUNT(DISTINCT user_id) AS org_member_count FROM user_org_roles'
  );
  return {
    total_users: Number(counts?.total_users) || 0,
    super_admin_count: Number(counts?.super_admin_count) || 0,
    doc_admin_count: Number(counts?.doc_admin_count) || 0,
    org_member_count: Number(orgMemberRow?.org_member_count) || 0,
  };
}

app.get('/users', async (c) => {
  const q = (c.req.query('q') || '').trim().toLowerCase();
  const roleFilter = (c.req.query('role') || '').trim();
  const deptFilter = (c.req.query('department_id') || '').trim();
  const page = Math.max(parseInt(c.req.query('page') || '1', 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(c.req.query('pageSize') || '20', 10) || 20, 1), 100);
  const offset = (page - 1) * pageSize;

  const where = [];
  const params = [];

  if (roleFilter && isValidSystemRole(roleFilter)) {
    where.push('u.role = ?');
    params.push(roleFilter);
  }
  if (deptFilter) {
    where.push(
      'EXISTS (SELECT 1 FROM user_org_roles r WHERE r.user_id = u.id AND r.department_id = ?)'
    );
    params.push(deptFilter);
  }
  if (q) {
    const like = `%${q}%`;
    where.push(
      `(LOWER(u.id) LIKE ? OR LOWER(COALESCE(u.display_name, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ? OR EXISTS (
        SELECT 1 FROM user_identities ui WHERE ui.user_id = u.id AND (LOWER(COALESCE(ui.login, '')) LIKE ? OR LOWER(COALESCE(ui.display_name, '')) LIKE ?)
      ))`
    );
    params.push(like, like, like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await dbGet(
    c.env.DB,
    `SELECT COUNT(*) AS total FROM users u ${whereSql}`,
    ...params
  );
  const total = Number(totalRow?.total) || 0;

  const rows = await dbAll(
    c.env.DB,
    `SELECT u.id, u.role, u.display_name, u.avatar_url, u.email, u.created_at, u.updated_at
     FROM users u
     ${whereSql}
     ORDER BY
       CASE u.role WHEN 'super_admin' THEN 0 WHEN 'doc_admin' THEN 1 ELSE 2 END,
       u.updated_at DESC,
       u.created_at DESC
     LIMIT ? OFFSET ?`,
    ...params,
    pageSize,
    offset
  );

  const userIds = rows.map((r) => r.id);
  const identitiesMap = new Map();
  const orgRolesMap = new Map();

  if (userIds.length > 0) {
    const placeholders = userIds.map(() => '?').join(', ');
    const identityRows = await dbAll(
      c.env.DB,
      `SELECT user_id, provider, login, display_name, avatar_url, email, last_login_at
       FROM user_identities
       WHERE user_id IN (${placeholders})
       ORDER BY created_at ASC, id ASC`,
      ...userIds
    );
    for (const ir of identityRows) {
      if (!identitiesMap.has(ir.user_id)) identitiesMap.set(ir.user_id, []);
      identitiesMap.get(ir.user_id).push({
        provider: ir.provider,
        login: ir.login || null,
        display_name: ir.display_name || null,
        email: ir.email || null,
        last_login_at: ir.last_login_at ?? null,
      });
    }

    const orgRows = await dbAll(
      c.env.DB,
      `SELECT r.id, r.user_id, r.department_id, r.position, r.is_primary, r.created_at, r.updated_at,
              d.name AS department_name, d.kind AS department_kind, d.parent_id AS parent_id
       FROM user_org_roles r
       JOIN departments d ON d.id = r.department_id
       WHERE r.user_id IN (${placeholders})
       ORDER BY r.is_primary DESC, d.sort_order ASC, r.id ASC`,
      ...userIds
    );
    for (const orow of orgRows) {
      if (!orgRolesMap.has(orow.user_id)) orgRolesMap.set(orow.user_id, []);
      orgRolesMap.get(orow.user_id).push({
        id: orow.id,
        user_id: orow.user_id,
        department_id: orow.department_id,
        department_name: orow.department_name,
        department_kind: orow.department_kind,
        parent_id: orow.parent_id ?? null,
        position: orow.position,
        is_primary: Boolean(orow.is_primary),
      });
    }
  }

  const summary = await getAdminSummary(c.env.DB);
  return c.json({
    users: rows.map((u) => ({
      id: u.id,
      role: u.role,
      display_name: u.display_name || null,
      avatar_url: u.avatar_url || null,
      email: u.email || null,
      created_at: u.created_at ?? null,
      updated_at: u.updated_at ?? null,
      identities: identitiesMap.get(u.id) || [],
      org_roles: orgRolesMap.get(u.id) || [],
    })),
    total,
    page,
    pageSize,
    summary,
  });
});

app.patch('/users/:id/role', async (c) => {
  const targetId = c.req.param('id');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const nextRole = typeof body?.role === 'string' ? body.role.trim() : '';

  if (!isValidSystemRole(nextRole)) {
    return c.json({ error: '无效的角色类型' }, 400);
  }

  const target = await dbGet(
    c.env.DB,
    'SELECT id, role, token_epoch, display_name FROM users WHERE id = ?',
    targetId
  );
  if (!target) {
    return c.json({ error: '用户不存在' }, 404);
  }

  if (target.role === nextRole) {
    return c.json({ ok: true, id: target.id, role: target.role });
  }

  // 防锁死保护：不允许降级系统里最后一个 super_admin
  if (target.role === 'super_admin' && nextRole !== 'super_admin') {
    const countRow = await dbGet(
      c.env.DB,
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'super_admin'"
    );
    if ((Number(countRow?.cnt) || 0) <= 1) {
      return c.json({ error: '系统至少保留一名超级管理员' }, 400);
    }
  }

  const now = Date.now();
  await dbRun(
    c.env.DB,
    'UPDATE users SET role = ?, token_epoch = ?, updated_at = ? WHERE id = ?',
    nextRole,
    (target.token_epoch || 0) + 1,
    now,
    targetId
  );

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'user.role.update',
    targetUserId: targetId,
    detail: { from: target.role, to: nextRole },
  });

  return c.json({ ok: true, id: targetId, role: nextRole });
});

app.post('/users/:id/revoke', async (c) => {
  const targetId = c.req.param('id');
  const actor = c.get('user');
  const target = await dbGet(
    c.env.DB,
    'SELECT id, token_epoch FROM users WHERE id = ?',
    targetId
  );
  if (!target) return c.json({ error: '用户不存在' }, 404);

  await dbRun(
    c.env.DB,
    'UPDATE users SET token_epoch = ?, updated_at = ? WHERE id = ?',
    (target.token_epoch || 0) + 1,
    Date.now(),
    targetId
  );

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'user.revoke',
    targetUserId: targetId,
  });

  return c.json({ ok: true, id: targetId });
});

app.get('/departments', async (c) => {
  const departments = await listDepartmentsWithCounts(c.env.DB);
  const memberships = await dbAll(
    c.env.DB,
    `SELECT r.id, r.user_id, r.department_id, r.position, r.is_primary,
            u.display_name, u.avatar_url, u.role
     FROM user_org_roles r
     JOIN users u ON u.id = r.user_id
     ORDER BY
       CASE r.position WHEN 'director' THEN 0 WHEN 'head' THEN 1 ELSE 2 END,
       r.is_primary DESC,
       COALESCE(u.display_name, '') ASC,
       r.id ASC`
  );
  return c.json({
    departments,
    memberships: memberships.map((m) => ({
      id: m.id,
      user_id: m.user_id,
      department_id: m.department_id,
      position: m.position,
      is_primary: Boolean(m.is_primary),
      display_name: m.display_name || null,
      avatar_url: m.avatar_url || null,
      role: m.role,
    })),
  });
});

app.post('/org-roles', async (c) => {
  const actor = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const userId = typeof body?.user_id === 'string' ? body.user_id.trim() : '';
  const departmentId = typeof body?.department_id === 'string' ? body.department_id.trim() : '';
  const position = typeof body?.position === 'string' ? body.position.trim() : '';
  const isPrimary = Boolean(body?.is_primary);

  if (!userId || !departmentId || !position) {
    return c.json({ error: '缺少必要参数' }, 400);
  }

  const res = await assignOrgRole(c.env.DB, { userId, departmentId, position, isPrimary });
  if (!res.ok) return c.json({ error: res.error }, res.status);

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'org_role.assign',
    targetUserId: userId,
    detail: { department_id: departmentId, department_name: res.department_name, position },
  });

  return c.json({ ok: true, id: res.id, org_roles: res.org_roles }, 201);
});

app.patch('/org-roles/:id', async (c) => {
  const actor = c.get('user');
  const roleId = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(roleId) || roleId <= 0) {
    return c.json({ error: '无效的任职 ID' }, 400);
  }
  const body = await c.req.json().catch(() => ({}));
  const res = await updateOrgRole(c.env.DB, roleId, {
    position: typeof body?.position === 'string' ? body.position.trim() : undefined,
    isPrimary: typeof body?.is_primary === 'boolean' ? body.is_primary : undefined,
  });
  if (!res.ok) return c.json({ error: res.error }, res.status);

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'org_role.update',
    targetUserId: res.user_id,
    detail: { id: roleId, position: body?.position, is_primary: body?.is_primary },
  });

  return c.json({ ok: true, org_roles: res.org_roles });
});

app.delete('/org-roles/:id', async (c) => {
  const actor = c.get('user');
  const roleId = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(roleId) || roleId <= 0) {
    return c.json({ error: '无效的任职 ID' }, 400);
  }
  const res = await removeOrgRole(c.env.DB, roleId);
  if (!res.ok) return c.json({ error: res.error }, res.status);

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'org_role.remove',
    targetUserId: res.removed.user_id,
    detail: {
      department_id: res.removed.department_id,
      department_name: res.removed.department_name,
      position: res.removed.position,
    },
  });

  return c.json({ ok: true, org_roles: res.org_roles });
});

app.get('/audit-logs', async (c) => {
  const limit = c.req.query('limit') || '30';
  const logs = await listAuditLogs(c.env.DB, limit);
  return c.json({ logs });
});

export default app;
