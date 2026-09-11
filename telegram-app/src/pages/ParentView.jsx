import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import StatusPanel from '../components/StatusPanel.jsx';
import RatingStars from '../components/RatingStars.jsx';
import PaymentCard from '../components/PaymentCard.jsx';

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
          <StatusPanel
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
