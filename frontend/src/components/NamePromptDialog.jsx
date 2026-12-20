// 文本输入弹窗（IMPROVE-55）：替代管理操作里的 window.prompt。
// 统一复用 BoardUI 风格 Modal（Header / Body / Footer 三段式 + 语义令牌亮暗适配）。
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, ModalBody, ModalButton, ModalFooter, ModalHeader } from './Modal.jsx';

export default function NamePromptDialog({
  open,
  title,
  description,
  placeholder,
  initial = '',
  submitLabel,
  onSubmit,
  onClose,
  busy,
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [value, setValue] = useState(initial);
  const wasOpen = useRef(false);

  // 初值只在「打开」这一拍灌进去：组件关闭时不销毁 state，所以重开必须重置（否则残留上次
  // 输入）；反过来，打开期间父级改 initial 不该覆盖用户正在打的字（比如重命名目标或列表刷新）。
  useEffect(() => {
    if (open && !wasOpen.current) setValue(initial);
    wasOpen.current = open;
  }, [open, initial]);

  return (
    <Modal open={open} size="sm" ariaLabel={title} onClose={onClose}>
      <ModalHeader title={title} description={description} />
      <ModalBody>
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            // 校验只判「非空白」，提交时统一 trim：调用方（如 BrowsePage）不必再自己处理
            onSubmit(value.trim());
          }}
        >
          <input
            autoFocus
            aria-label={title}
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            className="rb-modal-input w-full px-3 py-2 text-body"
          />
        </form>
      </ModalBody>
      <ModalFooter>
        <ModalButton variant="secondary" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </ModalButton>
        <ModalButton
          type="submit"
          form={formId}
          disabled={busy || !value.trim()}
          className="rename-dialog-save"
        >
          {busy ? t('common.loading') : submitLabel || t('common.confirm')}
        </ModalButton>
      </ModalFooter>
    </Modal>
  );
}
