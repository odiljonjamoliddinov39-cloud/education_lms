import { useEffect, useRef, useState } from 'react';
import { fetchBlobUrl } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
const BARS = Array.from({ length: 28 }, (_, i) => 8 + ((i * 11 + i * i) % 21));
const clock = n => `${Math.floor((n || 0) / 60)}:${String(Math.floor((n || 0) % 60)).padStart(2, '0')}`;
export default function TopicAudio({ item, path, onError }) {
  const { lang } = useLanguage();
  const [src, setSrc] = useState('');
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const player = useRef(null), objectUrl = useRef(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; player.current?.pause(); if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }; }, []);
  useEffect(() => { if (src) player.current?.play().catch(err => onError(err.message)); }, [src]);
  async function toggle() {
    if (busy) return;
    if (src) { if (player.current.paused) player.current.play().catch(err => onError(err.message)); else player.current.pause(); return; }
    setBusy(true);
    try { const url = await fetchBlobUrl(`${path}/${item.id}/content`); if (!alive.current) URL.revokeObjectURL(url); else { objectUrl.current = url; setSrc(url); } }
    catch (err) { if (alive.current) onError(err.message); }
    finally { if (alive.current) setBusy(false); }
  }
  const playLabel = lang === 'uz' ? 'Eshitish' : lang === 'ru' ? 'Слушать' : 'Play';
  const pauseLabel = lang === 'uz' ? 'Pauza' : lang === 'ru' ? 'Пауза' : 'Pause';
  return <div className="topic-audio"><div className="topic-audio__name" title={item.originalName}>{item.originalName}</div><div className="topic-audio__row"><button type="button" className="topic-audio__toggle" onClick={toggle} disabled={busy} aria-label={playing ? pauseLabel : playLabel}>{busy ? '…' : playing ? 'Ⅱ' : '▶'}</button><div className="topic-audio__wave"><div className="topic-audio__bars" aria-hidden="true">{BARS.map((height, i) => <span key={i} style={{ height }} data-played={duration > 0 && i / BARS.length <= time / duration} />)}</div><input type="range" min="0" max={duration || 1} step="0.1" value={time} disabled={!duration} aria-label={lang === 'uz' ? 'Audio bo‘ylab o‘tish' : lang === 'ru' ? 'Позиция аудио' : 'Audio position'} onChange={e => { player.current.currentTime = Number(e.target.value); setTime(Number(e.target.value)); }} /></div></div><small className="topic-audio__time">{clock(time)} / {clock(duration)}</small><audio ref={player} src={src || undefined} preload="metadata" onLoadedMetadata={e => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => onError(lang === 'uz' ? 'Bu audio formatini brauzer ocha olmadi.' : 'Could not play this audio format.')} /></div>;
}
