import { useEffect, useRef, useState } from 'react';

export default function TopicReader({ topic, previous, next, onNavigate, ui, children, composer, toolbar }) {
  const area = useRef(null);
  const [pull, setPull] = useState({ direction: 0, value: 0 });
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const update = () => {
      const portrait = window.matchMedia('(orientation: portrait)').matches;
      el.style.setProperty('--topic-body-height', `${Math.round(el.clientHeight * (portrait ? 1 : 1.2))}px`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(el); window.addEventListener('resize', update); update();
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.scrollTop = 0;
    let amount = 0, direction = 0, turn, locked = false, lastY = null;
    setPull({ direction: 0, value: 0 });
    const reset = () => { amount = 0; direction = 0; setPull({ direction: 0, value: 0 }); };
    function advance(delta, event) {
      if (locked) return;
      const dir = Math.sign(delta);
      const atEdge = dir > 0 ? el.scrollTop + el.clientHeight >= el.scrollHeight - 2 : el.scrollTop <= 2;
      if (!dir) return;
      if (amount > 0 && dir !== direction) {
        if (event.cancelable) event.preventDefault();
        amount = Math.max(0, amount - Math.abs(delta));
        if (!amount) reset(); else setPull({ direction, value: amount / 280 });
        return;
      }
      if (!atEdge) { reset(); return; }
      if (event.cancelable) event.preventDefault();
      direction = dir;
      amount = Math.min(280, amount + Math.abs(delta));
      setPull({ direction: dir, value: amount / 280 });
      const target = dir > 0 ? next : previous;
      if (amount >= 280 && target) {
        locked = true;
        turn = setTimeout(() => onNavigate(target), 180);
      }
    }

    const wheel = e => advance(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1) * .55, e);
    const start = e => { lastY = e.touches.length === 1 ? e.touches[0].clientY : null; if (!locked) reset(); };
    const move = e => {
      if (lastY === null || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      advance(lastY - y, e); lastY = y;
    };
    const end = () => { lastY = null; if (!locked) { reset(); } };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    return () => {
      clearTimeout(turn);
      el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end);
    };
  }, [topic.id, previous?.id, next?.id, onNavigate]);
  return <div className="topic-reader">
    {toolbar && <div className="topic-reader__toolbar">{toolbar}</div>}

    <div className="topic-reader__scroll" ref={area} tabIndex={0} aria-label={topic.name}><div className="topic-reader__body">{children}</div></div>
    <div className="topic-reader__composer">{composer}</div>
    {pull.value > 0 && <div className={`topic-turn topic-turn--${pull.direction > 0 ? 'next' : 'previous'}`} style={{ bottom: pull.direction > 0 ? (composer ? 62 : 0) : undefined, height: `${14 + pull.value * 100}px`, opacity: .15 + pull.value * .85 }} role="progressbar" aria-label={pull.direction > 0 ? ui.next : ui.previous} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pull.value * 100)}>{(pull.direction > 0 ? next : previous) && <div className="topic-turn__ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle className="topic-turn__track" cx="22" cy="22" r="18" /><circle className="topic-turn__fill" cx="22" cy="22" r="18" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - pull.value * 100} /></svg><span>{pull.direction > 0 ? '↓' : '↑'}</span></div>}</div>}
  </div>;
}
