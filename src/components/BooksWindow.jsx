import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, uploadFile, fetchArrayBuffer } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconPlus, IconBook } from './icons.jsx';
const BookPdfViewer = lazy(() => import('./BookReader.jsx'));
const BOOK_TEXT = {
  uz: { title: 'Foydalanilgan kitoblar', create: 'Dars plan to‘plami yaratish', add: 'Kitob qo‘shish', empty: 'Hozircha kitoblar yo‘q', loading: 'Yuklanmoqda…', opening: 'Kitob ochilmoqda…', open: 'Ochish', close: 'Yopish', back: 'Kitoblarga qaytish', menu: 'Kitob amallari', remove: 'O‘chirish', confirm: 'Haqiqatan ham kitobni o‘chirmoqchimisiz?', no: 'Yo‘q', yes: 'Ha', pdf: 'PDF formatidagi kitobni tanlang.', size: 'Kitob hajmi 200 MB dan oshmasin.', invalid: 'Bu fayl PDF kitob emas yoki fayl buzilgan.', error: 'Kitobni ochib bo‘lmadi. Qayta urinib ko‘ring.' },
  ru: { title: 'Используемые книги', create: 'Создать сборник планов уроков', add: 'Добавить книгу', empty: 'Пока нет книг', loading: 'Загрузка…', opening: 'Книга открывается…', open: 'Открыть', close: 'Закрыть', back: 'Назад к книгам', menu: 'Действия с книгой', remove: 'Удалить', confirm: 'Вы действительно хотите удалить книгу?', no: 'Нет', yes: 'Да', pdf: 'Выберите книгу в формате PDF.', size: 'Размер книги не должен превышать 200 МБ.', invalid: 'Это не PDF или файл повреждён.', error: 'Не удалось открыть книгу. Попробуйте ещё раз.' },
  en: { title: 'Books used', create: 'Create lesson plan collection', add: 'Add book', empty: 'No books yet', loading: 'Uploading…', opening: 'Opening book…', open: 'Open', close: 'Close', back: 'Back to books', menu: 'Book actions', remove: 'Delete', confirm: 'Are you sure you want to delete this book?', no: 'No', yes: 'Yes', pdf: 'Choose a PDF book.', size: 'The book must not exceed 200 MB.', invalid: 'This is not a PDF or the file is damaged.', error: 'Could not open the book. Please try again.' },
};

export default function BooksWindow({ onClose, visible, bookmarks = [], onBookmark, onRemoveBookmark, initialBookmark, draftKey }) {
  const { lang } = useLanguage();
  const ui = BOOK_TEXT[lang] || BOOK_TEXT.uz;
  const inputRef = useRef(null);
  const { items: books, refresh: refreshBooks, error: booksError } = useApiList('/plan-books');
  const { role } = useAuth();
  const canUpload = Boolean(role?.permissions?.lessonplans);
  const { user } = useAuth();
  const storageKey = `toshqondiy.book-drafts.${user?.id || 'local'}.${draftKey || 'library'}`;
  const [drafts, setDrafts] = useState(() => { try { return JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(drafts)); } catch {} }, [drafts, storageKey]);
  const sendToken = useRef({});
  const [opened, setOpened] = useState(null);
  const [menuId, setMenuId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) { setOpened(null); setMenuId(null); setDeleting(null); setError(''); return; }
    refreshBooks();
    function handleKey(e) {
      if (e.key !== 'Escape') return;
      if (deleting) setDeleting(null);
      else if (menuId) setMenuId(null);
      else if (opened) setOpened(null);
      else onClose();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [visible, deleting, menuId, opened, onClose]);

  useEffect(() => {
    if (visible && initialBookmark) openBook({ id: initialBookmark.bookId, name: initialBookmark.bookName }, initialBookmark.page || initialBookmark.pages?.[0] || 1, initialBookmark);
  }, [visible, initialBookmark?.id]);
  const reading = Boolean(opened?.reference);
  const pending = opened && !reading ? [...new Set(drafts[opened.id] || [])].sort((a,b) => a-b) : [];
  const pages = reading ? [...new Set(opened.reference.pages || [opened.reference.page])].sort((a,b) => a-b) : pending;
  function addPin(page) { if (!opened) return; setDrafts(old => ({ ...old, [opened.id]: [...new Set([...(old[opened.id] || []), page])] })); }
  async function removePin(page) {
    setDrafts(old => ({ ...old, [opened.id]: (old[opened.id] || []).filter(p => p !== page) }));
  }
  async function sendPins() {
    if (!opened || !onBookmark || !pending.length) return;
    sendToken.current[opened.id] ||= crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    await onBookmark(opened, pending, sendToken.current[opened.id]);
    delete sendToken.current[opened.id];
    setDrafts(old => { const next = { ...old }; delete next[opened.id]; return next; });
    // Persist before closing: the unmount must not leave draft pins behind.
    try { const next = { ...drafts }; delete next[opened.id]; localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
    onClose();
  }
  async function addBook(e) {
    let file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (file.type !== 'application/pdf') file = new File([file], file.name, { type: 'application/pdf' });
    if (!/\.pdf$/i.test(file.name)) { setError(ui.pdf); return; }
    if (file.size > 200 * 1024 * 1024) { setError(ui.size); return; }
    setBusy(true);
    try {
      const data = await file.arrayBuffer();
      if (!new TextDecoder().decode(data.slice(0, 1024)).includes('%PDF-')) throw new Error(ui.invalid);
      await uploadFile('/plan-books', file);
      await refreshBooks();
    } catch (err) { setError(err.message || ui.error); }
    finally { setBusy(false); }
  }

  function askDelete(book) { setMenuId(null); setDeleting(book); }
  async function removeBook() {
    if (busy) return;
    setBusy(true); setError('');
    try { await api(`/plan-books/${deleting.id}`, { method: 'DELETE' }); await refreshBooks(); setDeleting(null); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function openBook(book, initialPage = 1, reference = null) {
    if (busy) return;
    setBusy(true); setError('');
    try { const data = await fetchArrayBuffer(`/plan-books/${book.id}/content`); setOpened({ ...book, data, initialPage, reference }); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }


  return (
    <div className="books-overlay" onClick={() => { setMenuId(null); onClose(); }}>
      <section className={`books-window${opened ? ' books-window--reader' : ''}`} role="dialog" aria-modal="true" aria-labelledby="books-window-title" onClick={(e) => { e.stopPropagation(); setMenuId(null); }}>
        <div className="books-window__head">
          <h2 id="books-window-title">{opened ? opened.name : ui.title}</h2>
          <button type="button" className="iconbtn" aria-label={ui.close} onClick={onClose}>✕</button>
        </div>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" onChange={addBook} hidden />
        {opened ? (
          <>
            <div className="books-window__toolbar"><button className="btn btn--ghost btn--sm" onClick={() => setOpened(null)}>← {ui.back}</button></div>
            <div className="books-window__reader"><Suspense fallback={<p>{ui.opening}</p>}><BookPdfViewer key={opened.id} data={opened.data} initialPage={opened.initialPage || 1} pinnedPages={pages} onPin={onBookmark && !reading ? addPin : undefined} onUnpin={onBookmark && !reading ? removePin : undefined} onSend={sendPins} hasPending={pending.length > 0} /></Suspense></div>
          </>
        ) : (
          <div className="books-window__body">
            <div className="books-grid">
              {books.map((book) => (
                <div className="books-card" key={book.id} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); if (book.canManage) setMenuId(book.id); }}>
                  <button className="books-item" type="button" title={book.name} onClick={() => { openBook(book); setMenuId(null); }}><IconBook /><span>{book.name}</span><small>PDF · {ui.open}</small></button>
                  {book.canManage && <button type="button" className="books-card__more" aria-label={`${ui.menu}: ${book.name}`} aria-expanded={menuId === book.id} onClick={(e) => { e.stopPropagation(); setMenuId(menuId === book.id ? null : book.id); }}>⋮</button>}
                  {menuId === book.id && <div className="books-card__menu"><button type="button" onClick={(e) => { e.stopPropagation(); askDelete(book); }}>{ui.remove}</button></div>}
                </div>
              ))}
              <button type="button" className="books-add" disabled={busy || !canUpload} onClick={() => inputRef.current?.click()}><IconPlus /><span>{busy ? ui.loading : ui.add}</span></button>
              {!books.length && <div className="books-empty"><IconBook /><p>{ui.empty}</p></div>}
            </div>
          </div>
        )}
        {(error || booksError) && <p className="login__error" role="alert" style={{ margin: '0 20px 20px' }}>{error || booksError}</p>}
        {deleting && <div className="books-confirm-overlay" onClick={(e) => e.stopPropagation()}><section className="books-confirm" role="alertdialog" aria-modal="true" aria-labelledby="books-confirm-title"><h3 id="books-confirm-title">{ui.confirm}</h3><p>{deleting.name}</p><div className="books-confirm__actions"><button type="button" className="books-confirm__no" autoFocus onClick={() => setDeleting(null)}>{ui.no}</button><button type="button" className="books-confirm__yes" disabled={busy} onClick={removeBook}>{ui.yes}</button></div></section></div>}
      </section>
    </div>
  );
}

