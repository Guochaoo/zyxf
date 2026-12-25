import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Code2, Copy, Download, Eye, Loader2, RefreshCw } from 'lucide-react';
import {
  TEXT_PREVIEW_MAX_CHARS,
  TEXT_PREVIEW_RANGE_BYTES,
} from '../../constants/interaction.js';
import { normalizeExt } from '../../utils.js';
import { decodeTextBuffer, isRangeResponsePartial } from './textDecode.js';
import { reportPreviewEvent } from './telemetry.js';

const MarkdownRenderer = lazy(() => import('./MarkdownRenderer.jsx'));
const CodeHighlighter = lazy(() => import('./CodeHighlighter.jsx'));

const MAX_CHARS = TEXT_PREVIEW_MAX_CHARS;
const RANGE_BYTES = TEXT_PREVIEW_RANGE_BYTES;

const MARKDOWN_EXTS = new Set(['md', 'markdown']);
const CODE_EXTS = new Set([
  'c', 'cpp', 'cc', 'cxx', 'h', 'hpp',
  'py', 'java', 'js', 'jsx', 'ts', 'tsx',
  'json', 'yaml', 'yml', 'xml', 'html', 'css', 'scss', 'less',
  'sql', 'sh', 'bash', 'bat', 'cmd', 'tex', 'ini', 'conf', 'env', 'toml',
]);

async function fetchTextWithRangeFallback(url, signal) {
  try {
    const resp = await fetch(url, {
      signal,
      headers: { Range: `bytes=0-${RANGE_BYTES - 1}` },
    });
    if (resp.status === 416) {
      // 空文件或远端不支持该区间，回退普通 GET
      return await fetch(url, { signal });
    }
    return resp;
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    // 若外链下载域未放行 Range 预检头导致 CORS 失败，静默回退无 Range 的普通请求
    return await fetch(url, { signal });
  }
}

/**
 * TextViewer — 文本 / 代码 / Markdown 在线预览。
 *
 * - 优先带 `Range: bytes=0-524287` 局部拉取，避免几十 MB 的日志/数据集整包下载。
 * - 自动兼容 UTF-8 与 GB18030，并在 Range 截断边界安全剔除半个多字节字符。
 * - Markdown 默认懒加载安全渲染视图（可切源码）；代码文件懒加载轻量语法高亮。
 */
export default function TextViewer({ url, file, ext, onDownload }) {
  const { t } = useTranslation();
  const normalizedExt = useMemo(() => normalizeExt(ext ?? file?.ext), [ext, file?.ext]);
  const isMarkdown = MARKDOWN_EXTS.has(normalizedExt);
  const isCode = CODE_EXTS.has(normalizedExt);

  const [viewMode, setViewMode] = useState(isMarkdown ? 'rendered' : 'source');
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const [state, setState] = useState({ status: 'loading', text: '', truncated: false });

  useEffect(() => {
    setViewMode(isMarkdown ? 'rendered' : 'source');
  }, [isMarkdown, url]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setState({ status: 'loading', text: '', truncated: false });

    fetchTextWithRangeFallback(url, controller.signal)
      .then(async (resp) => {
        if (!resp.ok) throw new Error(String(resp.status));
        const partialByRange = isRangeResponsePartial(resp);
        const buf = await resp.arrayBuffer();
        const text = decodeTextBuffer(buf, { isPartial: partialByRange });
        const truncated = partialByRange || text.length > MAX_CHARS;
        return {
          text: text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) : text,
          truncated,
        };
      })
      .then(({ text, truncated }) => {
        if (!cancelled) setState({ status: 'ready', text, truncated });
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setState({ status: 'error', text: '', truncated: false });
        reportPreviewEvent({
          file,
          viewer: isMarkdown ? 'markdown' : isCode ? 'code' : 'text',
          event: 'error',
          detail: err?.message || 'fetch_failed',
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url, attempt, file, isCode, isMarkdown]);

  const handleCopy = useCallback(async () => {
    if (!state.text || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(state.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }, [state.text]);

  if (state.status === 'loading') {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-meta text-ink-3">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t('preview.loading')}
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8">
        <div className="text-sm text-ink-2">{t('preview.textFailed')}</div>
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
    <div className="min-h-full flex flex-col bg-surface">
      {(isMarkdown || isCode || state.text.length > 0) && (
        <div className="sticky top-0 z-raised shrink-0 flex items-center justify-between gap-2 px-4 py-2 bg-field/85 backdrop-blur-sm border-b border-line text-meta">
          <div className="flex items-center gap-2">
            {isMarkdown && (
              <div className="inline-flex rounded-sm bg-surface p-0.5 border border-line" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'rendered'}
                  onClick={() => setViewMode('rendered')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xs text-meta transition-colors cursor-pointer ${
                    viewMode === 'rendered'
                      ? 'bg-ink text-page font-medium'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {t('preview.markdownRendered')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'source'}
                  onClick={() => setViewMode('source')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xs text-meta transition-colors cursor-pointer ${
                    viewMode === 'source'
                      ? 'bg-ink text-page font-medium'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  {t('preview.markdownSource')}
                </button>
              </div>
            )}
            {!isMarkdown && normalizedExt && (
              <span className="uppercase text-caption text-ink-3 font-mono">{normalizedExt}</span>
            )}
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-meta text-ink-2 hover:bg-hover hover:text-ink transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-text" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? t('preview.textCopied') : t('preview.copyText')}
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0">
        {isMarkdown && viewMode === 'rendered' ? (
          <Suspense
            fallback={
              <pre className="p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap break-words font-mono">
                {state.text}
              </pre>
            }
          >
            <MarkdownRenderer content={state.text} />
          </Suspense>
        ) : isCode ? (
          <Suspense
            fallback={
              <pre className="p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap break-words font-mono">
                {state.text}
              </pre>
            }
          >
            <CodeHighlighter code={state.text} ext={normalizedExt} />
          </Suspense>
        ) : (
          <pre className="p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap break-words font-mono">
            {state.text}
          </pre>
        )}
      </div>

      {state.truncated && (
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2.5 bg-field border-t border-line text-meta text-ink-2">
          <span>{t('preview.truncated')}</span>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="shrink-0 inline-flex items-center gap-1 text-brand-text hover:underline cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {t('preview.downloadFile')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
