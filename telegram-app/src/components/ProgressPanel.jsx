import { useEffect, useRef, useState } from 'react';
import { api, downloadFile, uploadFile } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconFile, IconImage, IconVideo, IconLink, IconDownload, IconUpload, IconExternal, IconSheet, IconMusic, IconSlides } from './icons.jsx';
import FilePreviewModal from './FilePreviewModal.jsx';
import OnlineLesson from './OnlineLesson.jsx';
import { getYouTubeEmbedUrl } from '../lib/youtube.js';

const ACCEPTED_TYPES = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.zip,.jpg,.jpeg,.png,.gif,.webp,.svg,.bmp,.tiff,.mp4,.webm,.mov,.avi,.mkv,.3gp';

const KIND_ICON = { image: IconImage, video: IconVideo, audio: IconMusic, sheet: IconSheet, slides: IconSlides, link: IconLink };

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Each row leads with what kind of thing this is — "Attached File" / "Attached
// Link" — rather than the filename, with the actual name as a smaller
// second line and an explicit Open/Download button, rather than a bare
// icon, so it reads clearly at a glance.
function FileList({ files, basePath, subPath, t }) {
  const [busyId, setBusyId] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [previewYoutube, setPreviewYoutube] = useState(null);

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
      {files.map((f) => {
        const KindIcon = KIND_ICON[f.kind] || IconFile;
        const isLink = f.type === 'link';
        const youtubeEmbedUrl = isLink ? getYouTubeEmbedUrl(f.url) : null;
        const busy = busyId === f.id;
        const info = (
          <div className="file-info">
            <span className="file-kind">{isLink ? t('files.attachedLink') : t('files.attachedFile')}</span>
            <span className="file-name">{f.name}{!isLink && f.size ? ` · ${formatSize(f.size)}` : ''}</span>
          </div>
        );
        const clickable = !isLink || Boolean(youtubeEmbedUrl);
        return (
          <div
            key={f.id}
            className="file-row"
            data-clickable={clickable}
            onClick={clickable ? () => (isLink ? setPreviewYoutube({ label: f.name, embedUrl: youtubeEmbedUrl }) : setPreviewFile(f)) : undefined}
          >
            <div className="file-icon" data-kind={f.kind}><KindIcon /></div>
            {info}
            {isLink ? (
              <a className="file-btn" href={f.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                <IconExternal /> {t('files.open')}
              </a>
            ) : (
              <button
                type="button"
                className="file-btn"
                onClick={(e) => { e.stopPropagation(); handleDownload(f); }}
                disabled={busy}
              >
                {busy ? <span className="file-action-spinner" /> : <IconDownload />} {t('files.download')}
              </button>
            )}
          </div>
        );
      })}

      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          downloadPath={`${basePath}/${subPath}/${previewFile.id}`}
          onClose={() => setPreviewFile(null)}
        />
      )}
      {previewYoutube && (
        <FilePreviewModal youtube={previewYoutube} onClose={() => setPreviewYoutube(null)} />
      )}
    </div>
  );
}

function UploadButton({ path, onUploaded, t }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');

  async function handleChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setProgress(0);
    setError('');
    try {
      const res = await uploadFile(path, file, { onProgress: setProgress });
      onUploaded(res.item);
    } catch (err) {
      setError(err.message || t('homework.uploadError'));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <div>
      <input ref={inputRef} type="file" accept={ACCEPTED_TYPES} style={{ display: 'none' }} onChange={handleChange} />
      <button type="button" className="upload-btn" onClick={() => inputRef.current?.click()} disabled={busy}>
        <IconUpload /> {busy ? `${t('homework.uploading')}${progress != null ? ` ${progress}%` : ''}` : t('homework.addFile')}
      </button>
      {error && <div className="upload-error">{error}</div>}
    </div>
  );
}

function LessonRow({ lesson, lessonsPath, onJoin, t }) {
  const status =
    lesson.attended === true ? { cls: 'good', label: t('lesson.attended') } :
    lesson.attended === false ? { cls: 'bad', label: t('lesson.missed') } :
    { cls: 'warn', label: t('lesson.pending') };

  return (
    <div className="row-block">
      <div className="row">
        <div className="row-main">
          <span className="row-title">{lesson.topic}</span>
          <span className="row-sub">{lesson.period}</span>
        </div>
        <span className={`pill ${status.cls}`}>{status.label}</span>
      </div>
      {lesson.online?.active && (
        <button type="button" className="upload-btn" data-testid="online-join" onClick={() => onJoin(lesson)}>🎥 {t('online.join')}</button>
      )}
      <FileList files={lesson.materials} basePath={`${lessonsPath}/${lesson.id}`} subPath="materials" t={t} />
    </div>
  );
}

function HomeworkRow({ item, homeworkPath, onSubmissionUpdate, t }) {
  const basePath = `${homeworkPath}/${item.id}`;

  return (
    <div className="row-block">
      <div className="row">
        <div className="row-main">
          <span className="row-title">{item.title}</span>
          {item.topic && item.topic !== item.title && <span className="row-sub">{item.topic}</span>}
          <span className="row-sub">{t('homework.due')}: {item.dueDate}</span>
        </div>
        <span className={`pill ${item.submitted ? 'good' : 'bad'}`}>
          {item.submitted ? t('homework.submitted') : t('homework.notSubmitted')}
        </span>
      </div>

      <FileList files={item.attachments} basePath={basePath} subPath="attachments" t={t} />

      {item.comment && (
        <div className="teacher-note">
          <div className="teacher-note-label">{t('homework.teacherNote')}</div>
          <div>{item.comment}</div>
        </div>
      )}

      <div className="submission-block">
        <div className="submission-label">{t('homework.yourSubmission')}</div>
        <FileList files={item.submissionFiles} basePath={basePath} subPath="files" t={t} />
        <UploadButton path={`${basePath}/files`} onUploaded={(patch) => onSubmissionUpdate(item.id, patch)} t={t} />
      </div>
    </div>
  );
}

export default function ProgressPanel({ lessonsPath, homeworkPath, section }) {
  const { t } = useLanguage();
  const [ownTab, setTab] = useState('lessons');
  const tab = section || ownTab; // the bottom bar can choose the section; otherwise the panel has its own tabs
  const [lessons, setLessons] = useState(null);
  const [homework, setHomework] = useState(null);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(null); // the lesson whose online room is open

  // A teacher can start a lesson while the app is open, so the lesson list refreshes itself.
  useEffect(() => {
    const id = setInterval(() => { api(lessonsPath).then((l) => setLessons(l.items)).catch(() => {}); }, 20000);
    return () => clearInterval(id);
  }, [lessonsPath]);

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

  function onSubmissionUpdate(homeworkId, patch) {
    setHomework((prev) => prev.map((h) => (h.id === homeworkId ? { ...h, ...patch } : h)));
  }

  return (
    <div>
      {!section && <div className="tabs">
        <button className={tab === 'lessons' ? 'active' : ''} onClick={() => setTab('lessons')}>{t('tabs.lessons')}</button>
        <button className={tab === 'homework' ? 'active' : ''} onClick={() => setTab('homework')}>{t('tabs.homework')}</button>
      </div>}

      <div className="list" style={{ marginTop: 12 }}>
        {error && <div className="empty-state">{error}</div>}

        {!error && tab === 'lessons' && (
          lessons == null ? <div className="empty-state">{t('common.loading')}</div> :
          lessons.length === 0 ? <div className="empty-state">{t('lesson.empty')}</div> :
          lessons.map((l) => <LessonRow key={l.id} lesson={l} lessonsPath={lessonsPath} onJoin={setJoining} t={t} />)
        )}

        {!error && tab === 'homework' && (
          homework == null ? <div className="empty-state">{t('common.loading')}</div> :
          homework.length === 0 ? <div className="empty-state">{t('homework.empty')}</div> :
          homework.map((h) => <HomeworkRow key={h.id} item={h} homeworkPath={homeworkPath} onSubmissionUpdate={onSubmissionUpdate} t={t} />)
        )}
      </div>
      {joining && <OnlineLesson lessonId={joining.id} title={joining.topic} tokenPath={`${lessonsPath}/${joining.id}/online/token`} onClose={() => setJoining(null)} />}
    </div>
  );
}
