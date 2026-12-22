import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Link2, Unlink } from 'lucide-react';
import { Modal, ModalBody, ModalButton, ModalFooter, ModalHeader } from './Modal.jsx';
import { getAuthProviders, startOAuthBind, unbindAuthIdentity } from '../api.js';
import { errMsg } from '../utils.js';
import { toast } from './Toast.jsx';

const PROVIDER_LIST = [
  { id: 'github', label: 'GitHub' },
  { id: 'qq', label: 'QQ' },
];

export default function AccountModal({ open, user, onClose, onUserChange }) {
  const { t } = useTranslation();
  const [providers, setProviders] = useState([]);
  const [busyProvider, setBusyProvider] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    getAuthProviders({ signal: controller.signal })
      .then((list) => setProviders(list))
      .catch(() => setProviders([]));
    return () => controller.abort();
  }, [open]);

  if (!open || !user) return null;

  const identities = Array.isArray(user.identities) ? user.identities : [];
  const boundMap = new Map(identities.map((it) => [it.provider, it]));
  const canUnbind = identities.length > 1;
  const displayName = user.display_name || user.username || t('app.account.defaultName');

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(user.id);
      setCopied(true);
      toast.success(t('account.idCopied'));
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error(t('account.copyFailed'));
    }
  };

  const handleBind = async (providerId) => {
    setBusyProvider(providerId);
    try {
      const { authorizeUrl } = await startOAuthBind(providerId);
      if (authorizeUrl) {
        window.location.href = authorizeUrl;
      }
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

  return createPortal(
    <Modal open={open} size="md" ariaLabel={t('account.title')} onClose={onClose} zClass="z-modal">
      <ModalHeader
        title={t('account.title')}
        description={t('account.subtitle')}
        onClose={onClose}
        closeLabel={t('common.close')}
      />
      <ModalBody className="space-y-4 pb-3">
        <div className="flex items-center gap-3 rounded-card bg-inset p-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-surface text-body font-semibold text-ink-2 shadow-hairline">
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
            <div className="flex items-center gap-2">
              <span className="truncate text-body font-semibold text-ink">{displayName}</span>
              <span className="shrink-0 rounded-sm bg-field px-1.5 py-0.5 text-meta font-medium text-ink-2">
                {user.role === 'admin' ? t('app.account.admin') : t('app.account.normalUser')}
              </span>
            </div>
            {user.email && <div className="truncate text-meta text-ink-3">{user.email}</div>}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-meta font-medium text-ink-2">{t('account.idLabel')}</div>
          <div className="flex items-center justify-between gap-2 rounded-control bg-inset px-3 py-2">
            <code className="min-w-0 truncate font-mono text-meta text-ink">{user.id}</code>
            <button
              type="button"
              onClick={copyId}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-ink-2 transition-colors hover:bg-hover hover:text-ink"
              aria-label={t('account.copyId')}
              title={t('account.copyId')}
            >
              {copied ? <Check className="h-3.5 w-3.5 text-green-text" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-meta font-medium text-ink-2">{t('account.identitiesLabel')}</div>
          <div className="divide-y divide-line overflow-hidden rounded-card bg-inset">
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
                <div key={id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-ui font-medium text-ink">{label}</div>
                    <div className="truncate text-meta text-ink-3">{accountHint}</div>
                  </div>
                  {bound ? (
                    <button
                      type="button"
                      disabled={!canUnbind || busy}
                      onClick={() => handleUnbind(id)}
                      title={!canUnbind ? t('account.keepOneHint') : undefined}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm bg-surface px-2.5 text-meta font-medium text-ink-2 shadow-hairline transition-colors hover:bg-hover hover:text-red-text disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      {t('account.unbind')}
                    </button>
                  ) : enabled ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleBind(id)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm bg-ink px-2.5 text-meta font-medium text-page transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {t('account.bind')}
                    </button>
                  ) : (
                    <span className="shrink-0 text-meta text-ink-3">{t('account.comingSoon')}</span>
                  )}
                </div>
              );
            })}
          </div>
          {!canUnbind && identities.length === 1 && (
            <p className="text-meta text-ink-3">{t('account.keepOneHint')}</p>
          )}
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
