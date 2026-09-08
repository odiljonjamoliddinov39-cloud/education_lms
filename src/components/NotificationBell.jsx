import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconBell } from './icons.jsx';

function describe(n, no) {
  switch (n.type) {
    case 'message':
      return no.message(n.meta.partyName, n.meta.preview);
    case 'login_created':
      return no.loginCreated(n.meta.role === 'parent' ? no.parent : no.student, n.meta.studentName);
    case 'payment_overdue':
      return no.paymentOverdue(n.meta.studentName);
    default:
      return '';
  }
}

function timeAgo(iso, no) {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return no.justNow;
  if (min < 60) return no.minutesAgo(min);
  const hr = Math.floor(min / 60);
  if (hr < 24) return no.hoursAgo(hr);
  return no.daysAgo(Math.floor(hr / 24));
}

// Only ever rendered for unscoped (admin/administrator) roles — the
// server-side notifications feed itself is also gated the same way, so
// this is a UX nicety, not the actual access boundary.
export default function NotificationBell({ openConversation }) {
  const { role } = useAuth();
  const { tr } = useLanguage();
  const no = tr.notifications;
  const isUnscoped = Boolean(role?.unscoped);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const wrapRef = useRef(null);

  async function refresh() {
    try {
      const res = await api('/notifications');
      setItems(res.items);
      setUnread(res.unread);
    } catch {
      // Silent — the bell just keeps showing its last-known state until the next poll.
    }
  }

  useEffect(() => {
    if (!isUnscoped) return undefined;
    refresh();
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [isUnscoped]);

  useEffect(() => {
    function onClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  if (!isUnscoped) return null;

  async function onItemClick(n) {
    if (!n.read) {
      api(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
    }
    if (n.type === 'message' && openConversation) {
      openConversation(n.meta.conversationId);
    }
    setOpen(false);
  }

  async function onMarkAllRead() {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((x) => ({ ...x, read: true })));
      setUnread(0);
    } catch {
      // Leave state as-is — the next poll will reconcile it.
    }
  }

  return (
    <div className="notif" ref={wrapRef}>
      <button className="iconbtn" aria-label={no.title} onClick={() => setOpen((v) => !v)}>
        <IconBell />
        {unread > 0 && <span className="iconbtn__dot" />}
      </button>
      {open && (
        <div className="notif__panel">
          <div className="notif__head">
            <span>{no.title}</span>
            {unread > 0 && (
              <button type="button" className="notif__markall" onClick={onMarkAllRead}>{no.markAllRead}</button>
            )}
          </div>
          {items.length === 0 ? (
            <div className="notif__empty">{no.empty}</div>
          ) : (
            <ul className="notif__list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className="notif__item" data-unread={!n.read} onClick={() => onItemClick(n)}>
                    <span className="notif__text">{describe(n, no)}</span>
                    <span className="notif__time">{timeAgo(n.createdAt, no)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
