import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download, ExternalLink, FileSpreadsheet, FileText, Globe, Loader2, RefreshCw } from 'lucide-react';
import { OFFICE_SOFT_TIMEOUT_MS } from '../../constants/interaction.js';
import { MEDIA_QUERIES } from '../../constants/layout.js';
import useMediaQuery from '../../hooks/useMediaQuery.js';
import { formatSize, isLargeFile, normalizeExt } from '../../utils.js';
import { reportPreviewEvent } from './telemetry.js';

const DocxLocalViewer = lazy(() => import('./DocxLocalViewer.jsx'));
const SpreadsheetViewer = lazy(() => import('./SpreadsheetViewer.jsx'));

function getLocalModeForExt(ext) {
  const e = normalizeExt(ext);
  if (e === 'docx') return 'docx';
  if (e === 'xlsx') return 'spreadsheet';
  return null;
}

export default function OfficeViewer({ url, file, name, onDownload }) {
  const { t } = useTranslation();
  const isMobile = useMediaQuery(MEDIA_QUERIES.SM_DOWN);
  const ext = useMemo(() => normalizeExt(file?.ext || name?.split('.').pop()), [file?.ext, name]);
  const localKind = useMemo(() => getLocalModeForExt(ext), [ext]);
  const shouldGateInitially = isMobile || isLargeFile(file?.size);

  const [engine, setEngine] = useState(() => (shouldGateInitially ? 'gate' : 'microsoft'));
  const [loading, setLoading] = useState(true);
  const [timedOut, setTimedOut] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);

  // 嵌入优先走 embed.aspx（工具栏更紧凑），新标签页打开保留 view.aspx
  const embedViewerUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`;
  const externalViewerUrl = `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`;

  useEffect(() => {
    setEngine(shouldGateInitially ? 'gate' : 'microsoft');
    setLoading(true);
    setTimedOut(false);
  }, [url, shouldGateInitially]);

  useEffect(() => {
    if (engine !== 'microsoft' || !loading) return undefined;
    const timer = setTimeout(() => {
      setTimedOut(true);
      reportPreviewEvent({
        file,
        viewer: 'office',
        event: 'timeout',
        detail: `soft_timeout_${OFFICE_SOFT_TIMEOUT_MS}ms`,
      });
    }, OFFICE_SOFT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [engine, loading, iframeKey, file]);

  const switchToLocal = () => {
    if (!localKind) return;
    setEngine('local');
    setTimedOut(false);
    reportPreviewEvent({
      file,
      viewer: 'office',
      event: 'fallback',
      detail: `local_${localKind}`,
    });
  };

  const switchToMicrosoft = () => {
    setEngine('microsoft');
    setLoading(true);
    setTimedOut(false);
    setIframeKey((n) => n + 1);
  };

  if (engine === 'gate') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 p-6 text-center bg-surface">
        <div className="w-14 h-14 rounded-panel bg-field border border-line flex items-center justify-center text-ink-2">
          {localKind === 'spreadsheet' ? <FileSpreadsheet className="w-7 h-7" /> : <FileText className="w-7 h-7" />}
        </div>
        <div className="space-y-1 max-w-md">
          <div className="text-body font-medium text-ink break-all">{name}</div>
          <div className="text-meta text-ink-3">
            {file?.size ? `${formatSize(file.size)} · ` : ''}
            {t('preview.officeGateHint')}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {localKind && (
            <button
              type="button"
              onClick={switchToLocal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-ink hover:opacity-90 text-page text-ui font-medium transition-opacity cursor-pointer"
            >
              {t('preview.officeUseLocal')}
            </button>
          )}
          <button
            type="button"
            onClick={switchToMicrosoft}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-control text-ui font-medium transition-colors cursor-pointer ${
              localKind
                ? 'bg-field hover:bg-hover text-ink'
                : 'bg-ink hover:opacity-90 text-page'
            }`}
          >
            <Globe className="w-4 h-4" />
            {t('preview.officeStartOnline')}
          </button>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-field hover:bg-hover text-ink-2 hover:text-ink text-ui transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t('preview.directDownload')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex flex-col bg-surface">
      {/* 顶部辅助提示栏 */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-field/60 border-b border-line text-meta text-ink-3">
        <span>
          {engine === 'local' ? t('preview.officeLocalPoweredBy') : t('preview.officePoweredBy')}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {localKind && engine === 'microsoft' && (
            <button
              type="button"
              onClick={switchToLocal}
              className="inline-flex items-center gap-1 text-brand-text hover:underline cursor-pointer"
            >
              {t('preview.officeUseLocal')}
            </button>
          )}
          {engine === 'local' && (
            <button
              type="button"
              onClick={switchToMicrosoft}
              className="inline-flex items-center gap-1 text-brand-text hover:underline cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              {t('preview.officeUseOnline')}
            </button>
          )}
          {engine === 'microsoft' && (
            <button
              type="button"
              onClick={switchToMicrosoft}
              className="inline-flex items-center gap-1 text-ink-2 hover:text-ink transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              {t('preview.reload')}
            </button>
          )}
          <a
            href={externalViewerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-brand-text hover:underline"
          >
            {t('preview.openInNewTab')} <ExternalLink className="w-3 h-3" />
          </a>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1 text-ink-2 hover:text-ink transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" /> {t('preview.directDownload')}
            </button>
          )}
        </div>
      </div>

      {/* 软超时提示条 */}
      {engine === 'microsoft' && timedOut && loading && (
        <div
          role="status"
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-orange-soft border-b border-line text-meta text-orange-text"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {t('preview.officeSlowHint')}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {localKind && (
              <button
                type="button"
                onClick={switchToLocal}
                className="px-2.5 py-1 rounded-sm bg-ink text-page text-caption font-medium hover:opacity-90 transition-opacity cursor-pointer"
              >
                {t('preview.officeUseLocal')}
              </button>
            )}
            <a
              href={externalViewerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-sm bg-surface text-ink text-caption font-medium hover:bg-hover transition-colors"
            >
              {t('preview.openInNewTab')}
            </a>
            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                className="px-2.5 py-1 rounded-sm bg-surface text-ink text-caption font-medium hover:bg-hover transition-colors cursor-pointer"
              >
                {t('preview.directDownload')}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="relative flex-1 min-h-0 w-full h-full">
        {engine === 'local' ? (
          <Suspense
            fallback={
              <div className="h-full flex items-center justify-center gap-2 text-meta text-ink-3">
                <Loader2 className="w-4 h-4 animate-spin" />
                {t('preview.localParsing')}
              </div>
            }
          >
            {localKind === 'docx' ? (
              <DocxLocalViewer url={url} file={file} onDownload={onDownload} />
            ) : (
              <SpreadsheetViewer url={url} file={file} ext={ext} onDownload={onDownload} />
            )}
          </Suspense>
        ) : (
          <>
            {loading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-ink-3 gap-2 bg-surface z-raised">
                <Loader2 className="w-6 h-6 animate-spin text-brand-text" />
                <div className="text-meta">{t('preview.officeLoading')}</div>
              </div>
            )}

            <iframe
              key={iframeKey}
              src={embedViewerUrl}
              title={name}
              className="w-full h-full border-0"
              onLoad={() => {
                setLoading(false);
                setTimedOut(false);
              }}
              allowFullScreen
            />
          </>
        )}
      </div>
    </div>
  );
}
