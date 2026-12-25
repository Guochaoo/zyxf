import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAdminAuditLogs } from '../../api.js';
import { errMsg, timeAgo } from '../../utils.js';

export default function AuditLogsTab() {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: true, error: '', logs: [] });

  useEffect(() => {
    const controller = new AbortController();
    getAdminAuditLogs({ limit: 50, signal: controller.signal })
      .then((logs) => setState({ loading: false, error: '', logs }))
      .catch((e) => {
        if (controller.signal.aborted) return;
        setState({ loading: false, error: errMsg(e, t('common.loadFailed')), logs: [] });
      });
    return () => controller.abort();
  }, [t]);

  if (state.loading) {
    return (
      <div className="rounded-card bg-surface py-14 text-center text-ui text-ink-3">
        {t('common.loading')}
      </div>
    );
  }
  if (state.error) {
    return (
      <div className="rounded-card bg-surface py-14 text-center text-ui text-red-text">
        {state.error}
      </div>
    );
  }
  if (state.logs.length === 0) {
    return (
      <div className="rounded-card bg-surface py-14 text-center text-ui text-ink-3">
        {t('admin.logs.empty')}
      </div>
    );
  }

  return (
    <div className="divide-y divide-line overflow-hidden rounded-card bg-surface">
      {state.logs.map((log) => (
        <div
          key={log.id}
          className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-ui">
              <span className="font-medium text-ink">{log.actor_name}</span>
              <span className="rounded-sm bg-field px-1.5 py-0.5 text-meta font-medium text-ink-2">
                {t(`admin.logs.actions.${log.action}`, { defaultValue: log.action })}
              </span>
              {log.target_name && <span className="text-ink-2">{log.target_name}</span>}
            </div>
            {log.detail && (
              <div className="truncate font-mono text-meta text-ink-3">
                {JSON.stringify(log.detail)}
              </div>
            )}
          </div>
          <span className="shrink-0 text-meta text-ink-3">{timeAgo(log.created_at)}</span>
        </div>
      ))}
    </div>
  );
}
