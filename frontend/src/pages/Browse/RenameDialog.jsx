// 重命名弹窗（原 BrowsePage.jsx 内联定义，IMPROVE-01 拆分）。
// 纯受控组件：统一复用 BoardUI 风格 Modal（Header / Body / Footer 三段式 + 亮暗适配）。
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, ModalBody, ModalButton, ModalFooter, ModalHeader } from '../../components/Modal.jsx';

export default function RenameDialog({
  target,
  value,
  onValueChange,
  onSubmit,
  onClose,
  renaming,
}) {
  const { t } = useTranslation();
  const formId = useId();
  if (!target) return null;

  const description =
    target.type === 'folder' ? t('browse.foldersLabel') : t('browse.filesLabel');

  return (
    <Modal open size="sm" ariaLabel={t('browse.rename')} onClose={onClose}>
      <ModalHeader title={t('browse.rename')} description={description} />
      <ModalBody>
        <form id={formId} onSubmit={onSubmit}>
          <input
            autoFocus
            aria-label={t('browse.rename')}
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            className="rb-modal-input w-full px-3 py-2 text-body"
          />
        </form>
      </ModalBody>
      <ModalFooter>
        <ModalButton variant="secondary" onClick={onClose} disabled={renaming}>
          {t('common.cancel')}
        </ModalButton>
        <ModalButton
          type="submit"
          form={formId}
          disabled={renaming}
          className="rename-dialog-save"
        >
          {renaming ? t('common.loading') : t('common.save')}
        </ModalButton>
      </ModalFooter>
    </Modal>
  );
}
