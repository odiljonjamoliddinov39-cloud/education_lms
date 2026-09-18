import { useEffect, useState } from 'react';
import { downloadFile, fetchBlobUrl } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconDownload, IconFile, IconX } from './icons.jsx';

const INLINE_KINDS = new Set(['image', 'video', 'audio', 'pdf']);

// Renders whatever's already loaded into `blobUrl` for kinds the browser
// can show natively — everything else (doc/sheet/other) gets a
// download-to-view fallback instead of a broken embed.
function PreviewBody({ file, blobUrl, fl }) {
  if (file.kind === 'image') return <img className="file-preview__media" src={blobUrl} alt={file.originalName} />;
  if (file.kind === 'video') return <video className="file-preview__media" src={blobUrl} controls autoPlay />;
  if (file.kind === 'audio') return <audio className="file-preview__audio" src={blobUrl} controls autoPlay />;
  if (file.kind === 'pdf') return <iframe className="file-preview__frame" src={blobUrl} title={file.originalName} />;
  return (
    <div className="file-preview__fallback">
      <span className="material-icon" style={{ width: 40, height: 40, color: 'var(--muted)' }}><IconFile /></span>
      <div>{fl.previewUnavailable}</div>
      <div className="section__note">{fl.downloadToView}</div>
    </div>
  );
}

export default function FilePreviewModal({ file, downloadPath, onClose }) {
  const { tr } = useLanguage();
  const fl = tr.files;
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
      .catch((err) => !cancelled && setError(err.message || fl.previewError));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setBlobUrl(null);
    };
  }, [file, downloadPath]);

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!file) return null;

  return (
    <div className="file-preview__overlay" onClick={onClose}>
      <div className="file-preview__panel" onClick={(e) => e.stopPropagation()}>
        <div className="file-preview__head">
          <span className="file-preview__name">{file.originalName}</span>
          <div className="file-preview__actions">
            <button type="button" className="iconbtn" title={fl.download} onClick={() => downloadFile(downloadPath, file.originalName)}>
              <IconDownload />
            </button>
            <button type="button" className="iconbtn" title={fl.close} onClick={onClose}>
              <IconX />
            </button>
          </div>
        </div>
        <div className="file-preview__body">
          {error ? (
            <div className="file-preview__fallback">{error}</div>
          ) : INLINE_KINDS.has(file.kind) && !blobUrl ? (
            <div className="file-preview__fallback">{fl.loadingPreview}</div>
          ) : (
            <PreviewBody file={file} blobUrl={blobUrl} fl={fl} />
          )}
        </div>
      </div>
    </div>
  );
}
