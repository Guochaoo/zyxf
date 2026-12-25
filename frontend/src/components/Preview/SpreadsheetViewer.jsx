import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { SPREADSHEET_MAX_ROWS } from '../../constants/interaction.js';
import { formatDate, normalizeExt } from '../../utils.js';
import { decodeTextBuffer } from './textDecode.js';
import { reportPreviewEvent } from './telemetry.js';

/**
 * 轻量 RFC 4180 CSV 解析器（支持引号转义与行内换行）。
 */
export function parseCsvRows(text, maxRows = SPREADSHEET_MAX_ROWS + 1) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (rows.length >= maxRows) return rows;
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function formatCell(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return formatDate(val.getTime());
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  return String(val);
}

/**
 * SpreadsheetViewer — 纯前端表格预览（独立 lazy chunk，支持 `.xlsx` 多工作表与 `.csv`）。
 */
export default function SpreadsheetViewer({ url, file, ext, onDownload }) {
  const { t } = useTranslation();
  const normalizedExt = useMemo(() => normalizeExt(ext ?? file?.ext), [ext, file?.ext]);
  const [attempt, setAttempt] = useState(0);
  const [activeSheet, setActiveSheet] = useState(0);
  const [state, setState] = useState({ status: 'loading', sheets: [] });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setState({ status: 'loading', sheets: [] });
    setActiveSheet(0);

    fetch(url, { signal: controller.signal })
      .then(async (resp) => {
        if (!resp.ok) throw new Error(String(resp.status));
        const buf = await resp.arrayBuffer();
        if (normalizedExt === 'csv') {
          const text = decodeTextBuffer(buf);
          const rows = parseCsvRows(text);
          return [{ sheet: 'CSV', data: rows }];
        }
        const { default: readXlsxFile } = await import('read-excel-file/browser');
        const sheets = await readXlsxFile(new Blob([buf]));
        return Array.isArray(sheets) ? sheets : [];
      })
      .then((sheets) => {
        if (!cancelled) setState({ status: 'ready', sheets });
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setState({ status: 'error', sheets: [] });
        reportPreviewEvent({
          file,
          viewer: 'spreadsheet',
          event: 'error',
          detail: err?.message || 'sheet_parse_failed',
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url, attempt, file, normalizedExt]);

  const currentSheet = state.sheets[activeSheet] || state.sheets[0] || null;
  const { headers, bodyRows, colCount, truncated } = useMemo(() => {
    const rows = currentSheet?.data || [];
    if (!rows.length) return { headers: [], bodyRows: [], colCount: 0, truncated: false };
    const isTruncated = rows.length > SPREADSHEET_MAX_ROWS;
    const limited = isTruncated ? rows.slice(0, SPREADSHEET_MAX_ROWS) : rows;
    const maxCols = limited.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0);
    return {
      headers: limited[0] || [],
      bodyRows: limited.slice(1),
      colCount: maxCols,
      truncated: isTruncated,
    };
  }, [currentSheet]);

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

  if (!currentSheet || colCount === 0) {
    return (
      <div className="h-full flex items-center justify-center text-meta text-ink-3 p-8">
        {t('preview.emptyDocument')}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-surface">
      {state.sheets.length > 1 && (
        <div className="shrink-0 flex items-center gap-1 overflow-x-auto px-3 py-2 bg-field/80 border-b border-line" role="tablist">
          {state.sheets.map((s, idx) => (
            <button
              key={`${s.sheet}-${idx}`}
              type="button"
              role="tab"
              aria-selected={idx === activeSheet}
              onClick={() => setActiveSheet(idx)}
              className={`shrink-0 px-3 py-1 rounded-sm text-meta transition-colors cursor-pointer ${
                idx === activeSheet
                  ? 'bg-ink text-page font-medium'
                  : 'text-ink-2 hover:bg-hover hover:text-ink'
              }`}
            >
              {s.sheet}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full border-collapse text-meta text-ink">
          <thead className="sticky top-0 z-raised bg-field">
            <tr>
              <th className="w-10 px-2 py-2 border-b border-r border-line text-center text-caption font-normal text-ink-3 tabular-nums">
                #
              </th>
              {Array.from({ length: colCount }, (_, cIdx) => (
                <th
                  key={cIdx}
                  className="px-3 py-2 border-b border-r border-line text-left font-semibold text-ink whitespace-nowrap max-w-[280px] truncate"
                  title={formatCell(headers[cIdx])}
                >
                  {formatCell(headers[cIdx])}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-hover/60">
                <td className="px-2 py-1.5 border-b border-r border-line text-center text-caption text-ink-3 tabular-nums bg-field/40">
                  {rIdx + 2}
                </td>
                {Array.from({ length: colCount }, (_, cIdx) => {
                  const val = formatCell(row?.[cIdx]);
                  return (
                    <td
                      key={cIdx}
                      className="px-3 py-1.5 border-b border-r border-line whitespace-nowrap max-w-[320px] truncate tabular-nums"
                      title={val}
                    >
                      {val}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {truncated && (
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 bg-field border-t border-line text-meta text-ink-2">
          <span>{t('preview.sheetTruncated', { count: SPREADSHEET_MAX_ROWS })}</span>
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
