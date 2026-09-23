import { lazy, Suspense, useEffect, useState } from 'react';
import { downloadFile, fetchArrayBuffer, fetchBlobUrl } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconDownload, IconFile, IconX } from './icons.jsx';

// Lazy — pdfjs-dist and mammoth are large and most previews in a given
// session are never a PDF or DOCX, so they're only fetched the moment
// one actually is opened.
const PdfViewer = lazy(() => import('./PdfViewer.jsx'));
const DocxViewer = lazy(() => import('./DocxViewer.jsx'));

const BLOB_KINDS = new Set(['image', 'video', 'audio', 'pdf']);
const ARRAY_BUFFER_KINDS = new Set(['doc']);

function PreviewBody({ file, blobUrl, arrayBuffer, t }) {
  if (file.kind === 'image') return <img className="file-preview__media" src={blobUrl} alt={file.name} />;
  if (file.kind === 'video') return <video className="file-preview__media" src={blobUrl} controls autoPlay />;
  if (file.kind === 'audio') return <audio className="file-preview__audio" src={blobUrl} controls autoPlay />;
  if (file.kind === 'pdf') {
    return <Suspense fallback={<div className="file-preview__fallback">{t('files.loadingPreview')}</div>}><PdfViewer src={blobUrl} /></Suspense>;
  }
  if (file.kind === 'doc') {
    return <Suspense fallback={<div className="file-preview__fallback">{t('files.loadingPreview')}</div>}><DocxViewer arrayBuffer={arrayBuffer} /></Suspense>;
  }
  return (
    <div className="file-preview__fallback">
      <div className="file-icon" data-kind={file.kind}><IconFile /></div>
      <div>{t('files.previewUnavailable')}</div>
      <div className="empty-state" style={{ padding: 0 }}>{t('files.downloadToView')}</div>
    </div>
  );
}

// file+downloadPath previews an uploaded file; youtube={label,embedUrl}
// previews a YouTube link material instead.
export default function FilePreviewModal({ file, downloadPath, youtube, onClose }) {
  const { t } = useLanguage();
  const [blobUrl, setBlobUrl] = useState(null);
  const [arrayBuffer, setArrayBuffer] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) return undefined;
    let cancelled = false;
    let url = null;
    setError('');
    setBlobUrl(null);
    setArrayBuffer(null);

    if (BLOB_KINDS.has(file.kind)) {
      fetchBlobUrl(downloadPath)
        .then((u) => {
          if (cancelled) { URL.revokeObjectURL(u); return; }
          url = u;
          setBlobUrl(u);
        })
        .catch((err) => !cancelled && setError(err.message || t('files.previewError')));
    } else if (ARRAY_BUFFER_KINDS.has(file.kind)) {
      fetchArrayBuffer(downloadPath)
        .then((buf) => !cancelled && setArrayBuffer(buf))
        .catch((err) => !cancelled && setError(err.message || t('files.previewError')));
    }

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, downloadPath]);

  if (!file && !youtube) return null;

  const title = file ? file.name : youtube.label;
  const stillLoading = file && ((BLOB_KINDS.has(file.kind) && !blobUrl) || (ARRAY_BUFFER_KINDS.has(file.kind) && !arrayBuffer));

  return (
    <div className="file-preview__overlay" onClick={onClose}>
      <div className="file-preview__panel" onClick={(e) => e.stopPropagation()}>
        <div className="file-preview__head">
          <span className="file-preview__name">{title}</span>
          <div className="file-preview__actions">
            {file && (
              <button type="button" className="file-btn" onClick={() => downloadFile(downloadPath, file.name)}>
                <IconDownload />
              </button>
            )}
            <button type="button" className="file-btn" onClick={onClose}>
              <IconX />
            </button>
          </div>
        </div>
        <div className="file-preview__body">
          {youtube ? (
            <iframe
              className="file-preview__frame"
              src={youtube.embedUrl}
              title={youtube.label}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : error ? (
            <div className="file-preview__fallback">{error}</div>
          ) : stillLoading ? (
            <div className="file-preview__fallback">{t('files.loadingPreview')}</div>
          ) : (
            <PreviewBody file={file} blobUrl={blobUrl} arrayBuffer={arrayBuffer} t={t} />
          )}
        </div>
      </div>
    </div>
  );
}
