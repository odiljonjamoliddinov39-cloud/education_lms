import { lazy, Suspense, useEffect, useState } from 'react';
import { downloadFile, fetchArrayBuffer, fetchBlobUrl } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconDownload, IconFile, IconX } from './icons.jsx';

// Lazy — pdfjs-dist and mammoth are large (a combined ~1MB+) and most
// people previewing a file never open a PDF or DOCX in a given session,
// so they're only fetched the moment one actually is.
const PdfViewer = lazy(() => import('./PdfViewer.jsx'));
const DocxViewer = lazy(() => import('./DocxViewer.jsx'));

const BLOB_KINDS = new Set(['image', 'video', 'audio', 'pdf']);
const ARRAY_BUFFER_KINDS = new Set(['doc']);

// Renders whatever's already loaded for kinds this app can show inline —
// everything else (xlsx/other) gets a download-to-view fallback instead
// of a broken embed.
function PreviewBody({ file, blobUrl, arrayBuffer, fl }) {
  if (file.kind === 'image') return <img className="file-preview__media" src={blobUrl} alt={file.originalName} />;
  if (file.kind === 'video') return <video className="file-preview__media" src={blobUrl} controls autoPlay />;
  if (file.kind === 'audio') return <audio className="file-preview__audio" src={blobUrl} controls autoPlay />;
  if (file.kind === 'pdf') return <Suspense fallback={<div className="file-preview__fallback">{fl.loadingPreview}</div>}><PdfViewer src={blobUrl} /></Suspense>;
  if (file.kind === 'doc') return <Suspense fallback={<div className="file-preview__fallback">{fl.loadingPreview}</div>}><DocxViewer arrayBuffer={arrayBuffer} /></Suspense>;
  return (
    <div className="file-preview__fallback">
      <span className="material-icon" style={{ width: 40, height: 40, color: 'var(--muted)' }}><IconFile /></span>
      <div>{fl.previewUnavailable}</div>
      <div className="section__note">{fl.downloadToView}</div>
    </div>
  );
}

// file+downloadPath previews an uploaded file; youtube={label,embedUrl}
// previews a YouTube link material instead — mutually exclusive, the
// caller picks one based on what was clicked.
export default function FilePreviewModal({ file, downloadPath, youtube, onClose }) {
  const { tr } = useLanguage();
  const fl = tr.files;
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
        .catch((err) => !cancelled && setError(err.message || fl.previewError));
    } else if (ARRAY_BUFFER_KINDS.has(file.kind)) {
      fetchArrayBuffer(downloadPath)
        .then((buf) => !cancelled && setArrayBuffer(buf))
        .catch((err) => !cancelled && setError(err.message || fl.previewError));
    }

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, downloadPath]);

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!file && !youtube) return null;

  const title = file ? file.originalName : youtube.label;
  const stillLoading = file && ((BLOB_KINDS.has(file.kind) && !blobUrl) || (ARRAY_BUFFER_KINDS.has(file.kind) && !arrayBuffer));

  return (
    <div className="file-preview__overlay" onClick={onClose}>
      <div className="file-preview__panel" onClick={(e) => e.stopPropagation()}>
        <div className="file-preview__head">
          <span className="file-preview__name">{title}</span>
          <div className="file-preview__actions">
            {file && (
              <button type="button" className="iconbtn" title={fl.download} onClick={() => downloadFile(downloadPath, file.originalName)}>
                <IconDownload />
              </button>
            )}
            <button type="button" className="iconbtn" title={fl.close} onClick={onClose}>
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
            <div className="file-preview__fallback">{fl.loadingPreview}</div>
          ) : (
            <PreviewBody file={file} blobUrl={blobUrl} arrayBuffer={arrayBuffer} fl={fl} />
          )}
        </div>
      </div>
    </div>
  );
}
