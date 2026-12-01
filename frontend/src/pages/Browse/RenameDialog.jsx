// 重命名弹窗（原 BrowsePage.jsx 内联定义，IMPROVE-01 拆分）。
// 纯受控组件：改名请求由容器提交，这里只负责取值与展示。
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import ModalSurface from '../../components/ModalSurface.jsx';

export default function RenameDialog({ target, value, onValueChange, onSubmit, onClose, renaming, error }) {
  const { t } = useTranslation();
  const errorId = useId();
  if (!target) return null;
  return (
    <ModalSurface
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/35 px-4"
      onClose={onClose} label={t('browse.rename')} dismissible={!renaming}
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rb-card rounded-lg bg-white p-4 text-slate-900"
      >
        <h2 className="text-base font-semibold">{t('browse.rename')}</h2>
        <p className="mt-1 text-xs text-slate-400">
          {target.type === 'folder' ? t('browse.foldersLabel') : t('browse.filesLabel')}
        </p>
        <input
          autoFocus
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          readOnly={renaming}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          className="mt-4 w-full rounded-[6px] border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-hidden"
        />
        {error && <p id={errorId} role="alert" className="mt-2 text-sm text-red">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={renaming}
            className="rb-btn-ghost h-[34px] px-3 text-sm disabled:opacity-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={renaming}
            className="rename-dialog-save rb-btn-dark h-[34px] px-3 text-sm font-semibold disabled:opacity-50"
          >
            {renaming ? t('common.loading') : t('common.save')}
          </button>
        </div>
      </form>
    </ModalSurface>
  );
}
