import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';

// The parent-facing read-only counterpart to ProgressPanel — same tabs and
// lesson/homework rows, but deliberately never renders a file or link:
// parents monitor status (attendance, submitted or not), they don't open
// or download anything through this account.

function LessonRow({ lesson, t }) {
  const status =
    lesson.attended === true ? { cls: 'good', label: t('lesson.attended') } :
    lesson.attended === false ? { cls: 'bad', label: t('lesson.missed') } :
    { cls: 'warn', label: t('lesson.pending') };

  return (
    <div className="row">
      <div className="row-main">
        <span className="row-title">{lesson.topic}</span>
        <span className="row-sub">{lesson.period}</span>
      </div>
      <span className={`pill ${status.cls}`}>{status.label}</span>
    </div>
  );
}

function HomeworkRow({ item, t }) {
  return (
    <div className="row">
      <div className="row-main">
        <span className="row-title">{item.title}</span>
        <span className="row-sub">{t('homework.due')}: {item.dueDate}</span>
      </div>
      <span className={`pill ${item.submitted ? 'good' : 'bad'}`}>
        {item.submitted ? t('homework.submitted') : t('homework.notSubmitted')}
      </span>
    </div>
  );
}

export default function StatusPanel({ lessonsPath, homeworkPath }) {
  const { t } = useLanguage();
  const [tab, setTab] = useState('lessons');
  const [lessons, setLessons] = useState(null);
  const [homework, setHomework] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    Promise.all([api(lessonsPath), api(homeworkPath)])
      .then(([l, h]) => {
        if (cancelled) return;
        setLessons(l.items);
        setHomework(h.items);
      })
      .catch((err) => !cancelled && setError(err.message || t('common.errorGeneric')));
    return () => { cancelled = true; };
  }, [lessonsPath, homeworkPath]);

  return (
    <div>
      <div className="tabs">
        <button className={tab === 'lessons' ? 'active' : ''} onClick={() => setTab('lessons')}>{t('tabs.lessons')}</button>
        <button className={tab === 'homework' ? 'active' : ''} onClick={() => setTab('homework')}>{t('tabs.homework')}</button>
      </div>

      <div className="list" style={{ marginTop: 12 }}>
        {error && <div className="empty-state">{error}</div>}

        {!error && tab === 'lessons' && (
          lessons == null ? <div className="empty-state">{t('common.loading')}</div> :
          lessons.length === 0 ? <div className="empty-state">{t('lesson.empty')}</div> :
          lessons.map((l) => <LessonRow key={l.id} lesson={l} t={t} />)
        )}

        {!error && tab === 'homework' && (
          homework == null ? <div className="empty-state">{t('common.loading')}</div> :
          homework.length === 0 ? <div className="empty-state">{t('homework.empty')}</div> :
          homework.map((h) => <HomeworkRow key={h.id} item={h} t={t} />)
        )}
      </div>
    </div>
  );
}
