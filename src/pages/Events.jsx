import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Modal from '../components/Modal.jsx';
import Tag from '../components/Tag.jsx';
import { IconPlus, IconCheckCircle, IconX } from '../components/icons.jsx';

function initialsFor(name) {
  return (name || '?').split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function statusScheme(status) {
  if (status === 'done') return 'good';
  if (status === 'cancelled') return 'bad';
  return 'neutral';
}

function EventCard({ event, canResolve, onResolve, onComment, t, tr }) {
  const ev = tr.events;
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submitComment(e) {
    e.preventDefault();
    const value = commentText.trim();
    if (!value) return;
    setBusy(true);
    setError('');
    try {
      await onComment(event.id, value);
      setCommentText('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : ev.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  const statusLabel = event.status === 'done' ? ev.statusDone : event.status === 'cancelled' ? ev.statusCancelled : ev.statusScheduled;

  return (
    <div className="event-card">
      <div className="event-card__head">
        <div>
          <div className="event-card__title">{event.title}</div>
          <div className="section__note">
            {event.when ? `${event.when} — ` : ''}{ev.postedBy(event.createdByName)}
          </div>
        </div>
        <Tag scheme={statusScheme(event.status)}>{statusLabel}</Tag>
      </div>

      {event.description && <div className="event-card__desc">{event.description}</div>}

      {event.status === 'scheduled' && canResolve(event) && (
        <div className="row-actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onResolve(event.id, 'done')}>
            <IconCheckCircle /> {ev.markDone}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onResolve(event.id, 'cancelled')}>
            <IconX /> {ev.markCancelled}
          </button>
        </div>
      )}

      {event.status !== 'scheduled' && event.resolvedByName && (
        <div className="section__note">
          {event.status === 'done' ? ev.resolvedDoneBy(event.resolvedByName) : ev.resolvedCancelledBy(event.resolvedByName)}
        </div>
      )}

      <div className="event-card__comments">
        <div className="event-card__comments-head">{ev.comments} ({event.comments.length})</div>
        {event.comments.length === 0 ? (
          <div className="section__note">{ev.noComments}</div>
        ) : (
          <ul className="comment-list">
            {event.comments.map((c) => (
              <li key={c.id} className="comment-list__row">
                <Avatar tint={2} initials={initialsFor(c.userName)} />
                <div className="comment-list__body">
                  <div className="comment-list__meta">
                    <span className="comment-list__name">{c.userName}</span>
                    <span className="comment-list__time">{formatTime(c.createdAt)}</span>
                  </div>
                  <div className="comment-list__text">{c.text}</div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form className="comment-form" onSubmit={submitComment}>
          <input
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder={ev.commentPlaceholder}
            disabled={busy}
          />
          <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !commentText.trim()}>
            {busy ? t('common.saving') : ev.postComment}
          </button>
        </form>
        {error && <div className="login__error" style={{ marginTop: 8 }}>{error}</div>}
      </div>
    </div>
  );
}

export default function Events() {
  const { user, role } = useAuth();
  const { t, tr } = useLanguage();
  const ev = tr.events;
  const canCreate = Boolean(role?.permissions?.events);
  const { items: events, loading, error, refresh } = useApiList('/events');

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', when: '', description: '' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api('/events', { method: 'POST', body: form });
      setForm({ title: '', when: '', description: '' });
      setShowForm(false);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : ev.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  function canResolveEvent(event) {
    return Boolean(role?.unscoped) || event.createdBy === user.id;
  }

  async function onResolve(id, status) {
    try {
      await api(`/events/${id}/status`, { method: 'PATCH', body: { status } });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function onComment(id, text) {
    await api(`/events/${id}/comments`, { method: 'POST', body: { text } });
    await refresh();
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{ev.title}</span>
        {canCreate && (
          <button className="btn btn--primary btn--sm" onClick={() => setShowForm(true)}>
            <IconPlus /> {ev.newEvent}
          </button>
        )}
      </div>

      {showForm && (
        <Modal title={ev.newEvent} onClose={() => setShowForm(false)}>
        <form className="panel-form" onSubmit={onSubmit}>
          <div className="panel-form__grid">
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{ev.eventTitle}</span>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </label>
            <label className="field">
              <span>{ev.when}</span>
              <input value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} placeholder={ev.whenPlaceholder} />
            </label>
          </div>
          <label className="field">
            <span>{ev.description}</span>
            <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={ev.descriptionPlaceholder} />
          </label>
          {formError && <div className="login__error">{formError}</div>}
          <div className="panel-form__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowForm(false)}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? t('common.saving') : ev.create}</button>
          </div>
        </form>
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}

      {loading ? (
        <div className="section__note">{ev.loading}</div>
      ) : events.length === 0 ? (
        <div className="section__note">{ev.noEvents}</div>
      ) : (
        <div className="event-list">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              canResolve={canResolveEvent}
              onResolve={onResolve}
              onComment={onComment}
              t={t}
              tr={tr}
            />
          ))}
        </div>
      )}
    </div>
  );
}
