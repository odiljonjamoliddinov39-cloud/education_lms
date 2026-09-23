import { useEffect, useRef, useState } from 'react';
import { api, ApiError, downloadFile, fetchBlobUrl, uploadFile } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Avatar from '../components/Avatar.jsx';
import { IconSend, IconUpload, IconMic, IconStop, IconPlay, IconDownload, IconFile } from '../components/icons.jsx';
import FilePreviewModal from '../components/FilePreviewModal.jsx';

function initialsFor(name) {
  return (name || '?').split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

function formatBubbleTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatListTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function VoiceBubble({ conversationId, message }) {
  const { tr } = useLanguage();
  const ms = tr.messages;
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function play() {
    if (url || loading) return;
    setLoading(true);
    try {
      setUrl(await fetchBlobUrl(`/conversations/${conversationId}/messages/${message.id}/file`));
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (url) return <audio className="msg-audio" controls autoPlay src={url} />;
  return (
    <button type="button" className="msg-voice-btn" onClick={play} disabled={loading}>
      <IconPlay /> {loading ? '…' : ms.voiceMessage}
    </button>
  );
}

function FileBubble({ conversationId, message }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const downloadPath = `/conversations/${conversationId}/messages/${message.id}/file`;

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
      <div className="msg-file-btn" role="button" tabIndex={0} onClick={() => setPreview(true)} onKeyDown={(e) => e.key === 'Enter' && setPreview(true)}>
        <IconFile />
        <span className="msg-file-btn__name">{message.file.originalName}</span>
        <span className="msg-file-btn__size">{formatSize(message.file.size)}</span>
        <button type="button" className="msg-file-btn__dl" onClick={onDownload} disabled={busy}>
          <IconDownload />
        </button>
      </div>
      {preview && (
        <FilePreviewModal file={message.file} downloadPath={downloadPath} onClose={() => setPreview(false)} />
      )}
    </>
  );
}

function Bubble({ conversationId, message, mine }) {
  return (
    <div className={`msg-bubble${mine ? ' msg-bubble--mine' : ''}`}>
      {!mine && <div className="msg-bubble__sender">{message.senderName}</div>}
      {message.kind === 'text' && <div className="msg-bubble__text">{message.text}</div>}
      {message.kind === 'voice' && <VoiceBubble conversationId={conversationId} message={message} />}
      {message.kind === 'file' && <FileBubble conversationId={conversationId} message={message} />}
      <div className="msg-bubble__time">{formatBubbleTime(message.createdAt)}</div>
    </div>
  );
}

export default function Messages({ initialConversationId, onConsumeInitialConversation }) {
  const { tr } = useLanguage();
  const ms = tr.messages;
  const { items: conversations, refresh: refreshList } = useApiList('/conversations');
  const [selectedId, setSelectedId] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [partyTyping, setPartyTyping] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);
  const scrollRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => {
    const id = setInterval(refreshList, 5000);
    return () => clearInterval(id);
  }, [refreshList]);

  async function loadMessages(id) {
    setLoadingMsgs(true);
    try {
      const { items } = await api(`/conversations/${id}/messages`);
      setMsgs(items);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMsgs(false);
    }
    refreshList();
  }

  function selectConversation(id) {
    setSelectedId(id);
    setMsgs([]);
    setPartyTyping(false);
    loadMessages(id);
  }

  // Arriving from elsewhere (e.g. the Parents page's message button) with
  // a specific conversation already in hand — open straight to it.
  useEffect(() => {
    if (initialConversationId) {
      selectConversation(initialConversationId);
      onConsumeInitialConversation?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConversationId]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const msgTimer = setInterval(() => loadMessages(selectedId), 3000);
    const typingTimer = setInterval(() => {
      api(`/conversations/${selectedId}/typing`)
        .then((res) => setPartyTyping(res.typing))
        .catch(() => {});
    }, 2500);
    return () => {
      clearInterval(msgTimer);
      clearInterval(typingTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [msgs, partyTyping]);

  function onTextChange(e) {
    setText(e.target.value);
    if (selectedId) api(`/conversations/${selectedId}/typing`, { method: 'POST' }).catch(() => {});
  }

  async function sendText(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value || !selectedId) return;
    setText('');
    setSending(true);
    try {
      await api(`/conversations/${selectedId}/messages`, { method: 'POST', body: { text: value } });
      await loadMessages(selectedId);
    } catch (err) {
      setText(value);
      setError(err instanceof ApiError ? err.message : ms.errorGeneric);
    } finally {
      setSending(false);
    }
  }

  async function sendFile(file) {
    if (!file || !selectedId) return;
    setSending(true);
    try {
      await uploadFile(`/conversations/${selectedId}/messages/file`, file);
      await loadMessages(selectedId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : ms.errorGeneric);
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
      setError(ms.micError);
    }
  }

  const selected = conversations.find((c) => c.id === selectedId) || null;

  return (
    <div className="content messages-page">
      <div className="section__head">
        <span className="section__title">{ms.title}</span>
        <span className="section__note">{ms.subtitle}</span>
      </div>

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="msg-layout" data-thread-open={Boolean(selectedId)}>
        <div className="msg-list">
          {conversations.length === 0 ? (
            <div className="section__note" style={{ padding: 18 }}>{ms.noConversations}</div>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                className="msg-list__item"
                data-active={c.id === selectedId}
                onClick={() => selectConversation(c.id)}
              >
                <Avatar tint={c.partyType === 'parent' ? 1 : 2} initials={initialsFor(c.name)} />
                <div className="msg-list__body">
                  <div className="msg-list__row">
                    <span className="msg-list__name">{c.name}</span>
                    <span className="msg-list__time">{formatListTime(c.lastMessageAt)}</span>
                  </div>
                  <div className="msg-list__email">{c.email || '—'}</div>
                  <div className="msg-list__preview">{c.lastMessagePreview || ms.noMessagesYet}</div>
                </div>
                {c.unread > 0 && <span className="msg-badge">{c.unread}</span>}
              </button>
            ))
          )}
        </div>

        <div className="msg-thread">
          {!selected ? (
            <div className="msg-thread__empty">{ms.selectConversation}</div>
          ) : (
            <>
              <div className="msg-thread__head">
                <button type="button" className="msg-thread__back" onClick={() => setSelectedId(null)} aria-label={ms.back}>←</button>
                <Avatar tint={selected.partyType === 'parent' ? 1 : 2} initials={initialsFor(selected.name)} />
                <div className="msg-thread__who">
                  <div className="msg-thread__name">{selected.name}</div>
                  <div className="msg-thread__email">{selected.email || '—'}</div>
                </div>
              </div>

              <div className="msg-thread__scroll" ref={scrollRef}>
                {loadingMsgs && msgs.length === 0 ? (
                  <div className="section__note" style={{ padding: 18 }}>{ms.loading}</div>
                ) : msgs.length === 0 ? (
                  <div className="section__note" style={{ padding: 18 }}>{ms.noMessagesYet}</div>
                ) : (
                  msgs.map((m) => <Bubble key={m.id} conversationId={selectedId} message={m} mine={m.senderType === 'staff'} />)
                )}
                {partyTyping && <div className="msg-typing">{ms.typing}</div>}
              </div>

              <form className="msg-composer" onSubmit={sendText}>
                <button type="button" className="iconbtn" title={ms.attachFile} onClick={() => fileInputRef.current?.click()} disabled={sending || recording}>
                  <IconUpload />
                </button>
                <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={onPickFile} />
                <button
                  type="button"
                  className="iconbtn"
                  data-recording={recording}
                  title={recording ? ms.stopRecording : ms.recordVoice}
                  onClick={toggleRecording}
                  disabled={sending}
                >
                  {recording ? <IconStop /> : <IconMic />}
                </button>
                <input
                  className="msg-composer__input"
                  value={text}
                  onChange={onTextChange}
                  placeholder={recording ? ms.recording : ms.typeMessage}
                  disabled={sending || recording}
                />
                <button type="submit" className="btn btn--primary btn--sm" disabled={sending || recording || !text.trim()}>
                  <IconSend />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
