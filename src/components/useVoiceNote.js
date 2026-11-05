import { useEffect, useRef, useState } from 'react';

export function useVoiceNote({ onReady, onError, unavailable }) {
  const [recording, setRecording] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState(Array(24).fill(0));
  const resources = useRef(null), alive = useRef(true), starting = useRef(false);
  const callbacks = useRef({ onReady, onError }); callbacks.current = { onReady, onError };
  function cleanup(r) {
    if (!r) return;
    cancelAnimationFrame(r.frame); clearInterval(r.timer);
    r.stream?.getTracks().forEach(t => t.stop());
    r.context?.close().catch(() => {});
  }
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; const r = resources.current; if (r) { r.discard = true; if (r.recorder.state !== 'inactive') r.recorder.stop(); cleanup(r); } };
  }, []);
  async function start() {
    if (starting.current || resources.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { callbacks.current.onError(unavailable); return; }
    starting.current = true; setRequesting(true);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const r = { recorder, stream, chunks: [], bytes: 0, discard: false, frame: null, timer: null, context: null };
      resources.current = r;
      recorder.ondataavailable = e => {
        if (e.data.size) { r.chunks.push(e.data); r.bytes += e.data.size; }
        if (r.bytes > 49 * 1024 * 1024 && recorder.state === 'recording') recorder.stop();
      };
      recorder.onerror = e => { r.discard = true; callbacks.current.onError(e.error?.message || unavailable); if (recorder.state !== 'inactive') recorder.stop(); else { cleanup(r); resources.current = null; setRecording(false); } };
      recorder.onstop = async () => {
        cleanup(r); resources.current = null;
        if (!alive.current) return;
        setRecording(false); setLevels(Array(24).fill(0));
        if (r.discard || !r.chunks.length) return;
        const type = (recorder.mimeType || mime || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(r.chunks, { type });
        if (blob.size) await callbacks.current.onReady(new File([blob], `Ovoz-${Date.now()}.${ext}`, { type }));
      };
      recorder.start(250); setRequesting(false); setRecording(true); setSeconds(0);
      const begun = Date.now();
      r.timer = setInterval(() => {
        const elapsed = Math.floor((Date.now() - begun) / 1000); setSeconds(elapsed);
        if (elapsed >= 600 && recorder.state === 'recording') recorder.stop();
      }, 500);
      const Context = window.AudioContext || window.webkitAudioContext;
      if (Context) {
        try {
          r.context = new Context(); await r.context.resume();
          if (recorder.state !== 'recording') return;
          const analyser = r.context.createAnalyser(); analyser.fftSize = 1024;
          r.context.createMediaStreamSource(stream).connect(analyser);
          const buffer = new Uint8Array(analyser.fftSize);
          const sample = () => {
            if (!alive.current || recorder.state !== 'recording') return;
            analyser.getByteTimeDomainData(buffer);
            const bars = Array.from({ length: 24 }, (_, i) => {
              const start = Math.floor(i * buffer.length / 24), end = Math.floor((i + 1) * buffer.length / 24);
              let power = 0; for (let j = start; j < end; j++) power += ((buffer[j] - 128) / 128) ** 2;
              return Math.min(1, Math.sqrt(power / (end - start)) * 4);
            });
            setLevels(bars); r.frame = requestAnimationFrame(sample);
          };
          sample();
        } catch { /* Recording still works when metering is unavailable. */ }
      }
    } catch (err) {
      cleanup(resources.current); resources.current = null;
      stream?.getTracks().forEach(t => t.stop());
      if (alive.current) setRecording(false);
      if (alive.current) callbacks.current.onError(err);
    } finally { starting.current = false; if (alive.current) setRequesting(false); }
  }
  function stop(discard) {
    const r = resources.current; if (!r) return;
    r.discard = discard;
    if (r.recorder.state !== 'inactive') r.recorder.stop();
  }
  return { recording, requesting, seconds, levels, start, send: () => stop(false), cancel: () => stop(true) };
}
