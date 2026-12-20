// 通用确认弹窗（IMPROVE-55）：替代管理操作里的 window.confirm。
// 统一复用 BoardUI 风格 Modal（Header / Body / Footer 三段式 + 语义令牌亮暗适配）。
import { useTranslation } from 'react-i18next';
import { Modal, ModalBody, ModalButton, ModalFooter, ModalHeader } from './Modal.jsx';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
  busy,
}) {
  const { t } = useTranslation();

  return (
    <Modal open={open} size="sm" role="alertdialog" ariaLabel={title} onClose={onClose}>
      <ModalHeader title={title} />
      <ModalBody>
        <p className="text-body text-ink-2">{message}</p>
      </ModalBody>
      <ModalFooter>
        <ModalButton variant="secondary" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </ModalButton>
        <ModalButton onClick={onConfirm} disabled={busy}>
          {confirmLabel || t('common.confirm')}
        </ModalButton>
      </ModalFooter>
    </Modal>
  );
}
