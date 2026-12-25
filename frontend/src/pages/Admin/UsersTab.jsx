import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, Copy, LogOut, Plus, Search, Star, Trash2, Users } from 'lucide-react';
import { SYSTEM_ROLES, isPositionAllowedForDept } from '@worker/roles.js';
import {
  assignAdminOrgRole,
  getAdminUsers,
  removeAdminOrgRole,
  revokeAdminUserSessions,
  updateAdminOrgRole,
  updateAdminUserRole,
} from '../../api.js';
import { errMsg } from '../../utils.js';
import {
  departmentLabel,
  formatOrgRoleTitle,
  positionLabel,
  systemRoleBadgeClass,
  systemRoleLabel,
} from '../../utils/roleLabels.js';
import { toast } from '../../components/Toast.jsx';
import { Modal, ModalBody, ModalButton, ModalFooter, ModalHeader } from '../../components/Modal.jsx';

function UserOrgRolesDialog({ user, departments, onClose, onChanged }) {
  const { t } = useTranslation();
  const [deptId, setDeptId] = useState(departments[0]?.id || 'office');
  const selectedDept = departments.find((d) => d.id === deptId) || departments[0];
  const allowedPositions =
    selectedDept?.kind === 'root' ? ['director'] : ['head', 'member'];
  const [position, setPosition] = useState(allowedPositions[0]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const nextAllowed = selectedDept?.kind === 'root' ? ['director'] : ['head', 'member'];
    if (!nextAllowed.includes(position)) {
      setPosition(nextAllowed[0]);
    }
  }, [selectedDept, position]);

  const roles = Array.isArray(user?.org_roles) ? user.org_roles : [];

  const handleAdd = async () => {
    if (!selectedDept || !isPositionAllowedForDept(position, selectedDept.kind)) return;
    setBusy(true);
    try {
      const res = await assignAdminOrgRole({
        user_id: user.id,
        department_id: selectedDept.id,
        position,
      });
      onChanged?.(user.id, res.org_roles || []);
      toast.success(t('admin.orgRoles.added'));
    } catch (e) {
      toast.error(errMsg(e, t('common.actionFailed')));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (roleId) => {
    setBusy(true);
    try {
      const res = await removeAdminOrgRole(roleId);
      onChanged?.(user.id, res.org_roles || []);
      toast.success(t('admin.orgRoles.removed'));
    } catch (e) {
      toast.error(errMsg(e, t('common.actionFailed')));
    } finally {
      setBusy(false);
    }
  };

  const handleSetPrimary = async (roleId) => {
    setBusy(true);
    try {
      const res = await updateAdminOrgRole(roleId, { is_primary: true });
      onChanged?.(user.id, res.org_roles || []);
      toast.success(t('admin.orgRoles.primaryUpdated'));
    } catch (e) {
      toast.error(errMsg(e, t('common.actionFailed')));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <Modal
      open={Boolean(user)}
      size="md"
      ariaLabel={t('admin.orgRoles.dialogTitle')}
      onClose={onClose}
      zClass="z-confirm"
    >
      <ModalHeader
        title={t('admin.orgRoles.dialogTitle')}
        description={user?.display_name || user?.id}
        onClose={onClose}
        closeLabel={t('common.close')}
      />
      <ModalBody className="space-y-4">
        <div className="space-y-2">
          <div className="text-caption font-medium text-ink-2">
            {t('admin.orgRoles.currentList')}
          </div>
          {roles.length === 0 ? (
            <div className="rounded-card bg-inset px-3.5 py-4 text-center text-caption text-ink-3">
              {t('admin.orgRoles.empty')}
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-card bg-inset">
              {roles.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-ui font-medium text-ink">
                        {formatOrgRoleTitle(r, t)}
                      </span>
                      {r.is_primary && (
                        <span className="rounded-pill bg-surface px-2 py-0.5 text-meta font-medium text-ink-2">
                          {t('settings.profile.primaryBadge')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!r.is_primary && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSetPrimary(r.id)}
                        title={t('admin.orgRoles.setPrimary')}
                        aria-label={t('admin.orgRoles.setPrimary')}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-3 transition-colors hover:bg-hover hover:text-ink"
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemove(r.id)}
                      title={t('common.delete')}
                      aria-label={t('common.delete')}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-3 transition-colors hover:bg-red-soft hover:text-red-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="text-caption font-medium text-ink-2">
            {t('admin.orgRoles.addSection')}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={deptId}
              onChange={(e) => setDeptId(e.target.value)}
              className="h-9 flex-1 rounded-control bg-field px-3 text-ui text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.kind === 'group' ? `↳ ${departmentLabel(d, t)}` : departmentLabel(d, t)}
                </option>
              ))}
            </select>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="h-9 rounded-control bg-field px-3 text-ui text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus sm:w-32"
            >
              {allowedPositions.map((pos) => (
                <option key={pos} value={pos}>
                  {positionLabel(pos, t)}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={handleAdd}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-control bg-ink px-3.5 text-ui font-medium text-page transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              <Plus className="h-4 w-4" />
              {t('admin.orgRoles.addBtn')}
            </button>
          </div>
        </div>
      </ModalBody>
      <ModalFooter>
        <ModalButton variant="secondary" onClick={onClose}>
          {t('common.close')}
        </ModalButton>
      </ModalFooter>
    </Modal>,
    document.body
  );
}

export default function UsersTab({ departments, onSummaryChange, onOrgChanged }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, error: '', users: [], total: 0 });
  const [busyId, setBusyId] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [editingUser, setEditingUser] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    getAdminUsers(
      {
        q: debouncedQuery || undefined,
        role: roleFilter || undefined,
        department_id: deptFilter || undefined,
        page,
        pageSize: 20,
      },
      { signal: controller.signal }
    )
      .then((res) => {
        setState({
          loading: false,
          error: '',
          users: Array.isArray(res?.users) ? res.users : [],
          total: Number(res?.total) || 0,
        });
        if (res?.summary) onSummaryChange?.(res.summary);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: errMsg(e, t('common.loadFailed')),
        }));
      });
    return () => controller.abort();
  }, [debouncedQuery, roleFilter, deptFilter, page, reloadKey, onSummaryChange, t]);

  const handleRoleChange = async (userId, nextRole) => {
    setBusyId(userId);
    try {
      await updateAdminUserRole(userId, nextRole);
      toast.success(t('admin.users.roleUpdated'));
      setReloadKey((k) => k + 1);
    } catch (e) {
      toast.error(errMsg(e, t('common.actionFailed')));
    } finally {
      setBusyId('');
    }
  };

  const handleRevoke = async (userId) => {
    setBusyId(userId);
    try {
      await revokeAdminUserSessions(userId);
      toast.success(t('admin.users.revoked'));
    } catch (e) {
      toast.error(errMsg(e, t('common.actionFailed')));
    } finally {
      setBusyId('');
    }
  };

  const handleCopyId = async (id) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      toast.success(t('account.idCopied'));
      setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 1400);
    } catch {
      toast.error(t('account.copyFailed'));
    }
  };

  const handleOrgRolesChanged = (userId, nextRoles) => {
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, org_roles: nextRoles } : u)),
    }));
    setEditingUser((prev) => (prev && prev.id === userId ? { ...prev, org_roles: nextRoles } : prev));
    onOrgChanged?.();
  };

  const totalPages = Math.max(Math.ceil(state.total / 20), 1);

  return (
    <div className="space-y-3">
      {/* 筛选条 */}
      <div className="flex flex-col gap-2 rounded-card bg-surface p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('admin.users.searchPlaceholder')}
            className="h-9 w-full rounded-control bg-field pl-9 pr-3 text-ui text-ink placeholder:text-ink-3 outline-none focus-visible:ring-2 focus-visible:ring-focus"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            aria-label={t('admin.users.filterRole')}
            className="h-9 rounded-control bg-field px-3 text-ui text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <option value="">{t('admin.users.allRoles')}</option>
            {SYSTEM_ROLES.map((r) => (
              <option key={r} value={r}>
                {systemRoleLabel(r, t)}
              </option>
            ))}
          </select>
          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            aria-label={t('admin.users.filterDept')}
            className="h-9 rounded-control bg-field px-3 text-ui text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <option value="">{t('admin.users.allDepts')}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.kind === 'group' ? `↳ ${departmentLabel(d, t)}` : departmentLabel(d, t)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 列表 */}
      <div className="overflow-hidden rounded-card bg-surface">
        {state.loading ? (
          <div className="py-16 text-center text-ui text-ink-3">{t('common.loading')}</div>
        ) : state.error ? (
          <div className="py-16 text-center text-ui text-red-text">{state.error}</div>
        ) : state.users.length === 0 ? (
          <div className="py-16 text-center text-ui text-ink-3">{t('admin.users.empty')}</div>
        ) : (
          <div className="divide-y divide-line">
            {state.users.map((u) => {
              const displayName = u.display_name || t('app.account.defaultName');
              const orgRoles = Array.isArray(u.org_roles) ? u.org_roles : [];
              const identities = Array.isArray(u.identities) ? u.identities : [];
              const busy = busyId === u.id;

              return (
                <div
                  key={u.id}
                  className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-hover lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-field text-ui font-semibold text-ink-2">
                      {u.avatar_url ? (
                        <img
                          src={u.avatar_url}
                          alt=""
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        displayName.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-ui font-semibold text-ink">
                          {displayName}
                        </span>
                        <span
                          className={`rounded-sm px-1.5 py-0.5 text-meta font-medium ${systemRoleBadgeClass(
                            u.role
                          )}`}
                        >
                          {systemRoleLabel(u.role, t)}
                        </span>
                        {identities.map((it) => (
                          <span
                            key={`${it.provider}-${it.login || ''}`}
                            className="rounded-sm bg-inset px-1.5 py-0.5 text-meta text-ink-3"
                          >
                            {it.provider.toUpperCase()}
                            {it.login ? ` · ${it.login}` : ''}
                          </span>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-meta text-ink-3">
                        <button
                          type="button"
                          onClick={() => handleCopyId(u.id)}
                          className="inline-flex items-center gap-1 font-mono hover:text-ink"
                          title={t('account.copyId')}
                        >
                          <span>{u.id}</span>
                          {copiedId === u.id ? (
                            <Check className="h-3 w-3 text-green-text" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                        {u.email && <span className="truncate">{u.email}</span>}
                      </div>
                      {orgRoles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {orgRoles.map((r) => (
                            <span
                              key={r.id}
                              className="rounded-pill bg-field px-2 py-0.5 text-meta font-medium text-ink-2"
                            >
                              {formatOrgRoleTitle(r, t)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <select
                      value={u.role}
                      disabled={busy}
                      onChange={(e) => handleRoleChange(u.id, e.target.value)}
                      aria-label={t('admin.users.changeRoleAria', { name: displayName })}
                      className="h-8 rounded-control bg-field px-2.5 text-caption font-medium text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-45"
                    >
                      {SYSTEM_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {systemRoleLabel(r, t)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEditingUser(u)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-control bg-inset px-2.5 text-caption font-medium text-ink-2 transition-colors hover:bg-hover-strong hover:text-ink"
                    >
                      <Users className="h-3.5 w-3.5" />
                      {t('admin.users.manageOrg')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRevoke(u.id)}
                      title={t('admin.users.revokeHint')}
                      className="inline-flex h-8 items-center gap-1.5 rounded-control bg-inset px-2.5 text-caption font-medium text-ink-2 transition-colors hover:bg-red-soft hover:text-red-text disabled:opacity-45"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      {t('admin.users.revoke')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 分页 */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-1 text-caption text-ink-3">
          <span>{t('admin.users.pagination', { page, totalPages, total: state.total })}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              className="rounded-control bg-surface px-3 py-1.5 font-medium text-ink-2 hover:bg-hover disabled:opacity-40"
            >
              {t('admin.users.prev')}
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              className="rounded-control bg-surface px-3 py-1.5 font-medium text-ink-2 hover:bg-hover disabled:opacity-40"
            >
              {t('admin.users.next')}
            </button>
          </div>
        </div>
      )}

      {editingUser && (
        <UserOrgRolesDialog
          user={editingUser}
          departments={departments}
          onClose={() => setEditingUser(null)}
          onChanged={handleOrgRolesChanged}
        />
      )}
    </div>
  );
}
