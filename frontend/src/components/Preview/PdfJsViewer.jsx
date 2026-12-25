import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Download, Loader2, RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';
import { reportPreviewEvent } from './telemetry.js';

let workerConfigured = false;
async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!workerConfigured && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
    workerConfigured = true;
  }
  return pdfjs;
}

/**
 * PdfJsViewer — 按需懒加载的 PDF.js 兼容阅读器（独立 lazy chunk）。
 * 解决 iOS Safari / 微信内置浏览器等移动端 WebView 对 `<iframe src="blob:...">`
 * 仅渲染首页或白屏的问题，并支持 Range 分片拉取与中文 CMap 字体映射。
 */
export default function PdfJsViewer({ url, file, onDownload, onSwitchNative = null }) {
  const { t } = useTranslation();
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const pdfDocRef = useRef(null);
  const renderTaskRef = useRef(null);

  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [numPages, setNumPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loadingTask = null;
    setStatus('loading');
    setNumPages(0);
    setPageNum(1);
    setZoom(1);

    loadPdfJs()
      .then((pdfjs) => {
        if (cancelled) return null;
        loadingTask = pdfjs.getDocument({
          url,
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          disableAutoFetch: true,
          disableStream: false,
        });
        return loadingTask.promise;
      })
      .then((doc) => {
        if (!doc || cancelled) {
          doc?.destroy?.();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages || 1);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        reportPreviewEvent({
          file,
          viewer: 'pdfjs',
          event: 'error',
          detail: err?.message || 'pdfjs_load_failed',
        });
      });

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel?.();
      loadingTask?.destroy?.();
      pdfDocRef.current?.destroy?.();
      pdfDocRef.current = null;
    };
  }, [url, attempt, file]);

  const renderPage = useCallback(async () => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!doc || !canvas || !container || status !== 'ready') return;

    renderTaskRef.current?.cancel?.();
    setRendering(true);

    try {
      const page = await doc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const availableWidth = Math.max(280, container.clientWidth - 24);
      const fitScale = availableWidth / baseViewport.width;
      const cssScale = Math.min(Math.max(fitScale * zoom, 0.5), 4);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const viewport = page.getViewport({ scale: cssScale });
      const renderViewport = page.getViewport({ scale: cssScale * dpr });

      canvas.width = Math.floor(renderViewport.width);
      canvas.height = Math.floor(renderViewport.height);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const task = page.render({ canvasContext: ctx, viewport: renderViewport });
      renderTaskRef.current = task;
      await task.promise;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') {
        reportPreviewEvent({
          file,
          viewer: 'pdfjs',
          event: 'error',
          detail: err?.message || 'pdfjs_render_failed',
        });
      }
    } finally {
      setRendering(false);
    }
  }, [pageNum, zoom, status, file]);

  useEffect(() => {
    renderPage();
  }, [renderPage]);

  if (status === 'loading') {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-meta text-ink-3">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t('preview.loading')}
      </div>
    );
  }

  if (status === 'error') {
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
          {onSwitchNative && (
            <button
              type="button"
              onClick={onSwitchNative}
              className="px-3.5 py-2 rounded-control bg-field hover:bg-hover text-ink text-ui font-medium transition-colors cursor-pointer"
            >
              {t('preview.pdfUseNative')}
            </button>
          )}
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

  return (
    <div className="h-full flex flex-col bg-inset">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-surface border-b border-line text-meta">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            aria-label={t('preview.pdfPrevPage')}
            title={t('preview.pdfPrevPage')}
            className="p-1.5 rounded-sm text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 tabular-nums text-ink-2">
            {pageNum} / {numPages}
          </span>
          <button
            type="button"
            disabled={pageNum >= numPages}
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            aria-label={t('preview.pdfNextPage')}
            title={t('preview.pdfNextPage')}
            className="p-1.5 rounded-sm text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            aria-label={t('preview.zoomOut')}
            title={t('preview.zoomOut')}
            className="p-1.5 rounded-sm text-ink-2 hover:bg-hover hover:text-ink transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="min-w-[3rem] text-center tabular-nums text-ink-3">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            aria-label={t('preview.zoomIn')}
            title={t('preview.zoomIn')}
            className="p-1.5 rounded-sm text-ink-2 hover:bg-hover hover:text-ink transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          {onSwitchNative && (
            <button
              type="button"
              onClick={onSwitchNative}
              className="ml-1 px-2 py-1 rounded-sm text-caption text-brand-text hover:bg-hover transition-colors cursor-pointer"
            >
              {t('preview.pdfUseNative')}
            </button>
          )}
        </div>
      </div>

      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-auto p-3 flex justify-center items-start">
        {rendering && (
          <div className="absolute top-3 right-3 z-raised p-1.5 rounded-pill bg-surface/90 border border-line text-ink-3">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        )}
        <canvas ref={canvasRef} className="bg-white shadow-raised rounded-xs" />
      </div>
    </div>
  );
}
