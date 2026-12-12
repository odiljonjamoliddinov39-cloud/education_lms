import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { monthName } from '../lib/money.js';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';
import { IconStar } from './icons.jsx';
import { formatDay } from './DatePicker.jsx';
import '../studentCard.css';

function initialsFor(name) {
  return String(name || '').split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}
function tintFor(id) {
  let hash = 0;
  for (const ch of String(id)) hash = (hash * 31 + ch.charCodeAt(0)) % 4;
  return hash + 1;
}
const short = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const shiftMonth = (month, delta) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7); };
const DAYS_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Stars({ value }) {
  return (
    <span className="sc-stars" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((n) => <span key={n} data-on={n <= value}><IconStar fill={n <= value ? 'currentColor' : 'none'} /></span>)}
    </span>
  );
}

// One student, everything about them in one place: the lessons of the package they are on, the month calendar, Telegram and
// contact, how long they study, the stars they got and the staff's notes. `onEdit` opens the edit form (payment, group, status).
export default function StudentCardModal({ studentId, onClose, onEdit }) {
  const { tr, lang } = useLanguage();
  const sc = tr.studentCard;
  const { user } = useAuth();
  const [card, setCard] = useState(null);
  const [error, setError] = useState('');
  const [month, setMonth] = useState('');
  const [cal, setCal] = useState(null);
  const [history, setHistory] = useState(null); // attendance history, once opened
  const [showHistory, setShowHistory] = useState(false);
  const [allStars, setAllStars] = useState(null);
  const [noteText, setNoteText] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState('');

  const load = useCallback(async () => {
    try { const c = await api(`/students/${studentId}/card`); setCard(c); setError(''); setMonth((m) => m || (c.package?.from || new Date().toISOString()).slice(0, 7)); }
    catch (e) { setError(e instanceof ApiError ? e.message : sc.error); }
  }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!month) return;
    let live = true;
    api(`/students/${studentId}/card/calendar?month=${month}`).then((c) => { if (live) setCal(c); }).catch(() => { if (live) setCal(null); });
    return () => { live = false; };
  }, [studentId, month]);

  async function openHistory() {
    const next = !showHistory; setShowHistory(next);
    if (next && !history) { try { setHistory(await api(`/students/${studentId}/attendance`)); } catch { setHistory({ items: [], came: 0, absent: 0 }); } }
  }
  async function toggleAllStars() {
    if (allStars) { setAllStars(null); return; }
    try { setAllStars(await api(`/students/${studentId}/ratings`)); } catch { /* keep the latest 3 */ }
  }
  async function addNote(e) {
    e.preventDefault();
    if (!noteText.trim() || noteBusy) return;
    setNoteBusy(true); setNoteError('');
    try { const { item } = await api(`/students/${studentId}/notes`, { method: 'POST', body: { text: noteText } }); setCard((c) => ({ ...c, notes: [item, ...c.notes] })); setNoteText(''); }
    catch (err) { setNoteError(err instanceof ApiError ? err.message : sc.error); } finally { setNoteBusy(false); }
  }
  async function removeNote(n) {
    if (!window.confirm(sc.confirmRemove)) return;
    try { await api(`/students/${studentId}/notes/${n.id}`, { method: 'DELETE' }); setCard((c) => ({ ...c, notes: c.notes.filter((x) => x.id !== n.id) })); } catch (err) { setNoteError(err.message); }
  }

  const roleTag = (n) => (n.kind === 'teacher' ? sc.roleTeacher(n.groupLevel) : n.kind === 'support' ? sc.roleSupport(n.groupLevel) : (n.roleName || '—'));
  const byTag = (by) => (by?.name ? `${by.name}${by.kind === 'support' ? ` (${sc.support})` : ''}` : '');

  let body;
  if (error) body = <div className="sc-state" data-testid="sc-error"><p>{error}</p><button type="button" className="btn btn--sm" onClick={load}>{sc.retry}</button></div>;
  else if (!card) body = <div className="sc-state">{sc.loading}</div>;
  else {
    const p = card.package;
    const g = card.group;
    const st = card.study;
    const stars = allStars || card.ratings;
    const scheduleText = g ? g.schedule.map((r) => `${DAYS_ORDER.filter((d) => r.days.includes(d)).map((d) => sc.weekdays[DAYS_ORDER.indexOf(d)]).join(' · ')}${r.time ? `, ${r.time}` : ''}`).join(' / ') : '';
    // the month grid, Monday first
    const first = month ? new Date(`${month}-01T00:00:00Z`) : null;
    const lead = first ? (first.getUTCDay() + 6) % 7 : 0;
    const dim = month ? new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate() : 0;
    const dayMap = new Map((cal?.days || []).map((d) => [d.date, d]));
    const holMap = new Map((cal?.holidays || []).map((h) => [h.date, h]));
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= dim; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);

    body = (
      <div className="sc" data-testid="student-card">
        <div className="sc-col">
          <div className="sc-head">
            <Avatar tint={tintFor(card.id)} initials={initialsFor(card.name)} className="sc-avatar" />
            <div className="sc-head__main">
              <h3 data-testid="sc-name">{card.name}</h3>
              <div className="sc-chips">
                <span className="sc-chip sc-chip--accent">{g ? `${g.level ? `${g.level} · ` : ''}${g.name}` : sc.noGroup}</span>
                {scheduleText && <span className="sc-chip">{scheduleText}</span>}
                {g && <span className="sc-chip">{sc.tariff(card.tariff, card.packageLessons)}</span>}
              </div>
            </div>
            {card.canEdit && onEdit && <button type="button" className="btn btn--sm btn--ghost sc-edit" data-testid="sc-edit" title={sc.editHint} onClick={() => onEdit(card)}>{sc.edit}</button>}
          </div>

          <section className="sc-block">
            <div className="sc-block__head"><h4>{sc.packageTitle}</h4><span data-testid="sc-progress">{p ? sc.progress(p.held, p.size, p.absent) : ''}</span></div>
            {p && p.lessons.length ? (
              <div className="sc-lessons" data-testid="sc-lessons">
                {p.lessons.map((l) => (
                  <div key={l.n} className={`sc-lesson sc-lesson--${l.status}`} data-status={l.status} title={l.kind === 'debt' ? sc.debt(1) : undefined}>
                    <b>{l.n}</b><small>{short(l.date)}</small>
                  </div>
                ))}
              </div>
            ) : <div className="sc-muted">{sc.packageNone}</div>}
            {p?.state === 'used' && <div className="sc-note">{sc.packageUsed}</div>}
            {p?.debtLessons > 0 && <div className="sc-note sc-note--warn">{sc.debt(p.debtLessons)}</div>}
            <div className="sc-legend">
              <span><i className="sc-dot sc-dot--came" />{sc.legendCame}</span><span><i className="sc-dot sc-dot--absent" />{sc.legendAbsent}</span>
              <span><i className="sc-dot sc-dot--upcoming" />{sc.legendUpcoming}</span><span><i className="sc-dot sc-dot--unmarked" />{sc.legendUnmarked}</span>
            </div>
          </section>

          <section className="sc-block">
            <div className="sc-block__head"><h4>{sc.calendarTitle}</h4><span>{p?.from && p?.to ? `${formatDay(p.from, lang)} → ${formatDay(p.to, lang)}` : ''}</span></div>
            <div className="sc-cal">
              <div className="sc-cal__nav">
                <button type="button" className="iconbtn" aria-label={sc.prevMonth} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
                <b>{month ? `${monthName(month, lang)} ${month.slice(0, 4)}` : ''}</b>
                <button type="button" className="iconbtn" aria-label={sc.nextMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
              </div>
              <div className="sc-cal__grid">
                {sc.weekdays.map((w) => <span key={w} className="sc-cal__wd">{w}</span>)}
                {cells.map((d, i) => {
                  if (!d) return <span key={`e${i}`} />;
                  const info = dayMap.get(d); const hol = holMap.get(d);
                  const cls = info ? `sc-day sc-day--${info.status}${info.inPackage ? ' sc-day--pkg' : ''}` : hol ? 'sc-day sc-day--holiday' : d === cal?.today ? 'sc-day sc-day--today' : 'sc-day';
                  return <span key={d} className={cls} data-status={info?.status || (hol ? 'holiday' : 'none')} title={hol?.name || (info?.inPackage ? sc.calInPackage : undefined)}>{Number(d.slice(8))}</span>;
                })}
              </div>
              <div className="sc-legend">
                <span><i className="sc-dot sc-dot--upcoming" />{sc.calUpcoming}</span><span><i className="sc-dot sc-dot--came" />{sc.calPast}</span>
                <span><i className="sc-dot sc-dot--today" />{sc.calToday}</span><span><i className="sc-dot sc-dot--holiday" />{sc.calHoliday}</span>
              </div>
            </div>
          </section>
        </div>

        <div className="sc-col">
          <section className="sc-block sc-tg">
            <div className="sc-tg__head">
              <h3>{card.name}</h3>
              <span className={`sc-badge${card.telegram.linked ? ' on' : ''}`} data-testid="sc-tg-badge">{card.telegram.linked ? `✔ ${sc.telegram}` : sc.tgNot}</span>
            </div>
            <dl className="sc-dl">
              <dt>{sc.username}</dt><dd data-testid="sc-username">{card.telegram.username ? `@${card.telegram.username}` : sc.none}</dd>
              {card.telegram.id && <><dt>{sc.tgId}</dt><dd data-testid="sc-tgid">{card.telegram.id}</dd></>}
              <dt>{sc.phone}</dt><dd data-testid="sc-phone">{card.phone || sc.none}</dd>
            </dl>
          </section>

          <section className="sc-ltv" data-testid="sc-ltv">
            <div>
              <small>{sc.ltv} · {sc.status[st.status].toUpperCase()}</small>
              <b data-testid="sc-duration">{sc.duration(st.months, st.days)}</b>
              <span>{st.since ? sc.startedOn(formatDay(st.since, lang)) : ''}{st.pausedDays ? ` · ${sc.pausedNote(st.pausedDays)}` : ''}</span>
            </div>
            <button type="button" className="btn btn--sm" data-testid="sc-history-btn" onClick={openHistory}>{sc.history} →</button>
          </section>
          {showHistory && (
            <section className="sc-block sc-history" data-testid="sc-history">
              <div className="sc-block__head"><h4>{sc.historyTitle}</h4><span>{history ? `${history.came} ${sc.came.toLowerCase()} · ${history.absent} ${sc.absent.toLowerCase()}` : sc.loading}</span></div>
              {history && (history.items.length ? (
                <ul className="sc-hist">{history.items.map((x) => <li key={x.date} data-came={x.came}><span>{formatDay(x.date, lang)}</span><em>{x.topic}</em><b>{x.came ? sc.came : sc.absent}</b></li>)}</ul>
              ) : <div className="sc-muted">{sc.noHistory}</div>)}
            </section>
          )}

          <section className="sc-block" data-testid="sc-ratings">
            <div className="sc-block__head"><h4>{sc.ratingsTitle}</h4>
              {(card.ratings.lessonTotal > 3 || card.ratings.homeworkTotal > 3) && <button type="button" className="sc-link" onClick={toggleAllStars}>{allStars ? sc.fewer : `${sc.allHistory} ▾`}</button>}</div>
            {[['lesson', sc.lessonStars], ['homework', sc.homeworkStars]].map(([k, label]) => (
              <div key={k} className="sc-rate">
                <h5>{label}</h5>
                {stars[k].length ? (
                  <div className={`sc-rate__list${allStars ? ' sc-rate__list--all' : ''}`}>
                    {stars[k].map((r, i) => (
                      <div key={`${r.date}-${i}`} className="sc-rate__item" data-testid={`sc-rate-${k}`}>
                        <Stars value={r.stars} />
                        <small>{sc.stars(r.stars)}{k === 'lesson' && r.no ? ` · ${sc.lessonNo(r.no)}` : ''}{k === 'homework' && r.title ? ` · ${r.title}` : ''}{r.date ? ` · ${short(r.date)}` : ''}</small>
                        {byTag(r.by) && <small>{byTag(r.by)}</small>}
                      </div>
                    ))}
                  </div>
                ) : <div className="sc-muted">{sc.noStars}</div>}
              </div>
            ))}
          </section>

          <section className="sc-block sc-notes" data-testid="sc-notes">
            <div className="sc-block__head"><h4>{sc.notesTitle}</h4><span>{sc.notesWho}</span></div>
            <div className="sc-notes__list">
              {card.notes.length === 0 && <div className="sc-muted">{sc.noNotes}</div>}
              {card.notes.map((n) => (
                <div key={n.id} className="sc-note-item" data-testid="sc-note">
                  <div className="sc-note-item__head">
                    <b>{n.authorName}</b><span className={`sc-role sc-role--${n.kind}`}>{roleTag(n)}</span>
                    <time>{formatDay(n.createdAt.slice(0, 10), lang)} · {n.createdAt.slice(11, 16)}</time>
                    {(n.authorId === user?.id || card.canEdit) && <button type="button" className="sc-link sc-link--bad" onClick={() => removeNote(n)}>{sc.removeNote}</button>}
                  </div>
                  <p>{n.text}</p>
                </div>
              ))}
            </div>
            <form className="sc-notes__form" onSubmit={addNote}>
              <input value={noteText} onChange={(e) => setNoteText(e.target.value)} maxLength={1000} placeholder={sc.notePlaceholder} data-testid="sc-note-input" />
              <button type="submit" className="btn btn--sm btn--primary" disabled={noteBusy || !noteText.trim()} data-testid="sc-note-send">{noteBusy ? sc.sending : sc.send}</button>
            </form>
            {noteError && <div className="login__error" style={{ marginTop: 8 }}>{noteError}</div>}
          </section>
        </div>
      </div>
    );
  }
  return <Modal title={sc.title} onClose={onClose} wide>{body}</Modal>;
}
