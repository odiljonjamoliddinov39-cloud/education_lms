import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../i18n/LanguageContext.jsx';
let apiPromise;
export function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const timer = setTimeout(() => { apiPromise = null; reject(new Error('YouTube player could not load')); }, 15000);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); previous?.(); resolve(window.YT); };
    let script = document.querySelector('script[data-topic-youtube-api]');
    if (!script) { script = document.createElement('script'); script.src = 'https://www.youtube.com/iframe_api'; script.async = true; script.dataset.topicYoutubeApi = 'true'; document.head.appendChild(script); }
    script.onerror = () => { clearTimeout(timer); script.remove(); apiPromise = null; reject(new Error('YouTube player could not load')); };
  });
  return apiPromise;
}
const TEXT = {
  uz: { title:'Video', close:'Yopish', open:'Videoni shu yerda ko‘rish', loading:'Video ochilmoqda…', play:'Ijro', pause:'Pauza', back:'10 soniya orqaga', forward:'10 soniya oldinga', mute:'Ovozni o‘chirish', sound:'Ovozni yoqish', speed:'Tezlik', local:'Yuklangan HTMLda YouTube manba tekshiruvini rad etishi mumkin. Videoni HTTPS namunada tekshiring.', denied:'Video egasi boshqa saytda ijroni cheklagan yoki video mavjud emas.', referrer:'YouTube sayt manbasini tasdiqlay olmadi (153). HTTPS sahifada oching; saytning Referrer sozlamasi ham tekshirilishi kerak.', error:'Videoni ochib bo‘lmadi. Internet yoki video ruxsatini tekshiring.' },
  ru: { title:'Видео', close:'Закрыть', open:'Смотреть здесь', loading:'Открываем видео…', play:'Воспроизвести', pause:'Пауза', back:'Назад на 10 секунд', forward:'Вперёд на 10 секунд', mute:'Выключить звук', sound:'Включить звук', speed:'Скорость', local:'В локальном HTML YouTube может заблокировать воспроизведение. Откройте HTTPS-версию.', denied:'Владелец ограничил встраивание или видео недоступно.', referrer:'YouTube не подтвердил источник страницы (153). Откройте HTTPS-версию и проверьте Referrer.', error:'Не удалось открыть видео. Проверьте соединение и доступность видео.' },
  en: { title:'Video', close:'Close', open:'Watch here', loading:'Opening video…', play:'Play', pause:'Pause', back:'Back 10 seconds', forward:'Forward 10 seconds', mute:'Mute', sound:'Unmute', speed:'Speed', local:'YouTube may block playback in a downloaded HTML file. Test the HTTPS version.', denied:'The owner disabled embedding or this video is unavailable.', referrer:'YouTube could not identify this page (153). Use HTTPS and check the Referrer policy.', error:'Could not open this video. Check your connection and video access.' },
};
function VideoDialog({ preview, onClose, ui, lang }) {
  const host = useRef(null), player = useRef(null), closeButton = useRef(null), panel = useRef(null);
  const [ready, setReady] = useState(false), [playing, setPlaying] = useState(false), [muted, setMuted] = useState(false), [speed, setSpeed] = useState(1), [error, setError] = useState('');
  const local = !['http:', 'https:'].includes(window.location.protocol);
  useEffect(() => {
    let cancelled = false;
    const focus = document.activeElement; closeButton.current?.focus();
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key === 'Tab') {
        const nodes = [...panel.current.querySelectorAll('button:not(:disabled),select,iframe')];
        if (!nodes.length) return;
        if (e.shiftKey && document.activeElement === nodes[0]) { e.preventDefault(); nodes[nodes.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === nodes[nodes.length - 1]) { e.preventDefault(); nodes[0].focus(); }
      }
    };
    document.addEventListener('keydown', key);
    loadYouTubeApi().then(YT => {
      if (cancelled || !host.current) return;
      // The API replaces its node: create a disposable child so React keeps
      // ownership of the stable wrapper when the dialog is closed.
      const target = document.createElement('div'); host.current.appendChild(target);
      player.current = new YT.Player(target, {
        host: 'https://www.youtube-nocookie.com', width:'100%', height:'100%', videoId: preview.id,
        playerVars: { autoplay:1, controls:1, playsinline:1, fs:1, rel:0, hl:lang, origin:local ? undefined : window.location.origin },
        events: {
          onReady: e => { if (cancelled) return; e.target.getIframe().setAttribute('referrerpolicy','strict-origin-when-cross-origin'); e.target.getIframe().setAttribute('allow','autoplay; encrypted-media; fullscreen; picture-in-picture'); setReady(true); e.target.playVideo(); },
          onStateChange: e => { if (!cancelled) setPlaying(e.data === 1); },
          onPlaybackRateChange: e => { if (!cancelled) setSpeed(e.data); },
          onError: e => { if (!cancelled) setError(e.data === 153 ? ui.referrer : [100,101,150].includes(e.data) ? ui.denied : ui.error); },
        },
      });
    }).catch(() => { if (!cancelled) setError(ui.error); });
    return () => { cancelled = true; player.current?.destroy(); player.current = null; document.removeEventListener('keydown', key); focus?.focus?.(); };
  }, [preview.id]);
  function seek(delta) { const p=player.current; if (p && ready) p.seekTo(Math.max(0,Math.min(p.getDuration() || Infinity,p.getCurrentTime()+delta)),true); }
  return createPortal(<div className="topic-video-dialog" onClick={onClose}><section ref={panel} className="topic-video-dialog__panel" role="dialog" aria-modal="true" aria-label="YouTube video" onClick={e=>e.stopPropagation()}><header><strong>YouTube · {ui.title}</strong><button ref={closeButton} type="button" className="iconbtn" onClick={onClose} aria-label={ui.close}>×</button></header><div className="topic-video-dialog__screen"><div ref={host} className="topic-video-dialog__host" />{!ready && !error && <p className="topic-video-dialog__loading">{ui.loading}</p>}</div>{(local || error) && <p role={error?'alert':undefined} className="topic-video-dialog__notice">{error || ui.local}</p>}<div className="topic-video-dialog__controls"><button type="button" disabled={!ready || Boolean(error)} onClick={()=>seek(-10)} aria-label={ui.back}>↶ 10</button><button type="button" disabled={!ready || Boolean(error)} onClick={()=>playing?player.current.pauseVideo():player.current.playVideo()}>{playing?ui.pause:ui.play}</button><button type="button" disabled={!ready || Boolean(error)} onClick={()=>seek(10)} aria-label={ui.forward}>10 ↷</button><button type="button" disabled={!ready || Boolean(error)} onClick={()=>{if(muted)player.current.unMute();else player.current.mute();setMuted(!muted);}}>{muted?ui.sound:ui.mute}</button><label>{ui.speed}<select value={speed} disabled={!ready || Boolean(error)} onChange={e=>player.current.setPlaybackRate(Number(e.target.value))}>{[.5,.75,1,1.25,1.5,1.75,2].map(rate=><option key={rate} value={rate}>{rate}×</option>)}</select></label></div></section></div>, document.body);
}
export default function YouTubePreview({ preview, originalUrl }) {
  const {lang}=useLanguage(); const ui=TEXT[lang]||TEXT.uz; const [open,setOpen]=useState(false);
  return <><button type="button" className="topic-youtube-cover" aria-label={ui.open} onClick={()=>setOpen(true)}><img src={`https://i.ytimg.com/vi/${preview.id}/hqdefault.jpg`} alt="YouTube" loading="lazy" /><span className="topic-youtube-cover__play">▶</span></button><a href={originalUrl || `https://www.youtube.com/watch?v=${preview.id}`} onClick={e=>{e.preventDefault();setOpen(true);}}>{originalUrl || `https://www.youtube.com/watch?v=${preview.id}`}</a>{open&&<VideoDialog preview={preview} onClose={()=>setOpen(false)} ui={ui} lang={lang}/>}</>;
}
