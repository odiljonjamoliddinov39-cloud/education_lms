import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import ProgressPanel from '../components/ProgressPanel.jsx';
import RatingStars from '../components/RatingStars.jsx';

function PaymentCard({ child, t }) {
  const statusKey = child.paymentStatus === 'paid' ? 'paid' : child.paymentStatus === 'overdue' ? 'overdue' : 'pending';
  const cls = statusKey === 'paid' ? 'good' : statusKey === 'overdue' ? 'bad' : 'warn';

  return (
    <div className="card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="section-title" style={{ margin: 0 }}>{t('parent.payment.title')}</span>
        <span className={`pill ${cls}`}>{t(`parent.payment.${statusKey}`)}</span>
      </div>
      <div className="payment-grid">
        <div>
          <div className="k">{t('parent.payment.amountDue')}</div>
          <div className="v">{(child.amountDue ?? 0).toLocaleString()}</div>
        </div>
        <div>
          <div className="k">{t('parent.payment.dueDate')}</div>
          <div className="v">{child.dueDate || '—'}</div>
        </div>
      </div>
    </div>
  );
}

export default function ParentView() {
  const { t } = useLanguage();
  const [children, setChildren] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    api('/telegram/parent/children').then((res) => setChildren(res.items)).catch(() => setChildren([]));
  }, []);

  if (selected) {
    return (
      <div>
        <button className="back-btn" onClick={() => setSelected(null)}>← {t('common.back')}</button>
        <div className="card" style={{ marginTop: 8 }}>
          <div className="child-name">{selected.name}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{t('parent.group')}: {selected.groupName || '—'}</div>
        </div>
        <div style={{ marginTop: 12 }}>
          <PaymentCard child={selected} t={t} />
        </div>
        <div style={{ marginTop: 12 }}>
          <RatingStars rating={selected.rating || 0} />
        </div>
        <div style={{ marginTop: 16 }}>
          <ProgressPanel
            lessonsPath={`/telegram/parent/children/${selected.id}/lessons`}
            homeworkPath={`/telegram/parent/children/${selected.id}/homework`}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="section-title">{t('parent.title')}</div>
      <div className="list">
        {children == null && <div className="empty-state">{t('common.loading')}</div>}
        {children && children.length === 0 && <div className="empty-state">{t('parent.empty')}</div>}
        {children && children.map((child) => (
          <button key={child.id} className="child-card" onClick={() => setSelected(child)}>
            <div>
              <div className="child-name">{child.name}</div>
              <div className="muted" style={{ fontSize: 13 }}>{child.groupName || '—'}</div>
            </div>
            <span>→</span>
          </button>
        ))}
      </div>
    </div>
  );
}
