import { useEffect } from 'react';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconX } from './icons.jsx';

// Generic popup dialog for edit/create forms and similar panels that
// used to render inline at the top of a page — so clicking an action on
// a row far down a long list doesn't require scrolling back up to see it.
export default function Modal({ title, onClose, children, wide }) {
  const { tr } = useLanguage();

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose?.(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal-panel${wide ? ' modal-panel--wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        {title && (
          <div className="modal-panel__head">
            <span className="modal-panel__title">{title}</span>
            <button type="button" className="iconbtn" title={tr.files.close} onClick={onClose}>
              <IconX />
            </button>
          </div>
        )}
        <div className="modal-panel__body">{children}</div>
      </div>
    </div>
  );
}
