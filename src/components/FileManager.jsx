import { useRef, useState } from 'react';
import { api, ApiError, downloadFile, uploadFile } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconFile, IconVideo, IconImage, IconUpload, IconDownload, IconTrash } from './icons.jsx';

const KIND_ICON = { pdf: IconFile, video: IconVideo, image: IconImage, other: IconFile };

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function FileManager({ basePath, recordId, fieldName, files, label, canEdit, onChange }) {
  const { tr } = useLanguage();
  const fl = tr.files;
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const { item } = await uploadFile(`/${basePath}/${recordId}/${fieldName}`, file);
      onChange(item);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function onDownload(f) {
    try {
      await downloadFile(`/${basePath}/${recordId}/${fieldName}/${f.id}`, f.originalName);
    } catch (err) {
      alert(err.message);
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
            <IconUpload /> {busy ? fl.uploading : fl.upload}
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.mp4,.webm,.mov"
          style={{ display: 'none' }}
          onChange={onPick}
        />
      </div>
      {canEdit && <div className="section__note" style={{ marginBottom: 8 }}>{fl.allowedHint}</div>}
      {error && <div className="login__error" style={{ marginBottom: 8 }}>{error}</div>}

      {files.length === 0 ? (
        <div className="section__note">{fl.noFiles}</div>
      ) : (
        <ul className="file-list">
          {files.map((f) => {
            const Icon = KIND_ICON[f.kind] || IconFile;
            return (
              <li key={f.id} className="file-list__row">
                <span className="material-icon" style={{ width: 18, height: 18, color: 'var(--accent)' }}><Icon /></span>
                <span className="file-list__name">{f.originalName}</span>
                <span className="mono section__note" style={{ flexShrink: 0 }}>{formatSize(f.size)}</span>
                <button type="button" className="iconbtn" title={fl.download} onClick={() => onDownload(f)}>
                  <IconDownload />
                </button>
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
    </div>
  );
}
