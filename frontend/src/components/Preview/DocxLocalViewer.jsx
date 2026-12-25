import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import DOMPurify from 'dompurify';
import { reportPreviewEvent } from './telemetry.js';
import './preview.css';

async function convertDocxToSafeHtml(arrayBuffer) {
  const mod = await import('mammoth/mammoth.browser');
  const mammoth = mod.default || mod;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  return DOMPurify.sanitize(result?.value || '', {
    USE_PROFILES: { html: true },
  });
}

/**
 * DocxLocalViewer — 纯前端 DOCX 本地快速预览（独立 lazy chunk，按需加载）。
 * 适用于微软在线预览超时、网络受限或移动端快速查看正文。
 */
export default function DocxLocalViewer({ url, file, onDownload }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'loading', html: '' });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setState({ status: 'loading', html: '' });

    fetch(url, { signal: controller.signal })
      .then((resp) => {
        if (!resp.ok) throw new Error(String(resp.status));
        return resp.arrayBuffer();
      })
      .then((buf) => convertDocxToSafeHtml(buf))
      .then((html) => {
        if (!cancelled) setState({ status: 'ready', html });
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setState({ status: 'error', html: '' });
        reportPreviewEvent({
          file,
          viewer: 'docx',
          event: 'error',
          detail: err?.message || 'docx_parse_failed',
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url, attempt, file]);

  if (state.status === 'loading') {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-meta text-ink-3">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t('preview.localParsing')}
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="text-sm text-ink-2">{t('preview.localParseFailed')}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-field hover:bg-hover text-ink text-ui font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {t('preview.reload')}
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

  return (
    <div className="min-h-full bg-surface">
      {state.html ? (
        <article
          className="preview-prose max-w-3xl mx-auto px-5 py-6 sm:px-8"
          dangerouslySetInnerHTML={{ __html: state.html }}
        />
      ) : (
        <div className="py-16 text-center text-meta text-ink-3">{t('preview.emptyDocument')}</div>
      )}
    </div>
  );
}
