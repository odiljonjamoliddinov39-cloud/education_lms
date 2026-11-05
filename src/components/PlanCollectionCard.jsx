import { useEffect, useRef, useState } from 'react';
import { IconTrash } from './icons.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
const TEXT = {
  uz: { menu: 'To‘plam amallari', access: 'Foydalanish huquqi', teachers: 'Akkauntlarni tanlang', active: 'Faol', inactive: 'Nofaol', done: 'Yakunlash', assigned: 'Ustozlarga biriktirildi', none: 'Hozircha ustoz biriktirilmagan', empty: 'Ustozlar topilmadi', error: 'Ustozlar ro‘yxatini yuklab bo‘lmadi', loading: 'Yuklanmoqda…', remove: 'Planni o‘chirish', confirm: 'Haqiqatan ham planni o‘chirmoqchimisiz?', warning: 'O‘chirilgandan keyin bu planni qayta tiklab bo‘lmaydi.', no: 'Yo‘q', yes: 'Ha' },
  ru: { menu: 'Действия со сборником', access: 'Право использования', teachers: 'Выберите аккаунты', active: 'Активен', inactive: 'Неактивен', done: 'Завершить', assigned: 'Назначено преподавателям', none: 'Преподаватели пока не назначены', empty: 'Преподаватели не найдены', error: 'Не удалось загрузить преподавателей', loading: 'Загрузка…', remove: 'Удалить план', confirm: 'Вы действительно хотите удалить план?', warning: 'После удаления этот план нельзя восстановить.', no: 'Нет', yes: 'Да' },
  en: { menu: 'Collection actions', access: 'Access permissions', teachers: 'Select accounts', active: 'Active', inactive: 'Inactive', done: 'Done', assigned: 'Assigned to teachers', none: 'No teachers assigned yet', empty: 'No teachers found', error: 'Could not load teachers', loading: 'Loading…', remove: 'Delete plan', confirm: 'Are you sure you want to delete this plan?', warning: 'This plan cannot be restored after deletion.', no: 'No', yes: 'Yes' },
};

export default function PlanCollectionCard({ collection, teachers, loading, error, meta, savedDate, onOpen, onUpdate, onDelete }) {
  const { lang } = useLanguage();
  const ui = TEXT[lang] || TEXT.uz;
  const authorLabel = ({ uz: 'Muallif', ru: 'Автор', en: 'Author' })[lang] || 'Muallif';
  const [open, setOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saving = useRef(false);
  const panel = useRef(null);
  const trigger = useRef(null);
  const saved = collection.accessTeachers || [];
  async function finish(close) {
    if (saving.current) return;
    saving.current = true; setBusy(true); setSaveError('');
    try {
    if (selecting) {
      const resolved = draft.map((id) => {
        const teacher = teachers.find((t) => t.id === id) || saved.find((t) => t.id === id);
        return teacher ? { id: teacher.id, name: teacher.name } : null;
      }).filter(Boolean);
      await onUpdate({ accessTeachers: resolved });
    }
    setSelecting(false);
    if (close) setOpen(false);
    } catch (err) { setSaveError(err.message); setOpen(true); }
    finally { saving.current = false; setBusy(false); }
  }
  useEffect(() => {
    if (!open) return;
    function outside(e) {
      if (!panel.current?.contains(e.target) && !trigger.current?.contains(e.target)) finish(true);
    }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); finish(true); trigger.current?.focus(); } }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open, selecting, draft, teachers, collection]);
  useEffect(() => {
    if (!confirming) return;
    const key = (e) => { if (e.key === 'Escape') setConfirming(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [confirming]);
  function toggleTeacher(id) { setDraft((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]); }
  return <div className={`plan-card-shell${open ? ' plan-card-shell--open' : ''}`}>
    <button type="button" className="plan-collection" onClick={onOpen}><span className="plan-collection__title">{collection.name}</span><span className="plan-collection__footer"><span className="plan-collection__meta">{meta}</span><span className="plan-collection__author">{authorLabel}: {collection.ownerName || '—'}<span className="plan-collection__date">{savedDate}</span></span></span></button>
    {collection.canManage && <button ref={trigger} type="button" className="plan-card__more" aria-label={`${ui.menu}: ${collection.name}`} aria-expanded={open} onClick={() => { if (open) finish(true); else { setDraft(saved.map((t) => t.id)); setOpen(true); } }}>⋮</button>}
    {open && collection.canManage && <div ref={panel} className="plan-access-panel" role="dialog" aria-label={ui.menu}>
      {saveError && <p role="alert">{saveError}</p>}
      <button disabled={busy} type="button" className="plan-access-panel__access" aria-expanded={selecting} onClick={() => { if (selecting) finish(false); else { setDraft(saved.map((t) => t.id)); setSelecting(true); } }}>{ui.access}<span aria-hidden="true">{selecting ? '▴' : '▾'}</span></button>
      {selecting && <div className="plan-teachers"><div className="plan-teachers__label">{ui.teachers}</div><div className="plan-teachers__list">
        {loading ? <p>{ui.loading}</p> : error ? <p role="alert">{ui.error}</p> : !teachers.length ? <p>{ui.empty}</p> : teachers.map((teacher) => <label key={teacher.id} className="plan-teachers__row" data-active={draft.includes(teacher.id)}><input type="checkbox" checked={draft.includes(teacher.id)} disabled={busy || teacher.id === collection.ownerId} onChange={() => toggleTeacher(teacher.id)} /><span>{teacher.name}</span><small>{draft.includes(teacher.id) ? ui.active : ui.inactive}</small></label>)}
      </div><button type="button" className="btn btn--primary btn--sm plan-teachers__done" disabled={busy || loading || Boolean(error)} onClick={() => finish(false)}>{ui.done}</button></div>}
      <div className="plan-access-panel__assigned"><h3>{ui.assigned}</h3>{saved.length ? <ul>{saved.map((teacher) => <li key={teacher.id}>{teachers.find((t) => t.id === teacher.id)?.name || teacher.name}</li>)}</ul> : <p>{ui.none}</p>}</div>
      <button type="button" className="plan-access-panel__delete" disabled={busy} onClick={() => { setSelecting(false); setOpen(false); setConfirming(true); }}><IconTrash />{ui.remove}</button>
    </div>}
    {confirming && <div className="books-confirm-overlay" onClick={(e) => e.stopPropagation()}><section className="books-confirm" role="alertdialog" aria-modal="true" aria-labelledby={`plan-delete-${collection.id}`}><h3 id={`plan-delete-${collection.id}`}>{ui.confirm}</h3><p>{collection.name}</p><p>{ui.warning}</p>{saveError && <p role="alert">{saveError}</p>}<div className="books-confirm__actions"><button type="button" className="books-confirm__no" autoFocus onClick={() => setConfirming(false)}>{ui.no}</button><button type="button" className="books-confirm__yes" disabled={busy} onClick={async () => { setBusy(true); setSaveError(''); try { await onDelete(); setConfirming(false); } catch (err) { setSaveError(err.message); } finally { setBusy(false); } }}>{ui.yes}</button></div></section></div>}
  </div>;
}
