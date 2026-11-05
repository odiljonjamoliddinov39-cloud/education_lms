import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconPlus } from './icons.jsx';
import Modal from './Modal.jsx';
import TopicWorkspace from './TopicWorkspace.jsx';

const TEXT = {
  uz: { back: 'Orqaga qaytish', create: 'Mavzu yaratish', name: 'Mavzu nomi', save: 'Saqlash', changed: 'O‘zgartirish bor', loading: 'Yuklanmoqda…', rename: 'Nomini o‘zgartirish', remove: 'O‘chirish', confirm: 'Haqiqatan ham mavzuni o‘chirmoqchimisiz?', warning: 'O‘chirilgan mavzuni qayta tiklab bo‘lmaydi.', no: 'Yo‘q', yes: 'Ha', menu: 'Mavzu amallari', previous: 'Oldingi mavzu', next: 'Keyingi mavzu' },
  ru: { back: 'Назад', create: 'Создать тему', name: 'Название темы', save: 'Сохранить', changed: 'Есть изменения', loading: 'Загрузка…', rename: 'Переименовать', remove: 'Удалить', confirm: 'Вы действительно хотите удалить тему?', warning: 'Удалённую тему нельзя восстановить.', no: 'Нет', yes: 'Да', menu: 'Действия с темой', previous: 'Предыдущая тема', next: 'Следующая тема' },
  en: { back: 'Go back', create: 'Create topic', name: 'Topic name', save: 'Save', changed: 'Changes available', loading: 'Loading…', rename: 'Rename', remove: 'Delete', confirm: 'Are you sure you want to delete this topic?', warning: 'The deleted topic cannot be restored.', no: 'No', yes: 'Yes', menu: 'Topic actions', previous: 'Previous topic', next: 'Next topic' },
};
export default function PlanDetail({ plan, onBack }) {
  const root = useRef(null);
  useLayoutEffect(() => {
    const app = root.current?.closest('.app');
    if (!app) return;
    const oldScroll = window.scrollY;
    const update = () => {
      const height = window.visualViewport?.height || window.innerHeight;
      const notice = document.querySelector('.preview-notice')?.getBoundingClientRect().height || 0;
      app.style.setProperty('--plan-viewport', `${height}px`);
      app.style.setProperty('--plan-bottom-inset', `${notice}px`);
    };
    update(); app.classList.add('app--plan-open'); document.body.classList.add('body--plan-open');
    window.scrollTo(0, 0);
    window.addEventListener('resize', update); window.visualViewport?.addEventListener('resize', update);
    return () => {
      app.classList.remove('app--plan-open'); document.body.classList.remove('body--plan-open');
      app.style.removeProperty('--plan-viewport'); app.style.removeProperty('--plan-bottom-inset');
      window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update);
      window.scrollTo(0, oldScroll);
    };
  }, []);
  const { lang } = useLanguage();
  const ui = TEXT[lang] || TEXT.uz;
  const collectionLabel = ({ uz: 'To‘plam nomi', ru: 'Название сборника', en: 'Collection name' })[lang] || 'To‘plam nomi';
  const path = `/plan-collections/${plan.id}/topics`;
  const { items, loading, error, refresh } = useApiList(path);
  const [dialog, setDialog] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [menu, setMenu] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [bookSlot, setBookSlot] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const active = items.find(t => t.id === activeId);
  const index = items.findIndex(t => t.id === activeId);
  useEffect(() => {
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [refresh]);
  useEffect(() => {
    if (!menu) return;
    const outside = e => { if (!e.target.closest('.plan-topic__menu, .plan-topic__more')) setMenu(null); };
    const key = e => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [menu]);
  const open = useCallback(async topic => {
    if (!topic) return;
    setFormError(''); setMenu(null); setActiveId(topic.id);
    try { await api(`${path}/${topic.id}/seen`, { method: 'POST' }); await refresh(); }
    catch (err) { setFormError(err.message); }
  }, [path, refresh]);
  async function save(e) {
    e.preventDefault(); if (busy || !name.trim()) return;
    setBusy(true); setFormError('');
    try {
      await api(dialog.id ? `${path}/${dialog.id}` : path, { method: dialog.id ? 'PATCH' : 'POST', body: { name: name.trim() } });
      await refresh(); setDialog(null);
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (busy) return; setBusy(true); setFormError('');
    try { await api(`${path}/${deleting.id}`, { method: 'DELETE' }); await refresh(); setDeleting(null); }
    catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }
  return <section ref={root} className="plan-detail">
    <header className="plan-detail__head"><button type="button" className="btn btn--ghost btn--sm plan-detail__back" onClick={() => { if (activeId) { setActiveId(null); setFormError(''); } else onBack(); }}>← {ui.back}</button><h2 className="plan-detail__title">{active ? active.name : `${collectionLabel}: ${plan.name}`}</h2>{active && <span ref={setBookSlot} className="plan-detail__book-slot" />}</header>
    {!dialog && !deleting && (error || formError) && <p role="alert" className="login__error">{error || formError}</p>}
    {active ? <TopicWorkspace key={active.id} headerTarget={bookSlot} plan={plan} topic={active} previous={items[index - 1]} next={items[index + 1]} onNavigate={open} ui={ui} /> : <div className="plan-detail__topics" tabIndex={0} aria-label={plan.name}>
      {loading && <p>{ui.loading}</p>}
      {items.map(topic => <div className={`plan-topic-shell${menu === topic.id ? ' plan-topic-shell--open' : ''}`} key={topic.id}><button type="button" className="plan-topic" onClick={() => open(topic)}><span className="plan-topic__name">{topic.name}</span>{topic.hasChanges && <small className="plan-topic__changed">{ui.changed}</small>}</button>{plan.canManage && <button className="plan-topic__more" aria-label={`${ui.menu}: ${topic.name}`} aria-expanded={menu === topic.id} onClick={() => setMenu(menu === topic.id ? null : topic.id)}>⋮</button>}{menu === topic.id && <div className="plan-topic__menu"><button onClick={() => { setName(topic.name); setFormError(''); setDialog(topic); setMenu(null); }}>{ui.rename}</button><button onClick={() => { setFormError(''); setDeleting(topic); setMenu(null); }}>{ui.remove}</button></div>}</div>)}
    </div>}
    {!active && plan.canManage && <button type="button" className="btn btn--primary plan-detail__create" onClick={() => { setName(''); setFormError(''); setDialog({}); }}><span>{ui.create}</span><IconPlus /></button>}
    {dialog && <Modal title={dialog.id ? ui.rename : ui.create} onClose={() => { if (!busy) setDialog(null); }}><form className="panel-form" onSubmit={save}>{formError && <p role="alert" className="login__error">{formError}</p>}<label className="field"><span>{ui.name}</span><input autoFocus required maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label><div className="panel-form__actions"><button className="btn btn--primary btn--sm" disabled={busy || !name.trim()}>{ui.save}</button></div></form></Modal>}
    {deleting && <Modal title={ui.confirm} onClose={() => { if (!busy) setDeleting(null); }}><div className="plan-topic-confirm"><p>{deleting.name}</p><p>{ui.warning}</p>{formError && <p role="alert">{formError}</p>}<div className="books-confirm__actions"><button className="books-confirm__no" disabled={busy} autoFocus onClick={() => setDeleting(null)}>{ui.no}</button><button className="books-confirm__yes" disabled={busy} onClick={remove}>{ui.yes}</button></div></div></Modal>}
  </section>;
}
