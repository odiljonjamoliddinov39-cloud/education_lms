import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from '../components/Modal.jsx';
import PlanDetail from '../components/PlanDetail.jsx';
import PlanCollectionCard from '../components/PlanCollectionCard.jsx';
import BooksWindow from '../components/BooksWindow.jsx';
import { IconPlus, IconBook } from '../components/icons.jsx';

const BOOK_TEXT = { uz: { title: 'Foydalanilgan kitoblar', create: 'Dars plan to‘plami yaratish', loading: 'Yuklanmoqda…' }, ru: { title: 'Используемые книги', create: 'Создать сборник планов уроков', loading: 'Загрузка…' }, en: { title: 'Books used', create: 'Create lesson plan collection', loading: 'Loading…' } };

export default function LessonPlans() {
  const [showBooks, setShowBooks] = useState(false);
  const { role } = useAuth();
  const canEdit = Boolean(role?.permissions?.lessonplans);
  const { lang } = useLanguage();
  const booksUi = BOOK_TEXT[lang] || BOOK_TEXT.uz;
  const planUi = ({
    uz: { name: 'To‘plam nomi', save: 'Saqlash', title: 'Dars plan to‘plami yaratish', topics: 'ta mavzu', saved: 'Saqlangan sana', back: 'To‘plamlarga qaytish', placeholder: 'To‘plam nomini yozing' },
    ru: { name: 'Название сборника', save: 'Сохранить', title: 'Создать сборник планов уроков', topics: 'тем', saved: 'Дата сохранения', back: 'Назад к сборникам', placeholder: 'Введите название сборника' },
    en: { name: 'Collection name', save: 'Save', title: 'Create lesson plan collection', topics: 'topics', saved: 'Saved on', back: 'Back to collections', placeholder: 'Enter collection name' },
  })[lang] || { name: 'To‘plam nomi', save: 'Saqlash', title: 'Dars plan to‘plami yaratish', topics: 'ta mavzu', saved: 'Saqlangan sana', back: 'To‘plamlarga qaytish', placeholder: 'To‘plam nomini yozing' };
  const { items: planTeachers, loading: teachersLoading, error: teachersError, refresh: refreshAccounts } = useApiList('/plan-accounts');
  const { items: collections, loading: plansLoading, error: plansError, refresh: refreshPlans } = useApiList('/plan-collections');
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [planName, setPlanName] = useState('');
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [planError, setPlanError] = useState('');
  const [planBusy, setPlanBusy] = useState(false);
  async function savePlan(e) {
    e.preventDefault();
    if (!planName.trim() || planBusy) return;
    setPlanBusy(true); setPlanError('');
    try {
      await api('/plan-collections', { method: 'POST', body: { name: planName.trim() } });
      await refreshPlans(); setPlanName(''); setShowPlanForm(false);
    } catch (err) { setPlanError(err.message); }
    finally { setPlanBusy(false); }
  }
  async function openPlan(id) {
    try { const { item } = await api(`/plan-collections/${id}`); setSelectedPlan(item); setPlanError(''); }
    catch (err) { setPlanError(err.message); await refreshPlans(); }
  }
  async function updatePlan(id, patch) {
    await api(`/plan-collections/${id}`, { method: 'PATCH', body: { accessAccountIds: patch.accessTeachers.map(t => t.id) } });
    await refreshPlans();
  }
  async function deletePlan(id) {
    await api(`/plan-collections/${id}`, { method: 'DELETE' });
    await refreshPlans();
  }
  useEffect(() => {
    const refreshAll = () => { refreshPlans(); refreshAccounts(); };
    const timer = setInterval(refreshAll, 30000);
    window.addEventListener('focus', refreshAll);
    return () => { clearInterval(timer); window.removeEventListener('focus', refreshAll); };
  }, [refreshPlans, refreshAccounts]);
  useEffect(() => {
    if (selectedPlan && !collections.some(p => p.id === selectedPlan.id)) setSelectedPlan(null);
  }, [collections, selectedPlan]);
  function planDate(value) {
    const d = new Date(value);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  }

  return (
    <div className={`content${selectedPlan ? ' content--plan-detail' : ''}`}>
      {selectedPlan && <PlanDetail plan={selectedPlan} onBack={() => { setSelectedPlan(null); refreshPlans(); }} />}
      <div hidden={Boolean(selectedPlan)}>
      {showPlanForm && <Modal title={planUi.title} onClose={() => setShowPlanForm(false)}><form className="panel-form" onSubmit={savePlan}>{planError && <p role="alert" className="login__error">{planError}</p>}<label className="field"><span>{planUi.name}</span><input autoFocus required maxLength={160} value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder={planUi.placeholder} /></label><div className="panel-form__actions"><button type="submit" className="btn btn--primary btn--sm" disabled={!planName.trim() || planBusy}>{planUi.save}</button></div></form></Modal>}
      <section className="lesson-plan-workspace" aria-label="Dars plan to‘plamlari">
        <div className="lesson-plan-workspace__actions">
          {canEdit && <button type="button" className="lesson-plan-workspace__create" onClick={() => { setPlanName(''); setShowPlanForm(true); }}>
            <IconPlus /> <span>{booksUi.create}</span>
          </button>}
          <button type="button" className="lesson-plan-workspace__books" onClick={() => setShowBooks(true)}>
            <IconBook /> <span>{booksUi.title}</span>
          </button>
        </div>
        {(planError || plansError) && <p role="alert" className="login__error">{planError || plansError}</p>}
        {plansLoading && <p>{booksUi.loading}</p>}
        <div className="plan-collections">{collections.map((collection) => <PlanCollectionCard key={collection.id} collection={collection} teachers={planTeachers} loading={teachersLoading} error={teachersError} meta={`${collection.topicCount || 0} ${planUi.topics}`} savedDate={planDate(collection.createdAt)} onOpen={() => openPlan(collection.id)} onUpdate={(patch) => updatePlan(collection.id, patch)} onDelete={() => deletePlan(collection.id)} />)}</div>
      </section>
      <div style={{ display: showBooks ? undefined : 'none' }}>{/* Keep selected books while this page is open. */}
        <BooksWindow visible={showBooks} onClose={() => setShowBooks(false)} />
      </div>
      </div>
    </div>
  );
}
