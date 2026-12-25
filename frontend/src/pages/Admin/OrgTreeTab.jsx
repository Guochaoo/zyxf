import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import {
  assignAdminOrgRole,
  getAdminUsers,
  removeAdminOrgRole,
} from '../../api.js';
import { errMsg } from '../../utils.js';
import { departmentLabel, positionLabel } from '../../utils/roleLabels.js';
import { toast } from '../../components/Toast.jsx';

export default function OrgTreeTab({ departments, memberships, onRefresh }) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState(departments[0]?.id || 'root');
  const [searchText, setSearchText] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedPos, setSelectedPos] = useState('member');
  const [busy, setBusy] = useState(false);

  const selectedDept = useMemo(
    () => departments.find((d) => d.id === selectedId) || departments[0],
    [departments, selectedId]
  );

  const allowedPositions =
    selectedDept?.kind === 'root' ? ['director'] : ['head', 'member'];
  const effectivePos = allowedPositions.includes(selectedPos)
    ? selectedPos
    : allowedPositions[0];

  const deptMembers = useMemo(
    () => memberships.filter((m) => m.department_id === selectedDept?.id),
    [memberships, selectedDept]
  );

  const handleSearch = async () => {
    const q = searchText.trim();
    if (!q) {
      setCandidates([]);
      return;
    }
    setSearching(true);
    try {
      const res = await getAdminUsers({ q, pageSize: 8 });
      setCandidates(Array.isArray(res?.users) ? res.users : []);
    } catch (e) {
      toast.error(errMsg(e, t('common.loadFailed')));
    } finally {
      setSearching(false);
    }
  };

  const handleAssign = async (userId) => {
    if (!selectedDept) return;
    setBusy(true);
    try {
      await assignAdminOrgRole({
        user_id: userId,
        department_id: selectedDept.id,
        position: effectivePos,
      });
      toast.success(t('admin.orgRoles.added'));
      setCandidates([]);
      setSearchText('');
      onRefresh?.();
    } catch (e) {
      toast.error(errMsg(e, t('common.actionFailed')));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (roleId) => {
    setBusy(true);
    try {
      await removeAdminOrgRole(roleId);
      toast.success(t('admin.orgRoles.removed'));
      onRefresh?.();
    } catch (e) {
      toast.error(errMsg(e, t('common.actionFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
      {/* 左侧组织树 */}
      <div className="rounded-card bg-surface p-2.5 lg:col-span-4">
        <div className="px-2 pb-2 pt-1 text-caption font-medium text-ink-2">
          {t('admin.org.treeTitle')}
        </div>
        <ul className="space-y-0.5">
          {departments.map((d) => {
            const active = d.id === selectedDept?.id;
            const indent =
              d.kind === 'group' ? 'pl-8' : d.kind === 'department' ? 'pl-4' : 'pl-2';
            return (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(d.id);
                    setCandidates([]);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-control py-2 pr-3 text-left text-ui transition-colors ${indent} ${
                    active
                      ? 'bg-hover-strong font-medium text-ink'
                      : 'text-ink-2 hover:bg-hover hover:text-ink'
                  }`}
                >
                  <span className="truncate">{departmentLabel(d, t)}</span>
                  <span className="shrink-0 rounded-pill bg-field px-2 py-0.5 text-meta tabular-nums text-ink-3">
                    {d.total_count ?? 0}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* 右侧节点详情与增删成员 */}
      <div className="space-y-3 lg:col-span-8">
        <div className="rounded-card bg-surface p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-body font-semibold text-ink">
                {departmentLabel(selectedDept, t)}
              </h3>
              <p className="text-caption text-ink-3">
                {t('admin.org.nodeSummary', {
                  heads: selectedDept?.head_count ?? 0,
                  members: selectedDept?.member_count ?? 0,
                })}
              </p>
            </div>
          </div>

          {/* 快速添加成员 */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSearch();
                }
              }}
              placeholder={t('admin.org.addSearchPlaceholder')}
              className="h-9 flex-1 rounded-control bg-field px-3 text-ui text-ink placeholder:text-ink-3 outline-none focus-visible:ring-2 focus-visible:ring-focus"
            />
            <select
              value={effectivePos}
              onChange={(e) => setSelectedPos(e.target.value)}
              className="h-9 rounded-control bg-field px-3 text-ui text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus sm:w-28"
            >
              {allowedPositions.map((pos) => (
                <option key={pos} value={pos}>
                  {positionLabel(pos, t)}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={searching}
              onClick={handleSearch}
              className="h-9 shrink-0 rounded-control bg-ink px-4 text-ui font-medium text-page transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              {t('admin.org.searchBtn')}
            </button>
          </div>

          {candidates.length > 0 && (
            <div className="divide-y divide-line overflow-hidden rounded-control bg-inset">
              {candidates.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-ui font-medium text-ink">
                      {u.display_name || u.id}
                    </div>
                    <div className="truncate font-mono text-meta text-ink-3">{u.id}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAssign(u.id)}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-sm bg-surface px-2.5 text-meta font-medium text-ink hover:bg-hover"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {positionLabel(effectivePos, t)}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-card bg-surface">
          {deptMembers.length === 0 ? (
            <div className="py-14 text-center text-ui text-ink-3">{t('org.emptyDept')}</div>
          ) : (
            <div className="divide-y divide-line">
              {deptMembers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-hover"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-field text-caption font-semibold text-ink-2">
                      {m.avatar_url ? (
                        <img
                          src={m.avatar_url}
                          alt=""
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        (m.display_name || t('app.account.defaultName')).slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-ui font-medium text-ink">
                        {m.display_name || t('app.account.defaultName')}
                      </div>
                      <div className="truncate font-mono text-meta text-ink-3">{m.user_id}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-sm px-2 py-0.5 text-meta font-medium ${
                        m.position === 'director'
                          ? 'bg-accent-soft text-accent-text'
                          : m.position === 'head'
                            ? 'bg-orange-soft text-orange-text'
                            : 'bg-field text-ink-2'
                      }`}
                    >
                      {positionLabel(m.position, t)}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemove(m.id)}
                      aria-label={t('common.delete')}
                      title={t('common.delete')}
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
      </div>
    </div>
  );
}
