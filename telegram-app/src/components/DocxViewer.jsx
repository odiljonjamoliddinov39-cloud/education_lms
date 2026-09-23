import { useEffect, useState } from 'react';
import mammoth from 'mammoth';
import { useLanguage } from '../i18n/LanguageContext.jsx';

// mammoth converts the .docx's own XML into plain semantic HTML (headings,
// bold/italic, lists, tables, embedded images as data URIs) — not a
// pixel-accurate Word render, but reads correctly, which is what a preview
// needs. Scoped under .docx-viewer in styles.css so its own <h1>/<p>/etc
// never leak into the rest of the app.
export default function DocxViewer({ arrayBuffer }) {
  const { tr } = useLanguage();
  const fl = tr.files;
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    mammoth.convertToHtml({ arrayBuffer })
      .then((result) => {
        if (cancelled) return;
        setHtml(result.value);
        setLoading(false);
      })
      .catch(() => !cancelled && (setError(fl.previewError), setLoading(false)));
    return () => {
      cancelled = true;
    };
  }, [arrayBuffer]);

  if (loading) return <div className="file-preview__fallback">{fl.loadingPreview}</div>;
  if (error) return <div className="file-preview__fallback">{error}</div>;

  return <div className="docx-viewer" dangerouslySetInnerHTML={{ __html: html }} />;
}
