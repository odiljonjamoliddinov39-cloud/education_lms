import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { openTelegramLink } from '../telegram.js';
import ProgressPanel from '../components/ProgressPanel.jsx';
import RatingStars from '../components/RatingStars.jsx';
import PaymentCard from '../components/PaymentCard.jsx';

const greeting = (h, t) => (h < 12 ? t('student.goodMorning') : h < 18 ? t('student.goodAfternoon') : t('student.goodEvening'));

export default function StudentView() {
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    api('/telegram/student/me').then((res) => setProfile(res.profile)).catch(() => {});
  }, []);

  return (
    <div>
      {profile && (
        <div className="greet">
          <small>{greeting(new Date().getHours(), t)}</small>
          <h1>{profile.name}</h1>
        </div>
      )}
      {profile && (
        <div className="hero" data-testid="home-hero" style={{ marginTop: 14 }}>
          <span className="hero__tag">{t('student.group')}</span>
          <h2>{profile.groupName || '—'}</h2>
          {profile.telegramAccessStatus === 'active' && profile.tgInviteLink && (
            <>
              <p>{t('student.joinGroupHint')}</p>
              <button type="button" className="upload-btn" onClick={() => openTelegramLink(profile.tgInviteLink)}>{t('student.joinGroup')}</button>
            </>
          )}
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
