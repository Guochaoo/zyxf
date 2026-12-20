// 通用主题化模态框原语（借鉴 BoardUI Modal：Header / Body / Footer 三段式）。
// 复用 useModalDialog（Esc 关闭、Tab 焦点陷阱、#root aria-hidden 与焦点归还），
// 所有配色走 tokens.css 语义令牌，自动适配亮/暗双色。
import { X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog.js';

const SIZE_CLASS = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
};

const BUTTON_VARIANT = {
  primary:
    'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-sm bg-ink px-3.5 text-ui font-medium text-page transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45',
  secondary:
    'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-sm bg-surface px-3.5 text-ui font-medium text-ink shadow-hairline transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50',
};

export function Modal({
  open = true,
  size = 'sm',
  role = 'dialog',
  ariaLabel,
  onClose,
  trapEnabled = true,
  zClass = 'z-confirm',
  children,
}) {
  const panelRef = useModalDialog({ enabled: open && trapEnabled, onClose });
  if (!open) return null;

  return (
    <div
      className={`rb-modal-backdrop fixed inset-0 ${zClass} flex items-center justify-center p-3 sm:p-4`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
        className={`rb-modal-panel flex w-full flex-col overflow-hidden rounded-panel bg-surface text-ink shadow-dialog max-h-[88vh] ${
          SIZE_CLASS[size] || SIZE_CLASS.sm
        }`}
      >
        {children}
      </div>
    </div>
  );
}

export function ModalHeader({ title, description, icon, onClose, closeLabel }) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-title font-semibold text-ink">
          {icon}
          <span className="truncate">{title}</span>
        </h2>
        {description && <p className="mt-1 text-meta text-ink-2">{description}</p>}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="-mt-1 -mr-1.5 shrink-0 rounded-sm p-1.5 text-ink-2 transition-colors hover:bg-hover hover:text-ink"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function ModalBody({ className = '', children }) {
  return (
    <div className={`min-h-0 flex-1 overflow-y-auto px-5 py-2 ${className}`}>{children}</div>
  );
}

export function ModalFooter({ className = '', children }) {
  return (
    <div
      className={`mt-3 flex shrink-0 items-center justify-end gap-2 border-t border-line bg-inset px-5 py-3.5 ${className}`}
    >
      {children}
    </div>
  );
}

export function ModalButton({ variant = 'primary', type = 'button', className = '', ...props }) {
  return (
    <button
      type={type}
      className={`${BUTTON_VARIANT[variant] || BUTTON_VARIANT.primary} ${className}`}
      {...props}
    />
  );
}
