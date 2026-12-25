import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Copy,
  Link2,
  Network,
  Palette,
  ShieldCheck,
  Unlink,
  UserRound,
  X,
} from 'lucide-react';
import { isSuperAdminRole } from '@worker/roles.js';
import {
  getAuthProviders,
  getOrgStructure,
  startOAuthBind,
  unbindAuthIdentity,
} from '../api.js';
import useTheme from '../hooks/useTheme.js';
import useLocale from '../hooks/useLocale.js';
import { errMsg } from '../utils.js';
import {
  departmentLabel,
  formatOrgRoleTitle,
  positionLabel,
  systemRoleBadgeClass,
  systemRoleLabel,
} from '../utils/roleLabels.js';
import { ROUTES } from '../constants/routes.js';
import { toast } from './Toast.jsx';
import {
  SettingsCard,
  SettingsRow,
  SettingsSectionLabel,
  SettingsValueField,
} from './SettingsModal/primitives.jsx';
import './SettingsModal.css';

const PROVIDER_LIST = [
  { id: 'github', label: 'GitHub' },
  { id: 'qq', label: 'QQ' },
];

function ProfilePane({ user, onCopyId, copied }) {
  const { t } = useTranslation();
  const displayName = user.display_name || user.username || t('app.account.defaultName');
  const orgRoles = Array.isArray(user.org_roles) ? user.org_roles : [];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3.5 rounded-2xl bg-inset p-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-surface text-lg font-semibold text-ink-2">
          {user.avatar_url ? (
            <img
              src={user.avatar_url}
              alt=""
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            displayName.slice(0, 1).toUpperCase()
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-base font-semibold text-ink">{displayName}</span>
            <span
              className={`shrink-0 rounded-sm px-2 py-0.5 text-meta font-medium ${systemRoleBadgeClass(
                user.role
              )}`}
            >
              {systemRoleLabel(user.role, t)}
            </span>
          </div>
          {user.email && <div className="mt-0.5 truncate text-caption text-ink-3">{user.email}</div>}
          {orgRoles.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {orgRoles.map((r) => (
                <span
                  key={r.id || `${r.department_id}-${r.position}`}
                  className="rounded-pill bg-surface px-2 py-0.5 text-meta font-medium text-ink-2"
                >
                  {formatOrgRoleTitle(r, t)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <SettingsSectionLabel>{t('settings.profile.identitySection')}</SettingsSectionLabel>
        <SettingsCard>
          <SettingsRow
            label={t('account.idLabel')}
            description={t('settings.profile.idHint')}
          >
            <SettingsValueField muted>
              <code className="font-mono text-meta">{user.id}</code>
            </SettingsValueField>
            <button
              type="button"
              onClick={onCopyId}
              aria-label={t('account.copyId')}
              title={t('account.copyId')}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-surface text-ink-2 transition-colors hover:bg-hover hover:text-ink"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-green-text" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </SettingsRow>
          <SettingsRow
            label={t('settings.profile.systemRoleLabel')}
            description={t('settings.profile.systemRoleHint')}
          >
            <span
              className={`rounded-sm px-2.5 py-1 text-caption font-medium ${systemRoleBadgeClass(
                user.role
              )}`}
            >
              {systemRoleLabel(user.role, t)}
            </span>
          </SettingsRow>
        </SettingsCard>
      </div>

      <div className="space-y-2">
        <SettingsSectionLabel>{t('settings.profile.orgSection')}</SettingsSectionLabel>
        <SettingsCard>
          {orgRoles.length > 0 ? (
            orgRoles.map((r) => (
              <SettingsRow
                key={r.id || `${r.department_id}-${r.position}`}
                label={formatOrgRoleTitle(r, t)}
                description={departmentLabel({ id: r.department_id, name: r.department_name }, t)}
              >
                {r.is_primary && (
                  <span className="rounded-pill bg-surface px-2 py-0.5 text-meta font-medium text-ink-2">
                    {t('settings.profile.primaryBadge')}
                  </span>
                )}
              </SettingsRow>
            ))
          ) : (
            <SettingsRow
              label={t('settings.profile.noOrgRole')}
              description={t('settings.profile.noOrgRoleHint')}
            />
          )}
        </SettingsCard>
      </div>
    </div>
  );
}

function ConnectionsPane({ user, onUserChange }) {
  const { t } = useTranslation();
  const [providers, setProviders] = useState([]);
  const [busyProvider, setBusyProvider] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getAuthProviders({ signal: controller.signal })
      .then((list) => setProviders(list))
      .catch(() => setProviders([]));
    return () => controller.abort();
  }, []);

  const identities = Array.isArray(user.identities) ? user.identities : [];
  const boundMap = new Map(identities.map((it) => [it.provider, it]));
  const canUnbind = identities.length > 1;

  const handleBind = async (providerId) => {
    setBusyProvider(providerId);
    try {
      const { authorizeUrl } = await startOAuthBind(providerId);
      if (authorizeUrl) window.location.href = authorizeUrl;
    } catch (e) {
      toast.error(errMsg(e, t('account.bindFailed')));
      setBusyProvider('');
    }
  };

  const handleUnbind = async (providerId) => {
    setBusyProvider(providerId);
    try {
      const { user: nextUser } = await unbindAuthIdentity(providerId);
      if (nextUser) onUserChange?.(nextUser);
      toast.success(t('account.unbindSuccess', { provider: providerId.toUpperCase() }));
    } catch (e) {
      toast.error(errMsg(e, t('account.unbindFailed')));
    } finally {
      setBusyProvider('');
    }
  };

  return (
    <div className="space-y-2">
      <SettingsSectionLabel>{t('account.identitiesLabel')}</SettingsSectionLabel>
      <SettingsCard>
        {PROVIDER_LIST.map(({ id, label }) => {
          const bound = boundMap.get(id);
          const enabled = providers.includes(id);
          const busy = busyProvider === id;
          const accountHint = bound
            ? bound.login || bound.display_name || t('account.bound')
            : enabled
              ? t('account.notBound')
              : t('account.unavailable');

          return (
            <SettingsRow key={id} label={label} description={accountHint}>
              {bound ? (
                <button
                  type="button"
                  disabled={!canUnbind || busy}
                  onClick={() => handleUnbind(id)}
                  title={!canUnbind ? t('account.keepOneHint') : undefined}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control bg-surface px-3 text-caption font-medium text-ink-2 transition-colors hover:bg-hover hover:text-red-text disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  {t('account.unbind')}
                </button>
              ) : enabled ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleBind(id)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control bg-ink px-3 text-caption font-medium text-page transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {t('account.bind')}
                </button>
              ) : (
                <span className="shrink-0 text-caption text-ink-3">{t('account.comingSoon')}</span>
              )}
            </SettingsRow>
          );
        })}
      </SettingsCard>
      {!canUnbind && identities.length === 1 && (
        <p className="px-3 text-caption text-ink-3">{t('account.keepOneHint')}</p>
      )}
    </div>
  );
}

function OrganizationPane() {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: true, error: '', data: null });

  useEffect(() => {
    const controller = new AbortController();
    getOrgStructure({ signal: controller.signal })
      .then((data) => setState({ loading: false, error: '', data }))
      .catch((e) => {
        if (controller.signal.aborted) return;
        setState({ loading: false, error: errMsg(e, t('common.loadFailed')), data: null });
      });
    return () => controller.abort();
  }, [t]);

  if (state.loading) {
    return (
      <div className="rounded-2xl bg-inset px-4 py-10 text-center text-ui text-ink-3">
        {t('common.loading')}
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="rounded-2xl bg-inset px-4 py-8 text-center text-ui text-red-text">
        {state.error}
      </div>
    );
  }

  const { scope = 'none', departments = [], memberships = [] } = state.data || {};
  if (scope === 'none' || departments.length === 0) {
    return (
      <div className="rounded-2xl bg-inset px-5 py-10 text-center space-y-1.5">
        <p className="text-ui font-medium text-ink">{t('org.noAccessTitle')}</p>
        <p className="text-caption text-ink-3">{t('org.noAccessDesc')}</p>
      </div>
    );
  }

  const byDept = new Map();
  for (const m of memberships) {
    if (!byDept.has(m.department_id)) byDept.set(m.department_id, []);
    byDept.get(m.department_id).push(m);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-caption text-ink-3">
          {scope === 'all' ? t('org.scopeAllHint') : t('org.scopeOwnHint')}
        </span>
      </div>
      {departments.map((dept) => {
        const members = byDept.get(dept.id) || [];
        return (
          <div key={dept.id} className="space-y-2">
            <SettingsSectionLabel className="flex items-center gap-2">
              <span className={dept.kind === 'group' ? 'pl-2 text-ink-2' : 'text-ink'}>
                {departmentLabel(dept, t)}
              </span>
              <span className="text-meta text-ink-3 tabular-nums">{members.length}</span>
            </SettingsSectionLabel>
            <SettingsCard>
              {members.length === 0 ? (
                <SettingsRow label={t('org.emptyDept')} />
              ) : (
                members.map((m) => (
                  <SettingsRow
                    key={m.id}
                    label={m.display_name || t('app.account.defaultName')}
                  >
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
                  </SettingsRow>
                ))
              )}
            </SettingsCard>
          </div>
        );
      })}
    </div>
  );
}

function AppearancePane() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();

  const themeOptions = [
    { value: 'light', label: t('menu.theme.light') },
    { value: 'system', label: t('menu.theme.system') },
    { value: 'dark', label: t('menu.theme.dark') },
  ];
  const localeOptions = [
    { value: 'zh', label: t('menu.langOptions.zh') },
    { value: 'en', label: t('menu.langOptions.en') },
  ];

  return (
    <div className="space-y-2">
      <SettingsSectionLabel>{t('settings.appearance.section')}</SettingsSectionLabel>
      <SettingsCard>
        <SettingsRow
          label={t('menu.appearance')}
          description={t('settings.appearance.themeDesc')}
        >
          <div className="inline-flex rounded-control bg-field p-0.5">
            {themeOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTheme(opt.value)}
                aria-pressed={theme === opt.value}
                className={`rounded-sm px-2.5 py-1 text-meta font-medium transition-colors ${
                  theme === opt.value
                    ? 'bg-surface text-ink shadow-btn'
                    : 'text-ink-2 hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>
        <SettingsRow
          label={t('menu.language')}
          description={t('settings.appearance.langDesc')}
        >
          <div className="inline-flex rounded-control bg-field p-0.5">
            {localeOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setLocale(opt.value)}
                aria-pressed={locale === opt.value}
                className={`rounded-sm px-2.5 py-1 text-meta font-medium transition-colors ${
                  locale === opt.value
                    ? 'bg-surface text-ink shadow-btn'
                    : 'text-ink-2 hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </SettingsRow>
      </SettingsCard>
    </div>
  );
}

export default function SettingsModal({ open, user, onClose, onUserChange, defaultTab }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isSuperAdmin = isSuperAdminRole(user?.role);

  const initialTab = defaultTab || (user ? 'profile' : 'appearance');
  const [activeTab, setActiveTab] = useState(initialTab);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(defaultTab || (user ? 'profile' : 'appearance'));
    }
  }, [open, defaultTab, user]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const navGroups = useMemo(() => {
    const groups = [];
    if (user) {
      groups.push({
        label: t('settings.groups.account'),
        items: [
          { id: 'profile', label: t('settings.tabs.profile'), icon: UserRound },
          { id: 'connections', label: t('settings.tabs.connections'), icon: Link2 },
          { id: 'organization', label: t('settings.tabs.organization'), icon: Network },
        ],
      });
    }
    groups.push({
      label: t('settings.groups.preferences'),
      items: [{ id: 'appearance', label: t('settings.tabs.appearance'), icon: Palette }],
    });
    return groups;
  }, [t, user]);

  const activeTitle = useMemo(() => {
    for (const g of navGroups) {
      const hit = g.items.find((it) => it.id === activeTab);
      if (hit) return hit.label;
    }
    return t('settings.title');
  }, [activeTab, navGroups, t]);

  if (!open) return null;

  const copyId = async () => {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setCopied(true);
      toast.success(t('account.idCopied'));
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error(t('account.copyFailed'));
    }
  };

  const openAdminPage = () => {
    onClose?.();
    navigate(ROUTES.ADMIN);
  };

  return createPortal(
    <div
      className="settings-modal-backdrop fixed inset-0 z-modal flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="settings-modal-panel flex h-[min(614px,calc(100dvh-24px))] w-full max-w-[871px] flex-col overflow-hidden rounded-[24px] bg-surface sm:flex-row">
        {/* 左侧导航栏（BoardUI 风格：inset 底色 + 右侧细分隔线，移动端折叠为顶部横向栏） */}
        <aside className="flex shrink-0 flex-col gap-1 border-b border-line bg-inset p-2.5 sm:w-[224px] sm:border-b-0 sm:border-r">
          <div className="flex flex-row gap-1 overflow-x-auto sm:flex-col sm:overflow-x-visible sm:gap-3">
            {navGroups.map((group) => (
              <div key={group.label} className="flex shrink-0 flex-row gap-1 sm:flex-col sm:gap-0.5">
                <p className="hidden px-2.5 pb-1 text-meta font-medium text-ink-3 sm:block">
                  {group.label}
                </p>
                {group.items.map(({ id, label, icon: Icon }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveTab(id)}
                      className={`flex shrink-0 items-center gap-2 rounded-control px-2.5 py-2 text-left text-ui transition-colors ${
                        active
                          ? 'bg-hover-strong font-medium text-ink'
                          : 'text-ink-2 hover:bg-hover hover:text-ink'
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.7} aria-hidden="true" />
                      <span className="whitespace-nowrap">{label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {isSuperAdmin && (
            <div className="mt-1 border-t border-line pt-2 sm:mt-auto sm:pt-2.5">
              <p className="hidden px-2.5 pb-1 text-meta font-medium text-ink-3 sm:block">
                {t('settings.groups.admin')}
              </p>
              <button
                type="button"
                onClick={openAdminPage}
                className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-ui font-medium text-accent-text transition-colors hover:bg-accent-soft"
              >
                <ShieldCheck className="h-[18px] w-[18px] shrink-0" strokeWidth={1.7} aria-hidden="true" />
                <span className="truncate">{t('settings.adminConsole')}</span>
              </button>
            </div>
          )}
        </aside>

        {/* 右侧主内容区 */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-4 sm:px-8 sm:pt-5">
            <h2 className="truncate text-lg font-semibold text-ink">{activeTitle}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              title={t('common.close')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <X className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-8">
            {activeTab === 'profile' && user && (
              <ProfilePane user={user} copied={copied} onCopyId={copyId} />
            )}
            {activeTab === 'connections' && user && (
              <ConnectionsPane user={user} onUserChange={onUserChange} />
            )}
            {activeTab === 'organization' && user && <OrganizationPane />}
            {activeTab === 'appearance' && <AppearancePane />}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
