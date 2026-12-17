import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { periodFor, periodQuery } from '../../lib/financeUtil.js';
import { computeProgress } from '../../lib/progress.js';

// The home of the dashboard: money collected this month (a bar for each day), today's lessons, payments needing attention
// and homework completion by group. Everything comes from lists the Overview already loaded, except the daily money, which
// is the general report's daily income (shown only to people who may open that report).
const LOCALES = { en: 'en-GB', ru: 'ru-RU', uz: 'uz-UZ' };
const DAY_CODES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const sessionDays = (s) => (Array.isArray(s.days) ? s.days : s.day ? [s.day] : []);
const startOf = (time) => (String(time || '').match(/\d{1,2}:\d{2}/) || [''])[0].padStart(5, '0');
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));

export default function OverviewDashboard({ students, allStudents, groups, homework, canSeeBilling, canSeeSchedule, onNavigate, openStudentsFilter }) {
  const { tr, lang } = useLanguage();
  const d = tr.dash;
  const [daily, setDaily] = useState(null);
  const today = useMemo(() => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10), []);
  const dayLabel = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(LOCALES[lang] || 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  useEffect(() => {
    if (!canSeeBilling) return undefined;
    let live = true;
    api(`/finance/report?${periodQuery(periodFor('current'))}`).then((r) => { if (live) setDaily(r.revenue.daily); }).catch(() => {});
    return () => { live = false; };
  }, [canSeeBilling]);

  const todays = useMemo(() => {
    const code = DAY_CODES[new Date(`${today}T00:00:00Z`).getUTCDay()];
    const rows = [];
    for (const g of groups) {
      if (g.enabled === false) continue;
      const s = (g.sessions || []).find((x) => sessionDays(x).includes(code));
      if (s) rows.push({ id: g.id, time: startOf(s.time), name: g.name, teacher: (g.mainNames?.length ? g.mainNames : g.teacherNames || []).join(', '), online: g.mode === 'online' });
    }
    return rows.sort((a, b) => a.time.localeCompare(b.time));
  }, [groups, today]);

  const attention = useMemo(() => {
    if (!canSeeBilling) return [];
    const gname = new Map(groups.map((g) => [g.id, g.name]));
    return students
      .filter((s) => (s.paymentStatus === 'overdue' || s.paymentStatus === 'pending') && (s.amountDue || 0) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(s.dueDate || ''))
      .sort((a, b) => (a.paymentStatus === b.paymentStatus ? a.dueDate.localeCompare(b.dueDate) : a.paymentStatus === 'overdue' ? -1 : 1))
      .slice(0, 5)
      .map((s) => ({ id: s.id, name: s.name, group: gname.get(s.groupId) || '', due: s.dueDate, amount: s.amountDue, overdue: s.paymentStatus === 'overdue' }));
  }, [students, groups, canSeeBilling]);

  const hw = useMemo(() => {
    const by = new Map();
    for (const h of homework) {
      const p = computeProgress(h, allStudents);
      const cur = by.get(h.groupId) || { done: 0, total: 0 };
      by.set(h.groupId, { done: cur.done + p.done, total: cur.total + p.total });
    }
    return groups.map((g) => ({ id: g.id, name: g.name, ...(by.get(g.id) || { done: 0, total: 0 }) })).filter((x) => x.total > 0)
      .map((x) => ({ ...x, pct: Math.round((x.done / x.total) * 100) })).sort((a, b) => b.pct - a.pct).slice(0, 6);
  }, [homework, allStudents, groups]);

  const total = daily ? daily.reduce((n, x) => n + x.total, 0) : 0;
  const max = daily ? Math.max(1, ...daily.map((x) => x.total)) : 1;
  const lastIdx = daily ? daily.length - 1 : -1;

  return (
    <div className="dash" data-testid="overview-dash">
      <div className="dash__row dash__row--a">
        {canSeeBilling && daily && (
          <section className="dash-card dash-card--dark" data-testid="dash-collected">
            <header><div><h3>{d.collected}</h3><p>{d.collectedSub}</p></div><b className="dash-lime" data-testid="dash-collected-total">{short(total)}</b></header>
            <div className="dash-bars" role="img" aria-label={d.collected}>
              {daily.map((x, i) => <span key={x.date} data-last={i === lastIdx} title={`${x.date} · ${x.total.toLocaleString('en-US')}`} style={{ height: `${Math.max(x.total ? 4 : 2, (x.total / max) * 100)}%` }} />)}
            </div>
            <footer><span>{daily[0] ? dayLabel(daily[0].date) : ''}</span><span>{daily[Math.floor(lastIdx / 2)] ? dayLabel(daily[Math.floor(lastIdx / 2)].date) : ''}</span><span>{daily[lastIdx] ? dayLabel(daily[lastIdx].date) : ''}</span></footer>
          </section>
        )}
        <section className="dash-card" data-testid="dash-today">
          <header><h3>{d.todayLessons}</h3>{canSeeSchedule && <button type="button" className="dash-link" onClick={() => onNavigate?.('groups')}>{d.fullSchedule}</button>}</header>
          {todays.length === 0 ? <p className="dash-empty">{d.noLessonsToday}</p> : (
            <ul className="dash-lessons">
              {todays.map((l) => (
                <li key={l.id}><b>{l.time}</b><span><strong>{l.name}</strong><small>{l.teacher}</small></span><em data-online={l.online}>{l.online ? d.online : d.offline}</em></li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="dash__row dash__row--b">
        {canSeeBilling && (
          <section className="dash-card" data-testid="dash-attention">
            <header><h3>{d.payAttention}</h3><button type="button" className="dash-link" onClick={() => openStudentsFilter?.('outstanding')}>{d.viewAll}</button></header>
            {attention.length === 0 ? <p className="dash-empty">{d.allClear}</p> : (
              <div className="dash-scroll"><table className="dash-table">
                <thead><tr><th>{d.cols.student}</th><th>{d.cols.group}</th><th>{d.cols.due}</th><th>{d.cols.amount}</th><th>{d.cols.status}</th></tr></thead>
                <tbody>
                  {attention.map((r) => (
                    <tr key={r.id}>
                      <td><div className="dash-who"><span className="dash-av">{r.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span><b>{r.name}</b></div></td>
                      <td>{r.group}</td><td>{dayLabel(r.due)}</td><td><b>{r.amount.toLocaleString('en-US').replace(/,/g, ' ')}</b></td>
                      <td><i className="dash-pill" data-tone={r.overdue ? 'bad' : 'warn'}>{r.overdue ? d.overdue : d.dueSoon}</i></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </section>
        )}
        <section className="dash-card" data-testid="dash-homework">
          <header><h3>{d.hwByGroup}</h3></header>
          {hw.length === 0 ? <p className="dash-empty">{d.noHomework}</p> : (
            <ul className="dash-hw">
              {hw.map((g) => <li key={g.id}><span><b>{g.name}</b><em>{g.pct}%</em></span><div className="dash-meter"><i style={{ width: `${g.pct}%` }} /></div></li>)}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
