import { dbAll, dbGet, dbRun } from './db.js';
import {
  DEFAULT_DEPARTMENTS,
  getOrgVisibilityScope,
  isPositionAllowedForDept,
  isValidPosition,
} from './roles.js';

function formatOrgRoleRow(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    department_id: row.department_id,
    department_name: row.department_name || null,
    department_kind: row.department_kind || null,
    parent_id: row.parent_id ?? null,
    position: row.position,
    is_primary: Boolean(row.is_primary),
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

export async function listUserOrgRoles(db, userId) {
  try {
    const rows = await dbAll(
      db,
      `SELECT r.id, r.user_id, r.department_id, r.position, r.is_primary, r.created_at, r.updated_at,
              d.name AS department_name, d.kind AS department_kind, d.parent_id AS parent_id
       FROM user_org_roles r
       JOIN departments d ON d.id = r.department_id
       WHERE r.user_id = ?
       ORDER BY r.is_primary DESC, d.sort_order ASC, r.id ASC`,
      userId
    );
    return rows.map(formatOrgRoleRow);
  } catch (err) {
    // 兼容迁移前尚未建表的 D1（避免登录链路 500）；建表后正常返回任职列表。
    if (String(err?.message || '').includes('no such table')) return [];
    throw err;
  }
}

export async function listDepartments(db) {
  const rows = await dbAll(
    db,
    'SELECT id, name, parent_id, kind, sort_order, created_at FROM departments ORDER BY sort_order ASC, id ASC'
  );
  if (rows.length > 0) return rows;
  return DEFAULT_DEPARTMENTS;
}

export async function listDepartmentsWithCounts(db) {
  const departments = await listDepartments(db);
  const countRows = await dbAll(
    db,
    `SELECT department_id,
            SUM(CASE WHEN position IN ('director', 'head') THEN 1 ELSE 0 END) AS head_count,
            SUM(CASE WHEN position = 'member' THEN 1 ELSE 0 END) AS member_count,
            COUNT(*) AS total_count
     FROM user_org_roles
     GROUP BY department_id`
  );
  const countMap = new Map(
    countRows.map((r) => [
      r.department_id,
      {
        head_count: Number(r.head_count) || 0,
        member_count: Number(r.member_count) || 0,
        total_count: Number(r.total_count) || 0,
      },
    ])
  );
  return departments.map((dept) => ({
    ...dept,
    ...(countMap.get(dept.id) || { head_count: 0, member_count: 0, total_count: 0 }),
  }));
}

/**
 * 按当前用户的可见范围返回脱敏组织架构：
 * - 'all' ：super_admin / 主任 / 任意部长 → 全量部门树与成员（仅展示昵称、头像、职务）
 * - 'own' ：干事 → 仅自己所在部门/小组及其成员
 * - 'none'：无职务普通用户 → 空列表
 */
export async function getOrgStructureForUser(db, user) {
  const orgRoles = await listUserOrgRoles(db, user.id);
  const scope = getOrgVisibilityScope(user.role, orgRoles);
  if (scope === 'none') {
    return { scope: 'none', departments: [], memberships: [] };
  }

  const allDepartments = await listDepartments(db);
  let departments = allDepartments;
  let deptIds = null;

  if (scope === 'own') {
    deptIds = new Set(orgRoles.map((r) => r.department_id));
    departments = allDepartments.filter((d) => deptIds.has(d.id));
  }

  const allMemberships = await dbAll(
    db,
    `SELECT r.id, r.user_id, r.department_id, r.position, r.is_primary,
            u.display_name, u.avatar_url
     FROM user_org_roles r
     JOIN users u ON u.id = r.user_id
     ORDER BY
       CASE r.position WHEN 'director' THEN 0 WHEN 'head' THEN 1 ELSE 2 END,
       r.is_primary DESC,
       COALESCE(u.display_name, '') ASC,
       r.id ASC`
  );

  const memberships = deptIds
    ? allMemberships.filter((m) => deptIds.has(m.department_id))
    : allMemberships;

  return {
    scope,
    departments,
    memberships: memberships.map((m) => ({
      id: m.id,
      user_id: m.user_id,
      department_id: m.department_id,
      position: m.position,
      is_primary: Boolean(m.is_primary),
      display_name: m.display_name || null,
      avatar_url: m.avatar_url || null,
    })),
  };
}

export async function assignOrgRole(db, { userId, departmentId, position, isPrimary = false }) {
  if (!isValidPosition(position)) {
    return { ok: false, status: 400, error: '无效的职位类型' };
  }

  const user = await dbGet(db, 'SELECT id FROM users WHERE id = ?', userId);
  if (!user) return { ok: false, status: 404, error: '用户不存在' };

  const dept = await dbGet(
    db,
    'SELECT id, name, kind, parent_id FROM departments WHERE id = ?',
    departmentId
  );
  if (!dept) return { ok: false, status: 404, error: '部门或小组不存在' };

  if (!isPositionAllowedForDept(position, dept.kind)) {
    return {
      ok: false,
      status: 400,
      error:
        dept.kind === 'root'
          ? '根节点仅支持分配主任职务'
          : '部门或小组仅支持分配部长或干事职务',
    };
  }

  const now = Date.now();
  const existing = await dbGet(
    db,
    'SELECT id, is_primary FROM user_org_roles WHERE user_id = ? AND department_id = ? AND position = ?',
    userId,
    departmentId,
    position
  );

  const existingRoles = await dbAll(
    db,
    'SELECT id FROM user_org_roles WHERE user_id = ?',
    userId
  );
  const shouldBePrimary = Boolean(isPrimary) || existingRoles.length === 0;

  if (shouldBePrimary) {
    await dbRun(db, 'UPDATE user_org_roles SET is_primary = 0 WHERE user_id = ?', userId);
  }

  let roleId;
  if (existing) {
    roleId = existing.id;
    await dbRun(
      db,
      'UPDATE user_org_roles SET is_primary = ?, updated_at = ? WHERE id = ?',
      shouldBePrimary ? 1 : existing.is_primary,
      now,
      existing.id
    );
  } else {
    const res = await dbRun(
      db,
      `INSERT INTO user_org_roles (user_id, department_id, position, is_primary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      userId,
      departmentId,
      position,
      shouldBePrimary ? 1 : 0,
      now,
      now
    );
    roleId = res.lastInsertRowid;
  }

  const orgRoles = await listUserOrgRoles(db, userId);
  return {
    ok: true,
    id: roleId,
    org_roles: orgRoles,
    department_name: dept.name,
  };
}

export async function updateOrgRole(db, roleId, { position, isPrimary }) {
  const existing = await dbGet(
    db,
    `SELECT r.id, r.user_id, r.department_id, r.position, r.is_primary, d.kind AS department_kind
     FROM user_org_roles r
     JOIN departments d ON d.id = r.department_id
     WHERE r.id = ?`,
    roleId
  );
  if (!existing) return { ok: false, status: 404, error: '任职记录不存在' };

  const nextPosition = position ?? existing.position;
  if (!isValidPosition(nextPosition)) {
    return { ok: false, status: 400, error: '无效的职位类型' };
  }
  if (!isPositionAllowedForDept(nextPosition, existing.department_kind)) {
    return { ok: false, status: 400, error: '该部门层级不支持此职务' };
  }

  const now = Date.now();
  if (isPrimary === true) {
    await dbRun(db, 'UPDATE user_org_roles SET is_primary = 0 WHERE user_id = ?', existing.user_id);
  }

  await dbRun(
    db,
    'UPDATE user_org_roles SET position = ?, is_primary = ?, updated_at = ? WHERE id = ?',
    nextPosition,
    isPrimary === true ? 1 : isPrimary === false ? 0 : existing.is_primary,
    now,
    roleId
  );

  // 确保只要仍有任职，至少有一条主显示职务
  const orgRoles = await listUserOrgRoles(db, existing.user_id);
  if (orgRoles.length > 0 && !orgRoles.some((r) => r.is_primary)) {
    await dbRun(db, 'UPDATE user_org_roles SET is_primary = 1 WHERE id = ?', orgRoles[0].id);
    orgRoles[0].is_primary = true;
  }

  return { ok: true, user_id: existing.user_id, org_roles: orgRoles };
}

export async function removeOrgRole(db, roleId) {
  const existing = await dbGet(
    db,
    `SELECT r.id, r.user_id, r.department_id, r.position, r.is_primary, d.name AS department_name
     FROM user_org_roles r
     JOIN departments d ON d.id = r.department_id
     WHERE r.id = ?`,
    roleId
  );
  if (!existing) return { ok: false, status: 404, error: '任职记录不存在' };

  await dbRun(db, 'DELETE FROM user_org_roles WHERE id = ?', roleId);

  const remaining = await listUserOrgRoles(db, existing.user_id);
  if (existing.is_primary && remaining.length > 0) {
    await dbRun(db, 'UPDATE user_org_roles SET is_primary = 1 WHERE id = ?', remaining[0].id);
    remaining[0].is_primary = true;
  }

  return { ok: true, removed: existing, org_roles: remaining };
}

export async function writeAuditLog(db, { actorId, action, targetUserId = null, detail = null }) {
  try {
    await dbRun(
      db,
      `INSERT INTO admin_audit_logs (actor_id, action, target_user_id, detail_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      actorId,
      action,
      targetUserId,
      detail ? JSON.stringify(detail) : null,
      Date.now()
    );
  } catch {
    /* 审计日志失败不阻断主流程 */
  }
}

export async function listAuditLogs(db, limit = 30) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const rows = await dbAll(
    db,
    `SELECT l.id, l.actor_id, l.action, l.target_user_id, l.detail_json, l.created_at,
            a.display_name AS actor_name, t.display_name AS target_name
     FROM admin_audit_logs l
     LEFT JOIN users a ON a.id = l.actor_id
     LEFT JOIN users t ON t.id = l.target_user_id
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT ?`,
    safeLimit
  );
  return rows.map((r) => {
    let detail = null;
    if (r.detail_json) {
      try {
        detail = JSON.parse(r.detail_json);
      } catch {
        detail = null;
      }
    }
    return {
      id: r.id,
      actor_id: r.actor_id,
      actor_name: r.actor_name || r.actor_id,
      action: r.action,
      target_user_id: r.target_user_id || null,
      target_name: r.target_name || r.target_user_id || null,
      detail,
      created_at: r.created_at,
    };
  });
}
