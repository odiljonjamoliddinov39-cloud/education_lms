import { useRef, useState } from 'react';
import { api, ApiError, downloadFile, uploadFile } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconFile, IconVideo, IconImage, IconLink, IconUpload, IconDownload, IconTrash, IconPlus, IconSheet, IconMusic, IconSlides } from './icons.jsx';
import FilePreviewModal from './FilePreviewModal.jsx';
import { getYouTubeEmbedUrl } from '../lib/youtube.js';

const KIND_ICON = { pdf: IconFile, doc: IconFile, sheet: IconSheet, slides: IconSlides, video: IconVideo, image: IconImage, audio: IconMusic, link: IconLink, other: IconFile };

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function FileManager({ basePath, recordId, fieldName, files, label, canEdit, allowLink, onChange }) {
  const { t, tr } = useLanguage();
  const fl = tr.files;
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [previewFile, setPreviewFile] = useState(null);
  const [previewYoutube, setPreviewYoutube] = useState(null);

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    setProgress(0);
    try {
      const { item } = await uploadFile(`/${basePath}/${recordId}/${fieldName}`, file, { onProgress: setProgress });
      onChange(item);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function onDownload(f) {
    try {
      await downloadFile(`/${basePath}/${recordId}/${fieldName}/${f.id}`, f.originalName);
    } catch (err) {
      alert(err.message);
    }
  }

  async function onAddLink(e) {
    e.preventDefault();
    setLinkError('');
    setLinkBusy(true);
    try {
      const { item } = await api(`/${basePath}/${recordId}/${fieldName}/link`, {
        method: 'POST',
        body: { label: linkLabel, url: linkUrl },
      });
      onChange(item);
      setLinkLabel('');
      setLinkUrl('');
      setShowLinkForm(false);
    } catch (err) {
      setLinkError(err instanceof ApiError ? err.message : fl.errorLink);
    } finally {
      setLinkBusy(false);
    }
  }

  async function onDelete(f) {
    if (!confirm(fl.confirmDelete(f.originalName))) return;
    try {
      const { item } = await api(`/${basePath}/${recordId}/${fieldName}/${f.id}`, { method: 'DELETE' });
      onChange(item);
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="file-manager">
      <div className="file-manager__head">
        <span className="section__note" style={{ fontWeight: 700, color: 'var(--ink)' }}>{label}</span>
        {canEdit && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => inputRef.current?.click()} disabled={busy}>
            <IconUpload /> {busy ? `${fl.uploading}${progress != null ? ` ${progress}%` : ''}` : fl.upload}
          </button>
        )}
        {canEdit && allowLink && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowLinkForm((v) => !v)}>
            <IconPlus /> {fl.addLink}
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.zip,.jpg,.jpeg,.png,.gif,.webp,.svg,.bmp,.tiff,.mp4,.webm,.mov,.avi,.mkv,.3gp"
          style={{ display: 'none' }}
          onChange={onPick}
        />
      </div>
      {canEdit && <div className="section__note" style={{ marginBottom: 8 }}>{fl.allowedHint}</div>}
      {error && <div className="login__error" style={{ marginBottom: 8 }}>{error}</div>}

      {canEdit && allowLink && showLinkForm && (
        <form className="panel-form" style={{ marginBottom: 12 }} onSubmit={onAddLink}>
          <div className="panel-form__grid">
            <label className="field">
              <span>{fl.linkLabel}</span>
              <input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder={fl.linkLabelPlaceholder} />
            </label>
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{fl.linkUrl}</span>
              <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder={fl.linkUrlPlaceholder} required />
            </label>
          </div>
          <div className="section__note">{fl.linkHint}</div>
          {linkError && <div className="login__error">{linkError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowLinkForm(false)}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={linkBusy}>
              {linkBusy ? fl.addingLink : fl.addLink}
            </button>
          </div>
        </form>
      )}

      {files.length === 0 ? (
        <div className="section__note">{fl.noFiles}</div>
      ) : (
        <ul className="file-list">
          {files.map((f) => {
            const Icon = KIND_ICON[f.kind] || IconFile;
            const isLink = f.type === 'link';
            const youtubeEmbedUrl = isLink ? getYouTubeEmbedUrl(f.url) : null;
            return (
              <li key={f.id} className="file-list__row">
                <span className="material-icon" style={{ width: 18, height: 18, color: 'var(--accent)' }}><Icon /></span>
                {isLink && youtubeEmbedUrl ? (
                  <button
                    type="button"
                    className="file-list__name file-list__name--clickable"
                    onClick={() => setPreviewYoutube({ label: f.label, embedUrl: youtubeEmbedUrl })}
                  >
                    {f.label}
                  </button>
                ) : isLink ? (
                  <a className="file-list__name" href={f.url} target="_blank" rel="noreferrer">{f.label}</a>
                ) : (
                  <button type="button" className="file-list__name file-list__name--clickable" onClick={() => setPreviewFile(f)}>
                    {f.originalName}
                  </button>
                )}
                {!isLink && <span className="mono section__note" style={{ flexShrink: 0 }}>{formatSize(f.size)}</span>}
                {isLink ? (
                  <a className="iconbtn" title={fl.open} href={f.url} target="_blank" rel="noreferrer">
                    <IconLink />
                  </a>
                ) : (
                  <button type="button" className="iconbtn" title={fl.download} onClick={() => onDownload(f)}>
                    <IconDownload />
                  </button>
                )}
                {canEdit && (
                  <button type="button" className="iconbtn" title={fl.delete} onClick={() => onDelete(f)}>
                    <IconTrash />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          downloadPath={`/${basePath}/${recordId}/${fieldName}/${previewFile.id}`}
          onClose={() => setPreviewFile(null)}
        />
      )}
      {previewYoutube && (
        <FilePreviewModal youtube={previewYoutube} onClose={() => setPreviewYoutube(null)} />
      )}
    </div>
  );
}
