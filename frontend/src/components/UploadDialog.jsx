import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X, Loader2 } from 'lucide-react';
import { uploadFile } from '../api.js';
import { errMsg, formatSize } from '../utils.js';
import ModalSurface from './ModalSurface.jsx';

const CONCURRENCY = 3; // files upload in parallel; each is an independent OSS direct-upload

// Progress-bar color per upload status (pending/uploading default to brand).
const PROGRESS_BAR_COLOR = { error: 'bg-red', done: 'bg-[#1E8E3E]' };

export default function UploadDialog({ folderId, onClose, onDone }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [files, setFiles] = useState([]); // {file, progress, status, error}
  const [busy, setBusy] = useState(false);
  const batchRef = useRef(null);


  const addFiles = (list) => {
    if (batchRef.current) return;
    setFiles((prev) => [
      ...prev,
      ...Array.from(list).map((f) => ({ file: f, progress: 0, status: 'pending' })),
    ]);
  };

  const onPick = (e) => {
    addFiles(e.target.files || []);
    e.target.value = '';
  };

  const onDrop = (e) => {
    e.preventDefault();
    addFiles(e.dataTransfer.files || []);
  };

  const uploadOne = async (item, signal) => {
    // BUG-01：按下方的 setFiles 会把 item 换成新对象，所以只能按 `item.file` 比对，
    // 否则进度/状态永远停在初始态。
    const isItem = (it) => it.file === item.file;
    setFiles((prev) => prev.map((it) => (isItem(it) ? { ...it, status: 'uploading' } : it)));
    try {
      await uploadFile({
        file: item.file,
        folderId,
        signal,
        onProgress: (p) =>
          setFiles((prev) => prev.map((it) => (isItem(it) ? { ...it, progress: p } : it))),
      });
      setFiles((prev) =>
        prev.map((it) => (isItem(it) ? { ...it, status: 'done', progress: 100 } : it))
      );
    } catch (e) {
      setFiles((prev) =>
        prev.map((it) => (isItem(it) ? { ...it, status: e.uploadUncertain ? 'uncertain' : 'error', error: e.uploadUncertain ? t('upload.uncertain') : signal.aborted ? t('upload.cancelled') : errMsg(e) } : it))
      );
    }
  };

  const start = async () => {
    if (batchRef.current || !files.length) return;
    const controller = new AbortController();
    batchRef.current = controller;
    setBusy(true);
    try {
      const pending = files.filter(f => f.status !== 'done' && f.status !== 'uncertain');
      for (let i = 0; i < pending.length && !controller.signal.aborted; i += CONCURRENCY) {
        await Promise.all(pending.slice(i, i + CONCURRENCY).map(item => uploadOne(item, controller.signal)));
      }
    } finally {
      batchRef.current = null;
      setBusy(false);
      onDone?.();
    }
  };

  return (
    <ModalSurface
      className="fixed inset-0 bg-black/60 z-[80] flex items-center justify-center p-3 sm:p-4"
      onClose={onClose} label={t('upload.title')} dismissible={!busy}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rb-card rounded-lg border-0 bg-white p-4 sm:p-5"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 font-semibold">
            <Upload className="w-5 h-5" />
            {t('upload.title')}
          </div>
          <button type="button" disabled={busy} onClick={onClose} aria-label={t('upload.close')} className="p-1 rounded-sm hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          onClick={() => { if (!busy) inputRef.current?.click(); }}
          className="border-2 border-dashed border-slate-300 rounded-[10px] px-4 py-10 flex flex-col items-center justify-center hover:bg-slate-100 cursor-pointer text-center text-sm"
        >
          <Upload className="w-7 h-7 mb-2" />
          <div>{t('upload.hint')}</div>
          <input ref={inputRef} type="file" disabled={busy} multiple hidden onChange={onPick} />
        </div>

        {files.length > 0 && (
          <ul className="mt-4 max-h-60 overflow-auto space-y-2">
            {files.map((it, i) => (
              <li key={i} className="text-xs">
                <div className="flex justify-between gap-3">
                  <span className="truncate mr-2">{it.file.name}</span>
                  <span className="shrink-0">{formatSize(it.file.size)}</span>
                </div>
                <div className="h-1.5 mt-1 bg-slate-200 rounded-sm">
                  <div
                    className={`h-full rounded-sm ${PROGRESS_BAR_COLOR[it.status] || 'bg-brand-500'}`}
                    style={{ width: `${it.progress}%` }}
                  />
                </div>
                {(it.status === 'error' || it.status === 'uncertain') && (
                  <div className="text-red mt-0.5">{it.error}</div>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex justify-end gap-2">
          {busy && <button type="button" className="text-sm px-3 py-1.5 rounded-[14px] text-red" onClick={() => batchRef.current?.abort()}>{t('upload.cancel')}</button>}
          <button
            onClick={onClose}
            disabled={busy}
            className="text-sm px-3 py-1.5 rounded-[14px] hover:bg-slate-100"
          >
            {t('common.close')}
          </button>
          <button
            onClick={start}
            disabled={busy || !files.some(f => f.status !== 'done' && f.status !== 'uncertain')}
            className="text-sm px-3 py-1.5 rounded-[14px] bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50 flex items-center gap-1"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {t('upload.start')}
          </button>
        </div>
      </div>
    </ModalSurface>
  );
}
