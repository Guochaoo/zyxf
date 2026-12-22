import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { History, Network, ShieldAlert, Users } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { getAdminDepartments } from '../api.js';
import { errMsg } from '../utils.js';
import PageTitle from '../components/PageTitle.jsx';
import UsersTab from './Admin/UsersTab.jsx';
import OrgTreeTab from './Admin/OrgTreeTab.jsx';
import AuditLogsTab from './Admin/AuditLogsTab.jsx';

const VALID_TABS = new Set(['users', 'org', 'logs']);

export default function AdminPage() {
  const { t } = useTranslation();
  const { user, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') || 'users';
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : 'users';

  const [summary, setSummary] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [deptError, setDeptError] = useState('');
  const [deptReload, setDeptReload] = useState(0);

  const handleTabChange = (nextTab) => {
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const refreshDepartments = useCallback(() => setDeptReload((n) => n + 1), []);

  useEffect(() => {
    if (!isSuperAdmin) return undefined;
    const controller = new AbortController();
    getAdminDepartments({ signal: controller.signal })
      .then((res) => {
        setDepartments(Array.isArray(res?.departments) ? res.departments : []);
        setMemberships(Array.isArray(res?.memberships) ? res.memberships : []);
        setDeptError('');
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setDeptError(errMsg(e, t('common.loadFailed')));
      });
    return () => controller.abort();
  }, [isSuperAdmin, deptReload, t]);

  if (!user || !isSuperAdmin) {
    return (
      <div className="space-y-4">
        <PageTitle title={t('admin.title')} />
        <div className="mx-auto max-w-lg rounded-card bg-surface px-6 py-14 text-center space-y-3">
          <ShieldAlert className="mx-auto h-9 w-9 text-ink-3" strokeWidth={1.6} />
          <h2 className="text-body font-semibold text-ink">{t('admin.forbiddenTitle')}</h2>
          <p className="text-caption text-ink-3">{t('admin.forbiddenDesc')}</p>
          <div className="pt-2">
            <Link
              to="/"
              className="inline-flex h-9 items-center rounded-control bg-ink px-4 text-ui font-medium text-page hover:opacity-90"
            >
              {t('auth.backHome')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: 'users', label: t('admin.tabs.users'), icon: Users },
    { id: 'org', label: t('admin.tabs.org'), icon: Network },
    { id: 'logs', label: t('admin.tabs.logs'), icon: History },
  ];

  const stats = [
    { label: t('admin.summary.totalUsers'), value: summary?.total_users ?? '-' },
    { label: t('admin.summary.superAdmins'), value: summary?.super_admin_count ?? '-' },
    { label: t('admin.summary.docAdmins'), value: summary?.doc_admin_count ?? '-' },
    { label: t('admin.summary.orgMembers'), value: summary?.org_member_count ?? '-' },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle title={t('admin.title')} />
        <div className="inline-flex rounded-control bg-field p-0.5">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleTabChange(id)}
              aria-pressed={activeTab === id}
              className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-caption font-medium transition-colors ${
                activeTab === id
                  ? 'bg-surface text-ink shadow-btn'
                  : 'text-ink-2 hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 顶部概览卡片 */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-card bg-surface px-4 py-3.5">
            <div className="text-caption text-ink-3">{s.label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">{s.value}</div>
          </div>
        ))}
      </section>

      {deptError && (
        <div className="rounded-card bg-red-soft px-4 py-2.5 text-caption text-red-text">
          {deptError}
        </div>
      )}

      {activeTab === 'users' && (
        <UsersTab
          departments={departments}
          onSummaryChange={setSummary}
          onOrgChanged={refreshDepartments}
        />
      )}
      {activeTab === 'org' && (
        <OrgTreeTab
          departments={departments}
          memberships={memberships}
          onRefresh={refreshDepartments}
        />
      )}
      {activeTab === 'logs' && <AuditLogsTab />}
    </div>
  );
}
