import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, ExternalLink, FileText, Loader2 } from 'lucide-react';
import useMediaQuery from '../../hooks/useMediaQuery.js';
import { MEDIA_QUERIES } from '../../constants/layout.js';
import { formatSize } from '../../utils.js';

const LARGE_PDF_GUARD_BYTES = 35 * 1024 * 1024; // 35 MB

/**
 * PdfViewer — 取回 PDF 后转成 blob URL 交给浏览器原生阅读器。
 * 支持流式下载进度条、超大文件（>35 MB）防卡顿分流、移动端原生新标签打开，
 * 以及 Office 文档自动转换影子 PDF 时的顶部提示与双下载入口。
 */
export default function PdfViewer({
  url,
  name,
  size = 0,
  onDownload,
  isShadowPdf = false,
  onSwitchOffice,
}) {
  const { t } = useTranslation();
  const isMobile = useMediaQuery(MEDIA_QUERIES.SM_DOWN);
  const needsGuard = !isShadowPdf && size > LARGE_PDF_GUARD_BYTES;
  const [confirmed, setConfirmed] = useState(!needsGuard);
  const [state, setState] = useState({ status: 'loading', blobUrl: null, pct: null, loaded: 0, total: 0 });

  useEffect(() => {
    setConfirmed(!needsGuard);
  }, [url, needsGuard]);

  useEffect(() => {
    if (!confirmed) return undefined;
    let cancelled = false;
    let objectUrl = null;
    setState({ status: 'loading', blobUrl: null, pct: null, loaded: 0, total: 0 });

    (async () => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(String(resp.status));

        let blob;
        const total = Number(resp.headers?.get?.('content-length') || 0);
        if (resp.body && typeof resp.body.getReader === 'function' && total > 0) {
          const reader = resp.body.getReader();
          const chunks = [];
          let loaded = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (cancelled) {
              reader.cancel().catch(() => {});
              return;
            }
            chunks.push(value);
            loaded += value.byteLength;
            setState({
              status: 'loading',
              blobUrl: null,
              pct: Math.min(99, Math.round((loaded / total) * 100)),
              loaded,
              total,
            });
          }
          blob = new Blob(chunks, { type: 'application/pdf' });
        } else {
          blob = await resp.blob();
        }

        if (cancelled) return;
        // 有些对象的 MIME 会落成 octet-stream，浏览器据此不会启用 PDF 阅读器
        const typed = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(typed);
        setState({ status: 'ready', blobUrl: objectUrl, pct: 100, loaded: total, total });
      } catch {
        if (!cancelled) setState({ status: 'error', blobUrl: null, pct: null, loaded: 0, total: 0 });
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, confirmed]);

  if (!confirmed) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <FileText className="w-8 h-8 text-ink-3" strokeWidth={1.6} />
        <div className="text-sm font-medium text-ink">{t('preview.largePdfTitle', { size: formatSize(size) })}</div>
        <div className="max-w-sm text-meta text-ink-3">{t('preview.largePdfDesc')}</div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex h-9 items-center gap-1.5 rounded-control bg-ink px-4 text-ui font-medium text-page hover:opacity-90 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t('preview.directDownload')}
            </button>
          )}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-control bg-field px-4 text-ui text-ink-2 hover:bg-hover hover:text-ink"
          >
            <ExternalLink className="w-4 h-4" />
            {t('preview.openInNewTab')}
          </a>
          <button
            type="button"
            onClick={() => setConfirmed(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-ui text-ink-3 hover:bg-hover hover:text-ink cursor-pointer"
          >
            {t('preview.continuePreview')}
          </button>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8">
        <div className="text-sm text-ink-2">{t('preview.pdfFailed')}</div>
        {onDownload && (
          <button
            onClick={onDownload}
            className="flex items-center gap-2 px-4 py-2.5 rounded-card bg-ink hover:opacity-90 text-page text-ui font-semibold transition-opacity cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {t('preview.downloadFile')}
          </button>
        )}
      </div>
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2.5 text-meta text-ink-3 p-6">
        <div className="flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>
            {state.pct != null
              ? t('preview.loadingProgress', { pct: state.pct, loaded: formatSize(state.loaded), total: formatSize(state.total) })
              : t('preview.loading')}
          </span>
        </div>
        {state.pct != null && (
          <div className="w-48 h-1.5 rounded-pill bg-field overflow-hidden">
            <div
              className="h-full bg-ink transition-[width] duration-fast"
              style={{ width: `${state.pct}%` }}
            />
          </div>
        )}
      </div>
    );
  }

  const showTopBar = isShadowPdf || isMobile;

  return (
    <div className="w-full h-full flex flex-col bg-surface">
      {showTopBar && (
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-field/70 border-b border-line text-meta text-ink-3 sm:px-4">
          <span>{isShadowPdf ? t('preview.convertedPdfHint') : t('preview.mobilePdfHint')}</span>
          <div className="flex items-center gap-3">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-brand-text hover:underline"
            >
              {isShadowPdf ? t('preview.openPdfTab') : t('preview.openInNewTab')}
              <ExternalLink className="w-3 h-3" />
            </a>
            {isShadowPdf && onSwitchOffice && (
              <button
                type="button"
                onClick={onSwitchOffice}
                className="text-ink-2 hover:text-ink transition-colors cursor-pointer"
              >
                {t('preview.switchOfficeViewer')}
              </button>
            )}
          </div>
        </div>
      )}
      <iframe src={state.blobUrl} title={name} className="min-h-0 flex-1 w-full border-0 bg-surface" />
    </div>
  );
}
