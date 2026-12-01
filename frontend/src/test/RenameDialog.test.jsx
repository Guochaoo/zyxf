import { describe, test, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RenameDialog from '../pages/Browse/RenameDialog.jsx';

// Native dialog: test our controlled close policy; real focus traversal is browser-owned.
function renderDialog(props = {}) {
  const onClose = vi.fn();
  const view = render(
    <RenameDialog
      target={{ type: 'file', id: 1, name: 'a.pdf' }}
      value="a.pdf"
      onValueChange={() => {}}
      onSubmit={(e) => e.preventDefault()}
      onClose={onClose}
      renaming={false}
      {...props}
    />
  );
  return { onClose, view };
}

describe('RenameDialog 可访问性', () => {
  test('使用原生模态 dialog，卸载后关闭', () => {
    const { view } = renderDialog();
    const dialog = screen.getByRole('dialog');
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    view.unmount();
    expect(dialog).not.toHaveAttribute('open');
  });

  test('Esc 关闭（原先只能点取消按钮）', () => {
    const { onClose } = renderDialog();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('点遮罩关闭，但点弹窗内部不关闭', () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole('dialog').querySelector('form'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('renaming 时不允许取消', () => {
    const { onClose } = renderDialog({ renaming: true });
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox')).not.toBeDisabled();
  });
});


test('rename errors remain inside the native modal and allow retry', () => {
  const onSubmit = vi.fn(e => e.preventDefault());
  renderDialog({ error:'名称重复', onSubmit });
  const dialog=screen.getByRole('dialog');
  expect(dialog.querySelector('[role="alert"]')).toHaveTextContent('名称重复');
  expect(dialog.querySelector('input')).toHaveAttribute('aria-invalid','true');
  expect(dialog.querySelector('input')).toHaveAccessibleDescription('名称重复');
  expect(dialog.querySelector('input')).not.toHaveAttribute('readonly');
  fireEvent.submit(dialog.querySelector('form'));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});
