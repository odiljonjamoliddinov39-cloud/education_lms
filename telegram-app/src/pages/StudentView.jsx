import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import ProgressPanel from '../components/ProgressPanel.jsx';
import RatingStars from '../components/RatingStars.jsx';
import PaymentCard from '../components/PaymentCard.jsx';

export default function StudentView() {
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    api('/telegram/student/me').then((res) => setProfile(res.profile)).catch(() => {});
  }, []);

  return (
    <div>
      <div className="section-title">{t('student.title')}</div>
      {profile && (
        <div className="card">
          <div className="child-name">{profile.name}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
            {t('student.group')}: {profile.groupName || '—'}
          </div>
        </div>
      )}

      {profile && (
        <div style={{ marginTop: 12 }}>
          <PaymentCard child={profile} t={t} />
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <RatingStars rating={profile?.rating || 0} />
      </div>

      <div style={{ marginTop: 16 }}>
        <ProgressPanel lessonsPath="/telegram/student/lessons" homeworkPath="/telegram/student/homework" />
      </div>
    </div>
  );
}
