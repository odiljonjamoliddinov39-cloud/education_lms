import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext.jsx';
export default function BookPins({ pages, currentPage, onJump, onAdd, onRemove, onSend, pending }) {
  const { lang } = useLanguage();
  const ui = ({ uz: { pin:'Betni belgilash', next:'Keyingi belgilangan bet', add:'Shu betni qo‘shish', remove:'Joriy belgini o‘chirish', send:'Mavzuga jo‘natish' }, ru: { pin:'Закрепить страницу', next:'Следующая закладка', add:'Добавить страницу', remove:'Убрать текущую закладку', send:'Отправить в тему' }, en: { pin:'Bookmark page', next:'Next bookmark', add:'Add this page', remove:'Remove current bookmark', send:'Send to topic' } })[lang] || {};
  const [ears, setEars] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const box = useRef(null), hold = useRef(null), hide = useRef(null), held = useRef(false), cursor = useRef(-1);
  const editable = Boolean(onAdd);
  function show() { if (!editable) return; setEars(true); clearTimeout(hide.current); hide.current = setTimeout(() => setEars(false), 5000); }
  useEffect(() => () => { clearTimeout(hide.current); clearTimeout(hold.current); }, []);
  useEffect(() => {
    if (!ears) return;
    const outside = e => { if (!box.current?.contains(e.target)) setEars(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [ears]);
  async function action(fn) { if (busy) return; setBusy(true); setError(''); try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); } }
  function cycle() {
    if (held.current || busy) return;
    if (!pages.length) { if (onAdd) action(() => onAdd(currentPage)); return; }
    const index = pages.indexOf(currentPage);
    cursor.current = ((index >= 0 ? index : cursor.current) + 1) % pages.length;
    onJump(pages[cursor.current]);
  }
  function start(e) {
    held.current = false;
    if (!editable || e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    clearTimeout(hold.current); hold.current = setTimeout(() => { held.current = true; show(); }, 2000);
  }
  const selecting = Boolean(pending && editable);
  const pageIndex = pages.indexOf(currentPage);
  const shownIndex = pageIndex >= 0 ? pageIndex : Math.max(0, Math.min(cursor.current, pages.length - 1));
  function selectPage() { if (!held.current && !busy && onAdd) action(() => onAdd(currentPage)); }
  const selected = pages.includes(currentPage) ? currentPage : pages[Math.max(0, Math.min(cursor.current, pages.length - 1))];
  return <div ref={box} className="book-pins" onPointerEnter={e => { if (e.pointerType === 'mouse') show(); }}>
    <div className="book-pins__main-wrap" data-ears={ears}>
      {editable && <div className="book-pins__ears" aria-hidden={!ears}><button type="button" disabled={busy || !pages.length} tabIndex={ears ? 0 : -1} aria-label={ui.remove} title={ui.remove} onClick={() => action(async () => { await onRemove(selected); show(); })}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" /></svg></button><button type="button" disabled={busy} tabIndex={ears ? 0 : -1} aria-label={ui.add} title={ui.add} onClick={() => action(async () => { await onAdd(currentPage); show(); })}>+</button></div>}
      <button type="button" className={`book-pins__main${!selecting && pages.length ? ' book-pins__main--reading' : ''}`} disabled={busy} aria-label={selecting || !pages.length ? ui.pin : ui.next} title={selecting || !pages.length ? ui.pin : `${ui.next}: ${pages.length}/${shownIndex + 1}`} onPointerDown={start} onPointerUp={() => clearTimeout(hold.current)} onPointerCancel={() => clearTimeout(hold.current)} onContextMenu={e => e.preventDefault()} onClick={selecting ? selectPage : cycle}>{!selecting && pages.length ? <><svg viewBox="0 0 32 40" width="35" height="40" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 2h24v35l-12-7-12 7z" /></svg><span className="book-pins__inside" aria-live="polite">{pages.length}/{shownIndex + 1}</span></> : <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M7 3h10v18l-5-4-5 4z" /></svg>}</button>
    </div>
    {selecting && <div className="book-pins__total" role="status" aria-label={lang === 'uz' ? `Tanlangan betlar: ${pages.length}` : `Selected pages: ${pages.length}`}><svg viewBox="0 0 32 40" width="35" height="40" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 2h24v35l-12-7-12 7z" /></svg><span className="book-pins__inside">{pages.length}</span></div>}
    {pending && editable && <button type="button" className="book-pins__send" disabled={busy} title={ui.send} aria-label={ui.send} onClick={() => action(onSend)}>➤</button>}
    {error && <p className="book-pins__error" role="alert">{error}</p>}
  </div>;
}
