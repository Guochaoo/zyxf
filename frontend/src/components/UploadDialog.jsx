import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  File,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  Loader2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { ALLOWED_EXTS, ARCHIVE_EXTS, isExtAllowed } from '@worker/extPolicy.js';
import { MAX_UPLOAD_BYTES } from '@worker/constants.js';
import { uploadFile } from '../api.js';
import { errMsg, formatSize, normalizeExt } from '../utils.js';
import { useModalDialog } from '../hooks/useModalDialog.js';
import { UPLOAD_CONCURRENCY } from '../constants/interaction.js';

const CONCURRENCY = UPLOAD_CONCURRENCY;
const ACCEPT_ATTR = [...ALLOWED_EXTS].map((e) => `.${e}`).join(',');
const REJECT_HIDE_MS = 2600;
const RING_INSET = 1;
const RING_RADIUS = 13; // 匹配 --radius-panel (14px) - 1px 内缩

const PROGRESS_BAR_COLOR = { error: 'bg-red', done: 'bg-green' };
const SHEET_EXTS = new Set(['xls', 'xlt', 'et', 'xlsx', 'xltx', 'csv']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']);

function fileExt(name) {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? normalizeExt(name.slice(idx + 1)) : '';
}

function UploadTypeIcon({ name, className = 'w-5 h-5 text-ink-2 shrink-0' }) {
  const ext = fileExt(name);
  let Icon = File;
  if (ARCHIVE_EXTS.has(ext)) Icon = FileArchive;
  else if (SHEET_EXTS.has(ext)) Icon = FileSpreadsheet;
  else if (IMAGE_EXTS.has(ext)) Icon = FileImage;
  else if (ext) Icon = FileText;
  return <Icon className={className} strokeWidth={1.75} aria-hidden />;
}

/** 从顶部正中起顺时针绘制圆角矩形进度环（借鉴 BoardUI FileUpload）。 */
function ringPath(width, height, inset, radius) {
  const x0 = inset;
  const y0 = inset;
  const x1 = width - inset;
  const y1 = height - inset;
  const r = Math.max(0, Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2));
  const arc = (endX, endY) => `A ${r} ${r} 0 0 1 ${endX} ${endY}`;

  return [
    `M ${width / 2} ${y0}`,
    `H ${x1 - r}`,
    arc(x1, y0 + r),
    `V ${y1 - r}`,
    arc(x1 - r, y1),
    `H ${x0 + r}`,
    arc(x0, y1 - r),
    `V ${y0 + r}`,
    arc(x0 + r, y0),
    'Z',
  ].join(' ');
}

export default function UploadDialog({ folderId, onClose, onDone }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const boxRef = useRef(null);
  const rejectTimerRef = useRef(null);
  const [files, setFiles] = useState([]); // {file, progress, status, error}
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [rejection, setRejection] = useState(null);
  const [box, setBox] = useState({ width: 460, height: 164 });

  // 上传中不允许 Esc 关闭（会中断在途上传）；空闲时 Esc 关闭 + Tab 循环 + 焦点归还。
  const panelRef = useModalDialog({ enabled: !busy, onClose });

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setBox({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => () => clearTimeout(rejectTimerRef.current), []);

  const showRejection = (msg) => {
    setRejection(msg);
    clearTimeout(rejectTimerRef.current);
    rejectTimerRef.current = setTimeout(() => setRejection(null), REJECT_HIDE_MS);
  };

  const addFiles = (list) => {
    const accepted = [];
    let firstRejection = null;
    for (const f of Array.from(list || [])) {
      const ext = fileExt(f.name);
      if (ext && !isExtAllowed(ext)) {
        if (!firstRejection) firstRejection = t('upload.unsupportedExt', { ext });
        continue;
      }
      if (f.size > MAX_UPLOAD_BYTES) {
        if (!firstRejection) {
          firstRejection = t('upload.tooLarge', { max: formatSize(MAX_UPLOAD_BYTES) });
        }
        continue;
      }
      accepted.push({ file: f, progress: 0, status: 'pending' });
    }
    if (firstRejection) showRejection(firstRejection);
    else setRejection(null);
    if (accepted.length) setFiles((prev) => [...prev, ...accepted]);
  };

  const removeFile = (target) => {
    setFiles((prev) => prev.filter((it) => it.file !== target));
  };

  const onPick = (e) => {
    addFiles(e.target.files || []);
    e.target.value = '';
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files || []);
  };

  const uploadOne = async (item) => {
    // BUG-01：按下方的 setFiles 会把 item 换成新对象，所以只能按 `item.file` 比对，
    // 否则进度/状态永远停在初始态。
    const isItem = (it) => it.file === item.file;
    setFiles((prev) => prev.map((it) => (isItem(it) ? { ...it, status: 'uploading' } : it)));
    try {
      await uploadFile({
        file: item.file,
        folderId,
        onProgress: (p) =>
          setFiles((prev) => prev.map((it) => (isItem(it) ? { ...it, progress: p } : it))),
      });
      setFiles((prev) =>
        prev.map((it) => (isItem(it) ? { ...it, status: 'done', progress: 100 } : it))
      );
    } catch (e) {
      setFiles((prev) =>
        prev.map((it) => (isItem(it) ? { ...it, status: 'error', error: errMsg(e) } : it))
      );
    }
  };

  const start = async () => {
    if (!files.length) return;
    setBusy(true);
    setRejection(null);
    const pending = files.filter((f) => f.status !== 'done');
    for (let i = 0; i < pending.length; i += CONCURRENCY) {
      await Promise.all(pending.slice(i, i + CONCURRENCY).map(uploadOne));
    }
    setBusy(false);
    onDone?.();
  };

  const summary = useMemo(() => {
    const total = files.length;
    const done = files.filter((f) => f.status === 'done').length;
    const failed = files.filter((f) => f.status === 'error').length;
    const totalBytes = files.reduce((sum, f) => sum + (f.file.size || 0), 0);
    const progress = total
      ? Math.round(
          files.reduce((sum, f) => sum + (f.status === 'done' ? 100 : f.progress), 0) / total
        )
      : 0;
    return { total, done, failed, totalBytes, progress };
  }, [files]);

  const allSettled =
    !busy && summary.total > 0 && summary.done + summary.failed === summary.total;
  const phase = busy ? 'uploading' : allSettled ? 'complete' : 'idle';
  const showRing = phase !== 'idle';
  const ringStroke =
    phase === 'complete'
      ? summary.failed > 0
        ? 'var(--red)'
        : 'var(--green)'
      : 'var(--upload-ring)';
  const badgeModifier =
    phase === 'complete'
      ? summary.failed > 0
        ? 'rb-upload-badge--error'
        : 'rb-upload-badge--done'
      : '';
  const progressD = useMemo(
    () => ringPath(box.width, box.height, RING_INSET, RING_RADIUS),
    [box.width, box.height]
  );

  const openPicker = () => {
    if (!busy) inputRef.current?.click();
  };

  const hasPending = files.some((f) => f.status !== 'done');

  return (
    <div
      className="fixed inset-0 bg-black/60 z-modal flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('upload.title')}
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-panel bg-surface text-ink shadow-dialog p-4 sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-body font-semibold text-ink">
            <Upload className="w-4 h-4 text-ink-2" aria-hidden />
            {t('upload.title')}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('upload.close')}
            className="p-1.5 rounded-sm text-ink-2 hover:text-ink hover:bg-hover transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          ref={boxRef}
          role="button"
          tabIndex={busy ? -1 : 0}
          aria-label={t('upload.hint')}
          onClick={openPicker}
          onKeyDown={(e) => {
            if (!busy && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              openPicker();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
          }}
          onDrop={onDrop}
          className={`rb-upload-zone relative h-[164px] w-full shrink-0 rounded-panel ${
            showRing ? 'bg-surface' : 'bg-field'
          } ${busy ? '' : 'cursor-pointer'}`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT_ATTR}
            className="sr-only"
            tabIndex={-1}
            onChange={onPick}
          />

          <div
            aria-hidden
            className={`rb-upload-dash pointer-events-none absolute inset-0 rounded-panel ${
              dragOver ? 'rb-upload-dash--over' : ''
            } ${showRing ? 'opacity-0' : 'opacity-100'}`}
          />

          <svg
            aria-hidden
            viewBox={`0 0 ${box.width} ${box.height}`}
            preserveAspectRatio="none"
            className={`pointer-events-none absolute inset-0 w-full h-full transition-opacity duration-panel ${
              showRing ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <rect
              x={RING_INSET}
              y={RING_INSET}
              width={Math.max(0, box.width - RING_INSET * 2)}
              height={Math.max(0, box.height - RING_INSET * 2)}
              rx={RING_RADIUS}
              fill="none"
              stroke="var(--line-strong)"
              strokeWidth={2}
            />
            <path
              d={progressD}
              fill="none"
              stroke={ringStroke}
              strokeWidth={2}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${showRing ? (summary.progress >= 100 ? 102 : summary.progress) : 0} 200`}
              className="rb-upload-ring-path"
            />
          </svg>

          <div
            aria-hidden
            className={`rb-upload-badge ${badgeModifier} pointer-events-none absolute -top-[10px] left-1/2 -translate-x-1/2 rounded-sm px-1.5 py-0.5 text-meta font-medium whitespace-nowrap tabular-nums ${
              showRing ? 'translate-y-0 opacity-100 blur-0' : '-translate-y-2 opacity-0 blur-[2px]'
            }`}
          >
            {summary.progress}%
          </div>

          <div
            className={`rb-upload-layer absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center ${
              showRing ? 'rb-upload-layer--hidden' : 'rb-upload-layer--shown'
            }`}
          >
            <span className="rb-upload-icon-chip flex w-10 h-10 items-center justify-center rounded-pill">
              <UploadCloud className="rb-upload-icon-svg w-5 h-5" strokeWidth={1.75} aria-hidden />
            </span>
            <div className="flex flex-col items-center gap-1.5">
              <p
                className={`text-body font-medium ${
                  rejection ? 'text-red-text' : 'text-ink-2'
                }`}
              >
                {rejection ?? (
                  <>
                    {t('upload.hintLead')}{' '}
                    <span className="text-brand-text">{t('upload.select')}</span>
                  </>
                )}
              </p>
              <p className="text-meta text-ink-3">
                {t('upload.allowedFormats', { max: formatSize(MAX_UPLOAD_BYTES) })}
              </p>
            </div>
          </div>

          <div
            className={`rb-upload-layer absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-4 text-center ${
              showRing ? 'rb-upload-layer--shown' : 'rb-upload-layer--hidden'
            }`}
          >
            <span className="flex w-10 h-10 items-center justify-center rounded-pill border border-line-strong bg-surface">
              {phase === 'complete' ? (
                summary.failed > 0 ? (
                  <AlertCircle className="w-5 h-5 text-red-text" strokeWidth={1.75} aria-hidden />
                ) : (
                  <CheckCircle2
                    className="w-5 h-5 text-green-text"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                )
              ) : (
                <Loader2 className="w-5 h-5 text-brand-text animate-spin" aria-hidden />
              )}
            </span>
            <div className="flex flex-col items-center gap-1">
              <p className="text-body font-medium text-ink">
                {phase === 'complete'
                  ? summary.failed > 0
                    ? t('upload.donePartial', {
                        done: summary.done,
                        total: summary.total,
                        failed: summary.failed,
                      })
                    : t('upload.doneAll')
                  : summary.total === 1
                    ? t('upload.uploadingSingle', { size: formatSize(summary.totalBytes) })
                    : t('upload.uploadingCount', {
                        count: summary.total,
                        size: formatSize(summary.totalBytes),
                      })}
              </p>
              {phase === 'complete' && (
                <p className="text-meta text-ink-3">
                  {t('upload.hintLead')}{' '}
                  <span className="text-brand-text">{t('upload.select')}</span>
                </p>
              )}
            </div>
          </div>
        </div>

        {files.length > 0 && (
          <ul className="mt-4 max-h-60 overflow-auto space-y-2">
            {files.map((it, i) => {
              const statusLabel =
                it.status === 'done'
                  ? t('upload.statusDone')
                  : it.status === 'error'
                    ? t('upload.statusError')
                    : it.status === 'uploading'
                      ? `${it.progress}%`
                      : t('upload.statusPending');
              const statusCls =
                it.status === 'done'
                  ? 'text-green-text'
                  : it.status === 'error'
                    ? 'text-red-text'
                    : it.status === 'uploading'
                      ? 'text-brand-text'
                      : 'text-ink-3';

              return (
                <li
                  key={`${it.file.name}-${it.file.size}-${i}`}
                  className="rounded-control bg-inset px-3 py-2.5 text-meta"
                >
                  <div className="flex items-center gap-2.5">
                    <UploadTypeIcon name={it.file.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-ink">{it.file.name}</span>
                        <span className={`shrink-0 font-medium tabular-nums ${statusCls}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 text-caption text-ink-3 tabular-nums">
                        {formatSize(it.file.size)}
                      </div>
                    </div>
                    {!busy && it.status !== 'uploading' && (
                      <button
                        type="button"
                        onClick={() => removeFile(it.file)}
                        aria-label={t('upload.remove')}
                        className="p-1 rounded-sm text-ink-3 hover:text-ink hover:bg-hover transition-colors shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="h-1.5 mt-2 bg-field rounded-pill overflow-hidden">
                    <div
                      className={`h-full rounded-pill transition-[width] duration-normal ${
                        PROGRESS_BAR_COLOR[it.status] || 'bg-accent'
                      }`}
                      style={{ width: `${it.progress}%` }}
                    />
                  </div>
                  {it.status === 'error' && (
                    <div className="text-caption text-red-text mt-1">{it.error}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="text-ui px-3.5 py-1.5 rounded-control text-ink-2 hover:text-ink hover:bg-hover transition-colors"
          >
            {t('common.close')}
          </button>
          <button
            onClick={start}
            disabled={busy || !hasPending}
            className="text-ui px-4 py-1.5 rounded-control bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 transition-colors"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('upload.start')}
          </button>
        </div>
      </div>
    </div>
  );
}
