import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useLanguage } from '../i18n/LanguageContext.jsx';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// Renders one page at a time to a canvas via pdf.js rather than relying on
// the browser's own PDF plugin (an <iframe> to the raw file) — that plugin
// doesn't exist at all inside most in-app WebViews (notably Telegram's
// Mini App browser on mobile), so it silently showed nothing there before.
export default function PdfViewer({ src, data }) {
  const { tr } = useLanguage();
  const fl = tr.files;
  const canvasRef = useRef(null);
  const pdfRef = useRef(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const loadingTask = pdfjsLib.getDocument(data ? { data: new Uint8Array(data.slice(0)) } : { url: src });
    loadingTask.promise
      .then((pdf) => {
        if (cancelled) return;
        pdfRef.current = pdf;
        setNumPages(pdf.numPages);
        setPageNum(1);
        setLoading(false);
      })
      .catch((err) => { console.error('PDF load failed:', err); return !cancelled && (setError(fl.previewError), setLoading(false)); });
    return () => {
      cancelled = true;
      loadingTask.destroy?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, data]);

  useEffect(() => {
    if (!pdfRef.current || !canvasRef.current || loading) return undefined;
    let cancelled = false;
    let renderTask = null;
    pdfRef.current.getPage(pageNum).then((page) => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const containerWidth = canvas.parentElement.clientWidth || 600;
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2.2, containerWidth / baseViewport.width);
      const viewport = page.getViewport({ scale });
      const ctx = canvas.getContext('2d');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      renderTask = page.render({ canvasContext: ctx, viewport });
      return renderTask.promise;
    }).catch((err) => console.error('PDF page render failed:', err));
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pageNum, loading]);

  if (error) return <div className="file-preview__fallback">{error}</div>;

  return (
    <div className="pdf-viewer">
      {loading && <div className="file-preview__fallback">{fl.loadingPreview}</div>}
      <div className="pdf-viewer__canvas-wrap" data-hidden={loading}>
        <canvas ref={canvasRef} />
      </div>
      {numPages > 1 && (
        <div className="pdf-viewer__nav">
          <button type="button" className="btn btn--ghost btn--sm" disabled={pageNum <= 1} onClick={() => setPageNum((p) => p - 1)}>‹</button>
          <span className="mono section__note">{fl.pageOf(pageNum, numPages)}</span>
          <button type="button" className="btn btn--ghost btn--sm" disabled={pageNum >= numPages} onClick={() => setPageNum((p) => p + 1)}>›</button>
        </div>
      )}
    </div>
  );
}
