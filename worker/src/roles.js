// 前后端共享的系统角色与组织架构常量/纯函数（单一真值源）。
// 前端通过 Vite 别名 @worker/roles.js 复用，避免两端各自抄写漂移。

export const SYSTEM_ROLES = ['user', 'doc_admin', 'super_admin'];
export const ORG_POSITIONS = ['director', 'head', 'member'];

// 仲英学辅默认组织架构树：
//   仲英学辅 (root) -> 主任
//     ├─ 办公室 / 运营部 / 宣传部 / 财务处 / 志愿者部 (department) -> 部长、干事
//     └─ 志愿者部 -> 资料编写组 / 讲座组 / 答疑组 (group) -> 部长、干事
export const DEFAULT_DEPARTMENTS = [
  { id: 'root', name: '仲英学辅', parent_id: null, kind: 'root', sort_order: 0 },
  { id: 'office', name: '办公室', parent_id: 'root', kind: 'department', sort_order: 10 },
  { id: 'ops', name: '运营部', parent_id: 'root', kind: 'department', sort_order: 20 },
  { id: 'pub', name: '宣传部', parent_id: 'root', kind: 'department', sort_order: 30 },
  { id: 'fin', name: '财务处', parent_id: 'root', kind: 'department', sort_order: 40 },
  { id: 'vol', name: '志愿者部', parent_id: 'root', kind: 'department', sort_order: 50 },
  { id: 'vol_write', name: '资料编写组', parent_id: 'vol', kind: 'group', sort_order: 51 },
  { id: 'vol_lecture', name: '讲座组', parent_id: 'vol', kind: 'group', sort_order: 52 },
  { id: 'vol_qa', name: '答疑组', parent_id: 'vol', kind: 'group', sort_order: 53 },
];

export function isValidSystemRole(role) {
  return SYSTEM_ROLES.includes(role);
}

export function isValidPosition(position) {
  return ORG_POSITIONS.includes(position);
}

export function isAdminRole(role) {
  return role === 'doc_admin' || role === 'super_admin';
}

export function isSuperAdminRole(role) {
  return role === 'super_admin';
}

/**
 * 约束职位与组织层级的合法搭配：
 * - director（主任）仅挂在根节点（root）
 * - head（部长）与 member（干事）挂在部门（department）或小组（group）
 */
export function isPositionAllowedForDept(position, deptKind) {
  if (deptKind === 'root') return position === 'director';
  if (deptKind === 'department' || deptKind === 'group') {
    return position === 'head' || position === 'member';
  }
  return false;
}

/**
 * 计算用户查看组织架构的可见范围：
 * - 'all' ：super_admin、主任（director）、或任一部门/小组部长（head）
 * - 'own' ：仅担任干事（member）的用户，只看自己所在部门/小组
 * - 'none'：无任何职务的普通用户
 */
export function getOrgVisibilityScope(role, orgRoles = []) {
  if (isSuperAdminRole(role)) return 'all';
  if (!Array.isArray(orgRoles) || orgRoles.length === 0) return 'none';
  if (orgRoles.some((r) => r.position === 'director' || r.position === 'head')) {
    return 'all';
  }
  return 'own';
}
