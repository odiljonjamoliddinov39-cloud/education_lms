import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// A description that appears when the pointer rests on the element for 1 second and goes away when it
// moves off. On a touch screen: press and hold for 1 second, let go to hide it.
export default function Tip({ text, as: Tag = 'div', children, ...rest }) {
  const [tip, setTip] = useState(null);
  const timer = useRef(null);
  const el = useRef(null);
  const hide = () => { clearTimeout(timer.current); timer.current = null; setTip(null); };
  const start = () => {
    if (!text || timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      const r = el.current?.getBoundingClientRect();
      if (!r) return;
      setTip({ left: Math.max(12, Math.min(r.left + 16, window.innerWidth - 332)), top: r.bottom + 6 > window.innerHeight - 90 ? Math.max(8, r.top - 90) : r.bottom + 6 });
    }, 1000);
  };
  useEffect(() => hide, []);
  useEffect(() => {
    const onScroll = () => setTip(null); // a shown tip goes away on scroll; a pending one still comes (the pointer is still resting here)
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, []);
  return (
    <Tag ref={el} data-tip={text || undefined} onMouseEnter={start} onMouseLeave={hide} onTouchStart={start} onTouchEnd={hide} onTouchMove={hide} onTouchCancel={hide} {...rest}>
      {children}
      {tip && createPortal(<div className="fin-tip" role="tooltip" data-testid="tip" style={{ left: tip.left, top: tip.top }}>{text}</div>, document.body)}
    </Tag>
  );
}
