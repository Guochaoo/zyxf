import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, Copy, ExternalLink, Sparkles, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog.js';
import { formatSize } from '../utils.js';

const FORKLEARN_DOWNLOAD_URL = 'https://forklearn.ythqwq.xyz/?from=zyxf';

/**
 * ForkLearnModal — 懒加载的「在 ForkLearn 中学习」轻引导弹窗。
 * 支持深链唤起 forklearn://import、一键复制导入链接与首次下载引导。
 */
export default function ForkLearnModal({ target, onClose }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const panelRef = useModalDialog({ onClose });

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://zyxf.top';
  const isFolder = target?.kind === 'folder';
  const params = new URLSearchParams({
    source: 'zyxf',
    origin,
    ...(isFolder
      ? { folderId: String(target.id || 0) }
      : {
          fileId: String(target.id || 0),
          ...(target.folderId ? { folderId: String(target.folderId) } : {}),
        }),
    ...(target?.name ? { title: target.name } : {}),
  });
  const deepLink = `forklearn://import?${params.toString()}`;
  const shareUrl = isFolder
    ? `${origin}${target.id ? `/folder/${target.id}` : '/'}`
    : `${origin}${target.folderId ? `/folder/${target.folderId}` : '/'}?preview=${target.id}`;

  const handleOpenApp = useCallback(() => {
    window.location.href = deepLink;
  }, [deepLink]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard may be blocked in insecure context */
    }
  }, [shareUrl]);

  if (!target) return null;

  const modal = (
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('forklearn.modalTitle')}
        className="w-full max-w-md rounded-panel bg-surface p-5 shadow-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-green-soft text-green-text">
              <Sparkles className="h-4 w-4" strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-ink">
                {t('forklearn.modalTitle')}
              </h2>
              <p className="text-meta text-ink-3">{t('forklearn.modalSub')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-sm p-1 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-card bg-inset p-3.5 space-y-1.5">
          <div className="text-ui font-medium text-ink break-words">{target.name}</div>
          <div className="text-meta text-ink-3">
            {isFolder
              ? (target.folderCount ?? 0) > 0 && (target.fileCount ?? 0) > 0
                ? t('forklearn.folderMixedSummary', {
                    folders: target.folderCount,
                    count: target.fileCount,
                    size: formatSize(target.totalSize ?? 0),
                  })
                : (target.folderCount ?? 0) > 0
                  ? t('forklearn.folderSubSummary', {
                      folders: target.folderCount,
                      size: formatSize(target.totalSize ?? 0),
                    })
                  : t('forklearn.folderSummary', {
                      count: target.fileCount ?? 0,
                      size: formatSize(target.totalSize ?? 0),
                    })
              : t('forklearn.fileSummary', { size: formatSize(target.size ?? 0) })}
          </div>
          <p className="pt-1 text-meta text-ink-2 leading-relaxed">
            {t('forklearn.features')}
          </p>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={handleOpenApp}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-ink px-4 text-ui font-medium text-page transition-opacity hover:opacity-90 cursor-pointer"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            {t('forklearn.openDesktop')}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-control bg-field px-4 text-ui text-ink-2 transition-colors hover:bg-hover hover:text-ink cursor-pointer"
          >
            {copied ? <Check className="h-4 w-4 text-green-text" /> : <Copy className="h-4 w-4" />}
            {copied ? t('forklearn.linkCopied') : t('forklearn.copyLink')}
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3 text-meta text-ink-3">
          <span>{t('forklearn.notInstalled')}</span>
          <a
            href={FORKLEARN_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-brand-text hover:underline"
          >
            {t('forklearn.downloadApp')}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
