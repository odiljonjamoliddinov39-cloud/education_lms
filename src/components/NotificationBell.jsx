import { useLiveRefresh } from '../lib/dataSync.js';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconBell } from './icons.jsx';

function describe(n, no) {
  switch (n.type) {
    case 'message':
      return no.message(n.meta.partyName, n.meta.preview);
    case 'login_created':
      return no.loginCreated(no.student, n.meta.studentName);
    case 'payment_overdue':
      return no.paymentOverdue(n.meta.studentName);
    case 'event_created':
      return no.eventCreated(n.meta.createdByName, n.meta.title);
    case 'telegram_access_error':
      return no.telegramAccessError(n.meta.groupName);
    case 'telegram_group_added':
      return no.telegramGroupAdded(n.meta.groupName);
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

// Rendered for every signed-in staff account — the backend itself
// decides what each account actually sees (admin-only types vs. the
// 'all'-audience event announcements), so an empty feed here for a
// non-admin account is expected, not a bug.
export default function NotificationBell({ openConversation, onNavigate }) {
  const { tr } = useLanguage();
  const no = tr.notifications;
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [bell, setBell] = useState(null); // today's lessons: green while running, red once ended without attendance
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

  async function refreshLessons() {
    try { setBell(await api('/lesson-bell')); } catch { /* the bell keeps its last state */ }
  }
  useEffect(() => {
    refresh(); refreshLessons();
    const id = setInterval(refresh, 15000);
    const id2 = setInterval(refreshLessons, 30000);
    return () => { clearInterval(id); clearInterval(id2); };
  }, []);
  // Also straight after any change (a change can raise a notification) and when the tab is shown again.
  useLiveRefresh(() => { refresh(); refreshLessons(); }, { interval: 0 });

  useEffect(() => {
    function onClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  async function onItemClick(n) {
    if (!n.read) {
      api(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
    }
    if (n.type === 'message' && openConversation) {
      openConversation(n.meta.conversationId);
    } else if (n.type === 'event_created' && onNavigate) {
      onNavigate('events');
    } else if (n.type === 'telegram_group_added' && onNavigate) {
      onNavigate('groups');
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

  const la = tr.assistant.bell;
  const lessonItems = bell?.items || [];
  const lessonRed = lessonItems.some((i) => i.kind === 'red');
  const lessonGreen = lessonItems.some((i) => i.kind === 'green');
  const todayItems = lessonItems.filter((i) => i.date === bell?.today);
  const oldItems = lessonItems.filter((i) => i.date !== bell?.today);
  const lessonRow = (i, k) => (
    <li key={k}>
      <button type="button" className={`notif__item notif__lesson notif__lesson--${i.kind}`} data-testid="bell-lesson" data-kind={i.kind} onClick={() => { onNavigate?.('groups'); setOpen(false); }}>
        <span className="notif__text"><b>{i.groupName}</b>{i.who === 'assistant' ? ` · ${la.assistant}` : ''}<br /><small>{i.start ? `${i.start}–${i.end} · ` : ''}{i.kind === 'red' && i.date !== bell.today ? la.redOld : la[i.kind]}</small></span>
        <span className="notif__time">{i.date === bell.today ? '' : i.date.slice(5)}</span>
      </button>
    </li>
  );
  return (
    <div className="notif" ref={wrapRef}>
      <button className="iconbtn" aria-label={no.title} onClick={() => setOpen((v) => !v)}>
        <IconBell />
        {(unread > 0 || lessonRed || lessonGreen) && <span className="iconbtn__dot" data-testid="bell-dot" data-lesson={lessonRed ? 'red' : lessonGreen ? 'green' : ''} style={lessonRed ? { background: 'var(--bad)' } : lessonGreen && unread === 0 ? { background: 'var(--good)' } : undefined} />}
      </button>
      {open && (
        <div className="notif__panel">
          <div className="notif__head">
            <span>{no.title}</span>
            {unread > 0 && (
              <button type="button" className="notif__markall" onClick={onMarkAllRead}>{no.markAllRead}</button>
            )}
          </div>
          {bell && (
            <div className="notif__lessons" data-testid="bell-lessons">
              <div className="notif__head notif__head--sub"><span>{la.today(bell.now)}</span></div>
              {todayItems.length === 0 ? <div className="notif__empty">{la.none}</div> : <ul className="notif__list">{todayItems.map((i, k) => lessonRow(i, `t${k}`))}</ul>}
              {oldItems.length > 0 && <><div className="notif__head notif__head--sub notif__head--red"><span>{la.old(oldItems.length)}</span></div><ul className="notif__list">{oldItems.slice(0, 8).map((i, k) => lessonRow(i, `o${k}`))}</ul></>}
            </div>
          )}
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
