import { useEffect } from 'react';
import { createPortal } from 'react-dom';

// The report's window, as in the report prototype: a dark backdrop, a heading with a × and the content.
export default function RModal({ title, onClose, className = '', children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="rmodal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }} data-testid="rmodal">
      <div className={`rmodal ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading"><h3>{title}</h3><button type="button" className="rmodal-close" onClick={onClose} aria-label="×">×</button></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
