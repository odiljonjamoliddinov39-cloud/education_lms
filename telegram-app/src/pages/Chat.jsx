import { useEffect, useRef, useState } from 'react';
import { api, ApiError, downloadFile, fetchBlobUrl, uploadFile } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import FilePreviewModal from '../components/FilePreviewModal.jsx';

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function VoiceBubble({ message, t }) {
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function play() {
    if (url || loading) return;
    setLoading(true);
    try {
      setUrl(await fetchBlobUrl(`/telegram/conversation/messages/${message.id}/file`));
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (url) return <audio className="chat-audio" controls autoPlay src={url} />;
  return (
    <button type="button" className="chat-file-btn" onClick={play} disabled={loading}>
      ▶ {loading ? '…' : t('chat.voiceMessage')}
    </button>
  );
}

function FileBubble({ message }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const downloadPath = `/telegram/conversation/messages/${message.id}/file`;
  // FilePreviewModal expects .name (matching the shape lessons/homework
  // materials already come in as) — the chat file object still carries
  // the raw upload shape (.originalName), so adapt it here.
  const previewFile = { ...message.file, name: message.file.originalName };

  async function onDownload(e) {
    e.stopPropagation();
    setBusy(true);
    try {
      await downloadFile(downloadPath, message.file.originalName);
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="chat-file-btn" role="button" tabIndex={0} onClick={() => setPreview(true)} onKeyDown={(e) => e.key === 'Enter' && setPreview(true)}>
        {message.file.originalName}
        <span className="chat-file-btn__size">{formatSize(message.file.size)}</span>
        <button type="button" className="chat-file-btn__dl" onClick={onDownload} disabled={busy}>⬇</button>
      </div>
      {preview && (
        <FilePreviewModal file={previewFile} downloadPath={downloadPath} onClose={() => setPreview(false)} />
      )}
    </>
  );
}

function Bubble({ message, mine, t }) {
  return (
    <div className={`chat-bubble${mine ? ' chat-bubble--mine' : ''}`}>
      {!mine && <div className="chat-bubble__sender">{message.senderName}</div>}
      {message.kind === 'text' && <div className="chat-bubble__text">{message.text}</div>}
      {message.kind === 'voice' && <VoiceBubble message={message} t={t} />}
      {message.kind === 'file' && <FileBubble message={message} />}
      <div className="chat-bubble__time">{formatTime(message.createdAt)}</div>
    </div>
  );
}

export default function Chat({ onUnreadChange }) {
  const { t } = useLanguage();
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [staffTyping, setStaffTyping] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);
  const scrollRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);

  async function loadMessages() {
    try {
      const { items } = await api('/telegram/conversation/messages');
      setMsgs(items);
      setError('');
      onUnreadChange?.(0);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  }

  useEffect(() => {
    loadMessages();
    const msgTimer = setInterval(loadMessages, 3000);
    const typingTimer = setInterval(() => {
      api('/telegram/conversation/typing').then((res) => setStaffTyping(res.typing)).catch(() => {});
    }, 2500);
    return () => {
      clearInterval(msgTimer);
      clearInterval(typingTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [msgs, staffTyping]);

  function onTextChange(e) {
    setText(e.target.value);
    api('/telegram/conversation/typing', { method: 'POST' }).catch(() => {});
  }

  async function sendText(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText('');
    setSending(true);
    try {
      await api('/telegram/conversation/messages', { method: 'POST', body: { text: value } });
      await loadMessages();
    } catch (err) {
      setText(value);
      setError(err instanceof ApiError ? err.message : t('chat.errorGeneric'));
    } finally {
      setSending(false);
    }
  }

  async function sendFile(file) {
    if (!file) return;
    setSending(true);
    try {
      await uploadFile('/telegram/conversation/messages/file', file);
      await loadMessages();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('chat.errorGeneric'));
    } finally {
      setSending(false);
    }
  }

  async function onPickFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    await sendFile(file);
  }

  async function toggleRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        await sendFile(new File([blob], `voice-${Date.now()}.webm`, { type: blob.type }));
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError(t('chat.micError'));
    }
  }

  return (
    <div className="chat-page">
      <div className="section-title">{t('chat.title')}</div>
      <div className="chat-card">
        <div className="chat-scroll" ref={scrollRef}>
          {msgs == null ? (
            <div className="empty-state">{t('common.loading')}</div>
          ) : msgs.length === 0 ? (
            <div className="empty-state">{t('chat.empty')}</div>
          ) : (
            msgs.map((m) => <Bubble key={m.id} message={m} mine={m.senderType === 'party'} t={t} />)
          )}
          {staffTyping && <div className="chat-typing">{t('chat.typing')}</div>}
        </div>

        {error && <div className="upload-error" style={{ margin: '0 12px 8px' }}>{error}</div>}

        <form className="chat-composer" onSubmit={sendText}>
          <button type="button" className="chat-icon-btn" onClick={() => fileInputRef.current?.click()} disabled={sending || recording} aria-label={t('chat.attachFile')}>📎</button>
          <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={onPickFile} />
          <button type="button" className="chat-icon-btn" data-recording={recording} onClick={toggleRecording} disabled={sending} aria-label={t('chat.recordVoice')}>
            {recording ? '⏹' : '🎤'}
          </button>
          <input
            className="chat-composer__input"
            value={text}
            onChange={onTextChange}
            placeholder={recording ? t('chat.recording') : t('chat.typeMessage')}
            disabled={sending || recording}
          />
          <button type="submit" className="chat-send-btn" disabled={sending || recording || !text.trim()} aria-label={t('chat.send')}>➤</button>
        </form>
      </div>
    </div>
  );
}
