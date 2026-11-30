import { useLayoutEffect, useRef } from 'react';
import './ModalSurface.css';

// The browser owns modal focus, background inertness and top-layer stacking.
// Callers mount this component only while the modal is open.
export default function ModalSurface({ label, role, className = '', dismissible = true, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  const dismiss = () => { if (dismissible) onClose?.(); };
  return (
    <dialog ref={ref} role={role} aria-label={label} aria-modal="true"
      className={`native-modal ${className}`}
      onCancel={e => { e.preventDefault(); dismiss(); }}
      onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
      {children}
    </dialog>
  );
}
