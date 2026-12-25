import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, Download, Link2, Loader2, X } from 'lucide-react';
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
import PreviewUnavailable from './PreviewUnavailable.jsx';

// 各预览器按需独立拆包，避免较重的解析库（PDF.js / Markdown / 代码高亮 / DOCX / 表格）
// 互相拖累或渗入首屏 bundle。
const PdfViewer = lazy(() => import('./PdfViewer.jsx'));
const TextViewer = lazy(() => import('./TextViewer.jsx'));
const ImageViewer = lazy(() => import('./ImageViewer.jsx'));
const MediaViewer = lazy(() => import('./MediaViewer.jsx'));
const OfficeViewer = lazy(() => import('./OfficeViewer.jsx'));
const SpreadsheetViewer = lazy(() => import('./SpreadsheetViewer.jsx'));
const ZipViewer = lazy(() => import('./ZipViewer.jsx'));

const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'VIDEO', 'AUDIO']);

function ViewerFallback({ label }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-ink-2 gap-2">
      <Loader2 className="w-6 h-6 animate-spin" />
      <div className="text-meta">{label}</div>
    </div>
  );
}

/**
 * Preview — 全屏文件预览弹层。
 *
 * - 顶栏支持同目录上一份/下一份切换、复制分享链接、下载原文件与关闭。
 * - 预览请求不带 `download=1`，不会记入下载日志；点下载按钮时才带上 `?download=1` 记账。
 * - 支持 PDF / 纯文本·代码·Markdown / 图片 / 音视频 / Office（含本地回退）/ CSV / ZIP 目录清单。
 */
export default function Preview({ file, files = null, onSelectFile = null, onClose }) {
  const { t } = useTranslation();
  const [downloadErr, setDownloadErr] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const isMobile = useMediaQuery(MEDIA_QUERIES.SM_DOWN);
  const contentRef = useRef(null);

  const mode = useMemo(() => getPreviewMode(file.ext), [file.ext]);
  const [link, setLink] = useState({ fileId: file.id, url: null, loading: mode !== 'none', error: null });
  const [attempt, setAttempt] = useState(0);

  // 同目录导航（上一份 / 下一份）
  const navState = useMemo(() => {
    if (!Array.isArray(files) || files.length < 2 || !onSelectFile) {
      return { index: -1, total: 0, prev: null, next: null };
    }
    const index = files.findIndex((f) => f.id === file.id);
    if (index < 0) return { index: -1, total: files.length, prev: null, next: null };
    return {
      index,
      total: files.length,
      prev: index > 0 ? files[index - 1] : null,
      next: index < files.length - 1 ? files[index + 1] : null,
    };
  }, [file.id, files, onSelectFile]);

  const goPrev = useCallback(() => {
    if (navState.prev && onSelectFile) onSelectFile(navState.prev);
  }, [navState.prev, onSelectFile]);

  const goNext = useCallback(() => {
    if (navState.next && onSelectFile) onSelectFile(navState.next);
  }, [navState.next, onSelectFile]);

  useEffect(() => {
    setDownloadErr('');
    setCopiedLink(false);
  }, [file.id]);

  useEffect(() => {
    if (mode === 'none') {
      setLink({ fileId: file.id, url: null, loading: false, error: null });
      return undefined;
    }
    const controller = new AbortController();
    let cancelled = false;
    setLink({ fileId: file.id, url: null, loading: true, error: null });

    getFileUrl(file.id, { signal: controller.signal })
      .then((meta) => {
        if (!cancelled) {
          setLink({ fileId: file.id, url: meta.url, loading: false, error: null });
        }
      })
      .catch((error) => {
        if (!cancelled && error?.name !== 'AbortError') {
          setLink({ fileId: file.id, url: null, loading: false, error });
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [file.id, mode, attempt]);

  // 键盘左右键切换同目录文件（避开输入框、音视频控件、放大图片平移及横向滚动代码块）
  useEffect(() => {
    if (!navState.prev && !navState.next) return undefined;
    const onKeyDown = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;

      const active = document.activeElement;
      if (active) {
        if (INTERACTIVE_TAGS.has(active.tagName) || active.isContentEditable) return;
        if (active.closest?.('pre')) return;
      }
      if (contentRef.current?.querySelector('[data-preview-zoomed="true"]')) return;

      if (e.key === 'ArrowLeft' && navState.prev) {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight' && navState.next) {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, navState.next, navState.prev]);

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
  const isCurrentLink = link.fileId === file.id;
  const linkLoading = mode !== 'none' && (!isCurrentLink || link.loading);
  const linkError = isCurrentLink && link.error ? errMsg(link.error, t('preview.urlFailed')) : '';
  const activeUrl = isCurrentLink && !link.loading && !linkError ? link.url : null;
  const showNav = navState.total >= 2 && navState.index >= 0;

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
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <div className="min-w-0 truncate text-sm font-medium text-ink sm:text-base">
              {file.name}
            </div>
            {showNav && (
              <div className="shrink-0 flex items-center gap-0.5 rounded-control bg-field px-1 py-0.5">
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={!navState.prev}
                  aria-label={t('preview.prevFile')}
                  title={t('preview.prevFile')}
                  className="p-1 rounded-xs text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-1 text-caption tabular-nums text-ink-3 select-none">
                  {navState.index + 1} / {navState.total}
                </span>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={!navState.next}
                  aria-label={t('preview.nextFile')}
                  title={t('preview.nextFile')}
                  className="p-1 rounded-xs text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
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
              type="button"
              onClick={onClose}
              className="p-1 hover:bg-hover rounded-sm text-ink-3 transition-colors cursor-pointer"
              title={t('preview.close')}
              aria-label={t('preview.close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content area */}
        <div ref={contentRef} className="min-h-0 flex-1 bg-inset overflow-auto">
          {largeFileWarn && (
            <div className="mx-3 mt-2 sm:mx-4 sm:mt-3 px-3 py-2 rounded-control bg-orange-soft text-meta text-orange-text">
              {t('preview.largeFileHint', { size: formatSize(LARGE_FILE_THRESHOLD) })}
            </div>
          )}

          {mode === 'none' && <PreviewUnavailable onDownload={download} />}

          {linkLoading && <ViewerFallback label={t('preview.loading')} />}

          {mode !== 'none' && !linkLoading && linkError && (
            <div className="h-full flex flex-col items-center justify-center gap-3 p-4">
              <div className="text-red-text text-sm text-center">{linkError}</div>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="px-4 py-2 rounded-control bg-ink text-page text-ui hover:opacity-90 transition-opacity cursor-pointer"
              >
                {t('preview.reload')}
              </button>
            </div>
          )}

          {activeUrl && (
            <Suspense fallback={<ViewerFallback label={t('preview.loading')} />}>
              {mode === 'pdf' ? (
                <PdfViewer key={file.id} url={activeUrl} file={file} name={file.name} onDownload={download} />
              ) : mode === 'text' ? (
                <TextViewer key={file.id} url={activeUrl} file={file} ext={file.ext} onDownload={download} />
              ) : mode === 'image' ? (
                <ImageViewer key={file.id} url={activeUrl} file={file} name={file.name} onDownload={download} />
              ) : mode === 'video' ? (
                <MediaViewer key={file.id} url={activeUrl} file={file} name={file.name} isAudio={false} onDownload={download} />
              ) : mode === 'audio' ? (
                <MediaViewer key={file.id} url={activeUrl} file={file} name={file.name} isAudio={true} onDownload={download} />
              ) : mode === 'office' ? (
                <OfficeViewer key={file.id} url={activeUrl} file={file} name={file.name} onDownload={download} />
              ) : mode === 'spreadsheet' ? (
                <SpreadsheetViewer key={file.id} url={activeUrl} file={file} ext={file.ext} onDownload={download} />
              ) : mode === 'zip' ? (
                <ZipViewer key={file.id} url={activeUrl} file={file} onDownload={download} />
              ) : (
                <PreviewUnavailable onDownload={download} />
              )}
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
