import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function materialMenuPosition(rect, viewportWidth, viewportHeight) {
  const width = Math.min(180, viewportWidth - 16);
  const x = rect.right + 6 + width <= viewportWidth - 8 ? rect.right + 6 : rect.left - width - 6;
  return { left: Math.max(8, Math.min(x, viewportWidth - width - 8)), top: Math.max(8, Math.min(rect.top, viewportHeight - 108)), width };
}
export default function MaterialActions({ open, onToggle, onEdit, onDelete, ui }) {
  const trigger = useRef(null);
  const menu = useRef(null);
  const [position, setPosition] = useState(null);
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      if (trigger.current) setPosition(materialMenuPosition(trigger.current.getBoundingClientRect(), window.innerWidth, window.innerHeight));
    };
    update();
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [open]);
  return <><button ref={trigger} type="button" className="topic-material__more" aria-label={ui.menu} aria-haspopup="menu" aria-expanded={open} onClick={onToggle}>⋮</button>{open && position && createPortal(<div ref={menu} className="topic-material__menu topic-material__menu--floating" style={position} role="menu" aria-label={ui.menu}><button type="button" role="menuitem" onClick={onEdit}>{ui.edit}</button><button type="button" role="menuitem" onClick={onDelete}>{ui.remove}</button></div>, document.body)}</>;
}
