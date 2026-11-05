import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import BookPins from './BookPins.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const TEXT = {
  uz: { loading: 'Kitob ochilmoqda…', error: 'Kitobni ochib bo‘lmadi.', fit: 'Ekranga sig‘dirish', zoom: 'Masshtab', page: 'Varaq', move: 'Varaqlar bo‘ylab siljitish' },
  ru: { loading: 'Книга открывается…', error: 'Не удалось открыть книгу.', fit: 'По размеру экрана', zoom: 'Масштаб', page: 'Страница', move: 'Прокрутка страниц' },
  en: { loading: 'Opening book…', error: 'Could not open the book.', fit: 'Fit to screen', zoom: 'Zoom', page: 'Page', move: 'Scroll pages' },
};

function BookPage({ pdf, number, scale, size, root, onSize }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!root) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { root, rootMargin: '500px 0px' });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [root]);
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task;
    pdf.getPage(number).then((page) => {
      if (cancelled) return;
      const natural = page.getViewport({ scale: 1 });
      onSize(number, natural.width, natural.height);
      const density = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: Math.min(scale * density, 3) });
      const node = canvas.current;
      node.width = Math.ceil(viewport.width);
      node.height = Math.ceil(viewport.height);
      task = page.render({ canvasContext: node.getContext('2d'), viewport });
      return task.promise;
    }).catch((error) => { if (error?.name !== 'RenderingCancelledException') console.error(error); });
    return () => { cancelled = true; task?.cancel(); if (canvas.current) { canvas.current.width = 0; canvas.current.height = 0; } };
  }, [pdf, number, scale, visible]);
  return <div ref={box} className="book-flow__page" data-book-page={number} style={{ width: size.width * scale, height: size.height * scale }}><canvas ref={canvas} style={{ width: '100%', height: '100%' }} /></div>;
}

export default function BookReader({ data, initialPage = 1, pinnedPages = [], onPin, onUnpin, onSend, hasPending }) {
  const { lang } = useLanguage();
  const ui = TEXT[lang] || TEXT.uz;
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState(false);
  const [sizes, setSizes] = useState({});
  const [base, setBase] = useState({ width: 595, height: 842 });
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(1);
  const [current, setCurrent] = useState(1);
  const [shown, setShown] = useState(true);
  const [metrics, setMetrics] = useState({ progress: 0, height: 0 });
  const [scrollRoot, setScrollRoot] = useState(null);
  const track = useRef(null);
  const timer = useRef(null);
  const drag = useRef(null);
  const frame = useRef(null);
  const currentRef = useRef(Math.max(1, initialPage));
  function jumpTo(pageNumber) {
    if (!pdf || !scrollRoot) return;
    const page = Math.max(1, Math.min(pdf.numPages, pageNumber));
    const node = scrollRoot.querySelector(`[data-book-page="${page}"]`);
    if (node) { currentRef.current = page; scrollRoot.scrollTop = node.offsetTop; setCurrent(page); showHandle(); }
  }
  useEffect(() => { if (pdf && scrollRoot) jumpTo(initialPage); }, [pdf, scrollRoot, initialPage]);
  const scale = fit * zoom;

  function showHandle() {
    setShown(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { if (!drag.current) setShown(false); }, 3000);
  }
  useEffect(() => () => { clearTimeout(timer.current); cancelAnimationFrame(frame.current); }, []);
  useEffect(() => {
    let cancelled = false;
    setError(false);
    const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
    task.promise.then(async (doc) => {
      const page = await doc.getPage(1);
      if (cancelled) return;
      const size = page.getViewport({ scale: 1 });
      setBase({ width: size.width, height: size.height });
      setPdf(doc);
      showHandle();
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; task.destroy(); };
  }, [data]);
  useEffect(() => {
    if (!scrollRoot) return;
    const resize = () => {
      const width = Math.max(100, scrollRoot.clientWidth - 62);
      const height = Math.max(100, scrollRoot.clientHeight - 24);
      const landscape = window.matchMedia('(orientation: landscape)').matches;
      setFit(landscape ? Math.min(width / base.width, height / base.height) : width / base.width);
      setMetrics((m) => ({ ...m, height: Math.max(0, scrollRoot.clientHeight - 16) }));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(scrollRoot);
    resize();
    return () => observer.disconnect();
  }, [scrollRoot, base]);
  useEffect(() => {
    if (!scrollRoot || !pdf) return;
    const node = scrollRoot.querySelector(`[data-book-page="${currentRef.current}"]`);
    if (node) scrollRoot.scrollTop = node.offsetTop;
    updatePosition();
  }, [scale, pdf]);

  function onSize(number, width, height) {
    setSizes((old) => old[number]?.width === width && old[number]?.height === height ? old : { ...old, [number]: { width, height } });
  }
  function updatePosition() {
    if (!scrollRoot) return;
    const max = Math.max(0, scrollRoot.scrollHeight - scrollRoot.clientHeight);
    setMetrics({ progress: max ? scrollRoot.scrollTop / max : 0, height: Math.max(0, scrollRoot.clientHeight - 16) });
    const line = scrollRoot.getBoundingClientRect().top + scrollRoot.clientHeight * .45;
    const pages = scrollRoot.querySelectorAll('[data-book-page]');
    let number = 1;
    for (const page of pages) {
      if (page.getBoundingClientRect().top > line) break;
      number = Number(page.dataset.bookPage);
    }
    currentRef.current = number;
    setCurrent(number);
  }
  function onScroll() {
    showHandle();
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(updatePosition);
  }
  const thumbHeight = 42;
  const travel = Math.max(0, metrics.height - thumbHeight);
  function beginDrag(e) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const bounds = track.current.getBoundingClientRect();
    drag.current = { offset: e.clientY - bounds.top - metrics.progress * travel };
    clearTimeout(timer.current);
    setShown(true);
  }
  function moveDrag(e) {
    if (!drag.current || !scrollRoot) return;
    const bounds = track.current.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (e.clientY - bounds.top - drag.current.offset) / Math.max(1, travel)));
    scrollRoot.scrollTop = progress * (scrollRoot.scrollHeight - scrollRoot.clientHeight);
  }
  function endDrag() { drag.current = null; showHandle(); }
  if (error) return <p role="alert">{ui.error}</p>;
  if (!pdf) return <p>{ui.loading}</p>;
  return <div className="book-flow">
    <div className="book-flow__controls">
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setZoom(1)}>{ui.fit}</button>
      <button type="button" className="iconbtn" aria-label={`${ui.zoom} −`} disabled={zoom <= .5} onClick={() => setZoom((z) => Math.max(.5, +(z - .1).toFixed(1)))}>−</button>
      <label className="book-flow__zoom"><span>{Math.round(zoom * 100)}%</span><input aria-label={ui.zoom} type="range" min="50" max="250" step="10" value={zoom * 100} onChange={(e) => setZoom(Number(e.target.value) / 100)} /></label>
      <button type="button" className="iconbtn" aria-label={`${ui.zoom} +`} disabled={zoom >= 2.5} onClick={() => setZoom((z) => Math.min(2.5, +(z + .1).toFixed(1)))}>+</button>
    </div>
    <div className="book-flow__stage">
      <div ref={setScrollRoot} className="book-flow__scroll" onScroll={onScroll}>
        <div className="book-flow__pages">{Array.from({ length: pdf.numPages }, (_, i) => <BookPage key={i + 1} number={i + 1} pdf={pdf} scale={scale} size={sizes[i + 1] || base} root={scrollRoot} onSize={onSize} />)}</div>
      </div>
      {(onPin || pinnedPages.length > 0) && <BookPins pages={pinnedPages} currentPage={current} onJump={jumpTo} onAdd={onPin} onRemove={onUnpin} onSend={onSend} pending={hasPending} />}
      <div className="book-flow__track" ref={track} data-visible={shown} onPointerEnter={showHandle}>
        <button type="button" className="book-flow__handle" aria-label={`${ui.move}: ${current} / ${pdf.numPages}`} style={{ transform: `translateY(${metrics.progress * travel}px)` }} onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); scrollRoot.scrollBy({ top: e.key === 'ArrowDown' ? scrollRoot.clientHeight : -scrollRoot.clientHeight }); showHandle(); } }}><span>{current}</span><small>/ {pdf.numPages}</small></button>
      </div>
    </div>

  </div>;
}
