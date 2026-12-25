import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/index.js';
import { signToken } from '../src/auth.js';
import {
  DEFAULT_DEPARTMENTS,
  getOrgVisibilityScope,
  isAdminRole,
  isPositionAllowedForDept,
  isSuperAdminRole,
} from '../src/roles.js';
import { bindIdentityToUser, upsertOAuthUser } from '../src/oauth.js';

const SECRET = 'test-secret-roles-org-123456';

function createOrgMemoryDb({ users = [], identities = [], orgRoles = [] } = {}) {
  let nextOrgRoleId = orgRoles.reduce((m, r) => Math.max(m, r.id || 0), 0) + 1;
  let nextIdentityId = identities.reduce((m, i) => Math.max(m, i.id || 0), 0) + 1;
  const userRows = users.map((u) => ({ token_epoch: 0, ...u }));
  const identityRows = identities.map((i) => ({ ...i }));
  const deptRows = DEFAULT_DEPARTMENTS.map((d) => ({ ...d, created_at: 1000 }));
  const roleRows = orgRoles.map((r) => ({ is_primary: 0, ...r }));
  const auditLogs = [];

  const joinDept = (r) => {
    const d = deptRows.find((dept) => dept.id === r.department_id);
    return {
      ...r,
      department_name: d?.name || null,
      department_kind: d?.kind || null,
      parent_id: d?.parent_id ?? null,
      sort_order: d?.sort_order ?? 0,
    };
  };

  return {
    users: userRows,
    orgRoles: roleRows,
    auditLogs,
    prepare(sql) {
      let bound = [];
      const q = {
        bind(...params) {
          bound = params;
          return q;
        },
        async first() {
          if (sql.includes('FROM users WHERE id = ?')) {
            return userRows.find((u) => u.id === bound[0]) || null;
          }
          if (sql.includes("SELECT COUNT(*) AS cnt FROM users WHERE role = 'super_admin'")) {
            return { cnt: userRows.filter((u) => u.role === 'super_admin').length };
          }
          if (sql.includes('SELECT COUNT(*) AS total FROM users u')) {
            return { total: userRows.length };
          }
          if (sql.includes('AS total_users')) {
            return {
              total_users: userRows.length,
              super_admin_count: userRows.filter((u) => u.role === 'super_admin').length,
              admin_count: userRows.filter((u) => u.role === 'admin').length,
            };
          }
          if (sql.includes('AS org_member_count')) {
            return { org_member_count: new Set(roleRows.map((r) => r.user_id)).size };
          }
          if (sql.includes('FROM user_identities') && sql.includes('union_id = ?')) {
            return identityRows.find((i) => i.provider === bound[0] && i.union_id === bound[1]) || null;
          }
          if (sql.includes('FROM user_identities') && sql.includes('provider_uid = ?')) {
            return identityRows.find((i) => i.provider === bound[0] && i.provider_uid === bound[1]) || null;
          }
          if (sql.includes('FROM departments WHERE id = ?')) {
            return deptRows.find((d) => d.id === bound[0]) || null;
          }
          if (
            sql.includes('FROM user_org_roles') &&
            sql.includes('user_id = ? AND department_id = ? AND position = ?')
          ) {
            const [uid, did, pos] = bound;
            return roleRows.find((r) => r.user_id === uid && r.department_id === did && r.position === pos) || null;
          }
          if (sql.includes('FROM user_org_roles r') && sql.includes('WHERE r.id = ?')) {
            const row = roleRows.find((r) => r.id === bound[0]);
            return row ? joinDept(row) : null;
          }
          return null;
        },
        async all() {
          if (sql.includes('FROM user_identities') && sql.includes('WHERE user_id = ?')) {
            return { results: identityRows.filter((i) => i.user_id === bound[0]) };
          }
          if (sql.includes('FROM user_identities') && sql.includes('WHERE user_id IN')) {
            return { results: identityRows.filter((i) => bound.includes(i.user_id)) };
          }
          if (sql.includes('FROM user_org_roles r') && sql.includes('WHERE r.user_id = ?')) {
            return {
              results: roleRows
                .filter((r) => r.user_id === bound[0])
                .map(joinDept)
                .sort((a, b) => b.is_primary - a.is_primary || a.sort_order - b.sort_order),
            };
          }
          if (sql.includes('FROM user_org_roles r') && sql.includes('WHERE r.user_id IN')) {
            return {
              results: roleRows.filter((r) => bound.includes(r.user_id)).map(joinDept),
            };
          }
          if (sql.includes('SELECT id FROM user_org_roles WHERE user_id = ?')) {
            return { results: roleRows.filter((r) => r.user_id === bound[0]).map((r) => ({ id: r.id })) };
          }
          if (sql.includes('FROM departments ORDER BY')) {
            return { results: [...deptRows] };
          }
          if (sql.includes('GROUP BY department_id')) {
            const map = new Map();
            for (const r of roleRows) {
              if (!map.has(r.department_id)) {
                map.set(r.department_id, { department_id: r.department_id, head_count: 0, member_count: 0, total_count: 0 });
              }
              const entry = map.get(r.department_id);
              if (r.position === 'director' || r.position === 'head') entry.head_count += 1;
              else entry.member_count += 1;
              entry.total_count += 1;
            }
            return { results: [...map.values()] };
          }
          if (sql.includes('FROM user_org_roles r') && sql.includes('JOIN users u')) {
            return {
              results: roleRows.map((r) => {
                const u = userRows.find((usr) => usr.id === r.user_id);
                return {
                  ...r,
                  display_name: u?.display_name || null,
                  avatar_url: u?.avatar_url || null,
                  role: u?.role || 'user',
                };
              }),
            };
          }
          if (sql.includes('FROM users u')) {
            return { results: [...userRows] };
          }
          if (sql.includes('FROM admin_audit_logs')) {
            return { results: [...auditLogs].reverse() };
          }
          return { results: [] };
        },
        async run() {
          if (sql.startsWith('UPDATE users SET role = ?, token_epoch = ?')) {
            const [role, epoch, updatedAt, id] = bound;
            const u = userRows.find((usr) => usr.id === id);
            if (u) {
              u.role = role;
              u.token_epoch = epoch;
              u.updated_at = updatedAt;
            }
            return { meta: { changes: u ? 1 : 0 } };
          }
          if (sql.startsWith('UPDATE users SET token_epoch = ?')) {
            const [epoch, updatedAt, id] = bound;
            const u = userRows.find((usr) => usr.id === id);
            if (u) {
              u.token_epoch = epoch;
              u.updated_at = updatedAt;
            }
            return { meta: { changes: u ? 1 : 0 } };
          }
          if (sql.startsWith('UPDATE user_org_roles SET is_primary = 0 WHERE user_id = ?')) {
            for (const r of roleRows) {
              if (r.user_id === bound[0]) r.is_primary = 0;
            }
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith('UPDATE user_org_roles SET is_primary = 1 WHERE id = ?')) {
            const r = roleRows.find((row) => row.id === bound[0]);
            if (r) r.is_primary = 1;
            return { meta: { changes: r ? 1 : 0 } };
          }
          if (sql.startsWith('INSERT INTO user_org_roles')) {
            const [user_id, department_id, position, is_primary, created_at, updated_at] = bound;
            const id = nextOrgRoleId++;
            roleRows.push({ id, user_id, department_id, position, is_primary, created_at, updated_at });
            return { meta: { changes: 1, last_row_id: id } };
          }
          if (sql.startsWith('UPDATE user_org_roles SET position = ?')) {
            const [position, is_primary, updated_at, id] = bound;
            const r = roleRows.find((row) => row.id === id);
            if (r) {
              r.position = position;
              r.is_primary = is_primary;
              r.updated_at = updated_at;
            }
            return { meta: { changes: r ? 1 : 0 } };
          }
          if (sql.startsWith('DELETE FROM user_org_roles WHERE id = ?')) {
            const idx = roleRows.findIndex((row) => row.id === bound[0]);
            if (idx >= 0) roleRows.splice(idx, 1);
            return { meta: { changes: idx >= 0 ? 1 : 0 } };
          }
          if (sql.startsWith('INSERT INTO user_identities')) {
            const [user_id, provider, provider_uid, union_id, login, display_name, avatar_url, email, last_login_at, created_at, updated_at] = bound;
            const id = nextIdentityId++;
            identityRows.push({ id, user_id, provider, provider_uid, union_id, login, display_name, avatar_url, email, last_login_at, created_at, updated_at });
            return { meta: { changes: 1, last_row_id: id } };
          }
          if (sql.startsWith('UPDATE user_identities')) {
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith('INSERT INTO admin_audit_logs')) {
            const [actor_id, action, target_user_id, detail_json, created_at] = bound;
            auditLogs.push({ id: auditLogs.length + 1, actor_id, action, target_user_id, detail_json, created_at });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
      return q;
    },
  };
}

describe('roles helpers', () => {
  test('role predicates and department/position rules', () => {
    assert.equal(isAdminRole('super_admin'), true);
    assert.equal(isAdminRole('doc_admin'), true);
    assert.equal(isAdminRole('admin'), false);
    assert.equal(isAdminRole('user'), false);
    assert.equal(isSuperAdminRole('super_admin'), true);
    assert.equal(isSuperAdminRole('doc_admin'), false);

    assert.equal(isPositionAllowedForDept('director', 'root'), true);
    assert.equal(isPositionAllowedForDept('head', 'root'), false);
    assert.equal(isPositionAllowedForDept('director', 'department'), false);
    assert.equal(isPositionAllowedForDept('head', 'department'), true);
    assert.equal(isPositionAllowedForDept('member', 'group'), true);

    assert.equal(getOrgVisibilityScope('super_admin', []), 'all');
    assert.equal(getOrgVisibilityScope('user', [{ position: 'director' }]), 'all');
    assert.equal(getOrgVisibilityScope('user', [{ position: 'head' }]), 'all');
    assert.equal(getOrgVisibilityScope('user', [{ position: 'member' }]), 'own');
    assert.equal(getOrgVisibilityScope('user', []), 'none');
  });
});

describe('OAuth super_admin protection & promotion', () => {
  test('GitHub login never downgrades existing super_admin and promotes isSuperAdmin', async () => {
    const db = createOrgMemoryDb({
      users: [
        { id: 'usr_super', role: 'super_admin', display_name: 'Owner', token_epoch: 1 },
        { id: 'usr_regular', role: 'user', display_name: 'Dev', token_epoch: 0 },
      ],
      identities: [
        { id: 1, user_id: 'usr_super', provider: 'github', provider_uid: '100', login: 'owner' },
        { id: 2, user_id: 'usr_regular', provider: 'github', provider_uid: '200', login: 'dev' },
      ],
    });

    const kept = await upsertOAuthUser(db, {
      provider: 'github',
      providerUid: '100',
      login: 'owner',
      displayName: 'Owner',
      isTeamAdmin: false,
      isSuperAdmin: false,
    });
    assert.equal(kept.role, 'super_admin');

    const promoted = await upsertOAuthUser(db, {
      provider: 'github',
      providerUid: '200',
      login: 'dev',
      displayName: 'Dev',
      isTeamAdmin: false,
      isSuperAdmin: true,
    });
    assert.equal(promoted.role, 'super_admin');
    assert.equal(db.users.find((u) => u.id === 'usr_regular').token_epoch, 1);

    const bound = await bindIdentityToUser(db, 'usr_super', {
      provider: 'github',
      providerUid: '100',
      login: 'owner',
      displayName: 'Owner',
      isTeamAdmin: true,
      isSuperAdmin: false,
    });
    assert.equal(bound.user.role, 'super_admin');
  });
});

describe('/api/org/structure visibility scoping', () => {
  test('enforces all / own / none visibility and strips private fields', async () => {
    const db = createOrgMemoryDb({
      users: [
        { id: 'usr_super', role: 'super_admin', display_name: 'Super', email: 's@test.local' },
        { id: 'usr_head', role: 'user', display_name: 'HeadVol', email: 'h@test.local' },
        { id: 'usr_mem', role: 'user', display_name: 'MemWrite', email: 'm@test.local' },
        { id: 'usr_plain', role: 'user', display_name: 'Plain', email: 'p@test.local' },
      ],
      orgRoles: [
        { id: 1, user_id: 'usr_head', department_id: 'vol', position: 'head', is_primary: 1 },
        { id: 2, user_id: 'usr_mem', department_id: 'vol_write', position: 'member', is_primary: 1 },
      ],
    });
    const env = { DB: db, JWT_SECRET: SECRET };

    const callAs = async (uid, role) => {
      const token = await signToken({ sub: uid, role, token_epoch: 0 }, SECRET);
      const res = await app.request('/api/org/structure', {
        headers: { Authorization: `Bearer ${token}` },
      }, env);
      return { status: res.status, body: await res.json() };
    };

    // 部长及以上看到全量
    const headRes = await callAs('usr_head', 'user');
    assert.equal(headRes.status, 200);
    assert.equal(headRes.body.scope, 'all');
    assert.equal(headRes.body.departments.length, DEFAULT_DEPARTMENTS.length);
    assert.equal(headRes.body.memberships.length, 2);
    assert.equal(headRes.body.memberships[0].email, undefined);

    // 干事只看到自己所在小组
    const memRes = await callAs('usr_mem', 'user');
    assert.equal(memRes.status, 200);
    assert.equal(memRes.body.scope, 'own');
    assert.deepEqual(memRes.body.departments.map((d) => d.id), ['vol_write']);
    assert.deepEqual(memRes.body.memberships.map((m) => m.user_id), ['usr_mem']);

    // 普通用户无权看到组织架构
    const plainRes = await callAs('usr_plain', 'user');
    assert.equal(plainRes.status, 200);
    assert.equal(plainRes.body.scope, 'none');
    assert.deepEqual(plainRes.body.departments, []);
    assert.deepEqual(plainRes.body.memberships, []);

    // 未登录 401
    const anon = await app.request('/api/org/structure', {}, env);
    assert.equal(anon.status, 401);
  });
});

describe('/api/admin RBAC & org role management', () => {
  test('only super_admin can access /api/admin, protects last super_admin, supports multi-head', async () => {
    const db = createOrgMemoryDb({
      users: [
        { id: 'usr_super', role: 'super_admin', display_name: 'Owner' },
        { id: 'usr_admin', role: 'doc_admin', display_name: 'DocAdmin' },
        { id: 'usr_a', role: 'user', display_name: 'Alice' },
        { id: 'usr_b', role: 'user', display_name: 'Bob' },
      ],
    });
    const env = { DB: db, JWT_SECRET: SECRET };

    const reqAs = async (uid, role, path, init = {}) => {
      const token = await signToken({ sub: uid, role, token_epoch: 0 }, SECRET);
      return await app.request(path, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(init.headers || {}),
        },
      }, env);
    };

    // 普通 doc_admin 访问 /api/admin/users 被拦截
    assert.equal((await reqAs('usr_admin', 'doc_admin', '/api/admin/users')).status, 403);

    // 不能降级最后一个 super_admin
    const demoteSelf = await reqAs('usr_super', 'super_admin', '/api/admin/users/usr_super/role', {
      method: 'PATCH',
      body: JSON.stringify({ role: 'doc_admin' }),
    });
    assert.equal(demoteSelf.status, 400);

    // 提权用户 A 为 doc_admin 并递增 token_epoch
    const promoteA = await reqAs('usr_super', 'super_admin', '/api/admin/users/usr_a/role', {
      method: 'PATCH',
      body: JSON.stringify({ role: 'doc_admin' }),
    });
    assert.equal(promoteA.status, 200);
    assert.equal(db.users.find((u) => u.id === 'usr_a').role, 'doc_admin');
    assert.equal(db.users.find((u) => u.id === 'usr_a').token_epoch, 1);

    // 校验节点职位合法性：root 不允许挂 head
    const invalidRoot = await reqAs('usr_super', 'super_admin', '/api/admin/org-roles', {
      method: 'POST',
      body: JSON.stringify({ user_id: 'usr_a', department_id: 'root', position: 'head' }),
    });
    assert.equal(invalidRoot.status, 400);

    // 同一部门允许多个部长
    const h1 = await reqAs('usr_super', 'super_admin', '/api/admin/org-roles', {
      method: 'POST',
      body: JSON.stringify({ user_id: 'usr_a', department_id: 'vol', position: 'head' }),
    });
    const h2 = await reqAs('usr_super', 'super_admin', '/api/admin/org-roles', {
      method: 'POST',
      body: JSON.stringify({ user_id: 'usr_b', department_id: 'vol', position: 'head' }),
    });
    assert.equal(h1.status, 201);
    assert.equal(h2.status, 201);
    assert.equal(db.orgRoles.filter((r) => r.department_id === 'vol' && r.position === 'head').length, 2);

    // 审计日志已记录
    const logsRes = await reqAs('usr_super', 'super_admin', '/api/admin/audit-logs');
    const logsData = await logsRes.json();
    assert.equal(logsRes.status, 200);
    assert.ok(logsData.logs.length >= 3);
  });
});
