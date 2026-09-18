import { useEffect, useState } from 'react';
import { downloadFile, fetchBlobUrl } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconDownload, IconFile, IconX } from './icons.jsx';

const INLINE_KINDS = new Set(['image', 'video', 'audio', 'pdf']);

function PreviewBody({ file, blobUrl, t }) {
  if (file.kind === 'image') return <img className="file-preview__media" src={blobUrl} alt={file.name} />;
  if (file.kind === 'video') return <video className="file-preview__media" src={blobUrl} controls autoPlay />;
  if (file.kind === 'audio') return <audio className="file-preview__audio" src={blobUrl} controls autoPlay />;
  if (file.kind === 'pdf') return <iframe className="file-preview__frame" src={blobUrl} title={file.name} />;
  return (
    <div className="file-preview__fallback">
      <div className="file-icon" data-kind={file.kind}><IconFile /></div>
      <div>{t('files.previewUnavailable')}</div>
      <div className="empty-state" style={{ padding: 0 }}>{t('files.downloadToView')}</div>
    </div>
  );
}

export default function FilePreviewModal({ file, downloadPath, onClose }) {
  const { t } = useLanguage();
  const [blobUrl, setBlobUrl] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file || !INLINE_KINDS.has(file.kind)) return;
    let cancelled = false;
    let url = null;
    setError('');
    fetchBlobUrl(downloadPath)
      .then((u) => {
        if (cancelled) { URL.revokeObjectURL(u); return; }
        url = u;
        setBlobUrl(u);
      })
      .catch((err) => !cancelled && setError(err.message || t('files.previewError')));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setBlobUrl(null);
    };
  }, [file, downloadPath]);

  if (!file) return null;

  return (
    <div className="file-preview__overlay" onClick={onClose}>
      <div className="file-preview__panel" onClick={(e) => e.stopPropagation()}>
        <div className="file-preview__head">
          <span className="file-preview__name">{file.name}</span>
          <div className="file-preview__actions">
            <button type="button" className="file-btn" onClick={() => downloadFile(downloadPath, file.name)}>
              <IconDownload />
            </button>
            <button type="button" className="file-btn" onClick={onClose}>
              <IconX />
            </button>
          </div>
        </div>
        <div className="file-preview__body">
          {error ? (
            <div className="file-preview__fallback">{error}</div>
          ) : INLINE_KINDS.has(file.kind) && !blobUrl ? (
            <div className="file-preview__fallback">{t('files.loadingPreview')}</div>
          ) : (
            <PreviewBody file={file} blobUrl={blobUrl} t={t} />
          )}
        </div>
      </div>
    </div>
  );
}
