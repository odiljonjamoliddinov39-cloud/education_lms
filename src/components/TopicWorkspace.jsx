import YouTubePreview from './YouTubePlayer.jsx';
export { YouTubePreview };
import { createPortal } from 'react-dom';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, fetchBlobUrl, fetchArrayBuffer, uploadFile, downloadFile } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import { makeVideoPoster } from './videoPoster.js';
import MaterialActions from './MaterialActions.jsx';
import { useVoiceNote } from './useVoiceNote.js';
import BooksWindow from './BooksWindow.jsx';
import { IconBook } from './icons.jsx';
import TopicAudio from './TopicAudio.jsx';
import TopicReader from './TopicReader.jsx';
const PdfReader = lazy(() => import('./BookReader.jsx'));
const TEXT = {
  uz: { write: 'Yozish…', send: 'Jo‘natish', attach: 'Material qo‘shish', music: 'Musiqa', remove: 'O‘chirish', confirm: 'Materialni o‘chirmoqchimisiz?', no: 'Yo‘q', yes: 'Ha', gallery: 'Rasm/video', file: 'Fayl', edit: 'Tahrirlash', caption: 'Fayl tavsifi', text: 'Matn', save: 'Saqlash', download: 'Yuklab olish', open: 'Ochish', video: 'Videoni ochish', loading: 'Yuklanmoqda…', pdfLimit: 'PDF 200 MB dan oshmasin.', limit: 'Bitta material 50 MB dan oshmasin.', failed: 'Materialni yuklab bo‘lmadi.', pdf: 'PDF', menu: 'Material amallari' },
  ru: { write: 'Написать…', send: 'Отправить', attach: 'Добавить материал', music: 'Музыка', remove: 'Удалить', confirm: 'Удалить материал?', no: 'Нет', yes: 'Да', gallery: 'Фото/видео', file: 'Файл', edit: 'Редактировать', caption: 'Описание файла', text: 'Текст', save: 'Сохранить', download: 'Скачать', open: 'Открыть', video: 'Открыть видео', loading: 'Загрузка…', pdfLimit: 'Размер PDF не должен превышать 200 МБ.', limit: 'Размер материала не должен превышать 50 МБ.', failed: 'Не удалось загрузить материал.', pdf: 'PDF', menu: 'Действия с материалом' },
  en: { write: 'Write…', send: 'Send', attach: 'Add material', music: 'Music', remove: 'Delete', confirm: 'Delete this material?', no: 'No', yes: 'Yes', gallery: 'Image/video', file: 'File', edit: 'Edit', caption: 'File description', text: 'Text', save: 'Save', download: 'Download', open: 'Open', video: 'Open video', loading: 'Loading…', pdfLimit: 'PDF must not exceed 200 MB.', limit: 'Each material must not exceed 50 MB.', failed: 'Could not load material.', pdf: 'PDF', menu: 'Material actions' },
};
export function previewFor(raw) {
  try {
    const u = new URL(raw);
    if (!['https:', 'http:'].includes(u.protocol)) return null;
    if (/\.(png|jpe?g|gif|webp|avif)$/i.test(u.pathname)) return { type: 'image', url: u.href };
    if (/\.(mp4|webm|ogv)$/i.test(u.pathname)) return { type: 'video', url: u.href };
    let id;
    if (['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)) id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1];
    else if (u.hostname === 'youtu.be') id = u.pathname.slice(1);
    if (id && /^[\w-]{11}$/.test(id)) return { type: 'embed', id, url: `https://www.youtube-nocookie.com/embed/${id}` };
  } catch { /* Invalid links remain plain text. */ }
  return null;
}
function RichText({ text }) {
  return <>{String(text || '').split(/(https?:\/\/[^\s<>]+)/g).map((part, i) => {
    if (!/^https?:\/\//.test(part)) return <span key={i}>{part}</span>;
    const url = part.replace(/[.,;!?\)\]]+$/, '');
    const suffix = part.slice(url.length), preview = previewFor(url);
    if (preview?.type === 'embed') return <span key={i} className="topic-link-preview"><YouTubePreview preview={preview} originalUrl={url} />{suffix}</span>;
    return <span key={i} className={preview ? 'topic-link-preview' : undefined}>
      {preview?.type === 'image' && <img src={preview.url} loading="lazy" alt="" referrerPolicy="no-referrer" />}
      {preview?.type === 'video' && <video src={preview.url} controls preload="none" playsInline />}
      <a href={url} target="_blank" rel="noopener noreferrer">{url}</a>{suffix}
    </span>;
  })}</>;
}
function Media({ item, path, ui, onPdf, onError, onImage }) {
  const box = useRef(null);
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [play, setPlay] = useState(false);
  const [poster, setPoster] = useState('');
  const isImage = /^image\/(jpeg|png|gif|webp|avif)$/.test(item.mimeType || '');
  const isVideo = /^video\//.test(item.mimeType || '');
  useEffect(() => {
    if (!isImage && !isVideo) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVisible(true); observer.disconnect(); } }, { rootMargin: '150px' });
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, [isImage, isVideo]);
  useEffect(() => {
    if (!(isImage && visible) && !(isVideo && (play || (visible && !item.hasPoster)))) return;
    let cancelled = false, localUrl;
    setLoading(true);
    fetchBlobUrl(`${path}/${item.id}/content`).then(value => { localUrl = value; if (cancelled) URL.revokeObjectURL(value); else setUrl(value); }).catch(err => { if (!cancelled) onError(err.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; if (localUrl) URL.revokeObjectURL(localUrl); };
  }, [path, item.id, isImage, isVideo, visible, play, item.hasPoster]);
  useEffect(() => {
    if (!isVideo || !visible || !item.hasPoster) return;
    let cancelled = false, localUrl;
    fetchBlobUrl(`${path}/${item.id}/poster`).then(value => { localUrl = value; if (cancelled) URL.revokeObjectURL(value); else setPoster(value); }).catch(() => {});
    return () => { cancelled = true; if (localUrl) URL.revokeObjectURL(localUrl); };
  }, [isVideo, visible, item.hasPoster, item.id, path]);
  function fitMedia(width, height) {
    if (!width || !height || !box.current) return;
    const scale = Math.min(1, 260 / width, 180 / height);
    const card = box.current.closest('.topic-material');
    card?.style.setProperty('--material-width', `${Math.round(width * scale)}px`);
    card?.style.setProperty('--material-ratio', `${width} / ${height}`);
  }
  return <div ref={box} className="topic-material__media">
    {isImage ? (url ? <img src={url} alt={item.originalName} role="button" tabIndex={0} onClick={() => onImage({ src: url, name: item.originalName })} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onImage({ src: url, name: item.originalName }); } }} onLoad={e => fitMedia(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} /> : <div className="topic-media-placeholder">{loading ? ui.loading : item.originalName}</div>) : isVideo ? <div className="topic-video-cover">{play && url ? <video src={url} poster={poster || undefined} controls autoPlay playsInline preload="metadata" onLoadedMetadata={e => fitMedia(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} /> : <>{poster ? <img src={poster} alt={item.originalName} onLoad={e => fitMedia(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} /> : url ? <video src={`${url}#t=0.1`} muted playsInline preload="metadata" onLoadedMetadata={e => fitMedia(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} /> : <div className="topic-video-cover__placeholder" />}<button type="button" className="topic-video-cover__play" onClick={() => setPlay(true)} disabled={loading && play} aria-label={ui.video}>{loading && play ? '…' : '▶'}</button></>}</div> : <button type="button" className="topic-file-open" onClick={() => { if (item.kind === 'pdf') onPdf(item); else downloadFile(`${path}/${item.id}/content`, item.originalName).catch(err => onError(err.message)); }}><span>{item.kind === 'pdf' ? 'PDF' : '↧'}</span><span>{item.originalName}<small>{(item.size / 1024 / 1024).toFixed(1)} MB · {item.kind === 'pdf' ? ui.open : ui.download}</small></span></button>}
  </div>;
}
export default function TopicWorkspace({ plan, topic, previous, next, onNavigate, headerTarget, ui: readerUi }) {
  const { lang } = useLanguage();
  const ui = TEXT[lang] || TEXT.uz;
  const path = `/plan-collections/${plan.id}/topics/${topic.id}/materials`;
  const { items, error, refresh } = useApiList(path);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [issue, setIssue] = useState('');
  const [attach, setAttach] = useState(false);
  const [menu, setMenu] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [initialBookmark, setInitialBookmark] = useState(null);
  const draftBeforeEdit = useRef('');
  const textInput = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const imageClose = useRef(null);
  useEffect(() => {
    if (!lightbox) return;
    const previousFocus = document.activeElement;
    imageClose.current?.focus();
    const close = e => { if (e.key === 'Escape') setLightbox(null); if (e.key === 'Tab') { e.preventDefault(); imageClose.current?.focus(); } };
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('keydown', close); previousFocus?.focus?.(); };
  }, [lightbox]);
  const gallery = useRef(null), fileInput = useRef(null), musicInput = useRef(null);
  const voice = useVoiceNote({
    onReady: file => upload({ target: { files: [file], value: '' } }),
    onError: error => {
      const name = error?.name;
      const uz = { NotAllowedError: 'Mikrofon ruxsati berilmadi. Brauzer mikrofon ruxsatini yoqing. Yuklangan HTML buni cheklasa, HTTPS saytda ochish kerak.', NotFoundError: 'Mikrofon topilmadi.', NotReadableError: 'Mikrofonni boshqa dastur ishlatayotgan bo‘lishi mumkin.', SecurityError: 'Bu ochilish muhitida mikrofon bloklangan. HTTPS sayt kerak.' };
      setIssue(lang === 'uz' && uz[name] ? uz[name] : error?.message || String(error));
    },
    unavailable: lang === 'uz' ? 'Ovoz yozish uchun mikrofon ruxsati va uni qo‘llaydigan brauzer kerak. Yuklangan faylda ishlamasa, HTTPS saytda tekshiriladi.' : lang === 'ru' ? 'Для записи нужен доступ к микрофону и поддерживаемый браузер. Используйте HTTPS-сайт.' : 'Recording requires microphone access and a supported browser. Use the HTTPS site.',
  });
  const micLabel = lang === 'uz' ? 'Ovoz yozish' : lang === 'ru' ? 'Записать голос' : 'Record voice';
  useEffect(() => { const timer = setInterval(refresh, 30000); return () => clearInterval(timer); }, [refresh]);
  useEffect(() => {
    if (!menu && !attach) return;
    const outside = e => { if (!e.target.closest('.topic-material__menu, .topic-material__more, .topic-compose__attach')) { setMenu(null); setAttach(false); } };
    const key = e => { if (e.key === 'Escape') { setMenu(null); setAttach(false); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [menu, attach]);
  async function send(e) {
    e.preventDefault(); if (voice.recording) { voice.send(); return; } if (voice.requesting) return; if (((!editing || editing.type === 'text') && !text.trim()) || busy) return;
    setBusy(true); setIssue('');
    try {
      if (editing) {
        await api(`${path}/${editing.id}`, { method: 'PATCH', body: editing.type === 'text' ? { text } : { caption: text } });
        setEditing(null); setText(draftBeforeEdit.current);
      } else { await api(path, { method: 'POST', body: { text: text.trim() } }); setText(''); }
      await refresh();
    } catch (err) { setIssue(err.message); }
    finally { setBusy(false); }
  }

  async function upload(e) {
    const files = [...(e.target.files || [])]; e.target.value = ''; setAttach(false);
    if (!files.length || busy) return;
    setBusy(true); setIssue('');
    try {
      for (let selected of files) {
        const audioMime = ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac' })[selected.name.split('.').pop().toLowerCase()];
        if (audioMime && !selected.type.startsWith('audio/')) selected = new File([selected], selected.name, { type: audioMime, lastModified: selected.lastModified });
        // Some Android document providers omit the MIME type for PDFs.
        const file = /\.pdf$/i.test(selected.name) && selected.type !== 'application/pdf'
          ? new File([selected], selected.name, { type: 'application/pdf', lastModified: selected.lastModified }) : selected;
        if (file.size > (file.type === 'application/pdf' ? 200 : 50) * 1024 * 1024) throw new Error(file.type === 'application/pdf' ? ui.pdfLimit : ui.limit);
        setProgress(0); const { item } = await uploadFile(`${path}/upload`, file, { onProgress: setProgress });
        if (file.type.startsWith('video/')) {
          const poster = await makeVideoPoster(file);
          if (poster) await uploadFile(`${path}/${item.id}/poster`, new File([poster], 'cover.jpg', { type: 'image/jpeg' }));
        }
      }
    } catch (err) { setIssue(err.message || ui.failed); }
    finally { await refresh(); setBusy(false); setProgress(0); }
  }
  async function removeMaterial() {
    if (busy || !deleting) return; setBusy(true); setIssue('');
    try {
      await api(`${path}/${deleting.id}`, { method: 'DELETE' });
      if (editing?.id === deleting.id) { setEditing(null); setText(draftBeforeEdit.current); }
      setDeleting(null); await refresh();
    } catch (err) { setIssue(err.message); }
    finally { setBusy(false); }
  }
  async function openPdf(item) {
    setIssue(''); setPdf({ name: item.originalName });
    try { const data = await fetchArrayBuffer(`${path}/${item.id}/content`); setPdf({ name: item.originalName, data }); }
    catch (err) { setPdf(null); setIssue(err.message); }
  }
  const editingLabel = editing?.type === 'text' ? ({ uz: 'Matnni tahrirlash', ru: 'Редактирование текста', en: 'Editing text' })[lang] || 'Matnni tahrirlash' : editing ? (lang === 'ru' ? (/^image\//.test(editing.mimeType) ? 'Редактирование изображения' : /^video\//.test(editing.mimeType) ? 'Редактирование видео' : 'Редактирование файла') : lang === 'en' ? (/^image\//.test(editing.mimeType) ? 'Editing image' : /^video\//.test(editing.mimeType) ? 'Editing video' : 'Editing file') : (/^image\//.test(editing.mimeType) ? 'Rasmni tahrirlash' : /^video\//.test(editing.mimeType) ? 'Videoni tahrirlash' : 'Faylni tahrirlash')) : '';
  const booksLabel = ({ uz: 'Kitoblar', ru: 'Книги', en: 'Books' })[lang] || 'Kitoblar';
  const pageLabel = ({ uz: 'Bet', ru: 'Страница', en: 'Page' })[lang] || 'Bet';
  const toolbar = <button type="button" className="topic-reader__books" title={booksLabel} aria-label={booksLabel} onClick={() => { setInitialBookmark(null); setShowLibrary(true); }}><IconBook /></button>;
  async function pinBook(book, pages, clientRequestId) {
    await api(path, { method: 'POST', body: { type: 'book-pages', bookId: book.id, pages, clientRequestId } });
    await refresh();
  }
  async function unpinBook(bookmark) {
    await api(`${path}/${bookmark.id}`, { method: 'DELETE' }); await refresh();
  }
  const composer = plan.canManage && <form className="topic-compose" onSubmit={send}>
    {editing && <div className="topic-compose__editing"><span>{editingLabel}</span><button type="button" disabled={busy} aria-label="✕" onClick={() => { setEditing(null); setText(draftBeforeEdit.current); }}>✕</button></div>}
    <div className="topic-compose__attach"><button type="button" className="topic-compose__plus" aria-label={ui.attach} aria-expanded={attach} disabled={busy || Boolean(editing) || voice.recording || voice.requesting} onClick={() => setAttach(!attach)}><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>{attach && <div className="topic-compose__choices"><button type="button" onClick={() => gallery.current?.click()}>{ui.gallery}</button><button type="button" onClick={() => musicInput.current?.click()}>{ui.music}</button><button type="button" onClick={() => fileInput.current?.click()}>{ui.file}</button></div>}</div>
    <input ref={musicInput} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" multiple hidden onChange={upload} /><input ref={gallery} type="file" accept="image/*,video/*" multiple hidden onChange={upload} /><input ref={fileInput} type="file" accept="application/*,text/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,.7z" multiple hidden onChange={upload} />
    {voice.recording ? <div className="topic-compose__recording" aria-label={micLabel}><button type="button" className="topic-compose__voice-cancel" onClick={voice.cancel} aria-label={lang === 'uz' ? 'Bekor qilish' : 'Cancel'}>×</button><span className="topic-compose__record-dot" /><span className="topic-compose__voice-time">{Math.floor(voice.seconds / 60)}:{String(voice.seconds % 60).padStart(2, '0')}</span><span className="topic-compose__live-wave" aria-hidden="true">{voice.levels.map((level, i) => <i key={i} style={{ height: `${3 + level * 25}px` }} />)}</span></div> : <textarea ref={textInput} disabled={voice.requesting} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} rows={1} maxLength={10000} value={text} onChange={e => setText(e.target.value)} placeholder={ui.write} aria-label={ui.write} />}
    <button type={voice.recording || text.trim() || editing ? 'submit' : 'button'} className="topic-compose__send" disabled={busy || voice.requesting || (editing?.type === 'text' && !text.trim())} aria-label={voice.recording || text.trim() || editing ? ui.send : micLabel} onClick={voice.recording || text.trim() || editing ? undefined : () => { setIssue(''); voice.start(); }}>{voice.requesting ? '…' : voice.recording || text.trim() || editing ? '➤' : <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" /></svg>}</button>
    {busy && <small className="topic-compose__progress">{ui.loading} {progress ? `${progress}%` : ''}</small>}
  </form>;
  return <>{headerTarget && createPortal(toolbar, headerTarget)}<TopicReader topic={topic} previous={previous} next={next} onNavigate={onNavigate} ui={readerUi} composer={composer} toolbar={headerTarget ? null : toolbar}>
    {(issue || error) && <p role="alert" className="login__error">{issue || error}</p>}
    {items.map(item => <article className={`topic-material${item.type === 'text' ? ` topic-text-card${/https?:\/\//.test(item.text || '') ? ' topic-text-card--link' : ''}` : ''}`} key={item.id}>
      {item.type === 'text' ? <RichText text={item.text} /> : (item.type === 'book-page' || item.type === 'book-pages') ? <button type="button" className="topic-book-page" onClick={() => { setInitialBookmark(item); setShowLibrary(true); }}><IconBook /><span>{item.bookName}<small>{pageLabel}: {(item.pages || [item.page]).join(', ')}</small></span></button> : item.kind === 'audio' || /^audio\//.test(item.mimeType || '') ? <TopicAudio item={item} path={path} onError={setIssue} /> : 
      <Media item={item} path={path} ui={ui} onPdf={openPdf} onError={setIssue} onImage={setLightbox} />}
      {item.caption && <div className="topic-material__caption"><RichText text={item.caption} /></div>}
      {plan.canManage && <MaterialActions open={menu === item.id} onToggle={() => setMenu(menu === item.id ? null : item.id)} ui={ui} onEdit={() => { if (!editing) draftBeforeEdit.current = text; setEditing(item); setText(item.type === 'text' ? item.text : item.caption || ''); setIssue(''); setMenu(null); setAttach(false); textInput.current?.focus(); }} onDelete={() => { setMenu(null); setIssue(''); setDeleting(item); }} />}

    </article>)}
  </TopicReader>

  {showLibrary && <BooksWindow draftKey={`${plan.id}.${topic.id}`} visible onClose={() => setShowLibrary(false)} bookmarks={items} initialBookmark={initialBookmark} onBookmark={plan.canManage ? pinBook : undefined} onRemoveBookmark={plan.canManage ? unpinBook : undefined} />}
  {deleting && <Modal title={ui.confirm} onClose={() => { if (!busy) setDeleting(null); }}><div className="plan-topic-confirm"><p>{deleting.originalName || deleting.text || deleting.bookName}</p>{issue && <p role="alert">{issue}</p>}<div className="books-confirm__actions"><button className="books-confirm__no" autoFocus disabled={busy} onClick={() => setDeleting(null)}>{ui.no}</button><button className="books-confirm__yes" disabled={busy} onClick={removeMaterial}>{ui.yes}</button></div></div></Modal>}
  {lightbox && <div className="topic-image-lightbox" role="dialog" aria-modal="true" aria-label={lightbox.name} onClick={() => setLightbox(null)}><button ref={imageClose} type="button" className="topic-image-lightbox__close" aria-label={lang === 'uz' ? 'Yopish' : lang === 'ru' ? 'Закрыть' : 'Close'} onClick={() => setLightbox(null)}>×</button><img src={lightbox.src} alt={lightbox.name} onClick={e => e.stopPropagation()} /></div>}
  {pdf && <Modal wide title={pdf.name} onClose={() => setPdf(null)}><div className="topic-pdf">{pdf.data ? <Suspense fallback={<p>{ui.loading}</p>}><PdfReader data={pdf.data} /></Suspense> : <p>{ui.loading}</p>}</div></Modal>}
  </>;
}
