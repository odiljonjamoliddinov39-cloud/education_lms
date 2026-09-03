import { useEffect, useState } from 'react';
import { api, downloadFile } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function FileList({ files, basePath, subPath }) {
  const [busyId, setBusyId] = useState(null);

  async function handleDownload(file) {
    setBusyId(file.id);
    try {
      await downloadFile(`${basePath}/${subPath}/${file.id}`, file.name);
    } catch {
      // Best-effort — nothing useful to show inline here beyond leaving the row tappable again.
    } finally {
      setBusyId(null);
    }
  }

  if (!files || files.length === 0) return null;

  return (
    <div className="file-list">
      {files.map((f) => (
        <button key={f.id} className="file-row" onClick={() => handleDownload(f)} disabled={busyId === f.id}>
          <span className="file-row-name">{f.name}</span>
          <span className="file-row-meta">{busyId === f.id ? '…' : `⬇ ${formatSize(f.size)}`}</span>
        </button>
      ))}
    </div>
  );
}

function LessonRow({ lesson, lessonsPath, t }) {
  const status =
    lesson.attended === true ? { cls: 'good', label: t('lesson.attended') } :
    lesson.attended === false ? { cls: 'bad', label: t('lesson.missed') } :
    { cls: 'warn', label: t('lesson.pending') };

  return (
    <div className="row-block">
      <div className="row">
        <div className="row-main">
          <span className="row-title">{lesson.topic}</span>
          <span className="row-sub">{lesson.date}</span>
        </div>
        <span className={`pill ${status.cls}`}>{status.label}</span>
      </div>
      <FileList files={lesson.materials} basePath={`${lessonsPath}/${lesson.id}`} subPath="materials" />
    </div>
  );
}

function HomeworkRow({ item, homeworkPath, t }) {
  return (
    <div className="row-block">
      <div className="row">
        <div className="row-main">
          <span className="row-title">{item.title}</span>
          <span className="row-sub">{t('homework.due')}: {item.dueDate}</span>
        </div>
        <span className={`pill ${item.submitted ? 'good' : 'bad'}`}>
          {item.submitted ? t('homework.submitted') : t('homework.notSubmitted')}
        </span>
      </div>
      <FileList files={item.attachments} basePath={`${homeworkPath}/${item.id}`} subPath="attachments" />
    </div>
  );
}

export default function ProgressPanel({ lessonsPath, homeworkPath }) {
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
          lessons.map((l) => <LessonRow key={l.id} lesson={l} lessonsPath={lessonsPath} t={t} />)
        )}

        {!error && tab === 'homework' && (
          homework == null ? <div className="empty-state">{t('common.loading')}</div> :
          homework.length === 0 ? <div className="empty-state">{t('homework.empty')}</div> :
          homework.map((h) => <HomeworkRow key={h.id} item={h} homeworkPath={homeworkPath} t={t} />)
        )}
      </div>
    </div>
  );
}
