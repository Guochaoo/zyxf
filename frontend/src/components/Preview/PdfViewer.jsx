import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import useMediaQuery from '../../hooks/useMediaQuery.js';
import { MEDIA_QUERIES } from '../../constants/layout.js';
import { reportPreviewEvent } from './telemetry.js';

const PdfJsViewer = lazy(() => import('./PdfJsViewer.jsx'));

function needsPdfJsByUa() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isWeChat = /MicroMessenger/i.test(ua);
  const isAndroidMobile = /Android/i.test(ua);
  return isIOS || isWeChat || isAndroidMobile;
}

/**
 * PdfViewer — 桌面端走浏览器原生 `blob:` 阅读器（零额外开销，保留自带搜索/打印）；
 * iOS Safari / 微信内置浏览器 / 移动端自动按需切换至懒加载的 `PdfJsViewer`（Range 分片加载，
 * 避免移动端 `<iframe src="blob:...">` 白屏或只显示首页）。
 */
export default function PdfViewer({ url, file, name, onDownload }) {
  const { t } = useTranslation();
  const isMobile = useMediaQuery(MEDIA_QUERIES.SM_DOWN);
  const defaultPdfJs = isMobile || needsPdfJsByUa();
  const [engine, setEngine] = useState(() => (defaultPdfJs ? 'pdfjs' : 'native'));
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'loading', blobUrl: null });

  useEffect(() => {
    setEngine(defaultPdfJs ? 'pdfjs' : 'native');
  }, [url, defaultPdfJs]);

  useEffect(() => {
    if (engine !== 'native') return undefined;
    const controller = new AbortController();
    let cancelled = false;
    let objectUrl = null;
    setState({ status: 'loading', blobUrl: null });

    fetch(url, { signal: controller.signal })
      .then((resp) => {
        if (!resp.ok) throw new Error(String(resp.status));
        return resp.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        // 有些对象的 MIME 会落成 octet-stream，浏览器据此不会启用 PDF 阅读器
        const typed = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(typed);
        setState({ status: 'ready', blobUrl: objectUrl });
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setState({ status: 'error', blobUrl: null });
        reportPreviewEvent({
          file,
          viewer: 'pdf',
          event: 'error',
          detail: err?.message || 'pdf_fetch_failed',
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, engine, attempt, file]);

  if (engine === 'pdfjs') {
    return (
      <Suspense
        fallback={
          <div className="h-full flex items-center justify-center gap-2 text-meta text-ink-3">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t('preview.loading')}
          </div>
        }
      >
        <PdfJsViewer
          url={url}
          file={file}
          onDownload={onDownload}
          onSwitchNative={!defaultPdfJs ? () => setEngine('native') : null}
        />
      </Suspense>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="text-sm text-ink-2">{t('preview.pdfFailed')}</div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-field hover:bg-hover text-ink text-ui font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {t('preview.reload')}
          </button>
          <button
            type="button"
            onClick={() => {
              setEngine('pdfjs');
              reportPreviewEvent({ file, viewer: 'pdf', event: 'fallback', detail: 'switch_pdfjs' });
            }}
            className="px-3.5 py-2 rounded-control bg-field hover:bg-hover text-ink text-ui font-medium transition-colors cursor-pointer"
          >
            {t('preview.pdfUseCompat')}
          </button>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="flex items-center gap-2 px-4 py-2 rounded-control bg-ink hover:opacity-90 text-page text-ui font-medium transition-opacity cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t('preview.downloadFile')}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-meta text-ink-3">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t('preview.loading')}
      </div>
    );
  }

  return <iframe src={state.blobUrl} title={name} className="h-full w-full border-0 bg-surface" />;
}
