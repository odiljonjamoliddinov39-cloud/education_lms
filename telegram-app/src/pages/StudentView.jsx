import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { openTelegramLink } from '../telegram.js';
import ProgressPanel from '../components/ProgressPanel.jsx';
import RatingStars from '../components/RatingStars.jsx';
import PaymentCard from '../components/PaymentCard.jsx';

const greeting = (h, t) => (h < 12 ? t('student.goodMorning') : h < 18 ? t('student.goodAfternoon') : t('student.goodEvening'));

export default function StudentView({ page = 'home', onLogOut }) {
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    api('/telegram/student/me').then((res) => setProfile(res.profile)).catch(() => {});
  }, []);

  if (page === 'lessons' || page === 'homework') {
    return (
      <div>
        <div className="greet"><h1>{t(`tabs.${page}`)}</h1></div>
        <div style={{ marginTop: 14 }}>
          <ProgressPanel lessonsPath="/telegram/student/lessons" homeworkPath="/telegram/student/homework" section={page} />
        </div>
      </div>
    );
  }

  if (page === 'profile') {
    return (
      <div>
        <div className="greet"><h1>{t('tabs.profile')}</h1></div>
        {profile && (
          <div className="card" style={{ marginTop: 14 }}>
            <div className="child-name">{profile.name}</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{t('student.group')}: {profile.groupName || '—'}</div>
          </div>
        )}
        <div style={{ marginTop: 12 }}><RatingStars rating={profile?.rating || 0} /></div>
        <button type="button" className="logout-btn logout-btn--wide" data-testid="profile-logout" onClick={onLogOut}>{t('common.logOut')}</button>
      </div>
    );
  }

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

    </div>
  );
}
