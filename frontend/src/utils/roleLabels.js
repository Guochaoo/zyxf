// 系统角色与部门职务的展示文案转换工具（统一从 i18n 取值，避免硬编码中文）。

export function systemRoleLabel(role, t) {
  if (role === 'super_admin') return t('app.account.superAdmin');
  if (role === 'doc_admin') return t('app.account.docAdmin');
  return t('app.account.normalUser');
}

export function systemRoleBadgeClass(role) {
  if (role === 'super_admin') return 'bg-accent-soft text-accent-text';
  if (role === 'doc_admin') return 'bg-orange-soft text-orange-text';
  return 'bg-field text-ink-2';
}

export function departmentLabel(dept, t) {
  if (!dept) return '';
  const id = typeof dept === 'string' ? dept : dept.id || dept.department_id;
  if (id) {
    return t(`org.departments.${id}`, {
      defaultValue: typeof dept === 'string' ? id : dept.name || dept.department_name || id,
    });
  }
  return dept.name || dept.department_name || '';
}

export function positionLabel(position, t) {
  if (position === 'director') return t('org.positions.director');
  if (position === 'head') return t('org.positions.head');
  return t('org.positions.member');
}

/**
 * 组合单个任职头衔：
 * - director -> 「主任」
 * - head -> 「{部门名}部长」
 * - member -> 「{部门名}干事」
 */
export function formatOrgRoleTitle(orgRole, t) {
  if (!orgRole) return '';
  if (orgRole.position === 'director') return positionLabel('director', t);
  const deptName = departmentLabel(
    {
      id: orgRole.department_id,
      name: orgRole.department_name,
    },
    t
  );
  const posName = positionLabel(orgRole.position, t);
  // 中文直接拼接（如「志愿者部部长」），英文用中点分隔（如「Volunteers · Head」）。
  const isZh = /[\u4e00-\u9fff]/.test(posName);
  return isZh ? `${deptName}${posName}` : `${deptName} · ${posName}`;
}

export function primaryOrgTitle(user, t) {
  const roles = Array.isArray(user?.org_roles) ? user.org_roles : [];
  if (roles.length === 0) return '';
  const primary = roles.find((r) => r.is_primary) || roles[0];
  return formatOrgRoleTitle(primary, t);
}

export function accountSubtitle(user, t) {
  return primaryOrgTitle(user, t) || systemRoleLabel(user?.role, t);
}
