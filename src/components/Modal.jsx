import { createPortal } from 'react-dom';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconX } from './icons.jsx';
import { useEscapeClose } from '../lib/escapeStack.js';

// Generic popup dialog for edit/create forms and similar panels that
// used to render inline at the top of a page — so clicking an action on
// a row far down a long list doesn't require scrolling back up to see it.
export default function Modal({ title, onClose, children, wide }) {
  const { tr } = useLanguage();

  // Escape closes only the popup on top (see escapeStack).
  useEscapeClose(onClose);

  // Rendered on <body>: the dashboard's glass cards use backdrop-filter, which
  // would otherwise turn a card into the frame of reference for this fixed overlay.
  return createPortal(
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
    </div>,
    document.body,
  );
}
