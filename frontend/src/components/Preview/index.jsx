import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { Check, Download, Link2, Loader2, Sparkles, X } from 'lucide-react';
import { getFileUrl } from '../../api.js';
import {
  downloadFileById,
  errMsg,
  formatSize,
  getPreviewMode,
  isLargeFile,
  LARGE_FILE_THRESHOLD,
} from '../../utils.js';
import useMediaQuery from '../../hooks/useMediaQuery.js';
import { MEDIA_QUERIES } from '../../constants/layout.js';
import { useModalDialog } from '../../hooks/useModalDialog.js';
import { SpinnerGlyph } from '../SpinnerGlyph.jsx';
import PdfViewer from './PdfViewer.jsx';
import TextViewer from './TextViewer.jsx';
import ImageViewer from './ImageViewer.jsx';
import MediaViewer from './MediaViewer.jsx';
import OfficeViewer from './OfficeViewer.jsx';
import PreviewUnavailable from './PreviewUnavailable.jsx';

const ForkLearnModal = lazy(() => import('../ForkLearnModal.jsx'));

/**
 * Preview — full-screen overlay for a file.
 *
 * - Office 文档优先使用后端 .preview/ 影子 PDF 走 PdfViewer 秒开预览，无影子 PDF 时回落 OfficeViewer；
 * - 顶栏支持复制文件直达分享链接、在 ForkLearn 中学习以及下载原文件。
 * - 预览请求不带 `download=1`，不会记入下载日志；点下载按钮时才带上 `?download=1` 记账。
 */
export default function Preview({ file, onClose }) {
  const { t } = useTranslation();
  const [downloadErr, setDownloadErr] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [forceOffice, setForceOffice] = useState(false);
  const [forkLearnOpen, setForkLearnOpen] = useState(false);
  const isMobile = useMediaQuery(MEDIA_QUERIES.SM_DOWN);

  const mode = useMemo(() => getPreviewMode(file.ext), [file.ext]);
  const [link, setLink] = useState({ url: null, previewUrl: null, loading: mode !== 'none', error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setForceOffice(false);
    if (mode === 'none') {
      setLink({ url: null, previewUrl: null, loading: false, error: null });
      return undefined;
    }
    const controller = new AbortController();
    let cancelled = false;
    setLink({ url: null, previewUrl: null, loading: true, error: null });

    getFileUrl(file.id, { signal: controller.signal })
      .then((meta) => {
        if (!cancelled) {
          setLink({
            url: meta.url,
            previewUrl: meta.preview_url || null,
            loading: false,
            error: null,
          });
        }
      })
      .catch((error) => {
        if (!cancelled) setLink({ url: null, previewUrl: null, loading: false, error });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [file.id, mode, attempt]);

  const download = useCallback(async () => {
    if (downloading) return;
    setDownloadErr('');
    setDownloading(true);
    try {
      await downloadFileById(file, getFileUrl);
    } catch (e) {
      setDownloadErr(errMsg(e, t('preview.downloadFailedHint')));
    } finally {
      setDownloading(false);
    }
  }, [file, downloading, t]);

  const copyShareLink = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    const folderPath = file.folder_id ? `/folder/${file.folder_id}` : '/';
    const shareUrl = `${window.location.origin}${folderPath}?preview=${file.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      /* ignore */
    }
  }, [file.folder_id, file.id]);

  const largeFileWarn = isMobile && mode === 'none' && isLargeFile(file.size);
  const panelRef = useModalDialog({ onClose });
  const linkError = link.error ? errMsg(link.error, t('preview.urlFailed')) : '';

  const useShadowPdf = mode === 'office' && Boolean(link.previewUrl) && !forceOffice;

  const overlay = (
    <div
      className="fixed inset-0 bg-black/60 z-modal flex items-stretch justify-center p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('preview.aria')}
        className="bg-surface w-full h-full min-h-[100dvh] flex flex-col overflow-hidden sm:h-[85vh] sm:min-h-0 sm:max-w-5xl sm:rounded-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2.5 border-b border-line sm:px-4 sm:py-3">
          <div className="min-w-0 flex-1 truncate text-sm font-medium text-ink sm:text-base">
            {file.name}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            {downloadErr && (
              <span className="text-meta text-red-text mr-1">{downloadErr}</span>
            )}
            <button
              type="button"
              onClick={copyShareLink}
              title={copiedLink ? t('preview.linkCopied') : t('preview.copyLink')}
              aria-label={copiedLink ? t('preview.linkCopied') : t('preview.copyLink')}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-control bg-field px-2.5 text-ui text-ink-2 transition-colors hover:bg-hover hover:text-ink cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-green-text" /> : <Link2 className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">
                {copiedLink ? t('preview.linkCopied') : t('preview.copyLink')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setForkLearnOpen(true)}
              title={t('forklearn.studyFile')}
              aria-label={t('forklearn.studyFile')}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-control bg-green-soft px-2.5 text-ui font-medium text-green-text transition-opacity hover:opacity-85 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">{t('forklearn.studyShort')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!downloading) download();
              }}
              aria-busy={downloading}
              aria-label={downloading ? t('preview.downloading') : t('preview.download')}
              title={t('preview.download')}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-control bg-ink px-3 text-ui font-medium text-page transition-opacity ${
                downloading ? 'cursor-progress' : 'cursor-pointer hover:opacity-90'
              }`}
            >
              {downloading ? (
                <SpinnerGlyph size="sm" className="text-current" />
              ) : (
                <Download className="w-4 h-4 shrink-0 text-current" strokeWidth={1.75} aria-hidden />
              )}
              <span className="hidden sm:inline">
                {downloading ? t('preview.downloading') : t('preview.download')}
              </span>
            </button>
            <button
              onClick={onClose}
              className="p-1 hover:bg-hover rounded-sm text-ink-3 transition-colors cursor-pointer"
              title={t('preview.close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content area */}
        <div className={`min-h-0 flex-1 bg-inset overflow-auto${forkLearnOpen ? ' invisible' : ''}`}>
          {largeFileWarn && (
            <div className="mx-3 mt-2 sm:mx-4 sm:mt-3 px-3 py-2 rounded-control bg-orange-soft text-meta text-orange-text">
              {t('preview.largeFileHint', { size: formatSize(LARGE_FILE_THRESHOLD) })}
            </div>
          )}

          {mode === 'none' && <PreviewUnavailable ext={file.ext} onDownload={download} />}

          {mode !== 'none' && link.loading && (
            <div className="h-full flex flex-col items-center justify-center text-ink-2 gap-2">
              <Loader2 className="w-6 h-6 animate-spin" />
              <div className="text-meta">{t('preview.loading')}</div>
            </div>
          )}

          {mode !== 'none' && !link.loading && linkError && (
            <div className="h-full flex flex-col items-center justify-center gap-3 p-4">
              <div className="text-red-text text-sm text-center">{linkError}</div>
              <button
                onClick={() => setAttempt((n) => n + 1)}
                className="px-4 py-2 rounded-control bg-ink text-page text-ui hover:opacity-90 transition-opacity cursor-pointer"
              >
                {t('preview.reload')}
              </button>
            </div>
          )}

          {mode !== 'none' && !link.loading && !linkError && link.url && (
            mode === 'pdf' ? (
              <PdfViewer url={link.url} name={file.name} size={file.size} onDownload={download} />
            ) : useShadowPdf ? (
              <PdfViewer
                url={link.previewUrl}
                name={file.name}
                size={file.size}
                onDownload={download}
                isShadowPdf
                onSwitchOffice={() => setForceOffice(true)}
              />
            ) : mode === 'text' ? (
              <TextViewer url={link.url} onDownload={download} />
            ) : mode === 'image' ? (
              <ImageViewer url={link.url} name={file.name} onDownload={download} />
            ) : mode === 'video' ? (
              <MediaViewer url={link.url} name={file.name} isAudio={false} onDownload={download} />
            ) : mode === 'audio' ? (
              <MediaViewer url={link.url} name={file.name} isAudio={true} onDownload={download} />
            ) : mode === 'office' ? (
              <OfficeViewer url={link.url} name={file.name} onDownload={download} />
            ) : (
              <PreviewUnavailable ext={file.ext} onDownload={download} />
            )
          )}
        </div>
      </div>

      {forkLearnOpen && (
        <Suspense fallback={null}>
          <ForkLearnModal
            target={{
              kind: 'file',
              id: file.id,
              folderId: file.folder_id || 0,
              name: file.name,
              size: file.size || 0,
            }}
            onClose={() => setForkLearnOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );

  return createPortal(overlay, document.body);
}
